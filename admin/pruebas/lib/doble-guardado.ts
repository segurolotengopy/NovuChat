/**
 * EL DOBLE DEL GUARDADO DE MEDIOS: el servidor `guardarMedio` (contrato M1↔M2 del 29/10/2026, §1 y §2, con el contrato v2 «guardar y descargar TODO» del
 * 30/10) y la descarga PROPIA de Meta de la rama común (`Flujos/src/core/sin-agente/guardado.mjs`). Se prueba contra el CONTRATO, no contra el
 * código de M1. Contrato v2: ya no hay modo Anotar (todo medio se guarda con sus bytes); `429` trae `cupo_diario_lleno` o `cupo_telefono_lleno`.
 * Por omisión responde como un comercio con la bandera APAGADA (`409 guardado_apagado`): es el estado por defecto (decisión de Andres) y deja a
 * todas las suites de cada flujo como estaban, sin un mensaje de más. Una prueba cambia la respuesta con `respuesta` (un código y un cuerpo, o una
 * función por llamada), el tamaño que informa Meta con `bytes`, o hace caer la red con `'lanza'`. `llamadas` junta lo que el flujo mandó.
 */
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Doble, LlamadaDoble } from './n8n-de-mentira';
import type { J } from './flujo';

export interface RespuestaDelServidor { statusCode: number; body: J | string }
export interface OpcionesDelGuardado {
  /** Lo que contesta `guardarMedio` («Guardar medio» y «Reintentar el guardado»). */
  respuesta?: RespuestaDelServidor | 'lanza' | ((ll: LlamadaDoble) => RespuestaDelServidor | 'lanza');
  /** El tamaño que informa Meta en `GET /{media-id}` de la rama del guardado. */
  bytes?: number;
  /** El mime que informa Meta (por omisión, image/jpeg). */
  mime?: string;
  /** La URL que devuelve Meta (por omisión, la de su CDN). */
  url?: string;
  /** Lo que contesta Meta al aviso de falla. */
  aviso?: 'acepta' | 'error' | 'lanza';
}
export interface RegistroDelGuardado {
  guardar: LlamadaDoble[];
  obtener: LlamadaDoble[];
  descargar: LlamadaDoble[];
  avisos: LlamadaDoble[];
  /** Las llamadas de «Reintentar el guardado» (el único reintento ante un 5xx). */
  reintentos: LlamadaDoble[];
  /** Las llamadas que LLEGARON a `guardarMedio` (las de «Guardar medio» y «Reintentar el guardado» con binario). */
  servidor: LlamadaDoble[];
  /** La rama del guardado de la imagen SALIENTE del asistente (plan del 16/11/2026): una lista por nodo de red. NO suman a `servidor` (que es el del medio ENTRANTE). */
  salienteEnlace: LlamadaDoble[];
  salientePedir: LlamadaDoble[];
  salienteBajar: LlamadaDoble[];
  salienteGuardar: LlamadaDoble[];
}

export const APAGADO: RespuestaDelServidor = { statusCode: 409, body: { error: 'guardado_apagado' } };

/** Los dobles de los cinco nodos de red de la rama, y el registro de llamadas. */
export function doblesDelGuardado(o: OpcionesDelGuardado = {}): { dobles: Record<string, Doble>; llamadas: RegistroDelGuardado } {
  const llamadas: RegistroDelGuardado = { guardar: [], obtener: [], descargar: [], avisos: [], reintentos: [], servidor: [], salienteEnlace: [], salientePedir: [], salienteBajar: [], salienteGuardar: [] };
  const respuestaDelServidor = (ll: LlamadaDoble): J => {
    const r = typeof o.respuesta === 'function' ? o.respuesta(ll) : (o.respuesta ?? APAGADO);
    if (r === 'lanza') throw new Error('fetch failed: guardarMedio no responde');
    return { statusCode: r.statusCode, headers: {}, body: r.body };
  };
  const servidor = (ll: LlamadaDoble): J => {
    llamadas.servidor.push(ll);
    return respuestaDelServidor(ll);
  };
  const dobles: Record<string, Doble> = {
    'Guardar medio': (ll) => {
      llamadas.guardar.push(ll);
      // Como en n8n: si la descarga falló, el ítem no trae el binario `data` y el nodo falla ANTES de llamar al servidor.
      if (ll.item && ll.item['error'] !== undefined) throw new Error('This operation expects the node\'s input data to contain a binary file \'data\'');
      return servidor(ll);
    },
    'Reintentar el guardado': (ll) => {
      llamadas.reintentos.push(ll);
      return servidor(ll);
    },
    'Pedir el medio a Meta (guardado)': (ll) => {
      llamadas.obtener.push(ll);
      return { id: 'm', url: o.url ?? 'https://lookaside.fbsbx.com/whatsapp_business/attachments/guardado-1', mime_type: o.mime ?? 'image/jpeg', file_size: o.bytes ?? 200_000 };
    },
    'Descargar medio (guardado)': (ll) => {
      llamadas.descargar.push(ll);
      // El nodo real falla con una URL vacía (la rama no baja un medio demasiado grande): el doble hace lo mismo.
      if (!ll.url) throw new Error('Invalid URL');
      return { descargado: true };
    },
    // LA RAMA DEL GUARDADO DE LA IMAGEN SALIENTE (`guardado-saliente.mjs`): por omisión responde como un comercio con la bandera APAGADA, igual que la del entrante.
    'Descargar enlace (guardado saliente)': (ll) => {
      llamadas.salienteEnlace.push(ll);
      if (!ll.url) throw new Error('Invalid URL');
      return { descargado: true };
    },
    'Pedir imagen a Meta (guardado saliente)': (ll) => {
      llamadas.salientePedir.push(ll);
      return { id: 'm', url: o.url ?? 'https://lookaside.fbsbx.com/whatsapp_business/attachments/saliente-1', mime_type: o.mime ?? 'image/png', file_size: o.bytes ?? 200_000 };
    },
    'Descargar imagen de Meta (guardado saliente)': (ll) => {
      llamadas.salienteBajar.push(ll);
      if (!ll.url) throw new Error('Invalid URL');
      return { descargado: true };
    },
    'Guardar imagen enviada': (ll) => {
      llamadas.salienteGuardar.push(ll);
      if (ll.item && ll.item['error'] !== undefined) throw new Error('This operation expects the node\'s input data to contain a binary file \'data\'');
      return respuestaDelServidor(ll);
    },
    'Avisar falla del guardado': (ll) => {
      llamadas.avisos.push(ll);
      if (o.aviso === 'lanza') throw new Error('fetch failed: red caída');
      // Sin `onError` en el nodo, un rechazo de Meta (4xx) es un error de n8n: el doble lanza igual.
      if (o.aviso === 'error') throw new Error('(#131047) Re-engagement message');
      return { messaging_product: 'whatsapp', messages: [{ id: `wamid.GM${ll.n}` }] };
    },
  };
  return { dobles, llamadas };
}

