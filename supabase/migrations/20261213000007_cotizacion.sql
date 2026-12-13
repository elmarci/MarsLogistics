-- Fase C: cotización aceptada por el cliente, vendido contra costo y causa de sobrecostos.
-- Idempotente y no destructiva.

do $$ begin
  create type estado_cotizacion as enum ('borrador', 'enviada', 'aceptada', 'rechazada');
exception when duplicate_object then null; end $$;

create table if not exists cotizacion (
  id             bigint generated always as identity primary key,
  codigo         text not null unique,
  expediente_id  bigint not null references expediente (id) on delete cascade,
  estado         estado_cotizacion not null default 'borrador',
  moneda         moneda not null default 'USD',
  tipo_cambio    numeric(10,4) not null default 1 check (tipo_cambio > 0),
  fecha          date not null default current_date,
  validez        date,
  documento_id   bigint references documento (id) on delete set null,   -- PDF enviado al cliente
  observaciones  text,
  aceptada_en    timestamptz,
  creado_por     uuid default auth.uid() references perfil (id),
  creado_en      timestamptz not null default now()
);
create index if not exists cotizacion_expediente_idx on cotizacion (expediente_id);

create table if not exists cotizacion_linea (
  id               bigint generated always as identity primary key,
  cotizacion_id    bigint not null references cotizacion (id) on delete cascade,
  referencia_id    bigint references referencia (id) on delete set null,
  concepto_id      bigint not null references concepto (id),
  descripcion      text,
  cantidad         numeric(14,3) not null default 1 check (cantidad > 0),
  precio_unitario  numeric(14,4) not null check (precio_unitario >= 0),   -- venta, sin IGV
  costo_unitario   numeric(14,4) check (costo_unitario >= 0)              -- costo estimado (opcional)
);
create index if not exists cotizacion_linea_cot_idx on cotizacion_linea (cotizacion_id);

alter table movimiento_economico add column if not exists cotizacion_linea_id bigint references cotizacion_linea (id) on delete set null;
alter table movimiento_economico add column if not exists causa text;
comment on column movimiento_economico.causa is 'Por qué hubo un sobrecosto (demora, almacenaje extra, inspección...).';

insert into tipo_documento (codigo, nombre) values ('COTIZACION', 'Cotización al cliente') on conflict do nothing;

-- Código COT + año + correlativo.
create or replace function cotizacion_antes_insertar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.codigo is null or new.codigo = '' then new.codigo := siguiente_codigo('COT'); end if;
  return new;
end $$;
drop trigger if exists cotizacion_antes_insertar on cotizacion;
create trigger cotizacion_antes_insertar before insert on cotizacion
  for each row execute function cotizacion_antes_insertar();

-- Al aceptar: la venta (y el costo estimado, si lo hay) pasan al costeo previsto del expediente.
-- Si deja de estar aceptada, esas líneas se anulan.
create or replace function cotizacion_cambiar_estado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado is not distinct from old.estado then return new; end if;
  if new.estado = 'aceptada' then
    new.aceptada_en := now();
    insert into movimiento_economico (expediente_id, referencia_id, concepto_id, tipo, cantidad, valor_unitario,
                                      moneda, tipo_cambio, cotizacion_linea_id)
    select new.expediente_id, l.referencia_id, l.concepto_id, 'VENTA'::tipo_movimiento_economico, l.cantidad, l.precio_unitario,
           new.moneda, new.tipo_cambio, l.id
    from cotizacion_linea l where l.cotizacion_id = new.id
    union all
    select new.expediente_id, l.referencia_id, l.concepto_id, 'COSTO'::tipo_movimiento_economico, l.cantidad, l.costo_unitario,
           new.moneda, new.tipo_cambio, l.id
    from cotizacion_linea l where l.cotizacion_id = new.id and l.costo_unitario is not null;
  elsif old.estado = 'aceptada' then
    new.aceptada_en := null;
    update movimiento_economico set estado = 'anulado'
    where cotizacion_linea_id in (select id from cotizacion_linea where cotizacion_id = new.id) and estado = 'pendiente';
  end if;
  return new;
