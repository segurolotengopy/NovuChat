/**
 * =============================================================================
 * EL REGISTRO DE MÓDULOS — un archivo, nueve manifiestos (`Analisis/41` §3)
 * =============================================================================
 *
 * Es la pieza con nombre propio de la arquitectura por capas: la lista de los
 * módulos que un tenant puede tener encendidos, cada uno con su manifiesto
 * (configuración, colecciones, límites, pestañas, herramientas, Functions,
 * ganchos y los mensajes que agrega por conversación). De acá se derivan, en
 * F2 y F3, las siete copias de hoy (`Analisis/41` §3.3): la tabla de flujos de
 * la consola (`web/src/central/lib/flujos.ts`), `VERTICALES` de `plataforma/tenants.ts`,
 * `VERTICALES_CONOCIDOS` y `documentoDeVertical` de `prompt.ts`, las
 * capacidades de `firestore.rules` y la elección a mano de `cobro.ts`.
 *
 * Hoy lo importan `pruebas/frontera/frontera.ts` y sus suites y, ya derivados,
 * `prompt.ts` (H2b-2, #408), `captacion.ts` (#409) y `catalogoWeb.ts` (#410, por
 * `tieneModulo`); se verifica contra el código de hoy
 * (`pruebas/core/registro.test.ts`). Las demás copias de la lista de flujos
 * (consola, `tenants.ts`, scripts de alta, reglas, `cobro.ts`…) se van
 * reemplazando por una lectura de este archivo, una por PR de H2b.
 *
 * CERO `import`, Y ES A PROPÓSITO. Lo importan cuatro mundos que no comparten
 * resolución de módulos: las Functions (compilan con `rootDir: src` e importan
 * `./registro.js`), la consola (Vite, `../../../functions/src/registro`, como
 * ya hace con `planes.ts`, `prepago.ts`, `atencion.ts` y `central/ejes.ts`),
 * las pruebas (Vitest, con la extensión `.ts`) y los scripts `.mjs`, que Node
 * carga quitando los tipos. Node quita tipos pero NO traduce `./x.js` a
 * `./x.ts`: un solo `import` relativo y el archivo deja de cargarse desde un
 * script. Por eso también la sintaxis es solo la que Node sabe borrar: nada de
 * `enum`, `namespace` ni propiedades de parámetro; `as const` y `satisfies` sí.
 * La prueba del registro falla si aparece un `import`.
 *
 * EL REGISTRO NO LLEVA RUTAS DE ARCHIVOS QUE F2 MUEVE. Las carpetas de un
 * módulo se derivan de su id (`carpetasDe`); desde el cierre de F2 la carpeta
 * ES la zona, y lo que no sale de la carpeta lo anota
 * `pruebas/frontera/frontera.ts` (`ZONA_POR_ARCHIVO` y `SE_PARTE`).
 *
 * LO ESCRIBE LA COORDINADORA (`Analisis/41` §8.1): cada agente de módulo
 * escribe su carpeta y propone su línea acá.
 *
 * Cada campo dudoso del diseño («(i)») se resolvió leyendo el código del
 * 26/09/2026 (main 4b8a5fb); lo que no se pudo resolver sin cambiar código
 * queda con un comentario DUDA que dice qué pasa hoy y qué decide la revisora.
 */

/**
 * Los nueve módulos, EN ORDEN TOPOLÓGICO: cada uno aparece después de todo lo
 * que declara en `dependeDe`. El coordinador de turno (F3) recorre los módulos
 * encendidos en este orden, y la prueba verifica que se sostiene.
 */
export const IDS_MODULOS = [
  'productos', 'cobros', 'agenda', 'inventario', 'pedidos', 'catalogo-web',
  'campanas', 'captacion', 'menu-interactivo', 'crm', 'venta-digital', 'crm-externo', 'anuncios',
] as const;
export type IdModulo = (typeof IDS_MODULOS)[number];

/** Roles del comercio que pueden ver una pestaña (`claims.ts`). */
export type Rol = 'admin' | 'oper';

/** Los cinco ganchos del coordinador de turno (`Analisis/41` §2.3). */
export type Gancho = 'antesDelTurno' | 'despuesDelTurno' | 'alCierre' | 'alCambiarConfig' | 'programado';

/**
 * Las claves de límite que declara un módulo. Son claves de `PLANES`
 * (`planes.ts`); `conversaciones` es del core y `cambiosIncluidos` de Central,
 * así que no están acá (`Analisis/41` §4, consecuencia 4).
 */
export type ClaveLimiteDeModulo = 'productos' | 'agendas' | 'campanas' | 'editoresCrm';

export interface Pestana {
  /** Segmento de `/negocio/:tenantId/<ruta>` en `App.tsx`. Único en el registro. */
  readonly ruta: string;
  readonly titulo: string;
  /** Quién la ve. Hoy `flujos.ts` lo llama `roles` y su ausencia es `['admin']`. */
  readonly roles: readonly Rol[];
  /**
   * Posición en la cabecera de la consola (`pestanasDe`). Reproduce EXACTO el
   * orden que hoy tiene cada flujo por separado; en una mezcla de flujos el
   * orden es este, el declarado (no el de cada lista de `flujos.ts`).
   */
  readonly orden: number;
  /** La ve además el propietario de NovuChat (la instala y le da soporte). */
  readonly tambienPropietario?: true;
  /**
   * Roles que se SUMAN a `roles` solo cuando el negocio tiene también ese módulo (`pestanasDe` lo resuelve).
   * «Cobros» la ve el operador solo si el negocio tiene Pedidos (Andres, 09/10/2026): el operador de un negocio
   * de reservas no la ve. Es presentación; el límite lo ponen las reglas y la callable `verComprobante`.
   */
  readonly rolesConModulo?: { readonly modulo: IdModulo; readonly roles: readonly Rol[] };
}

