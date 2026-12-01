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
  puedeReintentarAgotado, puedeReintentarAnulacion, TEXTO_AVISO_EN_COLA, TEXTO_AVISO_NO_SALIO, TEXTO_AVISO_SIN_ESTADO, TOPE_DE_AVISOS,
  textoDelEstadoDelAviso,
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
    expect(leerRespuestaDeAviso({ ok: true, mensajeId: 'a', yaAvisado: false }).tipo).toBe('en_cola');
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
    expect(textoDelEstadoDelAviso(null, ahora)).toBe(TEXTO_AVISO_SIN_ESTADO);
    expect(textoDelEstadoDelAviso({ estadoEnvio: undefined }, ahora)).toBe(TEXTO_AVISO_SIN_ESTADO);
    expect(textoDelEstadoDelAviso({ estadoEnvio: 'pendiente', ts: ts(ahora - 1000) }, ahora)).toBe('Enviando…');
    expect(textoDelEstadoDelAviso({ estadoEnvio: 'aceptado', ts: ts(ahora - 5000) }, ahora)).toBe('Enviado a WhatsApp');
    expect(textoDelEstadoDelAviso({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado', ts: ts(ahora - 500_000) }, ahora)).toBe('Caducó antes de poder enviarse');
    expect(textoDelEstadoDelAviso({ estadoEnvio: 'rechazado', ts: ts(ahora) }, ahora)).toBe('WhatsApp no lo aceptó: no se envió');
    expect(textoDelEstadoDelAviso({ estadoEnvio: 'pendiente', ts: ts(ahora - 10 * 60_000) }, ahora)).toBe('No se envió a tiempo');
  });
});

describe('R3: la pantalla no dice «en cola» de un aviso que ya salió o falló, y el reintento solo se ofrece si no salió', () => {
  const hecho = (mensajeId = 'aviso-agotado-ped-1', extra: Record<string, unknown> = {}) =>
    conRechazo({ avisoAgotado: { en: ts(T0 + 1000), mensajeId }, ...extra });
  const salio = { msg: { estadoEnvio: 'aceptado', ts: ts(T0) } } as const;
  const fallo = { msg: { estadoEnvio: 'rechazado', codigoEnvio: 'caducado', ts: ts(T0) } } as const;
  it('NIEGA: `yaAvisado:true` con el mensaje enviado muestra «Enviado a WhatsApp», no «en cola»', () => {
    const r = leerRespuestaDeAviso({ ok: true, mensajeId: 'a', yaAvisado: true }, salio, T0 + 5000);
    expect(r.tipo).toBe('ya_avisado');
    expect(r.mensaje).toContain('Enviado a WhatsApp');
    expect(r.mensaje).not.toBe(TEXTO_AVISO_EN_COLA);
  });
  it('NIEGA: `yaAvisado:true` con el mensaje caducado muestra que no salió', () => {
    const r = leerRespuestaDeAviso({ ok: true, mensajeId: 'a', yaAvisado: true }, fallo, T0 + 500_000);
    expect(r.mensaje).toContain('Caducó antes de poder enviarse');
    expect(r.mensaje).not.toContain('en cola');
  });
  it('NIEGA: si la lectura del estado falla (o no se hizo), «No se pudo leer el estado del aviso», nunca «en cola»', () => {
    for (const estado of [undefined, 'no_leido' as const]) {
      for (const r of [{ ok: true, mensajeId: 'a', yaAvisado: true }, { ok: true, mensajeId: 'a' }]) {
        const l = leerRespuestaDeAviso(r, estado);
        expect(l.mensaje).toBe('No se pudo leer el estado del aviso.');
        expect(l.tipo).not.toBe('en_cola');
      }
    }
    expect(textoDelEstadoDelAviso(null, T0)).toBe('No se pudo leer el estado del aviso.');
  });
  it('R1: el botón de reintento aparece SOLO si el mensaje del aviso no salió (rechazado: caducado, no enviado o de WhatsApp)', () => {
    expect(puedeReintentarAgotado(hecho(), 'admin', fallo)).toBe(true);
    expect(puedeReintentarAgotado(hecho(), 'oper', { msg: { estadoEnvio: 'rechazado', codigoEnvio: '131047' } })).toBe(true);
    expect(puedeReintentarAnulacion(anulado({ avisoAnulacion: { en: ts(T0), mensajeId: 'aviso-anulacion-ped-1' } }), 'admin', fallo)).toBe(true);
  });
  it('NIEGA: con el aviso enviado, pendiente, en envío, incierto, sin leer o inexistente no hay reintento', () => {
    for (const e of [
      salio, { msg: { estadoEnvio: 'pendiente', ts: ts(T0) } }, { msg: { estadoEnvio: 'enviando', ts: ts(T0) } },
      { msg: { estadoEnvio: 'incierto' } }, { msg: {} }, 'no_leido' as const, null, undefined,
    ]) {
      expect(puedeReintentarAgotado(hecho(), 'admin', e)).toBe(false);
      expect(puedeReintentarAnulacion(anulado({ avisoAnulacion: { en: ts(T0), mensajeId: 'x' } }), 'admin', e)).toBe(false);
    }
  });
  it('NIEGA: sin aviso previo, con otro rol, otro estado del pedido o un rechazo viejo no hay reintento', () => {
    expect(puedeReintentarAgotado(conRechazo(), 'admin', fallo)).toBe(false);
    for (const rol of [null, undefined, '', 'ingesta', 'propietario']) {
      expect(puedeReintentarAgotado(hecho(), rol, fallo)).toBe(false);
      expect(puedeReintentarAnulacion(anulado({ avisoAnulacion: { en: ts(T0), mensajeId: 'x' } }), rol, fallo)).toBe(false);
    }
    expect(puedeReintentarAgotado(hecho('a', { estado: 'confirmado' }), 'admin', fallo)).toBe(false);
    expect(puedeReintentarAnulacion({ catalogo: 'externo', estado: 'confirmado', avisoAnulacion: { en: ts(T0), mensajeId: 'x' } }, 'admin', fallo)).toBe(false);
    const viejo = conRechazo({ ultimoRechazo: { en: ts(T0 + 60_000), motivo: 'stock_insuficiente' }, avisoAgotado: { en: ts(T0 + 1000), mensajeId: 'a' } });
    expect(puedeReintentarAgotado(viejo, 'admin', fallo)).toBe(false);
  });
  it('R2: tras 3 avisos (contador del servidor) no hay ni «Avisar» ni «Volver a avisar»; 2 todavía permiten el reintento', () => {
    expect(TOPE_DE_AVISOS).toBe(3);
    expect(puedeReintentarAgotado(hecho('a', { conteoAvisoAgotado: 2 }), 'admin', fallo)).toBe(true);
    expect(puedeReintentarAgotado(hecho('a', { conteoAvisoAgotado: 3 }), 'admin', fallo)).toBe(false);
    const nuevoRechazo = conRechazo({ ultimoRechazo: { en: ts(T0 + 60_000), motivo: 'stock_insuficiente' }, avisoAgotado: { en: ts(T0 + 1000), mensajeId: 'a' } });
    expect(puedeAvisarAgotado({ ...nuevoRechazo, conteoAvisoAgotado: 2 }, 'admin')).toBe(true);
    expect(puedeAvisarAgotado({ ...nuevoRechazo, conteoAvisoAgotado: 3 }, 'admin')).toBe(false);
    const anul = anulado({ avisoAnulacion: { en: ts(T0), mensajeId: 'x' } });
    expect(puedeReintentarAnulacion({ ...anul, conteoAvisoAnulacion: 2 }, 'admin', fallo)).toBe(true);
    expect(puedeReintentarAnulacion({ ...anul, conteoAvisoAnulacion: 3 }, 'admin', fallo)).toBe(false);
    expect(puedeAvisarAnulacion(anulado({ conteoAvisoAnulacion: 3 }), 'admin')).toBe(false);
  });
  it('la pantalla lee el estado real del mensaje, no dice «en cola» por su cuenta y rotula el reintento', () => {
    const aviso = CODIGO.slice(CODIGO.indexOf('function AvisoAlCliente'), CODIGO.indexOf('function AvisoDelPedido'));
    expect(aviso).toContain("'conversaciones', conversacionId as string, 'mensajes', hecho");
    expect(aviso).toContain('wa_[0-9]{8,15}');
    expect(aviso).toContain('puedeReintentarAgotado(p, rol, estado)');
    expect(aviso).toContain('puedeReintentarAnulacion(p, rol, estado)');
    expect(aviso).toContain('TEXTO_AVISO_SIN_ESTADO');
    expect(aviso).not.toContain('TEXTO_AVISO_EN_COLA');
    expect(CODIGO).toContain("'Volver a avisar'");
  });
});

