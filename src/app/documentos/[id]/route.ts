import { NextResponse } from "next/server";
import { enlaceDescarga, type Almacen } from "@/lib/archivos";
import { crearClienteServidor } from "@/lib/supabase/server";

// Descarga de un documento. Primero se lee la fila con la sesión del usuario (RLS decide si
// puede verla: interno, o cliente con documento validado y visible); solo entonces se pide
// un enlace temporal al almacén (Supabase Storage u OneDrive).
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const { data: doc } = await supabase
    .from("documento")
    .select("ruta_storage, nombre_archivo, almacen_archivo, archivo_id")
    .eq("id", Number(id))
    .maybeSingle();
  if (!doc) return new NextResponse("Documento no encontrado", { status: 404 });
  try {
    const url = await enlaceDescarga({ ...doc, almacen_archivo: doc.almacen_archivo as Almacen });
    return NextResponse.redirect(url);
  } catch (e) {
    console.error("descarga", id, e);
    return new NextResponse("No se pudo generar la descarga", { status: 502 });
  }
}