/**
 * Para las pruebas que corren un `construir.mjs` sobre una COPIA en un temporal (`<raiz>/Flujos/experimental/<flujo>`): el guardado es un módulo
 * común que el constructor INCLUYE (no copia), así que la copia necesita también el armado (`src/core/sin-agente/guardado.mjs`) y el código de
 * los nodos (`Flujos/src/core/medios/guardado-*.js`), en las mismas rutas relativas.
 */
const FLUJOS_REALES = join(dirname(fileURLToPath(import.meta.url)), '../../../Flujos');
export function copiarModulosComunesAlTemporal(raiz: string): void {
  // `guardado.mjs` importa `envio.mjs` (las piezas del canal «rele»), y este lee `src/core/rele/*.js`: van también.
  for (const rel of ['src/core/sin-agente/avisos.js', 'src/core/sin-agente/guardado.mjs', 'src/core/sin-agente/guardado-saliente.mjs', 'src/core/sin-agente/expresiones.mjs', 'src/core/sin-agente/envio.mjs', 'src/core/sin-agente/sesion.js', 'src/core/rele/codigos.js', 'src/core/rele/decidir-envio.js', 'src/core/medios/guardado-saliente-preparar.js', 'src/core/medios/guardado-preparar.js', 'src/core/medios/guardado-cupo.js','src/core/medios/guardado-resultado.js', 'src/core/medios/guardado-reintento.js', 'src/modulos/pedidos/qr-del-pedido.js', 'src/modulos/pedidos/franja-solo-delivery.js', 'src/modulos/agenda/cancelar-reserva-enviada.js',
    // el miniCRM de Q'Taco (`construir-crm.mjs` y los paquetes del módulo `crm`)
    'src/modulos/crm/construir-crm.mjs', 'src/modulos/crm/crm.js', 'src/modulos/crm/adaptador-senales.js', 'src/modulos/crm/nodo-prospecto.js', 'src/modulos/crm/nodo-decidir-fila.js', 'src/core/medios/anuncio-por-titular.js',
    // la respuesta coherente de Q'Taco (`+coherente`): la pieza `rc*` (ya no usa el filtro común)
    'src/core/conversacion/respuesta-coherente.js',
    // el indicador de escritura (21/11/2026): lo incluyen todos los constructores de flujos con agente
    'src/core/indicador/indicador-escritura.mjs',
    // la UX común de Q'Taco (`+baja` y `+texto`): la baja por texto, la identidad «con IA» y los párrafos
    'src/core/conversacion/baja.js', 'src/core/texto/identidad.js', 'src/core/texto/parrafos.js',
    // el catálogo común de Q'Taco (`+catalogo`, 28/11/2026): los constructores de mensajes y las piezas de lista, intención y botón del catálogo
    'src/core/sin-agente/mensajes.js', 'src/modulos/productos/lista-de-catalogo.js', 'src/modulos/productos/intencion-de-catalogo.js', 'src/modulos/catalogo-web/boton-del-catalogo.js',
    // la palabra tolerante a erratas (`+catalogo`, 29/11/2026): «orchata» es Horchata
    'src/modulos/productos/palabra-tolerante.js',
    // B4 (08/12/2026): los cuatro nodos de venta mínima que son variantes declaradas de core (`sin-agente/venta-minima/`)
    'src/core/sin-agente/venta-minima/config-del-negocio.js', 'src/core/sin-agente/venta-minima/uso-extendido.js', 'src/core/sin-agente/venta-minima/comercio-no-operativo.js', 'src/core/sin-agente/venta-minima/carga-de-entrada.js']) {
    const destino = join(raiz, 'Flujos', rel);
    mkdirSync(dirname(destino), { recursive: true });
    cpSync(join(FLUJOS_REALES, rel), destino);
  }
}
