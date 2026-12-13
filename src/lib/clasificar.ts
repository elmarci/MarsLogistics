// Sugiere el tipo de documento a partir del nombre del archivo (BL_MSCU123.pdf → BL).
// Es solo una sugerencia: el usuario la puede cambiar antes de subir.
const REGLAS: [RegExp, string][] = [
  [/\bliq(uidacion)? ?(del )?agente\b/, "LIQ_AGENTE"],
  [/\b(liq(uidacion)? ?(de )?tributos?|tributos)\b/, "LIQ_TRIBUTOS"],
  [/\b(gre|guia( de)? remision)\b.*\bremit/, "GRE_REMITENTE"],
  [/\b(gre|guia( de)? remision)\b.*\btransp/, "GRE_TRANSPORTISTA"],
  [/\b(awb|mawb|hawb|guia aerea)\b/, "AWB"],
  [/\b(bl|hbl|mbl|bill of lading|conocimiento de embarque)\b/, "BL"],
  [/\b(dam|dua|declaracion aduanera)\b/, "DAM"],
  [/\b(packing|packing list|pl)\b/, "PACKING"],
  [/\b(invoice|factura comercial|commercial invoice|ci)\b/, "FACTURA"],
  [/\b(poliza|seguro|insurance)\b/, "POLIZA"],
  [/\b(certificado de origen|cert(ificate)? of origin|co)\b/, "CERT_ORIGEN"],
  [/\b(msds|sds|hoja de seguridad)\b/, "MSDS"],
  [/\b(visto bueno|vobo|volante)\b/, "VISTO_BUENO"],
  [/\blevante\b/, "LEVANTE"],
  [/\b(duda razonable|notificacion)\b/, "NOTIF_DUDA"],
  [/\bconformidad\b/, "CONFORMIDAD"],
  [/\b(ticket|acta de ingreso|ingreso almacen)\b/, "TICKET_INGRESO"],
  [/\b(acta|inspeccion|aforo)\b/, "ACTA_INSPECCION"],
  [/\beir\b/, "EIR"],
  [/\b(voucher|comprobante|constancia de pago|pago)\b/, "COMPROBANTE"],
  [/\b(factura|fact|f0\d\d)\b/, "FACTURA"],
];

export function sugerirTipo(nombreArchivo: string, disponibles: string[]): string {
  const n = nombreArchivo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, "")
    .replace(/[_\-.]+/g, " ");
  for (const [patron, tipo] of REGLAS) if (patron.test(n) && disponibles.includes(tipo)) return tipo;
  return disponibles.includes("OTRO") ? "OTRO" : (disponibles[0] ?? "");
}
