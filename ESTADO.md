# ESTADO — dónde está NovuChat, en una pantalla

> **Se reescribe entero en cada cierre de jornada; nunca crece.** Lo que se
> decide y se descubre va a **`bitacora/<aaaa-mm>.md`** (solo para agregar,
> lo más nuevo arriba); lo que se puede derivar de git, GitHub, la nube y n8n
> lo imprime **`./scripts/estado-generado.sh`** (`--proyecto <id>` para la
> nube, `--sin-nube` para lo demás). Al retomar, leer esto primero, después la
> bitácora del mes. **Nunca contiene secretos**: solo estado, decisiones y
> próximos pasos. (`Analisis/41` §5.5 y §9.4.)

**Última actualización:** 2026-12-29, noche. Armado desde git, GitHub, la bitácora y lo informado por la
Sesión Principal; `./scripts/estado-generado.sh` **no se corrió**. Publicaciones, pruebas por WhatsApp,
staging y Meta son informados. Detalle en `bitacora/2026-12.md`.

## En producción

- **Servidor y consola:** `v0.49.0` (`18ac8024`). En `main` y **fuera** de esa versión: #1506 (recibo con
  NovuTienda, apagado) y #1507 (script de accesos). «Abrir CRM» y el retiro de contactos, apagados. La copia
  hacia el CRM propio, encendida en seis comercios desde el 28/12.
- **Casa Bermejo:** vivo = `1513702a7`, 90 nodos (29/12 21:50). Guion vigente para todos: el breve (versión 3,
  anterior 1, desde las 21:54), con la guía por m². Su nombre y su guion se leen de la base: publicar el
  flujo no los cambia. Sin verificar: compra completa con ese guion, precio «desde» por categoría (en la
  prueba no salió), teléfono +54, QR vencido y entrada desde un anuncio.
- **Walisuma:** vivo = `1513702a7`, 89 nodos (29/12 21:51); sábado en Santa Cruz respondido bien.
  Despedida por consola encendida para todos. Sin verificar en esta versión: pedido completo con QR, QR
  vencido y anuncio.
- **Consola (29/12 21:10):** sábado de Walisuma 10:00–17:00 y trato de Casa Bermejo «tú»; los asistentes
  todavía no leen esos dos datos.
- **Alertas de fallas de n8n:** encendidas, también en Walisuma.
- **CEAMI:** demostración; **no se toca** (la van a reformular).
- **Demo A** apagado desde el 01/12 y **Demo B** atrasado (excepciones declaradas; sin revalidar).
- **Los demás flujos:** `docs/versiones-por-cliente.md`.

## Obra

- **#1504** (protección de la conversación, apagada): abierto, revisiones APTO; esperaba al #1508, ya fusionado.
- **Recibo con NovuTienda:** cuatro pruebas conformes en staging, en los dos sistemas; bandera apagada.
  Falta: ver la pantalla de la consola, conexión de producción, versión de servidor y encender.
- **Avisos a recepción:** dos plantillas nuevas (consulta y confirmación) en revisión de Meta; las
  anteriores siguen en uso.

## Lo próximo

1. Cerrar #1504.
2. Q'Taco: de 10:00 a 12:00, solo delivery (decidido; por construir).
3. Casa Bermejo: comprobar con el guion vigente una compra completa y el precio «desde»; aviso que falta
   tras «gracias» y la ciudad, y con ciudades que parecen un color.
4. Reporte de anuncios, después de lo pendiente con Casa Bermejo (venta = la que confirma una persona).
5. Arrastre, sin revalidar: entrada del receptor y línea para el Demo A; publicar Q'Taco PR-4a/4b; llave de
   la API de n8n «NovuChat» (vencía el 27/11).

## Fechas

- **22/01/2027:** vencen las fichas subidas de Shady Curi (renovación sin verificar).
- **29/01 a 01/02/2027:** vencen excepciones del CI; vencidas, bloquean toda fusión y publicación.
- **31/01/2027:** pendientes anotados en la bitácora (guion en el servidor, promociones de Q'Taco).

## Requiere a Andres

Cada fusión, etiqueta, publicación, encendido y operación en producción, con su botón (las opera Claude).
El frente CRM es de la sesión Consola de NovuChat.

## Dónde está cada cosa

| Qué | Dónde |
|---|---|
| Invariantes del proyecto | `CLAUDE.md` |
| El dinero de cada decisión técnica | `docs/base-comercial.md`; límites: `docs/arquitectura/limites.md` |
| Arquitectura por zona y módulo, con el índice de `admin/DISENO.md` | `docs/arquitectura/indice.md` |
| Estado derivable (etiqueta, Functions, flujos, tenants) | `./scripts/estado-generado.sh` |
| Decisiones y hallazgos | `bitacora/2026-12.md`, `bitacora/2026-11.md`, `bitacora/2026-10.md`, `bitacora/2026-09.md`, `bitacora/2026-08.md` |
| Versión publicada por cliente | `docs/versiones-por-cliente.md` |
| El plano de la rearquitectura y el tablero | `Analisis/41-arquitectura-por-capas.md`; `Prompts/COORDINACION.md` |
| Ciclo de vida del cliente | `docs/clientes/CICLO-DE-VIDA.md`; runbooks en `docs/alta-cliente/` y `docs/pase-a-produccion/` |
| Parámetros e identificadores | `CONFIGURACION.md` (y `CONFIGURACION.local.md`, ignorado) |
