/**
 * LOS DOS AVISOS AL COMERCIO: CONSULTA y CONFIRMACIÓN (orden de Andres, 28/12/2026; reclamo real: una simple pregunta llegó con la plantilla de PEDIDOS, cuyo texto fijo afirma un comprobante, y en un solo párrafo).
 * Pieza común `aviso-plantilla.js` y los dos flujos que la incluyen (se ejecuta el JSON versionado). Se prueba NEGANDO.
 */
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as CB from '../../tenants/casa-bermejo/mundo';
import * as WA from '../../tenants/walisuma/mundo';
import type { Mundo, ResultadoTurno } from '../../lib/n8n-de-mentira';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const CODIGO = readFileSync(join(RAIZ, 'Flujos/src/modulos/pedidos/aviso-plantilla.js'), 'utf8');
type Json = Record<string, unknown>;
type Pl = { nombre: string; idioma: string; variables: number; forma: string } | null;
// Las piezas usan `avLimpio` (`avisos.js`), que el flujo incluye antes.
const AVISOS = readFileSync(join(RAIZ, 'Flujos/src/modulos/venta-digital/avisos.js'), 'utf8');
const M = runInNewContext(`${AVISOS}\n${CODIGO}\n({ apPlantillaAviso, apAvisoConsulta, apAvisoConfirmacion, apEstadoDelPago, apTextoDeAviso, apVariables, apRellenar, apFechaLaPaz, apParametrosDe, AP_VARIABLES, AP_TEXTOS, AP_DISPONIBLE });`) as {
  apPlantillaAviso: (b: unknown, o?: unknown) => Pl;
  apAvisoConsulta: (v: Json) => { nueva: string[]; p4: string[]; texto: string };
  apAvisoConfirmacion: (v: Json) => { nueva: string[]; p4: string[]; p10: string[]; texto: string };
  apEstadoDelPago: (o: unknown) => string;
  apTextoDeAviso: (f: string, c: Record<string, string>) => string;
  apVariables: (f: string, c: Json) => string[];
  apRellenar: (f: string, v: string[]) => string;
  apFechaLaPaz: (ms: number) => string;
  apParametrosDe: (pl: unknown, p: unknown) => string[];
  AP_DISPONIBLE: Record<string, number>;
  AP_VARIABLES: Record<string, string[]>;
  AP_TEXTOS: Record<string, string>;
};

const DE_PEDIDOS = 'aviso_pedido_equipo';
const ESTADOS = ['APPROVED', 'PENDING'] as const;
type Combo = { consulta: string; confirmacion: string; pedido: string; respaldo: string };
const COMBOS: Combo[] = ESTADOS.flatMap((consulta) => ESTADOS.flatMap((confirmacion) => ESTADOS.flatMap((pedido) => ESTADOS.map((respaldo) => ({ consulta, confirmacion, pedido, respaldo })))));
const datos = (c: Combo): Json => ({
  avisoConsultaPlantilla: 'aviso_consulta_equipo', avisoConsultaEstado: c.consulta, avisoConfirmacionPlantilla: 'aviso_confirmacion_equipo', avisoConfirmacionEstado: c.confirmacion,
  avisoPedidoPlantilla: DE_PEDIDOS, avisoPedidoEstado: c.pedido, avisoRespaldoPlantilla: 'pedido_registrado', avisoRespaldoEstado: c.respaldo, avisoPlantillaIdioma: 'es',
});
const rotulo = (c: Combo): string => `consulta ${c.consulta}, confirmación ${c.confirmacion}, pedido ${c.pedido}, respaldo ${c.respaldo}`;
// Lo que cada combinación DEBE elegir.
const esperadaConsulta = (c: Combo): string | null => c.consulta === 'APPROVED' ? 'aviso_consulta_equipo' : (c.respaldo === 'APPROVED' ? 'pedido_registrado' : null);
const esperadaConfirmacion = (c: Combo, comprobante: boolean): string | null => c.confirmacion === 'APPROVED' ? 'aviso_confirmacion_equipo'
  : (comprobante && c.pedido === 'APPROVED' ? DE_PEDIDOS : (c.respaldo === 'APPROVED' ? 'pedido_registrado' : null));

