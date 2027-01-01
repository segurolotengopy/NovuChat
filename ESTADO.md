# ESTADO — dónde está NovuChat, en una pantalla

> **Se reescribe entero en cada cierre de jornada; nunca crece.** Lo que se
> decide y se descubre va a **`bitacora/<aaaa-mm>.md`** (solo para agregar,
> lo más nuevo arriba); lo que se puede derivar de git, GitHub, la nube y n8n
> lo imprime **`./scripts/estado-generado.sh`** (`--proyecto <id>` para la
> nube, `--sin-nube` para lo demás). Al retomar, leer esto primero, después la
> bitácora del mes. **Nunca contiene secretos**: solo estado, decisiones y
> próximos pasos. (`Analisis/41` §5.5 y §9.4.)

**Última actualización:** 2026-12-31, noche; lo del CRM, 2027-01-01. Armado desde git, GitHub, la bitácora y lo informado por la
Sesión Principal; `./scripts/estado-generado.sh` **no se corrió**. Publicaciones, pruebas por WhatsApp,
staging y Meta son informados. Detalle en `bitacora/2026-12.md` y `bitacora/2027-01.md`.

## En producción

- **Servidor y consola:** `v0.50.2` (`a68815d9e`), con «Abrir CRM» (#1525) y Captación reservada a NovuChat (#1530);
  «Abrir CRM», encendido en seis comercios: NovuChat, Centurion, Bellido, Casa Bermejo, Q'Taco y Walisuma. Ingreso
  probado en todos menos en Bellido; cuatro administradores no entran hasta confirmar su correo. La copia hacia el CRM propio, encendida en seis comercios desde el 28/12. El
  retiro de contactos, apagado.
- **Web del CRM:** en vivo con cuatro defectos de la última versión (desplazar, ancho del Embudo, elegir contacto y
  paginar Contactos); corrección pedida el 01/01.
- **Casa Bermejo:** vivo = `5d47ac69b`, 90 nodos (31/12 13:07). Guion vigente: versión 5 (desde el 30/12 12:30;
  anterior 4). Su nombre y su guion se leen de la base: publicar el flujo no los cambia. Probado el 31/12: una
  sola presentación y dos textos separados por 6,8 s con una sola respuesta. Límite: seis o más textos en más de
  30 s pueden perder el primero. Sin verificar: compra completa, precio «desde», aviso con ciudad tras
  «gracias», teléfono +54, QR vencido y anuncio.
- **Q'Taco (…3727):** vivo = `da1d9045c`, 86 nodos (30/12 00:19). De 10:00 a 12:00, solo delivery; cancelar una
  reserva ya enviada pasa con recepción. Probado: texto de la promo de tortas. Sin verificar: un pedido dentro
  de la franja y la cancelación. Un QR de recojo anterior a la franja sigue valiendo en ella.
- **Walisuma:** vivo = `b185f9090`, 89 nodos (31/12 15:07); precio más catálogo responde precios y botón en un
  mensaje (15:17). Menores: «estuches para laptop» puede listar otras piezas; «portapasaportes» junto sale sin
  precios. Despedida por consola encendida para todos. Sin verificar en esta versión: pedido completo con QR, QR
  vencido y anuncio.
- **Centurion (`shady-curi`):** vivo = `63cd3d41c`, 70 nodos (31/12 21:21); llega al cliente lo que redacta el
  modelo. Probado en real 21:22 a 21:24 con siete frases. Menores: alguna frase redundante; sin verificar que
  Shady haya leído el aviso de prueba.
- **Consola (29/12 21:10):** sábado de Walisuma 10:00–17:00 y trato de Casa Bermejo «tú»; los asistentes
  todavía no leen esos dos datos.
- **Alertas de fallas de n8n:** encendidas, también en Walisuma.
- **CEAMI:** demostración; **no se toca** (la van a reformular).
- **Demo A** apagado desde el 01/12 y **Demo B** atrasado (excepciones declaradas; sin revalidar).
- **Los demás flujos:** `docs/versiones-por-cliente.md`.

## Obra

- **#1504** (protección de la conversación, apagada): abierto, revisiones APTO.
- **#1513** (nodos de Casa Bermejo sin los comentarios de sus fuentes): fusionado el 31/12; publicación sin verificar.
- **#1521** (marca ajena en Casa Bermejo): de lado por decisión de Andres (30/12), sin publicar; se retoma solo si
  aparece con clientes reales.
- **Recibo con NovuTienda:** encendido en producción para Casa Bermejo (leído en seco el 31/12). Falta
  ver el primer pedido real con su recibo.
- **Avisos a recepción:** las dos plantillas nuevas (consulta y confirmación), aprobadas y en uso
  desde el 30/12 en Casa Bermejo y Walisuma. Sin verificar: la entrega fuera de la ventana de 24 h.

## Lo próximo

1. Casa Bermejo: comprobar una compra completa y el catálogo general con el guion vigente; ampliar la ventana
   de vecinos del servidor a 40-45 s.
2. Cerrar #1504 y comprobar la publicación de #1513.
3. Q'Taco: decidir horario y días de «Q'Taco Mañanas» y el pedido anticipado para después de las 12:00.
4. Reporte de anuncios, después de lo pendiente con Casa Bermejo (venta = la que confirma una persona).
5. Arrastre, sin revalidar: entrada del receptor y línea para el Demo A; llave de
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
| Decisiones y hallazgos | `bitacora/2027-01.md`, `bitacora/2026-12.md`, `bitacora/2026-11.md`, `bitacora/2026-10.md`, `bitacora/2026-09.md`, `bitacora/2026-08.md` |
| Versión publicada por cliente | `docs/versiones-por-cliente.md` |
| El plano de la rearquitectura y el tablero | `Analisis/41-arquitectura-por-capas.md`; `Prompts/COORDINACION.md` |
| Ciclo de vida del cliente | `docs/clientes/CICLO-DE-VIDA.md`; runbooks en `docs/alta-cliente/` y `docs/pase-a-produccion/` |
| Parámetros e identificadores | `CONFIGURACION.md` (y `CONFIGURACION.local.md`, ignorado) |
