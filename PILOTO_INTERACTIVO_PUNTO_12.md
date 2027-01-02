# Punto 12 · Sesión de entrenamiento conectada

**Candidato aislado; no es una instalación en producción.** Distinto del simulador offline del punto 11: aquí se usan los tres portales reales del candidato, GoTrue, Storage, PostgREST, PostgreSQL y el verificador Edge local con cuentas y archivos exclusivamente ficticios. Sin OCR, envío de correo, datos de pacientes, cobros, DTE ni enlaces a servicios alojados. No conectar la base de ASTOR histórica ni copiar sus claves.

## Equipo y red
- Linux o entorno Bash compatible con Docker local, Engine 28+, Node 22+, npm y OpenSSL, puertos locales 4173 y 54321–54327 libres. No instalar automáticamente Docker ni cambiar el firewall. En Windows verificar primero Docker/WSL y navegador del mismo equipo. No usar un servidor remoto, túnel, red compartida ni publicar puertos.
- Verificar que el PC/VM está aislado de redes no confiables. El script crea una red Docker nueva con `com.docker.network.bridge.host_binding_ipv4=127.0.0.1`, verifica las asignaciones de los puertos reales antes de sembrar incluso datos ficticios y rechaza cualquier enlace no local. Referencias oficiales: [Supabase local development](https://supabase.com/docs/guides/local-development) y [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/). Docker anterior a 28 tuvo exposición desde el mismo segmento incluso en loopback.
- No usar `docker system prune`, ni detener otros proyectos ni cambiar configuraciones globales. Espacio y descarga inicial de imágenes Docker sujetos a disponibilidad local (no se crea proyecto ni se contrata plan).

## Arranque y ejercicio
Desde la rama candidata y **solo después de comprobar el equipo**:

```sh
ASTOR_LOCAL_TEST_ACK=isolated-synthetic bash scripts/start-private-pilot-demo.sh
```

Abrir `http://127.0.0.1:4173` desde el navegador del mismo equipo. La terminal muestra una contraseña temporal aleatoria, el inicio enumera las nueve cuentas ficticias, UUID de los dos pacientes, vínculos a los tres portales y descargas de receta/patrones de prueba. No usar contraseñas reales. El servidor permite solo páginas y archivos especificados; no entrega configuración histórica, código OCR ni archivos de estado. El navegador recibe solo la clave anon local; credenciales de servicio permanecen en el proceso. La sesión del portal no sirve como sesión del otro portal; cerrar sesión antes de cambiar de perfil.

La base arranca nueva y cerrada, sin invitados. Desde administración admitir al paciente y abrir recepción. El segundo paciente no puede ingresar. Ingresar receta inventada, revisarla, cotizar, cargar marcas de ambos patrones, cotejar físicamente los patrones **ficticios**, aceptar, conciliar importe ficticio, liberar, fabricar, QA, documentos TEST, retiro y confirmación. Los importes de ejemplo son inventados, no precios públicos ni referencias comerciales de ASTOR. La pausa bloquea nuevos ingresos pero no acciones autorizadas para pedido existente.

Ctrl+C termina el servidor y elimina únicamente el stack y red temporales de prueba creados por este proceso. No se preserva el caso al cerrar. Si aparece aviso de limpieza pendiente, revisar ese ID concreto (no borrar otros contenedores); en un apagado abrupto, la limpieza puede requerir intervención. No usar para datos clínicos. 

## Verificación y límites
`--smoke` ejecuta la secuencia de navegador del mismo punto de entrada sin imprimir contraseñas. El runner Docker es descartable; la prueba física, instalación y firewall del PC de Roger siguen sin verificar. Este modo no habilita un piloto con pacientes. La puesta en marcha clínica real requiere validación de medidas, revisión profesional/legal y contable, aislamiento y autorización. No confundir éxito de prueba local con producción.
