# Punto 8 — Control privado y pausa reversible

**Candidato de prueba sintética. No publicado ni aplicado a una base alojada.**

## Alcance exacto
- La recepción de nuevas recetas y la creación de pedidos del nuevo piloto arrancan cerradas.
- Para crear, se necesita: sesión no anónima, membresía de paciente vigente con profesional asignado,
  invitación explícita vigente y recepción abierta. El administrador de prueba solo autoriza un
  UUID ya registrado como paciente activo; no crea cuentas, envía correos, cambia roles ni concede
  lectura de casos ajenos. La lista de invitaciones es privada para el administrador.
- En el portal de equipo, el administrador puede abrir/pausar y autorizar/retirar invitaciones.
  La administración usa un motivo sintético y registra una versión monotónica, fecha y actor;
  el servidor rechaza versiones obsoletas, cambios repetidos y actores no autorizados.
- La pausa bloquea INSERT de recetas y INSERT de pedidos, incluso una llamada API directa con un
  JWT que antes funcionaba. El bloqueo compartido de la fila de control se mantiene hasta el fin
  de la transacción y se serializa contra el cierre o la retirada de acceso. Un ingreso confirmado
  antes de la pausa es existente y se mantiene. Tras confirmar pausa no puede ingresar otro.
- No se cancela, reembolsa, elimina ni modifica un pedido existente por pausar. Recepciones ya
  creadas conservan su archivo/estado (pueden finalizar una carga iniciada), y pedidos ya creados
  conservan revisión, conciliación y cadena de fabricación/entrega según permisos y controles
  del flujo. **Pausa comercial no significa detención clínica ni bloqueo universal de pagos.**
  Ante riesgo clínico, inmovilizar el pedido individual con el mecanismo administrativo existente.
- Retirar invitación bloquea nuevos ingresos y pedidos de esa persona; no equivale a borrar su
  expediente ni revocar sus permisos anteriores. Si hay un incidente de seguridad, revocar
  por separado la membresía/rol y la sesión con gestión autorizada. RLS y controles de versión
  siguen aplicándose. No usar invitaciones para datos reales.
- Ante error consultando el control, la interfaz no ofrece crear nuevas solicitudes. Las
  validaciones del servidor son autoritativas aun si el navegador está desactualizado.

## Reversión y recuperación
1. Pausar desde la cuenta administradora autorizada; verificar estado y versión, y que la API
   deniega nuevas solicitudes/pedidos. No retirar todas las membresías, deshabilitar el proyecto,
   modificar pagos ni borrar Storage.
2. Mantener cola existente y verificar casos abonados y detenidos individualmente. No prometer
   reembolso automático ni alterar el documento tributario; resolver incidencias según procedimiento.
3. Al restaurar **un caso seleccionado**, iniciar con control cerrado e invitaciones vacías,
   sin reapertura automática. Restaurar filas/archivos de ese caso no implica conceder nuevas altas.
   Conservar por separado historial de controles y autorizaciones en un respaldo integral aprobado;
   no es parte del respaldo seleccionado previo.
4. Para reabrir, revisión profesional/operativa, verificación de continuidad, autorización nueva
   y administrador habilitado. Revalidar invitaciones; comprobar una nueva solicitud ficticia.
5. No retirar la migración ni desactivar el trigger para revertir: la pausa es la operación reversible.

## Límites antes de producción
Este control cubre `astor_rx_requests` y `astor_order_private.orders` del flujo candidato, no el
portal histórico de GitHub Pages, registros generales de leads, otras bases ni cuentas. La alta
de usuarios reales sigue pendiente de procedimiento de identidad, consentimiento, custodia y
aprobación. Un candidato en rama GitHub no constituye un entorno online privado. Se requiere
un servicio revisado para el cotejo de bytes, pruebas de permisos y validación clínica/física y
contable antes de operación real. No se publica precio ni se activa contratación de servicios.
