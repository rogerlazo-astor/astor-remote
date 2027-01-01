# ASTOR Remote Clinic — punto 1: recepción segura de recetas

31-12-2026, Arica. Candidata **no habilitada para pacientes reales**. No modifica la publicación actual, no crea usuarios ni documentos en Supabase, no incurre en OCR ni cobros.

## Resultado de validación
- 91 pruebas Node aprobadas, incluidas la configuración explícita de staging, el rechazo de producción y la recuperación de un envío interrumpido sin duplicar el expediente en una simulación de UI/HTTP con PDF ficticio.
- PostgreSQL 17 PGlite 0.3.16: tres migraciones de ingreso reproducidas en memoria con contratos mínimos Auth y Storage; tres suites SQL aprobadas (aislamiento, casos positivos, inmutabilidad y revocación de membresía con sesión previa). Cero filas ficticias persistentes después del rollback.
- `recepcion.html` no hereda la configuración histórica de nube: `recepcion.config.js` viene apagado. Solo habilitar una configuración separada de staging sintético, con URL HTTPS propia de Supabase distinta del proyecto productivo, clave pública `sb_publishable_` y origen exacto. No añadir secretos al repositorio. OCR apagado. La CSP restringe los recursos y conexiones.

## Reproducir sin datos reales
```sh
node --test tests/*.test.cjs tests/*.test.mjs
npm ci --prefix tests/intake-local
npm test --prefix tests/intake-local
```
Los tests SQL prueban las políticas de PostgreSQL sobre metadatos, no una API de Storage real ni emisión/entrega de correos. La simulación UI incluye el archivo sintético, pero usa un backend en memoria y no navegador real. No constituye prueba clínica ni autorización de venta.

## Aceptación antes de abrir el piloto autenticado
1. Usar un entorno Supabase aislado sin datos reales y sin gastos adicionales confirmados. Si no hay cupo gratuito, usar un stack local; no desactivar un proyecto existente ni habilitar producción para la prueba. La restricción del cliente no reemplaza los controles RLS del servidor.
2. Crear dos pacientes ficticios y dos revisores ficticios, asignados por administración; activar y revocar membresías. Nada de altas públicas en este portal.
3. Desde dos dispositivos/pruebas genuinas: iniciar sesión, subir PDF/JPG sintético, interrumpir conexión, retomar, comprobar que solo el titular y el revisor asignado acceden a bytes y estado. Verificar que otro revisor, otro paciente, sesión anónima e inactiva no accedan; que no se puedan sustituir o borrar archivos ya enviados. Confirmar expiración y salida.
4. El revisor verifica legibilidad y marca lectura o pide una nueva orden; jamás se autoriza diagnóstico, cobro ni fabricación desde este paso. La evaluación clínica no se exige para consultar una indicación médica explícita, pero la validación técnica se mantiene antes de fabricar.
5. Antes de pacientes reales: confirmar retención, consentimiento, privacidad, revisión profesional y proceso de corrección/solicitud nueva; habilitación expresa, precios nacionales/despacho aprobados y control de calidad. OCR con muestras ficticias es independiente y requiere autorización expresa para usar cuota/consumir créditos.

## Siguiente punto
Validar dos indicaciones claras (par tradicional bilateral y realce independiente de 15 mm), precio/impues­tos/unidad y despacho por sede. La IA no calcula el precio ni genera una indicación nueva.
