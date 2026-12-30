# ASTOR Remote Clinic — catálogo y embudo independiente (30-12-2026)

## Cambios aplicados en Supabase
- Migración `astor_catalog_reference_and_routes`: catálogo de solo consulta para cuentas autorizadas staff/admin, RLS y denegación de acceso anónimo y de pacientes, sin permisos de escritura para clientes. Cada valor conserva SKU, versión, fecha y procedencia; la tabla obliga a que todos estén en estado de referencia no publicada e impuestos sin confirmar. Ninguna credencial o precio real se versiona en este repositorio.
- Importación separada de 60 referencias de la lista entregada por el propietario: 38 variantes de laboratorio, 19 prestaciones LBM, 2 servicios por revisar y 1 candidato nacional. Una prestación con valor cero se presenta como pendiente, no como gratuita.
- Campo comercial `care_path`. Con orden, un miembro autorizado puede pasar desde Contactado a Cotizado, sin coordinación de evaluación redundante. Sin orden o modalidad desconocida, mantiene la etapa de evaluación. No cambia el requisito de conciliación de pago, ni habilita fabricación o cobro automático. No guardar contenido de la receta en el CRM.

## Verificación
- Prueba SQL transaccional `tests/catalog-and-routes-security.sql` aprobada: cliente paciente bloqueado, sesión anónima bloqueada incluso con perfil staff sintético, escalamiento de rol bloqueado, staff lectura pero no escritura, rutas con/sin orden, modalidad inmutable después de cotizar y discrepancia de pago bloqueada. Rollback de todos los usuarios y consultas sintéticos.
- Conteo final en servidor: 60 referencias, 0 publicadas; 19 perfiles y 5 casos clínicos históricos intactos; 0 consultas comerciales, 0 miembros/casos/archivos del piloto.
- 52 pruebas unitarias aprobadas (incluye reglas de navegación y búsqueda de catálogo).
- Asesores de seguridad: no figura advertencia específica de la nueva tabla. Persisten advertencias históricas en roles, sesiones anónimas y protección de contraseñas, así como el aviso de no tener política de acceso a auditoría privada (intencional). No constituye certificación de seguridad.
- Nueva interfaz de gestión con selector de modalidad y consulta autenticada de catálogo, filtro por sede y búsqueda de nombre/SKU. Código guardado en rama de recuperación, no publicado. La prueba visual/móvil no pudo ejecutarse: Chromium no está instalado en el entorno local. Se conserva prueba automatizada con backend sintético para ejecutarla al disponer de navegador. Nunca se usa un precio de referencia para rellenar automáticamente un monto final.
- El catálogo está en la base real, pero no está publicado a pacientes. El motor de reconocimiento de tipos de receta se probó localmente con datos desidentificados y aún no existe la integración OCR/servidor para reconocer una orden real.

## Siguiente hito
1. Probar en navegador de desarrollo el tablero y su inicio de sesión con responsable autorizado; desplegar solo el tablero tras validarlo.
2. Definir política exacta de precio nacional, alcance de despacho, tratamientos tributarios y vigencia. No suponer que la variante central 3D sustituye receta tradicional o CNC.
3. Construir entrada segura temprana con receta, sin exigir el expediente completo para obtener el precio. Validar lectura estructurada y confirmar indicaciones dudosas, sin diagnóstico automático. Mantener la captura de medidas y la revisión antes de fabricar.
4. Vincular cotizaciones a SKU/versión y pedido, sin duplicar datos clínicos en la cola comercial. Preparar seguimiento y conciliar pagos manualmente. No dejar de utilizar Bsale para emitir documentos antes de validar su sustitución tributaria.
5. Auditar el módulo de agenda y ficha clínica en ASTOR Ecosystem antes de añadir otra suscripción. Prioridad de ingresos: circuito nacional de plantillas con receta.
