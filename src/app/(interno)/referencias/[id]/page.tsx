import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Calculator, HandCoins, Ship, FileText, Info, LayoutDashboard, ListChecks, MessageSquare, Pencil, Route, Settings2, Wallet } from "lucide-react";
import { Formulario } from "@/components/Formulario";
import { Pestanas } from "@/components/Pestanas";
import { Seccion } from "@/components/Seccion";
import { Ventana } from "@/components/Ventana";
import { Bitacora, type Comentario } from "@/components/operacion/Bitacora";
import { ListaCotizaciones, Rentabilidad, type Cotizacion, type FilaRentabilidad } from "@/components/operacion/Cotizacion";
import { NuevoCosteo, ResumenCosteo, TablaCosteo, type LineaCosteo, type Resumen } from "@/components/operacion/Costeo";
import { PanelDocumentos, type Documento, type Requerido } from "@/components/operacion/Documentos";
import { CambiarEtapa, LineaEtapas, type Paso } from "@/components/operacion/Etapas";
import { ListaPagos, NuevaSolicitud, type SolicitudPago } from "@/components/operacion/Pagos";
import { ListaTareas, NuevaTarea, type Tarea } from "@/components/operacion/Tareas";
import { AreaTexto, Casilla, Dato, Encabezado, IconoTipo, Insignia, Selector, fecha } from "@/components/ui";
import { exigirInterno, puedeEscribir, puedeVerCostos } from "@/lib/auth";
import { catalogos } from "@/lib/catalogos";
import { equipo, etapasPorTipo } from "@/lib/operacion";
import { crearClienteServidor } from "@/lib/supabase/server";
import { INFO_TIPO, type TipoReferencia } from "@/lib/tipos";
import { actualizarReferencia, cambiarEtapa } from "../actions";
import { Dudas, FormAduana, FormAlmacenaje, FormCarga, FormTransporte, Stock, Unidades } from "../DetalleTipo";

export const metadata = { title: "Referencia" };

const TABLA: Record<TipoReferencia, string> = {
  CARGA_MARITIMA: "ref_carga",
  CARGA_AEREA: "ref_carga",
  ADUANA: "ref_aduana",
  TRANSPORTE: "ref_transporte",
  ALMACENAJE: "ref_almacenaje",
};

