import { Fragment, useEffect, useRef, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { funciones } from '../../core/lib/firebase';
import { useParams } from 'react-router-dom';
import { auth, db } from '../../core/lib/firebase';
import { useFlujos } from '../lib/flujos';
import { useConsolaOculta } from '../componentes/ConsolaOculta';
import { esVisible } from '../../../../functions/src/central/consola-oculta';
import { claveDeRespuesta, datosDeNegocio, payloadNegocio, clavesAOmitir, errorDatosObligatorios, errorQuienAtiende, TOPE_QUIEN_ATIENDE } from '../lib/payloadNegocio';
import { useCamposDelAsistente } from '../lib/camposDelAsistente';
import { IDS_RESPUESTAS } from '../../../../functions/src/central/campos-del-asistente';
import type { IdCampo, IdRespuesta } from '../../../../functions/src/central/campos-del-asistente';
import { TextoSeguro } from '../componentes/TextoSeguro';
import { PALETAS, PALETA_POR_DEFECTO, type PaletaId } from '../lib/paletas';
import { ErrorDeImagen, mensajeDeErrorDeLogo } from '../lib/errorLogo';
import { decodificarImagen } from '../lib/decodificarImagen';
import { Pista } from '../componentes/Pista';
import { AVISO_LECTURA_INTERRUMPIDA, motivoGuardarDeshabilitado } from '../lib/motivoGuardar';
import { useEnLinea } from '../lib/enLinea';
import {
  DIAS_SEMANA, DIA_VACIO, MAX_TRAMOS, TRAMO_VACIO, errorDelDia, escribirHorarios, leerHorarios,
  type DiaHorario, type TramoHorario,
} from '../lib/horarios';

/**
 * Edición de la configuración del negocio: lo que hoy vive a mano en el nodo
 * `Config del negocio` de los flujos de n8n.
 *
 * Los mismos topes que valida `firestore.rules` se repiten acá como `maxLength`.
 * La validación del navegador es cortesía para el usuario; la que manda es la
 * del servidor. Nunca al revés.
 */
/**
 * EL EJEMPLO EN GRIS DE CADA CAMPO.
 *
 * Es una PISTA, no una etiqueta: desaparece al escribir, así que nunca puede
 * llevar información que haga falta después. Lo que el campo significa vive en
 * su rótulo; acá va cómo se ve una respuesta buena, que es lo que resuelve la
 * duda de «¿y esto qué pongo?» sin obligar a leer un párrafo.
 *
 * Están escritos con datos bolivianos a propósito —una zona de La Paz, un
 * número que empieza con 591—: un ejemplo genérico no le dice a nadie con qué
 * formato espera el campo su respuesta.
 *
 * EL TELÉFONO LLEVA CEROS Y NO DÍGITOS «REALISTAS» a propósito: `verificar-saneo.sh`
 * marca cualquier secuencia de diez o más dígitos, y con razón —es la red que
 * atrapa un número de verdad copiado sin querer—. Los ejemplos con ceros están
 * en su lista de permitidos y se leen igual de claro. */
const EJEMPLOS: Record<string, string> = {
  nombreNegocio: 'Salón Aurora',
  descripcion: 'Peluquería y estética. Cortes, color y tratamientos.',
  direccion: 'Calacoto, Av. Ballivián 1035, entre calles 17 y 18',
  direccionMaps: 'https://maps.app.goo.gl/AbCdEfGh12',
  numeroRecepcion: '59170000000',
  calendarioId: 'algo@group.calendar.google.com',
  politicaCancelacion: 'Se puede cancelar hasta 2 horas antes sin costo.',
  mensajeSaludo: 'Hola, soy el asistente virtual de su negocio. ¿En qué puedo ayudarle?',
  mensajeCierre: '¡Gracias por escribirnos! Que tenga buen día.',
  mensajeErrorTemporal: 'Disculpe, tuvimos un problema. ¿Puede intentar en unos minutos?',
  mensajeReservaNoConfirmada: 'No pude confirmar la reserva. Le escribe recepción en un momento.',
  mensajeComercioSuspendido: 'Por ahora no estamos atendiendo por este medio.',
};

/**
 * Los rótulos con que la línea «Su asistente no usa hoy estos datos» nombra lo
 * oculto: los de la pantalla. Solo los campos que esta pantalla pinta.
 */
const ROTULOS_OCULTABLES: Partial<Record<IdCampo, string>> = {
  nombreNegocio: 'Nombre del negocio', descripcion: 'Descripción', direccion: 'Dirección del local',
  direccionMaps: 'Enlace de Google Maps', numeroRecepcion: 'Número de recepción',
  calendarioId: 'ID del calendario de Google', politicaCancelacion: 'Política de cancelación',
  horario: 'Horario de atención', nombreAsistente: 'Nombre del asistente',
  nombreQuienAtiende: 'Nombre de quien atiende', tratamiento: 'Cómo trata al cliente',
  estiloEmojis: 'Emojis', instruccionesExtra: 'Indicaciones para el asistente',
  mensajeSaludo: 'Al saludar', mensajeCierre: 'Al cerrar la conversación', mensajeErrorTemporal: 'Si algo falla temporalmente',
  mensajes: 'Otras respuestas fijas', mensajeReservaNoConfirmada: 'Si no se pudo confirmar una reserva',
  mensajeComercioSuspendido: 'Si el servicio está suspendido', catalogoWeb: 'Catálogo web',
};

/** Los rótulos de las respuestas fijas (`config/negocio.mensajes`), en el orden en que se muestran. */
const RESPUESTAS: Record<IdRespuesta, string> = {
  hablarConPersona: 'Si pide hablar con una persona', audioNoEntendido: 'Si no se entiende una nota de voz',
  audioLargo: 'Si una nota de voz es muy larga', archivoNoAbierto: 'Si un archivo no se abre',
  archivoPesado: 'Si un archivo es muy pesado', imagen: 'Si llega una imagen que no reconoce',
  documento: 'Si llega un documento que no puede leer', noReconocido: 'Si llega otro tipo de mensaje',
};

const TOPES: Record<string, number> = {
  ...Object.fromEntries(Object.keys(RESPUESTAS).map((id) => [claveDeRespuesta(id), 300])),
  nombreNegocio: 80, descripcion: 400, direccion: 200, direccionMaps: 200, numeroRecepcion: 15,
  calendarioId: 120, politicaCancelacion: 600, instruccionesExtra: 1500,
  mensajeSaludo: 300, mensajeCierre: 300, mensajeErrorTemporal: 300,
  mensajeReservaNoConfirmada: 300, mensajeComercioSuspendido: 300,
};

/**
 * =============================================================================
 * DÓNDE QUEDA EL LOCAL: enlace de Google Maps y coordenadas del pin
 * (Analisis/34 §2)
 * =============================================================================
 *
 * EL ENLACE ES LO ÚNICO QUE EL ASISTENTE REENVÍA TAL CUAL a un cliente final,
 * dentro de la confirmación de cada cita. Por eso no es texto libre: solo
 * `https://` de un dominio de mapas de Google. La regla de `firestore.rules`
 * (`enlaceDeMapaValido`) y el servidor (`prompt.ts`) usan la MISMA lista; acá
 * se repite para que el comercio no descubra el rechazo con un error rojo. Va
 * en el mismo mensaje que la dirección: no agrega mensajes.
 *
 * LAS COORDENADAS SE GUARDAN COMO NÚMEROS, NUNCA COMO TEXTO, y por eso no caben
 * en `datos` (que guarda solo cadenas): van aparte, como el horario. Con una
 * sola de las dos no se guarda nada: un pin con media coordenada cae en el
 * mar, y Meta lo cobra igual. Solo se usan cuando el cliente pide el pin, que
 * es un mensaje más y solo en ese caso.
 */
const ENLACE_DE_MAPA =
  /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|www\.google\.com\/maps|google\.com\/maps|maps\.google\.com)([/?][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;

type Coordenadas = { lat: string; lng: string };
const SIN_COORDENADAS: Coordenadas = { lat: '', lng: '' };

function leerUbicacion(valor: unknown): Coordenadas {
  if (typeof valor !== 'object' || valor === null) return SIN_COORDENADAS;
  const { lat, lng } = valor as Record<string, unknown>;
  return (typeof lat === 'number' && typeof lng === 'number')
    ? { lat: String(lat), lng: String(lng) } : SIN_COORDENADAS;
}

/**
 * `null` si está bien: las dos vacías (no hay pin) o las dos en rango. Si no,
 * qué corregir. Devuelve también el par numérico listo para guardar.
 */
function leerCoordenadas(c: Coordenadas): { error: string | null; ubicacion: { lat: number; lng: number } | null } {
  const lat = c.lat.trim();
  const lng = c.lng.trim();
  if (lat === '' && lng === '') return { error: null, ubicacion: null };
  if (lat === '' || lng === '') {
    return { error: 'Cargue la latitud y la longitud juntas, o deje las dos vacías.', ubicacion: null };
  }
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) {
    return { error: 'La latitud y la longitud tienen que ser números, con punto decimal (por ejemplo -17.7833).', ubicacion: null };
  }
  if (Math.abs(nLat) > 90 || Math.abs(nLng) > 180) {
    return { error: 'La latitud va de -90 a 90 y la longitud de -180 a 180.', ubicacion: null };
  }
  return { error: null, ubicacion: { lat: nLat, lng: nLng } };
}

/**
 * =============================================================================
 * HORARIO DE ATENCIÓN
 * =============================================================================
 *
 * EL FORMATO GUARDADO ES EL QUE YA LEEN LOS DEMÁS, sin cambiar nada: un mapa
 * `horarios` con claves `lun … dom` y valores `'HH:MM-HH:MM'` o `'cerrado'`.
 * Desde el 23/10/2026 un día admite además TURNO PARTIDO: hasta tres tramos
 * separados por coma sin espacios, `'09:00-12:00,14:00-18:00'`. Un documento de
 * un solo rango se lee y se guarda igual que siempre.
 * Lo leen `horarioAtencion()` (functions/src/core/prompt/prompt.ts), que arma la frase que
 * el asistente le dice al cliente, y `horarioDeHoy()` en el Tablero.
 *
 * UN DÍA SIN DATOS NO SE GUARDA. No es lo mismo que «cerrado»: «cerrado» es un
 * dato que el asistente dice; un día sin clave es un día del que no sabemos
 * nada, y la frase lo omite. Si no hay ningún día, `datosQueNoTenemos()` avisa
 * al asistente que no tiene el horario, y no lo inventa.
 *
 * LA REGLA DE `firestore.rules` REPITE ESTA VALIDACIÓN (`horarioDiaValido`), y
 * es la que manda: acá solo se evita que el comercio descubra el formato con un
 * rechazo del servidor.
 */

/**
 * =============================================================================
 * COMPORTAMIENTO DEL ASISTENTE — tres campos, un escritor por campo
 * =============================================================================
 *
 * `instruccionesExtra` existía en las reglas (≤ 1.500), la pantalla lo leía y
 * lo guardaba, y NO LO DIBUJABA. A Clínica Platinum se le cargó por script un
 * texto con su campaña, sus precios y sus objeciones, y la clínica no lo veía
 * en su consola. Regla de Andres (17/09): lo que NovuChat configura por script
 * TIENE que verse en la consola.
 *
 * El contrato de datos, fijado el 17/09 (lo implementa el servidor):
 *
 *  - `instruccionesExtra` (string ≤ 1.500): lo PROPUESTO por el comercio. Lo
 *    escribe esta pantalla, como escribe los demás campos: viaja en `datos`.
 *  - `instruccionesVigentes` (string ≤ 1.500): lo que el asistente usa. SOLO
 *    LO ESCRIBE EL SERVIDOR; acá se muestra.
 *  - `instruccionesRevision` ({ estado, motivo?, revisadoEn, hash }): el
 *    veredicto del servidor sobre el propuesto. SOLO SERVIDOR; acá se muestra.
 *    `hash` es un sha256 corto del texto revisado.
 *
 * El servidor revisa el propuesto por seguridad en segundos y, si lo aprueba,
 * lo copia a vigentes. Si lo rechaza, vigentes no cambia.
 *
 * POR QUÉ LA PANTALLA NO ESCRIBE NUNCA LOS DOS CAMPOS DEL SERVIDOR. La regla
 * los va a negar, y un `updateDoc` rechazado deja el formulario ENTERO en
 * «el servidor rechazó el cambio»: el comercio no podría guardar ni su
 * dirección. Por eso viven en estados propios (`vigentes`, `revision`) y no en
 * `datos`, que es lo que se guarda. `pruebas/central/comportamiento-pantalla.test.ts`
 * lo verifica leyendo esta fuente.
 *
 * CÓMO SABE LA PANTALLA SI LA REVISIÓN ES DEL TEXTO QUE VE. Calcula el sha256
 * del texto GUARDADO con `crypto.subtle` y lo compara con `revision.hash`
 * como prefijo: si no coincide, el servidor todavía no revisó lo último que se
 * guardó, y se muestra «Guardado, pendiente de revisión» aunque el veredicto
 * anterior haya sido «aprobado». Sin esto, un texto recién guardado heredaría
 * el «Aprobado» del anterior durante los segundos que tarda la revisión, que
 * es exactamente el momento en que el comercio mira la pantalla.
 */
type EstadoRevision = 'pendiente' | 'aprobado' | 'rechazado';

interface Revision {
  estado: EstadoRevision;
  motivo: string;
  revisadoEn: Date | null;
  hash: string;
}

const TOPE_INSTRUCCIONES = TOPES['instruccionesExtra'] ?? 1500;

/** El mapa `instruccionesRevision` tal como lo deja el servidor; `null` si no hay o no se entiende. */
function leerRevision(valor: unknown): Revision | null {
  if (typeof valor !== 'object' || valor === null) return null;
  const v = valor as Record<string, unknown>;
  const estado = v['estado'];
  if (estado !== 'pendiente' && estado !== 'aprobado' && estado !== 'rechazado') return null;
  const fecha = v['revisadoEn'] as { toDate?: () => Date } | undefined;
  return {
    estado,
    motivo: typeof v['motivo'] === 'string' ? v['motivo'] : '',
    revisadoEn: typeof fecha?.toDate === 'function' ? fecha.toDate() : null,
    hash: typeof v['hash'] === 'string' ? v['hash'].trim().toLowerCase() : '',
  };
}

/** sha256 en hexadecimal del texto, o `null` si el navegador no lo puede calcular. */
async function sha256Hex(texto: string): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const resumen = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(resumen)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * ¿La revisión es del texto cuyo sha256 es `hex`? El servidor guarda un sha256
 * CORTO, así que se compara como prefijo del completo. Con menos de 8
 * caracteres no se acepta: sería demasiado fácil que coincidiera por azar.
 * Si el navegador no pudo calcular el hash (`null`), se confía en el servidor.
 */
function revisionCorresponde(revision: Revision, hex: string | null): boolean {
  if (hex === null) return true;
  return revision.hash.length >= 8 && hex.startsWith(revision.hash);
}

export function Configuracion() {
  const { tenantId = '' } = useParams();
  // Esta pantalla es LO COMÚN a cualquier negocio. Lo propio de cada flujo
  // vive en su pestaña («Agenda», «Pedidos y cobro»): ver `web/src/central/lib/flujos.ts`.
  const flujos = useFlujos(tenantId) ?? [];
  // La sección «Horario» no se pinta si NovuChat la ocultó para este comercio
  // (el horario lo dice el asistente desde su configuración base, y lo que se
  // cargara aquí no lo cambiaría). Mientras carga la lista, tampoco. Oculta, el
  // guardado NO toca `horarios` ni lo valida: lo que haya en el documento queda
  // como está. Solo presentación: las reglas siguen siendo las mismas.
  const ocultos = useConsolaOculta(tenantId);
  // QUÉ CAMPOS USA EL ASISTENTE DE ESTE COMERCIO (`tenants/{id}.variantesAsistente`).
  // `visibles` es `null` mientras carga: mientras tanto NO se pinta el formulario
  // ni se deja guardar, porque lo que se manda depende de lo que se ve. Sin el dato
  // por comercio, es lo de siempre menos los campos que ningún asistente lee.
  const { visibles, ocultosPorVariante, conAprobacion } = useCamposDelAsistente(tenantId);
  const ve = (id: IdCampo) => visibles?.has(id) === true;
  const esperaAprobacion = conAprobacion
    ? <>Un cambio se usa cuando NovuChat lo aprueba. Mientras tanto, su asistente usa el texto que ya trae.</> : undefined;
  const conHorario = esVisible(ocultos, 'horario') && ve('horario');
  const conAgenda = flujos.includes('agendamiento');
  const conVenta = flujos.includes('venta');
  // El catálogo web es una capacidad de VENTA y solo de venta (DISENO.md
  // §4octies.0bis). Es cosmético: quien cierra la puerta es la regla, que lee
  // la misma lista. Lo que esto evita es ofrecerle a un salón una casilla que
  // el servidor le va a rechazar.
  const [datos, setDatos] = useState<Record<string, string>>({});
  // `catalogoWebActivo` es un booleano y `datos` guarda solo cadenas, así que
  // va aparte. Convertirlo a 'si'/'no' para que entrara ahí habría hecho que un
  // día alguien lo guardara como la cadena 'false', que en JavaScript es
  // verdadera: el catálogo quedaría publicado creyendo que está apagado.
  const [catalogoWeb, setCatalogoWeb] = useState(false);
  // El horario tampoco cabe en `datos`: son siete días con tres piezas cada
  // uno, y se arma como texto recién al guardar.
  const [horarios, setHorarios] = useState<Record<string, DiaHorario>>(() => leerHorarios({}));
  // Las coordenadas del pin tampoco caben en `datos`: se guardan como NÚMEROS
  // dentro de un mapa `ubicacion`, y `datos` escribe cadenas. Ver arriba.
  const [coordenadas, setCoordenadas] = useState<Coordenadas>(SIN_COORDENADAS);
  // Y, como con el nombre del asistente, los dos se escriben solo si traen
  // valor o si el documento ya los tenía (para poder vaciarlos): así un
  // comercio que no los usa guarda su configuración igual aunque la consola
  // llegue a producción antes que la regla que admite los campos.
  const [teniaUbicacion, setTeniaUbicacion] = useState({ direccionMaps: false, ubicacion: false });
  // NOMBRE DEL ASISTENTE, aparte de `datos` por una razón de despliegue: solo
  // se escribe si tiene texto o si el documento ya lo tenía (para poder
  // vaciarlo). Así un comercio que nunca lo usa guarda su configuración igual
  // aunque la consola llegue a producción antes que la regla que admite el
  // campo, y no descubre el desfase con un «el servidor rechazó el cambio».
  const [nombreAsistente, setNombreAsistente] = useState('');
  const [teniaNombreAsistente, setTeniaNombreAsistente] = useState(false);
  // NOMBRE DE QUIEN ATIENDE: mismo criterio de despliegue que el del asistente.
  const [quienAtiende, setQuienAtiende] = useState('');
  const [teniaQuienAtiende, setTeniaQuienAtiende] = useState(false);
  const [estado, setEstado] = useState<string | null>(null);
  // DE QUÉ COMERCIO SON LOS DATOS DE LA PANTALLA. Hasta que llega `config/negocio` del comercio actual, los
  // campos están vacíos (o son del comercio anterior): guardar entonces apagaría el catálogo web y pisaría textos.
  const [cargadoDe, setCargadoDe] = useState<string | null>(null);
  const cargada = visibles !== null && cargadoDe === tenantId;
  const [errorLectura, setErrorLectura] = useState(false);
  const enLinea = useEnLinea();
  // COMPORTAMIENTO DEL ASISTENTE. Lo propuesto se edita en `datos` (y se
  // guarda con el resto); lo que sigue es del servidor y NO entra en `datos`:
  //  - `instruccionesGuardadas`: el propuesto tal como está en el documento,
  //    para distinguir «hay cambios sin guardar» de «guardado, pendiente».
  //  - `vigentes` y `revision`: solo lectura, ver el encabezado de arriba.
  //  - `hashGuardadas`: el sha256 del texto guardado, junto con el texto del
  //    que se calculó, para no comparar el hash de un texto con otro texto.
  const [instruccionesGuardadas, setInstruccionesGuardadas] = useState('');
  // El número tal como está en el documento: distingue «nunca lo cargó» (se guarda sin él) de «lo vació» (se avisa).
  const [numeroGuardado, setNumeroGuardado] = useState('');
  const [vigentes, setVigentes] = useState('');
  const [revision, setRevision] = useState<Revision | null>(null);
  const [hashGuardadas, setHashGuardadas] = useState<{ texto: string; hex: string | null } | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    setErrorLectura(false);
    return onSnapshot(doc(db, 'tenants', tenantId, 'config', 'negocio'), (d) => {
      // Sin conexión, el primer aviso puede venir de la memoria del navegador y decir «no existe»: no es un dato.
      if (!d.exists() && d.metadata.fromCache) return;
      const v = d.data() ?? {};
      setCargadoDe(tenantId);
      setErrorLectura(false);
      setDatos(datosDeNegocio(v));
      setNumeroGuardado(datosDeNegocio(v)['numeroRecepcion'] ?? '');
      setCatalogoWeb(v['catalogoWebActivo'] === true);
      setHorarios(leerHorarios(v['horarios']));
      setCoordenadas(leerUbicacion(v['ubicacion']));
      setTeniaUbicacion({
        direccionMaps: Object.prototype.hasOwnProperty.call(v, 'direccionMaps'),
        ubicacion: Object.prototype.hasOwnProperty.call(v, 'ubicacion'),
      });
      setNombreAsistente(typeof v['nombreAsistente'] === 'string' ? v['nombreAsistente'] : '');
      setTeniaNombreAsistente(Object.prototype.hasOwnProperty.call(v, 'nombreAsistente'));
      setQuienAtiende(typeof v['nombreQuienAtiende'] === 'string' ? v['nombreQuienAtiende'] : '');
      setTeniaQuienAtiende(Object.prototype.hasOwnProperty.call(v, 'nombreQuienAtiende'));
      setInstruccionesGuardadas(String(v['instruccionesExtra'] ?? ''));
      setVigentes(typeof v['instruccionesVigentes'] === 'string' ? v['instruccionesVigentes'] : '');
      setRevision(leerRevision(v['instruccionesRevision']));
    }, () => setErrorLectura(true));
  }, [tenantId]);

  useEffect(() => {
    let vigente = true;
    void sha256Hex(instruccionesGuardadas).then((hex) => {
      if (vigente) setHashGuardadas({ texto: instruccionesGuardadas, hex });
    });
    return () => { vigente = false; };
  }, [instruccionesGuardadas]);

  const cambiarDia = (clave: string, cambio: Partial<DiaHorario>) =>
    setHorarios((h) => ({
      ...h,
      // Cualquier cambio en el día descarta el aviso de «no se pudo leer»:
      // el comercio ya lo está corrigiendo.
      [clave]: { ...(h[clave] ?? DIA_VACIO), ...cambio, ilegible: undefined },
    }));
  const cambiarTramo = (clave: string, i: number, cambio: Partial<TramoHorario>) =>
    cambiarDia(clave, {
      tramos: (horarios[clave] ?? DIA_VACIO).tramos.map((t, k) => (k === i ? { ...t, ...cambio } : t)),
    });
  const agregarTramo = (clave: string) => {
    const tramos = (horarios[clave] ?? DIA_VACIO).tramos;
    if (tramos.length < MAX_TRAMOS) cambiarDia(clave, { tramos: [...tramos, TRAMO_VACIO] });
  };
  const quitarTramo = (clave: string, i: number) => {
    const tramos = (horarios[clave] ?? DIA_VACIO).tramos.filter((_, k) => k !== i);
    cambiarDia(clave, { tramos: tramos.length ? tramos : [TRAMO_VACIO] });
  };

  const guardar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setEstado(null);
    // Sin saber qué campos están ocultos, o sin los datos guardados de ESTE comercio, no se guarda.
    if (!cargada || visibles === null) {
      setEstado('Todavía se está cargando la configuración. Espere un momento y vuelva a guardar.');
      return;
    }
    const errorObligatorio = errorDatosObligatorios(datos, { numeroRecepcion: numeroGuardado }, ve);
    if (errorObligatorio !== null) {
      setEstado(errorObligatorio);
      return;
    }
    if (conHorario && DIAS_SEMANA.some(([clave]) => errorDelDia(horarios[clave] ?? DIA_VACIO) !== null)) {
      setEstado('Revise el horario de atención: hay un día con las horas incompletas o al revés.');
      return;
    }
    // Una sola línea y hasta 40 caracteres, igual que la regla. El salto de
    // línea no llega desde un `<input>`, pero sí pegando texto: se aplana.
    const nombre = nombreAsistente.replace(/[\r\n]+/g, ' ').trim();
    if (ve('nombreAsistente') && nombre.length > 40) {
      setEstado('El nombre del asistente puede tener hasta 40 caracteres.');
      return;
    }
    const atiende = quienAtiende.replace(/[\r\n]+/g, ' ').trim();
    const errorAtiende = ve('nombreQuienAtiende') ? errorQuienAtiende(atiende) : null;
    if (errorAtiende !== null) {
      setEstado(errorAtiende);
      return;
    }
    // El enlace del mapa: la misma lista de dominios que la regla. El `pattern`
    // del campo ya lo frena en el navegador; esto es para decir POR QUÉ, en vez
    // de un «el servidor rechazó el cambio».
    const direccionMaps = (datos['direccionMaps'] ?? '').trim();
    const conMaps = ve('direccionMaps');
    if (conMaps && direccionMaps !== '' && !ENLACE_DE_MAPA.test(direccionMaps)) {
      setEstado('El enlace del mapa tiene que ser el que da Google Maps al tocar Compartir → Copiar enlace (empieza con https://maps.app.goo.gl/ o https://www.google.com/maps/). No se aceptan enlaces a otros sitios: el asistente se lo manda a sus clientes.');
      return;
    }
    // LAS COORDENADAS SE SACAN DEL ENLACE, no se le piden a nadie. El navegador
    // no puede seguir la redirección del enlace corto —es otro origen—, así que
    // lo hace una Function acotada a los dominios de Google (`mapa.ts`).
    const { error: errorCoordenadas } = leerCoordenadas(coordenadas);
    let { ubicacion } = leerCoordenadas(coordenadas);
    if (conMaps && errorCoordenadas !== null) {
      setEstado(errorCoordenadas);
      return;
    }
    if (conMaps && direccionMaps !== '' && !ubicacion) {
      try {
        const resolver = httpsCallable<{ url: string }, {
          ubicacion: { lat: number; lng: number } | null; motivo: string | null;
        }>(funciones, 'ubicacionDeEnlace');
        const { data } = await resolver({ url: direccionMaps });
        if (data.ubicacion) {
          ubicacion = data.ubicacion;
          setCoordenadas({ lat: String(data.ubicacion.lat), lng: String(data.ubicacion.lng) });
        }
      } catch {
        // Que no se pueda resolver NO impide guardar el enlace: el asistente
        // lo usa como respaldo. Se avisa abajo, con el enlace ya guardado.
      }
    }
    try {
      // El documento se arma en `payloadNegocio` (lib/payloadNegocio.ts): la
      // prueba del guardado completo usa la misma función. Con la sección «Horario»
      // oculta (consolaOculta) NO se escribe `horarios`: lo que hubiera queda como está.
      await updateDoc(doc(db, 'tenants', tenantId, 'config', 'negocio'), payloadNegocio({
        datos, direccionMaps, ubicacion, teniaUbicacion, nombre, teniaNombreAsistente,
        quienAtiende: atiende, teniaQuienAtiende,
        horarios: conHorario ? escribirHorarios(horarios) : undefined, catalogoWeb, uid: auth.currentUser?.uid ?? '',
        // Lo que el asistente no usa no se manda: lo guardado queda intacto.
        omitir: clavesAOmitir(visibles),
      }));
      setEstado((datos['instruccionesExtra'] ?? '') !== instruccionesGuardadas
        ? 'Guardado. Las indicaciones para el asistente se revisan en unos segundos; esta pantalla se actualiza sola.'
        : 'Guardado.');
    } catch {
      setEstado('El servidor rechazó el cambio. Revise los datos.');
    }
  };

  /**
   * EL CAMPO Y SU AYUDA VIAJAN JUNTOS, dentro de un `.grupo`.
   *
   * No es un detalle de maquetación: el formulario se acomoda en varias
   * columnas según el ancho de la pantalla, y en una cuadrícula cada hijo cae
   * en una celda distinta. Con la ayuda suelta al lado del campo, la
   * advertencia de «Dirección del local» aterrizaba debajo de OTRO campo, o
   * cruzada de lado a lado debajo de la fila entera. Un aviso que dice «si deja
   * este campo vacío» tiene que estar pegado al campo del que habla.
   */
  /*
   * LA EXPLICACIÓN FIJA VA DETRÁS DEL «?» (`ayuda`); lo que depende de un dato del comercio —un contador, un estado—
   * se queda a la vista (`aVista`). La pista es HERMANA del `<label>`, nunca hija: si no, el clic iría al campo y el
   * nombre accesible del campo cambiaría. `idPista` conserva el `id` que un campo nombra en `aria-describedby`.
   */
  const grupo = (etiqueta: string, control: React.ReactNode, ayuda?: React.ReactNode,
                 aVista?: React.ReactNode, idPista?: string) => (
    <div className="grupo">
      <label>
        {etiqueta}
        {control}
      </label>
      {ayuda && <Pista de={etiqueta} id={idPista}>{ayuda}</Pista>}
      {aVista && <p className="ayuda">{aVista}</p>}
    </div>
  );

  const opcion = (clave: string, etiqueta: string, opciones: [string, string][],
                  ayuda?: React.ReactNode, aVista?: React.ReactNode) => grupo(etiqueta, (
    <select value={datos[clave] ?? ''}
            onChange={(e) => setDatos({ ...datos, [clave]: e.target.value })}>
      {opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  ), ayuda, aVista);

  const campo = (clave: string, etiqueta: string, ayuda?: React.ReactNode,
                 multilinea = false, aVista?: React.ReactNode) => grupo(etiqueta, multilinea
    ? <textarea
        value={datos[clave] ?? ''}
        maxLength={TOPES[clave] ?? 200}
        placeholder={EJEMPLOS[clave]}
        onChange={(e) => setDatos({ ...datos, [clave]: e.target.value })} />
    : <input
        value={datos[clave] ?? ''}
        maxLength={TOPES[clave] ?? 200}
        placeholder={EJEMPLOS[clave]}
        inputMode={clave === 'numeroRecepcion' ? 'numeric' : undefined}
        onChange={(e) => setDatos({ ...datos, [clave]: e.target.value })} />,
    ayuda, aVista);

  if (visibles === null) {
    return (
      <section>
        <h2>Configuración del negocio</h2>
        <p role="status">Cargando la configuración…</p>
      </section>
    );
  }
  const nombresOcultos = ocultosPorVariante
    .map((id) => ROTULOS_OCULTABLES[id]).filter((r): r is string => r !== undefined);

  return (
    <section>
      <h2>Configuración del negocio</h2>
      {nombresOcultos.length > 0 && (
        <p className="ayuda" role="note">
          Su asistente no usa hoy estos datos: {nombresOcultos.join(', ')}. Lo que
          tenía guardado se conserva.
        </p>
      )}
      <form onSubmit={guardar}>
        {ve('nombreNegocio') && campo('nombreNegocio', 'Nombre del negocio')}
        {ve('descripcion') && campo('descripcion', 'Descripción', undefined, true)}

        {/* ESTE TEXTO LO LEE EL CLIENTE, NO NOSOTROS. Antes decía «el 28 de
            agosto, sin este campo, el asistente inventó una dirección»: es
            NUESTRA bitácora de un defecto NUESTRO, y en la pantalla del
            comercio se lee como si el accidente hubiera sido en su negocio.
            La consola no es el lugar donde contamos nuestros incidentes.
            Lo que sí tiene que saber el comercio es qué pasa si lo deja
            vacío, y eso queda. */}
        {ve('direccion') && campo('direccion', 'Dirección del local', undefined, false,
          <>Si la deja vacía, su asistente no tendrá ese dato actualizado.
          Conviene escribirla completa, con la zona y las referencias — un dato
          equivocado aquí hace que un cliente se presente donde no debe.</>)}

        {/* EL ENLACE Y EL PIN, DEBAJO DE LA DIRECCIÓN. El enlace va en el MISMO
            mensaje que la confirmación de la cita: no cuesta un mensaje más.
            El pin sí (uno, y solo cuando el cliente lo pide), y se le dice. */}
        {ve('direccionMaps') && grupo('Enlace de Google Maps (opcional)', (
          <input value={datos['direccionMaps'] ?? ''} maxLength={TOPES['direccionMaps']}
                 placeholder={EJEMPLOS['direccionMaps']} inputMode="url"
                 pattern="https://(maps\.app\.goo\.gl|goo\.gl/maps|www\.google\.com/maps|google\.com/maps|maps\.google\.com)([/?].*)?"
                 title="El enlace que da Google Maps al tocar Compartir → Copiar enlace"
                 onChange={(e) => setDatos({ ...datos, direccionMaps: e.target.value })} />
        ), <>Se incluye, junto con la dirección, en las confirmaciones y cuando un
          cliente pregunta dónde quedan. Para obtenerlo: busque su local en Google
          Maps, toque <strong>Compartir → Copiar enlace</strong> y péguelo aquí.
          Solo se aceptan enlaces de Google Maps.</>)}
        {/* LAS COORDENADAS NO SE PIDEN. Salían en dos campos, con la
            instrucción de hacer clic derecho en Google Maps y copiar números:
            nadie iba a hacerlo (Andres, 19/09/2026), y sin coordenadas al
            cliente le llega el enlace, que en Android muere con «Invalid
            Dynamic Link». Se sacan del mismo enlace que el comercio ya pegó. */}
        {ve('direccionMaps') && coordenadas.lat !== '' && (
          <p className="ayuda" role="status">
            <strong>Ubicación detectada</strong> del enlace: el asistente puede
            mandar el pin de WhatsApp cuando un cliente pregunte dónde quedan.
            Es un mensaje más, y solo sale si lo piden.
          </p>
        )}
        {ve('direccionMaps') && coordenadas.lat === '' && (datos['direccionMaps'] ?? '') !== '' && (
          <p className="ayuda" role="status">
            De ese enlace no se pudieron sacar las coordenadas. Vuelva a
            copiarlo desde <strong>Compartir → Copiar enlace</strong> en Google
            Maps, sobre el punto exacto de su local.
          </p>
        )}

        {ve('numeroRecepcion') && campo('numeroRecepcion', 'Número de recepción (sin +, solo dígitos)')}
        {/* El calendario del negocio vive en el documento común por historia
            (el flujo de citas lo lee de acá), pero solo tiene sentido con
            reservas: a un restaurante no se le pide una agenda. */}
        {conAgenda && ve('calendarioId') && campo('calendarioId', 'ID del calendario de Google (agenda del negocio)')}
        {ve('politicaCancelacion') && campo('politicaCancelacion', 'Política de cancelación', undefined, true)}

        {conHorario && (
          <>
            <div className="titulo-con-pista">
            <h3>Horario de atención (opcional)</h3>
            <Pista de="Horario de atención">
            <span className="pista-parrafo">
              El asistente usa este horario para responder «¿a qué hora atienden?».
              Marque <strong>Cerrado</strong> los días que no abre; un día que deja
              sin datos no se menciona. Si cierra al mediodía, use{' '}
              <strong>Agregar turno</strong> (hasta tres por día), por ejemplo de
              09:00 a 12:00 y de 14:00 a 18:00. <strong>Es opcional</strong>: si no tiene
              horario fijo, deje todos los días vacíos y el asistente no mencionará
              horarios.
              {conAgenda && <> Si en «Agenda» no cargó a nadie, las citas también
              se ofrecen dentro de este horario.</>}
            </span>
            </Pista>
            </div>
            <p className="ayuda">
              Un horario que pasa la medianoche (por ejemplo, de 18:00 a 02:00) todavía
              no se puede cargar. Por ahora, cargue el cierre a las 23:45 y aclare el
              horario real en la descripción del negocio.
            </p>
            <fieldset className="horario">
              <legend>Días y horas</legend>
              {DIAS_SEMANA.map(([clave, nombre]) => {
                const d = horarios[clave] ?? DIA_VACIO;
                const error = errorDelDia(d);
                return (
                  <div key={clave} className="horario-dia">
                    <strong>{nombre}</strong>
                    <label className="campo-casilla">
                      <input type="checkbox" checked={d.cerrado}
                             onChange={(e) => cambiarDia(clave, { cerrado: e.target.checked })} />
                      <span>Cerrado</span>
                    </label>
                    {/* Paso de 15 minutos: nadie abre a las 9:07. Las horas se
                        conservan al marcar «Cerrado», para que desmarcarlo no
                        obligue a escribirlas de nuevo. Un día puede tener hasta
                        tres turnos (turno partido); el primero conserva las
                        etiquetas de siempre. */}
                    {d.tramos.map((t, i) => {
                      const turno = i === 0 ? '' : `, turno ${i + 1}`;
                      return (
                        <div key={i} className="horario-horas">
                          {i > 0 && <span className="ayuda">Turno {i + 1}</span>}
                          <label>desde
                            <input type="time" step={900} value={t.desde} disabled={d.cerrado}
                                   aria-label={`${nombre}${turno}, desde`} aria-invalid={error !== null}
                                   onChange={(e) => cambiarTramo(clave, i, { desde: e.target.value })} />
                          </label>
                          <label>hasta
                            <input type="time" step={900} value={t.hasta} disabled={d.cerrado}
                                   aria-label={`${nombre}${turno}, hasta`} aria-invalid={error !== null}
                                   onChange={(e) => cambiarTramo(clave, i, { hasta: e.target.value })} />
                          </label>
                          {i > 0 && (
                            <button type="button" className="btn btn-ghost" disabled={d.cerrado}
                                    aria-label={`${nombre}, quitar turno ${i + 1}`}
                                    onClick={() => quitarTramo(clave, i)}>Quitar turno</button>
                          )}
                        </div>
                      );
                    })}
                    {d.tramos.length < MAX_TRAMOS && (
                      <button type="button" className="btn btn-ghost" disabled={d.cerrado}
                              aria-label={`${nombre}, agregar turno`}
                              onClick={() => agregarTramo(clave)}>Agregar turno</button>
                    )}
                    {error && <p role="alert" className="ayuda aviso-datos">{error}</p>}
                    {d.ilegible !== undefined && (
                      <p role="alert" className="ayuda aviso-datos">
                        Lo que había guardado («{d.ilegible}») no tiene un formato que el
                        asistente pueda leer. Vuelva a cargar este día; si guarda sin
                        tocarlo, queda sin datos.
                      </p>
                    )}
                  </div>
                );
              })}
            </fieldset>
          </>
        )}

        {(ve('nombreAsistente') || ve('nombreQuienAtiende') || ve('tratamiento') || ve('estiloEmojis')) && <h3>Voz del asistente</h3>}
        {/* CAPA COMÚN: el nombre vale para TODOS los flujos del negocio
            (reservas, pedidos, captación), por eso vive acá y no en la pestaña
            de un flujo. NovuChat usa «Kenji». */}
        {ve('nombreAsistente') && grupo('Nombre del asistente (opcional)', (
          <input value={nombreAsistente} maxLength={40} placeholder="Sofía"
                 onChange={(e) => setNombreAsistente(e.target.value.replace(/[\r\n]+/g, ' '))} />
        ), <>Es el nombre con el que se presenta su asistente. Si
          lo deja vacío, se presenta como «el asistente virtual
          de {(datos['nombreNegocio'] ?? '').trim() || 'su negocio'}». Ponerle
          nombre no lo hace pasar por una persona: el asistente siempre dice que
          es una inteligencia artificial.</>)}
        {ve('nombreQuienAtiende') && grupo('Nombre de quien atiende (opcional)', (
          <input value={quienAtiende} maxLength={TOPE_QUIEN_ATIENDE} placeholder="Rubén"
                 onChange={(e) => setQuienAtiende(e.target.value.replace(/[\r\n]+/g, ' '))} />
        ), undefined, <>Ningún asistente usa hoy este dato; se conserva por si más adelante
          se activa. Hasta {TOPE_QUIEN_ATIENDE} caracteres
          ({quienAtiende.length}/{TOPE_QUIEN_ATIENDE}); sin enlaces, números largos
          ni referencias a bancos, pagos o a ser una persona.</>)}
        {ve('tratamiento') && (<>
          {opcion('tratamiento', 'Cómo trata al cliente', [
            ['usted', 'De usted'], ['tu', 'De tú'],
            ['vos', 'De vos (Santa Cruz)'], ['neutro', 'Impersonal'],
          ], <>
            En Bolivia el trato cambia por región: en La Paz se usa <em>usted</em> o
            <em> tú</em>, en Santa Cruz se vosea. Es de las cosas que su cliente
            nota en el primer mensaje.
          </>)}
        </>)}
        {ve('estiloEmojis') && opcion('estiloEmojis', 'Emojis', [
          ['ninguno', 'Ninguno'], ['pocos', 'Pocos'], ['muchos', 'Varios'],
        ])}

        {/* ==================================================================
            COMPORTAMIENTO DEL ASISTENTE. Es la casilla «Indicaciones para el
            asistente» que se quitó el 2026-09-06 porque el flujo no la leía.
            Vuelve porque ahora sí: `configuracionFlujo` la entrega en su
            propia clave y el flujo la inserta DELIMITADA y rotulada como dato
            del negocio (Platinum, 16/09), y porque el servidor la revisa
            antes de aplicarla. Ver el encabezado `COMPORTAMIENTO DEL
            ASISTENTE` arriba para el contrato de los tres campos.

            Ocupa la fila entera: 1.500 caracteres no se leen en una celda de
            21rem, y el estado de la revisión tiene que quedar pegado al
            texto del que habla.
            ================================================================== */}
        {ve('instruccionesExtra') && <div className="ancho-total">
          <h3>Comportamiento del asistente</h3>
          {(() => {
            const propuesto = datos['instruccionesExtra'] ?? '';
            const sinGuardar = propuesto !== instruccionesGuardadas;
            // `undefined` mientras se calcula el hash del texto guardado.
            const hex = hashGuardadas?.texto === instruccionesGuardadas ? hashGuardadas.hex : undefined;
            const revisada = revision !== null && hex !== undefined && revisionCorresponde(revision, hex);
            return (<>
              {grupo('Indicaciones para el asistente (opcional)', (
                <textarea
                  value={propuesto}
                  maxLength={TOPE_INSTRUCCIONES}
                  rows={8}
                  aria-describedby="instrucciones-ayuda"
                  placeholder="Campaña de septiembre: limpieza dental a 150 Bs hasta el 30. Ortodoncia solo con valoración previa, que no tiene costo. Si preguntan por implantes, el precio se da en consulta."
                  onChange={(e) => setDatos({ ...datos, instruccionesExtra: e.target.value })} />
              ), <>
                Aquí va lo que el asistente tiene que saber de su negocio <strong>hoy</strong>:
                la campaña vigente, precios y condiciones, cómo responder las dudas
                más comunes de sus clientes y lo que <strong>no</strong> debe afirmar
                (por ejemplo, un resultado garantizado o un precio que se da solo en
                consulta). No cambia cómo se comporta el asistente ni sus reglas, y no
                puede referirse a otros negocios.
              </>, <span className="text-muted">{propuesto.length} de {TOPE_INSTRUCCIONES} caracteres</span>,
              'instrucciones-ayuda')}
              <p className="ayuda">
                <strong>Lo que escriba aquí se revisa automáticamente antes de que el
                asistente lo use.</strong> Si algo no corresponde, le decimos qué, y el
                asistente sigue con la versión anterior mientras tanto.
              </p>

              {sinGuardar && (
                <p className="ayuda aviso-datos" role="status">
                  Hay cambios sin guardar. Se revisan recién cuando guarde.
                </p>
              )}
              {!sinGuardar && instruccionesGuardadas === '' && revision === null && (
                <p className="ayuda">Todavía no cargó indicaciones.</p>
              )}
              {instruccionesGuardadas !== '' && hex !== undefined && !revisada && (
                <p className="ayuda" role="status">
                  <span className="etiqueta">Guardado, pendiente de revisión</span>{' '}
                  La revisión tarda unos segundos; esta pantalla se actualiza sola.
                </p>
              )}
              {revisada && revision.estado === 'pendiente' && (
                <p className="ayuda" role="status">
                  <span className="etiqueta">Pendiente de revisión</span>{' '}
                  La revisión tarda unos segundos; esta pantalla se actualiza sola.
                </p>
              )}
              {revisada && revision.estado === 'aprobado' && (
                <p className="ayuda" role="status">
                  <span className="etiqueta ok">Aprobado y en uso</span>{' '}
                  {revision.revisadoEn
                    ? <>desde el {revision.revisadoEn.toLocaleString('es-BO')}.</>
                    : <>El asistente ya lo usa.</>}
                </p>
              )}
              {revisada && revision.estado === 'rechazado' && (
                <p className="ayuda aviso-datos" role="status">
                  <span className="etiqueta alerta">Rechazado</span>{' '}
                  {revision.motivo !== ''
                    ? <><TextoSeguro valor={revision.motivo} maxLargo={600} />{' '}</>
                    : <>No se indicó el motivo. </>}
                  <strong>El asistente sigue usando la versión anterior.</strong> Corrija
                  el texto y vuelva a guardar para que se revise de nuevo.
                </p>
              )}

              {/* Lo que el asistente USA HOY, cuando no es lo que está en
                  pantalla: mientras la revisión no aprueba lo nuevo, el comercio
                  tiene que poder ver qué está diciendo su asistente. */}
              {vigentes !== propuesto && (vigentes === ''
                ? <p className="ayuda">
                    Hoy el asistente no usa ninguna indicación adicional
                    {instruccionesGuardadas !== '' && <>: la que guardó todavía no fue aprobada</>}.
                  </p>
                : <details className="plegable">
                    <summary>Lo que el asistente usa hoy</summary>
                    <p className="ayuda">
                      Es la última versión aprobada. Cambia cuando lo que guarde
                      arriba pase la revisión.
                    </p>
                    <p><TextoSeguro valor={vigentes} maxLargo={TOPE_INSTRUCCIONES} /></p>
                  </details>
              )}
            </>);
          })()}
        </div>}

        {(ve('mensajeSaludo') || ve('mensajeCierre') || ve('mensajeErrorTemporal') || ve('mensajes') || ve('mensajeReservaNoConfirmada') || ve('mensajeComercioSuspendido')) && <h3>Mensajes fijos</h3>}
        {ve('mensajeSaludo') && campo('mensajeSaludo', 'Al saludar', esperaAprobacion, true)}
        {ve('mensajeCierre') && campo('mensajeCierre', 'Al cerrar la conversación', esperaAprobacion, true)}
        {ve('mensajeErrorTemporal') && campo('mensajeErrorTemporal', 'Si algo falla temporalmente', esperaAprobacion, true)}
        {ve('mensajes') && <>
          <h4>Otras respuestas fijas</h4>
          <p className="ayuda">Si deja una vacía, su asistente usa la que ya trae.{esperaAprobacion && <> {esperaAprobacion}</>}</p>
          {IDS_RESPUESTAS.map((id) => <Fragment key={id}>{campo(claveDeRespuesta(id), RESPUESTAS[id], undefined, true)}</Fragment>)}
        </>}
        {ve('mensajeReservaNoConfirmada') && campo('mensajeReservaNoConfirmada', 'Si no se pudo confirmar una reserva', undefined, true)}
        {ve('mensajeComercioSuspendido') && campo('mensajeComercioSuspendido', 'Si el servicio está suspendido',
          <>Solo se puede escribir mientras el servicio está activo. Conviene
          dejarlo preparado.</>, true)}

        {/* ==================================================================
            CATÁLOGO WEB PROPIO.

            POR QUÉ ESTÁ EN ESTA PANTALLA Y NO EN LA DEL CATÁLOGO. Lo de acá es
            IDENTIDAD —el logo y el color con los que el negocio se presenta—,
            no contenido del catálogo. Y por la política de capas
            (DISENO.md §4sexies) la identidad es común a cualquier flujo: el día
            que un salón derive a un catálogo de servicios, esto ya sirve sin
            mudar nada.

            POR QUÉ LA MARCA ES DEL COMERCIO. Decidido con Andres: el cliente
            final cree —con razón— que está hablando con la panadería. Si al
            tocar el enlace aparece una marca que no le presentaron, duda, y una
            duda en el momento de pagar es una venta perdida. NovuChat va en el
            pie de la página, chico y visible.
            ================================================================== */}
        {conVenta && ve('catalogoWeb') && (<>
          <div className="titulo-con-pista">
            <h3>Catálogo web</h3>
            <Pista de="Catálogo web">
              <span className="pista-parrafo">
                El cliente navega, elige y confirma en la página, y{' '}
                <strong>el pedido vuelve solo a la conversación de WhatsApp</strong>:
                no tiene que copiar ni pegar nada, y no puede cambiar los precios en el
                camino. Cada enlace sirve para una conversación y vence a los tres días.
              </span>
              <span className="pista-parrafo">
                Se publica lo que esté <strong>activo y con precio</strong> en la
                pestaña de catálogo, con su foto. Lo que esté dado de baja no aparece,
                y <strong>lo que quedó «a consultar» tampoco</strong>: en una página
                con botón de comprar, un ítem sin precio genera una consulta que el
                asistente no puede cerrar.
              </span>
            </Pista>
          </div>
          <label className="campo-casilla">
            <input type="checkbox" checked={catalogoWeb}
                   onChange={(e) => setCatalogoWeb(e.target.checked)} />
            <span>
              Publicar mi catálogo como página web, para que el asistente pueda
              mandarle el enlace a un cliente.
            </span>
          </label>
          <LogoDelComercio tenantId={tenantId} />

          <fieldset className="paletas">
            <legend>
              Colores de la página
              <Pista de="Colores de la página">
                Son cinco y no un selector de color libre, por dos razones. La página
                necesita <strong>tres</strong> tonos que combinen —el botón, el botón
                presionado y el fondo de las categorías—, y elegirlos de a uno termina
                casi siempre en texto que no se lee sobre su fondo. Estas cinco están
                medidas: en todas, lo escrito se lee.
              </Pista>
            </legend>
            {(Object.keys(PALETAS) as PaletaId[]).map((id) => {
              const p = PALETAS[id];
              const elegida = (datos['paleta'] ?? PALETA_POR_DEFECTO) === id;
              return (
                <label key={id} className="paleta" aria-current={elegida}>
                  <input type="radio" name="paleta" value={id} checked={elegida}
                         onChange={() => setDatos({ ...datos, paleta: id })} />
                  <span className="paleta-muestra" aria-hidden="true">
                    <span style={{ background: p.base }} />
                    <span style={{ background: p.oscuro }} />
                    <span style={{ background: p.suave }} />
                  </span>
                  <span className="paleta-texto">
                    <strong>{p.nombre}</strong>
                    <span className="text-muted">{p.sugerencia}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        </>)}

        {/* «Indicaciones para el asistente» estuvo acá hasta el 2026-09-06 y
            volvió el 17/09 como «Comportamiento del asistente», arriba de los
            mensajes fijos: ahora el flujo la lee y el servidor la revisa. */}
        {(() => {
          const motivo = motivoGuardarDeshabilitado({ cargada, enLinea, errorLectura });
          return (<>
            <button type="submit" disabled={motivo !== null} aria-describedby={motivo !== null ? 'guardar-motivo' : undefined}>Guardar</button>
            {motivo !== null && <p id="guardar-motivo" className="ayuda" role="status">{motivo}</p>}
            {cargada && errorLectura && <p className="ayuda alerta" role="alert">{AVISO_LECTURA_INTERRUMPIDA}</p>}
          </>);
        })()}
      </form>
      {estado && <p role="status">{estado}</p>}
    </section>
  );
}


/**
 * =============================================================================
 * EL LOGO — se sube desde acá, y se guarda dentro del documento
 * =============================================================================
 *
 * POR QUÉ NO HAY UN DEPÓSITO DE ARCHIVOS DETRÁS. Montar Firebase Storage —su
 * bucket, sus reglas, su CORS— para UN archivo por comercio es mucha superficie
 * nueva, y convierte a NovuChat en custodio de archivos de terceros. Un logo
 * recortado a 320 px entra en unas decenas de kilobytes, muy por debajo del
 * máximo de 1 MiB de un documento de Firestore. Es la misma economía que llevó
 * a referenciar las fotos de los productos por URL en vez de alojarlas; la
 * diferencia es que un logo es uno solo, y el comercio no siempre tiene dónde
 * publicarlo — que era justamente el problema de pedirle una dirección.
 *
 * SE RECORTA EN EL NAVEGADOR, ANTES DE SUBIR. La foto que sale de un celular
 * son tres o cuatro megas: sin recortar no entraría en el documento, y el
 * comercio se toparía con un rechazo del servidor sin entender por qué. Acá se
 * reduce a 320 px del lado más largo y se baja la calidad hasta que entre.
 *
 * VIVE EN `/config/marca`, NO EN `/config/negocio`. `configuracionFlujo` lee
 * `negocio` en CADA consulta del flujo de n8n: el logo ahí le agregaría decenas
 * de kilobytes a cada mensaje que responde el asistente, para un dato que el
 * asistente no usa nunca.
 */
function LogoDelComercio({ tenantId }: { tenantId: string }) {
  const [logo, setLogo] = useState('');
  const [estado, setEstado] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!tenantId) return;
    return onSnapshot(doc(db, 'tenants', tenantId, 'config', 'marca'),
      (d) => setLogo(String(d.data()?.['logo'] ?? '')),
      () => setEstado('No se pudo leer el logo.'));
  }, [tenantId]);

  const guardar = async (valor: string) => {
    await setDoc(doc(db, 'tenants', tenantId, 'config', 'marca'), {
      logo: valor,
      actualizadoPor: auth.currentUser?.uid ?? '',
      actualizadoEn: serverTimestamp(),
    });
  };

  const alElegir = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setEstado(null);
    setSubiendo(true);
    try {
      const datos = await recortar(f);
      await guardar(datos);
      setEstado('Logo actualizado. Ya se ve en su catálogo web.');
    } catch (error) {
      // Nunca el texto crudo del SDK: la causa, en palabras del comercio.
      setEstado(mensajeDeErrorDeLogo(error));
    } finally {
      setSubiendo(false);
      if (archivo.current) archivo.current.value = '';
    }
  };

  const quitar = async () => {
    setEstado(null);
    try {
      await guardar('');
      setEstado('Logo quitado.');
    } catch (error) { setEstado(mensajeDeErrorDeLogo(error)); }
  };

  return (
    <div className="campo-logo">
      <label>Logo del negocio
        <input ref={archivo} className="input" type="file"
               accept="image/png,image/jpeg,image/webp"
               onChange={(e) => void alElegir(e)} disabled={subiendo} />
      </label>
      <Pista de="Logo del negocio">
        Un PNG, un JPG o un WebP. Se achica solo a 320 píxeles por el lado más largo y se ve entero,
        sin recortes: no hace falta que lo prepare, suba el que tenga. Se ve arriba de todo en la página
        que abren sus clientes.
      </Pista>
      {logo !== '' && (
        <div className="logo-previa">
          {/* Es la imagen que el comercio acaba de elegir y ya está recortada
              por este mismo código; se muestra tal cual para que vea lo que sus
              clientes van a ver, con el mismo encuadre que usa la página. */}
          <img src={logo} alt="Logo cargado" />
          <button type="button" className="btn btn-ghost" onClick={() => void quitar()}>
            Quitar
          </button>
        </div>
      )}
      {subiendo && <p role="status">Procesando la imagen…</p>}
      {estado && <p role="status">{estado}</p>}
    </div>
  );
}

