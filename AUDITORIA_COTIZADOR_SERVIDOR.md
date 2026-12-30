# ASTOR Remote Clinic — cotización interna por orden (30-12-2026)

## Implementación
- El servidor cuenta con la función `public.astor_prescription_reference(jsonb)`, aplicada mediante migración. Consulta el catálogo autorizado de ASTOR con permisos del solicitante (SECURITY INVOKER). Requiere usuario autenticado de staff/admin, excluye sesiones anónimas y no permite escritura ni emitir pagos.
- Equivalencias conservadoras: plantilla tradicional explícita (unidad/par según lateralidad) y realce de talón independiente explícito, unilateral y altura entera en mm. Incluye límites de todos los tramos del catálogo para Arica e Iquique. Un documento no legible, una indicación ambigua, una combinación no validada, o un pedido nacional sin tarifa aprobada no recibe un importe automático.
- Devuelve SKU, variante, versión y fecha de referencia e importe CLP; imposición, vigencia y despacho no se han confirmado. No publica valor, no es cotización final y no abre pagos.
- El formulario interno consulta el servidor con campos estructurados sin nombres, RUT, imágenes ni diagnósticos. Exige confirmación de la indicación, invalida instantáneamente el resultado si se cambia un campo, y limpia el contenido al cerrar sesión. No altera la consulta comercial ni copia automáticamente un monto definitivo. Aún requiere desplegarse después de prueba en navegador.
- Catálogo independiente de Bsale, preservado en Supabase. El historial de los precios de referencia queda trazable. Los valores y documentos clínicos reales no se incluyen en el repositorio.

## Verificación
- 54 pruebas de código aprobadas.
- Prueba SQL transaccional: 32 casos de correspondencia (incluye extremos de los tramos), 22 casos que deben pasar a revisión, aislamiento staff/paciente/sesión anónima, rollback.
- Base: 60 referencias, cero publicadas, 19 perfiles y 5 casos históricos intactos; cero consultas, miembros y casos del piloto. La función no es SECURITY DEFINER y no admite EXECUTE por rol anon.
- Asesores de seguridad: persisten advertencias de políticas históricas de sesiones anónimas, función histórica de staff, y contraseñas comprometidas. El nuevo piloto no tiene política de acceso cliente a sus eventos privados, intencionalmente. No se certifica la seguridad integral.
- Prueba de navegador con backend sintético ampliada (confirmación, llamada RPC, rechazo ambiguo, ausencia de escritura/cobro, limpieza de sesión y ancho móvil). No fue ejecutable: falta Chromium local. La rama de producción permanece sin cambios.

## Siguiente corte de entrega: recepción primero, fabricación después
El piloto actual exige fotos, video, medidas y orden antes de enviar el expediente completo. Es una barrera comercial innecesaria para el caso con orden, pero no basta eliminar las comprobaciones existentes. Se separará la solicitud inicial de precio de la ficha técnica:
1. Modalidad con orden: invitación/identificación autorizada, consentimiento aprobado, canal privado y fotografía o PDF de la receta. No exigir 10 fotos, marcha ni diagnóstico previo para conocer el precio. Si la orden está ilegible, incompleta o presenta instrucciones ambiguas, solicitar aclaración específica, no una evaluación completa por defecto.
2. Validación de lectura: extraer solo campos pertinentes con trazabilidad y confirmación de la indicación. El documento y datos identificatorios permanecen fuera del CRM y no se transfieren a un proveedor de IA sin validar privacidad, autorización, retención y controles. La función nueva ya puede consumir una indicación estructurada; OCR real aún no integrado.
3. Cotización formal: confirmar equivalencias, tarifa nacional, impuestos, despacho, plazo y total. Guardar SKU, versión y monto de la cotización aceptada, con referencias al identificador del caso, sin duplicar la receta. Registrar pago conciliado, nunca una venta automática por el mero reconocimiento.
4. Captura técnica guiada con fotos pertinentes y referencia de escala; revisión de medidas/ajuste y orden antes de liberar fabricación. Sin orden: evaluación funcional remota autorizada, captura necesaria, revisión profesional y derivación si procede. No diagnosticar ni diseñar órtesis solo a partir de una imagen.
5. Laboratorio, control de calidad, despacho, documento tributario y seguimiento posterior. No prometer cobertura/reembolso de ISAPRE/FONASA sin verificar requisitos aplicables.

### Condición de lanzamiento
Pruebas de navegador móvil con usuarios sintéticos, aislamiento real en API/Storage, consentimiento y política comercial aprobados, trazabilidad de cotización/orden, prueba de pago/documentación/entrega, revisión profesional de captura y medidas. Solo entonces matricular pacientes reales. No contratar otra herramienta de agenda ni cancelar Bsale hasta verificar la alternativa y las obligaciones de emisión.
