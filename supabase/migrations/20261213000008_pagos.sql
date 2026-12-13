-- Fase D: los pagos los aprueba jefatura o gerencia y los paga Finanzas, con la ficha completa
-- para pagar sin preguntar. Comprobantes con pagador y marca de documento del exterior.
-- No destructiva. Los roles nuevos ya existen en instalaciones nuevas (ver 0001).
alter type rol_usuario add value if not exists 'jefatura';
alter type rol_usuario add value if not exists 'gerencia';

-- Las comparaciones usan ::text para poder crearse en la misma transacción que el enum.
create or replace function puede_ver_costos() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(rol_actual()::text in ('admin', 'finanzas', 'operaciones', 'aduanas', 'jefatura', 'gerencia'), false)
$$;
create or replace function puede_aprobar_pagos() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(rol_actual()::text in ('jefatura', 'gerencia'), false)
$$;
create or replace function puede_pagar() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(rol_actual()::text in ('admin', 'finanzas'), false)
$$;

-- Datos bancarios del proveedor (se copian a cada solicitud de pago).
alter table proveedor add column if not exists banco text;
alter table proveedor add column if not exists cuenta_bancaria text;
alter table proveedor add column if not exists cci text;
alter table proveedor add column if not exists cuenta_detracciones text;

-- Ficha de pago y registro del pago.
alter table solicitud_pago add column if not exists beneficiario text;
alter table solicitud_pago add column if not exists ruc_beneficiario text;
alter table solicitud_pago add column if not exists banco text;
alter table solicitud_pago add column if not exists cuenta_bancaria text;
alter table solicitud_pago add column if not exists cci text;
alter table solicitud_pago add column if not exists medio_pago text check (medio_pago in ('TRANSFERENCIA', 'CHEQUE', 'EFECTIVO', 'TARJETA', 'DETRACCION', 'OTRO'));
alter table solicitud_pago add column if not exists numero_operacion text;
alter table solicitud_pago add column if not exists voucher_documento_id bigint references documento (id) on delete set null;
alter table solicitud_pago add column if not exists pagado_por uuid references perfil (id);
alter table solicitud_pago add column if not exists motivo_rechazo text;

-- Comprobantes: quién paga (la empresa o el cliente, p. ej. gastos reembolsables) y si es del exterior.
alter table comprobante add column if not exists pagador text not null default 'EMPRESA' check (pagador in ('EMPRESA', 'CLIENTE'));
alter table comprobante add column if not exists del_exterior boolean not null default false;
comment on column comprobante.del_exterior is 'Documento de un proveedor no domiciliado (sin IGV peruano; puede llevar retención por no domiciliado).';

drop policy if exists solicitud_pago_cambio on solicitud_pago;
create policy solicitud_pago_cambio on solicitud_pago for update
  using (puede_aprobar_pagos() or puede_pagar() or (solicitado_por = auth.uid() and estado = 'solicitada'))
  with check (puede_escribir());

