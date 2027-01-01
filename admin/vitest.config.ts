import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

/**
 * DOS PROYECTOS: `puras` Y `emulador`.
 *
 * Hasta el 26/09/2026 había una sola lista y TODO corría detrás de
 * `firebase emulators:exec` / `pruebas/correr.sh`, aunque más de la mitad de
 * las suites no tocan Firestore (las de los flujos de n8n, planes, prepago
 * puro, campañas, atención, el ensamblador, las pantallas…). Levantar el
 * emulador para correr `planes.test.ts` cuesta un minuto y un puerto que se
 * comparte entre worktrees (ver `pruebas/correr.sh`).
 *
 * `puras` es una LISTA EXPLÍCITA: cada archivo de abajo se verificó en verde
 * sin emulador (42 suites, 2.275 pruebas, ~5 s, el 26/09/2026). `emulador` es
 * TODO LO DEMÁS: una suite nueva cae ahí por defecto, donde siempre funciona;
 * si no toca Firestore, se agrega a la lista y gana el ciclo corto. Una suite
 * de la lista que empiece a necesitar el emulador falla en `pnpm
 * pruebas:puras`, que es exactamente lo que se quiere: se la saca de la lista.
 *
 * HERMÉTICA POR CONSTRUCCIÓN: `pnpm pruebas:puras` fija
 * FIRESTORE_EMULATOR_HOST=127.0.0.1:1, un puerto donde nadie escucha. Si una
 * suite de la lista abre Firebase, falla al instante en vez de colgarse en un
 * entorno sin red o, peor, de mandar tráfico real con las credenciales por
 * defecto (ADC). Por eso `asignar-rol.test.ts` NO está en la lista aunque
 * pasaba sin emulador: `asignar-rol.mjs` inicializa Firebase y lee Firestore
 * ANTES de decidir el modo seco (líneas 82-98), y con ADC en la máquina eso es
 * una lectura real. Va en `emulador` (revisión de seguridad del PR #206).
 *
 *   pnpm pruebas:puras      -> vitest run --project puras      (sin emulador, hermética)
 *   pnpm pruebas:emulador   -> correr.sh --project emulador    (con emulador)
 *   pnpm pruebas:reglas     -> correr.sh                       (todo, como siempre)
 *
 * El CI sigue corriendo `pruebas:reglas`: los dos proyectos, con emulador.
 */
