/**
 * ACTIVACIONES DE UN COMERCIO (Plataforma): qué está encendido, según su ficha `tenants/{id}`. Función pura y de SOLO
 * LECTURA; la pantalla de la cuenta ya lee la ficha, así que no agrega lecturas.
 *
 * Las decisiones son las del servidor (mismos predicados, comparaciones exactas). Donde el servidor no exporta un
 * predicado que el navegador pueda cargar (`datosAsistente.ts` y `datosDeConsola.ts` importan Firebase), la regla se
 * repite acá y `pruebas/plataforma/activaciones.test.ts` la coteja contra las funciones reales.
 *
 * NUNCA devuelve teléfonos, huellas ni textos del comercio: solo rótulos fijos, números de versión y estados.
 */
import { CAMPOS_CON_INTERRUPTOR, IDS_RESPUESTAS, type IdCampo } from '../../../../functions/src/central/campos-del-asistente';
import { pantallaConversacionesDeFicha } from '../../../../functions/src/central/consola-conversaciones';
import { IDS_CONSOLA_OCULTA, consolaOcultaDeFicha, type IdConsolaOculta } from '../../../../functions/src/central/consola-oculta';
import { consolaNuevaEncendida, guardadoEncendido } from '../../../../functions/src/core/conversacion/juego';
import {
  pausaAutomaticaDeFicha, personaPuedeEnviarMediosDeFicha, personaPuedeEscribirDeFicha, personaPuedeRetomarDeFicha,
} from '../../../../functions/src/core/conversacion/turno';
import { IDS_MODULOS, manifiestoDe, modulosDeFicha } from '../../../../functions/src/registro';

export type EstadoActivacion = 'encendido' | 'apagado' | 'prueba';

export const ROTULO_ESTADO: Record<EstadoActivacion, string> = {
  encendido: 'Encendido', apagado: 'Apagado', prueba: 'Solo teléfonos de prueba',
};

export interface Activacion {
  readonly id: string;
  readonly titulo: string;
  readonly estado: EstadoActivacion;
  readonly detalle?: string;
}

export interface GrupoDeActivaciones {
  readonly id: 'conversaciones' | 'asistente' | 'configuracion' | 'consola' | 'modulos';
  readonly titulo: string;
  readonly filas: readonly Activacion[];
}

type Mapa = Record<string, unknown>;

/** Un mapa, o vacío: lo ilegible se lee como «nada encendido». */
const mapa = (v: unknown): Mapa => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Mapa : {});
const esVersion = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
/** La forma de la huella que guarda `huellaDeTexto` al aprobar un texto. */
const esHuella = (v: unknown): boolean => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);

const fila = (id: string, titulo: string, encendido: boolean, detalle?: string): Activacion =>
  ({ id, titulo, estado: encendido ? 'encendido' : 'apagado', ...(detalle ? { detalle } : {}) });

function conversaciones(ficha: Mapa): Activacion[] {
  const nueva = consolaNuevaEncendida(ficha);
  const escribir = personaPuedeEscribirDeFicha(ficha);
  const atiende = nueva && escribir;
  /** Marcado en la ficha pero sin lo que el servidor exige antes: no opera. */
  const falta = (marcado: boolean, previo: boolean, que: string): string | undefined =>
    (marcado && !previo ? `Está marcado, pero no opera sin ${que}.` : undefined);
  return [
    fila('consolaNueva', 'Consola nueva de conversaciones', nueva,
      nueva ? undefined : pantallaConversacionesDeFicha(ficha) === 'clasica'
        ? 'El negocio ve la pantalla anterior.'
        : 'El negocio ve la pantalla nueva solo para leer.'),
    fila('guardarMedios', 'Guardado de fotos, audios y documentos', guardadoEncendido(ficha)),
    fila('escribir', 'Tomar y escribir como persona', atiende, falta(escribir, nueva, 'la consola nueva')),
    fila('adjuntos', 'Envío de archivos por la persona', atiende && personaPuedeEnviarMediosDeFicha(ficha),
      falta(personaPuedeEnviarMediosDeFicha(ficha), atiende, '«Tomar y escribir como persona»')),
    fila('retomar', 'Retomar con plantilla', atiende && personaPuedeRetomarDeFicha(ficha),
      falta(personaPuedeRetomarDeFicha(ficha), atiende, '«Tomar y escribir como persona»')
        ?? (personaPuedeRetomarDeFicha(ficha) ? 'Además necesita la plantilla aprobada en cada número; aquí no se comprueba.' : undefined)),
    fila('pausa', 'Pausa automática cuando escribe una persona', atiende && pausaAutomaticaDeFicha(ficha),
      falta(pausaAutomaticaDeFicha(ficha), atiende, '«Tomar y escribir como persona»')),
    // El servidor la apaga solo con `rafagaApagada === true`.
    fila('rafagas', 'Protección contra ráfagas de mensajes', ficha['rafagaApagada'] !== true),
  ];
}

