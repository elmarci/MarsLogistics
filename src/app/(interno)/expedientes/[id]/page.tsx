import Link from "next/link";
import { notFound } from "next/navigation";
import { Boxes, Calculator, HandCoins, FileText, GitBranch, LayoutDashboard, ListChecks, MessageSquare, Pencil, Plus, Wallet, Zap } from "lucide-react";
import { Formulario } from "@/components/Formulario";
import { Pestanas } from "@/components/Pestanas";
import { Seccion } from "@/components/Seccion";
import { Ventana } from "@/components/Ventana";
import { Bitacora, type Comentario } from "@/components/operacion/Bitacora";
import { Liquidacion, ListaCotizaciones, Rentabilidad, type Cotizacion, type FilaRentabilidad } from "@/components/operacion/Cotizacion";
import { NuevaCotizacion } from "@/components/operacion/NuevaCotizacion";
import { NuevoCosteo, ResumenCosteo, TablaCosteo, type LineaCosteo, type Resumen } from "@/components/operacion/Costeo";
import { PanelDocumentos, type Documento } from "@/components/operacion/Documentos";
import { ListaPagos, NuevaSolicitud, type SolicitudPago } from "@/components/operacion/Pagos";
import { ListaTareas, NuevaTarea, type Tarea } from "@/components/operacion/Tareas";
import { Dato, Encabezado, IconoTipo, Insignia, Kpi, Vacio, dinero, fecha } from "@/components/ui";
import { exigirInterno, puedeEscribir, puedeVerCostos } from "@/lib/auth";
import { catalogos } from "@/lib/catalogos";
import { equipo, etapasPorTipo, reglasSiguiente, sugerirSiguientes, type Avance, type RefBreve } from "@/lib/operacion";
import { crearClienteServidor } from "@/lib/supabase/server";
import { ETIQUETA_ESTADO_EXPEDIENTE, INFO_TIPO, TIPOS_REFERENCIA, TIPOS_SERVICIO_TRANSPORTE, type EstadoExpediente } from "@/lib/tipos";
import { actualizarExpediente, agregarContenedores, agregarReferencia, cambiarEstadoContenedor } from "../actions";
import { CamposExpediente } from "../CamposExpediente";
import { LineaReferencias } from "../Linea";

export const metadata = { title: "Expediente" };

const ESTADOS_CONTENEDOR = {
  en_transito: "En tránsito",
  en_puerto: "En puerto",
  retirado: "Retirado",
  en_almacen: "En almacén",
  vaciado: "Vaciado",
  devuelto: "Vacío devuelto",
};

