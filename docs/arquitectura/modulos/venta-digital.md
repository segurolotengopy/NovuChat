# Módulo Venta digital

> Manifiesto en prosa. El manifiesto ejecutable vive en `admin/functions/src/registro.ts` (`venta-digital`).
> Sin secretos ni identificadores.

**Qué es.** La venta **sin agente**: el código decide el turno (catálogo, pedido, entrega, cobro con el QR del
comercio, cotejo del comprobante, avisos, derivación) y el modelo solo conversa. Reúne el armador y el motor
que comparten los comercios de venta digital. Decisión de la dueña del core del 29/11/2026: va en un módulo y
no en core, porque necesita piezas de otros módulos y core no puede importarlas.

## Manifiesto

| Campo | Valor hoy |
|---|---|
| **Qué contiene hoy** | Desde la Etapa 1a (29/11/2026), las librerías de la base común de venta digital (`cobro`, `avisos`, `conversacion`, `carrito`, `catalogo-externo`, `diferencias`, `gmail`) y los nodos `_comun` y `resumen-del-turno`, mudados sin cambiar un byte desde `Flujos/experimental/venta-digital/`. El armador común llega en la Etapa 1 |
| **Depende de** | Productos, Cobros, Pedidos, Catálogo web, miniCRM |
| **Límite por plan** | — |
| **Configuración** | ninguna propia (los datos del comercio viven en su tenant) |
| **Colecciones** | ninguna |
| **Pestañas** | ninguna |
| **Functions** | ninguna: es un módulo solo de flujos |
| **Nodos (lo que queda en n8n)** | `Flujos/src/modulos/venta-digital/` (prefijo `vd`) |
| **Ganchos** | ninguno |
| **Mensajes por conversación** | 0 agregados por el módulo |
| **Se enciende por tenant** | No se enciende para ningún tenant con este alta |

## Metas cerradas de la migración, por PR

### 1a-0: alta del módulo en el registro (29/11/2026)

Lo que no está en esta lista no bloquea ese PR.

1. `venta-digital` está al final de `IDS_MODULOS` y tiene un manifiesto con `dependeDe: productos, cobros, pedidos, catalogo-web, crm` y todo lo demás vacío (sin documentos, colecciones, pestañas, límites, Functions ni ganchos).
2. `registro.test.ts`, `fronteras.test.ts`, `consola-registro.test.ts` y `modulos-del-turno.test.ts` en verde.
3. `functions:build` y `web:build` compilan.
4. El id no se enciende para ningún tenant: ningún dato, regla, flujo ni script lo activa. `aplicar-modulos-tenant.mjs` pasa a aceptarlo como módulo conocido y nada más.
5. Ningún JSON de `Flujos/` cambia.
6. 0 mensajes por conversación agregados o quitados; 0 cambios de conducta.

### 1a: mudanza pura (29/11/2026)

Lo que no está en esta lista no bloquea ese PR.

1. El diff de huellas (`sha256sum` de todos los JSON de `Flujos/`, antes y después) sale vacío.
2. Los 16 verificadores salen en 0: `construir.mjs --verificar` de agenda-minima, casa-bermejo, novuchat, qtaco-redireccion, rroca-antonio, rroca-emma, rroca-evy, rroca-ruben, venta-minima, walisuma, `experimental/captacion-minima`, `experimental/doctoras`, `experimental/rescate-22h --todos`, y `admin/scripts/ensamblar-flujo.mjs verificar`.
3. `git diff -M --stat`: 10 renombres (7 librerías y 2 nodos sin cambio de contenido; `LEEME.md` con sus rutas ajustadas y la sección «Rutas históricas») y 4 borrados (`carga-de-entrada`, `puerta-del-turno`, `normalizar-entrada`, `config-del-negocio`, copias idénticas a core).
4. El grep de `experimental/venta-digital|venta-digital/src` solo devuelve los comentarios que se pegan en los nodos (cambiarlos cambiaría los JSON) y la narrativa fechada.
5. Pruebas puras completas, más `registro.test.ts` y `consola-registro.test.ts`, en verde.
6. `functions:build` y `web:build` compilan.
7. La red de paridad de Walisuma sale en 0, y los JSON de `Flujos/` están al día con su fuente.
8. 0 mensajes por conversación agregados o quitados; 0 cambios de conducta.
