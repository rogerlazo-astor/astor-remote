# ASTOR Remote Clinic — piloto comercial recuperado (30-12-2026)

**No es una versión clínica de producción.** Conserva el motor, pantallas y módulos históricos en la rama de recuperación. No desplegar index.html ni ingresar antecedentes reales en esta versión. La base IndexedDB de prueba tiene un nombre diferente para no mezclar los registros locales históricos. La sincronización y SDK de Supabase están desactivados; esta rama no verifica la clave OpenAI ni consume créditos de API.

## Dos entradas

- `remote.html`: página comercial independiente; consulta de orientación y cotización vía WhatsApp institucional de Arica / Iquique, etiqueta ASTOR REMOTE. No solicita fotos, recetas, historia clínica ni pagos. Validar los destinos, disponibilidad de atención y publicar esta página separadamente del panel interno antes de promoverla.
- `index.html`: panel interno de piloto local, con embudo inicial, próximos contactos, etapas bloqueadas, cotización/pago, motor histórico de propuesta, recepción LAB, fabricación, despacho y seguimiento. Los casos DEMO están identificados y excluidos de las métricas. Las métricas reflejan solo fichas en el dispositivo; no son todas las ventas ASTOR ni validación bancaria automática.

## Prueba aislada

1. Descargar esta rama sin sobrescribir las aplicaciones actuales.
2. Servir desde carpeta de trabajo aislada: `python3 -m http.server 8765` (solo en localhost: agregar `--bind 127.0.0.1`).
3. Abrir `http://127.0.0.1:8765/remote.html` para comprobar ambos botones (sin enviar mensajes reales).
4. Abrir `http://127.0.0.1:8765/index.html` en un perfil separado. Crear una ficha ficticia y comprobar guardado al cambiar de caso. No utilizar imágenes de personas, recetas ni comprobantes reales.
5. Completar el consentimiento y los antecedentes de prueba; generar y revisar propuesta; registrar la decisión profesional, ajustes y aprobación. El comprobante no valida el pago. Registrar monto, fecha, referencia, responsable y confirmación ficticia antes de elegir Validado.
6. Recepción LAB revisa, identifica al responsable y libera una sola vez. Seleccionar técnico y recorrer cada etapa; control de calidad antes de despacho. Registrar transporte y seguimiento y confirmar recepción. Revisar el tablero y la historia.
7. Ejecutar `node --test tests/workflow.test.cjs`. Son pruebas de reglas y motor, no una prueba funcional de navegador, ni una validación biomecánica. La prueba automatizada usa archivos Blob sintéticos, no imágenes clínicas reales.

## Antes del primer caso real

- Probar visualmente el recorrido completo, también en móvil, persistencia, recuperación y separación de fichas; validar el protocolo clínico y los criterios de exclusión con el profesional responsable.
- Asegurar un entorno de staging separado, autorización por rol, políticas RLS/Storage, acceso a archivos mediante enlaces temporales, validación de transiciones en servidor, auditoría, respaldo y protección de datos. No confiar en validaciones del cliente como seguridad.
- Confirmar oferta y precio, alcance de envío/controles, responsable de WhatsApp y tiempos de atención. Evitar prometer plazos o resultados no comprobados. Mantener los antecedentes clínicos fuera de la landing pública.
- No cambiar main (contiene material ajeno al proyecto) ni reemplazar los registros históricos hasta verificar destino, respaldo y migración.
- Cotizar manualmente durante el piloto. No habilitar recargas automáticas ni integrar IA/pagos externos hasta que exista un uso justificado.

## Resultados técnicos

- 16 pruebas automatizadas aprobadas de reglas/flujo y motor de fabricación.
- Sintaxis de todos los JS y comprobación estática de rutas y IDs HTML.
- No se pudo realizar prueba interactiva de navegador en este entorno. Pendiente la validación visual, prueba funcional y puesta en producción segura.
