/**
 * E5, agente D, commit 2 (18/12/2026): los DATOS de los ajustes n.º 4, 5 y 10 de Silvana (botón de Andres 17/12/2026) en `fragmentos/D.json`: textos de envío por destino, lista de lugares, lista de exclusión,
 * recordatorio y anulación del QR abierto, retomar los datos y la pregunta del nombre en envíos. El repositorio es PÚBLICO: ni un teléfono, ni un enlace, ni el enlace del grupo. Se prueba NEGANDO.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
type Datos = { frases: Record<string, string>; catalogoExterno: { lugaresDeEnvio: Record<string, string[]>; noEsProducto: string[] } };
const D = JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo/fragmentos/D.json'), 'utf8')) as Datos;
const P = cargarFuente<Record<string, Fn>>([join(RAIZ_REPO, 'Flujos/src/core/texto/frase.js'), join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital/carrito.js'), join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital/entrega-deducida.js'), join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital/envio-por-destino.js')], ['ctFrase', 'vcNorm', 'evDestino', 'evTextoDeEnvio', 'evSoloExclusion', 'edModoDeTexto']);
const frase = (k: string, v: Record<string, string> = {}): string => P['ctFrase']!(D.frases[k], v);
const TODO = JSON.stringify(D);

describe('los datos de los ajustes de Silvana', () => {
  it('cada texto en tuteo tiene su par de usted', () => {
    for (const k of Object.keys(D.frases)) if (k.endsWith('Tu')) expect(D.frases[k.slice(0, -2) + 'Usted'], k).toBeTruthy();
    for (const k of Object.keys(D.frases)) if (k.endsWith('Usted')) expect(D.frases[k.slice(0, -5) + 'Tu'], k).toBeTruthy();
  });
  it('NEGADO: el repositorio es público: sin teléfonos, sin enlaces y sin marcadores de enlace real', () => {
    expect(TODO).not.toMatch(/\d{8,}/);
    expect(TODO).not.toMatch(/https?:|www\.|chat\.whatsapp|wa\.me|google\.com\/maps/i);
  });
  it('NEGADO: ningún texto afirma un pago ni dice «solo Bolivia» ni niega ser una IA', () => {
    for (const [k, t] of Object.entries(D.frases)) {
      expect(t, k).not.toMatch(/acreditad|verificad[oa] (el|tu|su) pago|recibimos (tu|su) pago/i);
      expect(t, k).not.toMatch(/solo (?:dentro de|en) bolivia|dentro de bolivia/i);
      expect(t, k).not.toMatch(/no soy (?:una )?(?:ia|inteligencia|bot)/i);
    }
  });
  it('el texto de Argentina nombra el pasero, Aguas Blancas y las seis empresas; el de Bolivia, flota o transporte a elección', () => {
    for (const k of ['d.envioArgentinaTu', 'd.envioArgentinaUsted']) for (const e of ['pasero', 'Aguas Blancas', 'Andreani', 'Buspack', 'Centerpack', 'Balut', 'Flecha Carga', 'Vía Cargo']) expect(D.frases[k], k + ' ' + e).toContain(e);
    for (const k of ['d.envioBoliviaTu', 'd.envioBoliviaUsted']) expect(D.frases[k], k).toMatch(/flota/);
    expect(D.frases['d.envioArgentinaUsted']).not.toMatch(/\b(?:puedes|tu pasero)\b/);
  });
  it('«envío a bueno aire» y «soy de Jujuy Argentina» eligen el texto de Argentina; un destino de Bolivia, el de Bolivia; sin destino, vacío', () => {
    const L = D.catalogoExterno.lugaresDeEnvio;
    const n = P['vcNorm']!;
    const claves = { AR: 'Argentina', BO: 'Bolivia' };
    const texto = (t: string, usted = false): string => P['evTextoDeEnvio']!(P['evDestino']!(n(t), L), claves, usted, (k: string) => frase(k));
    expect(texto('Asén envío a bueno aire')).toBe(frase('d.envioArgentinaTu'));
    expect(texto('Soy de Jujuy Argentina', true)).toBe(frase('d.envioArgentinaUsted'));
    expect(texto('envio a Santa Cruz')).toBe(frase('d.envioBoliviaTu'));
    expect(texto('cuanto cuesta el envio')).toBe('');
    expect(texto('')).toBe('');
  });
  it('los casos de Silvana: «lo recojo en tienda», «Soy de Jujuy Argentina», «Para Salta», «A La Paz» deducen el modo con los lugares del comercio', () => {
    const lugares = Object.values(D.catalogoExterno.lugaresDeEnvio).flat();
    const modo = (t: string) => P['edModoDeTexto']!(t, P['vcNorm']!(t), { lugares, pidioModo: false }).modo;
    expect(modo('lo recojo en tienda')).toBe('retiro');
    for (const t of ['Soy de Jujuy Argentina', 'Para Salta', 'A La Paz']) expect(modo(t), t).toBe('envio');
    expect(modo('lo recibe mi hermano')).toBe('');
  });
  it('la lista de exclusión cubre las palabras de Silvana y no deja buscar una pieza por ellas; una pieza real a su lado sí se busca', () => {
    const ex = D.catalogoExterno.noEsProducto;
    for (const w of ['buenos aires', 'pasero', 'paseo', 'aguas blancas', 'grupo', 'link', 'live', 'antes pedido', 'calor', 'tarjeta', 'transferencia']) expect(ex, w).toContain(w);
    expect(P['evSoloExclusion']!(P['vcNorm']!('Buenos Aires'), ex)).toBe(true);
    expect(P['evSoloExclusion']!(P['vcNorm']!('parlantes buenos aires'), ex)).toBe(false);
  });
  it('los textos del QR abierto y de retomar completan sus marcadores y no afirman un pago', () => {
    expect(frase('d.datosRetomarTu', { FALTA: 'el nombre y el celular' })).toBe('Para seguir con tu pedido me falta: el nombre y el celular.');
    expect(frase('d.qrAnuladoTu')).toMatch(/anulé tu pedido/);
    expect(frase('d.qrRecordatorioUsted')).toMatch(/comprobante/);
    expect(frase('d.preguntaNombreEnvioTu')).toMatch(/recibe/);
    expect(frase('d.preguntaNombreEnvioTu')).not.toMatch(/retira/);
  });
});
