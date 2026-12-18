/**
 * LA ENTRADA VERIFICADA DEL RECEPTOR en el esqueleto de Casa Bermejo, con el n8n de mentira. Se prueba NEGANDO: una firma inválida, un repetido o un campo que no es `messages` no llegan a nada.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANA, CARPETA, EXTRANJERO, crear, entrega, hablar, modelo, mSticker, mTexto, valorMeta } from './mundo';

const sinRastro = (t: ReturnType<typeof hablar>): void => {
  expect(t.mensajes).toHaveLength(0);
  expect(t.avisos).toHaveLength(0);
  expect(t.llamadas.ingesta).toHaveLength(0);
  expect(t.registro.map((r) => r.nodo).filter((n) => n !== 'Verificar firma con el receptor')).toEqual([]);
};

describe('receptor: firma inválida', () => {
  it('responde 401 y no hay mensajes, avisos, reportes ni llamadas', () => {
    const m = crear({ verificador: () => ({ valido: false }) });
    const t = hablar(m, ANA, mTexto('hola'));
    expect(t.respuestasWebhook.map((r) => r.codigo)).toEqual([401]);
    sinRastro(t);
  });
  it('NEGADO: ni el sticker (que sí contestaría) pasa con firma inválida', () => {
    const m = crear({ verificador: () => ({ valido: false }) });
    sinRastro(hablar(m, ANA, mSticker()));
    expect(m.llamadas.ingesta).toHaveLength(0);
  });
});

describe('receptor: repetidos entre ejecuciones', () => {
  it('la misma entrega dos veces: la primera contesta una vez; la segunda, cero envíos y cero llamadas', () => {
    const m = crear();
    const primera = hablar(m, ANA, mSticker(), { entrega: 'entrega-fija-1' });
    expect(primera.mensajes).toHaveLength(1);
    const segunda = hablar(m, ANA, mSticker(), { entrega: 'entrega-fija-1' });
    expect(segunda.mensajes).toHaveLength(0);
    expect(segunda.llamadas.ingesta).toHaveLength(0);
    expect(segunda.registro.map((r) => r.nodo).filter((n) => n !== 'Verificar firma con el receptor')).toEqual([]);
  });
  it('el mismo mensaje de Meta con otra entrega: lo frena la ficha (ids de mensaje), cero envíos', () => {
    const m = crear();
    expect(hablar(m, ANA, mSticker(), { wamid: 'wamid.REPETIDO', entrega: 'e-a' }).mensajes).toHaveLength(1);
    const otra = hablar(m, ANA, mSticker(), { wamid: 'wamid.REPETIDO', entrega: 'e-b' });
    expect(otra.mensajes).toHaveLength(0);
  });
});

describe('receptor: solo `messages`', () => {
  it('un `field` distinto (cambio de plantilla, de calidad) no es un mensaje: cero envíos, cero llamadas a la consola', () => {
    const m = crear();
    const t = m.turno(entrega(valorMeta(mSticker(), ANA), undefined, 'message_template_status_update'));
    expect(t.mensajes).toHaveLength(0);
    expect(t.llamadas.ingesta).toHaveLength(0);
    expect(t.registro.map((r) => r.nodo)).not.toContain('Traer configuración');
  });
  it('un acuse de estado (`statuses`, sin `messages`) se descarta antes de traer la configuración', () => {
    const m = crear();
    const valor = { messaging_product: 'whatsapp', metadata: { phone_number_id: '59100000042' }, statuses: [{ id: 'wamid.X', status: 'delivered', recipient_id: ANA }] };
    const t = m.turno(entrega(valor));
    expect(t.mensajes).toHaveLength(0);
    expect(t.registro.map((r) => r.nodo)).not.toContain('Traer configuración');
  });
  it('NEGADO: el mensaje de OTRO número de negocio (phone_number_id distinto) se descarta', () => {
    const m = crear();
    const t = hablar(m, ANA, mSticker(), { phoneId: '59100000099' });
    expect(t.mensajes).toHaveLength(0);
    expect(t.registro.map((r) => r.nodo)).not.toContain('Traer configuración');
  });
});

describe('receptor: camino feliz del esqueleto', () => {
  it('un tipo que el canal no lee recibe UN texto cortés; un texto común recibe UNA respuesta de la conversación', () => {
    const m = crear();
    const t = hablar(m, ANA, mSticker());
    expect(t.mensajes).toHaveLength(1);
    expect(t.mensajes[0]?.cuerpo).toContain("Recibí tu mensaje. Puedes escribirme, mandarme una nota de voz, una foto o un PDF, como prefieras.");
    expect(hablar(m, ANA, mTexto('hola, ¿tienen mantas?')).mensajes).toHaveLength(1);
  });
  it('un número de otro país se ATIENDE como Bolivia (no recibe el texto de «fuera de país») y la tienda recibe UN aviso por teléfono (decisión de Andres, 20/11/2026)', () => {
    const m = crear();
    const t1 = hablar(m, EXTRANJERO, mTexto('hello'));
    expect(t1.mensajes).toHaveLength(1);
    expect(t1.mensajes[0]?.cuerpo ?? '').not.toMatch(/atendemos pedidos de números de Bolivia/);
    expect(t1.avisos).toHaveLength(1);
    const t2 = hablar(m, EXTRANJERO, mTexto('quiero una billetera'));
    expect(t2.mensajes).toHaveLength(1);
    expect(t2.avisos).toHaveLength(0);
  });
  it('D5: el texto de «fuera de país» YA NO EXISTE en el código, en el flujo armado ni en sus variantes; un tercer país (prefijo 55) se atiende como Bolivia con aviso a la tienda, con el catálogo y el modelo de siempre', () => {
    const TEXTO = /atendemos pedidos de n[uú]meros de Bolivia y de Argentina|VX_TEXTO_FUERA_DE_PAIS|fuera_de_pais/;
    for (const f of ['src/lib/externo-base.js', 'src/nodos/armar-mensajes.js', 'src/nodos/decidir-turno.js', 'casa-bermejo.json', 'casa-bermejo.prueba.json']) expect(readFileSync(join(CARPETA, f), 'utf8'), f).not.toMatch(TEXTO);
    for (const hola of ['hello', 'hola, quiero una billetera', 'oi, tudo bem?']) {
      const m = crear({ modeloDice: modelo('Con gusto. ¿Qué pieza le interesa?') });
      const t = hablar(m, EXTRANJERO, mTexto(hola));
      expect(t.mensajes, hola).toHaveLength(1);
      expect(t.mensajes[0]?.cuerpo ?? '', hola).not.toMatch(TEXTO);
      expect(t.mensajes[0]?.cuerpo ?? '', hola).toMatch(/producto|Billetera/i);
      expect(t.avisos, hola).toHaveLength(1);
    }
  });
});
