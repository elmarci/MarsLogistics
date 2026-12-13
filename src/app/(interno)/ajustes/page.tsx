import { ArrowRight, ListOrdered, Pencil, Plus, Zap } from "lucide-react";
import { BotonAccion, Formulario } from "@/components/Formulario";
import { Pestanas } from "@/components/Pestanas";
import { Seccion } from "@/components/Seccion";
import { Ventana } from "@/components/Ventana";
import { Encabezado, IconoTipo, Insignia, Vacio } from "@/components/ui";
import { exigirInterno } from "@/lib/auth";
import { equipo, reglasSiguiente } from "@/lib/operacion";
import { crearClienteServidor } from "@/lib/supabase/server";
import { INFO_TIPO, TIPOS_REFERENCIA, TIPOS_SERVICIO_TRANSPORTE, type TipoReferencia } from "@/lib/tipos";
import { alternarRegla, borrarRegla, crearRegla, guardarEtapa } from "./actions";

export const metadata = { title: "Ajustes" };

type EtapaAjuste = {
  id: number;
  tipo: TipoReferencia;
  orden: number;
  codigo: string;
  nombre: string;
  horas_estandar: number | null;
  es_final: boolean;
  tarea_sugerida: string | null;
  responsable_sugerido_id: string | null;
};