/** Tope del campo en las reglas. Acá se usa para saber cuándo seguir bajando. */
const TOPE_LOGO = 200_000;

/**
 * Reduce la imagen a 320 px del lado más largo y devuelve `data:image/…`.
 *
 * BAJA LA CALIDAD HASTA QUE ENTRE, en vez de rechazar. Un logo con mucho
 * detalle o con transparencia puede pasarse del tope incluso a 320 px; probar
 * con calidades decrecientes resuelve el caso sin que el comercio tenga que
 * saber qué es un kilobyte. Si aun así no entra, se lo dice con una salida.
 */
async function recortar(archivo: File): Promise<string> {
  // Sin `URL.createObjectURL`: la CSP no admite `blob:` en `img-src` y esa
  // carga fallaba siempre (ver `lib/decodificarImagen.ts`).
  const img = await decodificarImagen(archivo);
  try {
    if (img.ancho < 1 || img.alto < 1) throw new ErrorDeImagen('ilegible');
    const LADO = 320;
    const escala = Math.min(1, LADO / Math.max(img.ancho, img.alto));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(img.ancho * escala));
    lienzo.height = Math.max(1, Math.round(img.alto * escala));
    const ctx = lienzo.getContext('2d');
    if (!ctx) throw new ErrorDeImagen('sin-lienzo');
    ctx.drawImage(img.fuente, 0, 0, lienzo.width, lienzo.height);

    // WebP primero por tamaño; si el navegador no sabe codificarlo, `toDataURL`
    // devuelve un PNG en silencio, que la validación acepta igual.
    for (const calidad of [0.9, 0.75, 0.6, 0.45]) {
      const datos = lienzo.toDataURL('image/webp', calidad);
      if (datos.length <= TOPE_LOGO) return datos;
    }
    throw new ErrorDeImagen('pesada');
  } finally {
    img.cerrar();
  }
}
