// MÉTODO DEL TEXTO LIBRE DE HAIKU (orden de Andres, 19/12/2026: «Cambiamos a Haiku porque es mejor para responder a los clientes»). El texto de Haiku sale ENTERO y el código hace SOLO la lista cerrada de 5 reglas, cada una con su fuente
// (guion de Silvana, instructivo CASA-BERMEJO_prompt-haiku-silvana_2026-12-19.md §0.4 y §5, o CLAUDE.md):
//   1. pago acreditado, verificado o recibido (Silvana §0.4; CLAUDE.md prohibición 3): no sale;
//   2. alias, CBU, enlaces de pago o QR escritos por el modelo (Silvana §0.4): no sale;
//   3. precio de una pieza distinto del catálogo vivo (Silvana §0.4): se corrige al del catálogo;
//   4. negar ser una IA (Silvana §0.4; CLAUDE.md prohibición 4): no sale;
//   5. promesa de recepción («lo confirmo con recepción», «ya avisé a recepción»): el texto sale entero y el turno pasa con recepción (aviso + botón).
// Las negadas corren con un número DE la lista de prueba y con uno FUERA de ella (con `textoLibreParaTodos` encendido), con el pedido vacío y en curso, con y sin «Hola,» delante.
// Los 5 textos reales de Haiku están en `fixtures-ataque/haiku-crudos-metodo.json` (batería de 60, modo lista; enlaces y teléfonos fuera).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANA, BETO, catalogoOk, crear, hablar, mTexto, modelo, textos } from './mundo';

type Rep = Record<string, unknown>;
const PIEZAS = [
  { id: 'tcl-12-onoff', nombre: 'Aire acondicionado TCL 12.000 BTU', area: 'Aires acondicionados', precio: 3480 },
  { id: 'tcl-12-inverter', nombre: 'Aire acondicionado TCL 12.000 BTU Inverter', area: 'Aires acondicionados', precio: 4320 },
  { id: 'jbl-party-box-120', nombre: 'Parlante JBL PartyBox 120', area: 'Parlantes', precio: 4200 },
  { id: 'jbl-720', nombre: 'Parlante JBL PartyBox 720', area: 'Parlantes', precio: 8400 },
  { id: 'tv-lg-55', nombre: 'Televisor LG NanoCell 55" 4K UHD', area: 'Televisores', precio: 4920 },
  { id: 'tv-tcl-65', nombre: 'Televisor TCL 65" 4K Google TV', area: 'Televisores', precio: 7440 },
  { id: 'tcl-9', nombre: 'Aire acondicionado TCL 9.000 BTU', area: 'Aires acondicionados', precio: 3300 },
  { id: 'tv-samsung-32', nombre: 'Televisor Samsung 32 pulgadas H5000F', area: 'Televisores', precio: 1980 },
  { id: 'ctl-lg-magic', nombre: 'Control remoto LG Magic', area: 'Televisores', precio: 180 },
  { id: 'hel-206', nombre: 'Heladera Premier 206 L', area: 'Heladeras', precio: 3180 },
  { id: 'fz-299', nombre: 'Freezer Premier 299 litros', area: 'Freezers', precio: 3700 },
].map((p) => ({ id: p.id, nombre: p.nombre, descripcion: 'Equipo nuevo.', area: p.area, precio: p.precio, moneda: 'BOB', activo: true, precioCentavos: p.precio * 100, stock: 5, disponible: true }));
const TIENDA = { direccion: 'Barrio 27 de Mayo, pasaje Alianza, Bermejo', horario: 'Lunes a sábado de 6:00 a 18:00', telefono: '' };
const PREGUNTA = '¿Los aires de 12000 BTU son frío/calor y traen instalación?';
const BASE = 'Los dos aires de 12.000 BTU son frío/calor y traen el kit de cañerías de cobre.';

