# Cotización temprana con orden médica
Decisión de diseño: el paciente con orden no debe repetir una evaluación clínica. El precio se calcula tras reconocer la indicación explícita, antes del registro completo de imágenes/medidas. La cotización no equivale a aprobación de fabricación ni cobro. La verificación técnica de la orden y medidas se conserva antes de producir; las excepciones se derivan a un profesional. Sin orden, se conserva el flujo de evaluación funcional.

## Contrato de integración pendiente
1. Recibir la orden por canal autenticado, privado, con consentimiento y política de tratamiento aprobada. No exponer RUT, nombres, códigos de portal ni imágenes en el catálogo comercial.
2. OCR/lectura estructurada: extraer solamente indicaciones explícitas, lado, cantidad, altura y tipo de producto; normalización de unidades y comprobación de legibilidad y ambigüedad. No inferir, completar, diagnosticar ni modificar prescripción.
3. Resolver lista de precios/sede con una política comercial aprobada. Sin sede definida, no emitir precio final.
4. Consultar el catálogo comercial propio ASTOR, mantenido en servidor por Rogers Lazo: SKU, versión de catálogo, moneda CLP, tratamiento tributario, estado y vigencia. La exportación de Bsale es solamente una fuente inicial reemplazable. Falla cerrada cuando falta el precio o hay más de un resultado. Una referencia interna nunca es oferta publicada.
5. La regla `rx-quote.rules.js` devuelve una referencia interna o una cotización de producto aprobada, ambas sin despacho ni autorización de pago. La interfaz debe mostrar concepto, precio, impuestos, vigencia, costo de despacho pendiente y opción de asistencia.
6. El equipo revisa medidas, detalles técnicos y cualquier excepción antes de fabricar. No alterar la indicación sin aclaración.
7. El pago, despacho y documento de venta/reembolso quedan sujetos a integración y validación separadas.

## Alcance del código inicial
El módulo reconoce dos familias explícitas: realce de talón independiente y tradicional (par o unidad). Rangos de realce según catálogo mostrado: 0–6, 7–10, 11–20, 21–30, 31–40, 41–60 y 61–100 mm; requiere altura positiva entera. Un realce asociado a una plantilla completa no se confunde con uno aislado. Variantes adicionales, instrucciones no mapeadas y alturas fraccionarias quedan pendientes de revisión. No contiene precios reales, credenciales ni datos de pacientes. Los valores de las pruebas versionadas son ficticios. La comprobación local con el catálogo privado de precios reales se realizó aparte.

Pendiente: definir tarifa nacional y envío, confirmar impuestos y vigencia, política comercial de receta genérica y combinaciones, OCR validado con especialistas, integración segura servidor y pruebas completas. Ningún paciente real, recaudación ni API se ha utilizado en esta fase.
