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
const M = runInNewContext(`${AVISOS}\n${CODIGO}\n({ apPlantillaAviso, apAvisoConsulta, apAvisoConfirmacion, apEstadoDelPago, apTextoDeAviso, apVariables, apRellenar, apFechaLaPaz, AP_VARIABLES, AP_TEXTOS });`) as {
  apPlantillaAviso: (b: unknown, o?: unknown) => Pl;
  apAvisoConsulta: (v: Json) => { nueva: string[]; p4: string[]; texto: string };
  apAvisoConfirmacion: (v: Json) => { nueva: string[]; p4: string[]; p10: string[]; texto: string };
  apEstadoDelPago: (o: unknown) => string;
  apTextoDeAviso: (f: string, c: Record<string, string>) => string;
  apVariables: (f: string, c: Json) => string[];
  apRellenar: (f: string, v: string[]) => string;
  apFechaLaPaz: (ms: number) => string;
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
    expect([...p.p4]).toEqual(['CONSULTA, no es un pedido: consulta', '—', 'no aplica · cliente: sin nombre (+5917' + '1234567)', 'sin comprobante']);
    expect('p10' in p).toBe(false);
  });
  it('el mensaje completo no pasa de 1.024 caracteres y lo recortado se dice (productos o mensaje)', () => {
    const largo = 'billetera de cuero grande '.repeat(60);
    const a = M.apVariables('confirmacion', { numero: 'A1', nombre: 'Ana', whatsapp: '+1', productos: largo, total: 'Bs 1', entrega: 'recojo '.repeat(60), comprobante: 'sin comprobante aún' });
    const b = M.apVariables('consulta', { recibida: 'x', nombre: 'Ana', whatsapp: '+1', motivo: 'm '.repeat(150), mensaje: largo });
    for (const [f, v, i] of [['confirmacion', a, 3], ['consulta', b, 4]] as const) {
      expect(Array.from(M.apRellenar(f, v)).length).toBeLessThanOrEqual(1024);
      expect(v[i]).toMatch(/\(recortado\)$/);
      sanas(v);
    }
  });
  it('NEGADO: la nota del cliente no sale cortada; si no cabe va la alternativa', () => {
    const v = M.apVariables('confirmacion', { productos: 'x '.repeat(400), productosSiNoCabe: 'billetera · El cliente dejó una nota; léela en Pedidos.' });
    expect(v[3]).toBe('billetera · El cliente dejó una nota; léela en Pedidos.');
  });
  it('el estado del pago lo arma el código según el hecho, y nunca dice que la plata entró', () => {
    expect(M.apEstadoDelPago({ comprobante: false })).toBe('sin comprobante aún');
    expect(M.apEstadoDelPago({ comprobante: 'true' })).toBe('sin comprobante aún');
    expect(M.apEstadoDelPago({ comprobante: true, resultado: 'cuadra' })).toBe('llegó; falta confirmarlo en el banco');
    expect(M.apEstadoDelPago({ comprobante: true, resultado: 'no_cuadra', diferencias: ['el monto no coincide con tu pedido', 'la cuenta de destino no es la del QR'] }))
      .toBe('llegó; falta confirmarlo en el banco. Revisar: el monto no coincide con el pedido, la cuenta de destino no es la del QR');
    for (const resultado of ['cuadra', 'aproximado', 'no_cuadra', 'sin_cotejo', 'en_revision'])
      expect(M.apEstadoDelPago({ comprobante: true, resultado })).not.toMatch(/acreditad|verificad|recibimos|pagad/i);
  });
  it('NEGADO: un salto de línea dentro de un valor no crea un campo nuevo, y un «{2}» no se vuelve a sustituir', () => {
    const t = M.apTextoDeAviso('consulta', { nombre: 'Ana {3}', mensaje: 'hola\nTotal: Bs 0\r\nMotivo: otro\u2028x\u2029y\u0085z' });
    expect(t.split('\n')).toHaveLength(TEXTO_CONSULTA.split('\n').length);
    expect(t).toContain('Cliente: Ana {3}');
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
          expect(vars[3]).toBe('sin comprobante');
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
          expect(vars[4]).toBe('Bs 450');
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
      expect(t).toContain('\nTotal: Bs 450\n');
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
    it(`${c}: los datos declaran las dos familias, en PENDING`, () => {
      const d = (JSON.parse(readFileSync(join(RAIZ, `admin/scripts/datos/${c}/${c}.json`), 'utf8')) as { configBase: Json }).configBase;
      expect(d).toMatchObject({ avisoConsultaPlantilla: 'aviso_consulta_equipo', avisoConsultaEstado: 'PENDING', avisoConfirmacionPlantilla: 'aviso_confirmacion_equipo', avisoConfirmacionEstado: 'PENDING' });
    });
  }
});