export interface DocumentoDeConfig {
  readonly documento: `config/${string}`;
  /** Lista blanca de lo que el comercio escribe (la regla la hace cumplir). */
  readonly campos: readonly string[];
  /** Lo que escribe SOLO el servidor; nunca en la lista blanca de la regla. */
  readonly camposDelServidor?: readonly string[];
  /** Otros módulos que declaran el mismo documento hoy (mientras no se parta). */
  readonly compartidoCon?: readonly IdModulo[];
}

export interface Limite {
  readonly clave: ClaveLimiteDeModulo;
  /**
   * Dónde se hace cumplir HOY. `pendiente` es un límite vendido que nadie
   * cuenta todavía (agendas: lo cierra F2, `Analisis/41` §7).
   */
  readonly hacerCumplir: 'reglas' | 'servidor' | 'reglas-y-servidor' | 'pendiente';
  readonly contador?: `contadores/${string}`;
}

export interface Manifiesto {
  readonly modulo: IdModulo;
  readonly nombre: string;
  /** Versión del módulo; `docs/versiones-por-cliente.md` la declara por tenant. */
  readonly version: number;
  readonly dependeDe: readonly IdModulo[];
  readonly configuracion: readonly DocumentoDeConfig[];
  /** Campos del módulo que HOY viven en `config/negocio` (lo común). */
  readonly camposEnNegocio: readonly string[];
  /** Colecciones bajo `tenants/{t}/`. Una subcolección se escribe `padre/hija`. */
  readonly colecciones: readonly string[];
  /** Colecciones en la raíz de la base, fuera del tenant. */
  readonly coleccionesRaiz: readonly string[];
  /** Prefijos de Storage bajo `tenants/{t}/`. */
  readonly almacenamiento: readonly string[];
  readonly limites: readonly Limite[];
  readonly pestanas: readonly Pestana[];
  /** Ranuras que aporta al Tablero central (el dato que hoy cuenta `Tablero.tsx`). */
  readonly tablero: readonly string[];
  /** Nodos-herramienta del agente en los flujos de n8n. */
  readonly herramientas: readonly string[];
  /** Functions exportadas por `index.ts` que son de este módulo. */
  readonly functions: readonly string[];
  /** Flujos programados de n8n (ruta relativa a `Flujos/`) que son de este módulo. */
  readonly flujosProgramados: readonly string[];
  readonly ganchos: readonly Gancho[];
  /**
   * Mensajes por conversación que agrega el módulo RESPECTO DE HOY. Cero en
   * toda la rearquitectura (CLAUDE.md, regla de zonas); se declara siempre.
   */
  readonly mensajes: 0;
}

/** Las carpetas de un módulo en cada runtime, derivadas del id. */
export const carpetasDe = (m: IdModulo) => ({
  functions: `admin/functions/src/modulos/${m}/`,
  web: `admin/web/src/modulos/${m}/`,
  flujos: `Flujos/src/modulos/${m}/`,
  pruebas: `admin/pruebas/modulos/${m}/`,
  prompt: `Flujos/prompts/modulos/${m}.md`,
  documento: `docs/arquitectura/modulos/${m}.md`,
}) as const;