export default async function AjustesPage({ searchParams }: { searchParams: Promise<{ pestana?: string }> }) {
  await exigirInterno(["admin"]);
  const { pestana } = await searchParams;
  const supabase = await crearClienteServidor();
  const [{ data }, reglas, gente] = await Promise.all([
    supabase
      .from("etapa")
      .select("id, tipo, orden, codigo, nombre, horas_estandar, es_final, tarea_sugerida, responsable_sugerido_id")
      .order("tipo")
      .order("orden"),
    reglasSiguiente(false),
    equipo(),
  ]);
  const etapas = (data ?? []) as EtapaAjuste[];
  const nombrePersona = new Map(gente.map((g) => [g.value, g.label]));
  const nombreEtapa = new Map(etapas.map((e) => [`${e.tipo}:${e.codigo}`, e.nombre]));
  const icono = (I: typeof Plus) => <I className="h-4 w-4" strokeWidth={1.8} />;

  const plantillas = (
    <div className="space-y-4">
      <p className="text-sm text-tenue">
        Cuando una referencia entra a una etapa con <strong className="text-texto">tarea sugerida</strong>, el sistema crea la tarea, la asigna al
        responsable sugerido (o al responsable de la referencia) y le pone como fecha límite las horas estándar. Si una etapa pasa sus horas
        estándar, aparece una alerta en la Torre de control.
      </p>
      {TIPOS_REFERENCIA.map((t) => (
        <Seccion key={t} titulo={INFO_TIPO[t].nombre} icono={ListOrdered}>
          <ul className="divide-y divide-borde">
            {etapas
              .filter((e) => e.tipo === t)
              .map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <span className="codigo w-6 text-xs text-tenue">{e.orden}</span>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="text-sm font-medium">
                      {e.nombre} {e.es_final && <Insignia tono="apagado">cierra</Insignia>}
                    </p>
                    <p className="text-xs text-tenue">
                      {e.tarea_sugerida ? (
                        <>
                          Tarea: {e.tarea_sugerida}
                          {" · "}
                          {e.responsable_sugerido_id ? nombrePersona.get(e.responsable_sugerido_id) : "responsable de la referencia"}
                        </>
                      ) : (
                        "Sin tarea automática"
                      )}
                    </p>
                  </div>
                  <span className="codigo text-xs text-tenue">{e.horas_estandar ? `${e.horas_estandar} h` : "sin plazo"}</span>
                  <Ventana boton="Editar" titulo={`${INFO_TIPO[t].nombre} · ${e.nombre}`} lado="panel" claseBoton="boton-mini" icono={<Pencil className="h-3.5 w-3.5" />}>
                    <Formulario accion={guardarEtapa.bind(null, e.id)}>
                      <div>
                        <label className="etiqueta" htmlFor="nombre">Nombre de la etapa</label>
                        <input id="nombre" name="nombre" defaultValue={e.nombre} required className="campo" />
                      </div>
                      <div>
                        <label className="etiqueta" htmlFor="horas_estandar">Horas estándar (plazo)</label>
                        <input id="horas_estandar" name="horas_estandar" type="number" min="0" step="0.5" defaultValue={e.horas_estandar ?? ""} className="campo" />
                      </div>
                      <div>
                        <label className="etiqueta" htmlFor="tarea_sugerida">Tarea que se crea al entrar (opcional)</label>
                        <input id="tarea_sugerida" name="tarea_sugerida" defaultValue={e.tarea_sugerida ?? ""} placeholder="p. ej. Numerar DAM" className="campo" />
                      </div>
                      <div>
                        <label className="etiqueta" htmlFor="responsable_sugerido_id">Asignar la tarea a</label>
                        <select id="responsable_sugerido_id" name="responsable_sugerido_id" defaultValue={e.responsable_sugerido_id ?? ""} className="campo">
                          <option value="">Responsable de la referencia</option>
                          {gente.map((g) => (
                            <option key={g.value} value={g.value}>{g.label}</option>
                          ))}
                        </select>
                      </div>
                    </Formulario>
                  </Ventana>
                </li>
              ))}
          </ul>
        </Seccion>
      ))}
    </div>
  );

  const pasos = (
    <Seccion
      titulo="Paso siguiente sugerido"
      icono={Zap}
      extra={
        <Ventana boton="Nueva regla" titulo="Nueva regla de paso siguiente" claseBoton="boton-mini" icono={icono(Plus)}>
          <Formulario accion={crearRegla}>
            <div>
              <label className="etiqueta" htmlFor="etapa">Cuando una referencia llega a</label>
              <select id="etapa" name="etapa" required className="campo" defaultValue="">
                <option value="" disabled>Elige la etapa…</option>
                {TIPOS_REFERENCIA.map((t) => (
                  <optgroup key={t} label={INFO_TIPO[t].nombre}>
                    {etapas.filter((e) => e.tipo === t && !e.es_final).map((e) => (
                      <option key={e.id} value={`${t}:${e.codigo}`}>{e.nombre}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <div>
              <label className="etiqueta" htmlFor="tipo_sugerido">Sugerir crear</label>
              <select id="tipo_sugerido" name="tipo_sugerido" required className="campo" defaultValue="TRANSPORTE">
                {TIPOS_REFERENCIA.map((t) => (
                  <option key={t} value={t}>{INFO_TIPO[t].nombre}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="etiqueta" htmlFor="descripcion">Texto de la sugerencia</label>
              <input id="descripcion" name="descripcion" required placeholder="p. ej. Retiro de puerto" className="campo" />
            </div>
            <div>
              <label className="etiqueta" htmlFor="tipo_servicio">Tipo de servicio (solo transporte)</label>
              <select id="tipo_servicio" name="tipo_servicio" className="campo" defaultValue="">
                <option value="">—</option>
                {Object.entries(TIPOS_SERVICIO_TRANSPORTE).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
          </Formulario>
        </Ventana>
      }
    >
      <p className="mb-3 text-sm text-tenue">
        En el resumen del expediente aparece un botón para crear la siguiente referencia ya vinculada, con los datos de la carga copiados.
      </p>
      {reglas.length === 0 ? (
        <Vacio>No hay reglas. Crea la primera con «Nueva regla».</Vacio>
      ) : (
        <ul className="divide-y divide-borde">
          {reglas.map((r) => (
            <li key={r.id} className={`flex flex-wrap items-center gap-3 py-2.5 ${r.activo ? "" : "opacity-50"}`}>
              <span className="flex min-w-0 flex-1 basis-64 flex-wrap items-center gap-2 text-sm">
                <IconoTipo tipo={r.tipo_origen} className="h-4 w-4 text-tenue" />
                {nombreEtapa.get(`${r.tipo_origen}:${r.etapa_codigo}`) ?? r.etapa_codigo}
                <ArrowRight className="h-3.5 w-3.5 text-tenue" />
                <IconoTipo tipo={r.tipo_sugerido} className="h-4 w-4 text-marca" />
                <span className="font-medium">{r.descripcion}</span>
              </span>
              <BotonAccion accion={alternarRegla.bind(null, r.id, !r.activo)}>{r.activo ? "Desactivar" : "Activar"}</BotonAccion>
              <BotonAccion accion={borrarRegla.bind(null, r.id)} confirmar={`¿Eliminar la regla «${r.descripcion}»?`}>
                Eliminar
              </BotonAccion>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );

  return (
    <>
      <Encabezado titulo="Ajustes" detalle="Plantillas de hitos y automatizaciones de la operación." />
      <Pestanas
        inicial={pestana}
        pestanas={[
          { id: "etapas", etiqueta: "Etapas y tareas", icono: icono(ListOrdered), contenido: plantillas },
          { id: "reglas", etiqueta: "Paso siguiente", icono: icono(Zap), contador: reglas.filter((r) => r.activo).length, contenido: pasos },
        ]}
      />
    </>
  );
}
