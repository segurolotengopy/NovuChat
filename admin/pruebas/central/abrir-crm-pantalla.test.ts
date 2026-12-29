/**
 * «Abrir CRM» en el Tablero (28/12/2026): quién ve el botón, qué pasa en el clic y qué dice cada falla. El servidor
 * (`abrirCrmExterno`) sigue decidiendo; aquí se prueba, negando, que la pantalla no ofrezca lo que el servidor va a rechazar
 * y que la dirección de un solo uso no quede guardada, registrada ni a la vista. El callable es simulado.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  ROTULO_ABRIR_CRM, TEXTO_DIRECCION_NO_VALIDA, TEXTO_ERROR_ABRIR_CRM, TEXTO_PESTANA_BLOQUEADA,
  abrirCrm, direccionSegura, textoErrorAbrirCrm, verAbrirCrm, type PestanaCrm,
} from '../../web/src/central/lib/abrirCrm';
import type { Permisos } from '../../web/src/core/lib/sesion';

const leer = (ruta: string) => readFileSync(new URL(`../../web/src/central/${ruta}`, import.meta.url), 'utf8');
const BOTON = leer('componentes/BotonAbrirCrm.tsx');
const LIB = leer('lib/abrirCrm.ts');
const TABLERO = leer('paginas/Tablero.tsx');

const admin: Permisos = { propietario: false, tenants: { 'comercio-a': 'admin' }, version: 1 };
const DIRECCION = 'https://crm.ejemplo.com/entrar?t=uno';

function pestanaFalsa() {
  const p = { opener: {} as unknown, location: { replace: vi.fn() }, close: vi.fn() };
  return p satisfies PestanaCrm;
}

describe('verAbrirCrm: quién ve el botón', () => {
  it('el administrador del comercio, con el acceso encendido', () => {
    expect(verAbrirCrm({ permisos: admin, tenantId: 'comercio-a', accesoConsola: true })).toBe(true);
  });
  it('NO el operador', () => {
    const p: Permisos = { ...admin, tenants: { 'comercio-a': 'oper' } };
    expect(verAbrirCrm({ permisos: p, tenantId: 'comercio-a', accesoConsola: true })).toBe(false);
  });
  it('NO el soporte de NovuChat (propietario de la plataforma), ni siquiera si además figura como administrador', () => {
    expect(verAbrirCrm({ permisos: { propietario: true, tenants: {}, version: 1 }, tenantId: 'comercio-a', accesoConsola: true })).toBe(false);
    expect(verAbrirCrm({ permisos: { ...admin, propietario: true }, tenantId: 'comercio-a', accesoConsola: true })).toBe(false);
  });
  it('NO el administrador de OTRO comercio', () => {
    expect(verAbrirCrm({ permisos: admin, tenantId: 'comercio-b', accesoConsola: true })).toBe(false);
    expect(verAbrirCrm({ permisos: admin, tenantId: 'constructor', accesoConsola: true })).toBe(false);
    expect(verAbrirCrm({ permisos: admin, tenantId: '', accesoConsola: true })).toBe(false);
  });
  it('NO con el acceso apagado ni con un valor que no sea exactamente `true`', () => {
    for (const v of [false, 'true', 1, null, {}, []]) {
      expect(verAbrirCrm({ permisos: admin, tenantId: 'comercio-a', accesoConsola: v })).toBe(false);
    }
  });
  it('NO con el documento ausente o la lectura denegada (el campo llega `undefined`)', () => {
    expect(verAbrirCrm({ permisos: admin, tenantId: 'comercio-a', accesoConsola: undefined })).toBe(false);
  });
});

describe('direccionSegura: solo https', () => {
  it('acepta una dirección https bien formada', () => expect(direccionSegura({ direccion: DIRECCION })).toBe(DIRECCION));
  it('NIEGA todo lo que no es https', () => {
    for (const d of ['http://crm.ejemplo.com/x', 'javascript:alert(1)', 'data:text/html,hola', 'ftp://crm.ejemplo.com', '//crm.ejemplo.com/x',
      '/entrar', 'crm.ejemplo.com', '', ' https://crm.ejemplo.com', 'https://crm.ejemplo.com/a b', 'https://usuario:clave@crm.ejemplo.com/x',
      'https://', `https://crm.ejemplo.com/${'a'.repeat(2100)}`]) {
      expect(direccionSegura({ direccion: d }), d.slice(0, 40)).toBeNull();
    }
  });
  it('NIEGA una respuesta sin dirección o con otro tipo', () => {
    for (const r of [undefined, null, {}, 'https://crm.ejemplo.com', { direccion: 7 }, { direccion: null }, { url: DIRECCION }]) {
      expect(direccionSegura(r)).toBeNull();
    }
  });
});

describe('abrirCrm: el clic entero', () => {
  it('abre la pestaña ANTES de pedir la dirección, le corta el opener y recién entonces navega', async () => {
    const orden: string[] = [];
    const p = pestanaFalsa();
    p.location.replace.mockImplementation(() => { orden.push('navegar'); });
    const r = await abrirCrm({
      tenantId: 'comercio-a',
      abrirPestana: () => { orden.push('abrir'); return p; },
      pedir: async (t) => { orden.push(`pedir:${t}:${String(p.opener)}`); return { direccion: DIRECCION }; },
    });
    expect(r).toEqual({ ok: true });
    expect(orden).toEqual(['abrir', 'pedir:comercio-a:null', 'navegar']);
    expect(p.opener).toBeNull();
    expect(p.location.replace).toHaveBeenCalledExactlyOnceWith(DIRECCION);
    expect(p.close).not.toHaveBeenCalled();
  });
  it('la dirección se pide en CADA clic (sirve una sola vez)', async () => {
    const pedir = vi.fn(async () => ({ direccion: DIRECCION }));
    await abrirCrm({ tenantId: 'comercio-a', abrirPestana: pestanaFalsa, pedir });
    await abrirCrm({ tenantId: 'comercio-a', abrirPestana: pestanaFalsa, pedir });
    expect(pedir).toHaveBeenCalledTimes(2);
  });
  it('NEGATIVA: si el navegador bloquea la pestaña, lo explica y NO pide la dirección', async () => {
    const pedir = vi.fn(async () => ({ direccion: DIRECCION }));
    expect(await abrirCrm({ tenantId: 'comercio-a', abrirPestana: () => null, pedir })).toEqual({ ok: false, texto: TEXTO_PESTANA_BLOQUEADA });
    expect(await abrirCrm({ tenantId: 'comercio-a', abrirPestana: () => { throw new Error('bloqueada'); }, pedir }))
      .toEqual({ ok: false, texto: TEXTO_PESTANA_BLOQUEADA });
    expect(pedir).not.toHaveBeenCalled();
    expect(TEXTO_PESTANA_BLOQUEADA).toMatch(/ventanas emergentes/);
  });
  it('NEGATIVA: una dirección que no es https cierra la pestaña y no navega', async () => {
    for (const direccion of ['http://crm.ejemplo.com/x', 'javascript:alert(1)', undefined]) {
      const p = pestanaFalsa();
      const r = await abrirCrm({ tenantId: 'comercio-a', abrirPestana: () => p, pedir: async () => ({ direccion }) });
      expect(r).toEqual({ ok: false, texto: TEXTO_DIRECCION_NO_VALIDA });
      expect(p.location.replace).not.toHaveBeenCalled();
      expect(p.close).toHaveBeenCalledOnce();
    }
  });
  it('NEGATIVA: si el servidor falla, cierra la pestaña y devuelve el texto del error', async () => {
    const p = pestanaFalsa();
    const r = await abrirCrm({
      tenantId: 'comercio-a', abrirPestana: () => p,
      pedir: async () => { throw { code: 'functions/unavailable', message: 'El CRM no respondió. Intente de nuevo en unos minutos.' }; },
    });
    expect(r).toEqual({ ok: false, texto: 'El CRM no respondió. Intente de nuevo en unos minutos.' });
    expect(p.location.replace).not.toHaveBeenCalled();
    expect(p.close).toHaveBeenCalledOnce();
  });
  it('el texto que se muestra NUNCA trae la dirección', async () => {
    const p = pestanaFalsa();
    p.location.replace.mockImplementation(() => { throw new Error(`no se pudo ir a ${DIRECCION}`); });
    const r = await abrirCrm({ tenantId: 'comercio-a', abrirPestana: () => p, pedir: async () => ({ direccion: DIRECCION }) });
    expect(r).toEqual({ ok: false, texto: TEXTO_ERROR_ABRIR_CRM });
    expect(p.close).toHaveBeenCalledOnce();
  });
});

describe('textoErrorAbrirCrm', () => {
  it('los cuatro códigos del contrato muestran el mensaje del servidor', () => {
    for (const c of ['permission-denied', 'failed-precondition', 'unavailable', 'resource-exhausted']) {
      expect(textoErrorAbrirCrm({ code: `functions/${c}`, message: ` Texto de ${c}. ` })).toBe(`Texto de ${c}.`);
    }
  });
  it('NEGATIVA: otro código, un mensaje vacío, el relleno del SDK o un mensaje con una dirección caen en el texto neutro', () => {
    for (const e of [undefined, null, 'x', {}, { code: 'functions/internal', message: 'INTERNAL' }, { code: 'functions/unavailable' },
      { code: 'functions/unavailable', message: '  ' }, { code: 'functions/permission-denied', message: 'permission-denied' },
      { code: 'functions/unavailable', message: `fallo en ${DIRECCION}` }, new Error('TypeError: fetch')]) {
      expect(textoErrorAbrirCrm(e)).toBe(TEXTO_ERROR_ABRIR_CRM);
    }
  });
  it('acota un mensaje desmedido', () => {
    expect(textoErrorAbrirCrm({ code: 'functions/unavailable', message: 'a'.repeat(900) })).toHaveLength(300);
  });
  it('trato neutro de usted, sin voseo', () => {
    const textos = [ROTULO_ABRIR_CRM, TEXTO_PESTANA_BLOQUEADA, TEXTO_DIRECCION_NO_VALIDA, TEXTO_ERROR_ABRIR_CRM].join(' ');
    expect(textos).not.toMatch(/\b(intentá|permití|pulsá|escribí|tenés|podés|tu|tus|vos)\b/i);
  });
});

describe('guarda de fuente', () => {
  it('el Tablero pinta el botón junto a «Abrir miniCRM»', () => {
    expect(TABLERO).toMatch(/<BotonMiniCrm tenantId=\{tenantId\} esAdmin=\{esAdmin\} \/>\s*<BotonAbrirCrm tenantId=\{tenantId\} \/>/);
  });
  it('llama al callable abrirCrmExterno con el tenantId y abre la pestaña en blanco dentro del clic', () => {
    expect(BOTON).toMatch(/httpsCallable\(funciones, 'abrirCrmExterno'\)\(\{ tenantId: t \}\)/);
    expect(BOTON).toContain("window.open('about:blank', '_blank')");
    expect(BOTON).toContain('verAbrirCrm({ permisos, tenantId, accesoConsola })');
  });
  it('quien no es administrador no pide el documento (las reglas se lo negarían)', () => {
    expect(BOTON).toMatch(/if \(!puedePedir\) return;\s*return onSnapshot\(doc\(db, 'tenants', tenantId, 'enlaces', 'crm-externo'\)/);
  });
  it('sin doble clic y accesible: guarda por referencia, aria-busy y el error con role="alert"', () => {
    expect(BOTON).toMatch(/if \(enCurso\.current\) return;\s*enCurso\.current = true;/);
    for (const t of ['aria-busy={abriendo}', 'aria-disabled={abriendo}', 'aria-live="polite"', 'role="alert"', 'type="button"']) expect(BOTON).toContain(t);
  });
  it('NEGATIVA: la dirección no va a un href, al estado, al almacenamiento ni a la consola del navegador', () => {
    for (const fuente of [BOTON, LIB]) {
      expect(fuente).not.toMatch(/href=|<a\b|console\.|localStorage|sessionStorage|document\.cookie/);
    }
    expect(BOTON).not.toMatch(/direccion/i);
    expect(BOTON).not.toMatch(/set[A-Z]\w*\(r\b(?!\.texto)/);
    // En la biblioteca, la dirección solo vive entre el pedido y el `replace`.
    expect(LIB.match(/location\.replace\(/g)).toHaveLength(1);
  });
});