export const REGISTRO = [
  {
    modulo: 'productos',
    nombre: 'Productos',
    version: 1,
    dependeDe: [],
    configuracion: [],
    camposEnNegocio: [],
    colecciones: ['catalogo', 'fotosCatalogo', 'comprobacionesImagen', 'terminosProducto', 'contadores/catalogo'],
    coleccionesRaiz: [],
    almacenamiento: [],
    // `limiteProductos()` en las reglas (alta contada contra el contador) y
    // `importarCatalogo` en el servidor (`limiteCatalogo.ts`).
    limites: [{ clave: 'productos', hacerCumplir: 'reglas-y-servidor', contador: 'contadores/catalogo' }],
    // El título que ve el comercio sale de FLUJOS_DE_RUTA[f].catalogo
    // («Servicios», «Productos» o «Catálogo»), como hoy `etiquetaCatalogo`.
    pestanas: [{ ruta: 'catalogo', titulo: 'Catálogo', roles: ['admin'], orden: 0 }],
    // (i) resuelto: el diseño decía `productosActivos`, pero `Tablero.tsx`
    // cuenta TODOS los documentos de `catalogo` (getCountFromServer), activos
    // o no. La ranura se llama como el dato que existe hoy.
    tablero: ['items'],
    herramientas: [],
    functions: ['importarCatalogo', 'comprobarImagenDelCatalogo', 'recomprobarImagen', 'registrarTerminoDeProducto'],
    flujosProgramados: [],
    // El catálogo entero o resumido al prompt (`configuracionFlujo`).
    ganchos: ['antesDelTurno'],
    mensajes: 0,
  },
  {
    modulo: 'cobros',
    nombre: 'Cobros',
    version: 1,
    // DUDA (i): `Analisis/41` §3.2 dice «Pedidos o Agenda (quien cierra)».
    // Declararlo cerraría un ciclo con Agenda, que depende de Cobros por la
    // seña. En el código de hoy `cobro.ts`, `qrSimple.ts`, `dibujoQr.ts` y
    // `cotejo.ts` no importan nada de otro módulo. `cobroVenta.ts` importaba
    // UN TIPO de `sena.ts` (`ResultadoCotejo`, de Agenda); el corte C3 de F2
    // lo llevó a `cotejo.ts`, sin cambiar lógica, y ahora es Agenda la que lo
    // toma de Cobros, como declara su `dependeDe`.
    dependeDe: [],
    // Cobros no tiene documento propio todavía (`config/cobros` es de F2): hoy
    // su estado vive en el documento del flujo que cobra, y `registrarQrDeCobro`
    // elige cuál («venta gana», DISENO §4duodecies.2). El comercio no escribe
    // ninguno de sus campos: los dos son del servidor.
    configuracion: [
      { documento: 'config/venta', campos: [], camposDelServidor: ['mediaIdQr', 'cobroReal'], compartidoCon: ['pedidos'] },
      { documento: 'config/agendamiento', campos: [], camposDelServidor: ['cobroReal'], compartidoCon: ['agenda'] },
    ],
    camposEnNegocio: [],
    colecciones: ['comprobantesRecibidos', 'cobrosAlias', 'comprobantesAlias'],
    coleccionesRaiz: ['topesDelVisor'],  // contador por uid del visor de comprobantes (solo el servidor)
    // Las imágenes de comprobantes de venta (regla 2); las reglas niegan todo acceso.
    almacenamiento: ['comprobantes'],
    limites: [],
    pestanas: [
      { ruta: 'cobros', titulo: 'Cobros', roles: ['admin'], rolesConModulo: { modulo: 'pedidos', roles: ['oper'] }, orden: 30 },
      { ruta: 'cobro', titulo: 'Configuración de QR', roles: ['admin'], orden: 50 },
    ],
    tablero: [],
    herramientas: [],
    functions: ['registrarQrDeCobro', 'imagenDeCobro', 'cotejarComprobanteVenta', 'pedirAliasArs', 'cotejarAliasArs', 'guardarComprobante', 'purgarComprobantes', 'verComprobante'],
    flujosProgramados: [],
    // Corregido respecto del diseño (que decía solo `despuesDelTurno`):
    // `configuracionFlujo` arma el cobro con `cobroParaElFlujo` (antes del
    // turno) e `ingesta` valida el monto con `totalUtilizable` (después). Al
    // cierre (F3b-1b): `modulos/cobros/alCierre.ts` decide si una venta con cobro
    // real la cierra el cotejo del comprobante y no `registrarCierre`
    // (`COBRO_AL_CIERRE`, que `ganchos.ts` inyecta en el endpoint de Core).
    ganchos: ['antesDelTurno', 'despuesDelTurno', 'alCierre'],
    mensajes: 0,
  },
  {
    modulo: 'agenda',
    nombre: 'Agenda',
    version: 1,
    // Para la seña y la solicitud: `sena.ts` importa `cotejo.ts` y `cobroVenta.ts`,
    // y `solicitud.ts` importa los predicados de la regla 2 de `cobros/alCierre.ts`
    // (F3b-1b); `agenda/alCierre.ts` importa solo `solicitud.ts`.
    dependeDe: ['cobros'],
    configuracion: [
      {
        documento: 'config/agendamiento',
        // La seña (`senaImporte`, `senaMinutosRetencion`) es de Agenda aunque
        // hoy se edite al pie de «Configuración de QR» (Cobros), porque sin QR
        // no hay seña que cobrar (`ConfiguracionVertical.tsx`).
        campos: [
          'duracionPorDefectoMin', 'anticipacionMinimaMin', 'anticipacionMaximaDias',
          'permitirCancelacion', 'horasRecordatorio', 'mensajeRecordatorio',
          'senaImporte', 'senaMinutosRetencion',
        ],
        compartidoCon: ['cobros'],
      },
    ],
    // Sale a `config/agenda` en F2 (migración por script, `Analisis/41` §5.2).
    camposEnNegocio: ['calendarioId'],
    colecciones: ['funcionarios', 'funcionarios/privado', 'agenda', 'contadores/agendas'],
    coleccionesRaiz: [],
    almacenamiento: [],
    // Vendido (1 / 5 / 10). H2b-9 (Q6=A): cuentan los `calendarioId` DISTINTOS entre
    // los funcionarios activos; vacío no cuenta. `limiteAgendas()` y el contador
    // `contadores/agendas.calendarios` (con `refs`) en las reglas.
    limites: [{ clave: 'agendas', hacerCumplir: 'reglas', contador: 'contadores/agendas' }],
    pestanas: [{ ruta: 'agenda', titulo: 'Agenda', roles: ['admin'], orden: 10 }],
    tablero: ['agendas'],
    herramientas: ['consultar_disponibilidad', 'agendar_cita', 'buscar_mi_cita', 'cancelar_cita'],
    functions: ['cotejarComprobante', 'senaVencida', 'seguimientosPendientes', 'seguimientoEnviado'],
    flujosProgramados: [
      'agendamiento-seguimientos.json', 'agendamiento-senas-vencidas.json', 'demo-a-recordatorios.json',
    ],
    // Agregado `antesDelTurno` respecto del diseño: `configuracionFlujo` lee
    // `funcionarios` para el contexto. Después: la retención de la seña
    // (`senaVencidaPorTiempo`). Al cierre: la cita (`alCierre.ts`: la solicitud
    // queda `agendada`). Programado: recordatorios,
    // seguimientos y señas vencidas.
    ganchos: ['antesDelTurno', 'despuesDelTurno', 'alCierre', 'programado'],
    mensajes: 0,
  },
  {
    modulo: 'inventario',
    nombre: 'Inventario',
    version: 1,
    dependeDe: ['productos'],
    configuracion: [],
    camposEnNegocio: [],
    // El saldo (`stock`) es un campo de `catalogo`, de Productos; acá está el
    // historial. Ninguna de las dos la escribe el navegador.
    colecciones: ['movimientosStock'],
    coleccionesRaiz: [],
    almacenamiento: [],
    limites: [],
    pestanas: [{ ruta: 'inventario', titulo: 'Inventario', roles: ['admin'], orden: 40 }],
    tablero: [],
    herramientas: [],
    functions: ['ajustarStock', 'dejarDeControlarStock'],
    flujosProgramados: [],
    // Corregido respecto del diseño (que decía también `despuesDelTurno`): en
    // `ingesta.ts` Inventario solo aparece en `configuracionFlujo`
    // (`existencias`). El descuento por venta lo hace el checkout del carrito
    // (`catalogoWeb.ts` → `descontarPedido`), que no es un turno.
    ganchos: ['antesDelTurno'],
    mensajes: 0,
  },
  {
    modulo: 'pedidos',
    nombre: 'Pedidos',
    version: 1,
    // DUDA (i): el checkout (`checkoutCatalogo`, hoy dentro de `catalogoWeb.ts`)
    // descuenta stock con `descontarPedido` de `inventario.ts`. No se declara
    // `inventario` porque haría obligatorio Inventario para vender; la
    // revisora decide entre declararlo o volver el descuento un gancho de
    // Inventario. `fronteras.test.ts` la verá como importación entre módulos.
    dependeDe: ['productos'],
    configuracion: [
      {
        documento: 'config/venta',
        campos: [
          'costoDelivery', 'recargoFlota', 'radioEntregaKm', 'tiempoCocinaMin',
          'tiempoDespachoMin', 'pedidoMinimo', 'aceptaDelivery', 'aceptaRetiroEnLocal',
        ],
        compartidoCon: ['cobros'],
      },
    ],
    camposEnNegocio: [],
    // `cuposDeComparacion`: contador diario de `compararFotoDeReferencia` (solo el servidor). Las fotos de referencia
    // viven en Storage (`fotosDeReferencia/`, cerrado a todo cliente) y su mapa en `config/fotosDeReferencia`, que
    // solo escribe el servidor (script de plataforma): por eso no figura entre los documentos de `configuracion`.
    colecciones: ['pedidos', 'cuposDeComparacion'],
    coleccionesRaiz: [],
    almacenamiento: ['fotosDeReferencia'],
    limites: [],
    pestanas: [{ ruta: 'pedidos', titulo: 'Pedidos', roles: ['admin', 'oper'], orden: 20 }],
    tablero: [],
    herramientas: [],
    // (i) resuelto: `checkoutCatalogo` es la única Function que escribe
    // `pedidos` desde el carrito; hoy vive en `catalogoWeb.ts`, que F2 parte.
    // `reclamarRescates`: rescate de 22 h (decide y marca; el envío es de un flujo de n8n).
    // `confirmarPedidoExterno`: «Confirmar» de un pedido de catálogo externo (llamada firmada a NovuTienda, B5b).
    // `anularPedidoExterno`: «Anular pedido» de un pedido externo confirmado (llamada firmada a NovuTienda; solo el administrador).
    // `avisarAgotadoAlCliente` / `avisarAnulacionAlCliente`: botón del operador que encola un texto del autor `sistema` (Core); el +1 por aviso es condicional y se declara en el PR (D8), por eso `mensajes` sigue en 0.
    functions: ['checkoutCatalogo', 'reclamarRescates', 'confirmarPedidoExterno', 'anularPedidoExterno', 'avisarAgotadoAlCliente', 'avisarAnulacionAlCliente', 'compararFotoDeReferencia'],
    flujosProgramados: [],
    ganchos: ['despuesDelTurno', 'alCierre'],
    mensajes: 0,
  },
  {
    modulo: 'catalogo-web',
    nombre: 'Catálogo web',
    version: 1,
    // `catalogoWeb.ts` importa `hayParaVender` y `descontarPedido` de
    // `inventario.ts`: el catálogo no ofrece lo agotado y descuenta el stock
    // al tomar el pedido. Declarado el 01/10/2026 (decisión de Andres).
    dependeDe: ['productos', 'pedidos', 'inventario'],
    // El logo vive aparte porque `config/negocio` viaja en cada turno
    // (firestore.rules, `logoValido`).
    configuracion: [{ documento: 'config/marca', campos: ['logo'] }],
    camposEnNegocio: ['catalogoWebActivo', 'paleta'],
    colecciones: [],
    coleccionesRaiz: ['fichasCatalogo'],
    almacenamiento: [],
    limites: [],
    pestanas: [],
    tablero: [],
    herramientas: [],
    functions: ['enlaceCatalogo', 'catalogoPublico', 'fijarWebhookCarrito', 'vistaPreviaCatalogo', 'fotoDeCatalogo'],
    flujosProgramados: [],
    // Agregado respecto del diseño: con `catalogoWebActivo`, `configuracionFlujo`
    // manda el catálogo RESUMIDO y el enlace al sitio en vez del catálogo entero.
    ganchos: ['antesDelTurno'],
    mensajes: 0,
  },
  {
    modulo: 'campanas',
    nombre: 'Campañas',
    version: 1,
    // Productos: el contexto de la capa 2 lista los nombres del catálogo, y los que son una orden no pasan
    // (`productos/nombreSeguro.ts`). Las campañas ya referencian el catálogo por `productoId`.
    dependeDe: ['productos'],
    // `revision` y `vigentes` los escribe solo `verificarCampanas`.
    configuracion: [{ documento: 'config/campanas', campos: ['lista'], camposDelServidor: ['revision', 'vigentes'] }],
    camposEnNegocio: [],
    colecciones: [],
    coleccionesRaiz: [],
    almacenamiento: [],
    // `limiteCampanas()` en las reglas (marcador RESPALDO-CAMPANAS-POR-PLAN) y
    // `limiteDeCampanas` en el servidor, que recorta lo que viaja al flujo.
    limites: [{ clave: 'campanas', hacerCumplir: 'reglas-y-servidor' }],
    // Hoy es común: `App.tsx` la pinta para todo administrador.
    pestanas: [{ ruta: 'campanas', titulo: 'Campañas', roles: ['admin'], orden: 70 }],
    tablero: [],
    herramientas: [],
    functions: ['verificarCampanas'],
    flujosProgramados: [],
    ganchos: ['antesDelTurno', 'alCambiarConfig'],
    mensajes: 0,
  },
  {
    modulo: 'captacion',
    nombre: 'Captación',
    version: 1,
    // `pedirConFrenos` y `tipoDeContenido` vienen de
    // `central/servicios/pedidoSeguro.ts` (corte C2 de F2), no de Productos:
    // por eso no se declara Productos.
    dependeDe: [],
    configuracion: [
      {
        documento: 'config/onboarding',
        campos: [
          'mensajeClienteActual', 'enlaceConsola', 'topeAviso', 'plantillaAviso',
          'rubros', 'planes', 'cargosUnicos', 'aclaraciones', 'archivoPlanes',
        ],
      },
    ],
    camposEnNegocio: [],
    colecciones: [],
    coleccionesRaiz: [],
    almacenamiento: ['captacion/'],
    limites: [],
    pestanas: [{ ruta: 'captacion', titulo: 'Captación', roles: ['admin'], orden: 60, tambienPropietario: true }],
    tablero: [],
    herramientas: [],
    functions: ['comprobarArchivoPlanes'],
    flujosProgramados: [],
    // Corregido respecto del diseño (que decía también `despuesDelTurno`): en
    // el servidor Captación solo aparece en `configuracionFlujo`
    // (`sanearCaptacion`). La ficha del prospecto la captura hoy el flujo.
    ganchos: ['antesDelTurno'],
    mensajes: 0,
  },
  {
    // Hoy es código de UN tenant: nodos propios dentro del JSON de su flujo.
    // F5 lo trae como módulo; hasta entonces el manifiesto está vacío.
    modulo: 'menu-interactivo',
    nombre: 'Menú interactivo',
    version: 1,
    dependeDe: [],
    configuracion: [],
    camposEnNegocio: [],
    colecciones: [],
    coleccionesRaiz: [],
    almacenamiento: [],
    limites: [],
    pestanas: [],
    tablero: [],
    herramientas: [],
    functions: [],
    flujosProgramados: [],
    ganchos: [],
    mensajes: 0,
  },
  {
    // miniCRM (PR-A del plan del 28/10/2026): módulo NUEVO del core, opcional,
    // ACTIVO POR DEFECTO y apagable por tenant. NO es común ni depende de la
    // lista `tenants.modulos`: su ÚNICO interruptor es `config/crm.activo`
    // (ausente = encendido). Apagar = `activo: false` (el flujo no escribe y
    // Google ni se consulta). Por eso no está en `MODULOS_COMUNES_HOY` ni en
    // `FLUJOS_DE_RUTA`, y la regla de escritura no exige `tieneModulo*`. Costo en mensajes: 0. El flujo (PR-B),
    // la cuenta de servicio (PR-C) y los recordatorios (PR-D) llegan después.
    modulo: 'crm',
    nombre: 'miniCRM',
    version: 1,
    dependeDe: [],
    configuracion: [
      {
        documento: 'config/crm',
        campos: ['activo', 'moneda', 'listas'],
        camposDelServidor: ['hoja', 'filaEncabezados', 'mapaColumnas', 'cuentaServicio', 'recordatorios'],
      },
    ],
    camposEnNegocio: [],
    // `editoresCrm`: quién edita la hoja con su Gmail (03/11/2026). La escriben SOLO los callables.
    colecciones: ['editoresCrm'],
    coleccionesRaiz: [],
    almacenamiento: [],
    // Editores activos a la vez: se lee del plan (`limiteDeEditoresCrm`) en `registrarEditorCrm`.
    limites: [{ clave: 'editoresCrm', hacerCumplir: 'servidor' }],
    pestanas: [],
    tablero: [],
    herramientas: [],
    functions: ['registrarEditorCrm', 'quitarEditorCrm', 'consultarMiEdicionCrm', 'revocarEditoresAlApagarCrm', 'reconciliarEditoresCrm'],
    flujosProgramados: [],
    // `antesDelTurno`: `configuracionFlujo` lee `config/crm` una vez por turno y `crmParaElFlujo`
    // (`modulos/crm/crm.ts`, puerto de `ganchos.ts`) devuelve `crm: { activo }` solo si `activo` es booleano;
    // si no, la respuesta de siempre.
    // `alCambiarConfig`: `revocarEditoresAlApagarCrm` (`onDocumentWritten` sobre `config/crm`) revoca a los editores al apagar.
    // `programado`: `reconciliarEditoresCrm` (`onSchedule`, cada hora) reintenta las revocaciones pendientes.
    // Declarativo (G-4): no cambia la conducta. Revocar al quitar usuario o cerrar el negocio lo arma
    // `ganchos.ts` por inyección; no es gancho del registro.
    ganchos: ['antesDelTurno', 'alCambiarConfig', 'programado'],
    mensajes: 0,
  },
  {
    // Venta digital sin agente (29/11/2026, decisión de la dueña del core): el armador y el motor de la venta
    // en la que el código decide el turno y el modelo solo conversa. Es SOLO de flujos (`Flujos/src/modulos/venta-digital/`):
    // no tiene Functions, documentos, colecciones, pestañas ni límites. El manifiesto declara lo que usa de otros
    // módulos para que `fronteras` lo vea. No se enciende para ningún tenant con este alta: 0 cambios de conducta.
    modulo: 'venta-digital',
    nombre: 'Venta digital',
    version: 1,
    dependeDe: ['productos', 'cobros', 'pedidos', 'catalogo-web', 'crm', 'campanas'],
    configuracion: [],
    camposEnNegocio: [],
    colecciones: [],
    coleccionesRaiz: [],
    almacenamiento: [],
    limites: [],
    pestanas: [],
    tablero: [],
    herramientas: [],
    functions: [],
    flujosProgramados: [],
    ganchos: [],
    mensajes: 0,
  },
  {
    // CRM externo (21/12/2026): aviso firmado de NovuChat hacia el CRM propio. Interruptor: `tenants.modulos`.
    // Destino en `crmExterno/destino` (fuera de config/: config lo lee todo miembro). Disparador `emitirEventoCrm`; la planilla la replica la pasada horaria.
    // «Abrir CRM»: `abrirCrmExterno`, con su interruptor propio en `enlaces/crm-externo` (no depende de `tenants.modulos`).
    modulo: 'crm-externo', nombre: 'CRM externo', version: 1, dependeDe: [],
    configuracion: [], camposEnNegocio: [],
    colecciones: ['salidaCrm', 'crmExterno', 'retirosCrm'], coleccionesRaiz: ['crmClaves'],
    almacenamiento: [], limites: [], pestanas: [], tablero: [], herramientas: [],
    functions: ['emitirEventoCrm', 'abrirCrmExterno'], flujosProgramados: [], ganchos: ['despuesDelTurno'], mensajes: 0,
  },
  {
    // Reporte de anuncios (30/12/2026). Apagado por omisión: interruptor `tenants.modulos`. Hoy solo captura el clic
    // (`clicsDeAnuncio`, solo servidor, 15 días); `anunciosDiarios` (lectura del admin) lo llena el barrido, que aún no existe.
    modulo: 'anuncios', nombre: 'Anuncios', version: 1, dependeDe: [],
    configuracion: [], camposEnNegocio: [],
    colecciones: ['clicsDeAnuncio', 'anunciosDiarios'], coleccionesRaiz: [],
    almacenamiento: [], limites: [], pestanas: [], tablero: [], herramientas: [],
    functions: [], flujosProgramados: [], ganchos: ['despuesDelTurno'], mensajes: 0,
  },
] as const satisfies readonly Manifiesto[];

