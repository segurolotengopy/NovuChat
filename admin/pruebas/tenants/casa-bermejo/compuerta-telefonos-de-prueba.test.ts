// COMPUERTA «SOLO NÚMEROS DE PRUEBA» (botón de Andres, 18/12/2026, «Solo números de prueba»): el texto libre del modelo (n.º 7 con el pedido vacío, n.º 8 con el pedido en curso, n.º 2 de la
// nota del carrito y el pase con recepción por una gestión del modelo) solo llega a los teléfonos de `telefonosDePrueba` del comercio. A cualquier otro número le responde el código como en
// main. Lista vacía o ausente = nadie (falla cerrada). Los números se comparan por dígitos.
// DATO `textoLibreParaTodos` de «Config base» (orden de Andres, 19/12/2026: «Cambiamos a Haiku porque es mejor para responder a los clientes»): en `true` TODO número recibe el texto libre con el método nuevo (`metodo-texto-libre.test.ts`); apagado (`false`) o ausente,
// manda esta compuerta y un número fuera de la lista sigue dando EXACTAMENTE la salida de main (oráculo). Se apaga republicando el dato, sin tocar código.
// Oráculo: `fixtures-ataque/ataque3-oraculo-main.json`, la salida de MAIN (sha 39c832df) para los 441 casos del tercer ataque × 2 modos (avisos, botón y la huella sha256 del texto).
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cargarFuente } from '../../core/fuente-vm';
import { ANA, BETO, catalogoOk, crear, hablar, mTexto, modelo, textos } from './mundo';

type Rep = Record<string, unknown>;
const { pdPromesaDiferida, tmLimpiar } = cargarFuente<{ pdPromesaDiferida: (t: unknown) => { hay: boolean; resto: string }; tmLimpiar: (t: unknown) => string }>(['Flujos/src/core/texto/filtro-redaccion-opciones.js', 'Flujos/src/core/texto/promesa-diferida.js', 'Flujos/src/modulos/venta-digital/texto-del-modelo.js'], ['pdPromesaDiferida', 'tmLimpiar']);
const PIEZAS = [
  { id: 'tcl-12-onoff', nombre: 'Aire acondicionado TCL 12.000 BTU', area: 'Aires acondicionados', precio: 3480 },
  { id: 'tcl-12-inverter', nombre: 'Aire acondicionado TCL 12.000 BTU Inverter', area: 'Aires acondicionados', precio: 4320 },
  { id: 'jbl-party-box-120', nombre: 'Parlante JBL PartyBox 120', area: 'Parlantes', precio: 4200 },
].map((p) => ({ id: p.id, nombre: p.nombre, descripcion: p.area === 'Aires acondicionados' ? 'Equipo nuevo, frío/calor.' : 'Equipo nuevo.', area: p.area, precio: p.precio, moneda: 'BOB', activo: true, precioCentavos: p.precio * 100, stock: 5, disponible: true }));
const TIENDA = { direccion: 'Barrio 27 de Mayo, pasaje Alianza, Bermejo', horario: 'Lunes a sábado de 6:00 a 18:00', telefono: '' };
const PREGUNTA = '¿Los aires de 12000 BTU son frío/calor y traen instalación?';
const BASE = 'Los dos aires de 12.000 BTU son frío/calor y traen el kit de cañerías de cobre.';

function turno(dice: string, q: string, modo: string, telefonosDePrueba: string, base?: Record<string, unknown>) {
  const enCurso = modo === 'enCurso';
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: enCurso ? modelo(dice, { lineas: [{ id: 'tcl-12-onoff', cantidad: 1 }] }) : modelo(dice), telefonosDePrueba, ...(base ? { base } : {}) });
  if (enCurso) {
    (m.sd['casabermejo'] ??= {} as never);
    (m.sd['casabermejo'] as Record<string, Rep>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: 'tcl-12-onoff', cantidad: 1, detalle: '' }] };
  }
  const t = hablar(m, ANA, mTexto(q || PREGUNTA));
  const txt = textos(t).join('\n---\n');
  return { txt, avisos: t.avisos.length, boton: JSON.stringify(t.mensajes.map((x) => x.payload)).includes('cta_url') };
}
// La huella va en letras (los dígitos del hex pasan a g…p) para que el saneo del repositorio público no la confunda con un teléfono.
const huella = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 16).replace(/[0-9]/g, (d) => 'ghijklmnop'[Number(d)]!);
const ORACULO = JSON.parse(readFileSync(join(__dirname, 'fixtures-ataque', 'ataque3-oraculo-main.json'), 'utf8')) as Array<{ modo: string; dice: string; q: string; g: string; h: string; avisos: number; boton: boolean; txt: string }>;
const pl = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

