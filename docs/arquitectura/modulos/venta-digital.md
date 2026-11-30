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
| **Qué contiene hoy** | Nada todavía: este alta solo registra el módulo. La Etapa 1a muda aquí las librerías de `Flujos/experimental/venta-digital/src` |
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