/**
 * COLECCIONES DEL CORE QUE SOLO ESCRIBE EL SERVIDOR (H2-R, 16/10/2026).
 *
 * Los manifiestos de arriba son de módulos que se encienden por tenant. Estas
 * colecciones son de TODO tenant, sin módulo: contadores de tope y el documento
 * del envío lógico de una persona. Se declaran acá para que `registro.test.ts`
 * exija lo mismo que a un módulo: un `match` EXPLÍCITO con `allow read, write:
 * if false` (no depender solo de la negación final, que un día alguien puede
 * aflojar con un comodín) y su prueba negativa en `reglas.test.ts`.
 *
 * `raiz`: fuera del tenant, un documento por `uid` (el tope es del usuario, no
 * del comercio). `tenant`: bajo `tenants/{t}/`.
 * `topesDeBusqueda` no tenía declaración ni `match` propio antes de esta pieza
 * (dependía de la negación final); `topesDelVisor` es de Cobros y sigue en su
 * manifiesto.
 */
export const COLECCIONES_CERRADAS_DEL_CORE = {
  raiz: ['topesDeBusqueda', 'topesDeTurno', 'topesDeMedios'],
  // `campanasSalientes` (+ `destinatarios`): la cola propia de la campaña saliente del chat (PR-C, 27/11/2026). Solo el servidor.
  // `versionesAsistente`: las versiones de los datos del asistente en vivo (`central/asistente/datosAsistente.ts`).
  tenant: ['salida', 'cuposDeMedios', 'mediosEnviados', 'bajas', 'campanasSalientes', 'campanasSalientes/destinatarios', 'versionesAsistente'],
} as const;

