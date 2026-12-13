"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// Ventana emergente (modal) o panel lateral para altas y ediciones, en vez de apilarlas en la página.
// Se cierra sola cuando un <Formulario> de adentro guarda bien (evento "mars:guardado").
export function Ventana({
  boton,
  titulo,
  descripcion,
  lado = "modal",
  claseBoton = "boton-secundario",
  icono,
  children,
}: {
  boton: React.ReactNode;
  titulo: string;
  descripcion?: string;
  lado?: "modal" | "panel";
  claseBoton?: string;
  icono?: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [abierta, setAbierta] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierta && !d.open) d.showModal();
    if (!abierta && d.open) d.close();
  }, [abierta]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const alGuardar = (e: Event) => {
      const texto = (e as CustomEvent<string>).detail;
      setTimeout(() => {
        setAbierta(false);
        if (texto) {
          setAviso(texto);
          setTimeout(() => setAviso(null), 3500);
        }
      }, 400);
    };
    const alCerrar = () => setAbierta(false);
    d.addEventListener("mars:guardado", alGuardar);
    d.addEventListener("close", alCerrar);
    return () => {
      d.removeEventListener("mars:guardado", alGuardar);
      d.removeEventListener("close", alCerrar);
    };
  }, []);

  const forma =
    lado === "panel"
      ? "ml-auto mr-0 h-dvh max-h-dvh w-full max-w-lg rounded-none sm:rounded-l-xl"
      : "m-auto w-[calc(100%-2rem)] max-w-xl rounded-xl";

  return (
    <>
      <button type="button" className={claseBoton} onClick={() => setAbierta(true)}>
        {icono}
        {boton}
      </button>
      <dialog
        ref={ref}
        aria-label={titulo}
        className={`${forma} border border-borde bg-panel p-0 text-texto shadow-2xl backdrop:bg-slate-900/40`}
        onClick={(e) => {
          if (e.target === ref.current) setAbierta(false); // clic fuera
        }}
      >
        {abierta && (
          <div className="flex max-h-[inherit] flex-col">
            <header className="flex items-start justify-between gap-3 border-b border-borde px-5 py-4">
              <div>
                <h2 className="text-base font-semibold">{titulo}</h2>
                {descripcion && <p className="mt-0.5 text-sm text-tenue">{descripcion}</p>}
              </div>
              <button type="button" onClick={() => setAbierta(false)} className="rounded p-1 text-tenue hover:bg-panel-2" aria-label="Cerrar">
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="overflow-y-auto px-5 py-4">{children}</div>
          </div>
        )}
      </dialog>
      {aviso && (
        <div role="status" className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-sm rounded-lg bg-barra px-4 py-3 text-sm text-white shadow-lg md:bottom-6">
          ✓ {aviso}
        </div>
      )}
    </>
  );
}
