/**
 * AYUDA Y MANUAL DE LA CONSOLA: UNA sola fuente para las dos cosas.
 *
 * El botón «Ayuda» de la cabecera muestra la sección de la pantalla en la que se está; la página «Manual» las muestra
 * todas, con índice. Las dos leen esta lista: no hay un texto para el botón y otro para el manual que se separen con
 * el tiempo.
 *
 * LA CLAVE DE CADA SECCIÓN ES EL TRAMO DE LA RUTA (`tramoDeTitulo`), el mismo que titula la pestaña del navegador.
 * `pruebas/central/ayuda.test.ts` exige una sección por cada ruta de `App.tsx` y por cada pestaña del registro: una
 * pantalla nueva sin ayuda no se fusiona.
 *
 * ES TEXTO PARA EL CLIENTE. Trato de usted, en positivo, sin nombres de comercios, sin términos internos. Cada nombre
 * de botón o de campo va entre «» y la prueba comprueba que existe tal cual en el código de la consola: si alguien
 * renombra un botón, la ayuda que lo cita falla en CI en vez de quedar mintiendo.
 *
 * «Próximamente» marca lo que todavía no está habilitado para los comercios (`proximamente: true`): se anuncia, no se
 * explica como si funcionara.
 */

import { IDS_CAMPOS } from '../../../../functions/src/central/campos-del-asistente';
import type { IdCampo } from '../../../../functions/src/central/campos-del-asistente';

export type RolDeAyuda = 'admin' | 'oper';

export interface ElementoDeAyuda {
  /** El rótulo tal como se ve en la pantalla. */
  nombre: string;
  /** Para qué sirve, en una oración. */
  que: string;
  /** Todavía no está habilitado: se muestra con la marca «Próximamente». */
  proximamente?: true;
  /**
   * El campo de Configuración (o de un bloque de módulo) al que se refiere. Solo se muestra si el asistente del
   * comercio lo usa (`filtrarPorCampos`): la ayuda no afirma nada de un dato que su pantalla no ofrece.
   */
  campo?: IdCampo;
  /** Una frase más que se agrega a `que` solo si el asistente del comercio usa ese campo. */
  ademas?: { campo: IdCampo; texto: string };
}

export interface SeccionDeAyuda {
  /** Tramo de la ruta: `conversaciones`, `catalogo`… Las secciones generales usan un id propio (`general-…`). */
  id: string;
  titulo: string;
  /** Qué es y para qué sirve la pantalla. */
  resumen: string[];
  /** Paso a paso de la tarea más común. */
  pasos?: string[];
  /** Botones, campos y filtros de la pantalla. */
  elementos?: ElementoDeAyuda[];
  /** Consejos de uso. */
  consejos?: string[];
  /** Qué hacer si algo no sale como se espera. */
  siFalla?: string[];
  /** Quién ve la pantalla. Vacío = cualquiera que haya ingresado. */
  roles: RolDeAyuda[];
  /** La pantalla depende de una función contratada: solo se lista si el menú del negocio trae esa ruta. */
  porModulo?: true;
  /** Solo para el equipo de NovuChat. */
  soloPropietario?: true;
}

const TODOS: RolDeAyuda[] = ['admin', 'oper'];
const ADMIN: RolDeAyuda[] = ['admin'];