-- Flujo: solicitada → aprobada/rechazada (jefatura o gerencia) → pagada (Finanzas, con n.º de operación).
create or replace function solicitud_pago_controlar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_prov proveedor%rowtype;
begin
  if tg_op = 'INSERT' then
    new.solicitado_por := coalesce(auth.uid(), new.solicitado_por);
    new.estado := 'solicitada';
    new.aprobado_por := null; new.aprobado_en := null; new.pagado_en := null; new.pagado_por := null;
    if new.proveedor_id is not null then
      select * into v_prov from proveedor where id = new.proveedor_id;
      new.beneficiario := coalesce(new.beneficiario, v_prov.razon_social);
      new.ruc_beneficiario := coalesce(new.ruc_beneficiario, v_prov.ruc);
      new.banco := coalesce(new.banco, v_prov.banco);
      new.cuenta_bancaria := coalesce(new.cuenta_bancaria, v_prov.cuenta_bancaria);
      new.cci := coalesce(new.cci, v_prov.cci);
    end if;
    return new;
  end if;
  if new.estado is distinct from old.estado and auth.uid() is not null then
    if new.estado in ('aprobada', 'rechazada') and old.estado = 'solicitada' then
      if not puede_aprobar_pagos() then raise exception 'Solo jefatura o gerencia aprueba o rechaza pagos'; end if;
      new.aprobado_por := auth.uid(); new.aprobado_en := now();
    elsif new.estado = 'pagada' then
      if not puede_pagar() then raise exception 'Solo Finanzas registra el pago'; end if;
      if old.estado <> 'aprobada' then raise exception 'Solo se paga una solicitud aprobada'; end if;
      if coalesce(new.numero_operacion, '') = '' and new.voucher_documento_id is null then
        raise exception 'Indica el número de operación o adjunta el voucher';
      end if;
      new.pagado_en := now(); new.pagado_por := auth.uid();
    elsif new.estado = 'rechazada' and old.estado = 'aprobada' then
      if not (puede_pagar() or puede_aprobar_pagos()) then raise exception 'No puedes devolver esta solicitud'; end if;
    else
      raise exception 'Cambio de estado no permitido: % → %', old.estado, new.estado;
    end if;
  end if;
  if old.estado <> 'solicitada' and (new.monto, new.moneda) is distinct from (old.monto, old.moneda) then
    raise exception 'No se puede cambiar el monto de una solicitud ya revisada';
  end if;
  return new;
end $$;

-- Avisos: a quien aprueba al crearla, a Finanzas al aprobarla y al solicitante en cada cambio.
create or replace function solicitud_pago_notificar() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if tg_op = 'INSERT' then
    for p in select id from perfil where activo and rol::text in ('jefatura', 'gerencia') loop
      perform notificar(p.id, 'Pago por aprobar: ' || new.moneda || ' ' || new.monto, new.concepto, '/pagos');
    end loop;
  elsif new.estado is distinct from old.estado then
    if new.estado = 'aprobada' then
      for p in select id from perfil where activo and rol::text = 'finanzas' loop
        perform notificar(p.id, 'Pago por realizar: ' || new.moneda || ' ' || new.monto, new.concepto, '/pagos?estado=aprobada');
      end loop;
    end if;
    perform notificar(new.solicitado_por, 'Pago ' || new.estado || ': ' || new.concepto,
                      new.moneda || ' ' || new.monto
                      || case when new.estado = 'pagada' and new.numero_operacion is not null then ' · operación ' || new.numero_operacion else '' end
                      || case when new.estado = 'rechazada' and new.motivo_rechazo is not null then ' · ' || new.motivo_rechazo else '' end,
                      '/pagos?estado=' || new.estado);
  end if;
  return new;
end $$;

-- Pagos y cobros de comprobantes: los registra Finanzas (o admin). Al venir de una solicitud
-- aprobada, la marca pagada con el número de operación del pago.
create or replace function pago_comprobante_controlar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not es_finanzas() then
    raise exception 'Solo finanzas registra pagos y cobros';
  end if;
  if new.solicitud_pago_id is not null then
    update solicitud_pago
       set estado = 'pagada', comprobante_id = new.comprobante_id,
           medio_pago = coalesce(medio_pago, case when new.medio = 'RETENCION' then 'OTRO' else new.medio end),
           numero_operacion = coalesce(numero_operacion, new.numero_operacion, 'Pago ' || new.id)
     where id = new.solicitud_pago_id and estado = 'aprobada';
  end if;
  return new;
end $$;

drop policy if exists pago_comprobante_escritura on pago_comprobante;
create policy pago_comprobante_escritura on pago_comprobante for all using (es_finanzas()) with check (es_finanzas());

insert into tipo_documento (codigo, nombre) values ('VOUCHER_PAGO', 'Voucher de pago') on conflict do nothing;
