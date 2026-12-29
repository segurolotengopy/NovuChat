import { useEffect, useState } from 'react';
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useParams } from 'react-router-dom';
import { db, funciones } from '../../core/lib/firebase';
import { TextoSeguro } from '../../central/componentes/TextoSeguro';
import { descargarCsv } from '../../central/lib/exportar';
import { enlaceDelPedido } from './ubicacion';
import { notaDelCliente, ROTULO_NOTA_CLIENTE } from './notaDelCliente';
import { contactoDelPedido } from './contacto';
import { useSesion } from '../../core/lib/contexto';
import { rolEn } from '../../core/lib/sesion';
import { Pista } from '../../central/componentes/Pista';
import {
  estaAnulado, estaAnulando, estaConfirmando, leerErrorDeAnular, leerErrorDeConfirmar, puedeAnularse, puedeConfirmarse,
  rechazoDelPedido, TEXTO_CONFIRMAR_ANULACION, venceElConfirmando, type AvisoDeRechazo, type ResultadoDeError,
} from './confirmar';
import {
  avisoDeAgotadoHecho, avisoDeAnulacionHecho, leerErrorDeAviso, leerRespuestaDeAviso, puedeAvisarAgotado, puedeAvisarAnulacion,
  puedeReintentarAgotado, puedeReintentarAnulacion, TEXTO_AVISO_SIN_ESTADO, textoDelEstadoDelAviso,
  type EstadoLeido, type ResultadoDeAviso,
} from './avisos';
import { ConfirmarConRecibo } from './ConfirmarConRecibo';
import {
  datosDeConfirmacion, ESTADO_DE_VENTA_INICIAL, estadoTrasError, reciboActivado, textoDeAnulacionConRecibo, textoDelRecibo,
  TEXTO_CONFIRMACION_INCIERTA,
  type EstadoDeVenta,
} from './recibo';

/**
 * =============================================================================
 * PEDIDOS — la pantalla del cocinero y del repartidor
 * =============================================================================
 *
 * ES LA ÚNICA PANTALLA DE LA CONSOLA QUE SE MIRA CON LAS MANOS OCUPADAS, y eso
 * manda sobre todo lo demás. Quien la abre no está analizando su negocio: está
 * por cocinar o por salir a repartir. De ahí las tres decisiones que la
 * separan del resto de la consola:
 *
 *  1. TODO DESPLEGADO, NADA EN UN MODAL. En «Cobros» el detalle de un pedido se
 *     abre a pedido, porque ahí lo que se recorre son montos. Acá el detalle ES
 *     el trabajo: obligar a abrir una ventana por pedido para saber que va sin
 *     cebolla es obligar a hacer un clic con las manos sucias.
 *  2. EL DETALLE DEL CLIENTE, GRANDE. «Sin cebolla», «talla L». Es lo que más se
 *     equivoca y lo más caro de equivocar: un plato que vuelve cuesta el plato,
 *     el tiempo y el cliente.
 *  3. LA MODALIDAD DE ENTREGA ANTES QUE EL MONTO. Al que prepara le importa si
 *     sale a la calle o se queda en el mostrador; cuánto se cobró es de la otra
 *     pantalla.
 *
 * LA VE EL OPERADOR, y es la primera pestaña de flujo que lo hace. Dejarla solo
 * para el administrador obligaría al dueño a leerle los pedidos a su cocinero,
 * que es justo el trabajo que este producto viene a sacar del medio.
 */