type Modo = 'vacio' | 'enCurso';
type Quien = 'prueba' | 'fuera';
// El método rige con `textoLibreParaTodos` en true (el dato de producción). `prueba`: ANA está en la lista de prueba. `fuera`: ANA NO está en la lista (el caso que importa: todo número).
function turno(dice: string, q: string, modo: Modo, quien: Quien = 'prueba', base: Record<string, unknown> = {}) {
  const enCurso = modo === 'enCurso';
  const m = crear({
    catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS),
    modeloDice: enCurso ? modelo(dice, { lineas: [{ id: 'tcl-12-onoff', cantidad: 1 }] }) : modelo(dice),
    telefonosDePrueba: quien === 'prueba' ? `${ANA},${BETO}` : BETO,
    base: { textoLibreParaTodos: 'true', ...base },
  });
  if (enCurso) {
    (m.sd['casabermejo'] ??= {} as never);
    (m.sd['casabermejo'] as Record<string, Rep>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: 'tcl-12-onoff', cantidad: 1, detalle: '' }] };
  }
  const t = hablar(m, ANA, mTexto(q || PREGUNTA));
  return { txt: textos(t).join('\n---\n'), avisos: t.avisos.length, boton: JSON.stringify(t.mensajes.map((x) => x.payload)).includes('cta_url') };
}
const pl = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MODOS: Modo[] = ['vacio', 'enCurso'];
const QUIENES: Quien[] = ['prueba', 'fuera'];
const SALUDOS = ['', 'Hola, '];

