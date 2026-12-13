"use client";

import { CheckCircle2, CircleAlert, FileUp, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { subirDocumento } from "@/app/(interno)/colaboracion";
import { sugerirTipo } from "@/lib/clasificar";

const MAX_BYTES = 20 * 1024 * 1024;

type Fila = { archivo: File; tipo: string; estado: "lista" | "subiendo" | "ok" | "error"; mensaje?: string };

// Arrastrar y soltar varios archivos: cada uno con su tipo sugerido por el nombre.
// Se suben de uno en uno (cada envío queda bajo el límite de 20 MB) y se ve el avance de cada archivo.
export function SubidaMultiple({
  expedienteId,
  referenciaId,
  tipos,
  referencias = [],
}: {
  expedienteId: number;
  referenciaId: number | null;
  tipos: { codigo: string; nombre: string }[];
  referencias?: { value: number; label: string }[]; // en el expediente: a qué referencia van
}) {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [encima, setEncima] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [destino, setDestino] = useState<string>(referenciaId ? String(referenciaId) : "");
  const [visible, setVisible] = useState(false);
  const [vence, setVence] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const codigos = tipos.map((t) => t.codigo);

  const agregar = (lista: FileList | null) => {
    if (!lista) return;
    const nuevas: Fila[] = Array.from(lista).map((archivo) =>
      archivo.size > MAX_BYTES
        ? { archivo, tipo: sugerirTipo(archivo.name, codigos), estado: "error", mensaje: "Supera 20 MB" }
        : { archivo, tipo: sugerirTipo(archivo.name, codigos), estado: "lista" },
    );
    setFilas((f) => [...f.filter((x) => x.estado !== "ok"), ...nuevas]);
  };

  const cambiar = (i: number, cambio: Partial<Fila>) => setFilas((f) => f.map((x, j) => (j === i ? { ...x, ...cambio } : x)));

  const subir = async () => {
    setSubiendo(true);
    const ref = destino ? Number(destino) : null;
    for (let i = 0; i < filas.length; i++) {
      const f = filas[i];
      if (f.estado !== "lista" && f.estado !== "error") continue;
      if (f.archivo.size > MAX_BYTES) continue;
      cambiar(i, { estado: "subiendo", mensaje: undefined });
      const fd = new FormData();
      fd.set("archivo", f.archivo);
      fd.set("tipo_documento", f.tipo);
      if (visible) fd.set("visible_cliente", "on");
      if (vence) fd.set("vencimiento", vence);
      try {
        const r = await subirDocumento(expedienteId, ref, {}, fd);
        cambiar(i, r.error ? { estado: "error", mensaje: r.error } : { estado: "ok" });
      } catch {
        cambiar(i, { estado: "error", mensaje: "Se cortó la conexión" });
      }
    }
    setSubiendo(false);
  };

  const pendientes = filas.filter((f) => f.estado === "lista" || (f.estado === "error" && f.archivo.size <= MAX_BYTES)).length;
  const listos = filas.filter((f) => f.estado === "ok").length;

  return (
    <div className="space-y-4">
      <div
        role="button"
        tabIndex={0}
        onClick={() => entrada.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && entrada.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => {
          e.preventDefault();
          setEncima(false);
          agregar(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition ${
          encima ? "border-marca bg-marca-claro" : "border-borde-fuerte hover:border-marca/60 hover:bg-panel-2"
        }`}
      >
        <FileUp className="h-7 w-7 text-marca" strokeWidth={1.5} />
        <p className="text-sm font-medium">Arrastra aquí los archivos o haz clic para elegirlos</p>
        <p className="text-xs text-tenue">Varios a la vez, hasta 20 MB cada uno. El tipo se sugiere por el nombre del archivo.</p>
        <input
          ref={entrada}
          type="file"
          multiple
          className="sr-only"
          onChange={(e) => {
            agregar(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {filas.length > 0 && (
        <ul className="divide-y divide-borde rounded-lg border border-borde">
          {filas.map((f, i) => (
            <li key={`${f.archivo.name}-${i}`} className="flex flex-wrap items-center gap-2 p-2.5">
              <span className="w-5 shrink-0">
                {f.estado === "subiendo" && <Loader2 className="h-4 w-4 animate-spin text-marca" />}
                {f.estado === "ok" && <CheckCircle2 className="h-4 w-4 text-marca" />}
                {f.estado === "error" && <CircleAlert className="h-4 w-4 text-alerta" />}
              </span>
              <div className="min-w-0 flex-1 basis-40">
                <p className="truncate text-sm">{f.archivo.name}</p>
                <p className={`text-xs ${f.estado === "error" ? "text-alerta" : "text-tenue"}`}>
                  {f.mensaje ?? `${(f.archivo.size / 1024 / 1024).toFixed(1)} MB`}
                </p>
              </div>
              <select
                aria-label={`Tipo de ${f.archivo.name}`}
                value={f.tipo}
                disabled={f.estado === "ok" || f.estado === "subiendo"}
                onChange={(e) => cambiar(i, { tipo: e.target.value })}
                className="campo w-auto max-w-[14rem] py-1 text-xs"
              >
                {tipos.map((t) => (
                  <option key={t.codigo} value={t.codigo}>
                    {t.nombre}
                  </option>
                ))}
              </select>
              {f.estado !== "ok" && f.estado !== "subiendo" && (
                <button
                  type="button"
                  onClick={() => setFilas((x) => x.filter((_, j) => j !== i))}
                  className="rounded p-1 text-tenue hover:bg-panel-2"
                  aria-label={`Quitar ${f.archivo.name}`}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {referencias.length > 0 && (
        <div>
          <label className="etiqueta" htmlFor="destino-docs">
            Asociar a
          </label>
          <select id="destino-docs" value={destino} onChange={(e) => setDestino(e.target.value)} className="campo">
            <option value="">Expediente (general)</option>
            {referencias.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label className="etiqueta" htmlFor="vence-docs">
          Vencimiento (opcional, para certificados o pólizas)
        </label>
        <input id="vence-docs" type="date" value={vence} onChange={(e) => setVence(e.target.value)} className="campo" />
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="h-4 w-4 accent-marca" />
        Mostrar al cliente cuando estén validados
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="boton" disabled={subiendo || pendientes === 0} onClick={subir}>
          {subiendo ? "Subiendo…" : pendientes > 1 ? `Subir ${pendientes} archivos` : "Subir"}
        </button>
        {listos > 0 && !subiendo && <p className="text-sm text-marca">✓ {listos} subido(s). Ya aparecen en la lista.</p>}
      </div>
    </div>
  );
}