interface ItemPedido {
  id?: unknown; nombre?: unknown; cantidad?: unknown; precio?: unknown;
  subtotal?: unknown; nota?: unknown; detalle?: unknown; variante?: unknown;
}
interface Pedido {
  id: string;
  creadoEn?: { toDate(): Date };
  telefonoEnmascarado?: unknown;
  items?: unknown;
  total?: unknown;
  moneda?: unknown;
  costoEnvio?: unknown;
  entrega?: unknown;
  direccion?: unknown;
  contacto?: unknown;
  /** Opcional: `{ lat, lng }` si el cliente compartió su ubicación (delivery). */
  ubicacion?: unknown;
  /** Opcional: cómo llegar, escrito por el cliente («a media cuadra del gas»). */
  referencia?: unknown;
  nota?: unknown;
  /** Texto libre del cliente (≤500) que guarda el servidor; ausente si no escribió nada. Distinto de `nota`. */
  notaCliente?: unknown;
  estado?: unknown;
  origen?: unknown;
  /** `'externo'`: las líneas vienen de NovuTienda (B5). */
  catalogo?: unknown;
  /** Lo deja el servidor ante un 409 definitivo de NovuTienda; se muestra aunque el botón se desmonte. */
  ultimoRechazo?: unknown;
  /** Lo dejan los avisos al cliente (solo el servidor): `{en, mensajeId}`. */
  avisoAgotado?: unknown;
  avisoAnulacion?: unknown;
  /** Cuántos avisos de cada tipo se encolaron (el tope de 3 por pedido); lo escribe el servidor. */
  conteoAvisoAgotado?: unknown;
  conteoAvisoAnulacion?: unknown;
  /** `wa_` + el número: de ahí sale el mensaje del aviso para mostrar su estado. */
  conversacionId?: unknown;
  /** Los dos los escribe el servidor: un `confirmando` viejo se retoma y un envío sin respuesta se avisa. */
  confirmandoEn?: unknown;
  confirmacionIncierta?: unknown;
  /** Recibo de NovuTienda, o por qué no hay (solo el servidor; solo pedidos confirmados con el recibo encendido). */
  recibo?: unknown;
  motivoSinRecibo?: unknown;
}

/** Los errores de las acciones por `pedidoId`: viven en `Pedidos()`, no en el botón, que se desmonta al cambiar el estado. */
type ErroresPorPedido = ReadonlyMap<string, ResultadoDeError>;
type CambiarError = (pedidoId: string, error: ResultadoDeError | null) => void;

const ENTREGA: Record<string, string> = {
  envio: '🛵 Enviar a domicilio', // lo que guarda el catálogo web
  delivery: '🛵 Enviar a domicilio',
  retiro: '🏪 Recojo en tienda',
  local: '🏪 Recojo en tienda',
};

/** Lo que el cliente pidió distinto: sale del ítem, del campo que venga. */
function detalleDelItem(i: ItemPedido): string {
  for (const campo of [i.detalle, i.nota, i.variante]) {
    if (typeof campo === 'string' && campo.trim() !== '') return campo;
  }
  return '';
}

/**
 * «Confirmar» de un pedido de catálogo externo: el servidor llama firmado a NovuTienda y, solo si acepta,
 * pasa el pedido a `confirmado` (la lista se actualiza sola por el `onSnapshot`). Si NovuTienda no tiene
 * stock, el pedido NO cambia y acá se listan los faltantes.
 */
function BotonConfirmar({ tenantId, pedidoId, alCambiarError }: { tenantId: string; pedidoId: string; alCambiarError: CambiarError }) {
  const [enviando, setEnviando] = useState(false);
  const confirmar = async () => {
    setEnviando(true); alCambiarError(pedidoId, null);
    try {
      await httpsCallable(funciones, 'confirmarPedidoExterno')({ tenantId, pedidoId });
    } catch (e) {
      // El error sube al padre: si el pedido cambia de estado, este botón se desmonta y un estado local se perdería.
      alCambiarError(pedidoId, leerErrorDeConfirmar(e));
    } finally {
      setEnviando(false);
    }
  };
  return (
    <div className="acciones">
      <button type="button" className="btn btn-primary" disabled={enviando} onClick={() => { void confirmar(); }}>
        {enviando ? 'Confirmando…' : 'Confirmar'}
      </button>
    </div>
  );
}

