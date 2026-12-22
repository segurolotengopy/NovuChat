# Relevo: prueba de integración con Odoo (frente `odoo-prueba`)

**Fecha:** 22/12/2026 · **Estado:** prototipo validado; sin PR y sin fusionar a propósito.
Sin secretos ni identificadores: este archivo solo dice dónde está cada cosa.

## Qué hay

Rama `claude/odoo-prueba-integracion-1fed37`, con los scripts en `admin/scripts/odoo-prueba/`. Probados contra un Odoo 17 Community de pruebas de Andres (datos ficticios):

- Reconocimiento, usuario de API de permisos mínimos y siembra de 15 productos de prueba.
- Lector de solo lectura y carga en el catálogo del Demo B, con respaldo y reverso (`demob.mjs`).
- Sincronización Odoo → Demo B de precio, existencias y archivado (`sincronizar.mjs`).
- Batería de 42 verificaciones (`bateria.mjs`).
- Compra con QR simulado aplicada a pedido, entrega, factura y pago en el diario Banco (`compra-odoo.mjs`).
- CRM: una oportunidad por conversación de 24 h, sin pisar campos del equipo (`crm-odoo.mjs`).

## Informes (en `~/CLAUDE_DESCARGAS/`)

`NOVUCHAT_prueba-odoo-resultados_2026-11-24`, `NOVUCHAT_bateria-odoo_2026-11-25`, `NOVUCHAT_odoo-upgrade-17-a-18_2026-11-26`, `NOVUCHAT_odoo-compras-y-crm_2026-11-26`, `NOVUCHAT_resumen-integracion-odoo-cliente_2026-11-27` y `NOVUCHAT_informe-tecnico-cliente_2026-11-30` (informe técnico general de NovuChat para un potencial cliente, con la sección de Odoo).

## Archivos que NO están en el repositorio (copia a salvo)

En `~/NovuChat/admin/scripts/odoo-prueba/`, ignorados por git, modo 600: `.env` (conexión al Odoo de pruebas) y `respaldo-demob.local.json` (reverso de la carga en Demo B; los scripts lo esperan como `.respaldo-demob.json`). Los `.estado-*.json` se regeneran con los scripts.

## PR relacionados (todos fusionados)

#1110 (agotados no se ofrecen; la moneda del ítem manda), #1112 (red secundaria de existencias en Demo B) y #1124 (registro de la publicación del Demo B del 25/11).

## Pendiente, con dueño

1. **Pedido estructurado de las compras por chat** (`pedidos` solo guarda pedidos del catálogo web): necesario para aplicarlas a Odoo de forma automática. Dueño: Principal. Sin PR todavía.
2. **Parlante cotizado en «220 USD»** en la prueba real de WhatsApp, aunque el ítem está en BOB. Sin investigar. Hipótesis: persona en USD del Demo B o armado del catálogo en el área de ventas.
3. **De prototipo a módulo:** sincronización programada, notificaciones de Odoo, Odoo 18 y 19, varios almacenes, variantes, listas de precios, vencimiento de la clave, conciliación bancaria real. Necesita decisión de Andres sobre piloto y versión.
4. **Revertir Demo B** (si Andres lo pide): `demob.mjs --revertir --aplicar`, con su botón.

## Decisiones que esperan a Andres

- ¿Se convierte el prototipo en módulo, con qué cliente piloto y qué versión de Odoo?
- ¿Se instala un Odoo 18 limpio en paralelo para probar? Falta saber en qué máquina.
- ¿Se revierte la carga del Demo B?

## Residuos en el Odoo de pruebas

Dos oportunidades de prueba archivadas (no se pueden borrar con ese usuario) y el grupo extra de Facturación del usuario de API. Se deshace si Andres lo pide.

## Perdido

El respaldo exacto del flujo del Demo B previo a la publicación del 25/11 estaba en un worktree que ya no existe. El flujo vigente coincide con `main` desde esa fecha; para volver atrás hay que partir de git.