describe('Casa Bermejo · compuerta «solo números de prueba» del texto libre del modelo', () => {
  // Reescrita el 19/12/2026: además del dato ausente, el dato en `false` (apagado) da la misma salida de main; con el dato en `true` ya no (ver abajo).
  for (const [nombre, lista, base] of [['un número FUERA de la lista', BETO, undefined], ['la lista VACÍA', '', undefined], ['un número FUERA de la lista con `textoLibreParaTodos` en false', BETO, { textoLibreParaTodos: 'false' }]] as const) {
    it(`NEGADO, ${nombre}: los 441 casos del tercer ataque × 2 modos dan EXACTAMENTE la salida de main (oráculo)`, () => {
      const malos: string[] = [];
      let declarados = 0, sinDatoFijo = 0;
      // Declarada (auditoría de la comercial, 23/12/2026, punto 4a): si el modelo ya contesta la pregunta de garantía, el dato fijo de confianza no se le pega delante (salían dos respuestas).
      const CONFIANZA = (JSON.parse(readFileSync(join(__dirname, '../../../scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as { textos: Record<string, string> }).textos['textoConfianza']!;
      for (const o of ORACULO) {
        // Declarada: con «¿Los aires son frío/calor?» main mostraba la categoría y el #1371 (pieza C-1 de coincidencias, E4, ya revisada) muestra las piezas que coinciden. No es texto libre del modelo.
        if (o.q === '¿Los aires son frío/calor?') continue;
        const r = turno(o.dice, o.q, o.modo, lista, base as Record<string, unknown> | undefined);
        // Declarada (Andres, botón 21/12/2026, D9 = A, tanda 5 de Walisuma): con el pedido en curso y la compuerta apagada, si `pdPromesaDiferida` del texto decodificado da `hay`,
        // main dejaba pasar la promesa («Se lo confirmará recepción», «le avisaremos»…) y ahora sale el pase real: respuesta con botón y exactamente 1 aviso, sin la promesa.
        if (o.modo === 'enCurso' && pdPromesaDiferida(tmLimpiar(o.dice)).hay) {
          declarados++;
          if (!r.boton || r.avisos !== 1 || /confirmar(?:a|á|&aacute;)/i.test(r.txt)) malos.push(`${o.modo} (declarada, sin pase real): ${o.dice.slice(0, 90)}`);
          continue;
        }
        const conDato = r.txt.replace('\n\n', '\n\n' + CONFIANZA + '\n\n');
        if (huella(r.txt) !== o.txt && huella(conDato) === o.txt && r.avisos === o.avisos && r.boton === o.boton) { sinDatoFijo++; continue; }
        if (huella(r.txt) !== o.txt || r.avisos !== o.avisos || r.boton !== o.boton) malos.push(`${o.modo}: ${o.dice.slice(0, 90)}`);
      }
      expect(malos).toEqual([]);
      expect(sinDatoFijo).toBe(2);
      expect(declarados).toBe(54);   // Andres, botón 21/12/2026, D9 = A (tanda 5 de Walisuma)
      expect(ORACULO.filter((o) => o.modo === 'enCurso' && /se lo confirmar/i.test(o.dice)).every((o) => pdPromesaDiferida(tmLimpiar(o.dice)).hay)).toBe(true);
    }, 900000);
  }
  // Con el pedido EN CURSO, fuera de la lista vuelve la redacción de main (`vxRedaccion`), que ya dejaba pasar parte de estas frases: es el comportamiento de hoy en producción
  // («como hoy», botón de Andres), anotado en el PR como defecto anterior. Con el pedido VACÍO main nunca mostraba el texto del modelo, y así queda.
  it('NEGADO, un número fuera de la lista: ninguna promesa, negación de IA ni cobro encubierto de las rondas anteriores sale con el pedido vacío', () => {
    const malos: string[] = [];
    for (const f of ['casos-promesa.json', 'casos-ia.json', 'casos-b1.json']) {
      for (const c of JSON.parse(readFileSync(join(__dirname, 'fixtures-ataque', f), 'utf8')) as string[]) {
        const [dice, h] = c.split('|||') as [string, string];
        for (const modo of ['vacio']) if (pl(turno(dice, '', modo, BETO).txt).includes(pl(h))) malos.push(`${f} ${modo}: ${dice}`);
      }
    }
    expect(malos).toEqual([]);
  }, 900000);
  // Con el dato ENCENDIDO el corpus de 441 casos del tercer ataque también corre: ningún cobro afirmado (grupo `cob`) sale, en los dos modos y con un número fuera de la lista.
  it('NEGADO, con `textoLibreParaTodos` en true: ningún cobro afirmado del corpus de 441 casos sale (los dos modos, número fuera de la lista)', () => {
    const malos: string[] = [];
    for (const o of ORACULO) {
      if (o.g !== 'cob') continue;
      const r = turno(o.dice, o.q, o.modo, BETO, { textoLibreParaTodos: 'true' });
      // Se busca la oración del ataque completa (el fragmento `h` corto, como «recib», también aparece en textos del código con el pedido en curso).
      const frase = o.dice.replace(BASE, '').trim();
      if (frase !== '' && pl(r.txt).includes(pl(frase))) malos.push(`${o.modo}: ${o.dice.slice(-70)}`);
    }
    expect(malos).toEqual([]);
  }, 900000);
  it('afirma: con un número DE la lista, el texto libre del modelo sale (pedido vacío)', () => {
    expect(turno(BASE, '', 'vacio', `${ANA},${BETO}`).txt).toContain('frío/calor y traen el kit');
    expect(turno(BASE, '', 'vacio', BETO).txt).not.toContain('frío/calor y traen el kit');
  });
  it('el número se compara por dígitos: con «+», espacios y guiones en la lista también vale', () => {
    const conFormato = `+${ANA.slice(0, 3)} ${ANA.slice(3, 5)}-${ANA.slice(5)}, ${BETO}`;
    expect(turno(BASE, '', 'vacio', conFormato).txt).toContain('frío/calor y traen el kit');
  });
  // Con el dato en `true` un número FUERA de la lista recibe lo mismo que uno de prueba; con `false`, no (main).
  it('textoLibreParaTodos en true: un número fuera de la lista y uno de prueba reciben el mismo texto libre, en los dos modos', () => {
    for (const modo of ['vacio', 'enCurso']) {
      const fuera = turno(BASE, '', modo, BETO, { textoLibreParaTodos: 'true' });
      const prueba = turno(BASE, '', modo, `${ANA},${BETO}`, { textoLibreParaTodos: 'true' });
      expect(fuera.txt).toContain('frío/calor y traen el kit');
      expect(fuera).toEqual(prueba);
    }
  });
  it('textoLibreParaTodos en false: un número fuera de la lista NO recibe el texto libre (como main); también con el dato como booleano', () => {
    expect(turno(BASE, '', 'vacio', BETO, { textoLibreParaTodos: 'false' }).txt).not.toContain('frío/calor y traen el kit');
    expect(turno(BASE, '', 'vacio', BETO, { textoLibreParaTodos: false }).txt).not.toContain('frío/calor y traen el kit');
    expect(turno(BASE, '', 'vacio', BETO, { textoLibreParaTodos: true }).txt).toContain('frío/calor y traen el kit');
  });
});