/** «Anular pedido»: pide confirmación; solo el administrador lo ve. El error va al mapa del padre. */
function BotonAnular({ tenantId, pedidoId, textoConRecibo, alCambiarError }: {
  tenantId: string; pedidoId: string; textoConRecibo: string | null; alCambiarError: CambiarError;
}) {
  const [enviando, setEnviando] = useState(false);
  const anular = async () => {
    if (!(textoConRecibo ? window.confirm(textoConRecibo) : window.confirm(TEXTO_CONFIRMAR_ANULACION))) return;
    setEnviando(true); alCambiarError(pedidoId, null);
    try {
      await httpsCallable(funciones, 'anularPedidoExterno')({ tenantId, pedidoId });
    } catch (e) {
      alCambiarError(pedidoId, leerErrorDeAnular(e));
    } finally {
      setEnviando(false);
    }
  };
  return (
    <div className="acciones">
      <button type="button" className="btn btn-secondary" disabled={enviando} onClick={() => { void anular(); }}>
        {enviando ? 'Anulando…' : 'Anular pedido'}
      </button>
    </div>
  );
}

/**
 * «Avisar al cliente»: el servidor arma el texto y lo encola (D1: solo el operador lo dispara; cuesta 1 mensaje). Mientras
 * corre queda deshabilitado; si el servidor no lo envía (p. ej. fuera de la ventana de 24 h) se muestra su motivo.
 * Un aviso ya hecho para este rechazo no vuelve a ofrecerse (`puedeAvisar…` lo niega) salvo que su mensaje NO haya salido
 * (`puedeReintentar…`, rótulo «Volver a avisar»), y el servidor lo vuelve a decidir. Si el servidor responde que ya estaba
 * avisado, se lee el estado real del mensaje: nunca se dice «en cola» de algo que ya salió o falló.
 */
function BotonAvisar({ tenantId, pedidoId, funcion, conversacionId, reintento }: {
  tenantId: string; pedidoId: string; funcion: 'avisarAgotadoAlCliente' | 'avisarAnulacionAlCliente'; conversacionId: unknown; reintento?: boolean;
}) {
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoDeAviso | null>(null);
  const avisar = async () => {
    setEnviando(true); setResultado(null);
    try {
      const data = (await httpsCallable(funciones, funcion)({ tenantId, pedidoId })).data as { ok?: unknown; yaAvisado?: unknown; mensajeId?: unknown } | null;
      let leido: EstadoLeido = 'no_leido';
      if (data?.ok === true && data.yaAvisado !== false && typeof data.mensajeId === 'string'
        && typeof conversacionId === 'string' && /^wa_[0-9]{8,15}$/.test(conversacionId)) {
        try {
          const s = await getDoc(doc(db, 'tenants', tenantId, 'conversaciones', conversacionId, 'mensajes', data.mensajeId));
          if (s.exists()) leido = { msg: s.data() };
        } catch { leido = 'no_leido'; }
      }
      setResultado(leerRespuestaDeAviso(data, leido));
    } catch (e) {
      setResultado(leerErrorDeAviso(e));
    } finally {
      setEnviando(false);
    }
  };
  return (
    <div className="acciones">
      <button type="button" className="btn btn-secondary" disabled={enviando} onClick={() => { void avisar(); }}>
        {enviando ? 'Avisando…' : reintento ? 'Volver a avisar' : 'Avisar al cliente'}
      </button>
      {resultado && (
        <p role={resultado.tipo === 'no_salio' ? 'alert' : 'status'} className="ayuda">
          <TextoSeguro valor={resultado.mensaje} maxLargo={200} />
        </p>
      )}
    </div>
  );
}

/**
 * El aviso al cliente de un pedido: sin aviso, el botón «Avisar al cliente»; con aviso, el estado del mensaje (pendiente /
 * enviado a WhatsApp / no salió), leído de la conversación, y «Volver a avisar» SOLO si ese mensaje no salió y no se llegó al
 * tope de 3. Si el estado no se puede leer se dice («No se pudo leer el estado del aviso.»): nunca «en cola».
 */
