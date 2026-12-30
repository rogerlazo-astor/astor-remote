/* ASTOR: cotización de órdenes explícitas. Sin OCR, ni diagnóstico, ni cobro.
 * Usar en servidor con catálogo autorizado Bsale, nunca confiar en el cliente.
 * Solo implementa realce de talón independiente y plantilla tradicional explícita.
 */
'use strict';
const HEEL_BANDS = [[0,6],[7,10],[11,20],[21,30],[31,40],[41,60],[61,100]];
function quotePrescription(rx, catalog, now = new Date()) {
  const review = (reason) => ({status:'review', reason});
  if (!rx || rx.readable !== true || rx.explicit !== true || rx.conflict !== false ||
      rx.unmappedInstructions !== false) return review('Indicación ilegible, ambigua, incompleta o no mapeada');
  if (!['arica','iquique'].includes(rx.site)) return review('Lista de precios de sede sin definir');
  let variant;
  if (rx.kind === 'heel_lift_only') {
    if (!['left','right'].includes(rx.side) || rx.quantity !== 1) return review('Confirmar lado y cantidad del realce');
    if (!Number.isInteger(rx.heightMm) || rx.heightMm <= 0) return review('Confirmar altura explícita en milímetros');
    const band = HEEL_BANDS.find(([min,max]) => rx.heightMm >= min && rx.heightMm <= max);
    if (!band) return review('Altura fuera del catálogo');
    variant = 'heel_lift_' + band.join('_');
  } else if (rx.kind === 'traditional') {
    if (rx.heightMm != null) return review('Realce asociado: confirmar variante exacta');
    if (rx.side === 'both' && rx.quantity === 2) variant = 'traditional_pair';
    else if (['left','right'].includes(rx.side) && rx.quantity === 1) variant = 'traditional_single';
    else return review('Confirmar lado y cantidad');
  } else return review('Tipo de producto sin correspondencia inequívoca');
  const t = new Date(now).getTime();
  if (!Number.isFinite(t)) return review('Fecha no válida');
  const matches = Array.isArray(catalog) ? catalog.filter(x =>
    x && x.site === rx.site && x.variant === variant && x.active === true &&
    x.source === 'bsale' && x.verified === true && typeof x.variantId === 'string' && x.variantId &&
    typeof x.priceListId === 'string' && x.priceListId &&
    x.currency === 'CLP' && x.taxIncluded === true && Number.isSafeInteger(x.price) && x.price > 0 &&
    Number.isFinite(Date.parse(x.verifiedAt)) && Date.parse(x.verifiedAt) <= t &&
    Number.isFinite(Date.parse(x.validUntil)) && t < Date.parse(x.validUntil)) : [];
  if (matches.length !== 1) return review('No existe un precio Bsale vigente y único para la variante');
  const item = matches[0];
  return {status:'quoted', variantId:item.variantId, priceListId:item.priceListId, variant,
    amountCLP:item.price, taxIncluded:true, shippingIncluded:false, validUntil:item.validUntil,
    technicalReviewRequired:true, paymentAuthorized:false};
}
module.exports = { HEEL_BANDS, quotePrescription };
