# Punto 15 — Recepción única del piloto de recetas

**Candidato sintético, no aplicar en producción.** El alcance inicial de ASTOR Remote es el circuito de una receta profesional existente. La admisión cerrada o abierta decide si los pacientes invitados pueden crear una solicitud nueva en la ruta `astor_rx_requests`, no autoriza la ruta histórica de evaluación ni registros de la aplicación anterior. 

El control añade revocación de escritura y políticas restrictivas en tablas antiguas y sus buckets. Los registros/archivos existentes no se eliminan ni se cambian; las políticas de lectura autorizada siguen como estaban. Incluso si se concediera accidentalmente un permiso de escritura más adelante, las políticas restrictivas impiden insertar/editar/borrar por las rutas históricas. Los datos de prueba restaurados permanecen legibles, pero no permiten nuevas cargas ni modificación desde la vía histórica. La nueva ruta autorizada sigue funcionando en el flujo integral.

Comprobar que:
- Admitido con puerta abierta puede crear receta nueva según el flujo nuevo, pero no una ficha ni archivos históricos.
- Con puerta pausada, no puede crear otra receta, sin eliminar ni cancelar pedidos ya existentes.
- Registros anteriores siguen disponibles dentro del alcance autorizado, no se eliminan originales ni registros.
- El respaldo sintético conserva los registros anteriores como solo lectura. Los DTE, cobros y evaluaciones médicas reales siguen fuera del ensayo.

Antes de aplicar una política semejante a un proyecto existente, verificar con el responsable los casos previos, titularidad, acceso, conservación y continuidad de clientes, y validar un plan de migración/rollback. No revocar o convertir identidades reales, ni eliminar cuentas/registros, ni cambiar almacenamiento en el proyecto operativo por este candidato.
