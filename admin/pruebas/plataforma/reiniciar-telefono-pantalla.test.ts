/**
 * REINICIAR UN TELÉFONO, LA PANTALLA (lógica pura de `web/src/plataforma/lib/reinicio.ts`). Sin Firestore.
 * Se escribe negando: la confirmación no se arma si falta o sobra algo, ningún texto muestra el teléfono completo, y ningún
 * veredicto distinto de `limpio` se presenta como terminado sin reservas. El servidor manda; esto solo es la cortesía previa.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CALLABLE_REINICIO, TIEMPO_DE_ESPERA_REINICIO_MS, armarConfirmacion, codigoDeError, faltaConfirmar, hayAlgoParaBorrar, leerResultado,
  leerVerificacion, limpiarTelefono, lineasDeResumen, pedidoVerificar, pideVolverAEntrar, telefonoValido, textoDeError, textoDeVeredicto,
  ultimos4, verificacionVigente, type ResumenReinicio, type Veredicto,
} from '../../web/src/plataforma/lib/reinicio';

const TEL = '70012345';
const RES: ResumenReinicio = {
  sesiones: 2, cupos: 1, cobroPendiente: true, atencion: { estado: 'normal', respuestas: 0 }, pausaTomar: false, n8n: 3, bloqueada: false, otros: 0, posiblesRestos: 0,
};
const VACIO: ResumenReinicio = { ...RES, sesiones: 0, cupos: 0, cobroPendiente: false, n8n: 0 };
const V = { tenantId: 'casa-x', tel: TEL, token: 'a'.repeat(32) };

describe('teléfono', () => {
  it('limpia lo que se pega al copiar y valida como el servidor', () => {
    expect(limpiarTelefono('+7 001-2345')).toBe(TEL);
    expect(telefonoValido(TEL)).toBe(true);
    for (const malo of ['', '0591700', '1234567', '70012a45', '1'.repeat(16), '7001 2345']) expect(telefonoValido(malo)).toBe(false);
  });
  it('el pedido de verificar lleva modo, comercio y teléfono, nada más', () => {
    expect(pedidoVerificar('casa-x', TEL)).toEqual({ modo: 'verificar', tenantId: 'casa-x', tel: TEL });
  });
  it('el tiempo de espera cubre los 540 s de la Function', () => {
    expect(TIEMPO_DE_ESPERA_REINICIO_MS).toBeGreaterThan(540_000);
    expect(CALLABLE_REINICIO).toBe('reiniciarTelefono');
  });
});

describe('armado de la confirmación', () => {
  it('con los 4 dígitos y el id exactos arma el pedido completo', () => {
    expect(armarConfirmacion(V, '2345', 'casa-x')).toEqual({
      modo: 'confirmar', tenantId: 'casa-x', tel: TEL, token: V.token, confirmacionUltimos4: '2345', confirmacionTenant: 'casa-x',
    });
    expect(ultimos4(TEL)).toBe('2345');
  });
  it('niega con dígitos equivocados, vacíos, de más o de menos', () => {
    for (const d of ['', '2344', '234', '12345', ' 2345', '2345 ', '5432']) expect(armarConfirmacion(V, d, 'casa-x')).toBeNull();
  });
  it('niega con el id equivocado, vacío, con otra caja o con espacios', () => {
    for (const id of ['', 'casa-y', 'Casa-X', ' casa-x', 'casa-x ', 'casa']) expect(armarConfirmacion(V, '2345', id)).toBeNull();
  });
  it('niega sin token, sin comercio o con teléfono inválido', () => {
    expect(armarConfirmacion({ ...V, token: '' }, '2345', 'casa-x')).toBeNull();
    expect(armarConfirmacion({ ...V, tenantId: '' }, '2345', '')).toBeNull();
    expect(armarConfirmacion({ ...V, tel: '12' }, '12', 'casa-x')).toBeNull();
  });
  it('dice qué falta escribir', () => {
    expect(faltaConfirmar(V, '', '')).toEqual(['los últimos 4 dígitos del teléfono', 'el identificador del comercio']);
    expect(faltaConfirmar(V, '2345', '')).toEqual(['el identificador del comercio']);
    expect(faltaConfirmar(V, '2345', 'casa-x')).toEqual([]);
  });
  it('la verificación vence: sin fecha legible o pasada no vale', () => {
    const ahora = Date.parse('2026-12-10T12:00:00Z');
    expect(verificacionVigente('2026-12-10T12:04:00Z', ahora)).toBe(true);
    expect(verificacionVigente('2026-12-10T11:59:59Z', ahora)).toBe(false);
    expect(verificacionVigente('2026-12-10T12:00:00Z', ahora)).toBe(false);
    expect(verificacionVigente('no es fecha', ahora)).toBe(false);
  });
});

describe('lectura de lo que devuelve el servidor', () => {
  it('lee la verificación con el resumen al nivel de la respuesta', () => {
    const v = leerVerificacion({ ...RES, token: 't'.repeat(30), expira: '2026-12-10T12:05:00.000Z' });
    expect(v?.resumen.sesiones).toBe(2);
    expect(v?.token).toHaveLength(30);
  });
  it('niega respuestas sin forma, sin token o sin fecha', () => {
    for (const malo of [null, 'x', 42, [], {}, { ...RES }, { ...RES, token: '', expira: 'x' }, { ...RES, token: 't', expira: 5 }, { token: 't', expira: 'x' }]) {
      expect(leerVerificacion(malo)).toBeNull();
    }
  });
  it('lee el resultado y descarta veredictos desconocidos o resúmenes rotos', () => {
    const ok = leerResultado({ veredicto: 'limpio', antes: RES, despues: VACIO, avisos: ['a', 3] });
    expect(ok?.veredicto).toBe('limpio');
    expect(ok?.avisos).toEqual(['a']);
    expect(leerResultado({ veredicto: 'perfecto', antes: RES, despues: VACIO, avisos: [] })).toBeNull();
    expect(leerResultado({ veredicto: 'limpio', antes: RES, avisos: [] })).toBeNull();
    expect(leerResultado(null)).toBeNull();
  });
  it('n8n omitido se conserva; un número raro vale 0', () => {
    expect(leerVerificacion({ ...RES, n8n: 'omitido', token: 't', expira: 'x' })?.resumen.n8n).toBe('omitido');
    expect(leerVerificacion({ ...RES, n8n: 'basura', sesiones: 'x', token: 't', expira: 'x' })?.resumen).toMatchObject({ n8n: 0, sesiones: 0 });
  });
});

describe('lo que se muestra', () => {
  it('lista conteos y banderas, sin el teléfono ni ids', () => {
    const texto = lineasDeResumen({ ...RES, otros: 1, posiblesRestos: 2, bloqueada: true }).join('\n');
    expect(texto).toContain('Sesiones de turno: 2');
    expect(texto).toContain('3 entrada(s)');
    expect(texto).toContain('bloqueado');
    expect(texto).not.toContain(TEL);
    expect(texto).not.toContain('2345');
  });
  it('n8n omitido se dice como «no se pudo revisar»', () => {
    expect(lineasDeResumen({ ...RES, n8n: 'omitido' }).join('\n')).toContain('no se pudo revisar');
  });
  it('detecta cuándo no hay nada que limpiar', () => {
    expect(hayAlgoParaBorrar(RES)).toBe(true);
    expect(hayAlgoParaBorrar(VACIO)).toBe(false);
    expect(hayAlgoParaBorrar({ ...VACIO, bloqueada: true, otros: 4 })).toBe(false);
    expect(hayAlgoParaBorrar({ ...VACIO, n8n: 'omitido' })).toBe(false);
    expect(hayAlgoParaBorrar({ ...VACIO, pausaTomar: true })).toBe(true);
    expect(hayAlgoParaBorrar({ ...VACIO, atencion: { estado: 'bloqueada', respuestas: 0 } })).toBe(true);
  });
});

describe('textos por veredicto', () => {
  const TODOS: Veredicto[] = ['limpio', 'aviso', 'sucio', 'bloqueada', 'cambio', 'ambiguo'];
  it('solo «limpio» es terminado sin reservas', () => {
    expect(textoDeVeredicto('limpio').tono).toBe('ok');
    for (const v of TODOS.filter((x) => x !== 'limpio')) expect(textoDeVeredicto(v).tono).toBe('alerta');
  });
  it('aviso dice que n8n se omitió; ambiguo pide revisar a mano; cambio pide volver a verificar', () => {
    expect(textoDeVeredicto('aviso').detalle).toContain('n8n');
    expect(textoDeVeredicto('aviso').detalle).toContain('omitió');
    expect(textoDeVeredicto('ambiguo').titulo).toBe('Revise a mano');
    expect(textoDeVeredicto('cambio').volverAVerificar).toBe(true);
    expect(textoDeVeredicto('ambiguo').volverAVerificar).toBe(true);
    expect(textoDeVeredicto('limpio').volverAVerificar).toBe(false);
  });
  it('ningún texto habla de revertir ni usa voseo, y nada dice «pago acreditado»', () => {
    for (const v of TODOS) {
      const t = textoDeVeredicto(v);
      const s = `${t.titulo} ${t.detalle}`;
      expect(s).not.toMatch(/revert|deshac/i);
      expect(s).not.toMatch(/\b(vos|tenés|podés|escribí|verificá)\b/i);
      expect(s).not.toMatch(/acreditad/i);
    }
  });
});

describe('textos por error', () => {
  const conCodigo = (codigo: string, message = 'texto del servidor') => ({ code: 'functions/failed-precondition', message, details: { codigo } });
  it('cada código conocido tiene su texto en usted y sin voseo', () => {
    const codigos = ['sesion-vieja', 'telefono-invalido', 'comercio-invalido', 'comercio-no-reiniciable', 'comercio-inexistente', 'comercio-sin-flujo',
      'reinicio-sin-configurar', 'confirmacion-no-coincide', 'verificacion-invalida', 'verificacion-usada', 'verificacion-vencida', 'verificacion-ajena',
      'reinicio-sin-auditoria', 'reinicio-fallo'];
    for (const c of codigos) {
      const t = textoDeError(conCodigo(c));
      expect(t).not.toBe('texto del servidor');
      expect(t).not.toMatch(/\b(vos|tenés|podés|escribí|verificá)\b/i);
    }
  });
  it('la verificación vencida dice 5 minutos y la sesión vieja pide volver a ingresar', () => {
    expect(textoDeError(conCodigo('verificacion-vencida'))).toContain('5 minutos');
    expect(textoDeError(conCodigo('sesion-vieja'))).toMatch(/iniciar sesión/);
  });
  it('solo el código «sesion-vieja» pide volver a entrar, no cualquier unauthenticated', () => {
    expect(pideVolverAEntrar(conCodigo('sesion-vieja'))).toBe(true);
    expect(pideVolverAEntrar({ code: 'functions/unauthenticated', message: 'x' })).toBe(false);
    expect(pideVolverAEntrar(conCodigo('verificacion-vencida'))).toBe(false);
    expect(pideVolverAEntrar(null)).toBe(false);
  });
  it('sin código conocido usa el mensaje del servidor; sin mensaje o «internal», el respaldo', () => {
    expect(textoDeError({ message: 'Ese comercio no admite algo' })).toBe('Ese comercio no admite algo');
    expect(textoDeError({ message: 'internal' }, 'respaldo')).toBe('respaldo');
    expect(textoDeError({ message: '  ' }, 'respaldo')).toBe('respaldo');
    expect(textoDeError(undefined, 'respaldo')).toBe('respaldo');
    expect(codigoDeError({ details: 'x' })).toBe('');
    expect(codigoDeError({ details: { codigo: 5 } })).toBe('');
  });
});

describe('la pantalla (por texto de fuente)', () => {
  const aca = dirname(fileURLToPath(import.meta.url));
  const fuente = readFileSync(join(aca, '../../web/src/plataforma/componentes/ReiniciarTelefono.tsx'), 'utf8');
  const pagina = readFileSync(join(aca, '../../web/src/plataforma/paginas/CuentaNegocio.tsx'), 'utf8');
  it('está montada en la página del negocio', () => {
    expect(pagina).toContain('<ReiniciarTelefono tenantId={tenantId} />');
  });
  it('espera con el tiempo de la Function, deshabilita mientras espera y avisa con role="status"', () => {
    expect(fuente).toContain('TIEMPO_DE_ESPERA_REINICIO_MS');
    expect(fuente).toContain('role="status"');
    expect(fuente).toMatch(/disabled=\{espera/);
  });
  it('no ofrece revertir ni escribe Firestore desde el navegador', () => {
    expect(fuente).not.toMatch(/revert/i);
    expect(fuente).not.toMatch(/setDoc|updateDoc|addDoc|deleteDoc/);
  });
});
