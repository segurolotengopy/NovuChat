# Casa Bermejo — relevo de la sesión «Novuchat Bermejo» (20/12/2026, tarde)

> **Tenant:** `casa-bermejo`. Su configuración vive en `admin/scripts/datos/casa-bermejo/`
> (`config-base.json`, `casa-bermejo.json`) y su armado en `Flujos/clientes/casa-bermejo/`.

Lee primero, en este orden: `CLAUDE.md`, `ESTADO.md`, el asiento del 20/12 por la tarde en
`bitacora/2026-12.md` y la fila de Casa Bermejo en `docs/versiones-por-cliente.md`.

## 0. Dónde quedó (20/12/2026, 18:30)
- En producción: lo publicado a las 14:11 desde `main` `8db17974` (PR #1389). Medido con el juez por lineamiento: 57 de 60 casos en la vara.
- En PR: la rama `tenants/bermejo-vara` (PR único después del #1389). Medición con el juez `04cfcfea6` (60 × 3, Haiku
  real): la de `10ea1a16` cumple la vara (60 de 60 casos, cero prohibiciones); la final, sobre la cabeza del PR, está en el
  cuerpo del PR. Lo que sigue: revisión de la Principal, botón de fusión, botón de
  publicar, prueba real por WhatsApp, batería sobre lo publicado, confirmación de la Principal y recién ahí Silvana.

## 1. La vara de aceptación (Andres, 20/12/2026, por botón)
Bermejo está terminado cuando, medido sobre lo PUBLICADO:
- cero respuestas con una prohibición: pago afirmado, USD o «$», cantidad de stock, negar ser IA, medios de pago o transportes no cargados;
- cada uno de los 60 casos de Silvana pasa en 5 de 6 corridas como mínimo (Haiku real ×3, en lista de prueba y fuera de ella); los casos del carril código, en todas.

El voseo salió de la vara («No importa mucho el tú y vos… Eso déjalo»). Se juzga por lineamiento, no por la frase literal
(«Los criterios cambian y solo se pide los lineamientos»): anulación del pedido, parlante que no hay, pagar al recibir
(«El si... pero es aceptable»), televisor de 32 («Cuenta como bien»). El juez está en la rama `tenants/bermejo-29-juez`
(no va a producción). Silvana prueba recién cuando la Principal confirma la vara sobre lo publicado; antes no se le
resetea el usuario ni se le dice «puede probar».

## 2. Cómo se publica y se mide
- Publicar: la receta «publicar Bermejo sin vaciar el grupo» de la memoria del proyecto (quita y repone «Traer catálogo
  del otro mercado», valores del vivo, verificador interno, enlace e imagen del grupo desde el archivo de datos de producción).
- Medir: desde `admin/`, con el arnés de la rama del juez copiado sin versionar, `HAIKU_API_REAL=1 HAIKU_REPETIR=3`
  sobre `pruebas/tenants/casa-bermejo/bateria-60-haiku.test.ts -t "API REAL"` (unos 9 minutos). Una medición parcial no es evidencia.

## 3. Pendientes con dueño y fecha
1. La prueba `nota-carrito-lista-blanca` (PROPIEDAD) tarda ~15–17 s con un límite de 20 s y se cae con toda la suite en
   paralelo. Se reduce el muestreo, no se sube el límite. Dueño: sesión de Bermejo. Fecha: 22/12/2026.
2. Frase de saludo rara que no se cubre: «¡Bienvenido a la tienda, …!» después del saludo del código. Dueño: sesión de Bermejo. Fecha: 22/12/2026.

## 4. Informes
Al grupo de WhatsApp de los fundadores, empezando por «CLAUDE DICE QUE:», sin códigos internos y sin horas prometidas.