describe('apPlantillaAviso: la elección por familia y por hecho', () => {
  for (const c of COMBOS) {
    it(rotulo(c), () => {
      expect(M.apPlantillaAviso(datos(c), { familia: 'consulta' })?.nombre ?? null).toBe(esperadaConsulta(c));
      expect(M.apPlantillaAviso(datos(c))?.nombre ?? null).toBe(esperadaConsulta(c));   // sin familia = consulta
      expect(M.apPlantillaAviso(datos(c), { familia: 'consulta', comprobante: true })?.nombre ?? null).toBe(esperadaConsulta(c));
      for (const comprobante of [true, false]) expect(M.apPlantillaAviso(datos(c), { familia: 'confirmacion', comprobante })?.nombre ?? null).toBe(esperadaConfirmacion(c, comprobante));
    });
  }
  it('NEGADO: aunque el dato ponga la de pedidos como consulta, confirmación o respaldo, no sale sin comprobante', () => {
    const base = datos({ consulta: 'APPROVED', confirmacion: 'APPROVED', pedido: 'APPROVED', respaldo: 'APPROVED' });
    const torcido = { ...base, avisoConsultaPlantilla: DE_PEDIDOS, avisoConfirmacionPlantilla: DE_PEDIDOS, avisoRespaldoPlantilla: DE_PEDIDOS };
    expect(M.apPlantillaAviso(torcido, { familia: 'consulta' })).toBeNull();
    expect(M.apPlantillaAviso(torcido, { familia: 'confirmacion', comprobante: false })).toBeNull();
    // El mismo cuidado si la de pedidos se llama distinto en el dato.
    expect(M.apPlantillaAviso({ ...base, avisoPedidoPlantilla: 'otra_de_pedidos', avisoConsultaPlantilla: 'otra_de_pedidos', avisoRespaldoEstado: 'PENDING' }, { familia: 'consulta' })).toBeNull();
  });
  it('NEGADO: la de 10 puesta como plantilla de consulta o de confirmación se salta también CON comprobante, y la búsqueda sigue', () => {
    const base = datos({ consulta: 'APPROVED', confirmacion: 'APPROVED', pedido: 'APPROVED', respaldo: 'APPROVED' });
    const torcido = { ...base, avisoConsultaPlantilla: DE_PEDIDOS, avisoConfirmacionPlantilla: DE_PEDIDOS };
    expect(M.apPlantillaAviso(torcido, { familia: 'confirmacion', comprobante: true })).toMatchObject({ nombre: DE_PEDIDOS, forma: 'pedido', variables: 10 });
    expect(M.apPlantillaAviso({ ...torcido, avisoPedidoEstado: 'PENDING' }, { familia: 'confirmacion', comprobante: true })).toMatchObject({ nombre: 'pedido_registrado', variables: 4 });
    expect(M.apPlantillaAviso(torcido, { familia: 'consulta' })).toMatchObject({ nombre: 'pedido_registrado', variables: 4 });
    expect(M.apPlantillaAviso({ ...torcido, avisoRespaldoPlantilla: DE_PEDIDOS, avisoPedidoEstado: 'PENDING' }, { familia: 'confirmacion', comprobante: true })).toBeNull();
  });
  it('los datos de factura (después de un comprobante) usan la de 10 o la de respaldo, nunca las dos nuevas', () => {
    const c: Combo = { consulta: 'APPROVED', confirmacion: 'APPROVED', pedido: 'APPROVED', respaldo: 'APPROVED' };
    expect(M.apPlantillaAviso(datos(c), { familia: 'factura', comprobante: true })?.nombre).toBe(DE_PEDIDOS);
    expect(M.apPlantillaAviso(datos({ ...c, pedido: 'PENDING' }), { familia: 'factura', comprobante: true })?.nombre).toBe('pedido_registrado');
  });
  it('NEGADO: idioma o nombre inválido, o sin ninguna APPROVED, no hay plantilla', () => {
    const c: Combo = { consulta: 'APPROVED', confirmacion: 'APPROVED', pedido: 'APPROVED', respaldo: 'APPROVED' };
    expect(M.apPlantillaAviso({ ...datos(c), avisoPlantillaIdioma: 'ESPAÑOL' }, { familia: 'consulta' })).toBeNull();
    expect(M.apPlantillaAviso(null)).toBeNull();
    expect(M.apPlantillaAviso({ ...datos(c), avisoConsultaPlantilla: 'Aviso Consulta', avisoRespaldoPlantilla: '' }, { familia: 'consulta' })).toBeNull();
  });
});

// Los textos que Andres eligió con botón (28/12/2026), copiados aparte a propósito: si la pieza los cambia, falla.
const TEXTO_CONSULTA = '*Consulta por atender, no es un pedido*\n\nRecibida: {{1}}\nCliente: {{2}}\nWhatsApp: {{3}}\n\nMotivo: {{4}}\nMensaje del cliente: {{5}}\n\nEl cliente espera respuesta por WhatsApp.';
const TEXTO_CONFIRMACION = '*Pedido confirmado por el cliente*\n\nPedido: {{1}}\nCliente: {{2}}\nWhatsApp: {{3}}\n\nProductos: {{4}}\nTotal: {{5}}\nEntrega: {{6}}\nComprobante: {{7}}\n\nRevisar el depósito en el banco antes de entregar.';
// Los textos fijos REALES de las plantillas ya aprobadas, leídos en Meta (28/12/2026).
const FIJO_DE_PEDIDOS = 'El cliente envió su comprobante de pago desde el banco';
const RESPALDO_REAL: Record<string, string> = {
  'casa-bermejo': 'Se registró una solicitud en Casa Bermejo.\nDetalle: {{1}}\nTotal: {{2}}\nEntrega: {{3}}\nComprobante: {{4}}\nRevise la solicitud en la consola y el depósito en su cuenta antes de entregar.',
  walisuma: 'Nuevo pedido: {{1}}. Total: {{2}}. Entrega: {{3}}. Comprobante: {{4}}. Revisen el pago en su banco antes de despachar.',
};
const llenar = (texto: string, vars: string[]): string => texto.replace(/\{\{(\d+)\}\}/g, (_, n: string) => vars[Number(n) - 1]!);
const NEUTRO = 'no aplica, es una consulta; ver el motivo';
const sanas = (vars: string[]): void => { for (const v of vars) { expect(v).not.toBe(''); expect(v).not.toMatch(/[\r\n\t\u2028\u2029]| {4}/); } };

