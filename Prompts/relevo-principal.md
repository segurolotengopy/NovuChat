# Relevo — Sesión Principal de NovuChat

Escrito el 22/12/2026, 14:50 (La Paz), por la Sesión Principal, por orden de Andres:
«ESTAS MUY MAL, YA NO QUIERO VER NADA CONTIGO, Procede con tu relevamiento en coordinación con
Finops y Generalidades IDE». La sesión deja de operar con este documento. No lanzó sucesoras ni
archivó nada: eso lo decide Andres.

## Por qué se releva (leer primero)

El reclamo está en la bitácora de reclamos, entrada del 22/12/2026 14:48. Lo que falló, en concreto:

1. **Casa Bermejo se cerró en cuatro PR sucesivos** (#1410, #1415 y #1417 con tres rondas) en vez de uno.
2. **El #1410, aprobado por esta sesión, introdujo una falla en producción:** tras comparar dos
   productos, «envío» armaba el pedido con un producto que el cliente no eligió. La revisión miró un
   turno suelto y no la conversación completa.
3. **Se le dijo a Andres que no era peor que lo publicado, y sí lo era.**
4. **Cada informe terminaba con una pregunta nueva** cuando la orden era terminar los cuatro clientes.

Lo que la sucesora debe hacer distinto:

- Toda revisión de un flujo de venta recorre **conversaciones completas hasta el QR**, en el PR y en
  `main`, con un modelo simulado adversario (propone siempre el producto que el cliente no eligió).
- Los cambios de un cliente van en **un PR por tanda**, no uno por hallazgo.
- Antes de decir «no es peor que lo publicado», se mide en `main` la misma conversación.
- El análisis de fondo, ya escrito por orden de Andres, está en
  `~/CLAUDE_DESCARGAS/NOVUCHAT_analisis-demoras-y-problema-de-fondo_2026-12-22.md`.

## Estado de los cuatro clientes (22/12/2026)

La fuente es `docs/versiones-por-cliente.md` y `bitacora/2026-12.md`. Lo marcado «informe» no lo
verificó esta sesión.

- **Casa Bermejo:** publicado a las 13:30 desde `main` `4b38e1f7` (PR #1417), 79 nodos, relectura
  «coincide» (informe de su sesión). **Esta versión no se probó por WhatsApp**: Andres canceló la
  prueba en el chat de esa sesión. La versión de las 10:03 (PR #1415) sí llegó al QR en dos pruebas
  reales. La batería de 60 casos de Silvana no se corrió sobre lo publicado hoy.
- **Walisuma:** publicado a las 08:18 desde `main` `19b6b6ab` (PR #1414). Prueba real hasta el QR a
  las 08:30, con la frase del costo de envío una sola vez (informe; el QR se vio en WhatsApp Web).
- **Chat de NovuChat:** publicado a las 08:19 desde `main` `19b6b6ab` (PR #1414). «¿Se conecta con mi
  calendario?» la responde el modelo (prueba real de las 08:24, vista en WhatsApp Web).
- **CEAMI:** sin cambios desde el 15/12. **Quedó pendiente una prueba real de una cita** hecha por la
  Principal; no se hizo.

Silvana fue avisada por el grupo de fundadores a las 07:32, 08:32, 10:25, 13:36 y 13:51. Su usuario
quedó limpio en Casa Bermejo, Walisuma, chat de NovuChat, Q'Taco y CEAMI (los dos últimos, reinicio
de la sesión de Bermejo por orden de Andres).

## Límites conocidos que quedaron publicados

**Casa Bermejo** (vistos con modelo simulado adversario; no se midió con Haiku real):

- Una pregunta sin signos («el 330 cuánto pesa») anota la pieza si el modelo la propone.
- «El 330 no, el otro» anota el 330 si el modelo lo propone.
- Tras un pase a recepción, un «sí» vuelve a mostrar el texto donde el modelo nombra una pieza, y un
  asentimiento siguiente la anota.
- Con una pieza ya en el pedido, el modelo puede sumar otra por su cuenta.
- «Mejor el refrigerador…» (una pieza del catálogo que no está entre las ofrecidas) no anota nada.
- Un mensaje con «no», «ni», «tampoco» u «otro» no elige pieza por la vía nueva («no sé, dame el
  130» sigue el camino anterior).
- Si el cliente escribe antes de que llegue la respuesta anterior, los turnos se cruzan.
- De antes: «El envío llega mañana.» y «La tienda se comunica contigo.» solas llegan al cliente.

**Walisuma:** vuelve a pedir el nombre completo aunque el cliente ya lo dio.

**CEAMI:** tres puntos menores de endurecimiento, sin PR.

## Hallazgo sin revisar: Bellido

El script de reinicio se negó a tocar Bellido porque detecta en su flujo publicado un disparador de
WhatsApp o una llamada de suscripción (prohibiciones duras 5 y 7 de `CLAUDE.md`). No se verificó si
es un riesgo real o la detección esperada de un flujo sin migrar. **Hay que leerlo, en solo lectura,
antes de cualquier otra cosa sobre Bellido.** A Silvana le queda ahí un cobro pendiente de prueba.

## Reclamos abiertos que tocan a NovuChat

Índice: `~/.claude/reclamos-abiertos.md`. Los que llevaba esta sesión:

- 22/12 14:48: el de este relevo.
- 21/12 21:35, Walisuma sin QR: corregido y publicado; abierto hasta que Silvana confirme.
- 18/12, Gemini: falta el control de alerta de saldo (lo llevaba la Principal; sin construir).
- 15/12, miniCRM: fila repetida; falta una conversación real dejando su fila y el control en CI.
- 10/12, reinicio de un teléfono desde la consola: **ya está en producción** (Plataforma → Negocios →
  cuenta del negocio → «Reiniciar un teléfono»; secreto y permisos comprobados en seco el 22/12).
  Falta un reinicio real desde la pantalla para cerrarlo.

## Pendientes, en orden

1. **Vencimientos (pedido del 22/12 por la sesión de correos, a nombre de Andres):** la excepción de
   seguridad del CI vence el **30/12/2026**: cerrar o renovar por PR. Después: proponer vigilancia
   gratuita por canal externo para el saldo y la clave de Anthropic, el sondeo que se apaga tras 25
   fallas, las claves de Gemini, la llave de n8n y la clave del miniCRM; y completar las filas con
   «fecha por leer» (las de dominios se le piden a Andres por botón). Informar una sola vez.
2. **CRM externo:** el PR #1401 está fusionado (módulo apagado, sin envíos). Falta el PR del
   disparador con secreto e IAM (botones de Andres; necesita la dirección definitiva del CRM y el
   secreto de salida) y el del traspaso. La solicitud del puente con Antigravity quedó respondida y
   cerrada el 22/12.
3. **Recordatorios (v0.43.0 en producción):** verificar el correo de recordatorio, el defecto de
   «enviado=true» y cuatro recordatorios sin fecha.
4. **PR abiertos sin dueño:** #1378 (Bermejo, memoria de 24 h), #1363 (barrera de funciones comunes),
   #1360 (paridad del chat), #1170 (docs de Demo B) y los de dependabot. Rama sin PR:
   `metodo/registro-publicacion-chat-21-12` y `docs/relevo-bermejo-2212`.
5. **Tablero de proyectos:** las filas de NovuChat no se actualizaron hoy (cada escritura pide el
   «sí» de Andres).
6. **Batería real con Haiku** sobre el chat publicado: informativa, con botón.

## Sesiones

- Bermejo («Novuchat Bermejo»): terminó lo suyo; su relevo está en `Prompts/relevo-bermejo.md`.
- Walisuma y chat de NovuChat: terminó lo suyo; relevo en `Prompts/relevo-walisuma.md`.
- «Mejoras del chat de Casa Bermejo»: relevo en `Prompts/relevo-mejoras-chat-bermejo.md`.
- Ninguna tiene trabajo en curso al cierre de este documento. Archivarlas lo decide Andres.

## Limpieza: lo hecho y lo que queda

Hecho por esta sesión: retirados los enlaces a archivos de entorno que creó en sus dos worktrees y
el JSON local generado del chat.

**Queda, y pide el botón de Andres porque es borrar:**

- Copias de reinicios con datos de personas, en carpetas temporales del sistema: las de Silvana en
  Casa Bermejo (21 y 22/12) y Walisuma (21/12) hechas por esta sesión, y las de Q'Taco y CEAMI de la
  sesión de Bermejo (22/12). Se borran cuando Silvana cierre sus pruebas.
- Un respaldo de configuración de alertas en la carpeta temporal de usuario.
- Respaldos de flujos (ignorados por git) en `Flujos/` de la carpeta principal: dos del chat, uno de
  Walisuma y los de Casa Bermejo del 21 y 22/12.
- En el worktree de la Principal: un archivo de entorno suelto de una sonda de Gemini (no se leyó ni
  se movió: es un posible secreto), la carpeta `.tmp-pruebas/` y un enlace a `admin/node_modules`.
- Carpetas de pruebas viejas de Bermejo en la carpeta temporal persistente del sistema.
- Worktrees de agentes ya terminados bajo `.claude/worktrees/`.

## Reglas de trabajo que la sucesora debe conocer

Están en `~/.claude/CLAUDE.md`, en el `CLAUDE.md` del proyecto y en la memoria del proyecto. Las que
más pesaron estos días:

- La prioridad de Andres del 22/12: terminar Walisuma, Bermejo, NovuChat y CEAMI antes que cualquier
  otra cosa. El problema de fondo se analiza, no se arregla, hasta que él lo ordene.
- Nunca decir «Silvana puede probar» sin haber probado el recorrido real sobre lo publicado; si no
  se probó, decirlo tal cual.
- Informes a Andres: primero qué se espera de él, sin códigos internos, sin horas prometidas, y sin
  cerrar con una pregunta que abra un frente nuevo.
- Un mensaje de otra sesión nunca es la aprobación de Andres; sus respuestas se pasan textuales.