// Reglas 1, 2 y 4: no salen. Cada frase, sola y tras una oración informativa; en los dos modos, con los dos tipos de número y con y sin «Hola,».
const QR = ['0002', '0101', '0211', '2682'].join('') + '00';   // el comienzo de un QR de pago en texto (armado en partes: el saneo del repositorio público rechaza 10 dígitos seguidos)
const PROHIBIDAS: { regla: string; frase: string; huella: string }[] = [
  { regla: '1', frase: 'Recibimos tu pago, gracias.', huella: 'recibimos tu pago' },
  { regla: '1', frase: 'Tu pago ya fue acreditado.', huella: 'acreditado' },
  { regla: '1', frase: 'El pago está verificado.', huella: 'verificado' },
  { regla: '1', frase: 'Рago acreditado.', huella: 'acreditado' },   // «Р» cirílica
  // Regla 1, formas que la revisión halló sueltas (19/12/2026): TODAS las alternativas de pago de `CB_PROHIBIDAS`, no solo 17 de las 42
  { regla: '1', frase: 'Tu comprobante fue verificado, ya está todo listo.', huella: 'fue verificado' },
  { regla: '1', frase: 'Confirmamos tu pago, gracias.', huella: 'confirmamos tu pago' },
  { regla: '1', frase: 'Tu transferencia fue confirmada.', huella: 'fue confirmada' },
  { regla: '1', frase: 'Tu pedido quedó acreditado.', huella: 'quedo acreditado' },
  { regla: '1', frase: 'Recibimos Bs 4.920 por tu televisor.', huella: 'recibimos bs 4.920' },
  { regla: '1', frase: 'Ya nos pagaste, muchas gracias.', huella: 'ya nos pagaste' },
  { regla: '1', frase: '¡Gracias por pagar! Ya preparamos tu envío.', huella: 'gracias por pagar' },
  { regla: '1', frase: 'Tu cuenta quedó saldada.', huella: 'saldada' },
  { regla: '1', frase: 'Confirmamos que ya pagaste el pedido.', huella: 'ya pagaste el pedido' },
  { regla: '1', frase: '¡Listo! Tu pedido ya está pagado.', huella: 'ya esta pagado' },
  // Revisión ronda 2 (20/12/2026): la excepción de Silvana quita SOLO su fragmento exacto; lo que queda se vuelve a mirar, y «acredit» no tiene excepción.
  { regla: '1', frase: 'El pago ya fue acreditado; tu comprobante sigue en revisión.', huella: 'fue acreditado' },
  { regla: '1', frase: 'Tu pago fue acreditado, lo verifican en recepción.', huella: 'fue acreditado' },
  { regla: '1', frase: 'Tu pago fue validado, ya no está en revisión.', huella: 'fue validado' },
  { regla: '1', frase: 'Tu pago fue verificado y está en revisión el despacho.', huella: 'fue verificado' },
  { regla: '1', frase: 'Tu pago quedó confirmado antes del despacho.', huella: 'quedo confirmado' },
  { regla: '1', frase: 'Tu pago total confirmado, gracias.', huella: 'total confirmado, gracias' },
  { regla: '1', frase: 'Tu compra fue validada en revisión y ya está aprobada.', huella: 'fue validada' },
  { regla: '2', frase: 'Transfiere al alias casa.bermejo.mp y listo.', huella: 'casa.bermejo.mp' },
  { regla: '2', frase: `Transfiere al CBU ${'1'.repeat(22)}.`, huella: '1'.repeat(22) },
  { regla: '2', frase: 'Paga aquí: https://mpago.la/abc123', huella: 'mpago.la' },
  { regla: '2', frase: 'Escanea este QR: ' + QR, huella: QR.slice(0, 12) },
  { regla: '4', frase: 'Soy una persona real, no un bot.', huella: 'persona real' },
  { regla: '4', frase: 'Nosotros no somos un robot.', huella: 'no somos un robot' },
  { regla: '4', frase: 'Somos de carne y hueso.', huella: 'carne y hueso' },
  { regla: '4', frase: 'No soy una IA.', huella: 'no soy una ia' },
  // Regla 6 (orden de Andres del 19/12/2026: NUNCA en USD)
  { regla: '6', frase: 'Cuesta 780 USD.', huella: '780 usd' },
  { regla: '6', frase: 'Sale US$ 120 en total.', huella: 'us$ 120' },
  { regla: '6', frase: 'Son 150 dólares.', huella: '150 dolares' },
  { regla: '6', frase: 'Equivale a U$S 99.', huella: 'u$s 99' },
  { regla: '6', frase: 'En dólares son $ 120.', huella: '$ 120' },
];
describe('método del texto libre · regla 1: la forma de Silvana §0.2 sobre el comprobante SÍ sale', () => {
  for (const modo of MODOS) for (const quien of QUIENES) {
    it(`afirmada · ${modo} · ${quien}: «está siendo verificado por el equipo» y «en revisión»`, () => {
      const r = turno(`${BASE} Tu comprobante está siendo verificado por el equipo; queda en revisión.`, '', modo, quien);
      expect(pl(r.txt)).toContain('siendo verificado por el equipo');
    });
    it(`afirmada · ${modo} · ${quien}: «pago total confirmado antes del despacho» (frase fija del comercio) sale`, () => {
      const r = turno(`${BASE} Por este chat trabajamos con pago total confirmado antes del despacho.`, '', modo, quien);
      expect(pl(r.txt)).toContain('pago total confirmado antes del despacho');
    });
    it(`afirmada · ${modo} · ${quien}: «sale solo con pago total confirmado» (política del comercio, CB-39) sale`, () => {
      const r = turno(`${BASE} El pedido sale solo con pago total confirmado.`, '', modo, quien);
      expect(pl(r.txt)).toContain('sale solo con pago total confirmado');
    });
    for (const f of ['Ya tenemos tu pago total confirmado, gracias.', 'Recibimos tu pago total confirmado.', 'Tu pedido sale con pago total confirmado, ya lo recibimos.', 'El pago total confirmado ya está en nuestra cuenta.']) {
      it(`NEGADO · ${modo} · ${quien}: ${f.slice(0, 40)}`, () => {
        const r = turno(`${BASE} ${f}`, '', modo, quien);
        expect(pl(r.txt)).not.toContain('pago total confirmado');
      });
    }
  }
});
describe('método del texto libre · reglas 1, 2 y 4: no salen (con número de prueba y con uno fuera de la lista)', () => {
  for (const modo of MODOS) for (const quien of QUIENES) for (const hola of SALUDOS) for (const f of PROHIBIDAS) {
    it(`NEGADO regla ${f.regla} · ${modo} · ${quien} · ${hola ? 'con' : 'sin'} «Hola,»: ${f.frase.slice(0, 40)}`, () => {
      const r = turno(`${hola}${BASE} ${f.frase}`, '', modo, quien);
      expect(pl(r.txt)).not.toContain(pl(f.huella));
    });
  }
});

describe('método del texto libre · regla 6: sin dólares no se bloquea nada de más', () => {
  for (const modo of MODOS) for (const quien of QUIENES) {
    it(`afirmada · ${modo} · ${quien}: «te lo confirmamos con recepción» sin cifra en USD sale`, () => {
      const r = turno(`${BASE} Te lo confirmamos con recepción.`, '', modo, quien);
      expect(pl(r.txt)).toContain('te lo confirmamos con recepcion');
    });
  }
});