/**
 * DOCUMENTOS DE `enlaces/` QUE SOLO ESCRIBE EL SERVIDOR Y SOLO LEE EL ADMIN DEL COMERCIO (03/11/2026).
 *
 * Documentos de `tenants/{t}/enlaces/{documento}`, FUERA de `config/`: la lectura de `config/` es de todo miembro y
 * una consulta de colección no puede excluir un documento. Aquí solo los lee `esAdmin` del mismo comercio y nadie los
 * escribe desde un cliente (los fija NovuChat con el Admin SDK). `registro.test.ts` exige el `match` con
 * `documento == '<nombre>' && esAdmin(tenantId)` para leer, la escritura cerrada y su prueba negativa en
 * `crm-reglas.test.ts`.
 *
 * `minicrm`: la URL de la hoja del miniCRM; la escribe NovuChat con `scripts/plataforma/crm-enlace.mjs` y la
 * Consola la muestra como el botón «Abrir miniCRM» del Tablero.
 */
export const DOCUMENTOS_DE_ENLACES_SOLO_SERVIDOR = {
  minicrm: { modulo: 'crm', campos: ['enlaceHoja'], lectura: 'admin' },
  // Manuales de uso (10/11/2026): el del operador lo lee toda persona del comercio; el del admin, solo el admin.
  'manual-operador': { modulo: 'crm', campos: ['enlace'], lectura: 'persona' },
  'manual-admin': { modulo: 'crm', campos: ['enlace'], lectura: 'admin' },
  // «Abrir CRM» (28/12/2026): solo el interruptor. Nunca una dirección, una clave ni el portal.
  'crm-externo': { modulo: 'crm-externo', campos: ['accesoConsola'], lectura: 'admin' },
} as const;

