"use client";

import { useEffect, useState } from "react";

export type Pestana = {
  id: string;
  etiqueta: string;
  icono?: React.ReactNode;
  contador?: number;
  alerta?: boolean; // contador en rojo/naranja (p. ej. documentos observados)
  contenido: React.ReactNode;
};

// Pestañas de una ficha: el cambio es instantáneo (el contenido ya vino del servidor)
// y la pestaña queda en la dirección (?pestana=) para volver o compartir el enlace.
export function Pestanas({ pestanas, inicial }: { pestanas: Pestana[]; inicial?: string }) {
  const valida = (id?: string | null) => (id && pestanas.some((p) => p.id === id) ? id : pestanas[0]?.id);
  const [activa, setActiva] = useState(valida(inicial));

  // Un enlace a ?pestana=... (por ejemplo desde un indicador del resumen) cambia la pestaña.
  useEffect(() => {
    setActiva(valida(inicial));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial]);

  useEffect(() => {
    const alVolver = () => setActiva(valida(new URL(location.href).searchParams.get("pestana")));
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const elegir = (id: string) => {
    setActiva(id);
    const url = new URL(location.href);
    url.searchParams.set("pestana", id);
    history.pushState(null, "", url);
  };

  return (
    <div className="min-w-0">
      <div
        role="tablist"
        className="sticky top-[57px] z-10 -mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-borde bg-fondo/95 px-4 backdrop-blur md:top-0 md:mx-0 md:px-0"
      >
        {pestanas.map((p) => {
          const sel = p.id === activa;
          return (
            <button
              key={p.id}
              role="tab"
              type="button"
              aria-selected={sel}
              aria-controls={`panel-${p.id}`}
              onClick={() => elegir(p.id)}
              className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm whitespace-nowrap transition ${
                sel ? "border-marca font-medium text-marca" : "border-transparent text-tenue hover:text-texto"
              }`}
            >
              {p.icono}
              {p.etiqueta}
              {p.contador !== undefined && p.contador > 0 && (
                <span
                  className={`rounded-full px-1.5 text-[11px] tabular-nums ${
                    p.alerta ? "bg-aviso/15 text-aviso" : sel ? "bg-marca-claro text-marca" : "bg-slate-100 text-tenue"
                  }`}
                >
                  {p.contador}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {pestanas.map((p) => (
        <div key={p.id} id={`panel-${p.id}`} role="tabpanel" hidden={p.id !== activa} className="min-w-0">
          {p.contenido}
        </div>
      ))}
    </div>
  );
}
