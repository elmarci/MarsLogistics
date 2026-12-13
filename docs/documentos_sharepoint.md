# Documentos en SharePoint / OneDrive

Por defecto MarsLogistics guarda los archivos (sustentos, facturas, BL, DAM, etc.) en Supabase Storage.
Con estos pasos se guardan en una biblioteca de SharePoint de la empresa (el mismo almacenamiento de OneDrive
de Microsoft 365). La base de datos sigue guardando solo los datos del documento y los permisos de quién lo ve.

Los archivos quedan ordenados así, para que el equipo también los encuentre desde SharePoint u OneDrive:

```
MarsLogistics/
  EXP260001/
    General/           documentos del expediente
    SEA260001/         documentos de la referencia de carga
    ADU260001/
```

> Recomendación: usar un **sitio de SharePoint** dedicado y no el OneDrive personal de una persona.
> Si esa persona deja la empresa, su OneDrive se elimina con su cuenta.

## Paso 1 · Crear el sitio (TI, 5 minutos)

1. En SharePoint → **Crear sitio** → *Sitio de grupo* o *Sitio de comunicación*.
2. Nombre: `MarsLogistics`. La dirección queda como `https://<empresa>.sharepoint.com/sites/MarsLogistics`.
3. La biblioteca *Documentos* del sitio es donde la app creará la carpeta `MarsLogistics`.

## Paso 2 · Registrar la aplicación en Microsoft Entra (TI, administrador)

1. Entrar a <https://entra.microsoft.com> → **Identidad → Aplicaciones → Registros de aplicaciones → Nuevo registro**.
2. Nombre `MarsLogistics`, *Solo cuentas de este directorio*, sin URI de redirección → **Registrar**.
3. Anotar de la pantalla *Información general*: **Id. de aplicación (cliente)** e **Id. de directorio (inquilino)**.
4. **Certificados y secretos → Nuevo secreto de cliente** (vigencia 24 meses). Copiar el **Valor** en ese momento;
   después ya no se muestra. Anotar en el calendario la fecha de vencimiento para renovarlo.
5. **Permisos de API → Agregar un permiso → Microsoft Graph → Permisos de aplicación**. Elegir una opción:
   - **Recomendada: `Sites.Selected`**. La app solo podrá tocar el sitio MarsLogistics. Requiere el paso 3.
   - Más simple: `Sites.ReadWrite.All`. La app podría escribir en todos los sitios de la empresa.
6. Pulsar **Conceder consentimiento de administrador para <empresa>**.

## Paso 3 · Dar acceso solo al sitio (solo si eligieron `Sites.Selected`)

Un administrador global ejecuta en PowerShell (módulo PnP.PowerShell):

```powershell
Connect-PnPOnline -Url "https://<empresa>.sharepoint.com/sites/MarsLogistics" -Interactive
Grant-PnPAzureADAppSitePermission -AppId "<Id. de aplicación>" -DisplayName "MarsLogistics" `
  -Site "https://<empresa>.sharepoint.com/sites/MarsLogistics" -Permissions Write
```

(Alternativa sin PowerShell: Graph Explorer, `POST https://graph.microsoft.com/v1.0/sites/<empresa>.sharepoint.com:/sites/MarsLogistics:/permissions`
con `{"roles":["write"],"grantedToIdentities":[{"application":{"id":"<Id. de aplicación>","displayName":"MarsLogistics"}}]}`.)

## Paso 4 · Cargar las variables en Railway

En Railway → servicio MarsLogistics → **Variables**. Los valores se escriben solo ahí, nunca por chat ni correo.

| Variable | Valor |
|---|---|
| `MS_TENANT_ID` | Id. de directorio (inquilino) |
| `MS_CLIENT_ID` | Id. de aplicación (cliente) |
| `MS_CLIENT_SECRET` | Valor del secreto |
| `MS_SITIO` | `<empresa>.sharepoint.com:/sites/MarsLogistics` |
| `MS_CARPETA` | Opcional. Carpeta raíz; por defecto `MarsLogistics` |

(`MS_DRIVE_ID` reemplaza a `MS_SITIO` si quieren apuntar a una biblioteca concreta por su id.)

Railway vuelve a desplegar solo. Desde ese momento los archivos nuevos van a SharePoint.

## Paso 5 · Actualizar la base (una sola vez)

En Supabase → **SQL Editor**, pegar y ejecutar
`supabase/migrations/20261213000005_documentos_onedrive.sql`. No borra datos: solo agrega dos columnas a `documento`.
(Si reinstalan desde `supabase/instalacion_completa.sql`, ya viene incluido.)

## Qué pasa con lo anterior

- Los documentos ya subidos a Supabase siguen descargándose normalmente; cada documento recuerda dónde está.
- Si se quitan las variables `MS_*`, los nuevos vuelven a Supabase sin perder nada.

## Probar

1. Abrir un expediente → pestaña Documentos → subir un PDF.
2. Ver que aparece en SharePoint en `MarsLogistics/<EXP>/General/`.
3. Pulsar el documento en la app: debe descargarse.

Si falla la subida, el mensaje de la app indica el error de Microsoft (por ejemplo, permisos sin consentimiento
o secreto vencido).
