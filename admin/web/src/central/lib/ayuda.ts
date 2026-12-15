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

export type RolDeAyuda = 'admin' | 'oper';

export interface ElementoDeAyuda {
  /** El rótulo tal como se ve en la pantalla. */
  nombre: string;
  /** Para qué sirve, en una oración. */
  que: string;
  /** Todavía no está habilitado: se muestra con la marca «Próximamente». */
  proximamente?: true;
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
      'El administrador (dueño o encargado) hace todo: atiende conversaciones, configura el negocio, invita a su equipo, bloquea contactos y revisa el consumo y la cuenta.',
      'El operador (quien atiende a los clientes) toma conversaciones, responde y envía archivos y notas de voz. Además ve Inicio, Consumo y Reclamos, y Pedidos y Cobros si su negocio los usa.',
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
      'Es la primera pantalla después de ingresar. Muestra de un vistazo cómo va su asistente: las conversaciones del mes (lo que cuenta en su plan), los mensajes enviados y recibidos, las personas atendidas y las veces que el asistente pasó un cliente a su equipo.',
      'También muestra si su negocio está abierto hoy según el horario cargado, cuántos servicios o productos sabe ofrecer el asistente y el estado de su cuenta.',
    ],
    elementos: [
      { nombre: 'Hoy', que: 'Junto con «7 días» y «30 días», cambia el período de los mensajes y las derivaciones. Las conversaciones del mes siempre van por mes.' },
      { nombre: 'Ver el consumo', que: 'Abre el detalle mes a mes.' },
      { nombre: 'Ver conversaciones', que: 'Abre la lista de conversaciones.' },
      { nombre: 'Ver detalle', que: 'Abre el estado de su cuenta.' },
    ],
    consejos: ['Una derivación es un buen aviso: el asistente detectó que ese cliente necesitaba a una persona.'],
  },
  {
    id: 'conversaciones',
    titulo: 'Conversaciones',
    roles: TODOS,
    resumen: [
      'Aquí está cada conversación de WhatsApp de su negocio, la más reciente arriba. Usted ve lo que el asistente responde y decide cuándo atender en persona.',
      'Cada conversación muestra el nombre del cliente, su último mensaje y la fecha. El número verde indica mensajes que nadie de su equipo leyó todavía. «Necesita humano» significa que el asistente le pasó ese cliente a su equipo. «Ventana cerrada» significa que pasaron más de 24 horas desde el último mensaje del cliente.',
      'WhatsApp permite escribirle libremente a un cliente durante las 24 horas siguientes a su último mensaje: esa es la ventana. La consola le muestra cuánto tiempo queda.',
    ],
    pasos: [
      'Toque una conversación para leerla completa. Los mensajes del cliente están a la izquierda y las respuestas de su negocio a la derecha.',
      'Para atender usted: abra «⋯ Opciones» y toque «Tomar conversación». El asistente deja de responderle a ese cliente.',
      'Escriba en «Mensaje para el cliente» y toque «Enviar». Su respuesta llega por el mismo WhatsApp de su negocio.',
      'Al terminar, abra «⋯ Opciones» y toque «Devolver al asistente».',
    ],
    elementos: [
      { nombre: 'Todas', que: 'Junto con «El asistente atiende», «Necesita humano», «No leídas» y «Ventana por vencer», filtra la lista y muestra cuántas hay en cada grupo.' },
      { nombre: 'Buscar por teléfono, nombre o palabra', que: 'Muestra solo las conversaciones que coinciden. La tecla / lleva directo al cuadro.' },
      { nombre: '⋯ Opciones', que: 'Reúne las acciones sobre la conversación y sobre el cliente.' },
      { nombre: 'Tomar conversación', que: 'Usted pasa a atender al cliente. Disponible mientras la ventana de 24 horas está abierta.' },
      { nombre: 'Devolver al asistente', que: 'El asistente vuelve a atender. Si usted lo olvida, el asistente retoma solo tras 30 minutos sin que usted escriba.' },
      { nombre: 'Adjuntar archivo', que: 'Con la conversación tomada, envía una foto o un documento.' },
      { nombre: 'Grabar nota de voz', que: 'Con la conversación tomada, graba y envía un audio de WhatsApp.' },
      { nombre: 'No contactar', que: 'Marca al cliente que pidió no recibir mensajes de su negocio.' },
      { nombre: 'Bloquear contacto', que: 'El asistente deja de responder a ese teléfono. Lo hace el administrador.' },
      { nombre: 'Abrir en WhatsApp', que: 'Abre el chat en su propio WhatsApp. Lo que escriba ahí queda fuera de la consola: para que todo quede registrado, use «Tomar conversación».' },
      { nombre: 'Cargar mensajes anteriores', que: 'Trae los mensajes más antiguos de la conversación.' },
      { nombre: 'Ver', que: 'Abre la foto, el audio o el documento que envió el cliente. «Descargar» lo guarda en su equipo.' },
      { nombre: 'Retomar conversación', que: 'Enviará un mensaje de plantilla para volver a escribirle a un cliente con la ventana cerrada, mostrando antes el costo.', proximamente: true },
    ],
    consejos: [
      'Rutina recomendada: empiece el día por «Necesita humano», siga con «Ventana por vencer» y termine con «No leídas».',
      'Las flechas ↑ y ↓ de arriba pasan a la conversación anterior o siguiente sin volver a la lista.',
      'Si otra persona de su equipo tomó la conversación, usted la puede leer; así el cliente recibe una sola respuesta.',
    ],
    siFalla: [
      'Si «⋯ Opciones» dice que la conversación no se puede tomar, la ventana de 24 horas está cerrada: podrá tomarla cuando el cliente vuelva a escribir.',
      'Si un mensaje suyo queda sin enviar, la conversación se lo indica y puede intentarlo de nuevo.',
    ],
  },
  {
    id: 'configuracion',
    titulo: 'Configuración',
    roles: ADMIN,
    resumen: [
      'Son los datos con los que el asistente responde: nombre y descripción del negocio, dirección, enlace de Google Maps, número de recepción, política de cancelación y horario de atención.',
      'También define la voz del asistente: su nombre, el nombre de quien atiende, el trato hacia el cliente (formal, informal o impersonal), el uso de emojis y las indicaciones del momento, como la campaña vigente o las dudas frecuentes.',
    ],
    pasos: [
      'Complete o corrija el dato que necesita.',
      'Toque «Guardar» al pie de la pantalla.',
      'El asistente usa el dato nuevo desde el siguiente mensaje.',
    ],
    elementos: [
      { nombre: 'Horario de atención (opcional)', que: 'Marque «Cerrado» los días que no abre. Con «Agregar turno» carga hasta tres turnos por día.' },
      { nombre: 'Indicaciones para el asistente (opcional)', que: 'Hasta 1500 caracteres con lo que el asistente debe saber hoy. Se revisan automáticamente antes de usarse.' },
      { nombre: 'Mensajes fijos', que: 'Los textos que el asistente usa al cerrar una conversación o cuando algo falla temporalmente.' },
      { nombre: 'Horario que pasa la medianoche', que: 'Cargar un turno como de 18:00 a 02:00. Por ahora, cargue el cierre a las 23:45 y aclare el horario real en la descripción.', proximamente: true },
    ],
    consejos: [
      'Escriba la dirección completa, con zona y referencias: es lo que el asistente le dice al cliente.',
      'Mantener estos datos al día es la mejor forma de que el asistente responda bien.',
    ],
    siFalla: ['Si un dato no se guarda, la pantalla indica cuál revisar. Corríjalo y toque «Guardar» otra vez.'],
  },
  {
    id: 'catalogo',
    titulo: 'Servicios o Productos',
    roles: ADMIN,
    resumen: [
      'Es lo que su negocio ofrece, con precio, duración y foto. El asistente ofrece exactamente lo que está aquí. La pantalla se llama Servicios, Productos o Catálogo según su negocio, y arriba indica cuántos ítems permite su plan.',
    ],
    pasos: [
      'Para agregar: complete el formulario del pie de la pantalla y toque «Agregar».',
      'Para cambiar un ítem: toque «Editar» en su fila.',
      'Para dejar de ofrecerlo: toque «Dar de baja». El ítem conserva su historial y puede volver a ofrecerse.',
    ],
    elementos: [
      { nombre: 'Buscar', que: 'Junto con los filtros de área, estado, foto y precio, encuentra un ítem en un catálogo largo.' },
      { nombre: 'Ordenar por', que: 'Ordena por nombre, precio o fecha de cambio.' },
      { nombre: 'Subir foto', que: 'Carga la foto del ítem. Se muestra entera, sin recortes.' },
      { nombre: 'Importar o exportar en lote', que: 'Carga o descarga muchos ítems de una vez con una planilla.' },
      { nombre: 'Descargar el catálogo actual', que: 'Baja la planilla con su catálogo, lista para corregir y volver a subir.' },
    ],
    consejos: ['Un precio «A consultar» hace que el asistente derive la consulta de precio a su equipo.'],
  },
  {
    id: 'campanas',
    titulo: 'Campañas',
    roles: ADMIN,
    resumen: [
      'Cuando usted publica un anuncio de Meta que lleva a WhatsApp, el cliente llega con un mensaje ya escrito. Si carga aquí ese mismo texto con las fechas de la campaña, el asistente reconoce de dónde viene el cliente y le responde directo a lo que vino a buscar.',
      'Arriba se indica cuántas campañas permite su plan.',
    ],
    pasos: [
      'En «Nueva campaña», escriba los titulares del anuncio (de 1 a 5).',
      'Elija el producto o servicio del anuncio, si corresponde.',
      'Pegue el mensaje del anuncio tal como lo configuró en Meta y elija las fechas.',
      'Toque «Agregar campaña».',
    ],
    elementos: [
      { nombre: 'Agregar titular', que: 'Suma una variante del título del anuncio.' },
      { nombre: 'Agregar Ad ID', que: 'Asocia el identificador del anuncio de Meta, para reconocerlo aunque el cliente cambie el texto.' },
    ],
    consejos: ['Mayúsculas, tildes, signos y emojis dan igual; una palabra de más o de menos, sí cuenta.'],
    siFalla: ['«Agregar campaña» se habilita cuando están completos los titulares, el mensaje y las fechas.'],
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
      'Reúne los pagos que sus clientes hicieron con su QR y los comprobantes que enviaron. La consola coteja el monto, la cuenta y la hora del comprobante y le dice si los datos coinciden.',
      'Quien confirma que el dinero entró es usted, mirando su cuenta bancaria: un comprobante es una imagen.',
    ],
    pasos: [
      'Elija el período con «Hoy», «7 días», «30 días» o «Entre fechas».',
      'Toque «Ver» para abrir el comprobante.',
      'Verifique el ingreso en su banco. El administrador lo marca con «Comprobar».',
    ],
    elementos: [
      { nombre: 'Datos coinciden', que: 'El monto, la cuenta y la hora del comprobante coinciden con el cobro. «Hay una diferencia» le indica cuál dato revisar.' },
      { nombre: 'Comprobado', que: 'Una persona de su negocio vio el pago en la cuenta bancaria.' },
    ],
  },
  {
    id: 'cobro',
    titulo: 'Configuración de QR',
    roles: ADMIN,
    porModulo: true,
    resumen: [
      'Aquí carga el QR de cobro de su banco y los datos con los que la consola coteja los comprobantes: titular, cuenta destino y vencimiento. Con el QR cargado, el asistente puede pedir la seña de una cita o cobrar un pedido.',
    ],
    pasos: [
      'En «Cargar mi QR», suba la imagen del QR que le da la aplicación de su banco.',
      'Complete el titular y la cuenta destino tal como figuran en su banco.',
      'Toque «Guardar mi QR».',
      'Si usa seña para reservar, defina el monto y los minutos de espera, y guarde la seña con el botón de ese bloque.',
    ],
    consejos: ['Use un QR que se pueda cobrar muchas veces y revise su fecha de vencimiento.'],
  },
  {
    id: 'pedidos',
    titulo: 'Pedidos',
    roles: TODOS,
    porModulo: true,
    resumen: [
      'Muestra lo que hay que preparar y entregar: los pedidos de su catálogo web y los que el asistente toma por WhatsApp con QR. Un pedido nuevo aparece solo, sin recargar la pantalla.',
    ],
    elementos: [
      { nombre: 'Confirmar', que: 'Marca el pedido como confirmado por su negocio.' },
      { nombre: 'Avisar al cliente', que: 'Le envía al cliente el aviso del estado de su pedido.' },
      { nombre: 'Anular pedido', que: 'Deja el pedido sin efecto.' },
    ],
  },
  {
    id: 'inventario',
    titulo: 'Inventario',
    roles: ADMIN,
    porModulo: true,
    resumen: [
      'Lleva las existencias de los productos que usted decide controlar. El asistente ofrece solo lo que tiene existencias, y cada venta las descuenta.',
    ],
    elementos: [
      { nombre: 'Existencias', que: 'Lo que queda de cada producto con control.' },
      { nombre: 'Agotados', que: 'Los productos que el asistente dejó de ofrecer por falta de existencias.' },
      { nombre: 'Movimientos', que: 'El historial: carga inicial, reposición, venta, merma y ajuste.' },
    ],
  },
  {
    id: 'captacion',
    titulo: 'Captación',
    roles: ADMIN,
    porModulo: true,
    resumen: [
      'Configura lo que el asistente presenta a un interesado: los rubros que atiende, los planes con sus cargos y las aclaraciones. Los cambios se usan desde el siguiente mensaje.',
    ],
    elementos: [
      { nombre: 'Subir PDF o imagen', que: 'Carga el archivo de planes que el asistente envía.' },
      { nombre: 'Comprobar archivo', que: 'Verifica que el archivo se pueda enviar por WhatsApp.' },
      { nombre: 'Guardar', que: 'Guarda los cambios.' },
    ],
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
      { nombre: 'Quitar usuario', que: 'Toque «Sí, quitar» para confirmar. La persona deja de entrar a la consola de inmediato. No se puede quitar al titular de la cuenta ni a usted mismo.' },
    ],
    consejos: ['Dé a cada persona su propio usuario: así la consola registra quién atendió a cada cliente.'],
    siFalla: ['NovuChat no envía ningún correo: solo se puede agregar a quien ya tiene su cuenta de la consola. Si la persona todavía no la tiene, pídala a NovuChat desde «Reclamos».'],
  },
  {
    id: 'contactos',
    titulo: 'Contactos',
    roles: ADMIN,
    resumen: [
      'Son las personas de referencia de su negocio (dueño, recepción, facturación, técnico). Sirven para que NovuChat sepa a quién escribir por facturación y avisos del servicio.',
    ],
    pasos: [
      'En «Agregar», complete el nombre, el rol en el negocio y el teléfono.',
      'Marque «Es el contacto comercial» en la persona que recibe la facturación y los avisos.',
      'Toque «Guardar contacto».',
    ],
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
      'Conversación: hasta 25 respuestas del asistente a un mismo cliente en 24 horas. Es lo que cuenta en su plan.',
      'Atención: personas distintas del mes. Un cliente que vuelve tres veces son tres conversaciones y una atención.',
      'Cierre: una cita agendada o un pedido confirmado. Le muestra si el asistente está vendiendo.',
    ],
    elementos: [{ nombre: 'Ver el detalle', que: 'Abre el desglose del mes por tipo de mensaje.' }],
  },
  {
    id: 'cuenta',
    titulo: 'Cuenta',
    roles: ADMIN,
    resumen: [
      'Es el estado de su cuenta: la modalidad (demostración, prueba o producción), su plan con la mensualidad en dólares y en bolivianos al tipo de cambio oficial del día, la titularidad del número, los cambios incluidos del mes, el tope de su catálogo y el próximo vencimiento.',
    ],
    consejos: ['Para consultas sobre su facturación, use Reclamos con la categoría Facturación.'],
  },
  {
    id: 'pagar',
    titulo: 'Pagar',
    roles: ADMIN,
    resumen: [
      'Muestra su modalidad, su plan y sus pagos anteriores. Cada pago guarda el tipo de cambio con el que se calculó el importe en bolivianos.',
      'En una cuenta en producción, desde aquí se emite el QR para pagar la mensualidad y se consulta al banco si el pago entró.',
    ],
    pasos: [
      'Elija cuántos meses paga por adelantado, si corresponde.',
      'Toque «Emitir el QR» y páguelo desde la aplicación de su banco.',
      'Toque «Ya pagué: consultar al banco» para confirmar el pago.',
    ],
    siFalla: ['Una cuenta en demostración o en prueba se usa sin costo: el paso a producción lo coordina NovuChat con usted.'],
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
    pasos: ['En «Cambiar mi contraseña», escriba la actual y dos veces la nueva.', 'Confirme el cambio.'],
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
      'La cuenta de un comercio vista por NovuChat: plan, modalidad, titularidad, umbrales, suspensión, pagos cargados a mano y lo que la consola le muestra al comercio.',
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