export const SUITES_PURAS = [
  'pruebas/tenants/qtaco/cargar-productos-promos.test.ts',
  'pruebas/tenants/qtaco/estandar-venta-medicion.test.ts',
  'pruebas/modulos/pedidos/rescates-decision.test.ts',
  'pruebas/modulos/pedidos/aviso-plantilla.test.ts',
  'pruebas/modulos/pedidos/confirmar-pedido.test.ts',
  'pruebas/modulos/pedidos/pedido-del-carrito.test.ts',
  'pruebas/modulos/pedidos/leer-imagen.test.ts',
  // Recibo por pedido, la pantalla (29/12/2026): la `Pedidos` real en jsdom con Firestore y callables sustituidos; sin emulador ni red.
  'pruebas/modulos/pedidos/recibo-pantalla.test.ts',
  'pruebas/modulos/pedidos/comprobante-diferencias.test.ts',
  'pruebas/modulos/pedidos/nota-del-cliente.test.ts',
  'pruebas/modulos/pedidos/nota-saneo.test.ts',
  'pruebas/modulos/agenda/omitir-contactos-bloqueados.test.ts',
  'pruebas/modulos/agenda/solicitud-del-turno-metricas.test.ts',
  'pruebas/modulos/agenda/agenda-exige-modulo.test.ts',
  'pruebas/core/ingesta-solo-puertos.test.ts',
  'pruebas/central/cuenta-activa.test.ts',
  'pruebas/central/menu-lateral.test.ts',
  'pruebas/central/menu-grupos.test.ts',
  'pruebas/central/pistas.test.ts',
  'pruebas/central/pista-comportamiento.test.ts',
  'pruebas/central/ayuda.test.ts',
  'pruebas/central/agregar-usuario.test.ts',
  'pruebas/central/quitar-usuario-pantalla.test.ts',
  'pruebas/central/trato-de-usted.test.ts',
  'pruebas/modulos/textos-por-variante.test.ts',
  'pruebas/modulos/anuncios/clic.test.ts',
  'pruebas/central/botones-un-tamano.test.ts',
  'pruebas/central/edicion-crm-pantalla.test.ts',
  'pruebas/central/abrir-crm-pantalla.test.ts',
  'pruebas/central/cuenta-activa-rutas.test.ts',
  'pruebas/core/claims-asignar-rol.test.ts',
  'pruebas/core/error-envio-incierto.test.ts',
  'pruebas/core/varias-cuentas-autorizacion.test.ts',
  'pruebas/central/cuenta-activa-personas.test.ts',
  'pruebas/central/sesion-propietario-google.test.ts',
  'pruebas/agenda-minima-flujo.test.ts',
  'pruebas/tenants/bellido/crm.test.ts',
  'pruebas/agenda-minima-lib.test.ts',
  'pruebas/agenda-minima-cnnorm-invisibles.test.ts',
  'pruebas/agenda-minima-herramienta-actualizar.test.ts',
  'pruebas/agenda-minima-herramienta-desde-b.test.ts',
  'pruebas/recordatorio-bellido.test.ts',
  'pruebas/recordatorio-bellido-v1.test.ts',
  'pruebas/captacion-minima-lib.test.ts',
  'pruebas/captacion-minima-flujo.test.ts',
  'pruebas/captacion-minima-bateria.test.ts',
  'pruebas/chat-novuchat-lib.test.ts',
  'pruebas/chat-novuchat-flujo.test.ts',
  'pruebas/chat-novuchat-modelo.test.ts',
  'pruebas/core/modelo-proveedor.test.ts',
  'pruebas/core/control-de-respaldo.test.ts',
  'pruebas/chat-novuchat-bateria.test.ts',
  'pruebas/chat-novuchat-calendario.test.ts',
  'pruebas/comun-sin-agente-sesion.test.ts',
  'pruebas/core/origen-chat-congelado.test.ts',
  'pruebas/venta-digital-base.test.ts',
  'pruebas/modulos/venta-digital/construir-venta.test.ts',
  // La opción `modelo` del armador de venta digital (Claude, 17/12/2026): lee los JSON versionados y evalúa el código de los nodos; sin emulador ni red.
  'pruebas/modulos/venta-digital/modelo-claude.test.ts',
  // Datos en vivo en los JSON de venta digital y consulta (26/12/2026): n8n de mentira; sin emulador ni red.
  'pruebas/modulos/venta-digital/datos-en-vivo-flujo.test.ts',
  'pruebas/modulos/venta-digital/datos-de-consola-flujo.test.ts',
  'pruebas/modulos/venta-digital/ficha-motor.test.ts',
  // E4 de la migración de Casa Bermejo (16/12/2026): las piezas comunes nuevas y sus pruebas, puras (leen archivos y evalúan fuentes; sin emulador ni red).
  'pruebas/modulos/pedidos/tienda-del-catalogo.test.ts',
  'pruebas/modulos/cobros/alias-ars-del-flujo.test.ts',
  'pruebas/modulos/productos/coincidencias.test.ts',
  'pruebas/modulos/productos/intencion-de-catalogo-externa.test.ts',
  'pruebas/modulos/venta-digital/catalogo-externo-complemento.test.ts',
  'pruebas/modulos/catalogo-web/nota-del-sitio.test.ts',
  'pruebas/core/nombre-y-documento.test.ts',
  'pruebas/core/codigo-alcanzable.test.ts',
  'pruebas/core/sin-comentarios.test.ts',
  'pruebas/modulos/pedidos/entrega-por-pasos.test.ts',
  'pruebas/modulos/venta-digital/detectores-de-venta.test.ts',
  'pruebas/modulos/venta-digital/decision-del-turno.test.ts',   // E5/E6 (agente F, 18/12/2026): la decisión del turno, pura
  'pruebas/modulos/venta-digital/comprobante-en-revision.test.ts',
  'pruebas/modulos/venta-digital/entrega-del-turno.test.ts',
  'pruebas/core/sin-nombres-de-cliente-en-flujos-src.test.ts',
  'pruebas/core/sin-nombres-reales.test.ts',
  'pruebas/core/ficha-venta.test.ts',
  'pruebas/venta-digital-carrito-moneda.test.ts',
  'pruebas/core/normalizar-entrada-venta-digital.test.ts',
  'pruebas/venta-digital-catalogo-externo.test.ts',
  'pruebas/venta-digital-gmail.test.ts',
  'pruebas/venta-casa-bermejo-lib.test.ts',
  'pruebas/venta-minima-bateria.test.ts',
  'pruebas/venta-minima-comun.test.ts',
  'pruebas/venta-minima-pedido.test.ts',
  'pruebas/venta-minima-reserva.test.ts',
  'pruebas/venta-minima-avisos.test.ts',
  'pruebas/venta-minima-promos.test.ts',
  'pruebas/venta-minima-anuncio-campanas.test.ts',
  'pruebas/venta-minima-cobro.test.ts',
  'pruebas/venta-minima-red-pagos.test.ts',
  'pruebas/venta-minima-salida.test.ts',
  'pruebas/venta-minima-decision.test.ts',
  'pruebas/venta-minima-integracion.test.ts',
  'pruebas/venta-minima-flujo.test.ts',
  'pruebas/venta-minima-estandar.test.ts',
  'pruebas/venta-minima-estandar-paridad.test.ts',
  'pruebas/venta-minima-estandar-r2.test.ts',
  'pruebas/venta-minima-entrega.test.ts',
  'pruebas/qtaco-redireccion.test.ts',
  'pruebas/venta-minima-guardar-comprobante.test.ts',
  'pruebas/venta-minima-catalogo-logica.test.ts',
  'pruebas/venta-minima-catalogo-topologia.test.ts',
  'pruebas/venta-minima-qtaco-3727.test.ts',
  'pruebas/venta-minima-catalogo-punta-a-punta.test.ts',
  'pruebas/venta-minima-sesion.test.ts', 'pruebas/venta-minima-cupos.test.ts', 'pruebas/venta-minima-prueba-0711.test.ts',
  'pruebas/core/conversacion-respuesta-coherente.test.ts', 'pruebas/venta-minima-respuesta-coherente.test.ts',
  'pruebas/venta-minima-avisos-vinetas.test.ts',
  // La guardia del sandbox de expresiones de n8n y el chequeo de ejecuciones (07/11/2026): sin red ni emulador.
  'pruebas/core/expresiones-n8n.test.ts', 'pruebas/plataforma/auditar-ejecuciones-n8n.test.ts',
  'pruebas/n8n-de-mentira.test.ts',
  'pruebas/comun-sin-agente-construir.test.ts',
  'pruebas/valores-del-vivo.test.ts',
  'pruebas/publicar-sin-cruce-ni-vacios.test.ts',
  'pruebas/comun-sin-agente-envio.test.ts',
  'pruebas/core/texto-filtro-redaccion.test.ts',
  'pruebas/core/texto-filtro-redaccion-huecos.test.ts',
  'pruebas/core/respuesta-libre.test.ts', 'pruebas/plataforma/respuesta-libre-script.test.ts',
  'pruebas/comun-sin-agente-mensajes.test.ts',
  'pruebas/agendamiento-seguimientos.test.ts',
  'pruebas/alta-plan-inicial.test.ts',
  // 'pruebas/asignar-rol.test.ts' NO: abre Firebase antes del modo seco (ver arriba).
  'pruebas/bellido-flujo.test.ts',
  'pruebas/bitacora-tipos.test.ts',
  'pruebas/core/bitacora.test.ts',
  'pruebas/core/autorizacion-oper.test.ts',
  'pruebas/core/clave-n8n-fuera-de-argumentos.test.ts',
  'pruebas/core/publicar-flujo-credencial-ambigua.test.ts',
  'pruebas/core/error-workflow-por-nombre.test.ts',
  'pruebas/core/proteccion-de-la-conversacion.test.ts',
  'pruebas/core/credenciales-venta.test.ts',
  'pruebas/core/preparar-import-respond.test.ts',
  'pruebas/core/env-nace-cerrado.test.ts',
  'pruebas/core/gancho-sistemas-ajenos.test.ts',
  'pruebas/core/nucleo-comun.test.ts',
  // Reutilizar al máximo; código propio declarado (29/11/2026): tope de código propio por cliente (`docs/arquitectura/codigo-propio.json`). Lee el disco; sin emulador ni red.
  'pruebas/core/codigo-propio.test.ts',
  // Funciones comunes compartidas (Andres, 18/12/2026): tope de líneas clonadas por cliente (`docs/arquitectura/funciones-comunes.json`). Lee el disco y el git local; sin emulador ni red.
  'pruebas/core/funciones-comunes.test.ts',
  // El indicador de escritura («escribiendo…», 21/11/2026): la pieza común de `Flujos/src/core/indicador/` y sus negativas. Sin emulador ni red.
  'pruebas/core/indicador-escritura.test.ts',
  // El escáner del repo público no deja que un marcador esconda un id real en la misma línea (29/11/2026). Pura: repo temporal.
  'pruebas/core/saneo-marcador.test.ts',
  // Nombres únicos en el código común que se pega en un nodo (29/11/2026): pura, lee el disco.
  'pruebas/core/nombres-unicos.test.ts',
  // El aviso anticipado de las excepciones con fecha (28/12/2026): carga los registros, lee las suites con el parser de TypeScript y usa una API falsa; sin emulador ni red.
  'pruebas/core/aviso-excepciones.test.ts',
  // Datos del tenant en el armado por manifiesto (B0, 29/11/2026): directorios temporales y archivos del repositorio.
  'pruebas/core/datos-del-tenant.test.ts',
  // Menú interactivo por datos y cobro de demostración (B2, 29/11/2026): el JSON del Demo B con el n8n de mentira; sin emulador ni red.
  'pruebas/modulos/menu-interactivo/menu-por-codigo.test.ts',
  'pruebas/core/marcas-del-guion.test.ts',
  'pruebas/core/datos-en-vivo.test.ts',
  // CEAMI (demostración, 29/11/2026): el lienzo del Demo B más los datos de `ceami-demo`, con el n8n de mentira; sin emulador ni red.
  'pruebas/tenants/ceami-demo/conversacion.test.ts',
  'pruebas/core/receptor-entrada.test.ts',
  // Migración de flujos, etapa 0 (12/11/2026): el tablero, M1 a M7 y la lista cerrada de excepciones. Sin emulador ni red.
  'pruebas/core/migrado.test.ts', 'pruebas/core/migracion/excepciones.test.ts',
  // Lint de accesibilidad de la consola con línea de base cerrada (13/11/2026): ESLint por su API, sin red ni emulador.
  'pruebas/central/accesibilidad/lint.test.ts',
  // Accesibilidad con motor (13/11/2026): la App real en jsdom con axe-core y la capa de datos sustituida; sin red ni emulador.
  'pruebas/central/accesibilidad/motor.test.ts',
  'pruebas/core/hijos-hermeticos.test.ts',
  'pruebas/core/apps-ajenas-escrituras.test.ts',
  'pruebas/core/cotejar-ids-ajenos.test.ts',
  'pruebas/core/entregas.test.ts',
  'pruebas/core/ux-derivacion.test.ts',
  // Baja por texto (13/11/2026): la pieza común y la invariante que recorre todos los flujos que atienden. Sin emulador ni red.
  'pruebas/core/conversacion-baja.test.ts', 'pruebas/core/ux-baja.test.ts',
  'pruebas/core/texto-identidad.test.ts', 'pruebas/core/ux-identidad.test.ts',
  'pruebas/core/marcador-local-reemplazar.test.ts',
  'pruebas/core/horario-funcionario-ilegible.test.ts',
  'pruebas/core/horario-funcionario-vacio.test.ts',
  'pruebas/modulos/agenda/funcionarios-sin-horario-vacio.test.ts',
  'pruebas/modulos/cobros/activacion.test.ts',
  // La campaña por Ad ID y por texto en todos los esqueletos (17/11/2026): código de los JSON y n8n de mentira; sin emulador ni red.
  'pruebas/campana-ad-id.test.ts', 'pruebas/core/campana-por-texto.test.ts',
  'pruebas/campanas-consola.test.ts',
  'pruebas/campanas-anuncios-consola.test.ts',
  'pruebas/central/contrato-f1b-puras.test.ts',
  'pruebas/central/prepago-bolsas.test.ts',
  'pruebas/central/turno-honestidad.test.ts',
  'pruebas/central/detalle-llaves.test.ts',
  'pruebas/candado-agenda.test.ts',
  'pruebas/calendario-fechas-en-el-nodo.test.ts',
  'pruebas/capacidades-comunes.test.ts',
  'pruebas/core/receptor.test.ts',
  'pruebas/core/copias-de-flujos.test.ts',
  'pruebas/url-de-entrada.test.ts',
  'pruebas/modulos/captacion/captacion.test.ts',
  'pruebas/modulos/crm/crm.test.ts',
  'pruebas/modulos/crm/editores-crm.test.ts',
  'pruebas/modulos/crm/crm-flujo.test.ts',
  'pruebas/modulos/crm/crm-fila-repetida.test.ts',
  'pruebas/modulos/crm/crm-servicio-agendo.test.ts',
  'pruebas/modulos/catalogo-web/carrito-podado.test.ts',
  'pruebas/modulos/catalogo-web/retencion-fichas.test.ts',
  'pruebas/modulos/catalogo-web/sitio-publico.test.ts',
  'pruebas/modulos/catalogo-web/nota-en-resumen.test.ts',
  'pruebas/modulos/catalogo-web/area-inicial.test.ts',
  'pruebas/modulos/catalogo-web/areas-visibles.test.ts',
  'pruebas/ci-calidad-filtro.test.ts',
  'pruebas/citas-a-calendario.test.ts',
  'pruebas/central/cobrador-doble.test.ts',
  'pruebas/central/comportamiento-pantalla.test.ts',
  'pruebas/central/configuracion-campos.test.ts',
  'pruebas/central/consola-pagar.test.ts',
  'pruebas/central/consola-oculta.test.ts',
  'pruebas/central/campos-del-asistente.test.ts',
  'pruebas/central/campos-del-asistente-flujos.test.ts',
  'pruebas/plataforma/aplicar-consola-oculta.test.ts',
  'pruebas/plataforma/aplicar-variantes-asistente.test.ts',
  'pruebas/plataforma/habilitar-productos.test.ts',
  'pruebas/plataforma/resetear-ficha-flujo.test.ts',
  'pruebas/plataforma/resetear-telefono-prueba.test.ts',
  'pruebas/plataforma/aplicar-consola-conversaciones.test.ts',
  // Base falsa en memoria; el proceso hijo sale antes de abrir Firebase.
  'pruebas/plataforma/cambiar-dato-consola.test.ts',
  'pruebas/plataforma/aplicar-catalogo-externo.test.ts',
  'pruebas/plataforma/aplicar-alias-ars.test.ts',
  'pruebas/plataforma/comprobar-piezas-alta.test.ts',
  'pruebas/plataforma/catalogo-externo-envoltorio.test.ts',
  'pruebas/plataforma/rellenar-conversaciones.test.ts',
  'pruebas/plataforma/planilla-u-a-x-bellido.test.ts',
  // Conversaciones (H1-7, 16/10/2026): comprobadas una por una con FIRESTORE_EMULATOR_HOST=127.0.0.1:1
  // (sin emulador y sin red). Las de H1 que SÍ abren Firestore (`buscar-conversaciones`,
  // `ingesta-conversaciones`, `conversaciones-ids-reglas`, los scripts con emulador) quedan en `emulador`.
  'pruebas/central/conversaciones-logica.test.ts',
  'pruebas/central/visor-medios.test.ts',
  'pruebas/central/conversaciones-indices.test.ts',
  'pruebas/central/consola-conversaciones.test.ts',
  'pruebas/central/planes-tarifa.test.ts',
  'pruebas/modulos/cobros/contadores-consola.test.ts',
  'pruebas/core/conversacion-normalizacion.test.ts',
  'pruebas/core/conversacion-derivados.test.ts',
  'pruebas/core/sesion-turno.test.ts',
  'pruebas/core/turno/modulos-del-turno.test.ts',
  'pruebas/core/nube-visor.test.ts',
  'pruebas/core/cargar-timbre-n8n.test.ts',
  'pruebas/core/cargar-credencial-catalogo.test.ts',
  'pruebas/core/crear-credencial-entrada-prueba.test.ts',
  'pruebas/core/registrar-llave-rele-n8n.test.ts',
  'pruebas/core/probar-alerta-n8n.test.ts',
  'pruebas/core/texto-tipeo.test.ts',
  'pruebas/core/textos-en-positivo.test.ts',
  'pruebas/core/instrucciones-extra-en-positivo.test.ts',
  'pruebas/core/texto-usted.test.ts',
  'pruebas/core/new-function-lista-cerrada.test.ts',
  'pruebas/resetear-fichas-chat-novuchat.test.ts',
  'pruebas/core/marcador-desde-archivo.test.ts',
  'pruebas/conteo-bloques.test.ts',
  'pruebas/conversacion-desde.test.ts',
  'pruebas/central/contrasena-minimo.test.ts',
  'pruebas/frontera/despliegue.test.ts',
  'pruebas/frontera/fronteras.test.ts',
  'pruebas/frontera/mudanza.test.ts',
  'pruebas/frontera/referencias-a-scripts.test.ts',
  'pruebas/frontera/titulo-de-pagina.test.ts',
  'pruebas/frontera/scripts-sin-listas-de-comercios.test.ts',
  'pruebas/frontera/scripts-recorren-tenants-con-guardia.test.ts',
  'pruebas/frontera/rutas-escritas.test.ts',
  'pruebas/demo-b-catalogo.test.ts',
  'pruebas/demo-b-cobro.test.ts',
  'pruebas/demo-b-medios.test.ts',
  // Demo B cumple el Estándar de venta (28/11/2026): core, módulos y la equivalencia contra el flujo de antes. Código de los nodos y n8n de mentira; sin emulador ni red.
  'pruebas/core/demo-b-estandar-core.test.ts', 'pruebas/modulos/productos/catalogo-antes-del-agente.test.ts',
  'pruebas/modulos/catalogo-web/enlace-del-catalogo-boton.test.ts', 'pruebas/demo-b-estandar-equivalencia.test.ts',
  'pruebas/demo-b-estandar-flujo.test.ts',
  'pruebas/core/direccion-maps.test.ts',
  'pruebas/encabezado-comercio.test.ts',
  'pruebas/core/ensamblador.test.ts',
  'pruebas/core/medios/preparar-imagen.test.ts',
  'pruebas/core/medios/anuncio-por-titular.test.ts',
  'pruebas/core/medios/veredicto-medios.test.ts',
  'pruebas/core/medios/salientes.test.ts',
  'pruebas/core/medios/guardado-saliente.test.ts',
  'pruebas/core/salida-persona-flujo.test.ts',
  // Campaña saliente (PR-C): lógica pura de los topes, script de config y módulo campanas (sin Firestore).
  'pruebas/core/salida-campana-logica.test.ts',
  'pruebas/plataforma/campana-saliente-config-script.test.ts',
  'pruebas/modulos/campanas/salientes.test.ts',
  'pruebas/modulos/campanas/minicrm-n8n.test.ts',
  // Lector de conversaciones llegadas desde un anuncio: lógica pura y base falsa en memoria.
  'pruebas/modulos/campanas/conversaciones-de-anuncio.test.ts',
  'pruebas/core/niega-ia.test.ts',
  'pruebas/core/texto-niega-ia-implicita-amplia.test.ts',   // la variante opt-in de la identidad (18/12/2026), pura
  'pruebas/core/texto-pregunta-pendiente.test.ts',
  'pruebas/core/venta-salida.test.ts',
  'pruebas/estado-comercio.test.ts',
  'pruebas/estado-de-versiones.test.ts',
  'pruebas/flujos-origen.test.ts',
  'pruebas/flujos-umbrales.test.ts',
  'pruebas/modulos/productos/imagen-catalogo.test.ts',
  'pruebas/central/indices.test.ts',
  'pruebas/instancias-minimas.test.ts',
  'pruebas/modulos/inventario/inventario.test.ts',
  'pruebas/modulos/cobros/al-turno.test.ts',
  'pruebas/nombre-asistente.test.ts',
  'pruebas/onboarding-flujo.test.ts',
  'pruebas/central/planes.test.ts',
  'pruebas/plataforma/contrato-f1b-consola.test.ts',
  'pruebas/plataforma/copia-por-contrato-consola.test.ts',
  'pruebas/plataforma/enlace-privado.test.ts',
  'pruebas/plataforma/fijar-flujos.test.ts',
  'pruebas/plataforma/cambiar-correo.test.ts',
  'pruebas/plataforma/plataforma.test.ts',
  'pruebas/reservas-flujo.test.ts',
  'pruebas/prefijo-cacheable.test.ts',
  'pruebas/prepago-separacion.test.ts',
  'pruebas/central/prepago.test.ts',
  'pruebas/modulos/cobros/qr.test.ts',
  'pruebas/modulos/cobros/visor-consola.test.ts',
  'pruebas/modulos/cobros/textos-honestos.test.ts',
  'pruebas/modulos/cobros/comprobantes-recibidos.test.ts',
  'pruebas/plataforma/region-y-cuenta.test.ts',
  'pruebas/plataforma/crm-cuenta-servicio.test.ts',
  'pruebas/plataforma/scripts-con-registro.test.ts',
  'pruebas/plataforma/encender-conversacion.test.ts',
  'pruebas/plataforma/encender-conversacion-llamadores.test.ts',
  'pruebas/core/juego-de-conversacion.test.ts',
  'pruebas/central/saneo.test.ts',
  'pruebas/central/titular-decision.test.ts',
  'pruebas/central/usuarios-titular-pantalla.test.ts',
  'pruebas/central/titular-falla-cerrado.test.ts',
  'pruebas/sena-cotejo.test.ts',
  'pruebas/senas-vencidas.test.ts',
  'pruebas/umbrales-atencion.test.ts',
  'pruebas/modulos/productos/xlsx.test.ts',
  'pruebas/modulos/productos/area-canonica.test.ts',
  'pruebas/parametros-del-despliegue.test.ts',
  'pruebas/central/contactos-quitar.test.ts',
  'pruebas/central/quitar-usuario-a-si-mismo.test.ts',
  'pruebas/central/invitar-usuario-a-si-mismo.test.ts',
  'pruebas/central/motivo-guardar.test.ts',
  'pruebas/central/textos-de-la-consola.test.ts',
  'pruebas/modulos/productos/foto-textos.test.ts',
  'pruebas/modulos/campanas/motivo-campana.test.ts',
  // Subida de medios al relé (23/12/2026): el script con un curl falso y el JSON del flujo; sin emulador ni red.
  'pruebas/core/subir-medios-rele.test.ts',
  // Shady Curi y el catálogo consultable del módulo captación (23/12/2026): JSON versionado y n8n de mentira; sin emulador ni red (la de Haiku real solo con HAIKU_API_REAL=1).
  'pruebas/tenants/shady-curi/datos.test.ts',
  'pruebas/tenants/shady-curi/armado.test.ts',
  'pruebas/tenants/shady-curi/recorrido.test.ts',
  'pruebas/tenants/shady-curi/respuestas-sk.test.ts',
  'pruebas/tenants/shady-curi/crm.test.ts',
  'pruebas/tenants/shady-curi/haiku-api-real.test.ts',
  'pruebas/modulos/captacion/consulta.test.ts',
  'pruebas/modulos/captacion/construir-consulta.test.ts',
  // Campañas en línea: pieza pura y el injerto de la ficha del anuncio (sin Firestore).
  'pruebas/modulos/campanas/ficha-del-anuncio.test.ts',
  'pruebas/modulos/campanas/anuncio-de-la-rafaga.test.ts',
  // Datos del asistente en vivo (vía sin PR): el validador del servidor y los datos versionados; sin emulador.
  'pruebas/central/datos-asistente.test.ts',
  // Datos de Configuración en cada turno: la función del servidor y la acción `consola` del script, con una base en memoria.
  'pruebas/central/datos-de-consola.test.ts',
  'pruebas/central/jueces-de-mensaje.test.ts',
  'pruebas/plataforma/datos-de-consola-script.test.ts',
  // El panel «Activaciones» de la cuenta de un negocio: función pura y pantalla; sin emulador ni red.
  'pruebas/plataforma/activaciones.test.ts',
];

