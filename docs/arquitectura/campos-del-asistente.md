# Campos del asistente: qué dato de Configuración lee cada asistente

Zona Central. Decidido por Andres el 14/12/2026 (D1 a: un dato por comercio, escrito por
script). PR-A del bloque «Consola honesta»: **inerte**, no cambia ninguna pantalla.

## Diseño

1. **Fuente única** `admin/functions/src/central/campos-del-asistente.ts` (puro, sin
   `import`): `IDS_VARIANTES` (ocho), `IDS_CAMPOS`, `CAMPOS_POR_VARIANTE` (lo que cada
   variante USA), `CAMPOS_SIN_EFECTO` (derivado: lo que ninguna usa), `variantesDeFicha`,
   `camposVisibles`, `validarListaVariantes`.
2. **Un dato por comercio**, `tenants/{id}.variantesAsistente: string[]`, escrito por un
   script de NovuChat (nunca por el comercio). Sin dato, una lista vacía, un valor que no
   es lista o ids desconocidos: la consola hace lo de siempre menos `CAMPOS_SIN_EFECTO`
   (no hay regresión). Varias variantes: unión de campos. Modelo: `consolaOculta`.
3. **Hook** `admin/web/src/central/lib/camposDelAsistente.ts` (`useCamposDelAsistente`):
   `visibles` es `null` mientras carga; si la lectura falla, se comporta como sin dato; el
   propietario de NovuChat ve todos los campos.
4. **Es solo presentación.** Ocultar no borra nada ni limita al servidor.
5. **El código de `Flujos/` es la verdad** (regla 3.6 del plan). La prueba
   `pruebas/central/campos-del-asistente-flujos.test.ts` lee con `fs`:
   - las fuentes de cada variante (`config-del-negocio.js` y su carpeta propia), y
   - **el JSON armado de un flujo representativo por variante** (el `jsCode` de cada nodo
     Code), porque el armador trae de `src/modulos/{pedidos,catalogo-web,cobros,…}` código que
     lee campos del panel y que las fuentes sueltas no alcanzan (ahí se halló que venta-digital
     lee `catalogoWeb`). Las rutas viven solo en la prueba, no en el manifiesto.
   - Aserto (a): campo declarado ⇒ alguna fuente tiene su huella. Aserto (b): huella presente
     y campo no declarado ⇒ falla, salvo `EXCEPCIONES` (lista cerrada, con motivo).
   - Lista cerrada: todo `config-del-negocio.js` bajo `Flujos/src` está en una variante o en
     `NO_CUBIERTOS` (captación, congelado). Un archivo nuevo falla.
   - Lecturas propias: toda lectura de «Traer configuración» de un cliente fuera de las
     fuentes figura en `campos-del-asistente-propios.json` (hoy, tres de `casa-bermejo`).
   - Negativas: el comprobador (`comprobarHuellas`, puro y exportado) falla con un manifiesto
     falso y con una fuente falsa.

## Diferencias contra el plan

| Variante | Campo | Cambio | Cita |
|---|---|---|---|
| venta-digital | `catalogoWeb` | agregado | `Flujos/src/modulos/venta-digital/nodos/decidir-turno.js:101,166-168` llama a `cwEnlaceCatalogo(panel)`, que lee `panel.cuerpo.catalogoWeb` en `Flujos/src/modulos/catalogo-web/boton-del-catalogo.js:18-22` |

Sin otras diferencias: `catalogo` de venta-digital sí se lee, en `Flujos/src/modulos/pedidos/pedido-de-venta.js:16-17`
(`pedVendibles`), llamado desde `decidir-turno.js:33`.

## Guion propio (16/12/2026)

`venta-con-agente-guion-propio` es `venta-con-agente` menos `tratamiento`, `estiloEmojis` e `instruccionesExtra`
(`CAMPOS_DEL_GUION`). Vale para un armado cuyo `instruccionesExtra` de «Config base»
fija el trato o los emojis.
Prueba real del 16/12/2026: con «usted» y «ninguno» guardados desde la consola, el asistente siguió con «tú» y emojis,
porque el guion lo dice por dentro. Y `core/venta/config-del-negocio.js` pone `deLaConsola` encima de la base: unas
Indicaciones escritas en la consola reemplazan el guion entero. La prueba de flujos falla si el armado de referencia
de una variante fija la voz en su guion y la variante ofrece esos campos.

Pendiente, sin cambiar aquí: reservas-con-agente y agenda-minima también traen indicaciones en «Config base» (sin fijar
la voz), y unas Indicaciones escritas en la consola las reemplazan igual.

## Excepciones y conducta (no detectables por huella)

- `mensajeComercioSuspendido` en reservas-con-agente, agenda-minima, venta-minima y
  venta-digital: solo viaja en la respuesta 200; con el comercio suspendido el servidor
  responde 409 con su propio texto (`ingesta.ts:1911-1917`). Es campo sin efecto para la consola.
- `campanaRespuestaDirecta` (venta-con-agente y venta-minima; `Flujos/src/core/venta/procesar-respuesta.js`)
  y `duracionServicio` (ninguna variante lo usa): conducta, sin huella; los vigila la revisión.
- `nombreQuienAtiende`: ninguna variante lo lee (ninguna huella `voz.quienAtiende` en el código).

## Costo

0 mensajes por conversación; 0 escrituras en la nube; el dato `variantesAsistente` lo
escribirá un script en un PR posterior, con botón de Andres por comercio.
