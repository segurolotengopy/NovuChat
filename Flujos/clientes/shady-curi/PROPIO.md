# Centurion (tenant `shady-curi`): qué es común y qué es propio

**0 líneas propias.** No hay `src/` en esta carpeta ni entrada en `docs/arquitectura/codigo-propio.json`. La carpeta tiene un manifiesto (`construir.mjs`), una plantilla de nodos (`flujo.plantilla.json`), los dos JSON armados y los documentos.

Armado: `node Flujos/clientes/shady-curi/construir.mjs` escribe `shady-curi.json` (**70 nodos**) y `shady-curi.prueba.json` (**65**). Con `--verificar` no escribe y sale 1 si difieren o violan una guardia. Tope: 70.

**Todavía NO para probar ni publicable**: `--publicable` sale 1.

## De dónde sale cada parte

| Parte | Fuente |
|---|---|
| Conversación: decidir turno, armar avisos, armar mensajes, registrar turno, ficha por teléfono, etapas, documento PDF | `Flujos/src/modulos/captacion/consulta/` (`consulta.js`, `construir-consulta.mjs`, `nodos/`) |
| Entrada verificada del receptor | `Flujos/src/core/receptor/` (la injerta el armador) |
| Carga de entrada, configuración, normalización, puerta del turno | `Flujos/src/core/sin-agente/` |
| Filtro de la redacción, mensajes, aviso a recepción, baja, identidad, «niega ser IA» | `Flujos/src/core/texto/`, `Flujos/src/core/conversacion/`, `Flujos/src/core/sin-agente/mensajes.js` |
| Envío, guardado de medios, indicador de escritura, ráfaga | `Flujos/src/core/{sin-agente,indicador,rafaga}/` |
| Envío por el relé del receptor (dato `envio` del tenant): envío y respaldo, aviso, medios, guardado e indicador | `Flujos/src/core/sin-agente/envio.mjs`, `guardado.mjs`, `Flujos/src/core/indicador/`, `Flujos/src/core/rele/` |
| `_comun.js` y `reemplazarTextos` | `Flujos/src/modulos/venta-digital/` |
| miniCRM (8 nodos) | `Flujos/src/modulos/crm/` |
| Datos: voz, catálogo, textos, motivos de aviso, etiquetas, etapas, frases prohibidas | `admin/scripts/datos/shady-curi/config-base.json` |
| Datos del armado: marcadores, mapa de columnas del miniCRM | `admin/scripts/datos/shady-curi/shady-curi.json` |

`flujo.plantilla.json` es la plantilla accesoria del módulo (`admin/pruebas/modulos/captacion/consulta-plantilla/`) con estas diferencias: el nombre; la nota de «Config base»; el prompt de «Describir documento» e «Describir imagen» habla de un asesor inmobiliario y no trae la nota de fotos de productos de otro comercio; el enmascarado de «Reportar mensaje (entrante)» no lleva prefijo de código de pedido; y los ajustes llevan `errorWorkflow` con su marcador (se resuelve por nombre al publicar).

## Modelo

Conversa **Claude Haiku** (`claude-haiku-5-5`, credencial de n8n `Anthropic NovuChat`). Los medios (audio, imagen, PDF) los lee Gemini, como en el resto de los flujos.

## Envío por el relé del receptor (decisión de Andres, 23/12/2026)

`envio: { canal: 'rele', cliente: 'shady-curi' }` y `credenciales.rele = 'AAB1 envío · cliente13'` en los datos del armado. Decisión de Andres, 23/12/2026: envío por el relé. Ningún nodo llama a Meta directo ni usa el token de Graph. **0 mensajes agregados o quitados por conversación.** Son 3 nodos más que por Graph (lectura de la respuesta, decisión, espera y corte, en lugar de «¿Falló el envío?»). La URL del relé queda como marcador (`REEMPLAZAR_URL_INTERNA_DEL_RELE`, la repone `preparar-import.sh`).

## Marcadores y aprobaciones (publicado el 24/12/2026; los valores viven en la tabla local, nunca en el repositorio)

- `REEMPLAZAR_RUTA_RECEPTOR_SHADY_CURI`, `REEMPLAZAR_URL_VERIFICADOR_RECEPTOR`, `REEMPLAZAR_WABA_ID_SHADY_CURI`.
- `REEMPLAZAR_PHONENUMBERIDESPERADO_SHADY_CURI`, `REEMPLAZAR_NUMERORECEPCION_SHADY_CURI` (el número de Shady no se versiona), `REEMPLAZAR_TELEFONOSDEPRUEBA_SHADY_CURI`.
- `REEMPLAZAR_PLANILLAPROSPECTOSID_SHADY_CURI` y la credencial de Google Sheets del miniCRM.
- `REEMPLAZAR_IDMEDIO_FICHA_<ID>_SHADY_CURI` (9): el **id de medio de Meta** de cada ficha PDF, subida como medio por el relé. Se suben con `scripts/subir-medios-rele.sh`, una sola vez para la demo y sin renovación automática (decisión de Andres, 23/12/2026). Un enlace no sale (el relé descarta `link`): el cliente recibiría el texto con el botón. **Pendiente operativo: los id de Meta caducan a los 30 días**, hay que volver a subir las fichas y republicar.
- `REEMPLAZAR_URL_INTERNA_DEL_RELE` y la credencial «AAB1 envío · cliente13» en n8n.
- `REEMPLAZAR_CREDENCIAL_INGESTA_SHADY_CURI`: marcador PROPIO del comercio (el genérico resolvía a la credencial de otro comercio; se vio en el seco del 24/12/2026). Gemini usa el marcador genérico, que es común.
- La plantilla `aviso_recepcion_atencion` en estado `APPROVED`. Sin ella, fuera de la ventana de 24 h no sale aviso y el cliente recibe solo el botón.

## Pruebas

`admin/pruebas/tenants/shady-curi/`: `datos.test.ts`, `armado.test.ts`, `recorrido.test.ts`, `crm.test.ts` y `haiku-api-real.test.ts` (sin `HAIKU_API_REAL=1` no usa la red), con `mundo.ts`, `haiku-bateria.ts`, `haiku-juez.ts` y `bateria-casos.json`.
