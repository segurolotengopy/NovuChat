/**
 * CRM EXTERNO: el envío firmado, compartido por el emisor (`emisor.ts`) y el lector de la planilla (`replicar.ts`).
 *
 * LA DIRECCIÓN SE VALIDA AL CONECTAR: `crearFetchFijado` abre la conexión con un `lookup` propio que resuelve, juzga
 * TODAS las direcciones y solo entonces las entrega al socket. No hay una segunda resolución entre la validación y la
 * conexión (cambio de respuesta del DNS). Sin redirecciones, cuerpo de la respuesta acotado y sin errores crudos.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import type { RequestOptions } from 'node:https';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { BlockList, isIP } from 'node:net';
import { esDestinoPublico } from '../../central/servicios/pedidoSeguro.js';
import {
  RE_KEY_ID, RUTA_WEBHOOK, TIEMPO_MAXIMO_MS, cabecerasCrm, firmarCrm, urlBaseValida,
} from './contrato.js';
import { COMERCIO_EXCLUIDO } from './planilla.js';

export const TOPE_CUERPO = 4096;
export const ESPERA_ENTRE_ENVIOS_MS = 400;

/** Rangos reservados que `esDestinoPublico` no cubre (documentación, pruebas de rendimiento, túneles, discardado). */
const RESERVADOS = new BlockList();
for (const [red, bits] of [['192.0.2.0', 24], ['192.88.99.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24]] as const) {
  RESERVADOS.addSubnet(red, bits, 'ipv4');
}
for (const [red, bits] of [['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['3fff::', 20], ['5f00::', 16], ['64:ff9b:1::', 48], ['fec0::', 10]] as const) {
  RESERVADOS.addSubnet(red, bits, 'ipv6');
}

export function esDestinoDelCrm(ip: string): boolean {
  const v = isIP(ip);
  return v !== 0 && esDestinoPublico(ip) && !RESERVADOS.check(ip, v === 4 ? 'ipv4' : 'ipv6');
}

export const resolverDnsReal = async (host: string): Promise<string[]> => (await lookup(host, { all: true })).map((d) => d.address);

const destinoPrivado = (): Error => Object.assign(new Error('destino_privado'), { name: 'DestinoPrivado' });
/** El nombre no resolvió: es pasajero, no una dirección prohibida. */
const dnsSinRespuesta = (): Error => Object.assign(new Error('dns_sin_respuesta'), { name: 'DnsSinRespuesta' });

type Pedir = (url: URL, opciones: RequestOptions, alResponder: (r: IncomingMessage) => void) => ClientRequest;

/** Un `fetch` mínimo (POST, sin redirecciones) que valida la dirección a la que REALMENTE se conecta. */
export function crearFetchFijado(resolverDns: (host: string) => Promise<string[]> = resolverDnsReal, pedir: Pedir = request): typeof fetch {
  return ((entrada: string | URL, init: RequestInit = {}) => new Promise<Response>((listo, fallo) => {
    const url = new URL(String(entrada));
    if (url.protocol !== 'https:' || isIP(url.hostname.replace(/^\[|\]$/g, ''))) { fallo(destinoPrivado()); return; }
    const opciones: RequestOptions = {
      method: init.method ?? 'GET',
      headers: init.headers as Record<string, string>,
      agent: false, // una conexión nueva por envío: nunca se reutiliza una sin volver a validar
      ...(init.signal ? { signal: init.signal } : {}),
      lookup: ((host: string, o: { all?: boolean }, cb: (e: Error | null, a?: unknown, f?: number) => void) => {
        resolverDns(host).then((ips) => {
          if (ips.length === 0) { cb(dnsSinRespuesta()); return; }
          if (!ips.every(esDestinoDelCrm)) { cb(destinoPrivado()); return; }
          if (o.all) cb(null, ips.map((address) => ({ address, family: isIP(address) })));
          else cb(null, ips[0], isIP(ips[0]!));
        }, () => cb(dnsSinRespuesta()));
      }) as unknown as NonNullable<RequestOptions['lookup']>,
    };
    const pedido = pedir(url, opciones, (r) => {
      const partes: Buffer[] = [];
      let total = 0;
      let dado = false;
      const entregar = (): void => {
        if (dado) return;
        dado = true;
        const status = r.statusCode ?? 502;
        const sinCuerpo = status === 204 || status === 205 || status === 304;
        listo(new Response(sinCuerpo ? null : Buffer.concat(partes).toString('utf8'), { status: status >= 200 && status <= 599 ? status : 502 }));
        r.destroy();
      };
      r.on('data', (b: Buffer) => {
        const trozo = b.subarray(0, TOPE_CUERPO - total);
        partes.push(trozo);
        total += trozo.length;
        if (total >= TOPE_CUERPO) entregar();
      });
      r.on('end', entregar);
      r.on('error', entregar);
    });
    pedido.on('error', fallo);
    pedido.end(typeof init.body === 'string' ? init.body : undefined);
  })) as typeof fetch;
}

export interface DepsDestino {
  db: Firestore;
  resolverDns: (host: string) => Promise<string[]>;
  secretoDe: (keyId: string) => string | null;
}

export type Destino =
  | { ok: true; base: string; keyId: string; secreto: string; excluidos: Set<string>; retiroActivo: boolean }
  | { ok: false; estado: 'sin_destino' | 'clave_ajena' | 'sin_secreto' | 'rechazado' | 'dns_sin_respuesta'; motivo?: string };

/** Destino del comercio: su documento, la clave que es SUYA, la dirección, el DNS y el secreto de SU `keyId`. */
export async function destinoDelComercio(d: DepsDestino, tenantId: string): Promise<Destino> {
  if (COMERCIO_EXCLUIDO.test(tenantId)) return { ok: false, estado: 'sin_destino', motivo: 'comercio_excluido' };
  const destino = (await d.db.doc(`tenants/${tenantId}/crmExterno/destino`).get()).data();
  const keyId = destino?.['keyId'];
  if (!destino || destino['activo'] !== true || typeof keyId !== 'string' || !RE_KEY_ID.test(keyId)) {
    return { ok: false, estado: 'sin_destino' };
  }

  const clave = (await d.db.doc(`crmClaves/${keyId}`).get()).data();
  if (!clave || clave['tenantId'] !== tenantId) return { ok: false, estado: 'clave_ajena' };

  const plataforma = (await d.db.doc('plataforma/crmExterno').get()).data();
  const url = urlBaseValida(plataforma?.['urlBase']);
  if (!url.ok) return { ok: false, estado: 'sin_destino' };

  let ips: string[];
  try { ips = await d.resolverDns(url.host); } catch { ips = []; }
  if (ips.length === 0) return { ok: false, estado: 'dns_sin_respuesta' };
  if (!ips.every(esDestinoDelCrm)) return { ok: false, estado: 'rechazado', motivo: 'destino_privado' };

  const secreto = d.secretoDe(keyId);
  if (secreto === null) return { ok: false, estado: 'sin_secreto' };

  const lista: unknown = destino['telefonosExcluidos'];
  const excluidos = new Set((Array.isArray(lista) ? lista : []).map((t) => String(t).replace(/\D/g, '')).filter((t) => t !== ''));
  return { ok: true, base: url.base, keyId, secreto, excluidos, retiroActivo: plataforma?.['retiroActivo'] === true };
}

/** Lee como máximo `tope` bytes del cuerpo; el resto no se descarga. */
async function leerHasta(r: Response, tope: number): Promise<string> {
  if (!r.body) return '';
  const lector = r.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < tope) {
      const { done, value } = await lector.read();
      if (done || !value) break;
      partes.push(value.subarray(0, tope - total));
      total += Math.min(value.length, tope - total);
    }
  } catch { /* un cuerpo ilegible se trata como vacío */ } finally {
    await lector.cancel().catch(() => {});
  }
  return Buffer.concat(partes).toString('utf8');
}

export type Envio = { status: number; texto: string } | { codigo: string };

export async function enviarFirmado(
  pedir: typeof fetch, destino: { base: string; keyId: string; secreto: string }, raw: string, ahoraMs: number,
): Promise<Envio> {
  const ts = String(Math.floor(ahoraMs / 1000));
  try {
    const r = await pedir(destino.base + RUTA_WEBHOOK, {
      method: 'POST',
      body: raw,
      headers: cabecerasCrm(destino.keyId, ts, firmarCrm(destino.secreto, ts, raw)),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    });
    return { status: r.status, texto: await leerHasta(r, TOPE_CUERPO) };
  } catch (e) {
    // No se devuelve el error crudo (podría llevar la dirección o los datos): solo un código fijo.
    return { codigo: String((e as { name?: unknown })?.name ?? 'error_de_red').replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) || 'error_de_red' };
  }
}