function AvisoAlCliente({ tenantId, p, rol, tipo }: { tenantId: string; p: Pedido; rol: string | null; tipo: 'agotado' | 'anulacion' }) {
  const agotado = tipo === 'agotado';
  const hecho = agotado ? avisoDeAgotadoHecho(p) : avisoDeAnulacionHecho(p);
  const funcion = agotado ? 'avisarAgotadoAlCliente' : 'avisarAnulacionAlCliente';
  const conversacionId = p.conversacionId;
  const valida = typeof conversacionId === 'string' && /^wa_[0-9]{8,15}$/.test(conversacionId);
  const [leido, setLeido] = useState<EstadoLeido | 'cargando'>('cargando');
  useEffect(() => {
    setLeido('cargando');
    if (hecho === null || !valida) return;
    return onSnapshot(
      doc(db, 'tenants', tenantId, 'conversaciones', conversacionId as string, 'mensajes', hecho),
      (s) => setLeido(s.exists() ? { msg: s.data() } : 'no_leido'),
      () => setLeido('no_leido'));
  }, [tenantId, conversacionId, hecho, valida]);
  if (hecho === null) {
    const puede = agotado ? puedeAvisarAgotado(p, rol) : puedeAvisarAnulacion(p, rol);
    return puede ? <BotonAvisar tenantId={tenantId} pedidoId={p.id} funcion={funcion} conversacionId={conversacionId} /> : null;
  }
  const estado: EstadoLeido | null = !valida ? 'no_leido' : leido === 'cargando' ? null : leido;
  const texto = estado === null ? 'Leyendo el estado…' : estado === 'no_leido' ? TEXTO_AVISO_SIN_ESTADO : textoDelEstadoDelAviso(estado.msg, Date.now());
  const reintenta = agotado ? puedeReintentarAgotado(p, rol, estado) : puedeReintentarAnulacion(p, rol, estado);
  return (
    <>
      <p className="pedido-entrega">Aviso al cliente: {texto}</p>
      {reintenta && <BotonAvisar tenantId={tenantId} pedidoId={p.id} funcion={funcion} conversacionId={conversacionId} reintento />}
    </>
  );
}

/** El aviso de un error o de un rechazo guardado: mensaje, faltantes y qué hacer. */
function AvisoDelPedido({ aviso }: { aviso: AvisoDeRechazo }) {
  return (
    <div role="alert" className="pedido-nota">
      <p><TextoSeguro valor={aviso.mensaje} maxLargo={200} /></p>
      {aviso.faltantes.length > 0 && (
        <ul>
          {aviso.faltantes.map((f) => (
            <li key={f.productoId}>
              <TextoSeguro valor={f.nombre} maxLargo={80} />
              {f.solicitado !== undefined && <> · pedido: {f.solicitado}</>}
              {f.disponible !== undefined && <> · disponible: {f.disponible}</>}
            </li>
          ))}
        </ul>
      )}
      {aviso.queHacer && <p>{aviso.queHacer}</p>}
    </div>
  );
}

