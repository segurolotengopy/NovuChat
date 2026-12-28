/**
 * EL CONTRATO DE `tenants/{t}/config/negocio`: el mismo que `configNegocioValida` de firestore.rules. Si cambia allá,
 * cambia aquí. Lo importan `datos/cargar-negocio.mjs` (carga por archivo; `pruebas/cargar-negocio.test.ts` lo ejercita)
 * y `cambiar-dato-consola.mjs` (un solo campo). Vive en Plataforma porque ninguna zona puede importar de `scripts/datos/`.
 */
import { verificarPatrones } from '../../functions/src/central/asistente/comportamiento.ts';

export const DIAS = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];
export const TRATAMIENTOS = new Set(['usted', 'tu', 'vos', 'neutro']);
export const EMOJIS = new Set(['ninguno', 'pocos', 'muchos']);
export const ZONAS = new Set(['America/La_Paz']);
export const MONEDAS = new Set(['BOB', 'USD']);
export const PALETAS = new Set(['terracota', 'bosque', 'indigo', 'vino', 'oceano']);
export const TELEFONO = /^[0-9]{8,15}$/;
export const MARCADOR = /^REEMPLAZAR_[A-Z0-9_]+$/;
// `horarioDiaValido`: «cerrado» o HH:MM-HH:MM con desde < hasta (mismo largo,
// se compara como texto, igual que en las reglas).
export const RANGO_HORA = /^([01][0-9]|2[0-3]):[0-5][0-9]-([01][0-9]|2[0-3]):[0-5][0-9]$/;
// `enlaceDeMapaValido`: la MISMA lista cerrada de dominios de mapas de Google
// que las reglas y que `prompt.ts`. El asistente reenvía este enlace tal cual
// al cliente, por eso no es texto libre (Analisis/34 §2).
export const ENLACE_MAPA = /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|www\.google\.com\/maps|google\.com\/maps|maps\.google\.com)([/?][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;

export const CLAVES_NEGOCIO = new Set([
  'nombreNegocio', 'descripcion', 'direccion', 'direccionMaps', 'ubicacion',
  'numeroRecepcion', 'numeroRecepcionMarcador',
  'zonaHoraria', 'moneda', 'calendarioId', 'calendarioMarcador',
  'horarios', 'politicaCancelacion', 'prefijosPermitidos', 'datosQueNoTenemos',
  'tratamiento', 'estiloEmojis', 'nombreAsistente',
  'mensajes', 'mensajeSaludo', 'mensajeCierre', 'mensajeErrorTemporal', 'mensajeReservaNoConfirmada',
  'mensajeComercioSuspendido', 'instruccionesExtra', 'catalogoWebActivo', 'paleta',
]);

/**
 * `calendarioValido` de las reglas, con sus dos trampas: 64 hexadecimales
 * EXACTOS, y lo que termina en `@group.calendar.google.com` se juzga solo con
 * la regla estricta, sin caer en la forma de correo.
 */
export const calendarioValido = (v) => typeof v === 'string'
  && (/^[0-9a-fA-F]{64}@group\.calendar\.google\.com$/.test(v)
    || (!/@group\.calendar\.google\.com$/.test(v)
      && /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/.test(v)));

export const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const esTexto = (v, max, { vacio = true } = {}) =>
  typeof v === 'string' && v.length <= max && (vacio || v.trim().length > 0);

/** Las comprobaciones de claves, textos y marcadores, anotando los problemas en `p`. */
export function comprobadores(p) {
  const soloClaves = (obj, permitidas, donde) => {
    for (const k of Object.keys(obj)) {
      if (k.startsWith('_')) continue;
      if (!permitidas.has(k)) p.push(`${donde}: clave desconocida «${k}»`);
    }
  };
  const texto = (obj, k, max, donde, opts) => {
    if (k in obj && !esTexto(obj[k], max, opts)) {
      p.push(`${donde}.${k}: texto de ${opts?.vacio === false ? '1 a' : 'hasta'} ${max} caracteres (tiene ${String(obj[k] ?? '').length})`);
    }
  };
  const marcador = (obj, k, donde) => {
    if (k in obj && !(typeof obj[k] === 'string' && MARCADOR.test(obj[k]))) p.push(`${donde}.${k}: un marcador REEMPLAZAR_… de CONFIGURACION.local.md`);
  };
  return { soloClaves, texto, marcador };
}

/** La sección `negocio`: anota en `p` los problemas de `n` (nada si cumple el contrato). */
export function validarNegocio(n, p) {
  const { soloClaves, texto, marcador } = comprobadores(p);
  if (!esObjeto(n)) { p.push('negocio: tiene que ser un objeto'); return; }
  soloClaves(n, CLAVES_NEGOCIO, 'negocio');
  if (!Object.keys(n).some((k) => !k.startsWith('_'))) p.push('negocio: no trae ningún campo');
  texto(n, 'nombreNegocio', 80, 'negocio', { vacio: false });
  texto(n, 'descripcion', 400, 'negocio');
  texto(n, 'direccion', 200, 'negocio');
  // `enlaceDeMapaValido`: vacío, o https:// de un dominio de mapas de Google.
  if ('direccionMaps' in n && !(typeof n.direccionMaps === 'string' && n.direccionMaps.length <= 200
      && (n.direccionMaps === '' || ENLACE_MAPA.test(n.direccionMaps)))) {
    p.push('negocio.direccionMaps: vacío o un enlace https:// de Google Maps (maps.app.goo.gl, goo.gl/maps, google.com/maps, maps.google.com), hasta 200 caracteres');
  }
  // `ubicacionValida`: exactamente lat y lng, números en rango. Las notas
  // (`_…`) se toleran y no se escriben, como en `horarios`.
  if ('ubicacion' in n) {
    const u = n.ubicacion;
    const claves = esObjeto(u) ? Object.keys(u).filter((k) => !k.startsWith('_')).sort() : null;
    const coordenada = (v, max) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;
    if (!(claves && claves.join(',') === 'lat,lng' && coordenada(u.lat, 90) && coordenada(u.lng, 180))) {
      p.push('negocio.ubicacion: objeto con exactamente lat (-90 a 90) y lng (-180 a 180), como números');
    }
  }
  if ('numeroRecepcion' in n && 'numeroRecepcionMarcador' in n) p.push('negocio: numeroRecepcion y numeroRecepcionMarcador a la vez; uno solo');
  if ('numeroRecepcion' in n && !(typeof n.numeroRecepcion === 'string' && TELEFONO.test(n.numeroRecepcion))) p.push('negocio.numeroRecepcion: solo dígitos, 8 a 15, sin «+»');
  marcador(n, 'numeroRecepcionMarcador', 'negocio');
  if ('calendarioId' in n && 'calendarioMarcador' in n) p.push('negocio: calendarioId y calendarioMarcador a la vez; uno solo');
  if ('calendarioId' in n && n.calendarioId !== '' && !calendarioValido(n.calendarioId)) p.push('negocio.calendarioId: 64 hexadecimales + @group.calendar.google.com, o un correo');
  marcador(n, 'calendarioMarcador', 'negocio');
  if ('zonaHoraria' in n && !ZONAS.has(n.zonaHoraria)) p.push(`negocio.zonaHoraria: una de ${[...ZONAS].join(', ')}`);
  if ('moneda' in n && !MONEDAS.has(n.moneda)) p.push('negocio.moneda: BOB o USD');
  if ('horarios' in n) {
    const h = n.horarios;
    if (!esObjeto(h)) p.push('negocio.horarios: tiene que ser un objeto con los siete días');
    else {
      for (const k of Object.keys(h)) if (!k.startsWith('_') && !DIAS.includes(k)) p.push(`negocio.horarios: día desconocido «${k}»`);
      for (const dia of DIAS) {
        const v = h[dia];
        // Las reglas toman un día ausente como «cerrado»; aquí se exige
        // escribirlo: en un archivo de carga, un día que falta es más
        // probablemente un olvido que un cierre.
        if (v === undefined) { p.push(`negocio.horarios.${dia}: falta (escriba «cerrado» si no atiende)`); continue; }
        // Turno partido (23/10/2026): hasta tres tramos separados por coma sin espacios, cada
        // uno con inicio antes que fin, ordenados y sin tocarse. Aquí SÍ se valida completo (la
        // regla de Firestore solo exige la forma y el primer tramo; ver `horario-tramos.ts`).
        const tramos = typeof v === 'string' ? v.split(',') : [];
        const ok = v === 'cerrado' || (tramos.length >= 1 && tramos.length <= 3
          && tramos.every((t, i) => RANGO_HORA.test(t) && t.split('-')[0] < t.split('-')[1]
            && (i === 0 || tramos[i - 1].split('-')[1] < t.split('-')[0])));
        if (!ok) p.push(`negocio.horarios.${dia}: «cerrado» o HH:MM-HH:MM con inicio antes que fin (o hasta tres tramos separados por coma, ordenados y sin solaparse)`);
      }
    }
  }
  texto(n, 'politicaCancelacion', 600, 'negocio');
  if ('prefijosPermitidos' in n && !(Array.isArray(n.prefijosPermitidos) && n.prefijosPermitidos.length <= 10
      && n.prefijosPermitidos.every((x) => typeof x === 'string' && /^[0-9]{1,4}$/.test(x)))) {
    p.push('negocio.prefijosPermitidos: lista de hasta 10 prefijos numéricos');
  }
  if ('datosQueNoTenemos' in n && !(Array.isArray(n.datosQueNoTenemos) && n.datosQueNoTenemos.length <= 20
      && n.datosQueNoTenemos.every((x) => esTexto(x, 80, { vacio: false })))) {
    p.push('negocio.datosQueNoTenemos: lista de hasta 20 textos de 1 a 80 caracteres');
  }
  if ('tratamiento' in n && !TRATAMIENTOS.has(n.tratamiento)) p.push(`negocio.tratamiento: uno de ${[...TRATAMIENTOS].join(', ')}`);
  if ('estiloEmojis' in n && !EMOJIS.has(n.estiloEmojis)) p.push(`negocio.estiloEmojis: uno de ${[...EMOJIS].join(', ')}`);
  texto(n, 'nombreAsistente', 40, 'negocio');
  if (typeof n.nombreAsistente === 'string' && /[\r\n]/.test(n.nombreAsistente)) p.push('negocio.nombreAsistente: una sola línea');
  if ('mensajes' in n && !(esObjeto(n.mensajes) && Object.values(n.mensajes).every((x) => esTexto(x, 300)))) {
    p.push('negocio.mensajes: objeto de textos de hasta 300 caracteres');
  }
  for (const k of ['mensajeSaludo', 'mensajeCierre', 'mensajeErrorTemporal', 'mensajeReservaNoConfirmada', 'mensajeComercioSuspendido']) texto(n, k, 300, 'negocio');
  texto(n, 'instruccionesExtra', 1500, 'negocio');
  if (typeof n.instruccionesExtra === 'string') {
    const patrones = verificarPatrones(n.instruccionesExtra);
    if (patrones.nivel === 'rechazado') p.push(`negocio.instruccionesExtra: ${patrones.motivo}`);
  }
  if ('catalogoWebActivo' in n && typeof n.catalogoWebActivo !== 'boolean') p.push('negocio.catalogoWebActivo: true o false');
  if ('paleta' in n && !PALETAS.has(n.paleta)) p.push(`negocio.paleta: una de ${[...PALETAS].join(', ')}`);
}