describe('B5: la pantalla (lectura del código)', () => {
  it('el botón llama a las dos callables con SOLO {tenantId, pedidoId}: el texto nunca sale del navegador', () => {
    const boton = CODIGO.slice(CODIGO.indexOf('function BotonAvisar'), CODIGO.indexOf('function AvisoAlCliente'));
    expect(boton.length).toBeGreaterThan(200);
    expect(boton).toContain('httpsCallable(funciones, funcion)({ tenantId, pedidoId })');
    expect(boton).not.toMatch(/texto\s*:/);
    expect(CODIGO).toContain("agotado ? 'avisarAgotadoAlCliente' : 'avisarAnulacionAlCliente'");
  });
  it('NIEGA: el botón queda deshabilitado mientras corre y rotula «Avisando…»', () => {
    const boton = CODIGO.slice(CODIGO.indexOf('function BotonAvisar'), CODIGO.indexOf('function AvisoAlCliente'));
    expect(boton).toContain('disabled={enviando}');
    expect(boton).toContain("'Avisando…'");
    expect(boton).toContain('setEnviando(true)'); expect(boton).toContain('setEnviando(false)');
  });
  it('el botón solo se monta con `puedeAvisarAgotado` / `puedeAvisarAnulacion`, y el estado con el aviso ya hecho', () => {
    expect(CODIGO).toContain('puedeAvisarAgotado(p, rol) : puedeAvisarAnulacion(p, rol)');
    expect(CODIGO).toContain('avisoDeAgotadoHecho(p) : avisoDeAnulacionHecho(p)');
    expect(CODIGO).toContain('tipo="agotado"');
    expect(CODIGO).toContain('tipo="anulacion"');
  });
});
