// Se muestra al instante al cambiar de pantalla mientras el servidor trae los datos.
export default function Cargando() {
  const barra = "animate-pulse rounded bg-borde";
  return (
    <div aria-busy="true" aria-label="Cargando" className="space-y-6">
      <div className="space-y-2">
        <div className={`${barra} h-3 w-24`} />
        <div className={`${barra} h-7 w-64 max-w-full`} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-lg border border-borde bg-panel p-4">
            <div className={`${barra} h-3 w-20`} />
            <div className={`${barra} mt-3 h-6 w-16`} />
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-lg border border-borde bg-panel p-4">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={`${barra} h-4`} style={{ width: `${90 - i * 8}%` }} />
        ))}
      </div>
    </div>
  );
}
