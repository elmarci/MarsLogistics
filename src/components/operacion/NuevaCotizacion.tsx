"use client";

import { Plus, Trash2 } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { crearCotizacion } from "@/app/(interno)/cotizaciones";
import type { ResultadoAccion } from "@/lib/acciones";

type Opcion = { value: number; label: string };
type Linea = { referencia_id: string; concepto_id: string; descripcion: string; cantidad: string; precio_unitario: string; costo_unitario: string };
const vacia = (ref = ""): Linea => ({ referencia_id: ref, concepto_id: "", descripcion: "", cantidad: "1", precio_unitario: "", costo_unitario: "" });

// Formulario de cotización con líneas por referencia. El total se ve al momento.
export function NuevaCotizacion({
  expedienteId,
  referencias,
  conceptos,
}: {
  expedienteId: number;
  referencias: Opcion[];
  conceptos: Opcion[];
}) {
  const [lineas, setLineas] = useState<Linea[]>([vacia(referencias.length === 1 ? String(referencias[0].value) : "")]);
  const [moneda, setMoneda] = useState("USD");
  const [estado, enviar, pendiente] = useActionState<ResultadoAccion, FormData>(crearCotizacion.bind(null, expedienteId), {});
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!estado.ok) return;
    ref.current?.reset();
    setLineas([vacia()]);
    ref.current?.dispatchEvent(new CustomEvent("mars:guardado", { bubbles: true, detail: estado.ok }));
  }, [estado]);

  const cambiar = (i: number, k: keyof Linea, v: string) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const venta = lineas.reduce((s, l) => s + (num(l.cantidad) ?? 0) * (num(l.precio_unitario) ?? 0), 0);
  const costo = lineas.reduce((s, l) => s + (num(l.cantidad) ?? 0) * (num(l.costo_unitario) ?? 0), 0);
  const fmt = (n: number) => `${moneda === "PEN" ? "S/" : "US$"} ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const json = JSON.stringify(
    lineas.map((l) => ({
      referencia_id: num(l.referencia_id),
      concepto_id: num(l.concepto_id),
      descripcion: l.descripcion.trim() || null,
      cantidad: num(l.cantidad),
      precio_unitario: num(l.precio_unitario),
      costo_unitario: num(l.costo_unitario),
    })),
  );

  return (
    <form ref={ref} action={enviar} className="space-y-4">
      <input type="hidden" name="lineas" value={json} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="etiqueta" htmlFor="cot-moneda">Moneda</label>
          <select id="cot-moneda" name="moneda" value={moneda} onChange={(e) => setMoneda(e.target.value)} className="campo">
            <option value="USD">USD</option>
            <option value="PEN">PEN</option>
          </select>
        </div>
        {moneda === "PEN" && (
          <div>
            <label className="etiqueta" htmlFor="cot-tc">Tipo de cambio</label>
            <input id="cot-tc" name="tipo_cambio" type="number" step="0.0001" min="0.0001" defaultValue="3.75" required className="campo" />
          </div>
        )}
        <div>
          <label className="etiqueta" htmlFor="cot-validez">Válida hasta</label>
          <input id="cot-validez" name="validez" type="date" className="campo" />
        </div>
      </div>

      <div>
        <p className="etiqueta">Líneas (precios sin IGV)</p>
        <div className="space-y-2">
          {lineas.map((l, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-borde p-2.5 sm:grid-cols-6">
              <select aria-label="Referencia" value={l.referencia_id} onChange={(e) => cambiar(i, "referencia_id", e.target.value)} className="campo col-span-2 sm:col-span-2">
                <option value="">Todo el expediente</option>
                {referencias.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
              <select aria-label="Concepto" required value={l.concepto_id} onChange={(e) => cambiar(i, "concepto_id", e.target.value)} className="campo col-span-2 sm:col-span-4">
                <option value="">Concepto…</option>
                {conceptos.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
              <label className="col-span-1 text-xs text-tenue">
                Cantidad
                <input type="number" step="0.001" min="0.001" required value={l.cantidad} onChange={(e) => cambiar(i, "cantidad", e.target.value)} className="campo mt-1" />
              </label>
              <label className="col-span-1 text-xs text-tenue sm:col-span-2">
                Precio unitario
                <input type="number" step="0.01" min="0" required value={l.precio_unitario} onChange={(e) => cambiar(i, "precio_unitario", e.target.value)} className="campo mt-1" />
              </label>
              <label className="col-span-1 text-xs text-tenue sm:col-span-2">
                Costo estimado (opcional)
                <input type="number" step="0.01" min="0" value={l.costo_unitario} onChange={(e) => cambiar(i, "costo_unitario", e.target.value)} className="campo mt-1" />
              </label>
              <div className="col-span-1 flex items-end justify-end">
                <button
                  type="button"
                  disabled={lineas.length === 1}
                  onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}
                  className="rounded p-2 text-tenue hover:bg-panel-2 hover:text-alerta disabled:opacity-30"
                  aria-label="Quitar línea"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setLineas((ls) => [...ls, vacia(ls.at(-1)?.referencia_id ?? "")])} className="boton-mini mt-2">
          <Plus className="h-3.5 w-3.5" /> Agregar línea
        </button>
      </div>

      <dl className="grid grid-cols-3 gap-3 rounded-lg bg-panel-2 p-3 text-sm">
        <div><dt className="text-xs text-tenue">Venta</dt><dd className="codigo font-medium">{fmt(venta)}</dd></div>
        <div><dt className="text-xs text-tenue">Costo estimado</dt><dd className="codigo">{fmt(costo)}</dd></div>
        <div>
          <dt className="text-xs text-tenue">Margen</dt>
          <dd className={`codigo font-medium ${venta - costo < 0 ? "text-alerta" : "text-marca"}`}>{fmt(venta - costo)}</dd>
        </div>
      </dl>

      <div>
        <label className="etiqueta" htmlFor="cot-pdf">PDF enviado al cliente (opcional)</label>
        <input id="cot-pdf" name="archivo" type="file" accept="application/pdf,.pdf" className="campo file:mr-3 file:rounded file:border-0 file:bg-marca-claro file:px-2 file:py-1 file:text-marca" />
      </div>
      <div>
        <label className="etiqueta" htmlFor="cot-obs">Observaciones</label>
        <textarea id="cot-obs" name="observaciones" rows={2} className="campo" />
      </div>

      {estado.error && <p className="text-sm text-alerta">{estado.error}</p>}
      <button type="submit" disabled={pendiente} className="boton">
        {pendiente ? "Guardando…" : "Guardar cotización"}
      </button>
    </form>
  );
}
