/**
 * WALISUMA, reclamo de Silvana 21/12/2026: EL RECORRIDO ENTERO con el catálogo real.
 * foto -> «0quiero 1 unidad» -> «Envio a cochabamba» -> datos (nombre, teléfono, dirección) -> pin si lo pide -> sale el QR.
 * Mensajes agregados por conversación: 0 (cada turno es UN mensaje).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, mImagen, mTexto, modelo, panelOk, textos } from './mundo';

const RAIZ = new URL('../../../../', import.meta.url);
const leer = (r: string) => readFileSync(new URL(r, RAIZ), 'utf8');
const IDS = new Map(leer('admin/scripts/datos/walisuma/skus.tsv').split('\n').slice(1).filter((l) => l.trim() !== '').map((l) => { const c = l.split('\t'); return [c[2] ?? '', c[1] ?? '']; }));
const CATALOGO_REAL: Record<string, unknown>[] = (JSON.parse(leer('admin/scripts/datos/walisuma/catalogo.json')) as { catalogo: Record<string, unknown>[] }).catalogo.map((c) => ({ id: IDS.get(String(c['nombre'])) ?? '', ...c }));
const panel = () => panelOk({ catalogo: CATALOGO_REAL.map((c) => ({ ...c })), catalogoWeb: { activo: true, derivar: false, enlace: 'https://catalogo.example.com/walisuma' } });
const NODO = 'Comparar con fotos de referencia';
const ID = String(CATALOGO_REAL.find((c) => c['nombre'] === 'Llavero de lagarto')?.['id'] ?? '');
const LINEAS = [{ id: ID, cantidad: 1 }];
const COMPLETA = { modo: 'Envío nacional', ciudad: 'Cochabamba', direccion: 'Av. Heroínas 345, centro', nombre: 'Ana Pérez', telefono: '71234567' };
const hayQr = (t: ReturnType<typeof hablar>) => t.mensajes.some((x) => x.tipo === 'image');
const pideUbicacion = (t: ReturnType<typeof hablar>) => (t.mensajes[0]?.payload['interactive'] as { type?: string } | undefined)?.type === 'location_request_message';

describe('el recorrido entero de Silvana', () => {
  it('foto -> «0quiero 1 unidad» -> «Envio a cochabamba» -> datos -> (pin) -> QR, sin derivar a nadie', () => {
    expect(ID).not.toBe('');
    let n = 0;
    const turnos = [
      modelo('Anotado: 1 Llavero de lagarto. ¿Cómo desea recibirlo?', { lineas: LINEAS }),
      modelo('Lo verá nuestra encargada.', { lineas: LINEAS, quiereHablar: true }),
      modelo('Perfecto, ya tenemos sus datos.', { lineas: LINEAS, entrega: COMPLETA }),
    ];
    const m = crear({
      panel: panel(),
      medio: { clasificacion: { categoria: 'foto', texto: '', titular_principal: '', descripcion: 'un llavero' } } as never,
      dobles: { [NODO]: () => ({ ok: true, ref: 'camp-x', tipo: 'piezas', piezas: ['llavero-de-lagarto'], sugerencia: null, motivo: null, texto: null }) as never },
      modeloDice: () => turnos[Math.min(n++, turnos.length - 1)] as Record<string, unknown>,
    });
    const t1 = hablar(m, ANA, mImagen({ caption: 'es de ustedes?' }));
    expect(textos(t1).join(' ')).toContain('¿Cuántas unidades desea?');
    const t2 = hablar(m, ANA, mTexto('0quiero 1 unidad'));
    expect(t2.avisos).toHaveLength(0);
    const t3 = hablar(m, ANA, mTexto('Envio a cochabamba'));
    expect(t3.avisos).toHaveLength(0);
    expect(JSON.stringify(t3.mensajes[0]?.payload ?? {})).not.toContain('wa.me');
    expect(textos(t3).join(' ')).toMatch(/Llavero de lagarto/);
    const t4 = hablar(m, ANA, mTexto('Ana Pérez, 71234567, Av. Heroínas 345, centro'));
    expect(t4.avisos).toHaveLength(0);
    expect(hayQr(t4) || pideUbicacion(t4)).toBe(true);
    const fin = hayQr(t4) ? t4 : hablar(m, ANA, { type: 'location', location: { latitude: -17.39, longitude: -66.16 } });
    expect(hayQr(fin)).toBe(true);
  });
});
