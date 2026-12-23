# Centurion (tenant `shady-curi`): qué es común y qué es propio

**0 líneas propias.** No hay `src/` en esta carpeta ni entrada en `docs/arquitectura/codigo-propio.json`. La carpeta tiene un manifiesto (`construir.mjs`), una plantilla de nodos (`flujo.plantilla.json`), los dos JSON armados y los documentos.

Armado: `node Flujos/clientes/shady-curi/construir.mjs` escribe `shady-curi.json` (**66 nodos**) y `shady-curi.prueba.json` (**61**). Con `--verificar` no escribe y sale 1 si difieren o violan una guardia. Tope: 66.

**Todavía NO para probar ni publicable**: `--publicable` sale 1.

## De dónde sale cada parte

| Parte | Fuente |
|---|---|
| Conversación: decidir turno, armar avisos, armar mensajes, registrar turno, ficha por teléfono, etapas, documento PDF | `Flujos/src/modulos/captacion/consulta/` (`consulta.js`, `construir-consulta.mjs`, `nodos/`) |
| Entrada verificada del receptor | `Flujos/src/core/receptor/` (la injerta el armador) |
| Carga de entrada, configuración, normalización, puerta del turno | `Flujos/src/core/sin-agente/` |
| Filtro de la redacción, mensajes, aviso a recepción, baja, identidad, «niega ser IA» | `Flujos/src/core/texto/`, `Flujos/src/core/conversacion/`, `Flujos/src/core/sin-agente/mensajes.js` |
| Envío, guardado de medios, indicador de escritura, ráfaga | `Flujos/src/core/{sin-agente,indicador,rafaga}/` |
| `_comun.js` y `reemplazarTextos` | `Flujos/src/modulos/venta-digital/` |
| miniCRM (8 nodos) | `Flujos/src/modulos/crm/` |
| Datos: voz, catálogo, textos, motivos de aviso, etiquetas, etapas, frases prohibidas | `admin/scripts/datos/shady-curi/config-base.json` |
| Datos del armado: marcadores, mapa de columnas del miniCRM | `admin/scripts/datos/shady-curi/shady-curi.json` |

`flujo.plantilla.json` es la plantilla accesoria del módulo (`admin/pruebas/modulos/captacion/consulta-plantilla/`) con estas diferencias: el nombre; la nota de «Config base»; el prompt de «Describir documento» e «Describir imagen» habla de un asesor inmobiliario y no trae la nota de fotos de productos de otro comercio; el enmascarado de «Reportar mensaje (entrante)» no lleva prefijo de código de pedido; y los ajustes llevan `errorWorkflow` con su marcador (se resuelve por nombre al publicar).

## Modelo

Conversa **Claude Haiku** (`claude-haiku-5-5`, credencial de n8n `Anthropic NovuChat`). Los medios (audio, imagen, PDF) los lee Gemini, como en el resto de los flujos.

## Pendiente antes de publicar (marcadores y aprobaciones)

- `REEMPLAZAR_RUTA_RECEPTOR_SHADY_CURI`, `REEMPLAZAR_URL_VERIFICADOR_RECEPTOR`, `REEMPLAZAR_WABA_ID_SHADY_CURI`.
- `REEMPLAZAR_PHONENUMBERIDESPERADO_SHADY_CURI`, `REEMPLAZAR_NUMERORECEPCION_SHADY_CURI` (el número de Shady no se versiona), `REEMPLAZAR_TELEFONOSDEPRUEBA_SHADY_CURI`.
- `REEMPLAZAR_PLANILLAPROSPECTOSID_SHADY_CURI` y la credencial de Google Sheets del miniCRM.
- `REEMPLAZAR_FICHASPDF_SHADY_CURI`: una fuente (enlace https o id de medio de Meta) por cada una de las 9 fichas.
- Credenciales de ingesta, Graph y Gemini (más las de la variante de prueba).
- La plantilla `aviso_recepcion_atencion` en estado `APPROVED`. Sin ella, fuera de la ventana de 24 h no sale aviso y el cliente recibe solo el botón.

## Pruebas

`admin/pruebas/tenants/shady-curi/`: `datos.test.ts`, `armado.test.ts`, `recorrido.test.ts`, `crm.test.ts` y `haiku-api-real.test.ts` (sin `HAIKU_API_REAL=1` no usa la red), con `mundo.ts`, `haiku-bateria.ts`, `haiku-juez.ts` y `bateria-casos.json`.
