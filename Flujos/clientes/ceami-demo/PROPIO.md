# Flujo de CEAMI Calacoto, demostración (`Flujos/clientes/ceami-demo/`)

**Sin código propio.** Armado por manifiesto: lienzo del Demo B más datos. **Modelo (15/12/2026):** clave `modelo: "claude-haiku-5-5"` del manifiesto; el sub-nodo Gemini del AI Agent pasa a `lmChatAnthropic` (credencial «Anthropic NovuChat», sin temperatura; pieza `core/modelo` `injertarModeloDelAgente`). Los `googleGemini` de audio e imagen siguen con Gemini.

## Qué hay aquí

| Archivo | Qué es | Cómo se arma |
|---|---|---|
| `ceami-demo.json` | El asistente de demostración de CEAMI (menú interactivo, cobro de demostración, recepción con botón) | GENERADO por el ensamblador desde el lienzo: `admin/scripts/ensamblar-flujo.mjs ensamblar clientes/ceami-demo/ceami-demo.json`; se comprueba con `verificar --exigir-manifiesto`. Nunca se edita a mano. |

## De dónde sale cada parte

- **Manifiesto:** `Flujos/manifiestos/clientes/ceami-demo/ceami-demo.json`, con la clave `lienzo` (`clientes/demo-b/demo-b-venta-cobro.json`, el JSON ARMADO del Demo B), `nombre`, `receptor` con sus marcadores propios (`REEMPLAZAR_RUTA_RECEPTOR_CEAMI_DEMO`, `REEMPLAZAR_WABA_ID_CEAMI_DEMO`) y `datosDelTenant`.
- **Datos:** `admin/scripts/datos/ceami-demo/config-base.json` (solo datos públicos del comercio; el lector común `Flujos/src/core/datos/datos-del-tenant.mjs` los escribe en «Config base»). Incluye `ventaApagada: true` (CEAMI no vende por chat) y `identidadDelAsistente`.
- **Código:** todo de piezas comunes de `Flujos/src/` (core y módulos), el mismo del Demo B. Aquí no hay `src/` ni entrada en `docs/arquitectura/codigo-propio.json`.
- **Marcadores propios:** además de los del receptor, la ruta del carrito es `REEMPLAZAR_RUTA_CARRITO_CEAMI_DEMO` (clave `marcadoresPropios` del manifiesto), para que el Demo B y CEAMI puedan estar vivos a la vez sin compartir la ruta de un webhook.
- **Credenciales propias por manifiesto (clave `credenciales`, 30/11/2026):** la ingesta y WhatsApp del lienzo se renombran por las de CEAMI («NovuChat ingesta (ceami-demo)», «WhatsApp CEAMI demo»); la de Gemini, sin nombre, se hereda.
- **Avisos a recepción (decisión de la dueña del core, 29/11/2026):** UN aviso por teléfono cada 24 h. En el recorrido completo (comprobante y después «Otra consulta») sale el aviso del comprobante y la derivación da solo el botón: 11 mensajes y 1 aviso. El texto de «Otra consulta» nunca anuncia un aviso ni un contacto (el menú rechaza un dato que lo haga), así que sin aviso no promete nada.
- **Si cambia el Demo B:** se vuelve a correr `ensamblar` (regenera los dos); `verificar` falla en CEAMI hasta hacerlo.
- **Fila de versiones:** `docs/versiones-por-cliente.md` («CEAMI Calacoto (demostración)», sin publicar).
- **Negativa sin respaldo (10/12/2026):** dato nuevo `negativaSinRespaldo` (`{ temas, respaldos }`) en `admin/scripts/datos/ceami-demo/config-base.json`, declarado en `datosDelTenant` del manifiesto. Lo aplica el core de venta (`Flujos/src/core/venta/procesar-respuesta.js`, con la pieza común `negativa-sin-respaldo.js` incluida por el manifiesto del Demo B): una negativa sin respaldo se quita y el turno deriva a recepción (aviso 1 por teléfono cada 24 h + botón). 0 líneas propias. Prueba: `admin/pruebas/tenants/ceami-demo/negativa-sin-respaldo.test.ts`.