export default async function ExpedientePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pestana?: string }>;
}) {
  const perfil = await exigirInterno();
  const expedienteId = Number((await params).id);
  const { pestana } = await searchParams;
  const supabase = await crearClienteServidor();
  const escribe = puedeEscribir(perfil);
  const costos = puedeVerCostos(perfil);

  // Todo en paralelo: cada consulta es un viaje a Supabase.
  const [{ data: e }, avances, contenedores, documentos, tareas, comentarios, pagos, costeo, resumen, c, gente, comprobantes, reglas, etapas, servicios, cotizaciones, rentabilidad] = await Promise.all([
    supabase
      .from("expediente")
      .select("*, cliente:cliente_id(razon_social, nombre_comercial), sede:sede_destino_id(nombre), producto:producto_id(descripcion, es_matpel, numero_onu), responsable:responsable_id(nombre)")
      .eq("id", expedienteId)
      .maybeSingle(),
    supabase.from("v_referencia_avance").select("*").eq("expediente_id", expedienteId).order("codigo"),
    supabase.from("contenedor").select("*").eq("expediente_id", expedienteId).order("numero"),
    supabase
      .from("documento")
      .select("id, referencia_id, tipo_documento, nombre_archivo, estado, observacion, visible_cliente, vencimiento, creado_en, subido:subido_por(nombre)")
      .eq("expediente_id", expedienteId)
      .order("creado_en", { ascending: false }),
    supabase
      .from("tarea")
      .select("id, titulo, descripcion, vence_en, estado, asignado:asignado_a(nombre), referencia:referencia_id(id, codigo)")
      .eq("expediente_id", expedienteId)
      .order("estado")
      .order("vence_en", { nullsFirst: false }),
    supabase
      .from("comentario")
      .select("id, texto, creado_en, autor:autor_id(nombre), referencia:referencia_id(codigo)")
      .eq("expediente_id", expedienteId)
      .order("creado_en", { ascending: false })
      .limit(60),
    supabase
      .from("solicitud_pago")
      .select("id, concepto, monto, moneda, estado, fecha_limite, creado_en, observacion, proveedor:proveedor_id(nombre_corto, razon_social), solicitante:solicitado_por(nombre), referencia:referencia_id(id, codigo)")
      .eq("expediente_id", expedienteId)
      .order("creado_en", { ascending: false }),
    costos
      ? supabase
          .from("movimiento_economico")
          .select("id, tipo, cantidad, valor_unitario, moneda, tipo_cambio, sobrecosto_asume, causa, estado, concepto:concepto_id(nombre), proveedor:proveedor_id(nombre_corto, razon_social), referencia:referencia_id(codigo)")
          .eq("expediente_id", expedienteId)
          .order("creado_en")
      : Promise.resolve({ data: [] }),
    costos ? supabase.from("v_costeo_expediente").select("*").eq("expediente_id", expedienteId).maybeSingle() : Promise.resolve({ data: null }),
    catalogos(),
    equipo(),
    costos
      ? supabase
          .from("comprobante")
          .select("id, sentido, tipo, serie, numero, razon_social_contraparte, total, moneda, estado, fecha_emision")
          .eq("expediente_id", expedienteId)
          .order("fecha_emision", { ascending: false })
      : Promise.resolve({ data: [] }),
    reglasSiguiente(),
    etapasPorTipo(),
    supabase.from("referencia").select("id, ref_transporte(tipo_servicio)").eq("expediente_id", expedienteId),
    costos
      ? supabase
          .from("cotizacion")
          .select("id, codigo, estado, moneda, fecha, validez, documento_id, observaciones, aceptada_en, cotizacion_linea(id, referencia_id, descripcion, cantidad, precio_unitario, costo_unitario, concepto:concepto_id(nombre))")
          .eq("expediente_id", expedienteId)
          .order("creado_en", { ascending: false })
      : Promise.resolve({ data: [] }),
    costos ? supabase.from("v_rentabilidad").select("*").eq("expediente_id", expedienteId) : Promise.resolve({ data: [] }),
  ]);

  if (!e) notFound();

  const refs = (avances.data ?? []) as Avance[];
  const codigos = new Map(refs.map((r) => [r.id, r.codigo]));
  const docs = (documentos.data ?? []) as unknown as Documento[];

  // Automatización: según las reglas de paso siguiente (configurables en Ajustes).
  const servicio = new Map(
    (servicios.data ?? []).map((x) => [x.id, (x.ref_transporte as unknown as { tipo_servicio: string } | null)?.tipo_servicio ?? null]),
  );
  const breves: RefBreve[] = refs.map((x) => ({ id: x.id, codigo: x.codigo, tipo: x.tipo, estado: x.estado, etapa_orden: x.etapa_orden, tipo_servicio: servicio.get(x.id) ?? null }));
  const sugerencias = sugerirSiguientes(breves, reglas, etapas, (contenedores.data ?? []).length > 0);

  const cliente = e.cliente as { razon_social: string; nombre_comercial: string | null } | null;
  const producto = e.producto as { descripcion: string; es_matpel: boolean; numero_onu: string | null } | null;

  const listaTareas = (tareas.data ?? []) as unknown as Tarea[];
  const listaPagos = (pagos.data ?? []) as unknown as SolicitudPago[];
  const listaComentarios = (comentarios.data ?? []) as unknown as Comentario[];
  const listaContenedores = contenedores.data ?? [];
  const r = resumen.data as Resumen | null;
  const activas = refs.filter((x) => x.estado === "activa").length;
  const porRevisar = docs.filter((d) => d.estado === "pendiente" || d.estado === "observado").length;
  const observados = docs.filter((d) => d.estado === "observado").length;
  const tareasAbiertas = listaTareas.filter((t) => t.estado === "pendiente" || t.estado === "en_proceso").length;
  const pagosEnTramite = listaPagos.filter((x) => x.estado === "solicitada" || x.estado === "aprobada").length;
  const icono = (I: typeof Plus) => <I className="h-4 w-4" strokeWidth={1.8} />;
  const listaCot = (cotizaciones.data ?? []) as unknown as Cotizacion[];
  const filasRent = (rentabilidad.data ?? []) as FilaRentabilidad[];
  const nombreConcepto = new Map(c.conceptos.map((x) => [x.value, x.label]));
  const conSobrecosto = filasRent.filter(
    (f) => (f.costo_previsto_usd > 0 && f.costo_real_usd > f.costo_previsto_usd + 0.005) ||
      (f.vendido_usd > 0 && Math.max(f.costo_real_usd, f.costo_previsto_usd + f.sobrecosto_usd) > f.vendido_usd + 0.005),
  ).length;
  const aceptada = listaCot.find((x) => x.estado === "aceptada");

  const formSuborden = (
    <Formulario accion={agregarReferencia.bind(null, expedienteId)} textoBoton="Crear referencia" limpiar>
      <div>
        <p className="etiqueta">Servicio</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {TIPOS_REFERENCIA.map((t, i) => (
            <label
              key={t}
              className="flex cursor-pointer items-center gap-2 rounded-md border border-borde-fuerte p-2.5 text-sm has-[:checked]:border-marca has-[:checked]:bg-marca-claro has-[:checked]:text-marca"
            >
              <input type="radio" name="tipo" value={t} defaultChecked={i === 3} className="sr-only" />
              <IconoTipo tipo={t} /> {INFO_TIPO[t].nombre}
            </label>
          ))}
        </div>
      </div>
      <div>
        <label className="etiqueta" htmlFor="descripcion">Descripción</label>
        <input id="descripcion" name="descripcion" placeholder="p. ej. despacho 3 a mina" className="campo" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="etiqueta" htmlFor="responsable_id">Responsable</label>
          <select id="responsable_id" name="responsable_id" className="campo" defaultValue={perfil.id}>
            <option value="">Sin asignar</option>
            {gente.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="etiqueta" htmlFor="proveedor_id">Proveedor principal</label>
          <select id="proveedor_id" name="proveedor_id" className="campo" defaultValue="">
            <option value="">Ninguno</option>
            {c.proveedores.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="etiqueta" htmlFor="referencia_origen_id">Viene de (opcional)</label>
          <select id="referencia_origen_id" name="referencia_origen_id" className="campo" defaultValue="">
            <option value="">—</option>
            {refs.map((x) => (
              <option key={x.id} value={x.id}>{x.codigo}</option>
            ))}
          </select>
        </div>
      </div>
      <fieldset className="rounded-lg border border-borde p-3">
        <legend className="px-1 text-xs font-medium text-tenue">Solo si es transporte</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <select name="tipo_servicio" className="campo" defaultValue="" aria-label="Tipo de servicio">
            <option value="">Tipo de servicio…</option>
            {Object.entries(TIPOS_SERVICIO_TRANSPORTE).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <input name="origen" placeholder="Origen" className="campo" aria-label="Origen" />
          <input name="destino" placeholder="Destino" className="campo" aria-label="Destino" />
        </div>
      </fieldset>
    </Formulario>
  );
  const ventanaSuborden = (clase: string) => (
    <Ventana boton="Agregar referencia" titulo="Nueva referencia" descripcion={`Hereda cliente y producto de ${e.codigo}.`} icono={icono(Plus)} claseBoton={clase}>
      {formSuborden}
    </Ventana>
  );

  const sugerenciasBloque = escribe && sugerencias.length > 0 && (
    <div className="space-y-2 rounded-lg border border-marca/40 bg-marca-claro p-3">
      {sugerencias.map((s) => (
        <div key={`${s.regla.id}-${s.origen.id}`} className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm text-marca">
            <Zap className="h-4 w-4 shrink-0" />
            <span>
              <span className="codigo font-medium">{s.origen.codigo}</span> llegó a «{s.etapa}». Siguiente paso: {s.regla.descripcion}
            </span>
          </p>
          <Formulario accion={agregarReferencia.bind(null, expedienteId)} textoBoton={`Crear ${INFO_TIPO[s.regla.tipo_sugerido].prefijo}`} boton="boton-mini">
            <input type="hidden" name="tipo" value={s.regla.tipo_sugerido} />
            <input type="hidden" name="referencia_origen_id" value={s.origen.id} />
            <input type="hidden" name="descripcion" value={s.regla.descripcion} />
            {s.regla.tipo_servicio && <input type="hidden" name="tipo_servicio" value={s.regla.tipo_servicio} />}
          </Formulario>
        </div>
      ))}
    </div>
  );

  const datos = (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <Dato titulo="Ref. cliente" valor={e.ref_cliente} mono />
      <Dato titulo="Responsable" valor={(e.responsable as { nombre: string } | null)?.nombre} />
      <Dato titulo="Producto" valor={producto?.descripcion} />
      <Dato titulo="Cantidad" valor={e.cantidad ? `${e.cantidad} ${e.unidad_medida}` : null} />
      <Dato titulo="Bultos" valor={e.bultos} />
      <Dato titulo="Incoterm" valor={e.incoterm} />
      <Dato titulo="Origen" valor={e.pais_origen} />
      <Dato titulo="Destino" valor={(e.sede as { nombre: string } | null)?.nombre} />
      <Dato titulo="Apertura" valor={fecha(e.fecha_apertura)} />
      <Dato titulo="Régimen" valor={e.regimen} />
    </dl>
  );

  const resumenPestana = (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi titulo="Referencias activas" valor={`${activas}/${refs.length}`} icono={GitBranch} />
        <Kpi titulo="Documentos por revisar" valor={porRevisar} tono={observados ? "alerta" : "neutro"} detalle={observados ? `${observados} observados` : undefined} icono={FileText} href="?pestana=documentos" />
        <Kpi titulo="Tareas abiertas" valor={tareasAbiertas} icono={ListChecks} href="?pestana=tareas" />
        {costos && r ? (
          <Kpi
            titulo="Margen previsto"
            valor={dinero(r.margen_proyectado_usd)}
            tono={r.margen_proyectado_usd < 0 || conSobrecosto > 0 ? "alerta" : "acento"}
            detalle={conSobrecosto > 0 ? `${conSobrecosto} concepto(s) con sobrecosto` : aceptada ? `Cotización ${aceptada.codigo} aceptada` : "Sin cotización aceptada"}
            icono={Calculator}
            href="?pestana=cotizacion"
          />
        ) : (
          <Kpi titulo="Pagos en trámite" valor={pagosEnTramite} icono={Wallet} href="?pestana=costos" />
        )}
      </div>
      {sugerenciasBloque}
      <Seccion titulo="Avance por referencia" icono={GitBranch} extra={escribe && refs.length > 0 ? ventanaSuborden("boton-mini") : undefined}>
        {refs.length ? (
          <LineaReferencias refs={refs} />
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-borde-fuerte p-4">
            <p className="text-sm text-tenue">Este expediente aún no tiene referencias. Agrega la primera: carga, aduana, transporte o almacenaje.</p>
            {escribe && ventanaSuborden("boton")}
          </div>
        )}
      </Seccion>
      <Seccion titulo="Datos del expediente">{datos}</Seccion>
    </div>
  );

  const contenedoresPestana = (
    <Seccion
      titulo={`Contenedores (${listaContenedores.length})`}
      icono={Boxes}
      extra={
        escribe && (
          <Ventana boton="Agregar" titulo="Agregar contenedores" descripcion="Uno o varios números separados por coma o salto de línea." icono={icono(Plus)} claseBoton="boton-mini">
            <Formulario accion={agregarContenedores.bind(null, expedienteId)} textoBoton="Agregar" limpiar>
              <div>
                <label className="etiqueta" htmlFor="numeros">Números de contenedor</label>
                <textarea id="numeros" name="numeros" rows={3} placeholder="MSCU1234567, MSCU7654321…" className="campo codigo" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="etiqueta" htmlFor="tamano">Tamaño</label>
                  <select id="tamano" name="tamano" className="campo" defaultValue="20">
                    <option value="20">20&apos;</option>
                    <option value="40">40&apos;</option>
                  </select>
                </div>
                <div>
                  <label className="etiqueta" htmlFor="bultos">Bultos por contenedor</label>
                  <input id="bultos" name="bultos" type="number" className="campo" />
                </div>
              </div>
            </Formulario>
          </Ventana>
        )
      }
    >
      {listaContenedores.length === 0 ? (
        <Vacio>Sin contenedores. Agrégalos cuando tengas el BL o el booking.</Vacio>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {listaContenedores.map((k) => (
            <li key={k.id} className="flex items-center justify-between gap-2 rounded-md border border-borde p-2.5">
              <div>
                <p className="codigo text-sm">{k.numero}</p>
                <p className="text-xs text-tenue">
                  {k.tamano}&apos; {k.tipo}
                  {k.bultos ? ` · ${k.bultos} bultos` : ""}
                  {k.precinto ? ` · precinto ${k.precinto}` : ""}
                </p>
              </div>
              {escribe ? (
                <Formulario accion={cambiarEstadoContenedor.bind(null, expedienteId, k.id)} textoBoton="✓" boton="boton-mini" className="flex items-center gap-1 space-y-0">
                  <select name="estado" defaultValue={k.estado} className="campo py-1 text-xs" aria-label="Estado del contenedor">
                    {Object.entries(ESTADOS_CONTENEDOR).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </Formulario>
              ) : (
                <Insignia>{ESTADOS_CONTENEDOR[k.estado as keyof typeof ESTADOS_CONTENEDOR]}</Insignia>
              )}
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );

  const cotizacionPestana = (
    <div className="space-y-4">
      <Seccion
        titulo="Cotización al cliente"
        icono={HandCoins}
        extra={
          escribe && (
            <Ventana boton="Nueva cotización" titulo="Nueva cotización" descripcion="Por referencia y concepto. Al marcarla aceptada, la venta pasa al costeo previsto." lado="panel" icono={icono(Plus)} claseBoton="boton-mini">
              <NuevaCotizacion expedienteId={expedienteId} referencias={refs.map((x) => ({ value: x.id, label: `${x.codigo} · ${INFO_TIPO[x.tipo].corto}` }))} conceptos={c.conceptos} />
            </Ventana>
          )
        }
      >
        <ListaCotizaciones cotizaciones={listaCot} puedeEscribir={escribe} codigos={codigos} />
      </Seccion>
      <Seccion titulo="Vendido contra costo" icono={Calculator}>
        <Rentabilidad filas={filasRent} codigos={codigos} conceptos={nombreConcepto} expedienteId={expedienteId} puedeEscribir={escribe} />
      </Seccion>
      <Seccion titulo={e.estado === "cerrado" ? "Liquidación" : "Liquidación (a la fecha)"}>
        <Liquidacion filas={filasRent} ventaReal={r?.venta_real_usd ?? 0} />
      </Seccion>
    </div>
  );

  const costosPestana = (
    <div className="space-y-4">
      <Seccion titulo="Solicitudes de pago" icono={Wallet} extra={escribe && (
        <NuevaSolicitud
          expedienteId={expedienteId}
          referenciaId={null}
          proveedores={c.proveedores}
          documentos={docs.map((d) => ({ value: d.id, label: `${d.tipo_documento} · ${d.nombre_archivo}` }))}
        />
      )}>
        <ListaPagos pagos={listaPagos} aprueba={perfil.rol === "finanzas"} contexto />
      </Seccion>
      {costos && (
        <Seccion
          titulo="Costeo del expediente"
          icono={Calculator}
          extra={
            <div className="flex flex-wrap gap-2">
              {escribe && <NuevoCosteo expedienteId={expedienteId} referenciaId={null} conceptos={c.conceptos} proveedores={c.proveedores} />}
              <Link href={`/finanzas/comprobantes/nuevo?expediente=${expedienteId}`} className="boton-secundario">
                {icono(Plus)} Comprobante
              </Link>
            </div>
          }
        >
          <div className="space-y-4">
            <ResumenCosteo r={r} />
            <div>
              <p className="etiqueta">Previsto (cotizado)</p>
              <TablaCosteo lineas={(costeo.data ?? []) as unknown as LineaCosteo[]} puedeEscribir={escribe} />
            </div>
            <div>
              <p className="etiqueta">Real (comprobantes)</p>
              {(comprobantes.data ?? []).length === 0 ? (
                <Vacio>Sin comprobantes registrados.</Vacio>
              ) : (
                <ul className="divide-y divide-borde rounded-lg border border-borde text-sm">
                  {(comprobantes.data ?? []).map((k) => (
                    <li key={k.id}>
                      <Link href={`/finanzas/comprobantes/${k.id}`} className="flex items-center gap-3 p-2.5 hover:bg-panel-2">
                        <Insignia tono={k.sentido === "EMITIDO" ? "acento" : "neutro"}>{k.sentido === "EMITIDO" ? "Venta" : "Compra"}</Insignia>
                        <span className="codigo">{k.serie ?? "—"}-{k.numero ?? "borrador"}</span>
                        <span className="flex-1 truncate text-tenue">{k.razon_social_contraparte}</span>
                        <span className="codigo">{dinero(k.total, k.moneda)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Seccion>
      )}
    </div>
  );

  return (
    <>
      <Encabezado
        etiqueta="Expediente"
        titulo={<span className="codigo">{e.codigo}</span>}
        detalle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-texto">{cliente?.nombre_comercial ?? cliente?.razon_social}</span>
            {e.descripcion && <span>· {e.descripcion}</span>}
            {producto?.es_matpel && <Insignia tono="aviso">MATPEL {producto.numero_onu}</Insignia>}
          </span>
        }
      >
        <Insignia tono={e.estado === "en_curso" ? "acento" : "neutro"}>{ETIQUETA_ESTADO_EXPEDIENTE[e.estado as EstadoExpediente]}</Insignia>
        {escribe && (
          <Ventana boton="Editar" titulo={`Editar ${e.codigo}`} lado="panel" icono={icono(Pencil)}>
            <Formulario accion={actualizarExpediente.bind(null, expedienteId)} className="[&_.grid]:!grid-cols-1">
              <CamposExpediente c={c} equipo={gente} valores={e} />
              <div>
                <label className="etiqueta" htmlFor="estado">Estado</label>
                <select id="estado" name="estado" defaultValue={e.estado} className="campo">
                  {Object.entries(ETIQUETA_ESTADO_EXPEDIENTE).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </div>
            </Formulario>
          </Ventana>
        )}
        {escribe && ventanaSuborden("boton")}
      </Encabezado>

      <Pestanas
        inicial={pestana}
        pestanas={[
          { id: "resumen", etiqueta: "Resumen", icono: icono(LayoutDashboard), contenido: resumenPestana },
          { id: "contenedores", etiqueta: "Contenedores", icono: icono(Boxes), contador: listaContenedores.length, contenido: contenedoresPestana },
          {
            id: "documentos",
            etiqueta: "Documentos",
            icono: icono(FileText),
            contador: docs.length,
            alerta: observados > 0,
            contenido: (
              <Seccion titulo="Documentos del expediente" icono={FileText}>
                <PanelDocumentos expedienteId={expedienteId} referenciaId={null} documentos={docs} tipos={c.tiposDocumento} puedeEscribir={escribe} codigos={codigos} />
              </Seccion>
            ),
          },
          {
            id: "tareas",
            etiqueta: "Tareas",
            icono: icono(ListChecks),
            contador: tareasAbiertas,
            contenido: (
              <Seccion titulo="Tareas" icono={ListChecks} extra={escribe && <NuevaTarea expedienteId={expedienteId} referenciaId={null} equipo={gente} />}>
                <ListaTareas tareas={listaTareas} puedeEscribir={escribe} contexto />
              </Seccion>
            ),
          },
          {
            id: "bitacora",
            etiqueta: "Bitácora",
            icono: icono(MessageSquare),
            contador: listaComentarios.length,
            contenido: (
              <Seccion titulo="Bitácora entre áreas" icono={MessageSquare}>
                <Bitacora expedienteId={expedienteId} referenciaId={null} comentarios={listaComentarios} puedeEscribir={escribe} alias={gente.map((g) => g.alias)} />
              </Seccion>
            ),
          },
          ...(costos
            ? [{ id: "cotizacion", etiqueta: "Cotización", icono: icono(HandCoins), contador: conSobrecosto || undefined, alerta: conSobrecosto > 0, contenido: cotizacionPestana }]
            : []),
          { id: "costos", etiqueta: costos ? "Costos y pagos" : "Pagos", icono: icono(Wallet), contador: pagosEnTramite, contenido: costosPestana },
        ]}
      />
    </>
  );
}
