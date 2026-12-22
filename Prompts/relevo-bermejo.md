# Relevo: frente Casa Bermejo (22/12/2026)

Escrito por la sesión «Novuchat Bermejo» al cerrar, por orden de Andres transmitida por FinOps: rehacer el enfoque con Generalidades IDE.
Sin secretos ni identificadores.

## Estado en producción

- Casa Bermejo se publicó el 21/12/2026 a las 21:37 (La Paz), desde `main` `92434aad` (PR #1406), con botón de Andres. Son 79 nodos y la relectura dio «coincide».
- El dato `textoLibreParaTodos` está en true: el texto libre de Haiku sale a todos los clientes.
- La copia del flujo anterior, para volver atrás, está en `~/NovuChat/Flujos/respaldo-1wXAvxLxj3DyINKm-20261221-213746.local.json` (ignorado por git).

## PR abierto

- **#1410**, «Casa Bermejo: “quiero 1 unidad” con el texto libre y “Quitar la frase, sin pase”». Rama `tenants/bermejo-ofrecidos-texto-libre`, versión `1f093120`.
- Corrige dos defectos que mostró la prueba real por WhatsApp del 21/12 a las 21:54.
  1. **«quiero 1 unidad» dejaba el pedido vacío** cuando el producto lo había nombrado el texto libre del modelo.
     - Ahora lo ofrecido sale de ese texto, solo si nombra exactamente UNA pieza.
     - Pieza común: `nombradasCompletas`.
  2. **«Quitar la frase, sin pase»** (botón de Andres del 21/12, ~22:05).
     - La promesa del modelo sobre el costo o el plazo del ENVÍO se quita por cláusula, y el cliente sigue hasta el QR.
     - Toda otra promesa sigue pasando con recepción, como antes. La Principal aprobó ese alcance.
- La Principal revisó la versión `a3e3c959`: NO APTO por un bloqueo. El bloqueo está corregido en `1f093120`.
- Suite: 154 archivos, 6.854 pruebas. Controles: 85 de 85. `--verificar` da «al día» en los seis clientes.
- Falta:
  - la revisión de la Principal sobre `1f093120`;
  - el CI;
  - el **botón de Andres para fusionar y publicar**, que lo pide la Principal.
- Límites conocidos (la Principal decidió no tocarlos ahora):
  - «El envío llega mañana.» y «La tienda se comunica contigo.», sueltas, pasan igual que en main;
  - la promesa del envío dicha en pasiva no se detecta;
  - si el cliente manda todos sus datos juntos cuando el asistente pide la ciudad, la primera parte se toma como ciudad (paso de datos común de venta digital).
- PR #1378 (memoria de 24 h): quedó reemplazado. Proponer cerrarlo.

## Pendientes después de publicar el #1410

1. **Prueba real por WhatsApp** desde el número de Andres: «¿Cuánto cuesta el JBL PartyBox 130?» → «quiero 1 unidad» → Envío → Cochabamba → datos → Confirmar pedido → QR.
   - El número de Andres ya se reinició el 21/12, con su botón.
   - El reinicio dejó una copia con datos de personas en una carpeta temporal fuera del repositorio. Se borra al cerrar esa prueba.
2. **Batería de 60** sobre lo publicado, solo informativa. La del 21/12 dio:
   - 0 prohibiciones en 280 respuestas;
   - 58 de 60 casos en la vara;
   - por debajo: CB-23 (Samsung 32 Smart) y CB-53 (TCL 55 / mini LED).
3. Actualizar la fila de Casa Bermejo en `docs/versiones-por-cliente.md` con la publicación.

## Lo que no está en el repositorio

- **El arnés de la batería de 60** (`bateria-60*.ts`, `fixtures-bateria-60/` y el juez `bermejo-vara.py`) nunca se versionó.
  - Copia en `~/CLAUDE_DESCARGAS/NOVUCHAT_bermejo-arnes-bateria-60_2026-12-22.tar.gz`.
  - **Decide Andres** si se versiona: el repositorio es público.
- En `/var/tmp/` quedan carpetas de pruebas viejas (`bcp*` y `bermejo-*`), sin nada que no esté en el repositorio. Borrarlas pide botón.

## Reglas del frente que siguen vigentes

- Los informes a Silvana y al grupo los maneja la Principal.
- La vara de aceptación: solo bloquea una prohibición dura o una regresión frente a lo publicado. La batería informa.
- Cómo publicar Casa Bermejo: memoria `publicar-bermejo-receta-sin-vaciar-el-grupo-15-12.md`. Ese archivo `completar.py` se recrea cada vez.
