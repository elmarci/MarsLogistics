-- Fase B: plantillas de hitos (responsable y tarea sugerida por etapa) y reglas de paso siguiente.
-- Idempotente: se puede ejecutar sobre una base ya instalada sin borrar datos.

alter table etapa add column if not exists responsable_sugerido_id uuid references perfil (id) on delete set null;
alter table etapa add column if not exists tarea_sugerida text;
comment on column etapa.tarea_sugerida is 'Al entrar a esta etapa se crea una tarea con este título, vence en horas_estandar.';
comment on column etapa.responsable_sugerido_id is 'A quién se asigna la tarea sugerida; si es nulo, al responsable de la referencia.';

-- Cuando una referencia llega a cierta etapa, se sugiere crear otra (p. ej. levante → retiro de puerto).
create table if not exists regla_siguiente (
  id             bigint generated always as identity primary key,
  tipo_origen    tipo_referencia not null,
  etapa_codigo   text not null,
  tipo_sugerido  tipo_referencia not null,
  descripcion    text not null,
  tipo_servicio  text check (tipo_servicio in ('RETIRO_PUERTO', 'TRASLADO_ALMACEN', 'DISTRIBUCION', 'DEVOLUCION_VACIO', 'OTRO')),
  activo         boolean not null default true,
  unique (tipo_origen, etapa_codigo, tipo_sugerido, descripcion)
);
alter table regla_siguiente enable row level security;
drop policy if exists regla_siguiente_lectura on regla_siguiente;
drop policy if exists regla_siguiente_admin on regla_siguiente;
create policy regla_siguiente_lectura on regla_siguiente for select using (es_interno());
create policy regla_siguiente_admin on regla_siguiente for all using (es_admin()) with check (es_admin());

insert into regla_siguiente (tipo_origen, etapa_codigo, tipo_sugerido, descripcion, tipo_servicio) values
  ('CARGA_MARITIMA', 'TRANSITO', 'ADUANA', 'Despacho aduanero', null),
  ('CARGA_AEREA', 'TRANSITO', 'ADUANA', 'Despacho aduanero', null),
  ('ADUANA', 'LEVANTE', 'TRANSPORTE', 'Retiro de puerto', 'RETIRO_PUERTO'),
  ('ADUANA', 'LEVANTE', 'ALMACENAJE', 'Ingreso a almacén', null),
  ('TRANSPORTE', 'ENTREGADO', 'TRANSPORTE', 'Devolución de vacío', 'DEVOLUCION_VACIO')
on conflict do nothing;

-- Tareas sugeridas por defecto (solo donde aún no hay una definida).
update etapa e set tarea_sugerida = x.tarea
from (values
  ('CARGA_MARITIMA', 'ARRIBO', 'Gestionar visto bueno y liberación del BL'),
  ('CARGA_AEREA', 'ARRIBO', 'Gestionar liberación de la guía aérea'),
  ('ADUANA', 'RECEPCION_DOCS', 'Revisar documentos para el borrador de DAM'),
  ('ADUANA', 'NUMERACION', 'Numerar DAM y subir la liquidación de tributos'),
  ('ADUANA', 'PAGO', 'Confirmar pago de derechos'),
  ('TRANSPORTE', 'SOLICITADO', 'Asignar unidad y conductor'),
  ('TRANSPORTE', 'ENTREGADO', 'Subir guías firmadas y conformidad'),
  ('ALMACENAJE', 'INGRESO', 'Subir ticket de ingreso a almacén')
) as x (tipo, codigo, tarea)
where e.tipo = x.tipo::tipo_referencia and e.codigo = x.codigo and e.tarea_sugerida is null;

-- Al entrar a una etapa con tarea sugerida, se crea la tarea asignada y con fecha límite.
create or replace function etapa_crear_tarea() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e etapa%rowtype;
begin
  if new.etapa_id is null or (tg_op = 'UPDATE' and new.etapa_id is not distinct from old.etapa_id) then
    return new;
  end if;
  select * into e from etapa where id = new.etapa_id;
  if e.tarea_sugerida is null or e.es_final or new.estado <> 'activa' then return new; end if;
  insert into tarea (expediente_id, referencia_id, titulo, asignado_a, vence_en, creado_por)
  values (new.expediente_id, new.id, e.tarea_sugerida,
          coalesce(e.responsable_sugerido_id, new.responsable_id),
          case when e.horas_estandar is not null then now() + e.horas_estandar * interval '1 hour' end,
          auth.uid());
  return new;
end $$;
drop trigger if exists referencia_tarea_etapa on referencia;
create trigger referencia_tarea_etapa after insert or update of etapa_id on referencia
  for each row execute function etapa_crear_tarea();
