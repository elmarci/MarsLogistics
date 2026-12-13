import { Plus } from "lucide-react";
import { Ventana } from "@/components/Ventana";
import { BotonAccion, Formulario } from "@/components/Formulario";
import { Insignia, Vacio, dinero, fecha, type Tono } from "@/components/ui";
import { cambiarEstadoPago, rechazarPago, registrarPago, solicitarPago } from "@/app/(interno)/colaboracion";
import { ETIQUETA_ESTADO_PAGO, type EstadoPago } from "@/lib/tipos";

export type SolicitudPago = {
  id: number;
  concepto: string;
  monto: number;
  moneda: "USD" | "PEN";
  estado: EstadoPago;
  fecha_limite: string | null;
  creado_en: string;
  observacion: string | null;
  beneficiario: string | null;
  ruc_beneficiario: string | null;
  banco: string | null;
  cuenta_bancaria: string | null;
  cci: string | null;
  medio_pago: string | null;
  numero_operacion: string | null;
  motivo_rechazo: string | null;
  aprobado_en: string | null;
  pagado_en: string | null;
  documento_id: number | null;
  voucher_documento_id: number | null;
  proveedor: { nombre_corto: string | null; razon_social: string } | null;
  solicitante: { nombre: string } | null;
  aprobador: { nombre: string } | null;
  pagador: { nombre: string } | null;
  referencia?: { id: number; codigo: string } | null;
  expediente?: { id: number; codigo: string } | null;
};

/** Columnas que necesita ListaPagos; las páginas lo usan en su select. */
export const COLUMNAS_PAGO =
  "id, concepto, monto, moneda, estado, fecha_limite, creado_en, observacion, beneficiario, ruc_beneficiario, banco, cuenta_bancaria, cci, medio_pago, numero_operacion, motivo_rechazo, aprobado_en, pagado_en, documento_id, voucher_documento_id, proveedor:proveedor_id(nombre_corto, razon_social), solicitante:solicitado_por(nombre), aprobador:aprobado_por(nombre), pagador:pagado_por(nombre), referencia:referencia_id(id, codigo), expediente:expediente_id(id, codigo)";

export const TONO_PAGO: Record<EstadoPago, Tono> = { solicitada: "aviso", aprobada: "acento", rechazada: "alerta", pagada: "apagado" };

const MEDIOS = { TRANSFERENCIA: "Transferencia", CHEQUE: "Cheque", EFECTIVO: "Efectivo", TARJETA: "Tarjeta", DETRACCION: "Depósito de detracción", OTRO: "Otro" };

function Dato({ etiqueta, valor, codigo }: { etiqueta: string; valor: string | null | undefined; codigo?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-tenue">{etiqueta}</dt>
      <dd className={`truncate text-sm ${codigo ? "codigo" : ""}`}>{valor || "—"}</dd>
    </div>
  );
}

function FichaPago({ p }: { p: SolicitudPago }) {
  return (
    <dl className="mb-4 grid grid-cols-2 gap-3 rounded-md bg-fondo p-3 sm:grid-cols-3">
      <Dato etiqueta="Beneficiario" valor={p.beneficiario ?? p.proveedor?.razon_social} />
      <Dato etiqueta="RUC" valor={p.ruc_beneficiario} codigo />
      <Dato etiqueta="Banco" valor={p.banco} />
      <Dato etiqueta="Cuenta" valor={p.cuenta_bancaria} codigo />
      <Dato etiqueta="CCI" valor={p.cci} codigo />
      <Dato etiqueta="Pagar antes de" valor={p.fecha_limite ? fecha(p.fecha_limite) : null} />
    </dl>
  );
}