export const SECCIONES_DE_AYUDA: readonly SeccionDeAyuda[] = [
  {
    id: 'general-consola',
    titulo: 'Qué es la consola',
    roles: [],
    resumen: [
      'La consola es el panel de control de su asistente de WhatsApp. Desde aquí usted ve las conversaciones del asistente con sus clientes, atiende personalmente a un cliente cuando hace falta, mantiene al día la información con la que el asistente responde y sigue el consumo de su plan.',
      'Funciona en el navegador de la computadora y del celular, sin instalar nada. El menú se abre y se cierra con el botón de tres rayas de arriba a la izquierda.',
    ],
    elementos: [
      { nombre: 'Ayuda', que: 'Está arriba, en todas las pantallas. Explica la pantalla en la que usted se encuentra.' },
      { nombre: 'Manual', que: 'Está al pie del menú. Reúne la ayuda de todas las pantallas, con índice.' },
    ],
  },
  {
    id: 'general-roles',
    titulo: 'Roles: administrador y operador',
    roles: [],
    resumen: [
      'Cada persona de su equipo entra con su propio correo. Lo que puede hacer depende de su rol.',
      'El administrador (dueño o encargado) hace todo: atiende conversaciones, configura el negocio, agrega a su equipo, bloquea contactos y revisa el consumo y la cuenta.',
      'El operador (quien atiende a los clientes) toma conversaciones, responde y envía archivos y notas de voz, cuando su negocio tiene activadas esas funciones. Además ve Inicio, Consumo y Reclamos, y Pedidos y Cobros si su negocio los usa.',
    ],
    siFalla: [
      'Si una pantalla dice «Sin permiso», esa sección corresponde a otro rol. El administrador de su negocio puede revisar su rol en Usuarios.',
    ],
  },
  {
    id: 'ingresar',
    titulo: 'Ingresar',
    roles: [],
    resumen: ['Usted entra con su correo y su contraseña.'],
    pasos: [
      'Abra la dirección de la consola en su navegador.',
      'Escriba su correo y su contraseña.',
      'Toque «Ingresar».',
    ],
    siFalla: [
      'Si olvidó su contraseña, escriba su correo y pida el enlace para crear una nueva: le llega por correo.',
      'Si su correo trabaja con más de un negocio, primero verá «Elija una cuenta».',
    ],
  },
  {
    id: 'cuentas',
    titulo: 'Elegir cuenta',
    roles: [],
    resumen: [
      'Aparece cuando su correo trabaja con más de un negocio. Cada cuenta muestra el nombre del negocio y su rol en él.',
    ],
    pasos: [
      'Toque «Entrar» en el negocio que quiere usar.',
      'Para pasar a otro negocio, abra el menú y toque «Cambiar de cuenta».',
    ],
    elementos: [
      { nombre: 'Actualizar permisos', que: 'Vuelve a leer sus cuentas. Úselo si le acaban de dar acceso a un negocio y todavía no aparece.' },
    ],
  },
  {
    id: 'inicio',
    titulo: 'Inicio',
    roles: TODOS,
    resumen: [
      'Es la primera pantalla después de ingresar. El administrador ve de un vistazo cómo va su asistente: las conversaciones del mes (lo que cuenta en su plan), los mensajes enviados y recibidos, las personas atendidas y las veces que una conversación pasó a una persona de su equipo.',
      'Todos ven si su negocio está abierto hoy según el horario cargado, cuántos servicios o productos sabe ofrecer el asistente y, el administrador, el estado de su cuenta.',
    ],
    elementos: [
      { nombre: 'Hoy', que: 'Junto con «7 días» y «30 días», cambia el período de los mensajes y de las veces que una conversación pasó a su equipo. Las conversaciones del mes siempre van por mes.' },
      { nombre: 'Pasaron a su equipo', que: 'Cuenta las veces que, en el período, el asistente pasó una conversación a una persona de su equipo o esta llegó al límite de respuestas. No cuenta los casos en que usted tomó la conversación.' },
      { nombre: 'Lo que el asistente sabe ofrecer', que: 'Cuántos servicios o productos tiene cargados. Si su asistente ofrece el catálogo de su tienda en línea, la tarjeta lo dice.' },
      { nombre: 'Ver el consumo', que: 'Abre el detalle mes a mes.' },
      { nombre: 'Ver conversaciones', que: 'Abre la lista de conversaciones.' },
      { nombre: 'Ver detalle', que: 'Abre el estado de su cuenta.' },
    ],
    consejos: [
      'Un cliente que pasó a su equipo espera a una persona: revise «Necesita humano» en Conversaciones.',
      'Si no cargó un horario, la tarjeta dice «Sin horario fijo».',
    ],
  },
  {
    id: 'conversaciones',
    titulo: 'Conversaciones',
    roles: TODOS,
    resumen: [
      'Aquí está cada conversación de WhatsApp de su negocio, la más reciente arriba. Usted ve lo que el asistente responde y decide cuándo atender en persona.',
      'Cada conversación muestra el nombre del cliente, su último mensaje y la fecha. El número verde indica mensajes que nadie de su equipo leyó todavía. «Necesita humano» reúne las conversaciones que el asistente pasó a una persona o que llegaron a su límite de respuestas, con actividad en las últimas 24 horas. «Ventana cerrada» significa que pasaron más de 24 horas desde el último mensaje del cliente.',
      'WhatsApp permite escribirle libremente a un cliente durante las 24 horas siguientes a su último mensaje: esa es la ventana. La consola le muestra cuánto tiempo queda.',
    ],
    pasos: [
      'Toque una conversación para leerla completa. Los mensajes del cliente están a la izquierda y las respuestas de su negocio a la derecha.',
      'Para atender usted: abra «⋯ Opciones» y toque «Tomar conversación». El asistente deja de responderle a ese cliente desde el siguiente mensaje del cliente.',
      'Escriba en «Mensaje para el cliente» y toque «Enviar». Su respuesta llega por el mismo WhatsApp de su negocio.',
      'Al terminar, responda lo pendiente, abra «⋯ Opciones» y toque «Devolver al asistente».',
    ],
    elementos: [
      { nombre: 'Todas', que: 'Junto con «El asistente atiende», «Necesita humano», «No leídas» y «Ventana por vencer», filtra la lista y muestra cuántas hay en cada grupo.' },
      { nombre: 'Buscar por teléfono, nombre o palabra', que: 'Muestra solo las conversaciones que coinciden. La tecla / lleva directo al cuadro.' },
      { nombre: '⋯ Opciones', que: 'Reúne las acciones sobre la conversación y sobre el cliente.' },
      { nombre: 'Tomar conversación', que: 'Usted pasa a atender al cliente. Disponible mientras la ventana de 24 horas está abierta y si su negocio tiene activada la atención por personas. La pausa del asistente rige desde el siguiente mensaje del cliente: una respuesta que el asistente ya estaba enviando sale igual.' },
      { nombre: 'Devolver al asistente', que: 'El asistente vuelve a atender con el próximo mensaje del cliente, así que antes responda lo pendiente. Si usted lo olvida, el asistente retoma solo tras 30 minutos sin que usted escriba o al cerrarse la ventana de 24 horas.' },
      { nombre: 'Adjuntar archivo', que: 'Con la conversación tomada, envía una foto o un documento. Aparece solo si su negocio tiene activado el envío de archivos.' },
      { nombre: 'Grabar nota de voz', que: 'Con la conversación tomada, graba y envía un audio de WhatsApp. Aparece solo si su negocio tiene activado el envío de archivos.' },
      { nombre: 'No contactar', que: 'Marca al cliente que pidió no recibir mensajes de su negocio. El asistente sigue respondiendo cuando el cliente escribe; solo se detienen los mensajes que su negocio envía por iniciativa propia, como recordatorios y campañas.' },
      { nombre: 'Bloquear contacto', que: 'El asistente deja de responder a ese teléfono del todo, desde el siguiente mensaje del cliente, y no avisa a recepción. Lo hace el administrador y solo cuando ninguna persona tiene tomada la conversación.' },
      { nombre: 'Abrir en WhatsApp', que: 'Abre el chat en su propio WhatsApp. Lo que escriba ahí queda fuera de la consola: para que todo quede registrado, use «Tomar conversación».' },
      { nombre: 'Cargar mensajes anteriores', que: 'Trae los mensajes más antiguos de la conversación.' },
      { nombre: 'Ver', que: 'Abre la foto, el audio o el documento que envió el cliente. «Descargar» lo guarda en su equipo.' },
      { nombre: 'Retomar conversación', que: 'Con la ventana de 24 horas cerrada, envía una plantilla de WhatsApp para volver a escribirle al cliente. Antes muestra el costo aproximado y pide marcar una casilla. Aparece solo si NovuChat lo activó para su negocio.' },
    ],
    consejos: [
      'Rutina recomendada: empiece el día por «Necesita humano», siga con «Ventana por vencer» y termine con «No leídas».',
      'Las flechas ↑ y ↓ de arriba pasan a la conversación anterior o siguiente sin volver a la lista; con el teclado, Alt+↑ y Alt+↓.',
      'Si otra persona de su equipo tomó la conversación, usted la puede leer y, si hace falta, tomarla usted.',
    ],
    siFalla: [
      'Si no ve «Tomar conversación», puede ser que la ventana de 24 horas esté cerrada (podrá tomarla cuando el cliente vuelva a escribir) o que la atención por personas todavía no esté activada para su negocio: la pantalla se lo dice.',
      'Si un mensaje suyo queda sin enviar, la conversación se lo indica y puede intentarlo de nuevo.',
    ],
  },
  {
    id: 'configuracion',
    titulo: 'Configuración',
    roles: ADMIN,
    resumen: [
      'Son los datos de su negocio que usa su asistente. La pantalla muestra solo los que su asistente usa hoy; lo demás queda guardado.',
      'Si algún dato no se muestra, una línea arriba del formulario lo nombra y aclara que lo guardado se conserva.',
    ],
    pasos: [
      'Complete o corrija el dato que necesita.',
      'Toque «Guardar» al pie de la pantalla.',
      'El asistente lee el dato nuevo en el siguiente mensaje.',
    ],
    elementos: [
      { nombre: 'Nombre del negocio', que: 'Es como el asistente nombra a su negocio.', campo: 'nombreNegocio' },
      { nombre: 'Descripción', que: 'Qué hace su negocio, en pocas líneas.', campo: 'descripcion' },
      { nombre: 'Dirección del local', que: 'Es lo que el asistente le dice al cliente. Escríbala completa, con zona y referencias: si la deja vacía, su asistente no tendrá ese dato actualizado.', campo: 'direccion' },
      { nombre: 'Enlace de Google Maps (opcional)', que: 'Se incluye, junto con la dirección, en las confirmaciones y cuando un cliente pregunta dónde quedan. Solo se aceptan enlaces de Google Maps.', campo: 'direccionMaps' },
      { nombre: 'Número de recepción (sin +, solo dígitos)', que: 'El WhatsApp al que su asistente avisa a su equipo.', campo: 'numeroRecepcion' },
      { nombre: 'ID del calendario de Google (agenda del negocio)', que: 'El calendario donde el asistente agenda las citas. Solo aparece si su negocio usa Agenda.', campo: 'calendarioId' },
      { nombre: 'Política de cancelación', que: 'Lo que el asistente responde cuando un cliente pregunta por cancelar.', campo: 'politicaCancelacion' },
      { nombre: 'Horario de atención (opcional)', que: 'Marque «Cerrado» los días que no abre. Con «Agregar turno» carga hasta tres turnos por día. Si no carga ninguno, el asistente no menciona horarios.', campo: 'horario' },
      { nombre: 'Nombre del asistente (opcional)', que: 'Es el nombre con el que se presenta su asistente. Con nombre o sin él, se presenta como asistente virtual y, si le preguntan, dice con naturalidad que es una inteligencia artificial.', campo: 'nombreAsistente' },
      { nombre: 'Nombre de quien atiende (opcional)', que: 'Ningún asistente usa hoy este dato: se conserva por si más adelante se activa.', campo: 'nombreQuienAtiende' },
      { nombre: 'Cómo trata al cliente', que: 'El trato del asistente hacia el cliente: formal, informal o impersonal. Es lo que su cliente nota en el primer mensaje.', campo: 'tratamiento' },
      { nombre: 'Emojis', que: 'Ninguno, pocos o varios.', campo: 'estiloEmojis' },
      { nombre: 'Indicaciones para el asistente (opcional)', que: 'Hasta 1500 caracteres con lo que el asistente debe saber hoy, como la campaña vigente. Se revisan automáticamente antes de usarse; si algo no corresponde, la pantalla lo dice y el asistente sigue con la versión anterior.', campo: 'instruccionesExtra' },
      { nombre: 'Al saludar', que: 'Lo primero que el asistente le dice a un cliente nuevo. Tiene que presentarse como asistente. Un cambio se usa cuando NovuChat lo aprueba; mientras tanto, su asistente usa el que ya trae.', campo: 'mensajeSaludo' },
      { nombre: 'Al cerrar la conversación', que: 'El texto que el asistente usa al despedirse.', campo: 'mensajeCierre' },
      { nombre: 'Si algo falla temporalmente', que: 'El texto que el asistente envía cuando tiene un problema pasajero.', campo: 'mensajeErrorTemporal' },
      { nombre: 'Otras respuestas fijas', que: 'Lo que su asistente contesta en casos puntuales: si piden hablar con una persona, si no se entiende una nota de voz o si un archivo no se abre. Un cambio se usa cuando NovuChat lo aprueba.', campo: 'mensajes' },
      { nombre: 'Si no se pudo confirmar una reserva', que: 'El texto que el asistente envía cuando una reserva no quedó confirmada.', campo: 'mensajeReservaNoConfirmada' },
      { nombre: 'Si el servicio está suspendido', que: 'Ningún asistente usa hoy este texto: se conserva por si más adelante se activa.', campo: 'mensajeComercioSuspendido' },
      { nombre: 'Catálogo web', que: 'Publica su catálogo como página web con su logo y sus colores, para que el asistente mande el enlace al cliente. Solo aparece si su negocio vende.', campo: 'catalogoWeb' },
      { nombre: 'Horario que pasa la medianoche', que: 'Cargar un turno como de 18:00 a 02:00. Por ahora, cargue el cierre a las 23:45 y aclare el horario real en la descripción.', proximamente: true },
    ],
    consejos: [
      'Mantener estos datos al día es la mejor forma de que el asistente responda bien.',
    ],
    siFalla: [
      'Si un dato no se guarda, la pantalla indica cuál revisar. Corríjalo y toque «Guardar» otra vez.',
      'Si «Guardar» aparece deshabilitado, debajo del botón se indica el motivo: no hay conexión a internet, los datos de su negocio todavía están cargando o no se pudieron leer (en ese caso, recargue la página).',
    ],
  },
  {
    id: 'catalogo',
    titulo: 'Servicios o Productos',
    roles: ADMIN,
    resumen: [
      'Es lo que su negocio ofrece, con precio y foto. Según su asistente, es lo que ofrece por WhatsApp y en su catálogo web. La pantalla se llama Servicios, Productos o Catálogo según su negocio, y arriba indica cuántos ítems permite su plan.',
      'Si la pantalla le avisa que su asistente todavía no ofrece desde esta lista, lo que cargue queda guardado y se usa en su catálogo web si lo tiene encendido. Si le avisa que su asistente ofrece el catálogo de su tienda en línea, los cambios de productos, precios y existencias se hacen en su tienda.',
    ],
    pasos: [
      'Para agregar: toque «Agregar producto» o «Agregar servicio» arriba de la lista, complete los campos y toque «Agregar». La foto puede subirla desde su equipo o pegar la dirección de una foto publicada.',
      'Para cambiar un ítem: toque «Editar» en su fila.',
      'Para dejar de ofrecerlo: toque «Dar de baja». El ítem conserva su historial y puede volver a ofrecerse con «Volver a ofrecer».',
    ],
    elementos: [
      { nombre: 'Buscar', que: 'Junto con los filtros de área, estado, foto, existencias y precio, encuentra un ítem en un catálogo largo.' },
      { nombre: 'Ordenar por', que: 'Ordena por nombre, precio, existencias o fecha de cambio.' },
      { nombre: 'Precio (déjelo vacío si se cotiza)', que: 'Con Agenda, si lo deja vacío el asistente dice que el precio se da en consulta. Sin Agenda, si lo deja vacío el asistente no ofrece el producto y no aparece en su catálogo web: para que se ofrezca, cargue su precio. No ponga cero: cero significa gratis.' },
      { nombre: 'Foto (opcional)', que: 'La dirección de una foto que ya tenga publicada (su web, su Drive con enlace público, su Instagram). Se muestra en su catálogo web desde donde está; si la borra de allá, deja de verse. Tiene que empezar con https://.' },
      { nombre: 'Cancelar', que: 'Cierra el formulario de alta y descarta lo escrito.' },
      { nombre: 'Subir foto', que: 'Carga la foto desde su equipo, al agregar o en la fila del ítem. Se muestra entera, sin recortes.' },
      { nombre: 'Importar o exportar en lote', que: 'Carga o descarga muchos ítems de una vez con una planilla.' },
      { nombre: 'Descargar el catálogo actual', que: 'Baja la planilla con su catálogo, lista para corregir y volver a subir.' },
      { nombre: 'Cómo lo ve su cliente', que: 'Muestra su página de catálogo web como la ve el cliente, solo para mirar. No se publica lo que no tiene precio ni lo que está agotado.' },
    ],
    siFalla: ['Si «Agregar» no se habilita, la pantalla indica el motivo junto al botón: el tope de ítems de su plan, o una foto que todavía se está preparando.'],
    consejos: [
      'El área se guarda con la forma que ya usan sus otros ítems. Si varios ítems comparten un área, cambiarle las mayúsculas o las tildes en una sola fila con «Editar» no la cambia: esa fila vuelve a escribirse como las demás.',
      '«Quitar» en la foto subida pide confirmación: toque «Sí, quitar» para borrarla o «Cancelar» para dejarla. Una foto quitada no se recupera; si fue un error, vuelva a subirla con «Subir foto».',
    ],
  },
  {
    id: 'campanas',
    titulo: 'Campañas',
    roles: ADMIN,
    resumen: [
      'Cuando usted crea un anuncio de Meta que lleva a WhatsApp, elige el mensaje que le queda escrito a la persona. Pegue aquí ese mismo texto, con las fechas de la campaña. Cuando alguien llegue con ese mensaje, el asistente reconoce de qué campaña viene.',
      'Antes de aplicar una campaña se revisa que las fechas tengan sentido y que el texto sea de lo que su negocio ofrece. Arriba se indica cuántas campañas permite su plan.',
    ],
    pasos: [
      'En «Nueva campaña», escriba al menos un titular del anuncio, el texto que deja el anuncio o un Ad ID. Los titulares son hasta 5.',
      'Elija el producto o servicio del anuncio, si corresponde.',
      'Pegue el mensaje del anuncio tal como lo configuró en Meta y elija las fechas de inicio y fin.',
      'Toque «Agregar campaña». En unos segundos verá en la lista si la revisión la aprobó.',
    ],
    elementos: [
      { nombre: 'Agregar titular', que: 'Suma una variante del título del anuncio.' },
      { nombre: 'Texto exacto que deja el anuncio', que: 'El mensaje que le queda escrito a la persona al tocar el anuncio.', ademas: { campo: 'campanaRespuestaDirecta', texto: ' Con ese mensaje, el asistente le responde directo a lo que vino a buscar, sin mostrarle el menú; si el texto es igual a una opción de su menú, la persona entra directo a esa opción.' } },
      { nombre: 'Agregar Ad ID', que: 'Asocia el identificador del anuncio de Meta (solo números, de 8 a 32 dígitos), para reconocerlo aunque el cliente cambie el texto.' },
    ],
    consejos: ['Mayúsculas, tildes, signos y emojis dan igual; una palabra de más o de menos, sí cuenta.'],
    siFalla: ['Si «Agregar campaña» o «Guardar cambios» no se habilita, la pantalla muestra junto al botón qué falta: un titular, el texto o un Ad ID, y fechas válidas.'],
  },
  {
    id: 'agenda',
    titulo: 'Agenda',
    roles: ADMIN,
    porModulo: true,
    resumen: [
      'Define quién atiende cada servicio y con qué calendario de Google, para que la cita de una persona deje libre el horario de las demás. Si su negocio es una sola persona, alcanza con el calendario del negocio cargado en Configuración.',
      'La pantalla indica cuántas agendas permite su plan.',
    ],
    pasos: [
      'En «Agregar», escriba el nombre y la especialidad de la persona.',
      'Pegue el ID de su calendario de Google, o déjelo vacío para usar el calendario del negocio.',
      'Marque los servicios que atiende y toque «Agregar funcionario».',
    ],
    elementos: [{ nombre: 'Dar de baja', que: 'El asistente deja de ofrecer horarios con esa persona. Sus citas ya agendadas se mantienen.' }],
    consejos: ['Todos los calendarios de un negocio deben ser de la misma cuenta de Google.'],
  },
  {
    id: 'cobros',
    titulo: 'Cobros',
    roles: TODOS,
    porModulo: true,
    resumen: [
      'Reúne los pagos que sus clientes hicieron con su QR y los comprobantes que enviaron. El servidor coteja el monto, la cuenta y la hora del comprobante y le dice si los datos coinciden.',
      'Quien confirma que el dinero entró es usted, mirando su cuenta bancaria: un comprobante es una imagen y se puede editar.',
    ],
    pasos: [
      'Elija el período con «Hoy», «7 días», «30 días» o «Entre fechas».',
      'Toque «Ver» para abrir el comprobante.',
      'Verifique el ingreso en su banco. El administrador lo marca con «Comprobar».',
    ],
    elementos: [
      { nombre: 'Datos coinciden', que: 'El monto, la cuenta y la hora del comprobante coinciden con el cobro; puede decir que coinciden de forma aproximada. «Hay una diferencia» le indica cuál dato revisar. No significa que el dinero haya entrado.' },
      { nombre: 'Comprobado', que: 'Una persona de su negocio vio el pago en la cuenta bancaria.' },
    ],
  },
  {
    id: 'cobro',
    titulo: 'Configuración de QR',
    roles: ADMIN,
    porModulo: true,
    resumen: [
      'Aquí carga el QR de cobro de su banco y los datos con los que el servidor coteja los comprobantes (titular y cuenta destino), y la fecha de vencimiento del QR.',
      'Un QR guardado empieza a cobrar si pasa las comprobaciones del servidor: que no esté vencido, que sea de monto abierto en una venta y que, en una agenda con seña, tenga el mismo importe que la seña. Si alguna falla, queda guardado en pausa y la pantalla le dice por qué. El estado se ve en esta pantalla: «Guardado, todavía sin cobrar» o «Cobrando».',
    ],
    pasos: [
      'En «Cargar mi QR», suba la imagen del QR que le da la aplicación de su banco.',
      'Complete el titular y la cuenta destino tal como figuran en su banco.',
      'Toque «Guardar mi QR».',
    ],
    elementos: [
      { nombre: '¿Qué día vence el QR?', que: 'Lo dice la aplicación de su banco al generarlo. Antes de esa fecha, cargue aquí el QR nuevo: si pasa las comprobaciones, empieza a cobrar al guardarlo.' },
      { nombre: 'Cambiar el QR', que: 'Guardar un QR nuevo que pasa las comprobaciones sigue cobrando; si no las pasa, el cobro queda en pausa y la pantalla le dice por qué. Si NovuChat pausó su cobro, es NovuChat quien lo reanuda. En algunos negocios el cambio lo hace NovuChat.' },
      { nombre: 'Imagen del QR que administra NovuChat', que: 'Es una imagen de QR que NovuChat cargó para su asistente y administra. Para cambiarla, escríbanos desde «Reclamos». Aparece solo en negocios con venta.' },
      { nombre: 'Importe de la seña', que: 'En bolivianos redondos. Con 0 no se pide seña: el asistente agenda la cita directamente. Se guarda con el botón de su propio bloque.', campo: 'sena' },
      { nombre: 'Minutos que se retiene el horario', que: 'Entre 5 y 180. Pasado ese tiempo sin comprobante, la cita retenida se libera sola.', campo: 'sena' },
      { nombre: 'Costo de envío', que: 'Lo que se suma al pedido cuando el cliente pide envío.', campo: 'costoDelivery' },
      { nombre: 'Recargo de flota', que: 'Se suma al costo de envío en las zonas que lo necesitan.', campo: 'recargoFlota' },
    ],
    consejos: ['Use un QR que se pueda cobrar muchas veces y sin monto fijo, y revise su fecha de vencimiento.'],
  },
  {
    id: 'pedidos',
    titulo: 'Pedidos',
    roles: TODOS,
    porModulo: true,
    resumen: [
      'Muestra lo que hay que preparar y entregar: los pedidos de su catálogo web y los que el asistente toma por WhatsApp con QR. Las conversaciones sin QR no aparecen aquí: están en «Conversaciones». Un pedido nuevo aparece solo, sin recargar la pantalla.',
    ],
    elementos: [
      { nombre: 'Confirmar', que: 'En un pedido recibido de la tienda en línea, lo confirma con la tienda. El cliente no recibe aviso por esto.' },
      { nombre: 'Avisar al cliente', que: 'Le envía por WhatsApp el aviso de que un producto se agotó o de que el pedido se anuló, dentro de las 24 horas. Cuesta un mensaje y se puede enviar hasta 3 veces por pedido para cada tipo de aviso. Para avisar, use este botón: confirmar o anular no avisan.' },
      { nombre: 'Anular pedido', que: 'Solo el administrador, en un pedido confirmado de la tienda en línea. La tienda recupera las existencias y no se puede deshacer. El cliente no recibe aviso.' },
    ],
  },
  {
    id: 'inventario',
    titulo: 'Inventario',
    roles: ADMIN,
    porModulo: true,
    resumen: [
      'Lleva las existencias de los productos que usted decide controlar. Un producto sin existencias cargadas se ofrece siempre. Cuando llega a cero, el asistente deja de ofrecerlo y dice que se acabó. Los pedidos de su catálogo web descuentan solos; lo vendido por WhatsApp se ajusta con «Contar».',
    ],
    elementos: [
      { nombre: 'Existencias', que: 'Lo que queda de cada producto con control.' },
      { nombre: 'Contar', que: 'Fija cuántas unidades hay en este momento, según su conteo.' },
      { nombre: 'Reponer', que: 'Suma unidades que llegaron.' },
      { nombre: 'Agotados', que: 'Los productos en cero, que el asistente ya no ofrece, y los que quedan pocos.' },
      { nombre: 'Movimientos', que: 'El historial: venta, reposición, ajuste, merma y carga inicial. Sin movimientos todavía, aparecerán aquí los pedidos del catálogo web que descuenten existencias y cada conteo o reposición que usted haga.' },
    ],
  },
  {
    id: 'captacion',
    titulo: 'Captación',
    roles: ADMIN,
    porModulo: true,
    resumen: [
      'Configura lo que el asistente de captación de su número presenta a un interesado: el mensaje para quien ya es cliente, los rubros que atiende, los planes con sus cargos y las aclaraciones. El asistente lee estos datos en cada mensaje: lo que guarde se usa desde el siguiente.',
    ],
    elementos: [
      { nombre: 'Subir PDF o imagen', que: 'Carga el archivo de planes que el asistente envía.' },
      { nombre: 'Comprobar archivo', que: 'Guarda los cambios y verifica que el archivo se pueda enviar por WhatsApp.' },
      { nombre: 'Guardar', que: 'Guarda los cambios. Nada cambia hasta que toque este botón.' },
    ],
    consejos: ['La plantilla del aviso interno tiene que estar aprobada en Meta: si no, el aviso a su equipo no llega.'],
  },
  {
    id: 'usuarios',
    titulo: 'Usuarios',
    roles: ADMIN,
    resumen: ['Es su equipo: quién entra a la consola de su negocio y con qué rol.'],
    pasos: [
      'En «Agregar usuario», escriba el correo de la persona.',
      'Elija el rol: Operador o Administrador.',
      'Toque «Agregar usuario». La persona queda en la lista y entra con su propio correo y contraseña.',
    ],
    elementos: [
      { nombre: 'Quitar usuario', que: 'Lo ve el administrador que entró con su correo y contraseña. Toque «Sí, quitar» para confirmar: la persona no puede volver a entrar a la consola; si la tiene abierta en ese momento, puede seguir usándola hasta una hora. Si tenía la edición del miniCRM, también se le quita. No se puede quitar al titular de la cuenta ni a usted mismo.' },
    ],
    consejos: [
      'Dé a cada persona su propio usuario: así la consola registra quién atendió a cada cliente.',
      'Si agrega a alguien que ya está en la lista, su rol pasa a ser el que elija. Para devolver el acceso a quien quitó, vuelva a agregarlo.',
    ],
    siFalla: ['NovuChat no envía ningún correo: solo se puede agregar a quien ya tiene su cuenta de la consola. Si la persona todavía no la tiene, pídala a NovuChat desde «Reclamos».'],
  },
  {
    id: 'contactos',
    titulo: 'Contactos',
    roles: ADMIN,
    resumen: [
      'Son las personas de referencia de su negocio (dueño, recepción, facturación, técnico) para NovuChat. Su asistente no las usa: los avisos a su equipo van al «Número de recepción» de Configuración.',
    ],
    pasos: [
      'En «Agregar», complete el nombre, el rol en el negocio y el teléfono.',
      'Marque «Es el contacto comercial» en la persona de referencia de su negocio para NovuChat.',
      'Toque «Guardar contacto».',
    ],
    consejos: ['«Quitar» pide confirmación: toque «Sí, quitar» para borrar el contacto o «Cancelar» para dejarlo. Un contacto quitado no se recupera; si fue un error, vuelva a cargarlo en «Agregar».'],
  },
  {
    id: 'bloqueados',
    titulo: 'Teléfonos bloqueados',
    roles: ADMIN,
    resumen: [
      'Lista los teléfonos a los que el asistente dejó de responder. Sus mensajes se siguen guardando y se ven en Conversaciones, sin contar en su plan.',
    ],
    pasos: [
      'Para bloquear: abra la conversación del cliente, «⋯ Opciones» y «Bloquear contacto».',
      'Para desbloquear: toque «Desbloquear» en la fila del teléfono, en esta pantalla.',
    ],
  },
  {
    id: 'consumo',
    titulo: 'Consumo',
    roles: TODOS,
    resumen: [
      'Muestra, mes a mes, cuánto se usó su asistente.',
      'Conversación: hasta 25 respuestas del asistente a un mismo cliente en 24 horas. Es lo que cuenta en su plan. Si un cliente necesita más, el asistente sigue atendiéndolo y desde la respuesta 26 se cuenta otra conversación.',
      'Atención: personas distintas del mes. Un cliente que vuelve tres veces son tres conversaciones y una atención.',
      'Cierre: una cita agendada o un pedido confirmado. Le muestra si el asistente está vendiendo.',
    ],
    elementos: [{ nombre: 'Ver el detalle', que: 'Abre la lista de los últimos 50 cierres registrados: cuándo, de qué tipo y la referencia.' }],
  },
  {
    id: 'cuenta',
    titulo: 'Cuenta',
    roles: ADMIN,
    resumen: [
      'Es el estado de su cuenta: la modalidad (demostración, prueba o producción), su plan con la mensualidad en dólares y en bolivianos al tipo de cambio oficial del día, la titularidad del número, los cambios incluidos del mes, el tope de su catálogo, el próximo vencimiento y los límites de atención: a cuántas respuestas la conversación pasa a una persona de su equipo y a cuántas el asistente deja de responder a ese cliente hasta que pasen 24 horas desde que empezó su atención.',
    ],
    consejos: ['Para consultas sobre su facturación, use Reclamos con la categoría Facturación.'],
  },
  {
    id: 'pagar',
    titulo: 'Pagar',
    roles: ADMIN,
    resumen: [
      'Muestra su modalidad, su plan y sus pagos anteriores. Cada pago guarda el tipo de cambio con el que se calculó el importe en bolivianos.',
      'Desde aquí se emite el QR para pagar a NovuChat y se consulta al banco si el pago entró.',
    ],
    pasos: [
      'Elija qué quiere pagar: la mensualidad de su plan, una bolsa o la instalación.',
      'Elija cuántos meses paga por adelantado, si corresponde.',
      'Toque «Emitir el QR» y páguelo desde la aplicación de su banco.',
      'Toque «Ya pagué: consultar al banco» para ver si el banco ya lo registró. NovuChat no confirma pagos: lo confirma el banco.',
    ],
    consejos: ['El plan lo cambia NovuChat, para subir o para bajar: pídalo en Reclamos con la categoría Facturación.'],
    siFalla: ['Una cuenta en demostración se usa sin costo y desde aquí no se paga nada: el paso a prueba o a producción lo hace NovuChat. Si hay un cobro emitido, puede consultarlo o usar «Cancelar este cobro».'],
  },
  {
    id: 'reclamos',
    titulo: 'Reclamos',
    roles: TODOS,
    resumen: [
      'Es el canal para escribirle a NovuChat: una consulta, una falla, un pedido de cambio o una sugerencia. Cada reclamo queda registrado con su fecha y su estado.',
    ],
    pasos: [
      'Elija la categoría: Facturación, Falla del asistente, Configuración, Sugerencia u Otro.',
      'Escriba un asunto corto y cuente qué pasó.',
      'Toque «Enviar reclamo». Debajo, en «Enviados», verá el estado de cada uno.',
    ],
    consejos: [
      'Para proteger a sus clientes, describa el caso sin nombres ni teléfonos: con la fecha y la hora de la conversación la ubicamos.',
    ],
  },
  {
    id: 'bitacora',
    titulo: 'Bitácora',
    roles: ADMIN,
    resumen: [
      'Es el registro de lo que hizo el asistente: qué envió, cuándo y con qué resultado. Es permanente y guarda los hechos, sin el texto de los mensajes.',
    ],
    elementos: [
      { nombre: 'Tipo', que: 'Filtra por clase de hecho: mensaje, cita agendada, cobro, derivación y otros.' },
      { nombre: 'Resultado', que: 'Filtra por cómo terminó: ok, fallo, rechazado o reintento.' },
      { nombre: 'Desde', que: 'Junto con «Hasta», acota las fechas.' },
      { nombre: 'Exportar', que: 'Descarga lo que está en pantalla en una planilla.' },
    ],
    consejos: ['Al pie de la lista, el botón para traer más carga los registros anteriores.'],
  },
  {
    id: 'mi-cuenta',
    titulo: 'Mi cuenta',
    roles: [],
    resumen: [
      'Muestra con qué correo ingresó y le permite cambiar su contraseña.',
    ],
    pasos: [
      'En «Cambiar mi contraseña», escriba la contraseña nueva y repítala en «Repetirla».',
      'Toque «Cambiar contraseña». Si prefiere, use «Prefiero recibir un enlace por correo».',
    ],
    siFalla: ['Por seguridad, para cambiar la contraseña hace falta haber entrado hace poco: si la pantalla se lo pide, salga y vuelva a ingresar.'],
  },
  {
    id: 'general-celular',
    titulo: 'La consola en el celular',
    roles: [],
    resumen: [
      'Abra la misma dirección en el navegador de su celular. En Conversaciones, la lista ocupa toda la pantalla: toque una conversación para abrirla y use la flecha ← para volver. Todo lo que hace en la computadora lo puede hacer desde el celular.',
    ],
  },
  {
    id: 'negocios',
    titulo: 'Negocios',
    roles: [],
    soloPropietario: true,
    resumen: ['La cartera de comercios de NovuChat, con acceso a administrar cada uno y a ver su consumo.'],
  },
  {
    id: 'administrar',
    titulo: 'Administrar negocio',
    roles: [],
    soloPropietario: true,
    resumen: [
      'La cuenta de un comercio vista por NovuChat: plan, modalidad, titularidad, umbrales, suspensión, pagos en revisión y cargados a mano, nombres de producto registrados, reinicio de un teléfono de prueba y el corte del comercio.',
    ],
  },
];