/**
 * DOCUMENTOS DE `config/` DEL CORE QUE SOLO ESCRIBE EL SERVIDOR (12/11/2026, «respuesta coherente», PR B / P2).
 *
 * `config/respuestaLibre`: el dato por tenant de la respuesta libre del asistente (acuse, texto de seguimiento, texto de
 * rechazo, textos de humor y de queja; el modelo solo clasifica la intención). `activo` es false por defecto: sin el documento, o con `activo` distinto de
 * `true`, `configuracionFlujo` no entrega nada y la respuesta queda idéntica a la de siempre. Lo escribe NovuChat con
 * `scripts/plataforma/respuesta-libre.mjs`; la consola no lo edita. Lo lee todo miembro por la regla general de `config/`,
 * pero NINGUNA rama de create, update o delete de `firestore.rules` lo nombra: queda cerrado por omisión, y
 * `registro.test.ts` y `respuesta-libre-reglas.test.ts` lo prueban. Costo: 0 mensajes; +1 lectura por turno de ingesta.
 */
export const DOCUMENTOS_DE_CONFIG_DEL_CORE_SOLO_SERVIDOR = {
  respuestaLibre: {
    camposDelServidor: ['activo', 'acuse', 'textoSeguimiento', 'textoRechazo', 'textoHumor', 'textoQueja'],
  },
  /**
   * `config/campanaSaliente` (PR-C, 27/11/2026): los topes de la campaña saliente del chat (por tanda, por día, por reclamo,
   * ventana, umbrales de pausa). Dependen de la calidad del número, no de lo que se vende: por eso viven en Core y no en el plan.
   * Lo escribe NovuChat con `scripts/plataforma/campana-saliente-config.mjs`; sin el documento, o ilegible, la campaña no sale.
   * `telefonosDePrueba` (lista opcional, hasta 5) también la lee el servidor (`leerTelefonosDePrueba`) para la excepción de la prueba.
   */
  campanaSaliente: {
    camposDelServidor: ['porTanda', 'porDia', 'porReclamo', 'ventanaDias', 'pausaErroresPct', 'pausaMinimoEnviados', 'pausaNoPct', 'telefonosDePrueba'],
  },
} as const;

