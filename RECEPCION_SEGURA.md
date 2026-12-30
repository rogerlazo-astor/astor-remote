# ASTOR Remote Clinic — recepción segura y entrada comercial (30-12-2026)

## Estado
Se agrega una recepción de piloto por invitación, aislada de las tablas clínicas históricas y de la cola comercial. No hay miembros activos, casos ni archivos del piloto. No activar cuentas reales todavía.

- `astor_intake_members`: lista explícita de participantes y profesional asignado, modificable solo por administración de base. La sesión anónima no otorga acceso.
- `astor_intake_cases`: el paciente puede crear/editar su borrador; profesional asignado solo puede ver expedientes enviados y emitir decisión fundamentada. El paciente no puede liberarse por sí mismo ni cambiar identidad, modalidad ni profesional. Sin fabricación o cobro automático.
- `astor-intake-pilot`: bucket privado con tipos de archivo limitados, máximo configurado de 50 MiB por objeto; ruta propietario/caso/tipo. Acceso restringido a participantes autorizados por caso. Retomas solo en borrador o corrección. La aplicación debe resolver de forma explícita extensiones, retomas y versiones de adjuntos.
- El envío requiere contacto, motivo, aceptación de protocolo piloto aún pendiente de aprobación, adulto, medidas coherentes, declaración de antecedentes y 10 fotos de ambos pies y video de marcha; con orden, requiere además el adjunto de la orden. Validaciones de consistencia informática, no de exactitud biomecánica ni aptitud clínica.
- Si hay signos de alerta declarados se impide la opción apto remoto en el piloto; requiere revisión profesional. La regla provisional deberá validarse por ASTOR.
- Auditoría privada de creación/cambio de estado, sin contenido clínico. No hay endpoints de pago, fabricación ni API OpenAI.
- No se modifican las tablas/archivos históricos, ni se matricula a ninguna persona real.

## Verificación
Migración `astor_remote_intake_pilot` aplicada. `tests/intake-security.sql`: cuentas e identidades sintéticas en una única transacción con rollback. Se comprobaron lectura/edición propia, bloqueo de aprobación por paciente, cambio de asignación, envío incompleto, versión, envío sin archivos, cambio de rol, borrado, aislamiento de otro paciente, bloqueo de lectura/aprobación de borradores por revisor, matrícula inactiva, sesión anónima, auditoría y bucket privado.
Conteos antes/después: 265 usuarios Auth, 19 perfiles, 5 casos históricos, 1 referencia y 1 objeto histórico; piloto 0 miembros, 0 casos, 0 eventos y 0 objetos. No se inspeccionaron contenidos personales.
Advisors: RLS sin políticas en eventos privados (intencional: denegación total de clientes); advertencias históricas de roles/sesiones anónimas y contraseñas comprometidas; aviso genérico de sesiones anónimas en nuevo caso/Storage, con exclusión comprobada por dependencia de membresía. No constituye auditoría de seguridad completa.

## Próximo hito obligatorio
Conectar la guía existente con login y sesión en memoria; adjuntos privados usando su JWT (nunca claves privilegiadas); revisión con usuario profesional real autorizado. No reutilizar IndexedDB histórico para datos reales. Probar API de Storage y RLS de extremo a extremo (subida, retoma, lectura, rechazo cruzado, expiración/revocación, concurrencia con envío y MIME real), respaldo/restauración y trazabilidad. Validar el consentimiento, criterios de exclusión, fotos y medidas con el profesional y requisitos de privacidad, antes de cualquier alta real. Tras aprobación, vincular la referencia del expediente al proceso de cotización/conciliación sin replicar antecedentes en el CRM. Documento tributario por el canal existente y seguimiento lab/QA/despacho.

## Entrada comercial
`remote.html` conserva los contactos institucionales de Arica/Iquique, presenta ambas modalidades con CTA propia y muestra ejemplos visuales de la atención guiada, explícitamente ilustrativos. Mensaje inicial sin nombres ni archivos de salud; no se envía nada automáticamente. El enlace de demostración no habilita expedientes, pagos ni captura de archivos reales.