/** La sección «Manual» describe la propia página; se arma aparte para no listarse dentro de sí misma. */
export const AYUDA_DEL_MANUAL: SeccionDeAyuda = {
  id: 'manual',
  titulo: 'Manual',
  roles: [],
  resumen: [
    'Reúne la ayuda de todas las pantallas de su consola. Toque un título del índice para ir a esa sección. «Próximamente» marca las funciones que se están habilitando.',
  ],
};

/** Tramos de ruta que comparten sección con otro. */
const ALIAS: Record<string, string> = { '': 'inicio' };

/**
 * Qué sección explica la pantalla «/», que NO es una sola pantalla: según quién entra pinta el tablero de su negocio,
 * el selector de cuentas, el panel de NovuChat o el aviso de cuenta sin negocio (`Tablero.tsx`). La ayuda sigue a lo
 * que la persona tiene delante (compuerta previa del 13/12/2026: antes todos leían la ayuda del tablero).
 */
export function seccionDelInicio(quien: { propietario: boolean; cuentas: number }): string {
  if (quien.propietario) return 'negocios';
  if (quien.cuentas > 1) return 'cuentas';
  if (quien.cuentas === 0) return 'general-consola';
  return 'inicio';
}

/** La ayuda de una pantalla, por el tramo de su ruta (`tramoDeTitulo`). `null` si la ruta no es una pantalla con ayuda. */
export function ayudaDe(tramo: string): SeccionDeAyuda | null {
  const id = ALIAS[tramo] ?? tramo;
  if (id === AYUDA_DEL_MANUAL.id) return AYUDA_DEL_MANUAL;
  return SECCIONES_DE_AYUDA.find((s) => s.id === id) ?? null;
}