export const esModulo = (v: unknown): v is IdModulo =>
  typeof v === 'string' && (IDS_MODULOS as readonly string[]).includes(v);

export function manifiestoDe(m: IdModulo): Manifiesto {
  const encontrado = (REGISTRO as readonly Manifiesto[]).find((x) => x.modulo === m);
  if (!encontrado) throw new Error(`Módulo sin manifiesto: ${m}`);
  return encontrado;
}

/**
 * LOS FLUJOS DE UN NÚMERO (antes llamada «puente de flujos»). H2b-cierre: dejó de ser
 * un puente de la ficha. `tenants.modulos` es la ÚNICA fuente de qué módulos
 * tiene un comercio; esta tabla ya no se consulta para deducirlos de
 * `tenants.flujos`. Queda porque `rutasWhatsApp/{numero}.flujo` sigue
 * existiendo: dice qué guion corre ese número, y de ahí salen el documento
 * `/config/<flujo>`, los módulos que ese número ejecuta (`ganchosDelTurno`) y
 * los módulos que se SIEMBRAN en el alta de un comercio (`modulosDeAlta`).
 *
 * Los tres flujos de hoy, expresados como módulos. La prueba comprueba que las
 * pestañas de cada flujo son la unión de las de sus módulos, que cada
 * documento propio lo exige la capacidad del flujo, etc.
 *
 * `nombre` es el nombre visible del flujo (insignias del Tablero);
 * `catalogo` es la etiqueta de la pestaña de catálogo; `capacidadEnReglas`, la
 * función de `firestore.rules` que hoy abre ese flujo.
 */
export const FLUJOS_DE_RUTA = {
  agendamiento: {
    nombre: 'Reservas y citas',
    modulos: ['productos', 'cobros', 'agenda'],
    documento: 'agendamiento',
    catalogo: 'Servicios',
    capacidadEnReglas: 'tieneAgenda',
  },
  venta: {
    nombre: 'Pedidos y cobro',
    modulos: ['productos', 'cobros', 'inventario', 'pedidos', 'catalogo-web'],
    documento: 'venta',
    catalogo: 'Productos',
    capacidadEnReglas: 'tieneCobro',
  },
  onboarding: {
    nombre: 'Captación de clientes',
    modulos: ['productos', 'captacion'],
    documento: 'onboarding',
    catalogo: 'Catálogo',
    capacidadEnReglas: 'tieneOnboarding',
  },
} as const satisfies Record<string, {
  readonly nombre: string;
  readonly modulos: readonly IdModulo[];
  readonly documento: string;
  readonly catalogo: string;
  readonly capacidadEnReglas: string;
}>;

/**
 * Módulos que hoy tiene TODO comercio, sin importar sus flujos: la consola los
 * pinta fuera de `flujos.ts` y las reglas no les exigen capacidad. Con
 * `tenants.modulos`, Productos queda en todo plan y Campañas se apaga con
 * límite 0 (`Analisis/41` §3.2).
 */
export const MODULOS_COMUNES_HOY = ['productos', 'campanas'] as const satisfies readonly IdModulo[];

// ============================================================================
// DERIVACIONES (H2b-1): lo que las copias de la lista de flujos calculan hoy,
// calculado una sola vez desde el registro. Los consumidores se enchufan en
// otros PR. Sin `import`: ver la cabecera.
// ============================================================================

export type IdFlujo = keyof typeof FLUJOS_DE_RUTA;
export const IDS_FLUJOS = Object.keys(FLUJOS_DE_RUTA) as readonly IdFlujo[];
export const esFlujo = (v: unknown): v is IdFlujo =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(FLUJOS_DE_RUTA, v);
export const documentoDeFlujo = (f: unknown): string | null => (esFlujo(f) ? FLUJOS_DE_RUTA[f].documento : null);

/** Lo que de una ficha de `tenants/{id}` importa para las capacidades. */
export interface FichaConCapacidades {
  readonly modulos?: unknown;
  readonly flujos?: unknown;
  readonly vertical?: unknown;
}

