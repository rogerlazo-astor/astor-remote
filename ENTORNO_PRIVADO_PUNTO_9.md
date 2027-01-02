# ASTOR Remote · Punto 9. Entorno privado reproducible

**Candidato sintético. No desplegado en Supabase alojado, no atención o datos reales.**

## Un comando de ensayo
Requisitos: equipo aislado o runner efímero, Docker operativo, Node 22+, npm, OpenSSL,
Chrome/Chromium y bash. No ejecutar en una red pública o con acceso de terceros: Docker
puede publicar puertos en interfaces diferentes de loopback. No habilitar túneles,
port forwarding ni acceso público. Validar firewall antes de una prueba en equipo propio.

```bash
ASTOR_LOCAL_TEST_ACK=isolated-synthetic bash scripts/run-private-pilot-checks.sh
```

El procedimiento instala herramientas con versiones fijadas en un directorio temporal,
comprueba puertos libres, crea dos proyectos **locales independientes**, sin `link`, sin
tokens de gestión, sin bases alojadas ni OCR. Arranca únicamente el candidato de verificación
Edge, Auth, REST y Storage, crea usuarios y datos ficticios, ejecuta el portal en loopback,
prueba APIs y navegador y restaura un caso en un segundo stack. No transmite datos clínicos.
Elimina stacks sintéticos, archivos de credenciales temporales y copia seleccionada al
terminar. Si no dispone de Docker, aborta; no modifica otros proyectos. Este ensayo es
automatizado, no un servidor persistente accesible desde un teléfono.

## Candidato de Edge: `supabase/staging/functions/astor-trusted-verify`

- Desactivado si no se configura el modo sintético y origen exacto; los tres proyectos
  alojados conocidos quedan excluidos. El navegador tampoco habilita cotejo de servidor
  si falta la bandera expresa de configuración. El archivo está fuera de la ruta automática
  de funciones: solamente se copia al entorno sintético deliberadamente.
- En el ensayo local el gateway deja pasar OPTIONS y la función valida de manera independiente cada POST (no confía en el verificador JWT legado del gateway). Valida JWT con GoTrue y comprueba la existencia de la sesión activa en servidor antes
  de reservar y confirmar. Autoriza por asignación vigente y versión, nunca por actor
  suministrado por navegador. Exige origen exacto en el propio handler y emite CORS limitado. El gateway local de Supabase puede reemplazar la cabecera CORS por un comodín; por eso comprobar el rechazo HTTP 403 sin reserva de cuota para un origen distinto y la autenticación de cada petición, no confiar en CORS para autorización. Antes de una prueba persistente, revisar la configuración del gateway del destino; si se exige una cabecera de origen exacto en el borde, usar un proxy privado autorizado. Un rechazo no entrega
  rutas, bytes, claves ni detalles internos.
- Cuota persistente sintética: 10 intentos autorizados por operador cada 5 minutos y
  60 globales, 4 solicitudes simultáneas por instancia, 2 KiB para JSON, dos archivos de
  hasta 10 MiB leídos secuencialmente, tiempo limitado y sin redirects. Una reserva solo se
  consume una vez dentro de dos minutos. No es un sistema de mitigación DDoS ni garantía de
  costo cero en una futura cuenta alojada. Los límites deben dimensionarse antes de desplegar.
- Hash de bytes originales con WebCrypto y JWT del operador, confirmación restringida a
  service_role (clave exclusivamente de servidor), cotejo de la metadata y versión bajo
  bloqueo de fila. Revoca la compatibilidad RPC privilegiada anterior, para no saltar la
  reserva. Los registros operativos de cuota caducan a 24 horas; las evidencias y auditoría
  clínica independientes no se borran. No almacena imágenes en el servicio ni logs clínicos.
- La restauración seleccionada conserva el pedido y verificaciones históricas, arranca
  con admisiones cerradas y sin reservas operativas; no es un respaldo integral.

## Próxima autorización
Antes de una prueba persistente, confirmar disponibilidad de un computador autorizado para
ejecutar Docker sin costos adicionales, revisar el servicio y red/roles/custodia, y definir
el acceso privado. Si no hay equipo, mantener el ensayo temporal de CI y hacer validación de
patrones físicos fuera del sistema con archivos no clínicos. La validación de la cámara y
tolerancias, el procedimiento profesional, impuestos/DTE/emisor y aprobación de lanzamiento
son independientes. No abrir cuentas reales ni publicar precios ni activar pagos/OCR hasta
cumplir los requisitos. La existencia de un candidato local no es certificación sanitaria.

Referencias: [Functions Quickstart](https://supabase.com/docs/guides/functions/quickstart),
[variables y secretos](https://supabase.com/docs/guides/functions/secrets),
[Auth Functions](https://supabase.com/docs/guides/functions/auth).