export function ListaPagos({
  pagos,
  aprueba,
  paga,
  contexto,
}: {
  pagos: SolicitudPago[];
  aprueba: boolean;
  paga: boolean;
  contexto?: boolean;
}) {
  if (pagos.length === 0) return <Vacio>Sin solicitudes de pago. Con «Solicitar pago» pides un flete, derechos u otro gasto con su sustento.</Vacio>;
  return (
    <ul className="divide-y divide-borde rounded-lg border border-borde">
      {pagos.map((p) => {
        const vencida = p.fecha_limite && p.estado !== "pagada" && p.estado !== "rechazada" && new Date(p.fecha_limite) < new Date(new Date().toDateString());
        return (
          <li key={p.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {p.concepto}
                {contexto && (p.referencia ?? p.expediente) && (
                  <a
                    href={p.referencia ? `/referencias/${p.referencia.id}` : `/expedientes/${p.expediente!.id}`}
                    className="codigo ml-2 text-xs text-marca hover:underline"
                  >
                    {p.referencia?.codigo ?? p.expediente?.codigo}
                  </a>
                )}
              </p>
              <p className="text-xs text-tenue">
                {p.beneficiario ?? (p.proveedor ? (p.proveedor.nombre_corto ?? p.proveedor.razon_social) : "Sin proveedor")} · pidió{" "}
                {p.solicitante?.nombre ?? "—"} · {fecha(p.creado_en)}
                {p.fecha_limite && (
                  <span className={vencida ? "font-medium text-alerta" : ""}> · pagar antes del {fecha(p.fecha_limite)}</span>
                )}
              </p>
              {p.estado === "rechazada" && p.motivo_rechazo && <p className="text-xs text-alerta">Motivo: {p.motivo_rechazo}</p>}
              {p.estado === "pagada" && (
                <p className="text-xs text-slate-600">
                  Pagado {p.pagado_en ? fecha(p.pagado_en) : ""} por {p.pagador?.nombre ?? "Finanzas"}
                  {p.medio_pago && <> · {MEDIOS[p.medio_pago as keyof typeof MEDIOS] ?? p.medio_pago}</>}
                  {p.numero_operacion && <> · operación <span className="codigo">{p.numero_operacion}</span></>}
                  {p.voucher_documento_id && (
                    <a href={`/documentos/${p.voucher_documento_id}`} className="ml-1 text-marca hover:underline">
                      ver voucher
                    </a>
                  )}
                </p>
              )}
              {p.estado === "aprobada" && p.aprobador && <p className="text-xs text-slate-600">Aprobó {p.aprobador.nombre}</p>}
              {p.observacion && <p className="text-xs text-slate-600">{p.observacion}</p>}
            </div>
            <span className="codigo text-sm font-semibold">{dinero(p.monto, p.moneda)}</span>
            <Insignia tono={TONO_PAGO[p.estado]}>{ETIQUETA_ESTADO_PAGO[p.estado]}</Insignia>
            <span className="flex flex-wrap gap-1">
              {p.documento_id && (
                <a href={`/documentos/${p.documento_id}`} className="boton-mini">
                  Sustento
                </a>
              )}
              {aprueba && p.estado === "solicitada" && (
                <>
                  <BotonAccion accion={cambiarEstadoPago.bind(null, p.id, "aprobada")} clase="boton-mini border-marca/60 text-marca">
                    Aprobar
                  </BotonAccion>
                  <Ventana boton="Rechazar" claseBoton="boton-mini" titulo="Rechazar solicitud" descripcion={`${p.concepto} · ${dinero(p.monto, p.moneda)}`}>
                    <Formulario accion={rechazarPago.bind(null, p.id)} textoBoton="Rechazar y avisar">
                      <div>
                        <label className="etiqueta" htmlFor={`motivo-${p.id}`}>Motivo (lo verá quien lo pidió)</label>
                        <textarea id={`motivo-${p.id}`} name="motivo_rechazo" rows={3} required className="campo" />
                      </div>
                    </Formulario>
                  </Ventana>
                </>
              )}
              {paga && p.estado === "aprobada" && (
                <Ventana
                  boton="Registrar pago"
                  claseBoton="boton-mini border-marca/60 text-marca"
                  titulo="Registrar pago"
                  descripcion={`${p.concepto} · ${dinero(p.monto, p.moneda)}`}
                  lado="panel"
                >
                  <FichaPago p={p} />
                  <Formulario accion={registrarPago.bind(null, p.id)} textoBoton="Confirmar pago">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="etiqueta" htmlFor={`medio-${p.id}`}>Medio de pago</label>
                        <select id={`medio-${p.id}`} name="medio_pago" className="campo" defaultValue="TRANSFERENCIA">
                          {Object.entries(MEDIOS).map(([v, l]) => (
                            <option key={v} value={v}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="etiqueta" htmlFor={`op-${p.id}`}>N.º de operación</label>
                        <input id={`op-${p.id}`} name="numero_operacion" className="campo codigo" />
                      </div>
                    </div>
                    <div>
                      <label className="etiqueta" htmlFor={`voucher-${p.id}`}>Voucher (PDF o imagen)</label>
                      <input id={`voucher-${p.id}`} name="voucher" type="file" accept="application/pdf,image/*" className="campo" />
                      <p className="mt-1 text-xs text-tenue">Basta con el número de operación o con el voucher.</p>
                    </div>
                  </Formulario>
                </Ventana>
              )}
            </span>
            {(aprueba || paga) && (p.estado === "solicitada" || p.estado === "aprobada") && (
              <p className="w-full rounded-md bg-fondo px-3 py-1.5 text-xs text-slate-600">
                {p.ruc_beneficiario && <>RUC <span className="codigo">{p.ruc_beneficiario}</span> · </>}
                {p.banco ?? "Sin banco"}
                {p.cuenta_bancaria && <> · cuenta <span className="codigo">{p.cuenta_bancaria}</span></>}
                {p.cci && <> · CCI <span className="codigo">{p.cci}</span></>}
                {!p.cuenta_bancaria && !p.cci && <span className="text-aviso"> · faltan datos bancarios en el proveedor</span>}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function NuevaSolicitud({
  expedienteId,
  referenciaId,
  proveedores,
  documentos,
}: {
  expedienteId: number;
  referenciaId: number | null;
  proveedores: { value: number; label: string }[];
  documentos: { value: number; label: string }[];
}) {
  return (
    <Ventana boton="Solicitar pago" titulo="Solicitar pago" descripcion="Llega a jefatura o gerencia con el expediente y el sustento. Finanzas paga cuando se aprueba." icono={<Plus className="h-4 w-4" />}>
      <Formulario accion={solicitarPago.bind(null, expedienteId, referenciaId)} textoBoton="Enviar para aprobación" limpiar>
        <div><label className="etiqueta" htmlFor="f-concepto">Concepto (p. ej. derechos de aduana, THC)</label><input id="f-concepto" name="concepto" required className="campo" /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <select name="proveedor_id" className="campo" defaultValue="">
            <option value="">Proveedor…</option>
            {proveedores.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <div><label className="etiqueta" htmlFor="f-monto">Monto</label><input id="f-monto" name="monto" type="number" step="0.01" min="0.01" required className="campo" /></div>
          <select name="moneda" className="campo" defaultValue="USD">
            <option value="USD">USD</option>
            <option value="PEN">PEN</option>
          </select>
          <div><label className="etiqueta" htmlFor="f-fecha_limite">Pagar antes de</label><input id="f-fecha_limite" name="fecha_limite" type="date" className="campo" title="Pagar antes de" /></div>
        </div>
        <select name="documento_id" className="campo" defaultValue="">
          <option value="">Sustento (documento ya subido)…</option>
          {documentos.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
        <div><label className="etiqueta" htmlFor="f-observacion">Comentario para quien aprueba</label><textarea id="f-observacion" name="observacion" rows={2} className="campo" /></div>
      </Formulario>
    </Ventana>
  );
}
