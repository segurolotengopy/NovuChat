# Relevo — sesión «Mejoras chat Bermejo» (22/12/2026)

Relevo escrito por orden de Andres del 22/12/2026 (transmitida por FinOps): cada
sesión termina lo que tiene en curso, guarda su información y deja sus pendientes
por escrito. Esta sesión trabajó del 14 al 18/12/2026 y desde el 18/12 no tocó
nada. **Lo que sigue es lo que esta sesión sabe al 18/12; del 19 al 22/12 otras
sesiones siguieron con Casa Bermejo (modelo, batería de 60 casos, lotes), así que
cada pendiente se comprueba contra `main` y contra `docs/versiones-por-cliente.md`
antes de retomarlo.** Otro relevo del mismo cliente: `Prompts/relevo-bermejo.md`.

## 1. Qué hizo esta sesión (todo fusionado en `main`)

| PR | Qué | Publicación |
|---|---|---|
| 1319 | El nombre pedido no entra en bucle (reclamo del 14/12) | Publicado en Casa Bermejo en su tanda |
| 1333 | Reclamos de la auditoría de venta del 15/12 | Publicado en Casa Bermejo |
| 1346 | Bloque 2: envíos con errores de tipeo, pregunta del pago, recojo ya dicho | Publicado en Casa Bermejo |
| 1358 | miniCRM: reduce la fila repetida (lectura de la planilla una sola vez, en orden) | Publicado el 18/12 en Q'Taco (línea actual), Bellido y Walisuma, con relectura «coincide» |
| 1368 | Registro de esas tres publicaciones | Solo documentación |

No queda ningún PR abierto de esta sesión, ni commits sin subir, ni archivos sin
versionar en su worktree (comprobado el 22/12: las ramas `bermejo/reclamos-auditoria-15-12`,
`bermejo/bloque-2-16-12`, `modulos/crm-fila-repetida`, `docs/minicrm-publicado-18-12`
y `claude/mejoras-chat-bermejo-e9e14c` no tienen nada fuera de `main`).

## 2. Pendientes

### 2.1 miniCRM, fila repetida (reclamo del 15/12, ABIERTO)

- El arreglo **reduce** los duplicados, no los elimina: dos mensajes casi
  simultáneos del mismo teléfono todavía pueden crear dos filas.
- **Sin evidencia real:** las tres publicaciones se comprobaron por relectura,
  no con una conversación real dejando su fila. Falta ver una en cada comercio.
- **Casa Bermejo:** el arreglo está en `main` (`Buscar teléfono en planilla` con
  `executeOnce`). Falta comprobar que su flujo vivo ya lo tiene
  (`./scripts/estado-de-versiones.sh`); la publicación era de la sesión de migración.
- Las filas duplicadas que ya existen en las planillas no se tocaron.
- El reclamo se cierra con un control (prueba en CI que reproduzca dos mensajes
  seguidos), que no existe todavía.

### 2.2 Incidente del modelo del 18/12 (reclamo del 18/12 16:25, ABIERTO; dueña: Sesión Principal)

- Causa: saldo prepago de Gemini agotado. Los flujos respondieron el texto de
  «modelo caído» entre las 11:26 y las 16:46. Andres recargó y Casa Bermejo
  respondió bien desde las 17:00 (consola y prueba real de la Principal).
- **No comprobado por esta sesión tras la recarga:** Walisuma, Bellido y Q'Taco
  (no tuvieron mensajes hasta las 17:19).
- **Control pendiente:** hoy la falla no deja rastro. El nodo del modelo
  continúa ante el error y los flujos no guardan ejecuciones, así que no hay
  código de error en ningún lado. Propuesta sin implementar: registrar el código
  HTTP del nodo del modelo y alertar por un canal distinto de WhatsApp; y que el
  saldo tenga recarga automática o alerta de presupuesto.

### 2.3 Casa Bermejo, pendientes de mejora que quedaron sin hacer

- Variante de identidad («¿eres una persona real?») en el decidir-turno de
  Bermejo y `textos.identidad` sin prometer un pase: lo debía la migración (E5/E6).
- «No quiero anular mi pedido» vacía el pedido (defecto anterior, sin dueño).
- Datos del comercio: un producto con existencias en cero y las descripciones
  de fichas (vía NovuTienda, con botón de Andres); mensaje al comercio con los
  datos faltantes.
- Menores: comentario viejo «Pendiente de revisión de seguridad» en
  `admin/pruebas/core/migracion/comprobaciones.ts`; carpeta temporal
  `admin/node_modules/.tmp-b3` borrable.

### 2.4 Decisiones que esperan a Andres

- Usted o tuteo en Casa Bermejo (B23).
- Qué hace el asistente con el plan vencido (B24).
- Ubicación compartida por el cliente (B16).
- Filas del Tablero de proyectos de esta sesión: no se actualizaron (cada
  escritura pide su «sí»).
- Agregar la decisión 8 («Quitarlas y seguir») y el bloque 2 al plan único de
  reclamos del 15/12.

El modelo (B25, Haiku) ya lo decidió y lo llevó otra sesión el 19/12.

## 3. Decisiones de Andres que rigen (botones del 15/12)

1. Lo que el asistente no sabe pasa a recepción: aviso más botón, un aviso cada 30 minutos como máximo.
2. Un segundo carrito del sitio reemplaza al anterior, y el asistente lo dice.
3. Consulta corporativa: deja de vender por 2 horas.
4. Envío, garantía y confianza: con los textos del propio comercio.
5. Ciudad de otro departamento: vuelve a preguntar.
6. Carrito en otra moneda: cambia y lo explica.
7. Reglas simples.
8. Quitar las frases observadas y seguir.

Desde el 19/12 la base de pruebas de calidad de Casa Bermejo es la batería de
Silvana de 60 casos: todo cambio se mide contra ella.

## 4. Lo aprendido que no está en otro lado

- **Publicar Casa Bermejo** pide su propia receta (tabla de configuración vacía,
  valores del vivo y los datos del grupo). Los dos guiones que usó esta sesión
  quedaron fuera del repositorio, en la carpeta de descargas de Claude:
  `NOVUCHAT_bermejo-guion-preparar-publicacion_2026-12-22.sh` y
  `NOVUCHAT_bermejo-guion-recalcular-huellas_2026-12-22.cjs`. No traen secretos;
  traen rutas de una sesión cerrada, hay que ajustarlas.
- **Leer la consola en producción** sirve para fechar una falla cuando n8n no
  guarda ejecuciones: los mensajes de cada conversación tienen dirección y hora;
  se recorre conversación por conversación (la consulta por grupo pide un índice
  que no existe) y se imprimen solo horas y largos, nunca textos.
- **El modo automático bloquea** guiones sueltos que carguen el `.env` y llamen
  a la API de n8n. Los guiones del repositorio (`ver-ejecuciones.sh`,
  `publicar-flujo.sh`) sí pasan. Si hace falta otro diagnóstico, se agrega como
  guion revisado del repositorio.
- **Ante una falla en producción se actúa primero** (prueba real, guiones del
  repositorio) y a Andres se le pide solo lo que solo él puede hacer, con el
  enlace exacto y con la causa ya conocida (reclamo máximo del 18/12).

## 5. Respaldos locales (ignorados por git, en la carpeta principal)

Los flujos vivos anteriores a las publicaciones del 18/12 están en `Flujos/`
como `respaldo-<id>-20261218-<hora>.local.json` (uno por Q'Taco, Bellido y
Walisuma). Sirven para deshacer con `publicar-flujo.sh`; no se suben.
