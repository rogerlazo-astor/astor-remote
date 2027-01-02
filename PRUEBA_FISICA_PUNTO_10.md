# Punto 10: ensayo físico de patrones sin red

Usar `pruebas/patron-fisico-offline.html`, un HTML autónomo que incorpora exactamente
`measurement.rules.js` del piloto ASTOR Remote. Generar con
`node scripts/build-pattern-offline.mjs`; verificar con `--check`. Abre desde el
archivo descargado, sin iniciar sesión. No hay servidor, peticiones HTTP,
almacenamiento persistente o datos clínicos. CSP bloquea conexiones externas;
el archivo exportado contiene puntos, dimensiones y errores, no fotos, nombres de
archivo, hashes ni credenciales. En navegadores con WebCrypto impide registrar
la misma foto por SHA-256 local; en otros, usa datos de archivo y avisa la limitación.

## Ensayo de papel
1. Imprimir los dos PDFs de patrón A4 al 100 %, sin ajustar a página. Verificar con
   una regla física la referencia roja y dimensiones de largo azul y ancho verde.
   Registrar dimensiones **reales**, no nominales. No usar fotografías de personas.
2. Abrir el HTML en navegador que permita ejecutar archivos locales. Seleccionar A,
   introducir las tres dimensiones en mm y opcionalmente modelo de teléfono sin nombre.
3. Tomar una foto perpendicular de la hoja completa (o abrirla desde galería), verificar
   cuatro condiciones y marcar las seis cruces en orden. Si el navegador no permite
   cámara, usar galería. Si no permite HTML local, compartir exclusivamente las seis
   fotos de los patrones de papel y las medidas de la regla por un canal autorizado.
4. Guardar una repetición y tomar dos fotos distintas tras recolocar el teléfono.
   Cambiar a B y repetir tres veces. No declarar precisión clínica aunque error sea pequeño.
5. Descargar JSON o copiar el resumen numérico antes de cerrar el archivo. Los resultados
   quedan en memoria hasta cierre; no incluir fotos ni documentos de pacientes.

## Aceptación y límites
El cálculo usa la misma geometría de dos puntos por eje, sobre las dimensiones de
imagen decodificada. Informar error firmado (estimado - real), absoluto y rango entre
tomas, no un umbral clínico inventado. Las marcas realizadas en fixture y la prueba
de un navegador emulado no verifican la cámara real, perspectiva, distorsión óptica
ni la validez para medir pies. El profesional debe aprobar por escrito el método,
criterios de aceptación y capturas rechazadas antes de utilizar evidencias clínicas.
Este ensayo no sustituye el entorno autenticado ni enlaza resultados a pedidos.
No se despliega el HTML en la rama publicada ni se cambia la base alojada.
