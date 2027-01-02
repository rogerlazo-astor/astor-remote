# ASTOR Remote — punto 7: preparación de salida privada

**Estado: candidato de pruebas, no operativo para pacientes ni ventas.** No se publican precios,
no se crean cuentas reales, no se conecta OCR/pasarela ni se crea un proyecto Supabase adicional.

## Verificación de originales

- En el entorno local, tanto revisión profesional como liberación del laboratorio requieren un
  cotejo independiente realizado por el servidor; el navegador ya no puede acreditar por sí
  solo que los archivos existen y tienen los SHA-256 declarados.
- El servidor autentica al operador con GoTrue, obtiene por RPC restringido a service_role el
  pedido, versión, fase, rutas y huella de metadata esperados, y lee ambos archivos privados
  usando **el JWT del operador**. No admite rutas, actor o hashes del formulario; no reenvía
  credenciales a otro origen. Limita cada lectura a 10 MiB, no sigue redirecciones y no registra
  bytes ni claves. El RPC de confirmación vuelve a comprobar actor, fase, versión, archivos y
  metadata. El trigger bloquea accesos directos y exige un cotejo vigente de hasta dos minutos.
- El modelo supone almacenamiento inmutable para usuarios ordinarios. La sustitución por un
  actor privilegiado debe ser controlada operacionalmente: la metadata no prueba cambios
  fuera de Storage ni evita a un administrador de infraestructura malicioso. No se certifica
  análisis anatómico ni precisión clínica. No es un servicio desplegado, solo un adaptador
  localhost que ejecuta CI con Auth, Storage y PostgreSQL reales.
- Para desplegarlo se debe revisar por separado el servicio (Edge u otro backend privado), el
  control de sesiones, CORS, origen exacto, límites de carga/concurrencia y cuota, registros
  sin contenido clínico, almacenamiento y monitoreo, claves rotables del servidor y prueba de
  revocación. Mantener fallo cerrado; no volver al hash suministrado por cliente.
- La recuperación del caso de prueba conserva las verificaciones históricas como auditoría.
  Una recuperación previa a revisión o liberación debe generar un cotejo nuevo; una
  verificación histórica no autoriza una nueva transición.

## Matriz de aceptación / GO–NO GO

| Área | Criterio de aceptación | Estado de salida |
|---|---|---|
| Cuenta y privacidad | Titular aprobado; identidad, consentimiento, roles personalizados y acceso cruzado denegado; sustituir fixtures sin ampliar RLS | Pendiente de revisión clínica/privacidad |
| Receta | Original privado legible, prescriptor y orden confirmados por profesional; no OCR obligatorio | Prueba sintética; falta piloto profesional |
| Medición | Imprimir patrón al 100%, medir referencia y lados con regla; capturar varias veces por dispositivo, verificar ambos lados, registrar error firmado/absoluto y repetibilidad; tolerancia definida por profesional antes de aceptar usuarios | Prueba física pendiente |
| Integridad | Cotejo confiable de bytes para revisión/liberación; versión obsoleta/revocación/archivo faltante bloquean | Candidato local, servicio de producción pendiente |
| Cotización | Solo par tradicional con receta y retiro en la sede, precio interno aprobado, unidad/par, emisor y tratamiento tributario documentados; versión vigente sin flete | Condiciones fiscales/operativas pendientes |
| Pago | Conciliar contra cuenta del emisor, importe, fecha e identificador real y único; comprobante no basta; DTE legítimo, no plantilla TEST | Pendiente de validación contable, no cobros |
| Laboratorio | Recepción de orden revisada y abonada, verificación técnica y QA independiente; incidencia detiene entrega | Prueba sintética; responsable y procedimiento real pendientes |
| Entrega | Retiro en sede con identidad verificada, trazabilidad y atención posventa | Pendiente confirmar atención y consentimiento |
| Continuidad | Copia de base y archivos por separado, restauración con permisos, retención aprobada por responsable, plan de recuperación de producción | Recuperación sintética comprobada; producción pendiente |
| Plan de reversión | Congelar nuevas altas/pedidos por bandera de servidor, conservar órdenes abonadas y expedientes, atender manualmente de manera segura, no borrar ni alterar datos históricos | Implementar y probar antes de primera operación real |

## Secuencia recomendada

1. Mantener la rama publicada histórica intacta; consolidar los candidatos encadenados en una
   rama de revisión. No usar main antiguo como origen del despliegue.
2. Ejecutar toda la matriz técnica con datos ficticios en el stack local. El runner estándar de
   un repositorio público es temporal; la aplicación de prueba no está disponible en Internet.
3. Hacer un ensayo físico de patrones, sin imágenes de pies ni datos reales. Registrar equipo,
   fecha, navegador, dimensiones físicas, método y resultados, incluida captura desfavorable.
4. Completar aprobación profesional, jurídica/privacidad y contable; verificar requisitos de
   ficha clínica, retención y salud digital aplicables y jurisdicción de alojamiento. Separar
   comercialización/servicios y emisor, validar DTE y posible reembolso sin prometerlo.
5. Establecer entorno privado aprobado y control de altas (lista de usuarios autorizados); probar
   despliegue, permisos, revocación, recuperación, conciliación y reversión. Prohibir acceso
   anónimo y claves privilegiadas del lado cliente. El sistema sigue siendo solo sintético hasta
   aprobación explícita de cada condición.
6. Con autorización final, proponer un grupo reducido (p. ej. tres casos adultos con receta
   vigente y retiro en sede, disponibilidad del profesional confirmada). Registrar manualmente
   cada caso y detener el ingreso ante problemas; no ampliar a público general, envío nacional,
   pacientes sin receta, OCR clínico o pagos automáticos hasta validación independiente.

Referencias técnicas: [Supabase Auth para Functions](https://supabase.com/docs/guides/functions/auth),
[Storage RLS](https://supabase.com/docs/guides/storage/security/access-control). Referencias de
revisión profesional: [Ley 20.584](https://nuevo.leychile.cl/navegar?idNorma=1039348),
[Norma técnica 237](https://portalsaluddigital.minsal.cl/wp-content/uploads/2025/01/2025.01.06_NORMA-TECNICA-PRESTACIONES-DE-SALUD-A-DISTANCIA-Y-TELEMEDICINA.pdf).
Estas fuentes no son por sí solas una certificación ni un dictamen de aplicabilidad.