export interface LectorDelManual {
  /** Rol en el negocio que se está mirando; `null` si no hay negocio o no es miembro. */
  rol: RolDeAyuda | null;
  propietario: boolean;
  /** Tramos de ruta que el menú de este negocio ofrece por módulo (`pestanasVisibles`). */
  rutasDeModulo: readonly string[];
}

/**
 * Las secciones que le corresponden a quien lee, en el orden del manual. Es cortesía, igual que el menú: no esconde
 * nada sensible (es texto de ayuda), evita explicarle a un operador pantallas que no tiene.
 *  - generales (`roles` vacío): a todos;
 *  - de rol: al administrador todas, al operador las suyas; al propietario de NovuChat, todas;
 *  - de módulo: solo si el menú del negocio trae esa ruta (el propietario las ve todas);
 *  - de propietario: solo al propietario.
 */
export function seccionesPara(lector: LectorDelManual): SeccionDeAyuda[] {
  return SECCIONES_DE_AYUDA.filter((s) => {
    if (s.soloPropietario) return lector.propietario;
    if (lector.propietario) return true;
    if (s.roles.length === 0) return true;
    if (lector.rol === null || !s.roles.includes(lector.rol)) return false;
    return !s.porModulo || lector.rutasDeModulo.includes(s.id);
  });
}

