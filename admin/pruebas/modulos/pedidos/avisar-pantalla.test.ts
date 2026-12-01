/**
 * LA PANTALLA DE «AVISAR AL CLIENTE» (B5, D4). Pura: lo que la pantalla decide, sin React.
 * El servidor vuelve a negar todo (`avisar-al-cliente.test.ts`); esto solo evita mostrar de más y repetir un aviso ya hecho.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  avisoDeAgotadoHecho, avisoDeAnulacionHecho, leerErrorDeAviso, leerRespuestaDeAviso, puedeAvisarAgotado, puedeAvisarAnulacion,
  TEXTO_AVISO_EN_COLA, TEXTO_AVISO_NO_SALIO, textoDelEstadoDelAviso,
} from '../../../web/src/modulos/pedidos/avisos.ts';

const aqui = dirname(fileURLToPath(import.meta.url));
const PANTALLA = readFileSync(join(aqui, '..', '..', '..', 'web', 'src', 'modulos', 'pedidos', 'Pedidos.tsx'), 'utf8');
const CODIGO = PANTALLA.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const ts = (ms: number) => ({ toMillis: () => ms });
const T0 = Date.UTC(2026, 10, 30, 15, 0, 0);
const conRechazo = (extra: Record<string, unknown> = {}) => ({
  catalogo: 'externo', estado: 'recibido', ultimoRechazo: { en: ts(T0), motivo: 'stock_insuficiente', faltantes: [] }, ...extra,
});
const anulado = (extra: Record<string, unknown> = {}) => ({ catalogo: 'externo', estado: 'anulado', ...extra });

describe('B5: «Avisar al cliente» junto a un rechazo por stock', () => {
  it('aparece para el administrador y el operador con un rechazo por stock sin avisar', () => {
    expect(puedeAvisarAgotado(conRechazo(), 'admin')).toBe(true);
    expect(puedeAvisarAgotado(conRechazo(), 'oper')).toBe(true);
  });
  it('NIEGA: sin rechazo, con otro motivo, con otro estado o catálogo: no hay botón', () => {
    for (const p of [
      { catalogo: 'externo', estado: 'recibido' },
      conRechazo({ ultimoRechazo: { en: ts(T0), motivo: 'inventario_rechazo' } }),
      conRechazo({ ultimoRechazo: { en: ts(T0), motivo: 'pedido_anulado' } }),
      conRechazo({ ultimoRechazo: 'stock_insuficiente' }), conRechazo({ ultimoRechazo: null }),
      conRechazo({ estado: 'confirmado' }), conRechazo({ estado: 'anulado' }), conRechazo({ estado: 'confirmando' }),
      conRechazo({ catalogo: 'propio' }), conRechazo({ catalogo: undefined }), {},
    ]) expect(puedeAvisarAgotado(p, 'admin')).toBe(false);
  });
  it('NIEGA: sin rol, soporte, ingesta o un rol inventado: no hay botón', () => {
    for (const rol of [null, undefined, '', 'ingesta', 'propietario', 'soporte', 'ADMIN']) expect(puedeAvisarAgotado(conRechazo(), rol)).toBe(false);
  });
  it('NIEGA: un aviso ya hecho para ESTE rechazo no se puede repetir; uno hecho para un rechazo VIEJO sí deja avisar el nuevo', () => {
    const hecho = conRechazo({ avisoAgotado: { en: ts(T0 + 1000), mensajeId: 'aviso-agotado-ped-1' } });
    expect(puedeAvisarAgotado(hecho, 'admin')).toBe(false);
    expect(avisoDeAgotadoHecho(hecho)).toBe('aviso-agotado-ped-1');
    const nuevoRechazo = conRechazo({ ultimoRechazo: { en: ts(T0 + 60_000), motivo: 'stock_insuficiente' }, avisoAgotado: { en: ts(T0 + 1000), mensajeId: 'aviso-agotado-ped-1' } });
    expect(puedeAvisarAgotado(nuevoRechazo, 'admin')).toBe(true);
    expect(avisoDeAgotadoHecho(nuevoRechazo)).toBeNull();
  });
  it('NIEGA: una marca con forma rara no cuenta como aviso hecho ni revienta', () => {
    for (const avisoAgotado of [null, 'x', 7, [], {}, { en: ts(T0 + 1) }, { mensajeId: 'a' }, { en: 'ayer', mensajeId: 'a' }, { en: ts(T0 + 1), mensajeId: 3 }]) {
      expect(avisoDeAgotadoHecho(conRechazo({ avisoAgotado }))).toBeNull();
    }
  });
});

describe('D4: «Avisar al cliente» tras anular', () => {
  it('aparece solo en un pedido externo anulado, para admin u operador, y una sola vez', () => {
    expect(puedeAvisarAnulacion(anulado(), 'admin')).toBe(true);
    expect(puedeAvisarAnulacion(anulado(), 'oper')).toBe(true);
  });
  it('NIEGA: en otros estados, catálogos o roles, o con el aviso ya hecho', () => {
    for (const estado of ['recibido', 'confirmado', 'confirmando', 'anulando', 'cancelado', 'reemplazado', undefined]) {
      expect(puedeAvisarAnulacion(anulado({ estado }), 'admin')).toBe(false);
    }
    for (const catalogo of ['propio', undefined]) expect(puedeAvisarAnulacion(anulado({ catalogo }), 'admin')).toBe(false);
    for (const rol of [null, undefined, '', 'ingesta', 'propietario']) expect(puedeAvisarAnulacion(anulado(), rol)).toBe(false);
    const hecho = anulado({ avisoAnulacion: { en: ts(T0), mensajeId: 'aviso-anulacion-ped-1' } });
    expect(puedeAvisarAnulacion(hecho, 'admin')).toBe(false);
    expect(avisoDeAnulacionHecho(hecho)).toBe('aviso-anulacion-ped-1');
    expect(avisoDeAnulacionHecho(anulado())).toBeNull();
    expect(avisoDeAnulacionHecho({ catalogo: 'externo', estado: 'confirmado', avisoAnulacion: { en: ts(T0), mensajeId: 'x' } })).toBeNull();
  });
});

describe('B5: el resultado que ve el operador', () => {
  it('ok:true queda «en cola»; ok:false muestra el motivo del servidor (p. ej. fuera de ventana)', () => {
    expect(leerRespuestaDeAviso({ ok: true, mensajeId: 'a', yaAvisado: false })).toEqual({ tipo: 'en_cola', mensaje: TEXTO_AVISO_EN_COLA });
    expect(leerRespuestaDeAviso({ ok: false, motivo: 'fuera_de_ventana', mensaje: 'Fuera de la ventana de 24 h: no se puede avisar al cliente.' }))
      .toEqual({ tipo: 'no_salio', mensaje: 'Fuera de la ventana de 24 h: no se puede avisar al cliente.' });
  });
  it('NIEGA: una respuesta rara nunca se muestra como enviada', () => {
    for (const r of [undefined, null, 'ok', 7, [], {}, { ok: 'true' }, { ok: false }, { ok: false, mensaje: 5 }]) {
      expect(leerRespuestaDeAviso(r).tipo).toBe('no_salio');
    }
    expect(leerRespuestaDeAviso({ ok: false }).mensaje).toBe(TEXTO_AVISO_NO_SALIO);
  });
  it('un error de la callable muestra el mensaje del servidor o uno genérico, acotado', () => {
    expect(leerErrorDeAviso({ code: 'functions/failed-precondition', message: 'Este pedido no tiene un rechazo por falta de stock al que avisar.' }))
      .toEqual({ tipo: 'no_salio', mensaje: 'Este pedido no tiene un rechazo por falta de stock al que avisar.' });
    expect(leerErrorDeAviso(null).mensaje).toBe(TEXTO_AVISO_NO_SALIO);
    expect(leerErrorDeAviso({ message: 'x'.repeat(900) }).mensaje).toHaveLength(200);
  });
  it('el estado del mensaje: pendiente, enviado a WhatsApp o no salió; sin documento, «en cola»', () => {
    const ahora = T0;
    expect(textoDelEstadoDelAviso(null, ahora)).toBe(TEXTO_AVISO_EN_COLA);
    expect(textoDelEstadoDelAviso({ estadoEnvio: undefined }, ahora)).toBe(TEXTO_AVISO_EN_COLA);
    expect(textoDelEstadoDelAviso({ estadoEnvio: 'pendiente', ts: ts(ahora - 1000) }, ahora)).toBe('Enviando…');
    expect(textoDelEstadoDelAviso({ estadoEnvio: 'aceptado', ts: ts(ahora - 5000) }, ahora)).toBe('Enviado a WhatsApp');
    expect(textoDelEstadoDelAviso({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado', ts: ts(ahora - 500_000) }, ahora)).toBe('Caducó antes de poder enviarse');
    expect(textoDelEstadoDelAviso({ estadoEnvio: 'rechazado', ts: ts(ahora) }, ahora)).toBe('WhatsApp no lo aceptó: no se envió');
    expect(textoDelEstadoDelAviso({ estadoEnvio: 'pendiente', ts: ts(ahora - 10 * 60_000) }, ahora)).toBe('No se envió a tiempo');
  });
});

describe('B5: la pantalla (lectura del código)', () => {
  it('el botón llama a las dos callables con SOLO {tenantId, pedidoId}: el texto nunca sale del navegador', () => {
    const boton = CODIGO.slice(CODIGO.indexOf('function BotonAvisar'), CODIGO.indexOf('function EstadoDelAviso'));
    expect(boton.length).toBeGreaterThan(200);
    expect(boton).toContain('httpsCallable(funciones, funcion)({ tenantId, pedidoId })');
    expect(boton).not.toMatch(/texto\s*:/);
    expect(CODIGO).toContain('funcion="avisarAgotadoAlCliente"');
    expect(CODIGO).toContain('funcion="avisarAnulacionAlCliente"');
  });
  it('NIEGA: el botón queda deshabilitado mientras corre y rotula «Avisando…»', () => {
    const boton = CODIGO.slice(CODIGO.indexOf('function BotonAvisar'), CODIGO.indexOf('function EstadoDelAviso'));
    expect(boton).toContain('disabled={enviando}');
    expect(boton).toContain("'Avisando…'");
    expect(boton).toContain('setEnviando(true)'); expect(boton).toContain('setEnviando(false)');
  });
  it('el botón solo se monta con `puedeAvisarAgotado` / `puedeAvisarAnulacion`, y el estado con el aviso ya hecho', () => {
    expect(CODIGO).toMatch(/puedeAvisarAgotado\(p, rol\) && <BotonAvisar/);
    expect(CODIGO).toMatch(/puedeAvisarAnulacion\(p, rol\) && <BotonAvisar/);
    expect(CODIGO).toContain('avisoDeAgotadoHecho(p)');
    expect(CODIGO).toContain('avisoDeAnulacionHecho(p)');
  });
  it('el estado se lee del mensaje de la conversación (solo con un id de conversación válido)', () => {
    const estado = CODIGO.slice(CODIGO.indexOf('function EstadoDelAviso'), CODIGO.indexOf('function AvisoDelPedido'));
    expect(estado).toContain("'conversaciones', conversacionId as string, 'mensajes', mensajeId");
    expect(estado).toContain('wa_[0-9]{8,15}');
  });
});
