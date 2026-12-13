import "server-only";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearClienteServidor } from "@/lib/supabase/server";

// Dónde viven los archivos de `documento`.
// Si están las variables de Microsoft (MS_*), van a una biblioteca de SharePoint/OneDrive de la
// empresa por Microsoft Graph; si no, al bucket privado "documentos" de Supabase Storage.
// En ambos casos la base guarda solo los datos del archivo y los permisos los decide RLS:
// la app pide el enlace de descarga solo después de leer la fila con la sesión del usuario.

export type Almacen = "supabase" | "onedrive";
export type ArchivoGuardado = { almacen: Almacen; ruta: string; archivoId: string | null };

const ms = {
  tenant: process.env.MS_TENANT_ID,
  cliente: process.env.MS_CLIENT_ID,
  secreto: process.env.MS_CLIENT_SECRET,
  drive: process.env.MS_DRIVE_ID,
  sitio: process.env.MS_SITIO, // p. ej. "empresa.sharepoint.com:/sites/MarsLogistics"
  carpeta: (process.env.MS_CARPETA || "MarsLogistics").replace(/^\/+|\/+$/g, ""),
};

export const almacenActivo = (): Almacen =>
  ms.tenant && ms.cliente && ms.secreto && (ms.drive || ms.sitio) ? "onedrive" : "supabase";

// Nombre seguro para una carpeta o archivo de SharePoint / Storage.
export const limpiarNombre = (n: string) =>
  n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\- ]+/g, "_").trim().slice(-120) || "archivo";

export async function guardarArchivo(carpetas: string[], archivo: File): Promise<ArchivoGuardado> {
  const nombre = `${Date.now()}-${limpiarNombre(archivo.name)}`;
  if (almacenActivo() === "onedrive") {
    const ruta = [ms.carpeta, ...carpetas.map(limpiarNombre), nombre].join("/");
    const item = await subirAGraph(ruta, archivo);
    if (!item?.id) throw new Error("OneDrive no confirmó el archivo (revise MS_SITIO y permisos)");
    return { almacen: "onedrive", ruta, archivoId: item.id };
  }
  const ruta = [...carpetas.map(limpiarNombre), nombre].join("/");
  const supabase = await crearClienteServidor();
  const { error } = await supabase.storage
    .from("documentos")
    .upload(ruta, archivo, { contentType: archivo.type || "application/octet-stream" });
  if (error) throw new Error(error.message);
  return { almacen: "supabase", ruta, archivoId: null };
}

export async function borrarArchivo(a: { almacen: Almacen; ruta: string; archivoId: string | null }) {
  if (a.almacen === "onedrive" && a.archivoId) {
    await graph(`/items/${a.archivoId}`, { method: "DELETE" }).catch(() => undefined);
  } else if (a.almacen === "supabase") {
    const supabase = await crearClienteServidor();
    await supabase.storage.from("documentos").remove([a.ruta]);
  }
}

// URL temporal de descarga. Llamar solo después de comprobar con RLS que el usuario ve el documento.
export async function enlaceDescarga(doc: {
  almacen_archivo: Almacen;
  ruta_storage: string;
  archivo_id: string | null;
  nombre_archivo: string;
}): Promise<string> {
  if (doc.almacen_archivo === "onedrive") {
    if (!doc.archivo_id) throw new Error("Documento sin identificador en OneDrive");
    const r = await graph(`/items/${doc.archivo_id}?select=id,@microsoft.graph.downloadUrl`);
    const url = (await r.json())["@microsoft.graph.downloadUrl"] as string | undefined;
    if (!url) throw new Error("OneDrive no devolvió enlace de descarga");
    return url;
  }
  const { data, error } = await crearClienteAdmin()
    .storage.from("documentos")
    .createSignedUrl(doc.ruta_storage, 120, { download: doc.nombre_archivo });
  if (error || !data) throw new Error(error?.message ?? "No se pudo firmar la descarga");
  return data.signedUrl;
}

// ---------------------------------------------------------------------
// Microsoft Graph (permiso de aplicación, sin usuario conectado)
// ---------------------------------------------------------------------
let token: { valor: string; vence: number } | null = null;
let driveBase: string | null = null;

async function obtenerToken(): Promise<string> {
  if (token && token.vence > Date.now() + 60_000) return token.valor;
  const r = await fetch(`https://login.microsoftonline.com/${ms.tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: ms.cliente!,
      client_secret: ms.secreto!,
      grant_type: "client_credentials",
      scope: "https://graph.microsoft.com/.default",
    }),
    cache: "no-store",
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Microsoft rechazó las credenciales: ${j.error_description ?? j.error ?? r.status}`);
  token = { valor: j.access_token, vence: Date.now() + j.expires_in * 1000 };
  return token.valor;
}

async function base(): Promise<string> {
  if (driveBase) return driveBase;
  if (ms.drive) return (driveBase = `https://graph.microsoft.com/v1.0/drives/${ms.drive}`);
  // Se resuelve una sola vez la biblioteca de documentos principal del sitio.
  const r = await fetch(`https://graph.microsoft.com/v1.0/sites/${ms.sitio}/drive?select=id`, {
    headers: { Authorization: `Bearer ${await obtenerToken()}` },
    cache: "no-store",
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`No se encontró el sitio de SharePoint (${j.error?.message ?? r.status})`);
  return (driveBase = `https://graph.microsoft.com/v1.0/drives/${j.id}`);
}

async function graph(ruta: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(`${await base()}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${await obtenerToken()}`, ...(init.headers ?? {}) },
    cache: "no-store",
  });
  if (!r.ok && r.status !== 404) {
    const t = await r.text();
    throw new Error(`OneDrive respondió ${r.status}: ${t.slice(0, 200)}`);
  }
  return r;
}

const rutaGraph = (ruta: string) => ruta.split("/").map(encodeURIComponent).join("/");
const TROZO = 320 * 1024 * 12; // ~3.75 MB, múltiplo de 320 KiB como pide Graph

async function subirAGraph(ruta: string, archivo: File): Promise<{ id: string }> {
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const conflicto = "@microsoft.graph.conflictBehavior=rename";
  if (bytes.length <= 4 * 1024 * 1024) {
    const r = await graph(`/root:/${rutaGraph(ruta)}:/content?${conflicto}`, {
      method: "PUT",
      headers: { "Content-Type": archivo.type || "application/octet-stream" },
      body: bytes,
    });
    return r.json();
  }
  // Archivos grandes: sesión de carga por partes.
  const s = await graph(`/root:/${rutaGraph(ruta)}:/createUploadSession`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "rename" } }),
  });
  const { uploadUrl } = (await s.json()) as { uploadUrl?: string };
  if (!uploadUrl) throw new Error("OneDrive no abrió la sesión de carga (revise MS_SITIO y permisos)");
  let ultimo: Response | null = null;
  for (let i = 0; i < bytes.length; i += TROZO) {
    const parte = bytes.subarray(i, Math.min(i + TROZO, bytes.length));
    // La URL de la sesión ya viene autorizada: no se envía el token.
    ultimo = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Length": String(parte.length),
        "Content-Range": `bytes ${i}-${i + parte.length - 1}/${bytes.length}`,
      },
      body: parte,
    });
    if (!ultimo.ok) throw new Error(`OneDrive cortó la carga (${ultimo.status})`);
  }
  return ultimo!.json();
}