/**
 * La sección sin lo que el asistente de este comercio no usa. Un elemento con `campo` solo queda si el campo está
 * entre los visibles; la frase `ademas` se agrega solo si su campo está visible. Con `visibles` en `null` (todavía
 * se lee la ficha o no hay negocio) no se afirma nada de un campo condicionado: esos elementos salen. Pura.
 */
export function filtrarPorCampos(seccion: SeccionDeAyuda, visibles: ReadonlySet<IdCampo> | null): SeccionDeAyuda {
  if (!seccion.elementos) return seccion;
  const elementos = seccion.elementos
    .filter((e) => e.campo === undefined || (visibles !== null && visibles.has(e.campo)))
    .map((e) => {
      const { ademas, ...resto } = e;
      if (!ademas) return e;
      return visibles !== null && visibles.has(ademas.campo) ? { ...resto, que: `${e.que}${ademas.texto}` } : resto;
    });
  return { ...seccion, elementos };
}

/** Los `campo` de la ayuda que no existen en el manifiesto de campos del asistente (debe ser vacío). */
export function camposInexistentes(secciones: readonly SeccionDeAyuda[]): string[] {
  const conocidos = new Set<string>(IDS_CAMPOS);
  return secciones.flatMap((sec) => (sec.elementos ?? [])
    .flatMap((e) => [e.campo, e.ademas?.campo])
    .filter((c): c is IdCampo => c !== undefined && !conocidos.has(c))
    .map((c) => `${sec.id}: ${c}`));
}