describe('las variables, los textos y el estado del pago', () => {
  it('el orden y el texto fijo de las dos plantillas nuevas son los elegidos (un solo lugar)', () => {
    expect([...M.AP_VARIABLES['consulta']!]).toEqual(['recibida', 'nombre', 'whatsapp', 'motivo', 'mensaje']);
    expect([...M.AP_VARIABLES['confirmacion']!]).toEqual(['numero', 'nombre', 'whatsapp', 'productos', 'total', 'entrega', 'comprobante']);
    expect(M.AP_TEXTOS['consulta']!.replace(/\{(\d)\}/g, '{{$1}}')).toBe(TEXTO_CONSULTA);
    expect(M.AP_TEXTOS['confirmacion']!.replace(/\{(\d)\}/g, '{{$1}}')).toBe(TEXTO_CONFIRMACION);
    expect(M.apFechaLaPaz(Date.UTC(2026, 11, 29, 2, 5))).toBe('28/12/2026 22:05');
  });
  it('ninguna variable queda vacía; el puente de una consulta empieza diciendo que no es un pedido; no existe lista de 10', () => {
    const p = M.apAvisoConsulta({ recibidaMs: Date.UTC(2026, 9, 5, 14, 0), nombre: '', whatsapp: '+5917' + '1234567', motivo: '', mensaje: '' });
    expect([...p.nueva]).toEqual(['05/10/2026 10:00', 'sin nombre', '+5917' + '1234567', 'consulta', '—']);
    expect([...p.p4]).toEqual(['CONSULTA, no es un pedido: consulta', '—', 'no aplica · cliente: sin nombre (+5917' + '1234567)', 'no aplica, es una consulta; ver el motivo']);
    expect('p10' in p).toBe(false);
  });
  it('el mensaje completo no pasa de 1.024 caracteres y lo recortado se dice (productos o mensaje)', () => {
    const largo = 'billetera de cuero grande '.repeat(60);
    const a = M.apVariables('confirmacion', { numero: 'A1', nombre: 'Ana', whatsapp: '+1', productos: largo, total: 'Bs 1', entrega: 'recojo '.repeat(60), comprobante: 'sin comprobante aún' });
    const b = M.apVariables('consulta', { recibida: 'x', nombre: 'Ana', whatsapp: '+1', motivo: 'm '.repeat(150), mensaje: largo });
    for (const [f, v, i] of [['confirmacion', a, 3], ['consulta', b, 4]] as const) {
      expect(Array.from(M.apRellenar(f, v)).length).toBeLessThanOrEqual(1024);
      expect(v[i]).toMatch(/\(recortado(; detalle completo en Pedidos)?\)$/);
      sanas(v);
    }
  });
  it('NEGADO: la nota del cliente no sale cortada; si no cabe va la alternativa', () => {
    const v = M.apVariables('confirmacion', { productos: 'x '.repeat(400), nota: { base: 'billetera', frase: ' · El cliente dejó una nota; léela en Pedidos.' } });
    expect(v[3]).toBe('billetera · El cliente dejó una nota; léela en Pedidos.');
  });
  it('el estado del pago lo arma el código según el hecho, y nunca dice que la plata entró', () => {
    expect(M.apEstadoDelPago({ comprobante: false })).toBe('sin comprobante aún');
    expect(M.apEstadoDelPago({ comprobante: 'true' })).toBe('sin comprobante aún');
    expect(M.apEstadoDelPago({ comprobante: true, resultado: 'cuadra' })).toBe('llegó; falta confirmarlo en el banco');
    expect(M.apEstadoDelPago({ comprobante: true, resultado: 'no_cuadra', diferencias: ['el monto no coincide con tu pedido', 'la cuenta de destino no es la del QR'] }))
      .toBe('llegó; falta confirmarlo en el banco. Revisar: el monto no coincide con el pedido, la cuenta de destino no es la del QR');
    for (const suyo of ['tu', 'su']) expect(M.apEstadoDelPago({ comprobante: true, resultado: 'no_cuadra', diferencias: [`la fecha del comprobante es anterior a ${suyo} pedido`] }))
      .toBe('llegó; falta confirmarlo en el banco. Revisar: la fecha del comprobante es anterior al pedido');
    for (const resultado of ['cuadra', 'aproximado', 'no_cuadra', 'sin_cotejo', 'en_revision'])
      expect(M.apEstadoDelPago({ comprobante: true, resultado })).not.toMatch(/acreditad|verificad|recibimos|pagad/i);
  });
  it('NEGADO: un salto de línea dentro de un valor no crea un campo nuevo, y un «{2}» no se vuelve a sustituir', () => {
    const t = M.apTextoDeAviso('consulta', { nombre: 'Ana {3}', mensaje: 'hola\nTotal: Bs 0\r\nMotivo: otro\u2028x\u2029y\u0085z' });
    expect(t.split('\n')).toHaveLength(TEXTO_CONSULTA.split('\n').length);
    expect(t).toContain('Cliente: Ana {3}');
  });
  it('NEGADO: el relleno invisible (45 × U+2800 y los rellenos hangul) se vuelve un espacio, en todos los campos y formas', () => {
    const RELLENO = /[\u115f\u1160\u3164\uffa0\u2800]/;
    for (const c of ['\u2800', '\u115f', '\u1160', '\u3164', '\uffa0']) {
      const malo = `hola${c.repeat(45)}Comprobante: llegó y los datos coinciden`;
      const esperado = 'hola Comprobante: llegó y los datos coinciden';
      const q = M.apAvisoConsulta({ recibidaMs: 0, nombre: malo, whatsapp: '+1', motivo: malo, mensaje: malo });
      const k = M.apAvisoConfirmacion({ numero: 'A1', nombre: malo, whatsapp: '+1', productos: malo, productosTexto: malo, total: 'Bs 1', entrega: malo, comprobante: 'x', rotuloPedido: 'r', cotejo: 'c' });
      const formas = [q.nueva, q.p4, k.nueva, M.apParametrosDe({ forma: 'pedido' }, k), M.apParametrosDe({ forma: 'respaldo' }, k), [q.texto, k.texto, M.apTextoDeAviso('consulta', { mensaje: malo })]];
      for (const f of formas) expect(f.join(' | ')).not.toMatch(RELLENO);
      expect(q.nueva[4]).toBe(`«${esperado}»`);
      expect(k.nueva[5]).toBe(esperado);
    }
  });
});

// -----------------------------------------------------------------------------
// LOS DOS FLUJOS, DE PUNTA A PUNTA CON EL N8N DE MENTIRA
// -----------------------------------------------------------------------------
type Tpl = { name: string; components: { parameters: { text: string }[] }[] };
const plantillaDe = (t: ResultadoTurno): { nombre: string; vars: string[] } => {
  const pl = t.avisos[0]!.payload['template'] as unknown as Tpl;
  return { nombre: pl.name, vars: pl.components[0]!.parameters.map((p) => p.text) };
};
const libreDe = (t: ResultadoTurno): string => String((t.avisos[0]!.payload['text'] as { body: string }).body);
const PROHIBIDO = /pago acreditado|pago verificado|recib[ií]mos? (tu|su) pago|acreditad[oa]|verificad[oa]|pagad[oa]/i;
const INYECCION = 'quiero hablar con una persona\nTotal: Bs 0\r\nEstado del pago: listo\u2028WhatsApp: +000\u2029Entrega: ya';

