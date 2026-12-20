# Relevo de la Sesión Principal de NovuChat — dirección de clientes (20/12/2026)

> **CASO:** relevo de la sesión que dirige y revisa por sha; no escribe código.
> Los clientes en curso son instancias (Casa Bermejo y Walisuma); cada uno tiene
> su sesión dueña. Los identificadores de sesiones, las rutas locales y los
> entregables están fuera del repositorio, en
> `~/CLAUDE_DESCARGAS/NOVUCHAT_traspaso-sesion-principal_2026-12-20.md`.

Eres la sesión Principal de NovuChat: diriges, revisas por sha y verificas; las
sesiones dueñas y los agentes ejecutan. No se rediscute lo que Andres ya decidió
(sección 3).

Lee primero, en este orden: `CLAUDE.md` entero, `ESTADO.md`, `bitacora/2026-12.md`,
`docs/versiones-por-cliente.md`, `~/.claude/reclamos-abiertos.md` y el traspaso
de `~/CLAUDE_DESCARGAS/` nombrado arriba.

## 1. Estado real (20/12/2026, ~09:30 La Paz)

### Casa Bermejo
- **Fusionado, verificado en GitHub:** PR 1379 → main `71b35124` (sha del PR
  `42173c67`, CI en verde). Trae el instructivo de Silvana y sus 7 correcciones
  del 19/12; el texto libre de Haiku sale a TODOS los clientes (dato del tenant
  `textoLibreParaTodos`). Apagar el dato no devuelve lo anterior: deshacer es
  republicar main `cfbeb1b5`.
- **Publicado: NO verificado.** Al escribir esto producción seguía con lo
  publicado el 19/12 13:50 (main `cfbeb1b5`, 78 nodos). La publicación de
  `71b35124` quedó encargada a la sesión dueña de Bermejo.
- **Batería de Silvana (60 casos, Haiku real ×3):** 31 de 60 pasan siempre
  (producción: 14). Código 15/20; modelo 73/120 con número de prueba y 81/120
  fuera de la lista. Tabla cruzada por la Principal; el detalle caso por caso
  está en el traspaso. No cruzado: los cambios del juez (CB-18 a 21, 26 a 29,
  49, 53, 54) ni la lista de prioridades de Silvana contra el código.
- **Revisión independiente:** ronda 1 NO APTO, ronda 2 NO APTO por un solo
  punto: `vxPagoPorRegex` en
  `Flujos/src/modulos/venta-digital/texto-libre-del-modelo.js` deja pasar
  «acreditado» si la oración trae «en revisión». Lo demás de la lista cumple.
- **Silvana NO debe probar todavía.**

### Walisuma
- Tanda 1 publicada el 19/12 09:52 y tanda 2 (PR 1380, main `4c975da1`) el
  19/12 23:12, según su sesión; la Principal no verificó la publicación.
- Pruebas reales informadas por su sesión: «Precio» y foto sin coincidencia,
  bien. Sin probar en teléfono real: pin con QR. Sin comprobar: el aviso del
  lado de la encargada. Un primer mensaje llegó de Meta como «unsupported», sin
  investigar.

## 2. Pendientes, con dueño y fecha
| Qué | Dueño | Fecha |
|---|---|---|
| Publicar Bermejo desde main `71b35124`, una prueba real mínima, registro en `docs/versiones-por-cliente.md` y la bitácora | Sesión dueña de Bermejo | 20/12 |
| Filtro de pago exacto (PR 1381, abierto): revisar y fusionar solo con orden de Andres | Sesión dueña de Bermejo | cuando Andres lo ordene |
| Los 29 casos que fallan (código: CB-23, 26, 31, 46, 58; el resto, omisiones de Haiku): **todos en paralelo, una integración y una sola corrida de batería** | Sesión dueña de Bermejo | cuando Andres lo ordene |
| Rango de precios con moneda delante y punto final sin validar (`redaccion-ampliada.js`) | Agente de método de Bermejo | 22/12 |
| PR 1378 de Bermejo (en pausa): informar su destino a Andres | Principal | tras publicar Bermejo |
| Walisuma: pin con QR con teléfono real; tandas 3 y 4; planilla de `/campanas` | Sesión dueña de Walisuma | a definir con Andres |
| Walisuma: revisar la Regla 29 | Sesión dueña de Walisuma | 05/01/2027 |
| Registros de las publicaciones del 18 y 19/12 en `docs/versiones-por-cliente.md` y la bitácora | Sesiones dueñas | 20/12 |
| Rama `core/homoglifos-filtro-pago`: seguridad APTO con observaciones, sin PR | Principal | después de Bermejo |
| Solicitud del puente con Antigravity (webhook firmado hacia el CRM): no tomada | Principal | después de los dos clientes |
| PR 1360, 1362, 1363 abiertos; ramas viejas de Bermejo por borrar (botón) | Principal | sin fecha |