end $$;
drop trigger if exists cotizacion_cambiar_estado on cotizacion;
create trigger cotizacion_cambiar_estado before update of estado on cotizacion
  for each row execute function cotizacion_cambiar_estado();

-- Las líneas solo se tocan mientras la cotización no está aceptada.
create or replace function cotizacion_linea_controlar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_estado estado_cotizacion;
begin
  select estado into v_estado from cotizacion where id = coalesce(new.cotizacion_id, old.cotizacion_id);
  if v_estado = 'aceptada' then
    raise exception 'La cotización ya fue aceptada: para cambiarla, vuelve a ponerla en borrador.';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists cotizacion_linea_controlar on cotizacion_linea;
create trigger cotizacion_linea_controlar before insert or update or delete on cotizacion_linea
  for each row execute function cotizacion_linea_controlar();

-- Permisos: igual que el costeo (quien ve costos ve y prepara cotizaciones).
alter table cotizacion enable row level security;
alter table cotizacion_linea enable row level security;
drop policy if exists cotizacion_acceso on cotizacion;
drop policy if exists cotizacion_linea_acceso on cotizacion_linea;
create policy cotizacion_acceso on cotizacion for all
  using (puede_ver_costos()) with check (puede_ver_costos() and puede_escribir());
create policy cotizacion_linea_acceso on cotizacion_linea for all
  using (puede_ver_costos()) with check (puede_ver_costos() and puede_escribir());
drop trigger if exists cotizacion_auditoria on cotizacion;
create trigger cotizacion_auditoria after insert or update or delete on cotizacion
  for each row execute function registrar_cambio();

-- Vendido contra costo, por referencia y concepto (USD, sin IGV).
-- costo_real sale de los comprobantes recibidos imputados a la referencia y concepto.
create or replace view v_rentabilidad with (security_invoker = true) as
with prev as (
  select expediente_id, referencia_id, concepto_id,
         sum(case when tipo in ('VENTA', 'VENTA_EXTRA') then cantidad * valor_unitario
                  * case when moneda = 'PEN' then 1 / tipo_cambio else 1 end else 0 end) as vendido,
         sum(case when tipo = 'COSTO' then cantidad * valor_unitario
                  * case when moneda = 'PEN' then 1 / tipo_cambio else 1 end else 0 end) as costo_previsto,
         sum(case when tipo = 'SOBRECOSTO' then cantidad * valor_unitario
                  * case when moneda = 'PEN' then 1 / tipo_cambio else 1 end else 0 end) as sobrecosto_registrado,
         string_agg(causa, ' · ') filter (where tipo = 'SOBRECOSTO' and causa is not null) as causas
  from movimiento_economico where estado <> 'anulado'
  group by expediente_id, referencia_id, concepto_id
), real as (
  select l.expediente_id, l.referencia_id, l.concepto_id,
         sum(signo_comprobante(c.tipo) * (l.subtotal + l.isc)
             * case when c.moneda = 'PEN' then 1 / c.tipo_cambio else 1 end) as costo_real
  from comprobante_linea l join comprobante c on c.id = l.comprobante_id
  where c.sentido = 'RECIBIDO' and c.estado <> 'anulado' and l.expediente_id is not null
  group by l.expediente_id, l.referencia_id, l.concepto_id
)
select coalesce(p.expediente_id, r.expediente_id) as expediente_id,
       coalesce(p.referencia_id, r.referencia_id) as referencia_id,
       coalesce(p.concepto_id, r.concepto_id) as concepto_id,
       round(coalesce(p.vendido, 0), 2) as vendido_usd,
       round(coalesce(p.costo_previsto, 0), 2) as costo_previsto_usd,
       round(coalesce(r.costo_real, 0), 2) as costo_real_usd,
       round(coalesce(p.sobrecosto_registrado, 0), 2) as sobrecosto_usd,
       p.causas
from prev p
full join real r on r.expediente_id = p.expediente_id
  and r.referencia_id is not distinct from p.referencia_id
  and r.concepto_id is not distinct from p.concepto_id;
