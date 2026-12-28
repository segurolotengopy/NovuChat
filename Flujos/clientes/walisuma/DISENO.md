# Walisuma: diseño (PR-2 esqueleto, PR-3 flujo completo)

**Qué es.** Un flujo de venta por WhatsApp para un comercio con catálogo grande (132 ítems en `admin/scripts/datos/walisuma/catalogo.json`). El código calcula (carrito, montos, cobro); el modelo conversa. Este PR-2 construye todo lo que NO es la conversación, el carrito, el cobro ni los avisos.

**Lista de funcionalidades de esta etapa** (no se copió el flujo de otro cliente):
1. Entrar solo por la entrega firmada del receptor (verificada, repetidos descartados entre ejecuciones).
2. Filtrar eventos (solo `messages`, solo el número del negocio) y normalizar todos los tipos de entrada; la sesión es `messages[0].from`.
3. Traer la configuración de la consola (catálogo, cobro, campañas, atención) con el respaldo de «Config base».
4. Cortar el turno si el comercio no está operativo, si superó el uso extendido o si una persona tomó la conversación (cero envíos, cero modelo, cero descargas).
5. Leer audios (transcripción), imágenes y PDF (clasificación, campañas por titular, comprobante guardado) como cualquier otro flujo de venta digital.
6. Enviar con la cadena común (lote de 1, respaldo en texto, reporte saliente) y verificar la entrega.

**Por qué 47 y no más.** Tope heredado de la experiencia de Bellido (un flujo con más nodos que funcionalidades hay que rehacerlo). Con 36 en el esqueleto y 11 reservados para el PR-3, no hay margen: se suma lo que falta o se quita algo.

**Por qué los nodos comunes se subieron a `Flujos/src/modulos/venta-digital/nodos/`.** Cinco nodos y `_comun.js` de Antonio contenían la clave de su ficha y el nombre de sus funciones. Walisuma los necesita y los otros clientes de venta digital los tendrán: se subieron neutros, con un parámetro (`CN_TENANT`) que cada tenant declara en su librería. La versión de Antonio no se tocó; migrará en su propio PR.

**Decisiones abiertas** (no se tomaron aquí): guía de voz y prompt; texto definitivo para números de otro país y si se atienden; modos de entrega y su costo; contacto designado del aviso; estado de la plantilla `pedido_registrado` en Meta.

**Precondiciones para publicar** (además de completar el PR-3): sustituir todos los `REEMPLAZAR_*`, plantilla aprobada, umbral de envío gratis declarado (`envioGratisDesdeBs`), el candado de la doble reserva no aplica (no hay agenda), prueba contra un teléfono real y el «sí» de Andres por acción.

## PR-3: la venta

El modelo conversa y propone en UNA llamada (JSON); el código valida contra el catálogo, calcula y decide (ver `PROPIO.md`). Cobro real con el QR del comercio; cotejo en el servidor; un aviso por pedido y uno por derivación al contacto designado; solo se ofrece pasar con recepción (aviso más botón). Las ambigüedades que se resolvieron al construir están listadas en `PROPIO.md`; las decisiones abiertas siguen siendo: contacto designado y plantilla `pedido_registrado` aprobada en Meta. Modos y envío (gratis desde 500 Bs, cotización por fuera) y números de otro país (se atienden igual) quedaron resueltos el 10/11/2026.

## Tanda 2 (19/12/2026): el cierre del sábado por tienda (P8)

- **Qué hace.** `vdFueraDeHorario` toma la ciudad de la entrega del pedido, sea retiro en tienda o envío. La compara con las tiendas del dato `tiendas` y usa el cierre del sábado de esa tienda (`horarioCierresPorTienda`). Hoy La Paz cierra a las 17:00 y Santa Cruz a las 15:00.
- **Envíos.** Es lo buscado: un envío a La Paz el sábado después de las 17:00 se trata como fuera de horario.
- **Porqué.** El comprobante de un pedido lo revisa el equipo de la tienda de su ciudad. Ese equipo deja de atender a su hora de cierre, haya retiro o envío.
- **Otras ciudades.** Un envío a una ciudad sin tienda no tiene clave de tienda y se rige por el cierre general (`horarioCierre`).
- **Si se quiere otra cosa.** Que los envíos usen siempre el cierre general es un cambio de código en `piezas-de-venta.js`, no de dato. Se pide aparte.
