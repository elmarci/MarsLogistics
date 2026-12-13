"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mensajeError, numero, texto, validar, type ResultadoAccion } from "@/lib/acciones";
import { borrarArchivo, guardarArchivo } from "@/lib/archivos";
import { crearClienteServidor } from "@/lib/supabase/server";

// Cotización al cliente: se arma con líneas por referencia, se adjunta el PDF enviado y, al aceptarla,
// la base carga la venta (y el costo estimado) al costeo previsto del expediente.
const refrescar = () => revalidatePath("/", "layout");
const MAX_BYTES = 20 * 1024 * 1024;

const esquemaCabecera = z.object({
  moneda: z.enum(["USD", "PEN"]),
  tipo_cambio: numero,
  validez: texto,
  observaciones: texto,
});

const esquemaLinea = z.object({
  referencia_id: z.number().int().positive().nullable(),
  concepto_id: z.number({ invalid_type_error: "elige el concepto" }).int().positive("elige el concepto"),
  descripcion: z.string().nullable(),
  cantidad: z.number().positive("la cantidad debe ser mayor a 0"),
  precio_unitario: z.number().min(0, "el precio no puede ser negativo"),
  costo_unitario: z.number().min(0).nullable(),
});

export async function crearCotizacion(expedienteId: number, _: ResultadoAccion, formData: FormData): Promise<ResultadoAccion> {
  const v = validar(esquemaCabecera, formData);
  if (v.error !== null) return { error: v.error };
  let lineas: z.infer<typeof esquemaLinea>[];
  try {
    const r = z.array(esquemaLinea).min(1, "agrega al menos una línea").safeParse(JSON.parse(String(formData.get("lineas") ?? "[]")));
    if (!r.success) return { error: `Líneas: ${r.error.issues[0]?.message ?? "revisa los datos"}` };
    lineas = r.data;
  } catch {
    return { error: "No se pudieron leer las líneas." };
  }

  const supabase = await crearClienteServidor();
  const { data: exp } = await supabase.from("expediente").select("codigo").eq("id", expedienteId).single();
  if (!exp) return { error: "No se encontró el expediente." };

  // PDF opcional: queda también en Documentos del expediente, tipo "Cotización al cliente".
  let documentoId: number | null = null;
  const archivo = formData.get("archivo");
  if (archivo instanceof File && archivo.size > 0) {
    if (archivo.size > MAX_BYTES) return { error: "El PDF supera 20 MB." };
    let guardado;
    try {
      guardado = await guardarArchivo([exp.codigo, "Cotizaciones"], archivo);
    } catch (e) {
      return { error: `No se pudo subir el PDF: ${(e as Error).message}` };
    }
    const { data: doc, error } = await supabase
      .from("documento")
      .insert({
        expediente_id: expedienteId,
        tipo_documento: "COTIZACION",
        nombre_archivo: archivo.name,
        ruta_storage: guardado.ruta,
        almacen_archivo: guardado.almacen,
        archivo_id: guardado.archivoId,
        tamano_bytes: archivo.size,
      })
      .select("id")
      .single();
    if (error) {
      await borrarArchivo(guardado);
      return { error: mensajeError(error) };
    }
    documentoId = doc.id;
  }

  const { data: cot, error } = await supabase
    .from("cotizacion")
    .insert({
      expediente_id: expedienteId,
      moneda: v.datos.moneda,
      tipo_cambio: v.datos.moneda === "PEN" ? (v.datos.tipo_cambio ?? 1) : 1,
      validez: v.datos.validez,
      observaciones: v.datos.observaciones,
      documento_id: documentoId,
    })
    .select("id, codigo")
    .single();
  if (error) return { error: mensajeError(error) };

  const { error: e2 } = await supabase.from("cotizacion_linea").insert(lineas.map((l) => ({ ...l, cotizacion_id: cot.id })));
  if (e2) {
    await supabase.from("cotizacion").delete().eq("id", cot.id);
    return { error: mensajeError(e2) };
  }
  refrescar();
  return { ok: `${cot.codigo} creada en borrador. Márcala como aceptada cuando el cliente confirme.` };
}

const ESTADOS = ["borrador", "enviada", "aceptada", "rechazada"] as const;

export async function cambiarEstadoCotizacion(cotizacionId: number, estado: (typeof ESTADOS)[number]): Promise<ResultadoAccion> {
  if (!ESTADOS.includes(estado)) return { error: "Estado no válido." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("cotizacion").update({ estado }).eq("id", cotizacionId);
  if (error) return { error: mensajeError(error) };
  refrescar();
  return { ok: estado === "aceptada" ? "Cotización aceptada: la venta ya está en el costeo." : "Estado actualizado." };
}

export async function adjuntarPdfCotizacion(cotizacionId: number, documentoId: number): Promise<ResultadoAccion> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("cotizacion").update({ documento_id: documentoId }).eq("id", cotizacionId);
  if (error) return { error: mensajeError(error) };
  refrescar();
  return { ok: "PDF vinculado." };
}

// Causa de un sobrecosto: queda como línea SOBRECOSTO con quién lo asume, y se ve en la rentabilidad.
const esquemaCausa = z.object({
  causa: z.string({ required_error: "es obligatoria" }).min(3, "describe la causa"),
  sobrecosto_asume: z.enum(["CLIENTE", "MAC"], { errorMap: () => ({ message: "indica quién lo asume" }) }),
  monto: z.coerce.number().positive("debe ser mayor a 0"),
});

export async function registrarCausa(
  expedienteId: number,
  referenciaId: number | null,
  conceptoId: number,
  _: ResultadoAccion,
  formData: FormData,
): Promise<ResultadoAccion> {
  const v = validar(esquemaCausa, formData);
  if (v.error !== null) return { error: v.error };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("movimiento_economico").insert({
    expediente_id: expedienteId,
    referencia_id: referenciaId,
    concepto_id: conceptoId,
    tipo: "SOBRECOSTO",
    cantidad: 1,
    valor_unitario: v.datos.monto,
    moneda: "USD",
    sobrecosto_asume: v.datos.sobrecosto_asume,
    causa: v.datos.causa,
  });
  if (error) return { error: mensajeError(error) };
  refrescar();
  return { ok: "Causa registrada." };
}
