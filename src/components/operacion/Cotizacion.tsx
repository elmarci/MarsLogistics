import { AlertTriangle, FileText } from "lucide-react";
import { BotonAccion, Formulario } from "@/components/Formulario";
import { Ventana } from "@/components/Ventana";
import { Insignia, Vacio, dinero, fecha, type Tono } from "@/components/ui";
import { cambiarEstadoCotizacion, registrarCausa } from "@/app/(interno)/cotizaciones";

export type LineaCotizacion = {
  id: number;
  referencia_id: number | null;
  concepto: { nombre: string } | null;
  descripcion: string | null;
  cantidad: number;
  precio_unitario: number;
  costo_unitario: number | null;
};
export type Cotizacion = {
  id: number;
  codigo: string;
  estado: "borrador" | "enviada" | "aceptada" | "rechazada";
  moneda: "USD" | "PEN";
  fecha: string;
  validez: string | null;
  documento_id: number | null;
  observaciones: string | null;
  aceptada_en: string | null;
  cotizacion_linea: LineaCotizacion[];
};
export type FilaRentabilidad = {
  referencia_id: number | null;
  concepto_id: number | null;
  vendido_usd: number;
  costo_previsto_usd: number;
  costo_real_usd: number;
  sobrecosto_usd: number;
  causas: string | null;
};

const TONO: Record<Cotizacion["estado"], Tono> = { borrador: "neutro", enviada: "acento", aceptada: "acento", rechazada: "apagado" };
const ETIQUETA: Record<Cotizacion["estado"], string> = { borrador: "Borrador", enviada: "Enviada", aceptada: "Aceptada", rechazada: "Rechazada" };

