/* ASTOR: cotización de órdenes explícitas. Sin OCR, ni diagnóstico, ni cobro.
 * Usar en servidor con catálogo propio ASTOR, nunca confiar en el cliente.
 * Solo implementa realce de talón independiente y plantilla tradicional explícita.
 */
'use strict';
const HEEL_BANDS = [[0,6],[7,10],[11,20],[21,30],[31,40],[41,60],[61,100]];
function quotePrescription(rx, catalog, now = new Date()) {
  const review = (reason) => ({status:'review', reason});
  if (!rx || rx.documentType !== 'prescription') return review('Se requiere una orden de fabricación explícita; un informe o estudio no equivale a una receta');
  if (rx.readable !== true || rx.explicit !== true || rx.conflict !== false ||
      rx.unmappedInstructions !== false) return review('Indicación ilegible, ambigua, incompleta o no mapeada');
  if (!['arica','iquique'].includes(rx.site)) return review('Lista de precios de sede sin definir');
  let variant;
  if (rx.kind === 'heel_lift_only') {
    if (!['left','right'].includes(rx.side) || rx.quantity !== 1) return review('Confirmar lado y cantidad del realce');
    if (rx.heightRole !== 'prescribed_heel_lift') return review('La medida debe indicar explícitamente el realce de talón; no usar altura de cuña, medición del pie o discrepancia observada');
    if (!Number.isInteger(rx.heightMm) || rx.heightMm <= 0) return review('Confirmar altura explícita en milímetros');
    const band = HEEL_BANDS.find(([min,max]) => rx.heightMm >= min && rx.heightMm <= max);
    if (!band) return review('Altura fuera del catálogo');
    variant = 'heel_lift_' + band.join('_');
  } else if (rx.kind === 'traditional') {
    if (rx.heightRole != null) return review('Medida adicional: confirmar su función y si está incluida en el producto');
    if (rx.heightMm != null) return review('Realce asociado: confirmar variante exacta');
    if (rx.side === 'both' && rx.quantity === 2) variant = 'traditional_pair';
    else if (['left','right'].includes(rx.side) && rx.quantity === 1) variant = 'traditional_single';
    else return review('Confirmar lado y cantidad');
  } else if (rx.kind === 'generic_insole') {
    return review('Plantilla sin tecnología definida: falta confirmar la regla comercial para receta tradicional');
  } else if (rx.kind === 'complete_plus_lift') {
    return review('Plantilla completa + realce: confirmar composición, lateralidad, rango y variante ASTOR');
  } else if (rx.kind === 'custom_correction') {
    return review('Cuña, barra retrocapital, soporte o descarga: comprobar si está incluido en el SKU sin modificar la receta');
  } else return review('Tipo de producto sin correspondencia inequívoca');
  const t = new Date(now).getTime();
  if (!Number.isFinite(t)) return review('Fecha no válida');
  // La lista privada de ASTOR es la autoridad comercial; la procedencia
  // original puede ser una exportación de cualquier proveedor.
  const matches = Array.isArray(catalog) ? catalog.filter(x =>
    x && x.site === rx.site && x.variant === variant) : [];
  // No permitir que una fila incompleta o duplicada enmascare una variante.
  if (matches.length !== 1) return review('No existe un precio ASTOR único para la variante');
  const item = matches[0];
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  if (item.source !== 'astor_catalog' || item.currency !== 'CLP' ||
      typeof item.sku !== 'string' || !item.sku.trim() ||
      typeof item.catalogVersion !== 'string' || !item.catalogVersion.trim() ||
      typeof item.sourceDate !== 'string' || !isoDate.test(item.sourceDate) ||
      !Number.isFinite(Date.parse(item.sourceDate)) || Date.parse(item.sourceDate) > t ||
      new Date(item.sourceDate).toISOString().slice(0,10) !== item.sourceDate ||
      !Number.isSafeInteger(item.price) || item.price <= 0)
    return review('Precio o identidad de catálogo ASTOR no válidos');
  const base = {sku:item.sku, catalogVersion:item.catalogVersion, variant,
    amountCLP:item.price, sourceDate:item.sourceDate, shippingIncluded:false,
    technicalReviewRequired:true, paymentAuthorized:false};
  if (item.priceStatus === 'reference' && item.published === false)
    return {...base,status:'reference',taxTreatment:'unverified',taxIncluded:null,
      validUntil:null,commercialReviewRequired:true,customerReady:false};
  // Una referencia importada jamás se convierte en una oferta al público
  // por el mero hecho de tener un precio. La aprobación proviene del servidor.
  if (item.priceStatus !== 'approved' || item.published !== true ||
      !['included','exempt'].includes(item.taxTreatment) ||
      !Number.isFinite(Date.parse(item.approvedAt)) || Date.parse(item.approvedAt) > t ||
      Date.parse(item.approvedAt) < Date.parse(item.sourceDate) ||
      !Number.isFinite(Date.parse(item.validUntil)) || t >= Date.parse(item.validUntil))
    return review('Precio ASTOR pendiente de aprobación comercial, vigencia o impuestos');
  return {...base,status:'quoted',taxTreatment:item.taxTreatment,
    taxIncluded:item.taxTreatment === 'included',validUntil:item.validUntil,
    commercialReviewRequired:false,customerReady:true};
}
module.exports = { HEEL_BANDS, quotePrescription };