// Una entrada de SUITES_PURAS que no existe no falla sola: la suite movida sale
// de «puras» y sigue corriendo en «emulador» sin que nadie lo note (F2 mueve
// suites de carpeta). Se corta acá, al cargar la configuración.
const aqui = dirname(fileURLToPath(import.meta.url));
const perdidas = SUITES_PURAS.filter((s) => !existsSync(join(aqui, s)));
if (perdidas.length) {
  throw new Error(`SUITES_PURAS nombra suites que no existen (¿se movieron?): ${perdidas.join(', ')}`);
}

export default defineConfig({
  test: {
    testTimeout: 20000,
    // Ninguna suite copia `Flujos/` a un temporal con sus `.local.json` (valores reales). Su prueba: `pruebas/core/copias-de-flujos.test.ts`.
    setupFiles: ['pruebas/lib/guardia-copias-de-flujos.ts'],
    hookTimeout: 30000,
    // El emulador es un recurso compartido: las suites no corren en paralelo
    // porque cada una limpia Firestore entre pruebas. Se hereda en los dos
    // proyectos con `extends: true`.
    fileParallelism: false,
    pool: 'threads',
    // functions/src/core/opcionesGlobales.ts arma el correo de sa-functions con
    // GCLOUD_PROJECT y falla si no está (firebase-tools la fija al descubrir
    // las Functions; Cloud Run, en ejecución). Las suites que importan
    // index.ts la necesitan; `demo-` marca que no es un proyecto real.
    // CPU_FRACCIONARIA vacía: la forma de staging (`cpu`) no entra a la
    // instantánea de despliegue aunque el shell la tenga (pruebas/frontera/despliegue.test.ts).
    env: { GCLOUD_PROJECT: 'demo-test', CPU_FRACCIONARIA: '' },
    projects: [
      {
        extends: true,
        test: {
          name: 'puras',
          include: SUITES_PURAS,
        },
      },
      {
        extends: true,
        test: {
          name: 'emulador',
          include: ['pruebas/**/*.test.ts'],
          exclude: [...configDefaults.exclude, ...SUITES_PURAS],
        },
      },
    ],
  },
});
