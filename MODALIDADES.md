# Dos modalidades de ASTOR Remote Clinic
Fecha: 30-12-2026.

La aplicación no es el CRM. Se conserva el desarrollo clínico recuperado, incluyendo captura guiada de diez fotografías, postura, video de marcha, medición mediante referencia de escala, ficha de ambos pies, revisión, propuesta técnica, recepción LAB, producción, despacho e informe.

## Con orden médica
El paciente adjunta la orden, consentimiento, antecedentes, fotografías y medidas. El protocolo piloto mantiene la captura y revisión del profesional y la validación de pago antes de liberar la orden. No asumir la validez de la orden ni de las medidas.

## Sin orden médica
Se inicia evaluación funcional remota sin exigir receta. La regla provisional requiere las cinco vistas de cada pie, marcha, medidas y consentimiento. La revisión exige decisión y fundamento específicos del profesional; si no es apto se deriva. No se genera diagnóstico médico automático. Estas reglas son criterios de prueba conservadores, no protocolo clínico aprobado.

## Estudios, documentos y reembolso
Campos opcionales para adjuntar informe y archivo de estudio entregados por el paciente (PDF/imagen). No almacenar claves, códigos de acceso de portales médicos ni usar RUT para autenticarse en terceros.
El registro de documentos incluye entidad, folio y comprobación de preparación. No se ha integrado la facturación ni emisión de documentos tributarios; se mantienen los sistemas autorizados de ASTOR. No prometer cobertura o reembolso.
Pendiente estrategia de archivos privados por rol y auditoría, sesión real, expediente de entrega y validación de medición/criterios clínicos. No se han enviado datos a la API.

## Prueba
21 pruebas unitarias, incluyendo cinco nuevas de selección de modalidad, orden obligatoria cuando corresponde, captura completa sin orden, aprobación profesional y bloqueo por alertas.
La rama de recuperación sigue con nube desactivada. La demostración separada no acepta archivos reales ni usa la cámara o el backend; los casos se mantienen solo en memoria y se pierden al recargar.
