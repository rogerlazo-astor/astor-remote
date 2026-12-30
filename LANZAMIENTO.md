# ASTOR Remote Clinic — lanzamiento comercial controlado (30-12-2026)

- Página pública de consultas: https://rogerlazo-astor.github.io/astor-remote/remote.html
- Tablero de equipo: https://rogerlazo-astor.github.io/astor-remote/gestion.html
- Repositorio: rogerlazo-astor/astor-remote. GitHub Pages usa la rama astor-clinic-restored-20261014, no main.
- Commit comercial en rama de publicación: 41f21051a03b5d3df4a73c5b7dd16e7c974241d0.
- La rama de recuperación contiene el piloto técnico y la migración de la cola comercial; no activar sincronización clínica durante el piloto.

## Flujo comercial
1. Cliente llega a remote.html y elige WhatsApp Arica o Iquique.
2. Equipo autorizado registra nombre, teléfono, ciudad, origen, próximo contacto y etapa. No incluir información clínica, recetas, fotografías ni RUT.
3. Contactado → Evaluación coordinada → Cotizado (monto CLP).
4. Confirmar solo tras evaluación profesional y recepción real del pago: ingresar monto, fecha y referencia, marcar verificación. No se emite factura ni se procesa un cargo desde este tablero. Conciliar con caja/banco y emitir documento tributario por el canal existente.
5. Cerrar al completar atención. No concretado solo si no hay pago confirmado. Cambios de pagos conciliados requieren revisión administrativa.

## Verificación realizada
- 16 pruebas automatizadas del flujo de piloto: aprobadas.
- Navegador: prueba ficticia del piloto, bloqueo de producción sin requisitos, caso ficticio no aparece en KPIs comerciales.
- Navegador: prueba ficticia del tablero con backend simulado aislado; creación, agenda, cotización y conciliación manual. El backend simulado no se publica.
- Supabase real: migración aplicada; pruebas transaccionales con rollback para permisos de equipo y paciente, sesión anónima, transición de etapas, conciliación e inmutabilidad de pago. Sin inserciones de prueba persistidas.
- Registros clínicos previos conservados: 5 casos, 19 perfiles, 1 registro de archivo y 1 objeto de almacenamiento. Consulta limitada a conteos, sin inspección de datos personales.
- Pendiente: inicio de sesión real del responsable en el tablero y verificación desde un dispositivo real; flujo clínico remoto autenticado, autorización clínica y seguridad de archivos de extremo a extremo. No utilizar el portal histórico para recibir datos clínicos nuevos ni habilitar fabricación remota automática hasta validación clínica y técnica.
- No se requiere API de OpenAI para este embudo; sin gasto de publicidad nuevo ni cargos automáticos.
