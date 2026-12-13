-- MarsLogistics · Los archivos de `documento` pueden vivir en Supabase Storage o en
-- SharePoint/OneDrive de la empresa (Microsoft Graph). Se puede ejecutar sobre una base
-- ya instalada: no borra datos.
alter table documento add column if not exists almacen_archivo text not null default 'supabase';
alter table documento add column if not exists archivo_id text;   -- id del archivo en OneDrive
do $$ begin
  alter table documento add constraint documento_almacen_valido check (almacen_archivo in ('supabase', 'onedrive'));
exception when duplicate_object then null;
end $$;
comment on column documento.ruta_storage is 'Ruta del archivo: en el bucket "documentos" o dentro de la biblioteca de OneDrive';
