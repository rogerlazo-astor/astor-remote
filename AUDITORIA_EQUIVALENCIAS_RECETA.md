# ASTOR Remote Clinic — auditoría de equivalencias (30-12-2026)

## Revisión de fuentes
Inventario de la carpeta Recetas de Iquique y subcarpetas: 49 archivos en 5 carpetas, 32 PDF, 1 Word y 16 HTML/TXT auxiliares. 26 PDF/Word permitieron extracción de texto; 7 PDF de imagen fueron procesados localmente con OCR, con lectura insuficiente en varios escaneos. Las órdenes manuscritas o ambiguas requieren verificación del profesional. El conjunto incluye documentos de evaluación, marcha, estudios radiológicos y órdenes; no son 49 recetas independientes. Se evita inferir indicaciones desde informes y no se conservan datos identificativos ni imágenes clínicas en el repositorio.

## Matriz de candidatos para el catálogo de ASTOR
| Grupo de indicación explícita | Candidato de catálogo | Criterio de cotización |
|---|---|---|
| Par tradicional con receta, explícito | LAB. ... PLANTILLA ORTOP. TRADICIONAL CON RECETA | SKU/lista de precios vigentes, par confirmado |
| Una tradicional completa | ... TRADICIONAL 1 SOLO COMPLETA CON RECETA | SKU y lado confirmado |
| Par de plantillas ortopédicas, tecnología no indicada | Tradicional con receta (posible) | Confirmar política comercial ASTOR antes de habilitar regla |
| Cuña medial/lateral, barra retrocapital, descarga, soporte de arco | Plantilla prescrita, componentes técnicos | Confirmar si cada componente está incluido o requiere otra variante; jamás convertir una cuña de 6 mm en realce de talón |
| Realce de talón aislado explícito | Realce 0–6, 7–10, 11–20, 21–30, 31–40, 41–60, 61–100 mm | Lado, altura explícita, SKU y precio actual; la medida ha de corresponder al realce, no a discrepancia observada |
| Una completa + realce | 1 SOLO COMPLETA + REALCE HASTA 2 CM o 2 A 4 CM (variantes históricas) | Confirmar composición y límites, especialmente 20 mm; no confundir con realce aislado |
| CNC / mecanizada explícita | Uso diario, deportiva, terreno cuando conste | Confirmar variante, cantidad y precio; no inferir tecnología desde síntomas |
| Informe de marcha, baropodometría o radiografía | Ningún SKU automático | Evidencia complementaria, no orden de fabricación |
| Indicaciones ilegibles, contradictorias o incompletas | Ninguno | Consulta técnica rápida, sin repetir diagnóstico ni afirmar precio |

## Estado de integración
Se conservan las reglas anteriores y se añade una comprobación obligatoria del tipo de documento y la función de la altura. No hay cotización efectiva sin variante única, fuente Bsale verificada y periodo de vigencia. El buscador de catálogo vigente de Rogers Lazo está pendiente: el acceso a Bsale en el navegador devolvió el desafío de verificación humana. Se requiere exportación de lista de precios por parte de ASTOR o integración autorizada de solo lectura. Los precios registrados en el historial de ventas del 15-12-2026 no se cargan como vigentes. La auditoría no modifica Bsale, datos de pacientes ni registros de facturación. No existe todavía OCR clínicamente validado o precio automático en producción.


## Actualización: catálogo independiente de Bsale (30-12-2026)
El propietario entregó la exportación de precios de venta y confirmó su uso como referencia actual; prevé separar los servicios clínicos de la comercialización de productos. Se normalizaron 38 SKU de laboratorio (19 por sede), un candidato nacional de órtesis plantar 3D para regiones, 19 servicios LBM y dos servicios para revisión. La exportación no confirma impuestos, fecha de vencimiento, estado de cada variante ni alcance de despacho. El catálogo privado de referencia, con identificadores originales y versión propia, se conserva fuera del repositorio público. La regla de cotización ya no exige IDs ni una conexión de Bsale: trabaja con SKU y versión ASTOR, y solo emite referencia interna mientras no exista aprobación comercial. Se verificaron los 18 candidatos explícitos (32 casos con límites de rangos) usando la lista aportada, más 46 pruebas automatizadas de reglas y flujo; sin cobros ni datos clínicos reales. El producto nacional de la lista no se asigna automáticamente a las recetas genéricas hasta aprobar política comercial. Falta conectar el catálogo privado a una fuente de servidor y validar el flujo completo.