function textosDesdeLaBase(ficha: Mapa): Activacion {
  const cfg = mapa(ficha['datosAsistente']);
  const activo = cfg['activo'] === true;
  const vigente = esVersion(cfg['vigente']) ? cfg['vigente'] : null;
  const borrador = esVersion(cfg['borrador']) ? cfg['borrador'] : null;
  const estado: EstadoActivacion = !activo ? 'apagado' : vigente !== null ? 'encendido' : borrador !== null ? 'prueba' : 'apagado';
  const detalle = [
    vigente === null ? 'Sin versión vigente.' : `Versión vigente: ${vigente}.`,
    borrador === null ? 'Sin borrador.'
      : activo ? `Hay un borrador (versión ${borrador}), que llega solo a teléfonos de prueba.` : `Hay un borrador (versión ${borrador}).`,
  ].join(' ');
  return { id: 'textos', titulo: 'Textos del asistente desde la base', estado, detalle };
}

/** Los campos de Configuración que el asistente puede leer en cada turno: la lista del servidor. */
const CAMPOS_EN_CADA_TURNO: readonly IdCampo[] = CAMPOS_CON_INTERRUPTOR['venta-digital'] ?? [];
/** Los de texto libre: solo viajan con un texto aprobado. */
const CON_APROBACION: readonly IdCampo[] = ['mensajeSaludo', 'mensajeCierre', 'mensajeErrorTemporal'];
const TITULO_CAMPO: Partial<Record<IdCampo, string>> = {
  horario: 'Horario de atención',
  tratamiento: 'Cómo trata al cliente',
  estiloEmojis: 'Uso de emojis',
  mensajeSaludo: 'Mensaje de saludo',
  mensajeCierre: 'Mensaje de despedida',
  mensajeErrorTemporal: 'Mensaje ante una falla temporal',
  mensajes: 'Otras respuestas fijas',
};

function datosDeConfiguracion(ficha: Mapa): Activacion[] {
  const consola = mapa(mapa(ficha['datosAsistente'])['consola']);
  const campos: unknown[] = Array.isArray(consola['campos']) ? consola['campos'] : [];
  // Falla cerrado, como el servidor: solo `false` o la ausencia abren a todos los teléfonos.
  const soloPrueba = consola['soloPrueba'] !== undefined && consola['soloPrueba'] !== false;
  const aprobados = mapa(consola['aprobados']);
  return CAMPOS_EN_CADA_TURNO.map((campo) => {
    const elegido = campos.includes(campo);
    if (campo === 'mensajes') {
      const n = IDS_RESPUESTAS.filter((id) => esHuella(aprobados[id])).length;
      return {
        id: campo, titulo: TITULO_CAMPO[campo] ?? 'Otro dato',
        estado: !elegido || n === 0 ? 'apagado' : soloPrueba ? 'prueba' : 'encendido',
        detalle: n === 0 ? 'Sin textos aprobados guardados.' : `${n} de ${IDS_RESPUESTAS.length} con texto aprobado; si el negocio cambió alguno después, y en las demás, el asistente usa el suyo.`,
      };
    }
    const pideAprobacion = CON_APROBACION.includes(campo);
    const aprobado = pideAprobacion && esHuella(aprobados[campo]);
    const viaja = elegido && (!pideAprobacion || aprobado);
    const detalle = !pideAprobacion ? undefined
      : aprobado ? 'Tiene un texto aprobado guardado; si el negocio lo cambió después, no se usa.'
        : elegido ? 'Elegido, pero sin texto aprobado: el asistente usa el suyo.' : 'Sin texto aprobado guardado.';
    return {
      id: campo,
      titulo: TITULO_CAMPO[campo] ?? 'Otro dato',
      estado: !viaja ? 'apagado' : soloPrueba ? 'prueba' : 'encendido',
      ...(detalle ? { detalle } : {}),
    };
  });
}

const TITULO_OCULTABLE: Record<IdConsolaOculta, string> = {
  horario: 'Horario en Configuración',
  hoy: 'Resumen «Hoy» del tablero',
  invitar: 'Invitar usuarios',
  pagar: 'Pestaña Pagar',
  reemplazoQr: 'Reemplazar el QR de cobro',
};

function loQueVeElNegocio(ficha: Mapa): Activacion[] {
  const ocultos = consolaOcultaDeFicha(ficha);
  return IDS_CONSOLA_OCULTA.map((id) => fila(id, TITULO_OCULTABLE[id], !ocultos.includes(id),
    id === 'reemplazoQr' && ocultos.includes(id) ? 'Se oculta solo con el cobro real activo.' : undefined));
}

function modulos(ficha: Mapa): Activacion[] {
  const encendidos = modulosDeFicha(ficha);
  return IDS_MODULOS.map((m) => fila(m, manifiestoDe(m).nombre, encendidos.includes(m)));
}

export function activacionesDeFicha(cruda: unknown): GrupoDeActivaciones[] {
  const ficha = mapa(cruda);
  return [
    { id: 'conversaciones', titulo: 'Conversaciones', filas: conversaciones(ficha) },
    { id: 'asistente', titulo: 'Textos del asistente', filas: [textosDesdeLaBase(ficha)] },
    { id: 'configuracion', titulo: 'Datos de Configuración que lee el asistente', filas: datosDeConfiguracion(ficha) },
    { id: 'consola', titulo: 'Lo que el negocio ve en su consola', filas: loQueVeElNegocio(ficha) },
    { id: 'modulos', titulo: 'Módulos', filas: modulos(ficha) },
  ];
}