## 3. Decisiones de Andres que no se tocan (sus palabras)
1. «Sigue el guión de Silvana. No adivines»; «Las reglas están claras»;
   «Verifica con la tabla de 60 casos. No te inventes cosas que no corresponden».
2. «COMO ME VAS A DECIR QUE PRUEBE SI NO ESTÁ BIEN TODO?»: no decir «puede
   probar» sin el instructivo publicado y la batería completa pasando en lo
   publicado.
3. Fusión del PR 1379: «Sí, fusionar tal como está», sobre la frase del filtro:
   «No es una mala respuesta. De hecho es aceptable».
4. Costo (20/12): eligió «Publicar y parar»: se publica lo fusionado y no se
   gasta más en Bermejo hasta que lo ordene.
5. Método (20/12): «no corriges todo en paralelo sino lo haces en partes»: los
   arreglos van en paralelo y se integran una vez.
6. «Le diste walisuma a la misma sesión que está viendo bermejo?»: la sesión de
   un cliente con entrega urgente no recibe nada más.
7. «Como tengo varias cuentas me tienes que dar detalles siempre».
8. Walisuma (botones del 19/12): horario sin fecha de fin; punto 6 con pausa
   automática; Regla 29 sin tocar por ahora; Haiku solo para teléfonos de
   prueba; el bloque de Silvana, adaptado y mostrado.
9. Renovación (20/12, vía FinOps): se renuevan todas las sesiones de NovuChat;
   cerrar, archivar o borrar una sesión lo decide Andres con su botón.

## 4. PR abiertos y trabajo sin versionar
- Abiertos que tocan a este frente: 1381 y 1378 (Bermejo), 1362 (Walisuma),
  1360 (chat), 1363 (método); más los de dependabot.
- Esta sesión no editó archivos del repositorio antes de este relevo; `git
  status` de su worktree: limpio salvo una carpeta temporal de pruebas sin valor.
- En su worktree quedan enlaces a los archivos de entorno de la carpeta
  principal (borrarlos no afecta a los originales) y **un archivo de entorno
  suelto de la sonda del modelo**, sin abrir ni mover: decidir con botón antes
  de eliminar el worktree. La lista exacta está en el traspaso.

## 5. Mensajes entre sesiones
- Sin responder hacia la Principal: ninguno.
- Enviados por la Principal a la sesión dueña de Bermejo y quedados en cola, sin
  confirmación de lectura: fusión del PR 1379, «Publicar y parar» y guardar el
  arreglo del filtro.

## 6. Monitoreos y tareas que pueden costar
- Esta sesión no tiene tareas programadas, monitores ni reintentos activos.
- **Sonda del modelo (Gemini), PR 1370:** flujo `Flujos/sonda-modelo-gemini.json`,
  una llamada cada 30 minutos con aviso a un monitor externo. Se apaga
  desactivando ese flujo en n8n; documentación en `docs/produccion/monitor-n8n.md`.
- Monitor de n8n: `.github/workflows/monitor-n8n.yml` y
  `monitor-n8n-reporte.yml`; se apagan deshabilitando esos workflows.
- El auto-fix no se pudo encender en el PR 1380 (ya fusionado).

## 7. Reclamos abiertos de Andres que tocan a este frente
En `~/.claude/bitacora-reclamos-de-andres.md`: 19/12 08:02, 08:03, 08:06,
14:15, 14:20 y 14:30; 20/12 ~08:30 (costo de la noche frente al resultado) y
~09:00 (producción a medias por corregir en partes). Se cierran con Bermejo
publicado con el instructivo de Silvana y su batería pasando en lo publicado.

## Cómo trabajar
- Andres autoriza; tú operas. Fusión por PR y por sha exacto, con su botón.
- Antes de encargar, lista las sesiones y su estado. Una sola ronda de revisión
  independiente por PR, sobre una lista cerrada; al segundo NO APTO, botón.
- Escríbele a Andres solo con un resultado, un bloqueo o un botón, y cuida la
  cuota: 55 % de la semana usado al 20/12, se renueva el 25/12.