// Cotizaciones del expediente (o solo las líneas de una referencia), con el PDF a un clic.
export function ListaCotizaciones({
  cotizaciones,
  puedeEscribir,
  codigos,
  soloReferencia,
}: {
  cotizaciones: Cotizacion[];
  puedeEscribir: boolean;
  codigos: Map<number, string>;
  soloReferencia?: number;
}) {
  const visibles = soloReferencia
    ? cotizaciones
        .filter((c) => c.estado !== "rechazada")
        .map((c) => ({ ...c, cotizacion_linea: c.cotizacion_linea.filter((l) => l.referencia_id === soloReferencia) }))
        .filter((c) => c.cotizacion_linea.length > 0)
    : cotizaciones;
  if (visibles.length === 0)
    return (
      <Vacio>
        {soloReferencia
          ? "No hay líneas cotizadas para esta referencia."
          : "Aún no hay cotización. Regístrala con «Nueva cotización» y adjunta el PDF que se envió al cliente."}
      </Vacio>
    );

  return (
    <ul className="space-y-3">
      {visibles.map((c) => {
        const total = c.cotizacion_linea.reduce((s, l) => s + l.cantidad * l.precio_unitario, 0);
        return (
          <li key={c.id} className={`rounded-lg border p-3 ${c.estado === "aceptada" ? "border-marca/50" : "border-borde"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="codigo font-medium">{c.codigo}</span>
              <Insignia tono={TONO[c.estado]}>{c.estado === "aceptada" ? "✓ " : ""}{ETIQUETA[c.estado]}</Insignia>
              <span className="text-xs text-tenue">
                {fecha(c.fecha)}
                {c.validez ? ` · válida hasta ${fecha(c.validez)}` : ""}
              </span>
              <span className="codigo ml-auto font-medium">{dinero(total, c.moneda)}</span>
            </div>
            <table className="mt-2 w-full text-sm">
              <tbody>
                {c.cotizacion_linea.map((l) => (
                  <tr key={l.id} className="border-t border-borde/60">
                    <td className="py-1.5 pr-2">
                      {l.concepto?.nombre}
                      {l.descripcion ? <span className="text-tenue"> · {l.descripcion}</span> : null}
                    </td>
                    <td className="codigo hidden py-1.5 pr-2 text-xs text-tenue sm:table-cell">{l.referencia_id ? codigos.get(l.referencia_id) : "Expediente"}</td>
                    <td className="codigo py-1.5 text-right">{dinero(l.cantidad * l.precio_unitario, c.moneda)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {c.documento_id ? (
                <a href={`/documentos/${c.documento_id}`} className="boton-mini" target="_blank" rel="noreferrer">
                  <FileText className="h-3.5 w-3.5" /> Ver PDF
                </a>
              ) : (
                <span className="text-xs text-tenue">Sin PDF adjunto</span>
              )}
              {puedeEscribir && !soloReferencia && (
                <span className="ml-auto flex flex-wrap gap-2">
                  {c.estado === "borrador" && <BotonAccion accion={cambiarEstadoCotizacion.bind(null, c.id, "enviada")}>Marcar enviada</BotonAccion>}
                  {(c.estado === "borrador" || c.estado === "enviada") && (
                    <>
                      <BotonAccion accion={cambiarEstadoCotizacion.bind(null, c.id, "aceptada")} confirmar={`¿El cliente aceptó ${c.codigo}? La venta pasará al costeo previsto.`}>
                        Cliente aceptó
                      </BotonAccion>
                      <BotonAccion accion={cambiarEstadoCotizacion.bind(null, c.id, "rechazada")}>Rechazada</BotonAccion>
                    </>
                  )}
                  {(c.estado === "aceptada" || c.estado === "rechazada") && (
                    <BotonAccion
                      accion={cambiarEstadoCotizacion.bind(null, c.id, "borrador")}
                      confirmar={c.estado === "aceptada" ? "Se anularán la venta y el costo previstos que generó. ¿Continuar?" : undefined}
                    >
                      Volver a borrador
                    </BotonAccion>
                  )}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// Vendido contra costo por referencia y concepto, con alerta cuando el costo supera lo cotizado.
export function Rentabilidad({
  filas,
  codigos,
  conceptos,
  expedienteId,
  puedeEscribir,
}: {
  filas: FilaRentabilidad[];
  codigos: Map<number, string>;
  conceptos: Map<number, string>;
  expedienteId: number;
  puedeEscribir: boolean;
}) {
  const utiles = filas.filter((f) => f.vendido_usd || f.costo_previsto_usd || f.costo_real_usd || f.sobrecosto_usd);
  if (utiles.length === 0) return <Vacio>Sin datos todavía. Aparecen al aceptar la cotización y al registrar costos o facturas de proveedores.</Vacio>;

  const orden = [...utiles].sort((a, b) => (a.referencia_id ?? 0) - (b.referencia_id ?? 0));
  return (
    <div className="overflow-x-auto rounded-lg border border-borde">
      <table className="w-full min-w-[40rem] text-sm">
        <thead className="bg-slate-50 text-xs text-tenue">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Concepto</th>
            <th className="px-3 py-2 text-right font-medium">Vendido</th>
            <th className="px-3 py-2 text-right font-medium">Costo previsto</th>
            <th className="px-3 py-2 text-right font-medium">Costo real</th>
            <th className="px-3 py-2 text-right font-medium">Margen</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {orden.map((f) => {
            const costo = Math.max(f.costo_real_usd, f.costo_previsto_usd + f.sobrecosto_usd);
            const margen = f.vendido_usd - costo;
            const excedePrevisto = f.costo_previsto_usd > 0 && f.costo_real_usd > f.costo_previsto_usd + 0.005;
            const perdida = f.vendido_usd > 0 && costo > f.vendido_usd + 0.005;
            const sinCausa = (excedePrevisto || perdida) && !f.causas;
            return (
              <tr key={`${f.referencia_id}-${f.concepto_id}`} className={`border-t border-borde/60 align-top ${perdida ? "bg-alerta/5" : excedePrevisto ? "bg-aviso/5" : ""}`}>
                <td className="px-3 py-2">
                  <p>{f.concepto_id ? conceptos.get(f.concepto_id) : "Sin concepto"}</p>
                  <p className="codigo text-xs text-tenue">{f.referencia_id ? codigos.get(f.referencia_id) : "Expediente"}</p>
                  {(excedePrevisto || perdida) && (
                    <p className={`mt-1 flex items-center gap-1 text-xs ${perdida ? "text-alerta" : "text-aviso"}`}>
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {perdida ? "El costo supera lo cotizado" : "El costo real supera el previsto"}
                    </p>
                  )}
                  {f.causas && <p className="mt-1 text-xs text-tenue">Causa: {f.causas}</p>}
                </td>
                <td className="codigo px-3 py-2 text-right">{dinero(f.vendido_usd)}</td>
                <td className="codigo px-3 py-2 text-right">{dinero(f.costo_previsto_usd)}</td>
                <td className={`codigo px-3 py-2 text-right ${excedePrevisto ? "font-medium text-aviso" : ""}`}>{dinero(f.costo_real_usd)}</td>
                <td className={`codigo px-3 py-2 text-right font-medium ${margen < 0 ? "text-alerta" : "text-texto"}`}>{dinero(margen)}</td>
                <td className="px-3 py-2 text-right">
                  {puedeEscribir && sinCausa && f.concepto_id && (
                    <Ventana boton="Registrar causa" titulo="Causa del sobrecosto" descripcion={`${conceptos.get(f.concepto_id) ?? ""} · ${f.referencia_id ? codigos.get(f.referencia_id) : "Expediente"}`} claseBoton="boton-mini">
                      <Formulario accion={registrarCausa.bind(null, expedienteId, f.referencia_id, f.concepto_id)} textoBoton="Registrar">
                        <div>
                          <label className="etiqueta" htmlFor="causa">Qué pasó</label>
                          <textarea id="causa" name="causa" rows={2} required placeholder="p. ej. demora de la nave, 3 días de almacenaje extra" className="campo" />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="etiqueta" htmlFor="monto">Monto del sobrecosto (USD)</label>
                            <input id="monto" name="monto" type="number" step="0.01" min="0.01" required defaultValue={Math.max(f.costo_real_usd - f.costo_previsto_usd, 0).toFixed(2)} className="campo" />
                          </div>
                          <div>
                            <label className="etiqueta" htmlFor="sobrecosto_asume">Lo asume</label>
                            <select id="sobrecosto_asume" name="sobrecosto_asume" required defaultValue="" className="campo">
                              <option value="" disabled>Elige…</option>
                              <option value="CLIENTE">Cliente (se refactura)</option>
                              <option value="MAC">La empresa</option>
                            </select>
                          </div>
                        </div>
                      </Formulario>
                    </Ventana>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// Resumen para la liquidación: vendido, facturado, costo y lo que falta facturar.
export function Liquidacion({ filas, ventaReal }: { filas: FilaRentabilidad[]; ventaReal: number }) {
  const vendido = filas.reduce((s, f) => s + f.vendido_usd, 0);
  const costoReal = filas.reduce((s, f) => s + f.costo_real_usd, 0);
  const sobrecosto = filas.reduce((s, f) => s + f.sobrecosto_usd, 0);
  const porFacturar = Math.max(vendido - ventaReal, 0);
  const margen = ventaReal - costoReal;
  const dato = (t: string, v: number, clase = "") => (
    <div>
      <dt className="text-xs text-tenue">{t}</dt>
      <dd className={`codigo text-lg font-semibold ${clase}`}>{dinero(v)}</dd>
    </div>
  );
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
      {dato("Vendido (cotizado)", vendido)}
      {dato("Facturado al cliente", ventaReal)}
      {dato("Por facturar", porFacturar, porFacturar > 0 ? "text-aviso" : "")}
      {dato("Costo real", costoReal)}
      {dato("Margen real", margen, margen < 0 ? "text-alerta" : "text-marca")}
      {sobrecosto > 0 && <p className="col-span-full text-xs text-tenue">Hay {dinero(sobrecosto)} de sobrecostos registrados con su causa.</p>}
    </dl>
  );
}
