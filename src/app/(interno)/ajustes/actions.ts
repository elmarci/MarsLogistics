"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mensajeError, numero, texto, uuid, validar, type ResultadoAccion } from "@/lib/acciones";
import { exigirInterno } from "@/lib/auth";
import { crearClienteServidor } from "@/lib/supabase/server";
import { TIPOS_REFERENCIA } from "@/lib/tipos";

const esquemaEtapa = z.object({
  nombre: z.string().min(1, "es obligatorio"),
  horas_estandar: numero,
  tarea_sugerida: texto,
  responsable_sugerido_id: uuid,
});

export async function guardarEtapa(etapaId: number, _: ResultadoAccion, formData: FormData): Promise<ResultadoAccion> {
  await exigirInterno(["admin"]);
  const v = validar(esquemaEtapa, formData);
  if (v.error !== null) return { error: v.error };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("etapa").update(v.datos).eq("id", etapaId);
  if (error) return { error: mensajeError(error) };
  revalidatePath("/ajustes");
  return { ok: "Etapa guardada." };
}

const esquemaRegla = z.object({
  tipo_origen: z.enum(TIPOS_REFERENCIA),
  etapa_codigo: z.string().min(1, "elige la etapa"),
  tipo_sugerido: z.enum(TIPOS_REFERENCIA),
  descripcion: z.string().min(1, "es obligatorio"),
  tipo_servicio: texto,
});

export async function crearRegla(_: ResultadoAccion, formData: FormData): Promise<ResultadoAccion> {
  await exigirInterno(["admin"]);
  // La etapa llega como "TIPO:CODIGO" desde un solo selector agrupado.
  const [tipo_origen, etapa_codigo] = String(formData.get("etapa") ?? "").split(":");
  formData.set("tipo_origen", tipo_origen ?? "");
  formData.set("etapa_codigo", etapa_codigo ?? "");
  const v = validar(esquemaRegla, formData);
  if (v.error !== null) return { error: v.error };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("regla_siguiente").insert(v.datos);
  if (error) return { error: mensajeError(error) };
  revalidatePath("/ajustes");
  return { ok: "Regla creada." };
}

export async function alternarRegla(reglaId: number, activo: boolean): Promise<ResultadoAccion> {
  await exigirInterno(["admin"]);
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("regla_siguiente").update({ activo }).eq("id", reglaId);
  if (error) return { error: mensajeError(error) };
  revalidatePath("/ajustes");
  return { ok: activo ? "Regla activada." : "Regla desactivada." };
}

export async function borrarRegla(reglaId: number): Promise<ResultadoAccion> {
  await exigirInterno(["admin"]);
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("regla_siguiente").delete().eq("id", reglaId);
  if (error) return { error: mensajeError(error) };
  revalidatePath("/ajustes");
  return { ok: "Regla eliminada." };
}