export default async function ReferenciaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pestana?: string }>;
}) {
  const perfil = await exigirInterno();
  const refId = Number((await params).id);
  const { pestana } = await searchParams;
  const supabase = await crearClienteServidor();
  const escribe = puedeEscribir(perfil);
  const costos = puedeVerCostos(perfil);

  const { data: r } = await supabase
    .from("referencia")
    .select(
      "*, expediente:expediente_id(id, codigo, descripcion, cliente:cliente_id(razon_social, nombre_comercial)), responsable:responsable_id(nombre), proveedor:proveedor_id(nombre_corto, razon_social), origen:referencia_origen_id(id, codigo)",
    )
    .eq("id", refId)
    .maybeSingle();
  if (!r) notFound();
  const tipo = r.tipo as TipoReferencia;
  const exp = r.expediente as { id: number; codigo: string; descripcion: string | null; cliente: { razon_social: string; nombre_comercial: string | null } | null };

  const [todas, historial, detalle, documentos, requeridos, tareas, comentarios, pagos, costeo, resumen, c, gente, hijas, carga, cotizaciones, rentabilidad] = await Promise.all([
    etapasPorTipo(),
    supabase.from("referencia_etapa").select("etapa_id, inicio, fin").eq("referencia_id", refId).order("inicio"),
    supabase.from(TABLA[tipo]).select("*").eq("referencia_id", refId).maybeSingle(),
    supabase
      .from("documento")
      .select("id, referencia_id, tipo_documento, nombre_archivo, estado, observacion, visible_cliente, vencimiento, creado_en, subido:subido_por(nombre)")
      .eq("referencia_id", refId)
      .order("creado_en", { ascending: false }),
    supabase
      .from("documento_requerido")
      .select("tipo_documento, obligatorio, td:tipo_documento(nombre), etapa:desde_etapa_id(orden)")
      .eq("tipo", tipo),
    supabase
      .from("tarea")
      .select("id, titulo, descripcion, vence_en, estado, asignado:asignado_a(nombre)")
      .eq("referencia_id", refId)
      .order("estado")
      .order("vence_en", { nullsFirst: false }),
    supabase
      .from("comentario")
      .select("id, texto, creado_en, autor:autor_id(nombre)")
      .eq("referencia_id", refId)
      .order("creado_en", { ascending: false })
      .limit(60),
    supabase
      .from("solicitud_pago")
      .select("id, concepto, monto, moneda, estado, fecha_limite, creado_en, observacion, proveedor:proveedor_id(nombre_corto, razon_social), solicitante:solicitado_por(nombre)")
      .eq("referencia_id", refId)
      .order("creado_en", { ascending: false }),
    costos
      ? supabase
          .from("movimiento_economico")
          .select("id, tipo, cantidad, valor_unitario, moneda, tipo_cambio, sobrecosto_asume, causa, estado, concepto:concepto_id(nombre), proveedor:proveedor_id(nombre_corto, razon_social)")
          .eq("referencia_id", refId)
          .order("creado_en")
      : Promise.resolve({ data: [] }),
    costos ? supabase.from("v_costeo").select("*").eq("referencia_id", refId).maybeSingle() : Promise.resolve({ data: null }),
    catalogos(),
    equipo(),
    supabase.from("referencia").select("id, codigo, tipo").eq("referencia_origen_id", refId).order("codigo"),
    // Datos de la carga del mismo expediente, para no volver a digitarlos en aduana, transporte o almacén.
    tipo === "CARGA_MARITIMA" || tipo === "CARGA_AEREA"
      ? Promise.resolve({ data: null })
      : supabase
          .from("referencia")
          .select("id, codigo, ref_carga(mbl, hbl, nave_viaje, condicion, puerto_origen, puerto_destino, eta, fecha_llegada, terminal:terminal_id(nombre_corto, razon_social))")
          .eq("expediente_id", exp.id)
          .in("tipo", ["CARGA_MARITIMA", "CARGA_AEREA"])
          .neq("estado", "anulada")
          .limit(1)
          .maybeSingle(),
    costos
      ? supabase
          .from("cotizacion")
          .select("id, codigo, estado, moneda, fecha, validez, documento_id, observaciones, aceptada_en, cotizacion_linea(id, referencia_id, descripcion, cantidad, precio_unitario, costo_unitario, concepto:concepto_id(nombre))")
          .eq("expediente_id", exp.id)
          .order("creado_en", { ascending: false })
      : Promise.resolve({ data: [] }),
    costos ? supabase.from("v_rentabilidad").select("*").eq("referencia_id", refId) : Promise.resolve({ data: [] }),
  ]);

  const etapas = todas[tipo];
  const actual = etapas.find((e) => e.id === r.etapa_id);
  const siguienteOrden = (actual?.orden ?? 0) + 1;
  const docs = (documentos.data ?? []) as unknown as Documento[];
  const reqs: Requerido[] = (requeridos.data ?? []).map((q) => ({
    tipo_documento: q.tipo_documento,
    obligatorio: q.obligatorio,
    nombre: (q.td as unknown as { nombre: string } | null)?.nombre ?? q.tipo_documento,
    desde_orden: (q.etapa as unknown as { orden: number } | null)?.orden ?? null,
  }));
  const tiene = new Set(docs.filter((d) => d.estado !== "rechazado").map((d) => d.tipo_documento));
  const faltantes = reqs.filter((q) => q.obligatorio && (q.desde_orden ?? 0) <= siguienteOrden && !tiene.has(q.tipo_documento)).map((q) => q.nombre);
  const d = detalle.data as Record<string, string | number | boolean | null> | null;
  const soloLectura = !escribe || r.estado === "anulada";

  // Datos específicos por tipo
  let especifico: React.ReactNode = null;
  if (tipo === "CARGA_MARITIMA" || tipo === "CARGA_AEREA") {
    especifico = <FormCarga id={refId} d={d} c={c} aerea={tipo === "CARGA_AEREA"} soloLectura={soloLectura} />;
  } else if (tipo === "ADUANA") {
    const { data: dudas } = await supabase.from("duda_razonable").select("id, numero_notificacion, descripcion, plazo_respuesta, estado").eq("referencia_id", refId);
    especifico = (
      <div className="space-y-5">
        <FormAduana id={refId} d={d} soloLectura={soloLectura} />
        <div>
          <p className="etiqueta">Duda razonable</p>
          <Dudas id={refId} dudas={dudas ?? []} escribe={!soloLectura} />
        </div>
      </div>
    );
  } else if (tipo === "TRANSPORTE") {
    const [{ data: unidades }, { data: conts }] = await Promise.all([
      supabase
        .from("transporte_unidad")
        .select("id, placa_tracto, placa_carreta, conductor, bultos, precinto, gre_remitente, gre_transportista, salida, llegada, contenedor:contenedor_id(numero)")
        .eq("referencia_id", refId)
        .order("id"),
      supabase.from("contenedor").select("id, numero").eq("expediente_id", exp.id).order("numero"),
    ]);
    especifico = (
      <div className="space-y-5">
        <FormTransporte id={refId} d={d} c={c} soloLectura={soloLectura} />
        <div>
          <p className="etiqueta">Unidades</p>
          <Unidades
            id={refId}
            unidades={(unidades ?? []) as never}
            contenedores={(conts ?? []).map((k) => ({ value: k.id, label: k.numero }))}
            escribe={!soloLectura}
          />
        </div>
      </div>
    );
  } else if (tipo === "ALMACENAJE") {
    const [{ data: stock }, { data: movs }] = await Promise.all([
      supabase.from("v_stock_almacenaje").select("*").eq("referencia_id", refId).maybeSingle(),
      supabase.from("movimiento_stock").select("id, tipo, bultos, fecha, observacion").eq("referencia_id", refId).order("fecha", { ascending: false }),
    ]);
    especifico = (
      <div className="space-y-5">
        <FormAlmacenaje id={refId} d={d} c={c} soloLectura={soloLectura} />
        <Stock id={refId} stock={stock} movimientos={movs ?? []} c={c} equipo={gente} escribe={!soloLectura} />
      </div>
    );
  }

  const listaTareas = (tareas.data ?? []) as unknown as Tarea[];
  const listaPagos = (pagos.data ?? []) as unknown as SolicitudPago[];
  const listaComentarios = (comentarios.data ?? []) as unknown as Comentario[];
  const observados = docs.filter((x) => x.estado === "observado").length;
  const tareasAbiertas = listaTareas.filter((t) => t.estado === "pendiente" || t.estado === "en_proceso").length;
  const pagosEnTramite = listaPagos.filter((x) => x.estado === "solicitada" || x.estado === "aprobada").length;
  const icono = (I: typeof Pencil) => <I className="h-4 w-4" strokeWidth={1.8} />;
  const prov = r.proveedor as { nombre_corto: string | null; razon_social: string } | null;

  type Carga = {
    mbl: string | null; hbl: string | null; nave_viaje: string | null; condicion: string; puerto_origen: string | null;
    puerto_destino: string | null; eta: string | null; fecha_llegada: string | null;
    terminal: { nombre_corto: string | null; razon_social: string } | null;
  };
  const cg = carga.data as { id: number; codigo: string; ref_carga: Carga | null } | null;
  const dc = cg?.ref_carga ?? null;
  const herencia = cg && dc && (
    <Seccion
      titulo="Datos de la carga"
      icono={Ship}
      extra={
        <Link href={`/referencias/${cg.id}?pestana=operacion`} className="codigo text-xs text-marca hover:underline">
          {cg.codigo}
        </Link>
      }
    >
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Dato titulo="BL / guía master" valor={dc.mbl} mono />
        <Dato titulo="BL / guía hija" valor={dc.hbl} mono />
        <Dato titulo="Nave / viaje" valor={dc.nave_viaje} />
        <Dato titulo="Condición" valor={dc.condicion} />
        <Dato titulo="Origen" valor={dc.puerto_origen} />
        <Dato titulo="Destino" valor={dc.puerto_destino} />
        <Dato titulo="Terminal" valor={dc.terminal ? (dc.terminal.nombre_corto ?? dc.terminal.razon_social) : null} />
        <Dato titulo="Llegada" valor={fecha(dc.fecha_llegada ?? dc.eta)} />
      </dl>
      <p className="mt-3 text-xs text-tenue">Se leen de la referencia de carga; si cambian allá, se actualizan aquí.</p>
    </Seccion>
  );

  const resumenPestana = (
    <div className="space-y-4">
      <Seccion titulo={`Etapa ${actual?.orden ?? "—"} de ${etapas.length} · ${actual?.nombre ?? ""}`} icono={Route}>
        <LineaEtapas etapas={etapas} actualId={r.etapa_id} historial={(historial.data ?? []) as Paso[]} estado={r.estado} />
        {!soloLectura && (
          <div className="mt-4 border-t border-borde pt-4">
            <CambiarEtapa etapas={etapas} actualId={r.etapa_id} accion={cambiarEtapa.bind(null, refId)} faltantes={faltantes} />
          </div>
        )}
      </Seccion>
      {faltantes.length > 0 && r.estado === "activa" && (
        <p className="flex items-start gap-2 rounded-lg border border-aviso/40 bg-aviso/10 p-3 text-sm text-aviso">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Para avanzar faltan: {faltantes.join(", ")}.{" "}
            <Link href="?pestana=documentos" className="font-medium underline">Subir documentos</Link>
          </span>
        </p>
      )}
      <Seccion titulo="Resumen" icono={Info}>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Dato titulo="Responsable" valor={(r.responsable as { nombre: string } | null)?.nombre} />
          <Dato titulo="Proveedor" valor={prov ? (prov.nombre_corto ?? prov.razon_social) : null} />
          <Dato
            titulo="Viene de"
            valor={
              r.origen ? (
                <Link href={`/referencias/${(r.origen as { id: number }).id}`} className="codigo text-marca">
                  {(r.origen as { codigo: string }).codigo}
                </Link>
              ) : null
            }
          />
          <Dato
            titulo="Generó"
            valor={
              (hijas.data ?? []).length ? (
                <span className="flex flex-wrap gap-1">
                  {(hijas.data ?? []).map((h) => (
                    <Link key={h.id} href={`/referencias/${h.id}`} className="codigo text-marca">
                      {h.codigo}
                    </Link>
                  ))}
                </span>
              ) : null
            }
          />
        </dl>
      </Seccion>
    </div>
  );

  const costosPestana = (
    <div className="space-y-4">
      <Seccion titulo="Solicitudes de pago" icono={Wallet} extra={escribe && (
        <NuevaSolicitud
          expedienteId={exp.id}
          referenciaId={refId}
          proveedores={c.proveedores}
          documentos={docs.map((x) => ({ value: x.id, label: `${x.tipo_documento} · ${x.nombre_archivo}` }))}
        />
      )}>
        <ListaPagos pagos={listaPagos} aprueba={perfil.rol === "finanzas"} />
      </Seccion>
      {costos && (
        <Seccion titulo="Lo cotizado al cliente" icono={HandCoins}>
          <ListaCotizaciones cotizaciones={(cotizaciones.data ?? []) as unknown as Cotizacion[]} puedeEscribir={false} codigos={new Map([[refId, r.codigo]])} soloReferencia={refId} />
        </Seccion>
      )}
      {costos && (
        <Seccion titulo="Vendido contra costo" icono={Calculator}>
          <Rentabilidad
            filas={(rentabilidad.data ?? []) as FilaRentabilidad[]}
            codigos={new Map([[refId, r.codigo]])}
            conceptos={new Map(c.conceptos.map((x) => [x.value, x.label]))}
            expedienteId={exp.id}
            puedeEscribir={escribe}
          />
        </Seccion>
      )}
      {costos && (
        <Seccion titulo="Costeo de la referencia" icono={Calculator} extra={escribe && <NuevoCosteo expedienteId={exp.id} referenciaId={refId} conceptos={c.conceptos} proveedores={c.proveedores} />}>
          <div className="space-y-4">
            <ResumenCosteo r={resumen.data as Resumen | null} />
            <TablaCosteo lineas={(costeo.data ?? []) as unknown as LineaCosteo[]} puedeEscribir={escribe} />
          </div>
        </Seccion>
      )}
    </div>
  );

  return (
    <>
      <Encabezado
        etiqueta={INFO_TIPO[tipo].nombre}
        titulo={
          <span className="flex items-center gap-3">
            <IconoTipo tipo={tipo} className="h-6 w-6 text-marca" />
            <span className="codigo">{r.codigo}</span>
          </span>
        }
        detalle={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={`/expedientes/${exp.id}`} className="codigo text-marca hover:underline">
              {exp.codigo}
            </Link>
            <span>· {exp.cliente?.nombre_comercial ?? exp.cliente?.razon_social}</span>
            {r.descripcion && <span>· {r.descripcion}</span>}
          </span>
        }
      >
        {r.estado !== "activa" && <Insignia tono={r.estado === "anulada" ? "alerta" : "apagado"}>{r.estado}</Insignia>}
        {!r.visible_cliente && <Insignia tono="apagado">Oculta al cliente</Insignia>}
        {escribe && (
          <Ventana boton="Editar" titulo={`Editar ${r.codigo}`} descripcion="Responsable, proveedor y visibilidad en el portal." lado="panel" icono={icono(Pencil)}>
            <Formulario accion={actualizarReferencia.bind(null, refId)}>
              <Selector name="responsable_id" label="Responsable" opciones={gente} defaultValue={r.responsable_id} />
              <Selector name="proveedor_id" label="Proveedor principal" opciones={c.proveedores} defaultValue={r.proveedor_id} />
              <AreaTexto name="descripcion" label="Descripción" defaultValue={r.descripcion} filas={2} />
              <Casilla name="visible_cliente" label="El cliente ve esta referencia en su portal" defaultChecked={r.visible_cliente} />
              <div className="rounded-lg border border-alerta/30 bg-alerta/5 p-3">
                <Casilla name="anulada" label="Anular referencia (deja de contar en el avance)" defaultChecked={r.estado === "anulada"} />
              </div>
            </Formulario>
          </Ventana>
        )}
      </Encabezado>

      <Pestanas
        inicial={pestana}
        pestanas={[
          { id: "resumen", etiqueta: "Etapas", icono: icono(LayoutDashboard), alerta: faltantes.length > 0, contador: faltantes.length || undefined, contenido: resumenPestana },
          {
            id: "operacion",
            etiqueta: "Operación",
            icono: icono(Settings2),
            contenido: (
              <div className="space-y-4">
                {herencia}
                <Seccion titulo="Datos de la operación" icono={Settings2}>{especifico}</Seccion>
              </div>
            ),
          },
          {
            id: "documentos",
            etiqueta: "Documentos",
            icono: icono(FileText),
            contador: docs.length,
            alerta: observados > 0,
            contenido: (
              <Seccion titulo="Documentos" icono={FileText}>
                <PanelDocumentos expedienteId={exp.id} referenciaId={refId} documentos={docs} requeridos={reqs} tipos={c.tiposDocumento} puedeEscribir={escribe} />
              </Seccion>
            ),
          },
          {
            id: "tareas",
            etiqueta: "Tareas",
            icono: icono(ListChecks),
            contador: tareasAbiertas,
            contenido: (
              <Seccion titulo="Tareas" icono={ListChecks} extra={escribe && <NuevaTarea expedienteId={exp.id} referenciaId={refId} equipo={gente} />}>
                <ListaTareas tareas={listaTareas} puedeEscribir={escribe} />
              </Seccion>
            ),
          },
          {
            id: "bitacora",
            etiqueta: "Bitácora",
            icono: icono(MessageSquare),
            contador: listaComentarios.length,
            contenido: (
              <Seccion titulo="Bitácora" icono={MessageSquare}>
                <Bitacora expedienteId={exp.id} referenciaId={refId} comentarios={listaComentarios} puedeEscribir={escribe} alias={gente.map((g) => g.alias)} />
              </Seccion>
            ),
          },
          { id: "costos", etiqueta: costos ? "Costos y pagos" : "Pagos", icono: icono(Wallet), contador: pagosEnTramite, contenido: costosPestana },
        ]}
      />
    </>
  );
}
