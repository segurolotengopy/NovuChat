/**
 * «Configuración honesta» (PR-B): cada campo se pinta solo si el asistente del
 * comercio lo usa, y lo oculto NO se manda en el guardado: lo ya guardado queda
 * intacto. Pura: lee la fuente de la pantalla como texto y ejercita
 * `payloadNegocio` / `clavesAOmitir`, sin emulador.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { claveDeRespuesta, datosDeNegocio, errorDatosObligatorios, payloadNegocio, clavesAOmitir, TRATAMIENTO_SIN_ELEGIR } from '../../web/src/central/lib/payloadNegocio.ts';
import { camposVisibles, IDS_CAMPOS, IDS_RESPUESTAS } from '../../functions/src/central/campos-del-asistente.ts';
import { tratamientoEfectivo, vozFija } from '../../functions/src/core/prompt/prompt.ts';

const aqui = dirname(fileURLToPath(import.meta.url));
const fuente = readFileSync(join(aqui, '..', '..', 'web', 'src', 'central', 'paginas', 'Configuracion.tsx'), 'utf8');

const entrada = (omitir?: ReadonlySet<string>) => ({
  datos: datosDeNegocio({ nombreNegocio: 'Negocio', direccionMaps: 'https://maps.app.goo.gl/x' }),
  direccionMaps: 'https://maps.app.goo.gl/x',
  ubicacion: { lat: -16.5, lng: -68.1 },
  teniaUbicacion: { direccionMaps: true, ubicacion: true },
  nombre: 'Sofía', teniaNombreAsistente: true,
  quienAtiende: 'Ana', teniaQuienAtiende: true,
  horarios: { lun: '09:00-18:00' },
  catalogoWeb: true, uid: 'u1',
  ...(omitir ? { omitir } : {}),
});

describe('payloadNegocio con `omitir`', () => {
  it('sin `omitir` la salida es la de siempre (con el tratamiento por defecto)', () => {
    const p = payloadNegocio(entrada());
    expect(p['tratamiento']).toBe('tu');
    for (const k of ['nombreAsistente', 'nombreQuienAtiende', 'horarios', 'catalogoWebActivo', 'ubicacion', 'direccionMaps', 'paleta']) {
      expect(p).toHaveProperty(k);
    }
  });
  it('las claves omitidas no viajan y las demás se conservan', () => {
    const p = payloadNegocio(entrada(new Set(['tratamiento', 'horarios'])));
    expect(p).not.toHaveProperty('tratamiento');
    expect(p).not.toHaveProperty('horarios');
    expect(p['nombreNegocio']).toBe('Negocio');
    expect(p['nombreAsistente']).toBe('Sofía');
  });
  it('NEGATIVA: omitir `tratamiento` no escribe un trato por defecto', () => {
    expect(Object.keys(payloadNegocio(entrada(new Set(['tratamiento']))))).not.toContain('tratamiento');
  });
  it('NEGATIVA: `omitir` no puede quitar el sello que exige la regla', () => {
    const p = payloadNegocio(entrada(new Set(['actualizadoPor', 'actualizadoEn'])));
    expect(p['actualizadoPor']).toBe('u1');
    expect(p).toHaveProperty('actualizadoEn');
  });
});

describe('lo que la pantalla muestra sin elegir es lo que el asistente aplica (CEAMI, 15/12/2026)', () => {
  it('trato y emojis por defecto salen del mismo valor que usa el servidor', () => {
    expect(TRATAMIENTO_SIN_ELEGIR).toBe(tratamientoEfectivo({}));
    expect(datosDeNegocio({})['tratamiento']).toBe(tratamientoEfectivo({}));
    expect(datosDeNegocio({})['estiloEmojis']).toBe(vozFija({}).nivelEmojis);
  });
  it('NEGATIVA: un trato ya elegido no se cambia', () => {
    for (const t of ['usted', 'tu', 'vos', 'neutro']) expect(datosDeNegocio({ tratamiento: t })['tratamiento']).toBe(t);
  });
});

describe('guardar sin número de recepción (CEAMI, 15/12/2026)', () => {
  const ve = () => true;
  const datos = (numero: string, nombre = 'Negocio') => datosDeNegocio({ nombreNegocio: nombre, numeroRecepcion: numero });
  const payload = (numero: string) => payloadNegocio({ ...entrada(), datos: datos(numero) });
  it('si nunca lo tuvo, se puede guardar y la clave no viaja (la regla rechaza la cadena vacía)', () => {
    expect(errorDatosObligatorios(datos(''), { numeroRecepcion: '' }, ve)).toBeNull();
    expect(payload('')).not.toHaveProperty('numeroRecepcion');
    expect(payload('  ')).not.toHaveProperty('numeroRecepcion');
  });
  it('con número, viaja recortado', () => {
    expect(payload(' 59170000001 ')['numeroRecepcion']).toBe('59170000001');
  });
  it('NEGATIVA: vaciar un número que ya estaba se avisa con su nombre, no se ignora', () => {
    expect(errorDatosObligatorios(datos(''), { numeroRecepcion: '59170000001' }, ve)).toMatch(/número de recepción/i);
  });
  it('NEGATIVA: un número con formato malo y un nombre vacío se nombran', () => {
    for (const n of ['+59170000001', '7000', '5917000000a', '1'.repeat(16)]) {
      expect(errorDatosObligatorios(datos(n), { numeroRecepcion: '' }, ve)).toMatch(/número de recepción/i);
    }
    expect(errorDatosObligatorios(datos('', ' '), { numeroRecepcion: '' }, ve)).toMatch(/nombre del negocio/i);
  });
  it('un campo que no se ve no bloquea el guardado', () => {
    expect(errorDatosObligatorios(datos('x', ''), { numeroRecepcion: '' }, () => false)).toBeNull();
  });
  it('la pantalla lo comprueba antes de mandar', () => {
    const g = fuente.slice(fuente.indexOf('const guardar = async'), fuente.indexOf('await updateDoc'));
    expect(g).toContain('errorDatosObligatorios(datos, { numeroRecepcion: numeroGuardado }, ve)');
  });
});

describe('clavesAOmitir', () => {
  it('con todo visible no omite nada', () => {
    expect(clavesAOmitir(new Set(IDS_CAMPOS)).size).toBe(0);
  });
  it('sin dato por comercio omite solo lo que ningún flujo lee', () => {
    const fuera = clavesAOmitir(camposVisibles(null));
    expect([...fuera].sort()).toEqual([...IDS_RESPUESTAS.map(claveDeRespuesta), 'mensajeComercioSuspendido', 'mensajeSaludo', 'nombreQuienAtiende'].sort());
  });
  it('las respuestas fijas se mandan por ruta, solo las que el documento trae', () => {
    const d = datosDeNegocio({ mensajes: { imagen: 'Hola.', ajena: 'No se toca.', documento: 3 } });
    expect(Object.keys(d).filter((k) => k.startsWith('mensajes'))).toEqual(['mensajes.imagen']);
    expect(Object.keys(datosDeNegocio({})).filter((k) => k.startsWith('mensajes'))).toEqual([]);
  });
  it('venta-digital: el mapa, el pin y la paleta se omiten juntos con su campo', () => {
    const fuera = clavesAOmitir(camposVisibles(['venta-digital']));
    for (const k of ['direccionMaps', 'ubicacion', 'tratamiento', 'horarios', 'instruccionesExtra']) expect(fuera.has(k)).toBe(true);
    expect(fuera.has('nombreNegocio')).toBe(false);
    expect(fuera.has('numeroRecepcion')).toBe(false);
    expect(fuera.has('catalogoWebActivo')).toBe(false);
  });
  it('lo oculto por variante no se manda aunque lo guardado esté mal', () => {
    const p = payloadNegocio({ ...entrada(clavesAOmitir(camposVisibles(['venta-digital']))), quienAtiende: 'banco!!' });
    expect(p).not.toHaveProperty('nombreQuienAtiende');
  });
});

describe('la pantalla (se lee su fuente)', () => {
  it('usa useCamposDelAsistente, omite lo oculto y no promete «Rubén le escribe»', () => {
    expect(fuente).toContain('useCamposDelAsistente(tenantId)');
    expect(fuente).toContain('omitir: clavesAOmitir(visibles)');
    expect(fuente).not.toContain('Rubén le escribe');
    expect(fuente).not.toContain('Esos se siguen ofreciendo por chat');
    expect(fuente).not.toContain('en todas sus conversaciones');
  });
  it('mientras carga (`visibles` null) no se pinta el formulario ni se guarda', () => {
    expect(fuente).toMatch(/if \(!cargada \|\| visibles === null\) \{\s*setEstado\([^)]*\);\s*return;/);
    expect(fuente).toMatch(/if \(visibles === null\) \{\s*return \(/);
  });
  it('NEGATIVA: sin los datos guardados de ESTE comercio no se guarda (apagaría el catálogo web)', () => {
    expect(fuente).toContain('const cargada = visibles !== null && cargadoDe === tenantId;');
    expect(fuente).toContain('const motivo = motivoGuardarDeshabilitado({ cargada, enLinea, errorLectura });');
    expect(fuente).toContain('disabled={motivo !== null}');
    expect(fuente).toContain('cargada && errorLectura');
    expect(fuente).toContain('AVISO_LECTURA_INTERRUMPIDA');
    expect(fuente).toContain("aria-describedby={motivo !== null ? 'guardar-motivo' : undefined}");
    // Un «no existe» que viene de la memoria del navegador no cuenta como cargado.
    expect(fuente).toMatch(/if \(!d\.exists\(\) && d\.metadata\.fromCache\) return;[\s\S]{0,120}setCargadoDe\(tenantId\);/);
  });
  it('cada campo del asistente está detrás de `ve(...)` y la línea de lo oculto existe', () => {
    for (const id of ['nombreNegocio', 'descripcion', 'direccion', 'direccionMaps', 'numeroRecepcion', 'calendarioId',
      'politicaCancelacion', 'nombreAsistente', 'nombreQuienAtiende', 'tratamiento', 'estiloEmojis', 'instruccionesExtra',
      'mensajeCierre', 'mensajeErrorTemporal', 'mensajeReservaNoConfirmada', 'mensajeComercioSuspendido', 'catalogoWeb']) {
      expect(fuente, id).toContain(`ve('${id}')`);
    }
    expect(fuente).toContain('Su asistente no usa hoy estos datos:');
    expect(fuente).toContain('Lo que');
  });
  it('decide por capacidades de flujo, sin `.includes(` sobre ids de módulo', () => {
    expect(fuente).not.toMatch(/\.includes\('(?!agendamiento|venta)/);
    expect(fuente).not.toContain('new Function');
  });
});
