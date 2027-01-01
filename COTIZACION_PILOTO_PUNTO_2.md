# ASTOR Remote Clinic — punto 2: precio aprobado y despacho separado

Candidato de staging. No habilita venta, transferencia, pacientes, precios reales publicados ni procesamiento de IA. Conserva intacta `astor_catalog_reference`, que permanece como referencia interna. Las tarifas concretas del catálogo son privadas y no se incluyen en el repositorio.

## Implementación
- `supabase/staging/astor_quote_pilot.sql`: tabla de aprobaciones restringida mediante RLS; solo administración puede registrar una aprobación nueva para una referencia concreta, con importe idéntico a su fuente, unidad (par o pieza), tratamiento tributario confirmado y fecha de vigencia. Sin UPDATE/DELETE directos. No se crea ninguna aprobación al aplicar el candidato.
- Alcance inicial: órdenes explícitas de un par tradicional y de un realce de talón independiente de 11–20 mm. Recetas ambiguas, otras variantes y tarifa nacional sin sede quedan en revisión.
- `astor_prescription_quote_draft(p_rx,p_delivery)` reutiliza el cotizador interno. Retiro: flete cero, solo sede coincidente. Despacho: comuna, transportista, referencia, monto, fecha/hora y vigencia de la cotización del transporte confirmadas por el equipo. No se aceptan direcciones ni campos de datos personales en la API. Sin una aprobación y, si corresponde, un flete confirmado, no devuelve un total para el cliente. La confirmación del flete por el equipo no implica verificación automática con el transportista.
- La respuesta nunca autoriza cobro, fabricación o diagnóstico; revisión técnica obligatoria. Falta integrar la llamada en un portal de equipo de staging y probar un caso autenticado. No utilizar esta migración en producción antes de verificar precio, impuestos y despacho con Rogers/contabilidad; no sustituye boleta/factura.

## Verificación
`npm ci --prefix tests/intake-local` y `node tests/intake-local/test-quote.mjs`: cuatro SQL aplicados a una base PostgreSQL 17 PGlite aislada, 27/27 casos. Importes y cotizaciones de transporte inventados exclusivamente para fixture; no tarifas comerciales. Se probó administración/staff/paciente, sesiones anónimas, precio no aprobado, unidad y vigencia, importe exacto, retiro y flete separado, protección contra sobreescritura, falta de datos y tarifa nacional no confirmada. No prueba recepción de pagos, servicios de correo ni sistema tributario.
