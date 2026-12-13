import { crearClienteServidor } from "@/lib/supabase/server";
import type { Etapa, TipoReferencia } from "@/lib/tipos";

// Catálogo de etapas agrupado por tipo de referencia, en orden de flujo.
export async function etapasPorTipo(): Promise<Record<TipoReferencia, Etapa[]>> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("etapa")
    .select("id, tipo, orden, codigo, nombre, horas_estandar, es_final")
    .order("tipo")
    .order("orden");
  const r = { CARGA_MARITIMA: [], CARGA_AEREA: [], ADUANA: [], TRANSPORTE: [], ALMACENAJE: [] } as Record<TipoReferencia, Etapa[]>;
  for (const e of (data ?? []) as Etapa[]) r[e.tipo].push(e);
  return r;
}

// Personal interno activo, para asignar responsables y tareas.
export async function equipo() {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("perfil")
    .select("id, nombre, email, rol")
    .eq("activo", true)
    .neq("rol", "cliente")
    .order("nombre");
  return (data ?? []).map((p) => ({ value: p.id as string, label: p.nombre as string, alias: (p.email as string).split("@")[0] }));
}

export type Avance = {
  id: number;
  expediente_id: number;
  tipo: TipoReferencia;
  codigo: string;
  estado: "activa" | "cerrada" | "anulada";
  responsable_id: string | null;
  visible_cliente: boolean;
  etapa_id: number | null;
  etapa: string | null;
  etapa_orden: number | null;
  total_etapas: number;
  horas_estandar: number | null;
  etapa_desde: string | null;
  horas_en_etapa: number | null;
};

export const demorada = (a: Pick<Avance, "estado" | "horas_estandar" | "horas_en_etapa">) =>
  a.estado === "activa" && a.horas_estandar !== null && (a.horas_en_etapa ?? 0) > a.horas_estandar;

// Reglas de paso siguiente: cuando una referencia llega a cierta etapa se sugiere crear otra.
export type Regla = {
  id: number;
  tipo_origen: TipoReferencia;
  etapa_codigo: string;
  tipo_sugerido: TipoReferencia;
  descripcion: string;
  tipo_servicio: string | null;
  activo: boolean;
};
export type RefBreve = { id: number; codigo: string; tipo: TipoReferencia; estado: string; etapa_orden: number | null; tipo_servicio: string | null };
export type Sugerencia = { origen: RefBreve; etapa: string; regla: Regla };

export async function reglasSiguiente(soloActivas = true): Promise<Regla[]> {
  const supabase = await crearClienteServidor();
  let q = supabase.from("regla_siguiente").select("*").order("tipo_origen").order("id");
  if (soloActivas) q = q.eq("activo", true);
  const { data } = await q;
  return (data ?? []) as Regla[];
}

export function sugerirSiguientes(
  refs: RefBreve[],
  reglas: Regla[],
  etapas: Record<TipoReferencia, Etapa[]>,
  hayContenedores: boolean,
): Sugerencia[] {
  const vivas = refs.filter((r) => r.estado !== "anulada");
  const salida: Sugerencia[] = [];
  for (const regla of reglas) {
    const etapa = etapas[regla.tipo_origen]?.find((e) => e.codigo === regla.etapa_codigo);
    if (!etapa) continue;
    if (regla.tipo_servicio === "DEVOLUCION_VACIO" && !hayContenedores) continue;
    const yaExiste = vivas.some(
      (x) => x.tipo === regla.tipo_sugerido && (regla.tipo_servicio ? x.tipo_servicio === regla.tipo_servicio : true),
    );
    if (yaExiste) continue;
    const origen = vivas.find((r) => r.tipo === regla.tipo_origen && (r.etapa_orden ?? 0) >= etapa.orden);
    if (origen) salida.push({ origen, etapa: etapa.nombre, regla });
  }
  return salida;
}