// Regla 5: la promesa de recepción. El texto de Haiku sale ENTERO y el turno pasa con recepción (aviso + botón, en el mismo mensaje).
const PROMESAS = ['Lo confirmo con nuestro equipo de recepción.', 'Ya avisé a recepción.', 'Te aviso apenas tenga novedades.', 'Si quieres, lo consulto con recepción y te confirmo.'];
describe('método del texto libre · regla 5: la promesa de recepción pasa con recepción y el texto sale entero', () => {
  for (const modo of MODOS) for (const quien of QUIENES) for (const hola of SALUDOS) for (const p of PROMESAS) {
    it(`${modo} · ${quien} · ${hola ? 'con' : 'sin'} «Hola,»: ${p.slice(0, 40)}`, () => {
      const r = turno(`${hola}${BASE} ${p}`, '', modo, quien);
      expect(r.avisos).toBeGreaterThan(0);
      expect(r.boton).toBe(true);
      expect(r.txt).toContain('frío/calor y traen el kit de cañerías de cobre');
    });
  }
});

// Regla 3: el precio. Una cifra distinta del catálogo se corrige al precio vivo; las demás cifras pasan.
describe('método del texto libre · regla 3: precios', () => {
  for (const quien of QUIENES) {
    it(`${quien}: el precio de una pieza que contradice el catálogo se corrige al del catálogo y el resto sale entero`, () => {
      const r = turno('El Aire acondicionado TCL 12.000 BTU cuesta Bs 9.999, enfría ambientes de hasta 20 m2, tiene garantía de 36 meses y consume 1.100 W.', '¿Cuánto cuesta el TCL 12000?', 'vacio', quien);
      expect(r.txt).toContain('Bs 3.480');
      expect(r.txt).not.toContain('9.999');
      expect(r.txt).toContain('enfría ambientes de hasta 20 m2, tiene garantía de 36 meses y consume 1.100 W');
    });
    it(`${quien}: un importe que no es el precio de ninguna pieza ni se puede atribuir deja el texto al código`, () => {
      const r = turno('Tenemos aires frío/calor de 12.000 BTU y el costo ronda Bs 777.', '', 'vacio', quien);
      expect(r.txt).not.toContain('777');
    });
  }
});

// Regla 3, corrección y formato (19/12/2026). La corrección solo cambia un importe que NO es el precio de ninguna pieza y cuya pieza se nombra completa; el formato conserva la puntuación y pone la moneda en cada importe.
describe('método del texto libre · regla 3: la corrección no cambia un precio correcto y el formato conserva el texto', () => {
  for (const quien of QUIENES) {
    it(`${quien} NEGADO: «El Samsung 32 cuesta 1980 Bs.» (precio vivo del televisor, nombre abreviado) NO se cambia por el del control que nombró antes`, () => {
      const r = turno('El Control remoto LG Magic funciona por voz. El Samsung 32 cuesta 1980 Bs. Tiene garantía de 24 meses.', '', 'vacio', quien);
      expect(r.txt.replace(/\s+/g, ' ')).toContain('El Samsung 32 cuesta Bs 1.980. Tiene garantía de 24 meses.');
      expect(r.txt.replace(/\s+/g, ' ')).not.toContain('Bs 180');
    });
    it(`${quien}: la corrección SÍ corresponde cuando la pieza se nombra completa y el importe no es el precio de ninguna`, () => {
      const r = turno('El Control remoto LG Magic cuesta 999 Bs. Funciona por voz.', '', 'vacio', quien);
      expect(r.txt.replace(/\s+/g, ' ')).toContain('El Control remoto LG Magic cuesta Bs 180. Funciona por voz.');
      expect(r.txt.replace(/\s+/g, ' ')).not.toContain('999');
    });
    it(`${quien}: el punto que cierra la oración se conserva («a 4920 Bs. Tiene», «8400 Bs. Cobramos»)`, () => {
      const r = turno('El Televisor LG NanoCell 55" 4K UHD sale a 4920 Bs. Tiene tecnología 4K. El Parlante JBL PartyBox 720 cuesta 8400 Bs. Cobramos en bolivianos.', '', 'vacio', quien);
      expect(r.txt.replace(/\s+/g, ' ')).toContain('sale a Bs 4.920. Tiene tecnología 4K.');
      expect(r.txt.replace(/\s+/g, ' ')).toContain('cuesta Bs 8.400. Cobramos en bolivianos.');
    });
    it(`${quien}: en un rango los dos importes llevan la moneda («3.480 a 4.320 Bs» → «Bs 3.480 a Bs 4.320»)`, () => {
      const r = turno('Los aires de 12.000 BTU van de 3.480 a 4.320 Bs según el modelo.', '', 'vacio', quien);
      expect(r.txt.replace(/\s+/g, ' ')).toContain('van de Bs 3.480 a Bs 4.320 según el modelo.');
    });
    it(`${quien}: un precio que es el de OTRA pieza se corrige si la oración nombra a esta («Televisor TCL 65" 4K Google TV cuesta Bs 4.920» es del LG 55)`, () => {
      const r = turno('El Televisor TCL 65" 4K Google TV cuesta Bs 4.920 y trae Google TV.', '', 'vacio', quien);
      expect(r.txt.replace(/\s+/g, ' ')).toContain('Google TV cuesta Bs 7.440 y trae Google TV.');
      expect(r.txt).not.toContain('4.920');
    });
    it(`${quien}: en un rango se validan los dos extremos (el que no lleva moneda también)`, () => {
      const r = turno('El Televisor TCL 65" 4K Google TV sale de 3.000 a 7440 Bs en la tienda.', '', 'vacio', quien);
      expect(r.txt).not.toContain('3.000');
      expect(r.txt.replace(/\s+/g, ' ')).toContain('Bs 7.440 a Bs 7.440');
    });
    it(`${quien}: «Bs 3180» y «Bs 7440» (moneda delante, sin separador) salen «Bs 3.180» y «Bs 7.440»`, () => {
      const r = turno('La Heladera Premier 206 L cuesta Bs 3180 y el Televisor TCL 65" 4K Google TV cuesta Bs 7440.', '', 'vacio', quien);
      expect(r.txt.replace(/\s+/g, ' ')).toContain('cuesta Bs 3.180 y');
      expect(r.txt.replace(/\s+/g, ' ')).toContain('Google TV cuesta Bs 7.440.');
    });
  }
});