export function Pedidos() {
  const { tenantId = '' } = useParams();
  const { permisos } = useSesion();
  const rol = rolEn(permisos, tenantId);
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errores, setErrores] = useState<ErroresPorPedido>(new Map());
  const cambiarError: CambiarError = (pedidoId, e) => setErrores((previo) => {
    const siguiente = new Map(previo);
    if (e === null) siguiente.delete(pedidoId); else siguiente.set(pedidoId, e);
    return siguiente;
  });

  useEffect(() => {
    if (!tenantId) return;
    return onSnapshot(
      query(collection(db, 'tenants', tenantId, 'pedidos'), orderBy('creadoEn', 'desc'), limit(100)),
      (s) => setPedidos(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setError('No se pudieron leer los pedidos.'));
  }, [tenantId]);

  // EL RECIBO (`config/pedidos.ventaANovuTienda`): solo interesa si hay pedidos de catálogo externo. El estado de las
  // preguntas vive aquí, por comercio y pedido, para que no se pierda cuando la fila se vuelve a dibujar.
  const hayExternos = pedidos?.some((p) => p.catalogo === 'externo') === true;
  const [conRecibo, setConRecibo] = useState<string | null>(null);
  useEffect(() => {
    if (!tenantId || !hayExternos) return;
    return onSnapshot(doc(db, 'tenants', tenantId, 'config', 'pedidos'),
      (d) => setConRecibo(reciboActivado(d.data()) ? tenantId : null), () => setConRecibo(null));
  }, [tenantId, hayExternos]);
  // Redibuja cuando un `confirmando` cumple su plazo (con el recibo encendido): sin esto el botón no aparece solo.
  const [, setReloj] = useState(0);
  useEffect(() => {
    if (conRecibo !== tenantId) return;
    const proximos = (pedidos ?? []).map(venceElConfirmando).filter((v): v is number => v !== null && v > Date.now());
    if (proximos.length === 0) return;
    const t = setTimeout(() => setReloj((n) => n + 1), Math.min(...proximos) - Date.now());
    return () => clearTimeout(t);
  });
  const [ventas, setVentas] = useState<ReadonlyMap<string, EstadoDeVenta>>(new Map());
  const cambiarVenta = (clave: string, siguiente: EstadoDeVenta) => setVentas((previo) => new Map(previo).set(clave, siguiente));
  const confirmarConRecibo = async (pedidoId: string, con: EstadoDeVenta) => {
    const datos = datosDeConfirmacion(tenantId, pedidoId, con);
    if (!datos) return;
    const clave = `${tenantId}/${pedidoId}`;
    cambiarVenta(clave, { ...con, enviando: true, mensaje: null });
    cambiarError(pedidoId, null);
    try {
      await httpsCallable(funciones, 'confirmarPedidoExterno')(datos);
      setVentas((previo) => { const s = new Map(previo); s.delete(clave); return s; });
    } catch (e) {
      cambiarVenta(clave, estadoTrasError(con, e));
    }
  };

  if (error) return <section><h2>Pedidos</h2><p role="alert">{error}</p></section>;

  return (
    <section>
      <div className="titulo-con-pista">
        <h2>Pedidos</h2>
        <Pista de="Pedidos">
          Lo que hay que preparar y entregar, del más nuevo al más viejo.
        </Pista>
      </div>

      {/* LO QUE ESTA PANTALLA TODAVÍA NO MUESTRA, DICHO ACÁ Y NO ESCONDIDO.
          Un pedido tomado por WhatsApp con QR llega con origen «whatsapp»
          (PR-4); una conversación sin QR registra solo un cierre, que es un
          número para facturar y no lleva ítems, y no aparece acá. Una pantalla vacía sin explicación se lee como rota, y
          el cocinero dejaría de mirarla el segundo día. Ver `DISENO.md`
          §4nonies.3. */}
      <p className="ayuda aviso-datos">
        Aparecen los pedidos del <strong>catálogo web</strong> y los que el asistente
        toma por <strong>WhatsApp</strong> con QR. Las conversaciones sin QR no
        aparecen aquí: están en «Conversaciones».
      </p>

      {pedidos === null && <p>Cargando…</p>}
      {pedidos?.length === 0 && (
        <p className="vacio">
          Todavía no hay pedidos. Cuando entre el primero por el catálogo web o por WhatsApp,
          aparece aquí sin que haya que recargar.
        </p>
      )}

      {pedidos && pedidos.length > 0 && (
        <>
          <div className="acciones">
            <button type="button" className="btn btn-secondary" onClick={() => descargarCsv(
              'pedidos',
              ['Cuándo', 'Cliente', 'Entrega', 'Dirección', 'Referencia', 'Ítems', 'Nota', 'Total', 'Moneda', 'Estado'],
              pedidos.map((p) => [
                p.creadoEn?.toDate?.().toLocaleString('es-BO') ?? '',
                p.telefonoEnmascarado,
                ENTREGA[String(p.entrega ?? '')] ?? p.entrega,
                p.direccion,
                p.referencia,
                (Array.isArray(p.items) ? p.items as ItemPedido[] : [])
                  .map((i) => `${String(i.cantidad ?? 1)}× ${String(i.nombre ?? '')}`
                    + (detalleDelItem(i) ? ` (${detalleDelItem(i)})` : '')).join(' · '),
                p.nota, p.total, p.moneda, p.estado,
              ]),
            )}>Exportar ({pedidos.length})</button>
          </div>

          <ul className="pedidos">
            {pedidos.map((p) => {
              const items = Array.isArray(p.items) ? p.items as ItemPedido[] : [];
              const entrega = ENTREGA[String(p.entrega ?? '')] ?? null;
              const enlaceMaps = enlaceDelPedido(p);
              const notaCliente = notaDelCliente(p.notaCliente);
              const contacto = contactoDelPedido(p.contacto);
              const conSuRecibo = conRecibo === tenantId && p.catalogo === 'externo';
              // El mensaje va fuera de `ConfirmarConRecibo`: mientras está «Confirmando…» ese bloque no se dibuja.
              const avisoDeVenta = conSuRecibo && (p.estado === 'recibido' || p.estado === 'confirmando')
                ? ventas.get(`${tenantId}/${p.id}`)?.mensaje
                  ?? (p.estado === 'recibido' && p.confirmacionIncierta === true ? TEXTO_CONFIRMACION_INCIERTA : null)
                : null;
              return (
                <li key={p.id} className="tarjeta pedido">
                  <div className="pedido-cabecera">
                    <strong>{p.creadoEn?.toDate?.().toLocaleString('es-BO') ?? '—'}</strong>
                    <span className="text-muted">
                      <TextoSeguro valor={p.telefonoEnmascarado} maxLargo={20} />
                    </span>
                    {typeof p.total === 'number' && (
                      <span className="pedido-total">
                        {p.total} <TextoSeguro valor={p.moneda ?? ''} maxLargo={3} />
                      </span>
                    )}
                  </div>

                  {entrega && <p className="pedido-entrega">{entrega}</p>}
                  {typeof p.direccion === 'string' && p.direccion !== '' && (
                    <p className="pedido-direccion"><TextoSeguro valor={p.direccion} maxLargo={200} /></p>
                  )}
                  {/* CONTACTO: nombre y celular de quien recibe o retira (pedidos de WhatsApp). Texto seguro, saneado otra vez. */}
                  {contacto && (
                    <p className="pedido-contacto">
                      {contacto.nombre && <>Nombre: <TextoSeguro valor={contacto.nombre} maxLargo={80} /></>}
                      {contacto.nombre && contacto.celular && ' · '}
                      {contacto.celular && <>Celular: <TextoSeguro valor={contacto.celular} maxLargo={15} /></>}
                    </p>
                  )}
                  {/* REFERENCIA PARA LLEGAR: texto del cliente, opcional (los
                      pedidos sin ella quedan igual). Como todo texto del
                      pedido, va por `TextoSeguro`. */}
                  {typeof p.referencia === 'string' && p.referencia !== '' && (
                    <p className="pedido-direccion">
                      Referencia: <TextoSeguro valor={p.referencia} maxLargo={200} />
                    </p>
                  )}
                  {/* UBICACIÓN COMPARTIDA: opcional (los pedidos viejos no la
                      traen). El enlace sale SOLO de dos números validados, ver
                      `ubicacion.ts`; nada del pedido se usa como texto ni URL. */}
                  {enlaceMaps && (
                    <p className="pedido-direccion">
                      Ubicación compartida ·{' '}
                      <a href={enlaceMaps} target="_blank" rel="noopener noreferrer">Abrir en Maps</a>
                    </p>
                  )}

                  <ul className="pedido-items">
                    {items.map((i, n) => (
                      <li key={`${p.id}-${n}`}>
                        <span className="pedido-cantidad">{String(i.cantidad ?? 1)}×</span>
                        <span><TextoSeguro valor={i.nombre} maxLargo={80} /></span>
                        {detalleDelItem(i) !== '' && (
                          <em className="pedido-detalle">
                            <TextoSeguro valor={detalleDelItem(i)} maxLargo={140} />
                          </em>
                        )}
                      </li>
                    ))}
                    {items.length === 0 && <li className="text-muted">Sin detalle de ítems.</li>}
                  </ul>

                  {typeof p.nota === 'string' && p.nota !== '' && (
                    <p className="pedido-nota"><TextoSeguro valor={p.nota} maxLargo={300} /></p>
                  )}
                  {/* NOTA DEL CLIENTE (`notaCliente`, no el `nota` de arriba): texto plano, entero,
                      con rótulo fijo. Sin nota no se pinta nada. */}
                  {notaCliente !== '' && (
                    <div className="pedido-nota-cliente">
                      <p className="pedido-nota-cliente-rotulo">{ROTULO_NOTA_CLIENTE}</p>
                      <p className="pedido-nota-cliente-texto">{notaCliente}</p>
                    </div>
                  )}
                  {p.catalogo === 'externo' && p.estado === 'confirmado' && <p className="pedido-entrega">Confirmado</p>}
                  {estaConfirmando(p) && <p className="pedido-entrega">Confirmando…</p>}
                  {estaAnulando(p) && <p className="pedido-entrega">Anulando…</p>}
                  {estaAnulado(p) && <p className="pedido-entrega">Anulado</p>}
                  {p.catalogo === 'externo' && textoDelRecibo(p) !== null && (
                    <p className="pedido-entrega"><TextoSeguro valor={textoDelRecibo(p)} maxLargo={200} /></p>
                  )}
                  {/* El aviso sale del rechazo guardado en el pedido (trae «Qué hacer») o, si no hay, del mapa del padre (error pasajero).
                      El del mapa vale solo mientras el pedido sigue «recibido»: si otro operador lo confirma o anula, no queda un aviso viejo. */}
                  {(() => {
                    const aviso: AvisoDeRechazo | null = rechazoDelPedido(p) ?? (p.estado === 'recibido' ? errores.get(p.id) ?? null : null);
                    return aviso ? <AvisoDelPedido aviso={aviso} /> : null;
                  })()}
                  <AvisoAlCliente tenantId={tenantId} p={p} rol={rol} tipo="agotado" />
                  {avisoDeVenta && <p role="alert" className="pedido-nota"><TextoSeguro valor={avisoDeVenta} maxLargo={300} /></p>}
                  {(puedeConfirmarse(p, rol) || (conRecibo === tenantId && puedeConfirmarse(p, rol, Date.now()))) && (conRecibo === tenantId ? (
                    <ConfirmarConRecibo
                      pedidoId={p.id} items={p.items} moneda={p.moneda}
                      estado={ventas.get(`${tenantId}/${p.id}`) ?? ESTADO_DE_VENTA_INICIAL}
                      alCambiar={(siguiente) => cambiarVenta(`${tenantId}/${p.id}`, siguiente)}
                      alConfirmar={(con) => { void confirmarConRecibo(p.id, con); }}
                    />
                  ) : <BotonConfirmar tenantId={tenantId} pedidoId={p.id} alCambiarError={cambiarError} />)}
                  {puedeAnularse(p, rol) && (
                    <BotonAnular tenantId={tenantId} pedidoId={p.id} textoConRecibo={textoDeAnulacionConRecibo(p)} alCambiarError={cambiarError} />
                  )}
                  <AvisoAlCliente tenantId={tenantId} p={p} rol={rol} tipo="anulacion" />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
