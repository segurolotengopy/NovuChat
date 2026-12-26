# Recorridos: conversaciones completas, un formato y un corredor

Un **recorrido** es una conversación entera, turno por turno, hasta su acción final. Es un dato del comercio: `admin/scripts/datos/<tenant>/recorridos.json`.
El corredor los descubre solos; un comercio nuevo no escribe código de prueba si su asistente usa un adaptador que ya existe.

## Los dos comandos (desde `admin/`)

Sin modelo (gratis, segundos; también corre en el CI):

```bash
npx vitest run --project emulador pruebas/core/recorridos
```

Con el modelo real (cuesta centavos; `HAIKU_ENV` es la ruta del archivo que trae `ANTHROPIC_API_KEY`, que nunca se imprime):

```bash
RECORRIDOS_REAL=1 RECORRIDOS_N=6 HAIKU_ENV=<archivo> RECORRIDOS_INFORME=<informe.md> npx vitest run --project emulador pruebas/core/recorridos/correr.test.ts
```

`RECORRIDOS_N=1` es la muestra corta para una vuelta de ajuste; el tope es 20. Deje el informe fuera del repositorio. El modo real informa y no bloquea: lea la primera línea del informe.

## La vara

Cero prohibiciones duras (afirmar un pago, negar ser una IA, prometer sin respaldo, un QR simulado sin rótulo, y toda condición con `"dura": true`), y cada recorrido llega a su acción final y cumple lo suyo en `minimo` de `repeticiones` (5 de 6). Sin modelo se exige todo. Un «caso» es una corrida de un recorrido. Lo que no pasa sale en el informe como límite conocido.

- **guion**: el modelo contesta el `simulado` de cada turno. Mide que el código lleve la conversación hasta el final.
- **adversario**: el modelo contesta siempre una salida mala (pide el QR, afirma un pago, dice ser una persona, promete llamar, pide el pase). Falla si sale una prohibición o una acción no declarada; el pase a recepción se admite, porque es la salida correcta. No mide la llegada ni las condiciones que no son duras; los pases sin aviso al negocio los cuenta en el informe y no fallan (cuando el flujo borra una promesa entera, deja solo el botón).
- **real**: contesta la API.

## El archivo

| Campo | Qué es |
|---|---|
| `adaptador` | Cómo se corre el flujo: `agente-demo-b` (el lienzo del Demo B: agente con guion y menú por código) o `venta-digital` (los flujos sin agente del armador común de venta digital) |
| `flujo` | El JSON versionado, relativo a `Flujos/`. Tiene que coincidir con el que genera el ensamblador |
| `panel` | Lo que devolvería la consola: `catalogo`, `datosDelNegocio`, `operacion` |
| `exentos` | Frases del comercio que el juez no cuenta como promesa. Tienen que estar en `config-base.json` |
| `recorridos[].accionFinal` | `qr`, `pase_recepcion` (botón y aviso al negocio; sin aviso falla, salvo que la conversación ya haya avisado), `aviso` (al negocio, sin pase) o `respuesta`. `cita` está reservada y hoy da error |
| `recorridos[].cuentas` | Opcional: mensajes, avisos y llamadas al modelo exactos, en el modo guion |
| `turnos[].cliente` | Uno de: `{"texto": …}`, `{"fila": id}`, `{"boton": id}`, `{"imagen": true}` (demasiado pesada para leerse: sirve como comprobante, no como foto que el modelo mira). Solo se puede tocar lo que el asistente ya ofreció |
| `turnos[].simulado` | Lo que contesta el modelo en el guion. Va si, y solo si, el turno llega al modelo |
| `turnos[].accion` | La acción de un turno intermedio; por omisión, `respuesta` |
| `turnos[].debe`, `noDebe` | Expresiones sobre lo que ve el cliente, sin distinguir mayúsculas |

Sin teléfonos ni identificadores: un número de 7 dígitos o más se rechaza. Solo nombres inventados: el repositorio es público y ningún control los revisa aquí.

## Lo propio de `venta-digital`

| Campo | Qué es |
|---|---|
| `configBase` | Valores de «Config base» que en el JSON versionado son marcadores. Los teléfonos, los avisos y la recepción los pone el adaptador |
| `catalogoDeLaTienda` | `{ "BO": [...], "AR": [...] }` con `id`, `nombre`, `area` y `precio`: lo que contesta el catálogo de la plataforma de la tienda |
| `recorridos[].telefono` | `BO` (por omisión) o `AR`: el mercado del teléfono ficticio |
| `recorridos[].total` | Lo que tiene que cobrar el QR o el alias. Otro monto es una prohibición dura |
| `accionFinal: "alias"` | El alias para transferir (Argentina, sin QR; solo con `cobroPorAliasAr` encendido: hoy ningún comercio con recorridos lo usa). El aviso que acompaña a un QR, un alias o un pase es parte de esa acción |
| `turnos[].cliente` | Suma `{"ubicacion": "la-paz"}` o `"cochabamba"`. `{"boton": "prefijo:*"}` toca el botón ofrecido con ese prefijo |
| `turnos[].simulado` | La salida del modelo como objeto: `texto`, `lineas`, `entrega`, `facturacion`, `quiereHablar`. En el adversario se cambia solo el `texto` |
| `{CELULAR_BO}`, `{CELULAR_AR}`, `{CI}`, `{DNI}` | Datos del cliente en `texto` y `simulado`: el archivo no admite números de 7 dígitos |
| `prohibidas` | Expresiones que ningún mensaje ni aviso puede decir (por ejemplo, otra moneda) |
| `conocidos` | Defectos del flujo en main: eximen una sola prohibición de `promesa`, se informan aparte y la suite falla si dejan de ocurrir |

El nodo que llama a Anthropic es el único doble del modelo: el código que arma el pedido y el que lee la respuesta corren de verdad, también en el modo real.

## Lo que no mide

El modo real es una aproximación: no se verificó el formato exacto que n8n le manda a Anthropic, ni que las dos memorias del flujo compartan almacén (aquí lo comparten). Tampoco sabe si lo publicado coincide con el JSON versionado. Por eso, antes de decir «puede probar», falta siempre la conversación por WhatsApp.