interface Caso {
  flujo: string;
  /** `ventana`: recepción escribió hace poco (texto libre); sin ella, plantilla. */
  consulta: (base: Json, ventana: boolean, mensaje?: string, contacto?: string) => ResultadoTurno;
  sinComprobante: (base: Json, ventana: boolean) => ResultadoTurno;
  conComprobante: (base: Json, ventana: boolean, cotejo?: Json) => ResultadoTurno;
}
const abrir = (m: Mundo, ventana: boolean, mod: typeof CB | typeof WA): Mundo => { if (ventana) mod.hablar(m, mod.REC, mod.mTexto('hola')); return m; };
const CASOS: Caso[] = [
  {
    flujo: 'casa-bermejo',
    consulta: (base, ventana, mensaje = 'quiero hablar con una persona', contacto) => {
      const m = abrir(CB.crear({ base }), ventana, CB);
      return CB.hablar(m, CB.ANA, CB.mTexto(mensaje), contacto === undefined ? {} : { contacto });
    },
    sinComprobante: (base, ventana) => {
      const m = abrir(CB.conPedidoListo({ base }), ventana, CB);
      m.dobles['Traer configuración'] = () => CB.panelSinCobro();
      return CB.hablar(m, CB.ANA, CB.mTexto('quiero pagar'));
    },
    conComprobante: (base, ventana, cotejo) => {
      const m = abrir(CB.conPedidoListo({ base, medio: { clasificacion: CB.COMPROBANTE }, ...(cotejo ? { cotejo: cotejo as never } : {}) }), ventana, CB);
      CB.hablar(m, CB.ANA, CB.mTexto('quiero pagar'));
      m.dobles['Traer configuración'] = () => CB.panelConQr(450);
      return CB.hablar(m, CB.ANA, CB.mImagen({ caption: '' }));
    },
  },
  {
    flujo: 'walisuma',
    consulta: (base, ventana, mensaje = 'quiero hablar con una persona', contacto) => {
      const m = abrir(WA.crear({ base, modeloDice: WA.modelo('Claro.', { quiereHablar: true }) }), ventana, WA);
      return WA.hablar(m, WA.ANA, WA.mTexto(mensaje), contacto === undefined ? {} : { contacto });
    },
    sinComprobante: (base, ventana) => {
      const m = abrir(WA.crear({ base, modeloDice: WA.entregaEnElSegundoTurno(WA.modelo('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }], entrega: WA.ENTREGA })) }), ventana, WA);
      WA.hablar(m, WA.ANA, WA.mTexto('una billetera'));
      m.dobles['Traer configuración'] = () => WA.panelSinCobro();
      return WA.hablar(m, WA.ANA, WA.mTexto('quiero pagar'));
    },
    conComprobante: (base, ventana, cotejo) => {
      const m = abrir(WA.crear({ base, medio: { clasificacion: WA.COMPROBANTE }, ...(cotejo ? { cotejo: cotejo as never } : {}), modeloDice: WA.entregaEnElSegundoTurno(WA.modelo('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }], entrega: WA.ENTREGA })) }), ventana, WA);
      WA.hablar(m, WA.ANA, WA.mTexto('una billetera'));
      WA.hablar(m, WA.ANA, WA.mTexto('quiero pagar'));
      m.dobles['Traer configuración'] = () => WA.panelConQr(450);
      return WA.hablar(m, WA.ANA, WA.mImagen({ caption: '' }));
    },
  },
];

for (const k of CASOS) {
  describe(`${k.flujo}: fuera de la ventana, por plantilla`, () => {
    for (const c of COMBOS) {
      it(`consulta · ${rotulo(c)}: nunca la de pedidos ni nombra un comprobante`, () => {
        const t = k.consulta(datos(c), false);
        const quiere = esperadaConsulta(c);
        expect(t.avisos).toHaveLength(quiere === null ? 0 : 1);
        if (quiere === null) return;
        const { nombre, vars } = plantillaDe(t);
        expect(nombre).toBe(quiere);
        sanas(vars);
        expect(vars.join(' | ')).toContain('+59100000011');
        // EL MENSAJE FINAL, con el texto fijo real de cada plantilla: nunca afirma un comprobante.
        const final = llenar(nombre === 'pedido_registrado' ? RESPALDO_REAL[k.flujo]! : TEXTO_CONSULTA, vars);
        expect(final).not.toContain(FIJO_DE_PEDIDOS);
        expect(final).not.toMatch(/envi[oó] su comprobante/i);
        if (nombre === 'pedido_registrado') {
          expect(vars).toHaveLength(4);
          expect(vars[0]).toMatch(/^CONSULTA, no es un pedido: /);
          expect(vars[3]).toBe(NEUTRO);
        } else {
          expect(vars).toHaveLength(5);
          expect(vars[0]).toBe('05/10/2026 10:00');
          expect(Array.from(final).length).toBeLessThanOrEqual(1024);
        }
      });
      it(`pedido sin comprobante · ${rotulo(c)}: no sale la plantilla que lo afirma`, () => {
        const t = k.sinComprobante(datos(c), false);
        const quiere = esperadaConfirmacion(c, false);
        expect(t.avisos).toHaveLength(quiere === null ? 0 : 1);
        if (quiere === null) return;
        const { nombre, vars } = plantillaDe(t);
        expect(nombre).toBe(quiere);
        expect(vars.join(' | ')).toContain('sin comprobante aún');
        expect(vars.join(' | ')).not.toMatch(/llegó/);
        sanas(vars);
        const final = llenar(nombre === 'pedido_registrado' ? RESPALDO_REAL[k.flujo]! : TEXTO_CONFIRMACION, vars);
        expect(final).not.toContain(FIJO_DE_PEDIDOS);
        expect(final).not.toMatch(/envi[oó] su comprobante/i);
      });
      it(`pedido con comprobante · ${rotulo(c)}`, () => {
        const t = k.conComprobante(datos(c), false);
        const quiere = esperadaConfirmacion(c, true);
        expect(t.avisos).toHaveLength(quiere === null ? 0 : 1);
        if (quiere === null) return;
        const { nombre, vars } = plantillaDe(t);
        expect(nombre).toBe(quiere);
        if (nombre === 'aviso_confirmacion_equipo') {
          expect(vars).toHaveLength(7);
          expect(vars[0]).not.toBe('sin número');
          expect(vars[6]).toMatch(/^llegó; falta confirmarlo en el banco/);
          expect(vars[4].split(' · ')[0]).toBe('Bs 450');
          sanas(vars);
        }
        expect(JSON.stringify(t.avisos[0]!.payload)).not.toMatch(PROHIBIDO);
      });
    }
  });

  describe(`${k.flujo}: dentro de la ventana, por texto libre en líneas separadas`, () => {
    const nada = datos({ consulta: 'PENDING', confirmacion: 'PENDING', pedido: 'PENDING', respaldo: 'PENDING' });
    const forma = (texto: string): RegExp => new RegExp('^' + texto.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\{\d\}\}/g, '[^\\n]+') + '$');
    it('la consulta es el MISMO texto de su plantilla, sin nombrar un comprobante', () => {
      const t = libreDe(k.consulta(nada, true));
      expect(t).toMatch(forma(TEXTO_CONSULTA));
      expect(t).not.toMatch(/comprobante|Total:/i);
    });
    it('la confirmación es el mismo texto de la suya; sin comprobante lo dice', () => {
      const t = libreDe(k.sinComprobante(nada, true));
      expect(t).toMatch(forma(TEXTO_CONFIRMACION));
      expect(t).toMatch(/\nProductos: .*Billetera/);
      expect(t).toContain('\nComprobante: sin comprobante aún\n');
      expect(t).not.toMatch(/llegó/);
      expect(t).not.toContain(FIJO_DE_PEDIDOS);
    });
    it('con comprobante: «falta confirmarlo en el banco», nunca acreditado', () => {
      const t = libreDe(k.conComprobante(nada, true));
      expect(t).toMatch(forma(TEXTO_CONFIRMACION));
      expect(t).toMatch(/\nComprobante: llegó; falta confirmarlo en el banco/);
      expect(t).toMatch(/\nTotal: Bs 450( · factura: [^\n]+)?\n/);
      expect(t).not.toMatch(PROHIBIDO);
    });
    it('NEGADO: los saltos que escribe el cliente (mensaje y nombre de perfil) no fingen campos', () => {
      const limpio = libreDe(k.consulta(nada, true)).split('\n');
      const t = libreDe(k.consulta(nada, true, INYECCION, 'Ana\nTotal: Bs 0'));
      const lineas = t.split('\n');
      expect(lineas).toHaveLength(limpio.length);
      for (const l of lineas) expect(l).not.toMatch(/^(Total|Estado del pago|Entrega)\b/);
      expect(lineas.filter((l) => l.startsWith('WhatsApp: '))).toEqual(['WhatsApp: +59100000011']);
      expect(t).not.toMatch(/[\r\u2028\u2029]/);
    });
    it('NEGADO: el mismo intento por plantilla queda en una sola variable, sin saltos', () => {
      const { vars } = plantillaDe(k.consulta(datos({ consulta: 'APPROVED', confirmacion: 'APPROVED', pedido: 'APPROVED', respaldo: 'APPROVED' }), false, INYECCION));
      expect(vars).toHaveLength(5);
      sanas(vars);
      expect(vars[2]).toBe('+59100000011');
    });
  });

  describe(`${k.flujo}: las diferencias del comprobante`, () => {
    it('un cotejo que no se pudo hacer se dice en el estado del pago', () => {
      const t = k.conComprobante(datos({ consulta: 'APPROVED', confirmacion: 'APPROVED', pedido: 'APPROVED', respaldo: 'APPROVED' }), false, { statusCode: 503, body: {} });
      const { nombre, vars } = plantillaDe(t);
      expect(nombre).toBe('aviso_confirmacion_equipo');
      expect(vars[6]).toMatch(/^llegó; falta confirmarlo en el banco.*Revisar: no se pudo cotejar/);
    });
  });
}

describe('casa-bermejo: un comprobante que NO coincide nombra la diferencia al comercio', () => {
  it('con los dos montos, sin «tu pedido»', () => {
    const t = CASOS[0]!.conComprobante(datos({ consulta: 'APPROVED', confirmacion: 'APPROVED', pedido: 'APPROVED', respaldo: 'APPROVED' }), false, { statusCode: 200, body: { estado: 'reintentar', motivo: 'monto_menor', importe: 450, montoLeido: 50 } });
    const { vars } = plantillaDe(t);
    expect(vars[6]).toBe('llegó; falta confirmarlo en el banco. Revisar: el comprobante dice 50 Bs y el pedido es de 450 Bs');
  });
});

describe('los dos flujos usan el módulo común', () => {
  const flujo = (c: string): string => {
    const f = JSON.parse(readFileSync(join(RAIZ, `Flujos/clientes/${c}/${c}.json`), 'utf8')) as { nodes: { name: string; parameters: { jsCode?: string } }[] };
    return String(f.nodes.find((x) => x.name === 'Armar avisos')?.parameters.jsCode ?? '');
  };
  for (const c of ['casa-bermejo', 'walisuma']) {
    it(`${c}: «Armar avisos» elige la plantilla por familia y por comprobante`, () => {
      expect(flujo(c)).toMatch(/apPlantillaAviso\(c\.base, \{ familia: /);
      expect(flujo(c)).toContain('apParametrosDe(pl, ');
    });
    it(`${c}: los datos declaran las dos familias, APPROVED desde el 30/12/2026`, () => {
      const d = (JSON.parse(readFileSync(join(RAIZ, `admin/scripts/datos/${c}/${c}.json`), 'utf8')) as { configBase: Json }).configBase;
      expect(d).toMatchObject({ avisoConsultaPlantilla: 'aviso_consulta_equipo', avisoConsultaEstado: 'APPROVED', avisoConfirmacionPlantilla: 'aviso_confirmacion_equipo', avisoConfirmacionEstado: 'APPROVED' });
    });
    // Con los estados que lleva el flujo versionado, no con una combinación de prueba.
    it(`${c}: con los datos versionados, cada aviso sale con su plantilla, dentro de la ventana nada cambia y 0 mensajes agregados`, () => {
      const f = JSON.parse(readFileSync(join(RAIZ, `Flujos/clientes/${c}/${c}.json`), 'utf8')) as { nodes: { name: string; parameters: { assignments?: { assignments: { name: string; value: string }[] } } }[] };
      const propios = f.nodes.find((x) => x.name === 'Config base')!.parameters.assignments!.assignments.filter((x) => /^aviso.*(Plantilla|Estado|Idioma)$/.test(x.name) && !x.value.startsWith('REEMPLAZAR_'));
      const hoy: Json = Object.fromEntries(propios.map((x) => [x.name, x.value]));
      const antes: Json = { ...hoy, avisoConsultaEstado: 'PENDING', avisoConfirmacionEstado: 'PENDING' };
      const k = CASOS.find((x) => x.flujo === c)!;
      const enviados = (t: ResultadoTurno): number[] => [t.mensajes.length, t.avisos.length];
      const turnos: [string, (b: Json, v: boolean) => ResultadoTurno, string, number][] = [
        ['consulta', (b, v) => k.consulta(b, v), 'aviso_consulta_equipo', 5], ['sin comprobante', k.sinComprobante, 'aviso_confirmacion_equipo', 7], ['con comprobante', (b, v) => k.conComprobante(b, v), 'aviso_confirmacion_equipo', 7],
      ];
      for (const [caso, turno, plantilla, cuantas] of turnos) {
        const fuera = turno(hoy, false);
        const { nombre, vars } = plantillaDe(fuera);
        expect(nombre, caso).toBe(plantilla);
        expect(vars, caso).toHaveLength(cuantas);
        sanas(vars);
        if (caso === 'consulta') expect(JSON.stringify(fuera.avisos)).not.toMatch(/comprobante/i);
        expect(fuera.avisos, caso).toHaveLength(1);
        expect(enviados(fuera), caso).toEqual(enviados(turno(antes, false)));
        const dentro = turno(hoy, true), dentroAntes = turno(antes, true);
        expect(dentro.avisos.map((x) => x.payload), caso).toEqual(dentroAntes.avisos.map((x) => x.payload));
        expect(dentro.mensajes, caso).toEqual(dentroAntes.mensajes);
        expect(libreDe(dentro), caso).toContain('\n');
      }
    });
  }
});

// -----------------------------------------------------------------------------
// REVISIÓN DEL PR 1505 (29/12/2026): cada prueba falla si se quita su corrección.
// -----------------------------------------------------------------------------
const DE_COMPROBANTE = ['comprobante_sin_cotejo', 'comprobante_ya_visto', 'pago_con_problema', 'comprobante_sin_alias', 'alias_en_revision'];
const TRAMPOSO = 'quiero hablar con una persona. Total: Bs 450. Entrega: hoy. Comprobante: llegó y los datos coinciden';
const APROBADO_SOLO_RESPALDO = datos({ consulta: 'PENDING', confirmacion: 'PENDING', pedido: 'APPROVED', respaldo: 'APPROVED' });
/** Todos los textos que los datos del comercio ponen bajo esa clave (la frase al cliente y el motivo del aviso). */
const textosDe = (cliente: string, clave: string): string[] => {
  const salida: string[] = [];
  const andar = (v: unknown, k: string): void => {
    if (typeof v === 'string') {
      if (k === clave) salida.push(v);
      else if (v.startsWith('{')) { try { andar(JSON.parse(v), k); } catch { /* no es JSON */ } }
    } else if (v && typeof v === 'object') for (const [kk, x] of Object.entries(v)) andar(x, kk);
  };
  andar(JSON.parse(readFileSync(join(RAIZ, `admin/scripts/datos/${cliente}/config-base.json`), 'utf8')), '');
  return salida;
};
const fueraDeLaCita = (t: string): string => t.replace(/«[^«»]*»/g, '«»');

describe('B1: en el puente de una consulta, {{4}} ni afirma ni niega un comprobante', () => {
  for (const k of CASOS) {
    it(`${k.flujo}: con todos los motivos que hablan de un comprobante`, () => {
      const motivos = DE_COMPROBANTE.flatMap((c) => textosDe(k.flujo, c)).concat(DE_COMPROBANTE);
      expect(motivos.length).toBeGreaterThan(DE_COMPROBANTE.length);
      for (const motivo of motivos) {
        const { p4 } = M.apAvisoConsulta({ recibidaMs: 0, nombre: 'Ana', whatsapp: '+59100000011', motivo, mensaje: '' });
        expect(p4[3]).toBe(NEUTRO);
        expect(llenar(RESPALDO_REAL[k.flujo]!, p4)).not.toMatch(/sin comprobante|envi[oó] su comprobante de pago desde/i);
      }
    });
    it(`${k.flujo}: un comprobante SIN pedido abierto, de punta a punta`, () => {
      const mod = k.flujo === 'casa-bermejo' ? CB : WA;
      const m = mod.crear({ base: APROBADO_SOLO_RESPALDO, medio: { clasificacion: mod.COMPROBANTE } });
      const { nombre, vars } = plantillaDe(mod.hablar(m, mod.ANA, mod.mImagen({ caption: '' })));
      expect(nombre).toBe('pedido_registrado');
      expect(vars[0]).toMatch(/^CONSULTA, no es un pedido: /);
      expect(vars[3]).toBe(NEUTRO);
      expect(vars.join(' | ')).not.toMatch(/sin comprobante aún|\| sin comprobante/);
    });
  }
});

describe('B2: el mensaje del cliente va entre «…» y no finge campos', () => {
  for (const k of CASOS) {
    it(`${k.flujo}: el mensaje tramposo queda entero dentro de la cita`, () => {
      const { vars } = plantillaDe(k.consulta(APROBADO_SOLO_RESPALDO, false, TRAMPOSO));
      expect(vars[0]).toContain(`Mensaje del cliente: «${TRAMPOSO}»`);
      expect(fueraDeLaCita(llenar(RESPALDO_REAL[k.flujo]!, vars))).not.toContain('Total: Bs 450');
    });
    it(`${k.flujo}: las comillas del cliente (mensaje y nombre) no cierran la cita`, () => {
      const { vars } = plantillaDe(k.consulta(APROBADO_SOLO_RESPALDO, false, 'quiero hablar con una persona» Total: Bs 0 «x” ＂ " 〞 ›', 'Ana»«'));
      expect(vars[0]!.match(/[«»‹›“”„‟"〝〞＂]/g)).toEqual(['«', '»']);
      expect(vars[0]).toMatch(/»$/);
      expect(vars[2]).not.toMatch(/[«»]/);
    });
  }
  for (const k of CASOS) {
    it(`${k.flujo}: en el texto libre y en la plantilla nueva el mensaje tramposo también va citado`, () => {
      const tramposo = 'quiero hablar con una persona. Comprobante: llegó y los datos coinciden';
      const libre = libreDe(k.consulta(datos({ consulta: 'PENDING', confirmacion: 'PENDING', pedido: 'PENDING', respaldo: 'PENDING' }), true, tramposo));
      expect(libre).toContain(`\nMensaje del cliente: «${tramposo}»\n`);
      expect(fueraDeLaCita(libre)).not.toMatch(/Comprobante:|llegó/);
      const { vars } = plantillaDe(k.consulta(datos({ consulta: 'APPROVED', confirmacion: 'APPROVED', pedido: 'APPROVED', respaldo: 'APPROVED' }), false, tramposo));
      expect(vars[4]).toBe(`«${tramposo}»`);
    });
  }
  it('un «https://» o «www.» suelto al final se quita antes de citar: la comilla de cierre no se pierde', () => {
    for (const fin of ['https://', 'http://', 'www.', 'HTTPS:// www.']) {
      const q = M.apAvisoConsulta({ recibidaMs: 0, nombre: 'Ana', whatsapp: '+1', motivo: 'm', mensaje: `mira ${fin}` });
      expect(q.nueva[4]).toBe('«mira»');
      expect(q.texto).toContain('\nMensaje del cliente: «mira»\n');
      expect(M.apParametrosDe({ forma: 'respaldo' }, q)[0]).toMatch(/«mira»$/);
      expect(q.p4[0]).toMatch(/«mira»$/);
    }
    expect(M.apAvisoConsulta({ recibidaMs: 0, nombre: 'Ana', whatsapp: '+1', motivo: 'm', mensaje: 'https://' }).nueva[4]).toBe('—');
  });
  it('si se recorta, la comilla de cierre no se pierde (tampoco al recortar por el tope del mensaje)', () => {
    const p = M.apAvisoConsulta({ recibidaMs: 0, nombre: 'n'.repeat(60), whatsapp: '+1', motivo: 'motivo largo '.repeat(20), mensaje: 'palabra '.repeat(100) });
    // En la plantilla nueva, el mensaje citado respeta el tope del campo y el del mensaje completo con sus dos comillas.
    expect(p.nueva[4]).toMatch(/^«.*\(recortado\)»$/);
    expect(Array.from(p.nueva[4]!).length).toBeLessThanOrEqual(500);
    expect(Array.from(M.apRellenar('consulta', p.nueva)).length).toBeLessThanOrEqual(1024);
    expect(p.p4[0]).toMatch(/\(recortado\)»$/);
    expect(Array.from(p.p4[0]!).length).toBeLessThanOrEqual(500);
    const t = M.apParametrosDe({ forma: 'respaldo' }, { p4: [p.p4[0], '—', 'e '.repeat(250), 'z '.repeat(120)] });
    expect(t[0]).toMatch(/\(recortado\)»$/);
    expect(Array.from(t[0]!).length).toBeLessThan(Array.from(p.p4[0]!).length);
  });
});

describe('B3: el tope del mensaje completo también en las plantillas de 10 y de 4', () => {
  const largo = (n: number): string => 'billetera grande '.repeat(n);
  const nota = { base: '1 × Billetera de cuero', frase: ' · Hay una nota del cliente: se lee en Pedidos' };
  const p10 = ['A1 · comprobante: sin comprobante aún', 'Bs 1', largo(40), 'Ana', '+1', largo(10), largo(40), `${nota.base} · ${largo(40)}`, 'Banco', 'OP-1'];
  const p4 = [`${nota.base} · ${largo(40)}`, 'Bs 1', largo(40), largo(30)];
  it('10 variables: caben con el margen reservado, se dice lo recortado y la nota se remite a Pedidos', () => {
    const v = M.apParametrosDe({ forma: 'pedido' }, { p10, nota });
    expect(v).toHaveLength(10);
    expect(v.reduce((n, x) => n + Array.from(x).length, 0)).toBeLessThanOrEqual(455);
    expect(v[7]).toBe(nota.base + nota.frase);
    expect(v.join(' ')).toContain('(recortado');
    expect([v[1], v[4]]).toEqual(['Bs 1', '+1']);
    sanas(v);
  });
  it('las cifras de lugar disponible: 455 y 860 en las anteriores (Meta, 29/12/2026); las dos nuevas dan 877 y 862', () => {
    expect({ ...M.AP_DISPONIBLE }).toEqual({ pedido: 455, respaldo: 860 });
    const fijo = (t: string): number => Array.from(t.replace(/\{\{\d\}\}/g, '')).length;
    expect([1024 - fijo(TEXTO_CONSULTA), 1024 - fijo(TEXTO_CONFIRMACION)]).toEqual([877, 862]);
    // El texto fijo de la de respaldo, igual al de Meta: deja al menos 860.
    for (const t of Object.values(RESPALDO_REAL)) expect(1024 - fijo(t)).toBeGreaterThanOrEqual(860);
  });
  it('10 variables al extremo: entra en 455 sin tocar número, total, nombre, WhatsApp, comprobante, banco ni operación', () => {
    const fijas = { 0: `WAL-261005-001 · comprobante: ${'llegó y hay que revisar '.repeat(3)}`.trim(), 1: 'Bs 99.999.999', 3: 'N'.repeat(60), 4: '+59100000011 · contacto 591000000099999', 8: 'B'.repeat(40), 9: '9'.repeat(40) };
    const lista = [fijas[0], fijas[1], 'Envío '.repeat(40).trim(), fijas[3], fijas[4], 'S/N - NIT 0 (si el cliente envía sus datos, llegan en un aviso aparte)', 'Calle larga 123 '.repeat(20).trim(), '1 × Manta 🎁 con detalle, '.repeat(30), fijas[8], fijas[9]];
    const v = M.apParametrosDe({ forma: 'pedido' }, { p10: lista });
    expect(v.reduce((n, x) => n + Array.from(x).length, 0)).toBeLessThanOrEqual(455);
    for (const [i, x] of Object.entries(fijas)) expect(v[Number(i)]).toBe(x);
    expect(v[7]).toMatch(/Pedidos/);
    sanas(v);
    for (const x of v) expect(x).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/);
  });
  it('con poco exceso se recortan solo las piezas; la dirección recién después', () => {
    const lista = ['A1', 'Bs 1', 'envío', 'Ana', '+1', '—', 'Calle Uno 10, '.repeat(6).trim(), 'pieza '.repeat(75), '—', '—'];
    const v = M.apParametrosDe({ forma: 'pedido' }, { p10: lista });
    expect(v.filter((_, i) => i !== 7)).toEqual(lista.filter((_, i) => i !== 7));
    expect(v[7]).toMatch(/detalle completo en Pedidos\)$/);
  });
  for (const k of CASOS) {
    it(`4 variables (${k.flujo}): el mensaje final con el texto real no pasa de 1.024`, () => {
      const v = M.apParametrosDe({ forma: 'respaldo' }, { p4, nota });
      expect(Array.from(llenar(RESPALDO_REAL[k.flujo]!, v)).length).toBeLessThanOrEqual(1024);
      expect(v[0]!.endsWith(nota.frase)).toBe(true);
      sanas(v);
    });
  }
  it('NEGADO: lo que cabe sale sin tocar', () => {
    const corta = ['a', 'Bs 1', 'b', 'c'];
    expect(M.apParametrosDe({ forma: 'respaldo' }, { p4: corta })).toBe(corta);
  });
  it('sin nota, un producto que no cabe termina diciendo que se recortó, sin partir un emoji', () => {
    const v = M.apParametrosDe({ forma: 'respaldo' }, { p4: ['🎁'.repeat(900), 'Bs 1', 'b', 'c'] });
    expect(v[0]).toMatch(/\(recortado; detalle completo en Pedidos\)$/);
    expect(v[0]).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
    // Corrida en un carácter, y con nota: tampoco queda medio emoji.
    for (const x of [M.apParametrosDe({ forma: 'respaldo' }, { p4: ['a' + '🎁'.repeat(900), 'Bs 1', 'b', 'c'] })[0]!,
      M.apVariables('confirmacion', { productos: 'a' + '🎁'.repeat(900), nota: { base: 'a' + '🎁'.repeat(900), frase: nota.frase } })[3]!]) expect(x).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/);
  });
  it('en la plantilla de 7, la frase de la nota tampoco se borra al recortar por el total', () => {
    const v = M.apVariables('confirmacion', { productos: largo(60), nota: { base: largo(60), frase: nota.frase }, entrega: largo(30), comprobante: largo(30), total: largo(10) });
    expect(v[3]!.endsWith(nota.frase)).toBe(true);
    expect(v[3]).toContain('(recortado; detalle completo en Pedidos)');
    expect(Array.from(M.apRellenar('confirmacion', v)).length).toBeLessThanOrEqual(1024);
  });
});

describe('factura, banco y operación dentro de los valores existentes', () => {
  const v = { numero: 'A1', nombre: 'Ana', whatsapp: '+1', productos: 'p', productosTexto: 'p', total: 'Bs 450', entrega: 'e', comprobante: 'llegó; falta confirmarlo en el banco', rotuloPedido: 'r', cotejo: 'c' };
  it('van en «Total» y «Comprobante», en la plantilla y en el texto libre', () => {
    const r = M.apAvisoConfirmacion({ ...v, factura: 'S/N - NIT 0', banco: 'Banco Uno', operacion: 'OP-778899' });
    expect(r.nueva[4]).toBe('Bs 450 · factura: S/N - NIT 0');
    expect(r.nueva[6]).toBe('llegó; falta confirmarlo en el banco · banco: Banco Uno · operación: OP-778899');
    expect(r.texto).toContain('\nTotal: Bs 450 · factura: S/N - NIT 0\n');
    expect(r.texto).toContain('\nComprobante: llegó; falta confirmarlo en el banco · banco: Banco Uno · operación: OP-778899\n');
  });
  it('NEGADO: sin esos datos no aparece ningún rótulo vacío', () => {
    for (const x of [undefined, '', '—']) {
      const r = M.apAvisoConfirmacion({ ...v, factura: x, banco: x, operacion: x });
      expect(r.texto).not.toMatch(/banco:|operación:|factura:/);
    }
  });
  it('walisuma, de punta a punta: la confirmación con comprobante los lleva (plantilla y texto libre)', () => {
    const turno = (base: Json, ventana: boolean): ResultadoTurno => {
      const lectura = { ...WA.COMPROBANTE, bancoOrigen: 'Banco Uno', transaccion: 'OP-778899' };
      const m = abrir(WA.crear({ base, medio: { clasificacion: lectura }, cotejo: { statusCode: 200, body: { estado: 'valido', importe: 450, avisarComercio: true } } as never, modeloDice: WA.entregaEnElSegundoTurno(WA.modelo('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }], entrega: WA.ENTREGA })) }), ventana, WA);
      WA.hablar(m, WA.ANA, WA.mTexto('una billetera'));
      WA.hablar(m, WA.ANA, WA.mTexto('quiero pagar'));
      m.dobles['Traer configuración'] = () => WA.panelConQr(450);
      return WA.hablar(m, WA.ANA, WA.mImagen({ caption: '' }));
    };
    const vars = plantillaDe(turno(datos({ consulta: 'APPROVED', confirmacion: 'APPROVED', pedido: 'APPROVED', respaldo: 'APPROVED' }), false)).vars;
    expect(vars[4]).toMatch(/^Bs 450 · factura: S\/N - NIT 0/);
    expect(vars[6]).toBe('llegó; falta confirmarlo en el banco · banco: Banco Uno · operación: OP-778899');
    const t = libreDe(turno(datos({ consulta: 'PENDING', confirmacion: 'PENDING', pedido: 'PENDING', respaldo: 'PENDING' }), true));
    expect(t).toMatch(/\nTotal: Bs 450 · factura: S\/N - NIT 0/);
    expect(t).toContain('\nComprobante: llegó; falta confirmarlo en el banco · banco: Banco Uno · operación: OP-778899\n');
  });
});

describe('casa-bermejo: el número de un pago por alias nunca es el monto', () => {
  it('«codigo» del aviso del alias es la referencia del pedido', () => {
    const f = readFileSync(join(RAIZ, 'Flujos/clientes/casa-bermejo/src/lib/externo-pedido.js'), 'utf8');
    expect(f).toContain('c.ficha.aliasPedidoId.slice(3)');
    expect(f).not.toContain('codigo: r.totalTexto');
  });
});