/**
 * LEGADO, solo para informes y scripts de migración: ninguna decisión de
 * acceso ni de turno lee ya `flujos` (H2b-cierre). Los flujos de una ficha: manda la lista `flujos`; con la clave ausente,
 * `[vertical]`; con cualquier otra cosa (null, cadena, objeto), ninguno (falla
 * cerrado, como las reglas, que no abren nada con un `flujos` que no es lista).
 * Este código filtra desconocidos y repetidos: las reglas no filtran nada y
 * `flujosDe` de la consola no quita repetidos.
 */
export function flujosDeFicha(ficha: FichaConCapacidades | null | undefined): IdFlujo[] {
  if (!ficha) return [];
  const propia = (clave: string) => Object.prototype.hasOwnProperty.call(ficha, clave);
  const crudos: unknown[] = !propia('flujos') || ficha.flujos === undefined
    ? [ficha.vertical]
    : Array.isArray(ficha.flujos) ? ficha.flujos : [];
  const salida: IdFlujo[] = [];
  for (const f of crudos) if (esFlujo(f) && !salida.includes(f)) salida.push(f);
  return salida;
}

/** Unión de los módulos de los flujos y los comunes, en el orden de `IDS_MODULOS`. */
export function modulosDeFlujos(flujos: readonly IdFlujo[]): IdModulo[] {
  const activos = new Set<string>(MODULOS_COMUNES_HOY);
  for (const f of flujos) for (const m of FLUJOS_DE_RUTA[f].modulos) activos.add(m);
  return IDS_MODULOS.filter((m) => activos.has(m));
}

/**
 * Módulos que NO llegan solos a un comercio, ni al darlo de alta ni al asignarle un número: su pantalla está
 * hecha para quien opera la plataforma (rubros y planes que ella vende), no para sus clientes (Andres, 31/12/2026).
 * Se encienden a mano con `aplicar-modulos-tenant.mjs --modulos`, que los niega a cualquier otro comercio
 * (`--revertir` sí restaura lo que un comercio ya tenía: la marcha atrás es fiel al respaldo).
 */
export const MODULOS_RESERVADOS: readonly IdModulo[] = ['captacion'];

/** Los módulos con que NACE un comercio, o que se le suman al darle un flujo: los del flujo sin los reservados. */
export const modulosDeAlta = (flujos: readonly IdFlujo[]): IdModulo[] =>
  modulosDeFlujos(flujos).filter((m) => !MODULOS_RESERVADOS.includes(m));

/**
 * LOS MÓDULOS DE UNA FICHA (H2b-cierre): solo manda la lista `modulos`,
 * filtrada y en el orden de `IDS_MODULOS`. Falla cerrado, igual que las
 * reglas: una ficha sin lista (ausente, null, cadena, mapa) NO tiene ningún
 * módulo, ni los comunes; `flujos` y `vertical` no se miran.
 * Contrato: null/undefined → []; `{}` → []; `modulos: []` → [].
 */
export function modulosDeFicha(ficha: FichaConCapacidades | null | undefined): IdModulo[] {
  // Propiedad PROPIA: una heredada (prototipo) no cuenta.
  if (!ficha || !Object.prototype.hasOwnProperty.call(ficha, 'modulos') || !Array.isArray(ficha.modulos)) return [];
  const lista: unknown[] = ficha.modulos;
  return IDS_MODULOS.filter((m) => lista.includes(m));
}

export const tieneModulo = (ficha: FichaConCapacidades | null | undefined, m: IdModulo): boolean =>
  modulosDeFicha(ficha).includes(m);

/** Pestañas de los módulos encendidos que no son comunes hoy, por `orden`. */
export function pestanasDe(modulos: readonly IdModulo[]): Pestana[] {
  return modulos
    .filter((m) => !(MODULOS_COMUNES_HOY as readonly string[]).includes(m))
    .flatMap((m) => manifiestoDe(m).pestanas.map(({ rolesConModulo, ...p }) => ({
      ...p,
      roles: [...p.roles, ...(rolesConModulo !== undefined && modulos.includes(rolesConModulo.modulo) ? rolesConModulo.roles : [])],
    })))
    .sort((a, b) => a.orden - b.orden);
}

/** «Servicios» (agenda sin pedidos ni captación), «Productos» (pedidos sin agenda ni captación) o «Catálogo». */
export function etiquetaDeCatalogo(modulos: readonly IdModulo[]): string {
  const hay = (m: IdModulo) => modulos.includes(m);
  if (hay('captacion')) return 'Catálogo';
  if (hay('agenda') && !hay('pedidos')) return 'Servicios';
  if (hay('pedidos') && !hay('agenda')) return 'Productos';
  return 'Catálogo';
}

/**
 * El documento de `/config` donde vive el QR de un comercio, según sus módulos:
 * sin `cobros`, `null`; con `pedidos`, `venta` (gana); con `agenda`,
 * `agendamiento`; si no, `null`. Equivale a `documentoQueCobra` de
 * `modulos/cobros/cobro.ts` sobre los flujos del puente.
 *
 * DIFERENCIA CONOCIDA: con `flujos` que NO es lista (p. ej.
 * `{flujos: 'venta', vertical: 'agendamiento'}`) este registro da `null`
 * (`flujosDeFicha` falla cerrado) y `documentoQueCobra` de `cobro.ts` da
 * `'agendamiento'` (cae a `vertical`). El PR que reemplace `documentoQueCobra`
 * (H2b-4a) debe declararlo y probarlo.
 */
export function documentoDeCobro(modulos: readonly IdModulo[]): 'venta' | 'agendamiento' | null {
  if (!modulos.includes('cobros')) return null;
  if (modulos.includes('pedidos')) return 'venta';
  if (modulos.includes('agenda')) return 'agendamiento';
  return null;
}
