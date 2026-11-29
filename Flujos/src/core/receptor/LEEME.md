# Entrada verificada del receptor (core)

`entrada-del-receptor.plantilla.json` es la definición canónica de los 6 nodos de la entrada del receptor de clientes
(`Entrega del receptor`, `Verificar firma con el receptor`, `¿Firma válida?`, `Aceptar (200)`, `Rechazar (401)` y
`Descartar repetidos`) con sus conexiones, extraída tal cual de `Flujos/experimental/venta-minima/flujo.plantilla.json`
(PR-7 de la rearquitectura). Es parte del núcleo común obligatorio (CLAUDE.md): verificador interno, `wabaIdEsperado`
fijo, sin «Continue on Fail» y repetidos descartados entre ejecuciones.

- Solo trae marcadores (`@@dato:receptor.*@@`); ninguna ruta de webhook ni URL de capacidad va en este archivo.
- Las conexiones omiten la de `Descartar repetidos`: su destino lo fija cada flujo.
- Lo leen `clientes/walisuma/construir.mjs` y `clientes/casa-bermejo/construir.mjs` (`--verificar`), y lo comparan las
  pruebas de venta-minima, walisuma, casa-bermejo, rroca-ruben y rroca-antonio. Cambiarlo es cambiar a todos.

## Como capacidad del ensamblador (29/11/2026): `receptor.mjs` y la clave `receptor` del manifiesto

`receptor.mjs` (`injertarReceptor`, `quitarReceptor`, `leerReceptorDeOrigen`) reemplaza el «WhatsApp Trigger» de un flujo por los 6 nodos de la plantilla, leídos por nombre y nunca copiados. El ensamblador lo llama
cuando el manifiesto trae la clave `receptor`; `verificar` compara el resultado byte a byte. Ejemplo (Demo B):

```json
"receptor": {
  "quitar": "WhatsApp Trigger",
  "destino": "¿Es un mensaje?",
  "marcadorRuta": "REEMPLAZAR_RUTA_RECEPTOR_DEMO_B",
  "wabaIdEsperado": "REEMPLAZAR_WABA_ID_DEMO_B",
  "adaptador": "Evento del receptor"
}
```

- `quitar`: el disparador que se reemplaza (tiene que ser `whatsAppTrigger`; si no, falla). `destino`: el nodo que lo seguía (si no era ese, falla).
- `marcadorRuta`: `^REEMPLAZAR_RUTA_RECEPTOR_[A-Z0-9_]+$` y ÚNICO entre todos los manifiestos (la ruta es de la línea, no del comercio). La reponen `preparar-import.sh` (fila de la tabla local) o `completar-marcadores-desde-vivo.mjs` (desde el flujo vivo); nunca va en un archivo versionado. `scripts/url-de-entrada.sh` deja la URL completa en un archivo 0600 fuera del repo sin imprimirla.
- `wabaIdEsperado`: fijo (6 a 25 dígitos o un marcador `REEMPLAZAR_WABA_ID_<X>`). Un id real de 16 dígitos no puede ir en archivos versionados (el saneo lo rechaza): se usa el marcador. `urlVerificador`: opcional, `REEMPLAZAR_URL_VERIFICADOR_RECEPTOR` por defecto.
- `adaptador` (opcional): el NOMBRE del nodo Code que va entre «Descartar repetidos» y el destino. Su código se declara en la clave `codigo` del manifiesto (`"Evento del receptor": "core/receptor/evento-como-trigger.js"`). Hace falta cuando el flujo espera el evento en `$json` como lo daba el Trigger (Demo B, Demo A, onboarding). Sin él, «Descartar repetidos» va directo al destino y el flujo lee el evento de «Entrega del receptor» en su propio nodo de carga (Walisuma, Casa Bermejo).
- Pruebas: `admin/pruebas/core/receptor.test.ts`.
