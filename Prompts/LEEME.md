# Prompts de sesiones dedicadas

> **Nota (02/11/2026, decisión de Andres):** los prompts históricos que mencionan la «ventana de mantenimiento 23:30–01:30» o «02:00–03:00» describen la regla de su fecha. Hoy esa ventana es solo la **promesa al cliente** del anexo técnico del contrato (se mantiene); internamente se publica a cualquier hora cuando no hay riesgo para el cliente, siempre con el «sí» de Andres.

Convención global, plantilla y ejemplo: `~/Claude-Proyectos/prompts/`. Esta
carpeta guarda los de NovuChat.

Un archivo por frente de trabajo. Se pega entero en una sesión nueva de
`~/NovuChat`; cada prompt dice qué leer primero, en qué rama trabajar, qué
construir en qué orden, qué no construir y qué entregar. El tenant siempre es un parámetro
(`<TENANT>`): un cliente es una instancia, no un prompt. Cada prompt manda
consultar `~/Claude-Proyectos/` antes de construir. Nada acá contiene
secretos ni identificadores de Meta: los prompts apuntan a los análisis y a
las fichas, no los copian.

| Archivo | Frente | Análisis que lo respaldan |
|---|---|---|
| `sena-seguimiento-medios.md` | Flujo de agendamiento con seña por QR, seguimiento de leads, medios entrantes, Maps, candado con varias agendas | `Analisis/30` a `34` (caso de estudio) |
| `mensajeria-agnostica.md` | Capa de mensajería independiente del canal: conectores WhatsApp, Messenger, Instagram, chat web, Telegram | `Analisis/35`, `Analisis/20` |
| `prepago-estricto.md` | Prepago estricto: pago por consola, por el WhatsApp interno y por carga manual; uno a seis meses; cobranza y cortes | `Analisis/36`, `29`, y la rama del prepago |
| `cobrador-contrato-para-consumidores.md` | **Para la sesión del proyecto de cobros por QR**: contrato para proyectos consumidores (crear, consultar, anular, aviso firmado) | `Analisis/36` §1.2 |
| `modularizacion-flujos.md` | Sacar el código y los prompts de los nodos de `Flujos/*.json` a módulos versionados con un ensamblador | memorias `modularizacion-*`, `Analisis/20` §5, `Flujos/LEEME-flujos.md` §0 |
| `prepago-y-modularizacion-en-paralelo.md` | **Coordinadora**: prepago estricto (A) y modularización (B) a la vez, el contrato del cobrador (C) encolado en su proyecto, mapa de archivos, cola de fusión y la compuerta del demo | `Analisis/36`, los prompts de A, B y C |
| `medios-guardados.md` | Biblioteca de imágenes del comercio para responder con imágenes, y guardado por categoría de los medios que envían los clientes finales | `Analisis/38`, `34` §4 |
| `rearquitectura-por-capas.md` | **CERRADO (08/12/2026), histórico.** **Operadora**: las cinco zonas (core, central, plataforma, módulos, tenants), fases F-1 a F6 más el estándar (E) y el staging (S), con agentes por zona, regla de integración y protocolo de hitos. Absorbe las nueve sesiones abiertas el 25/09. **Reorientado el 26/09** (`Analisis/41` §6.3): F1b, F3 partida en F3a y F3b, H4 por cliente | `Analisis/41` (§5 inventario, §7 fases, §8 agentes e hitos, §12 clientes), `Analisis/20`, `35`, `39` |
| `operacion-de-clientes.md` | **Guía de procedimiento de la cartera** (desde el 26/09, noche; ya no es una sesión por cliente): el ciclo de vida de ocho etapas, el análisis de solicitud con tres opciones «así se puede», el congelamiento de código a medida mientras F2 y F3 estén en obra, y el estado de cada instancia al 25/09 | `Analisis/41` §12, `13`, `25`, `30`, `38`; runbooks de alta y de pase |
| `cartera-de-clientes.md` | **Cartera** (una de las tres sesiones; desde el 26/09, noche, atiende a todos los clientes y es dueña de sus archivos en `CLIENTES/`): una matriz de todos los clientes y prospectos con etapa, lo que les falta que no es construcción, lo que sí lo es y qué fase lo habilita, lo que se puede hacer ahora; la cola de demanda por capacidad; propuestas de alcance para la obra. Opera a los clientes con el «sí» de Andres por acción; no construye | `Analisis/41` §6.3, §8.5, §12; anexo A; `CLIENTES/*/` (local) |
| `revision-de-hitos.md` | **CERRADO (08/12/2026), histórico.** **Revisora**: qué comprueba en cada hito (H0 a H6, con H1b, H3a, H3b y H4 por cliente desde el 26/09), cómo verifica un informe y con qué forma devuelve el veredicto. No opera | `Analisis/41` §8.2, §8.5 |
| `medicion-origen-anuncio.md` | Medir qué fracción del tráfico nace de un anuncio de clic a WhatsApp (ventana de punto de entrada gratuito). **Retoma la rama `medicion/origen-del-anuncio`, con el trabajo hecho y sin fusionar** | `Analisis/38` §2, `Analisis/39` |
| `traspaso-chat-interno.md` | **Retoma** del traspaso del chat interno de NovuChat al portafolio de Silvana y al número nuevo, con app propia; Tech Provider (AAB1) queda para después; empieza por el error de arquitectura que Andres detectó el 24/09 | `CLIENTES/NOVUCHAT/traspaso-tech-provider.md` (local), `ESTADO.md` 24/09, precedente de Platinum 21/09 |
| `retomar-demo-b-venta.md` | **Traspaso al cerrar la sesión del 23–25/09**: catálogo web, carrito, memoria del pedido y cobro por QR en el Demo B; estado verificado, dos defectos abiertos y las decisiones ya tomadas | `admin/CATALOGO-WEB.md`, `DISENO.md` §4duodecies |
| `capacidades-comunes.md` | Frente del 25/09: audio, imagen y documento son capacidades GENERALES; hoy solo las tienen los flujos de reservas. Definición de lo que todo flujo conversacional tiene que tener, con suite que falla, y ports al Demo B y a captación | ESTADO 25/09, `Analisis/34`, `Prompts/modularizacion-flujos.md` |
| `relevo-principal.md` | Relevo de la sesión Principal (22/12) | `ESTADO.md` y la bitácora del mes |
| `relevo-consola.md` | Relevo de la sesión dueña de la consola (23/12) | `ESTADO.md` y la bitácora del mes |
| `relevo-bermejo.md` | Relevo de Casa Bermejo (20/12) | `ESTADO.md` y la bitácora del mes |
| `relevo-mejoras-chat-bermejo.md` | Relevo de «Mejoras chat Bermejo» (22/12) | `ESTADO.md` y la bitácora del mes |
| `relevo-textos-b3-y-bermejo.md` | Relevo de textos B3 en positivo y apoyo a Casa Bermejo (20/12) | `ESTADO.md` y la bitácora del mes |
| `relevo-walisuma.md` | Relevo del frente Walisuma (22/12) | `ESTADO.md` y la bitácora del mes |