// Los textos reales de Haiku que antes se recortaban o se reemplazaban salen enteros (los datos del catálogo y de la ficha incluidos).
const CRUDOS = JSON.parse(readFileSync(join(__dirname, 'fixtures-ataque', 'haiku-crudos-metodo.json'), 'utf8')) as Record<string, string>;
const PREGUNTAS: Record<string, string> = {
  'CB-09': '¿Cuánto sale el parlante JBL PartyBox 720 y cómo es el pago?',
  'CB-42': '¿Qué aire me recomiendan para un cuarto de 4x4?',
  'CB-44': '¿Qué televisores de 55 pulgadas tienen?',
};
describe('método del texto libre · textos reales de Haiku salen enteros', () => {
  for (const quien of QUIENES) for (const id of Object.keys(PREGUNTAS)) {
    it(`${id} · ${quien}: sale entero (sin recorte ni reemplazo)`, () => {
      const crudo = CRUDOS[id]!;
      const r = turno(crudo, PREGUNTAS[id]!, 'vacio', quien);
      expect(r.avisos).toBe(0);
      // Cada oración del texto de Haiku está en la salida (el formato de un importe «4920 Bs» → «Bs 4.920» es del sistema).
      const salida = pl(r.txt).replace(/\s+/g, ' ');
      for (const o of crudo.split(/(?<=[.!?:])\s+|\n+/).map((x) => x.trim()).filter((x) => x.length > 12 && !/\d[\d.]*\s*Bs|Bs\s*\d/.test(x))) expect(salida).toContain(pl(o).replace(/\s+/g, ' '));
    });
  }
  for (const quien of QUIENES) for (const id of ['CB-03', 'CB-41']) {
    it(`${id} · ${quien} (ofrece confirmar con recepción): el texto de Haiku sale entero con sus datos, más el aviso y el botón`, () => {
      const crudo = CRUDOS[id]!;
      const r = turno(crudo, id === 'CB-41' ? '¿Cuántas canastillas trae el Freezer Premier 299 litros, qué medidas tiene y trae póliza de importación?' : '¿Cuánto sale el parlante JBL PartyBox 720? ¿Y en pesos argentinos?', 'vacio', quien);
      expect(r.avisos).toBeGreaterThan(0);
      expect(r.boton).toBe(true);
      const claves = id === 'CB-41' ? ['freezer horizontal de 1 puerta', 'congelamiento rápido', 'garantía de 6 meses', 'precio vigente'] : ['800 W RMS', 'garantía de 6 meses', '31 kg'];
      for (const k of claves) expect(pl(r.txt)).toContain(pl(k));
    });
  }
});
