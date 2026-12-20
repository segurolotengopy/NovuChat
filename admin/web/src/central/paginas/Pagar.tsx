import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { httpsCallable, type FunctionsError } from 'firebase/functions';
import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import { Link, useParams } from 'react-router-dom';
import { auth, db, funciones, urlDeFuncionHttp } from '../../core/lib/firebase';
import { TextoSeguro } from '../componentes/TextoSeguro';
import {
  BOLSAS_POSIBLES, ESTADO_DEL_COBRO, bolsaDe, bolsasParaPantalla, rechazoDeBolsa, tipoTrasCambioDeBolsas, type TipoBolsa, MESES_POSIBLES, PRECIOS, cobroSeMuestraParaPagar, cuentaEnDemostracion, mesEscrito,
  pideVolverAEntrar, planDeLaCuenta, planesQuePuedePagar, vistaDelPedido, type Pago, type PlanEnVenta,
} from '../lib/pagar';
import { fechaCorta } from '../lib/prepago';
import { REGALO_SEIS_MESES_CONVERSACIONES } from '../lib/planes';
import { EjesDeLaCuenta } from '../componentes/EjesDeLaCuenta';
import { useEjesDeCuenta } from '../lib/lecturas';
import { facturaMetaAlComercio } from '../lib/ejes';

/**
 * PAGAR — NovuChat cobrándole al comercio (`Analisis/41` §6.1 punto 6; «Cobros»
 * es el comercio cobrándole a su cliente): el comercio compra su mes, sus
 * bolsas o su instalación, y recibe un QR del banco (`DISENO.md` §4undecies,
 * bloque A-3 de `Prompts/prepago-estricto.md`).
 *
 * TRES COSAS QUE ESTA PANTALLA NO HACE, Y SON DELIBERADAS:
 *
 * 1. NO CALCULA IMPORTES NI MESES. Todo sale de `lib/pagar.ts`, que a su vez
 *    llama al módulo del servidor. La cifra de la vista previa y la del QR
 *    tienen que coincidir, y coinciden porque es la misma función sobre el
 *    mismo documento de tipo de cambio.
 * 2. NO ESCRIBE NADA EN FIRESTORE. Emitir, consultar y anular son callables
 *    (`crearCobroPrepago`, `consultarPagoPendiente`, `anularPagoPendiente`);
 *    las reglas niegan toda escritura del navegador sobre `/pagos` y
 *    `/cuenta`. Si el comercio pudiera escribir «confirmado», el pago dejaría
 *    de significar algo.
 * 3. NO DICE «PAGO ACREDITADO» POR SU CUENTA. El estado lo trae el servidor
 *    desde el cobrador, y hasta que el banco confirme se dice «esperando la
 *    confirmación del banco» (`CLAUDE.md`, prohibición 3).
 *
 * EL QR SE PIDE POR LA FICHA, no por el pago. `imagenDePago` es una Function
 * pública que recibe un identificador opaco de 32 hexadecimales, y devuelve
 * 404 en cuanto el cobro deja de estar pendiente. La imagen no pasa por el
 * SDK: no hay forma de ponerle un token a un `<img src>` sin descargarla
 * aparte, y descargarla aparte no agrega ninguna protección cuando la ficha ya
 * es el secreto.
 */

type Tipo = 'mensualidad' | TipoBolsa | 'instalacion';

interface Pendiente {
  pagoId: string;
  descripcion?: unknown;
  monto?: unknown;
  montoUsd?: unknown;
  moneda?: unknown;
  tcoAplicado?: unknown;
  tcoFuente?: unknown;
  tcoFecha?: unknown;
  venceEn?: number | null;
  creadoEn?: number | null;
  cobroEstado?: unknown;
  fichaQr?: string | null;
}

interface FilaPago {
  id: string;
  estado?: unknown;
  descripcion?: unknown;
  monto?: unknown;
  montoUsd?: unknown;
  moneda?: unknown;
  tcoAplicado?: unknown;
  tcoFecha?: unknown;
  medio?: unknown;
  canal?: unknown;
  creadoEn?: { toMillis(): number };
}

const ESTADO_DEL_PAGO: Record<string, string> = {
  pendiente: 'pendiente',
  confirmado: 'confirmado',
  vencido: 'vencido',
  anulado: 'anulado',
};

const numero = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

export function Pagar() {
  const { tenantId = '' } = useParams();
  const [cuenta, setCuenta] = useState<Record<string, unknown> | null>(null);
  const [tipoCambio, setTipoCambio] = useState<unknown>(undefined);
  const [historial, setHistorial] = useState<FilaPago[]>([]);
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  const [consultado, setConsultado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // LOS NÚMEROS DEL COMERCIO, por su titularidad: es lo que dice si Meta le
  // factura el consumo a él (`facturaMetaAlComercio`), no el plan.
  // `ejesDeCuenta`: la titularidad de cada número, que el comercio no puede
  // leer de `rutasWhatsApp` (es del propietario).
  const { ejes, error: errorEjes } = useEjesDeCuenta(tenantId);

  const [tipo, setTipo] = useState<Tipo>('mensualidad');
  const [plan, setPlan] = useState<PlanEnVenta | null>(null);
  const [meses, setMeses] = useState(1);
  const [cantidad, setCantidad] = useState(1);

  useEffect(() => {
    if (!tenantId) return;
    return onSnapshot(doc(db, 'tenants', tenantId, 'cuenta', 'estado'),
      (d) => setCuenta(d.data() ?? {}),
      () => setError('No se pudo leer el estado de la cuenta.'));
  }, [tenantId]);

  // EL TIPO DE CAMBIO ES PÚBLICO: es el oficial que publica el BCB, y el
  // comercio tiene derecho a ver con cuál se le cobra antes de pagar. Si la
  // lectura falla, `null` deja la vista previa sin importe en bolivianos y el
  // botón deshabilitado, que es exactamente lo que hará el servidor.
  useEffect(() => onSnapshot(doc(db, 'plataforma', 'tipoCambio'),
    (d) => setTipoCambio(d.data() ?? null),
    () => setTipoCambio(null)), []);

  useEffect(() => {
    if (!tenantId) return;
    return onSnapshot(
      query(collection(db, 'tenants', tenantId, 'pagos'), orderBy('creadoEn', 'desc'), limit(24)),
      (i) => setHistorial(i.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setError('No se pudo leer el historial de pagos.'));
  }, [tenantId]);

  /**
   * La consulta al abrir: le pregunta al banco por el pendiente y aplica lo
   * que diga. Es lo que hace que «ya pagué» se vea sin esperar al barrido.
   */
  const consultar = useCallback(async (silencioso: boolean) => {
    if (!tenantId) return;
    if (!silencioso) setTrabajando(true);
    try {
      const r = await httpsCallable<{ tenantId: string },
        { pendiente: Pendiente | null; consultado?: boolean }>(funciones, 'consultarPagoPendiente')({ tenantId });
      setPendiente(r.data.pendiente ?? null);
      setConsultado(r.data.consultado === true);
      if (!silencioso && !r.data.pendiente) setAviso('No queda ningún cobro pendiente.');
    } catch {
      if (!silencioso) setError('No se pudo consultar el cobro pendiente.');
    } finally {
      setCargando(false);
      if (!silencioso) setTrabajando(false);
    }
  }, [tenantId]);

  useEffect(() => { void consultar(true); }, [consultar]);

  // EL PLAN QUE VIENE MARCADO ES EL SUYO, y se fija una sola vez, cuando la
  // cuenta llega. Si se recalculara en cada dibujo, la escucha en vivo de
  // `cuenta/estado` le pisaría la elección al comercio mientras elige.
  // Desde el 26/09 es UNO SOLO: el que la cuenta ya tiene (el cambio de plan
  // lo hace NovuChat). Sin plan del catálogo, ninguno: no hay qué renovar.
  const planes = useMemo(() => planesQuePuedePagar(cuenta), [cuenta]);
  useEffect(() => { if (plan === null && planes[0]) setPlan(planes[0]); }, [planes, plan]);

  // LAS BOLSAS DE ESTA CUENTA (por su tarifa), las mismas que el servidor deja
  // comprar (`bolsaPermitida`). La titularidad de los números sale de `ejes`.
  const bolsas = useMemo(
    () => bolsasParaPantalla(cuenta, (ejes?.numeros ?? []).map((n) => n.titularidad)),
    [cuenta, ejes]);
  // Si la bolsa elegida ya no se ofrece (la cuenta cambió de tarifa con la
  // pantalla abierta), se vuelve a la mensualidad en vez de pedir lo que se rechaza.
  useEffect(() => {
    const nuevo = tipoTrasCambioDeBolsas(tipo, bolsas);
    if (nuevo !== tipo) setTipo(nuevo);
  }, [bolsas, tipo]);

  const pedido: Pago | null = useMemo(() => {
    if (tipo === 'instalacion') return { tipo: 'instalacion' };
    if (tipo === 'bolsa' || tipo === 'bolsaConversaciones' || tipo === 'bolsaSalientes') return { tipo, cantidad };
    return plan === null ? null : { tipo: 'mensualidad', plan, meses };
  }, [tipo, plan, meses, cantidad]);

  const vista = useMemo(
    () => (pedido ? vistaDelPedido(cuenta, pedido, tipoCambio, Date.now()) : null),
    [cuenta, pedido, tipoCambio]);

  // EL PEDIDO QUE PIDIÓ SESIÓN RECIENTE (tercera vuelta de #212, LOW 3): el
  // propietario que emite el cobro de otro plan con una sesión de más de
  // media hora. Se guarda tal cual para repetirlo después de volver a entrar
  // con Google, sin que tenga que elegirlo de nuevo.
  const [reintento, setReintento] = useState<Pago | null>(null);

  const emitirPedido = async (p: Pago) => {
    setTrabajando(true); setError(null); setAviso(null); setReintento(null);
    try {
      await httpsCallable(funciones, 'crearCobroPrepago')({ tenantId, ...p });
      await consultar(true);
      setAviso('QR emitido. Páguelo desde su aplicación bancaria antes de que venza.');
    } catch (e) {
      // Solo con sesión de Google (el propietario): el administrador del
      // comercio no firma cambios de plan y no llega a este pedido.
      const conGoogle = auth.currentUser?.providerData.some((d) => d.providerId === 'google.com') === true;
      if (pideVolverAEntrar(e) && conGoogle) setReintento(p);
      // El servidor manda mensajes pensados para el comercio («Ya hay un cobro
      // pendiente», «No hay tipo de cambio del día»): se muestran tal cual y no
      // se reemplazan por uno genérico, que obligaría a llamar por teléfono.
      setError(rechazoDeBolsa(e) ?? mensajeDeError(e, 'No se pudo emitir el cobro.'));
      await consultar(true);
    } finally { setTrabajando(false); }
  };

  const emitir = async () => {
    if (!pedido || !vista?.montoBs) return;
    await emitirPedido(pedido);
  };

  /** Volver a entrar con Google y repetir el MISMO pedido. */
  const volverAEntrarYEmitir = async () => {
    const pendienteDeEmitir = reintento;
    if (!auth.currentUser || !pendienteDeEmitir) return;
    setError(null);
    try {
      const proveedor = new GoogleAuthProvider();
      proveedor.setCustomParameters({ prompt: 'select_account' });
      await reauthenticateWithPopup(auth.currentUser, proveedor);
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo volver a iniciar sesión.'));
      return;
    }
    await emitirPedido(pendienteDeEmitir);
  };

  const anular = async () => {
    if (!pendiente) return;
    setTrabajando(true); setError(null); setAviso(null);
    try {
      await httpsCallable(funciones, 'anularPagoPendiente')({ tenantId, pagoId: pendiente.pagoId });
      setPendiente(null);
      setAviso('El cobro se canceló. Ya puede emitir otro.');
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo cancelar el cobro.'));
      await consultar(true);
    } finally { setTrabajando(false); }
  };

  if (cargando) return <section><h2>Pagar</h2><p>Cargando…</p></section>;

  return (
    <section>
      <h2>Pagar</h2>
      {error && <p role="alert">{error}</p>}
      {reintento && (
        <p>
          <button type="button" className="btn btn-primary" disabled={trabajando} onClick={() => void volverAEntrarYEmitir()}>
            Volver a entrar con Google y emitir el cobro
          </button>
        </p>
      )}
      {aviso && <p role="status" className="ayuda">{aviso}</p>}

      {/* Lo que se está pagando, en sus tres ejes: el plan (con la doble
          moneda), la modalidad y de quién es el número. Es lo que evita la
          pregunta de por qué dos comercios con el mismo plan pagan distinto. */}
      {errorEjes && <p role="alert">{errorEjes}</p>}
      <EjesDeLaCuenta ejes={ejes} tipoCambio={tipoCambio} ahoraMs={Date.now()} />

      {/* EN DEMOSTRACIÓN NO SE PAGA (Andres, 26/09/2026, opción B): el precio
          es cero y un pago no cambia la modalidad, así que el servidor no
          emite cobros (`crearCobroInterno`). No se ofrece lo que se rechaza,
          y no se promete un paso que no hay: solo se dice quién lo hace. Un
          pendiente anterior, si lo hubiera, se sigue mostrando para cerrarlo. */}
      {pendiente
        ? <CobroPendiente
            pendiente={pendiente} consultado={consultado} trabajando={trabajando}
            onConsultar={() => void consultar(false)} onAnular={() => void anular()} />
        : cuenta !== null && cuentaEnDemostracion(cuenta)
          ? (
            <p className="ayuda">
              La cuenta está en demostración, sin costo: desde aquí no se paga nada. El paso a
              prueba o a producción lo hace NovuChat.
            </p>
          )
        : (
          <>
            <fieldset>
              <legend>Qué quiere pagar</legend>
              <label>
                <input type="radio" name="tipo" checked={tipo === 'mensualidad'}
                  onChange={() => setTipo('mensualidad')} /> Mensualidad
              </label>
              {bolsas.map((b) => (
                <label key={b.tipo}>
                  <input type="radio" name="tipo" checked={tipo === b.tipo}
                    onChange={() => setTipo(b.tipo)} /> {b.etiqueta}
                </label>
              ))}
              <label>
                <input type="radio" name="tipo" checked={tipo === 'instalacion'}
                  onChange={() => setTipo('instalacion')} /> Instalación
              </label>
            </fieldset>

            {tipo === 'mensualidad' && (
              <>
                {/* EL COMERCIO RENUEVA SU PLAN; NO LO ELIGE (Andres, 26/09/2026).
                    Pagar una mensualidad fija el plan, así que acá no hay
                    selector: se paga el que la cuenta tiene. Para cambiarlo,
                    el camino que existe es un reclamo de Facturación, que
                    NovuChat ve (como en Catálogo y Campañas). */}
                {/* EL PRECIO Y LAS CONVERSACIONES DE ESTA CUENTA (F1b): con un
                    contrato, los del contrato, que es lo que cobra el QR. */}
                {planes[0]
                  ? (() => {
                      const suyo = planDeLaCuenta(cuenta, planes[0]);
                      return (
                        <p>Plan <strong>{suyo.nombre}</strong> · USD {suyo.precioUsd} al mes
                          {suyo.precioPorContrato && <span className="text-muted"> (precio por contrato)</span>}
                          {' '}· {suyo.conversaciones} conversaciones
                          {suyo.conversacionesPorContrato && <span className="text-muted"> (por contrato)</span>}</p>
                      );
                    })()
                  : <p className="ayuda">Su cuenta todavía no tiene un plan asignado: lo asigna NovuChat.</p>}
                <p className="ayuda">
                  El cambio de plan, para subir o para bajar, lo hace NovuChat. Para pedirlo,
                  escríbanos desde <Link to={`/negocio/${encodeURIComponent(tenantId)}/reclamos`}>Reclamos</Link>{' '}
                  con la categoría <em>Facturación</em>.
                </p>
                {/* NÚMERO PROPIO DEL COMERCIO: el comercio le paga a Meta con
                    su tarjeta. Lo dice la titularidad de sus números, no el
                    plan (`Analisis/41` §4). Decirlo acá evita la pregunta de
                    por qué lo que paga a NovuChat no incluye WhatsApp. */}
                {facturaMetaAlComercio(ejes?.numeros ?? []) && (
                  <p className="ayuda">
                    Su número es propio: el consumo de WhatsApp lo factura Meta directamente a su
                    tarjeta. Lo que se paga aquí es el servicio de NovuChat.
                  </p>
                )}
                <label htmlFor="meses">Meses por adelantado</label>
                <select id="meses" value={meses} onChange={(e) => setMeses(Number(e.target.value))}>
                  {MESES_POSIBLES.map((m) => (
                    <option key={m} value={m}>{m === 1 ? '1 mes' : `${m} meses`}</option>
                  ))}
                </select>
                {/* El regalo de los seis meses es la única bonificación que
                    existe: no hay descuento por pagar varios meses. */}
                <p className="ayuda">
                  Pagando {MESES_POSIBLES.length} meses de una vez se suma una bolsa de{' '}
                  {REGALO_SEIS_MESES_CONVERSACIONES} conversaciones sin costo. No hay descuento sobre la
                  mensualidad.
                </p>
              </>
            )}

            {(tipo === 'bolsa' || tipo === 'bolsaConversaciones' || tipo === 'bolsaSalientes') && (
              <>
                <label htmlFor="cantidad">Cuántas bolsas</label>
                <select id="cantidad" value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))}>
                  {BOLSAS_POSIBLES.map((c) => (
                    <option key={c} value={c}>
                      {c === 1 ? '1 bolsa' : `${c} bolsas`} · {c * bolsaDe(tipo).unidades} {bolsaDe(tipo).unidad}
                    </option>
                  ))}
                </select>
                <p className="ayuda">
                  Cada bolsa son {bolsaDe(tipo).unidades} {bolsaDe(tipo).unidad} por USD{' '}
                  {bolsaDe(tipo).precioUsd}, y no vencen.
                </p>
              </>
            )}

            {tipo === 'instalacion' && (
              <p className="ayuda">Instalación llave en mano: USD {PRECIOS.instalacionUsd}, una sola vez.</p>
            )}

            {vista && <VistaPrevia vista={vista} />}

            <button type="button" className="btn btn-primary"
              disabled={trabajando || !vista || vista.montoBs === null}
              onClick={() => void emitir()}>
              {trabajando ? 'Emitiendo…' : 'Emitir el QR'}
            </button>
          </>
        )}

      <h3>Pagos anteriores</h3>
      {historial.length === 0
        ? <p className="text-muted">Todavía no hay pagos registrados.</p>
        : (
          <table className="table">
            <thead>
              <tr>
                <th>Fecha</th><th>Concepto</th><th>USD</th><th>Bs</th>
                <th>Tipo de cambio</th><th>Medio</th><th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {historial.map((p) => (
                <tr key={p.id}>
                  <td>{p.creadoEn?.toMillis ? fechaCorta(p.creadoEn.toMillis()) : '—'}</td>
                  <td><TextoSeguro valor={p.descripcion} maxLargo={80} /></td>
                  <td>{numero(p.montoUsd) ?? '—'}</td>
                  <td>{numero(p.monto) ?? '—'} <TextoSeguro valor={p.moneda} maxLargo={3} /></td>
                  <td>
                    {numero(p.tcoAplicado) ?? '—'}
                    {typeof p.tcoFecha === 'string' && <> <span className="text-muted">({p.tcoFecha})</span></>}
                  </td>
                  <td><TextoSeguro valor={p.medio} maxLargo={12} /></td>
                  <td>{ESTADO_DEL_PAGO[String(p.estado)] ?? <TextoSeguro valor={p.estado} maxLargo={20} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      <p className="ayuda">
        Cada pago guarda el tipo de cambio con el que se calculó el importe en bolivianos.
        Es lo que permite reconstruir una factura meses después.
      </p>
    </section>
  );
}

function VistaPrevia({ vista }: { vista: NonNullable<ReturnType<typeof vistaDelPedido>> }) {
  return (
    <table>
      <tbody>
        <tr><th>Concepto</th><td>{vista.descripcion}</td></tr>
        <tr><th>Precio de lista</th><td>USD {vista.montoUsd}</td></tr>
        <tr>
          <th>Se cobra en bolivianos</th>
          <td>
            {vista.montoBs === null || vista.tipoCambio === null
              ? <span role="alert">
                  No hay tipo de cambio del día cargado. No se puede emitir un cobro hasta
                  que NovuChat lo cargue; escríbanos por Reclamos si esto sigue mañana.
                </span>
              : <>
                  <strong>Bs {vista.montoBs}</strong>{' '}
                  <span className="text-muted">
                    al tipo de cambio oficial de {vista.tipoCambio.tco} del {vista.tipoCambio.fecha}
                    {' '}(fuente: <TextoSeguro valor={vista.tipoCambio.fuente} maxLargo={20} />)
                  </span>
                </>}
          </td>
        </tr>
        {vista.cubiertoHasta && (
          <tr><th>Quedaría cubierto hasta</th><td>{mesEscrito(vista.cubiertoHasta)}</td></tr>
        )}
        <tr>
          <th>Bolsa después del pago</th>
          <td>
            {vista.bolsa} conversaciones
            {vista.conRegalo && <span className="tag"> incluye la bolsa de regalo</span>}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function CobroPendiente({ pendiente, consultado, trabajando, onConsultar, onAnular }: {
  pendiente: Pendiente; consultado: boolean; trabajando: boolean;
  onConsultar: () => void; onAnular: () => void;
}) {
  const estado = String(pendiente.cobroEstado ?? 'SIN_EMITIR');
  // EL BANCO YA CONFIRMÓ Y NOVUCHAT LO ESTÁ REGISTRANDO (tercera vuelta de
  // #212, LOW 1): ni QR para pagar otra vez, ni «Cancelar», ni «ya venció».
  const paraPagar = cobroSeMuestraParaPagar(estado);
  const vencido = paraPagar && typeof pendiente.venceEn === 'number' && pendiente.venceEn < Date.now();
  if (!paraPagar) {
    return (
      <>
        <h3>El banco confirmó su pago</h3>
        <table>
          <tbody>
            <tr><th>Concepto</th><td><TextoSeguro valor={pendiente.descripcion} maxLargo={80} /></td></tr>
            <tr>
              <th>Importe del QR</th>
              <td>{numero(pendiente.monto) ?? '—'} <TextoSeguro valor={pendiente.moneda} maxLargo={3} /></td>
            </tr>
            <tr><th>En el banco</th><td>{ESTADO_DEL_COBRO[estado] ?? estado}</td></tr>
          </tbody>
        </table>
        <p className="ayuda">
          No hace falta pagar otra vez ni emitir otro QR. NovuChat revisa este pago y lo registra;
          cuando lo haga, esta pantalla lo muestra en «Pagos anteriores».
        </p>
        <button type="button" className="btn btn-secondary" disabled={trabajando} onClick={onConsultar}>
          {trabajando ? 'Consultando…' : 'Volver a consultar'}
        </button>
      </>
    );
  }
  return (
    <>
      <h3>Hay un cobro emitido</h3>
      <table>
        <tbody>
          <tr><th>Concepto</th><td><TextoSeguro valor={pendiente.descripcion} maxLargo={80} /></td></tr>
          <tr>
            <th>Importe</th>
            <td>
              <strong>{numero(pendiente.monto) ?? '—'} <TextoSeguro valor={pendiente.moneda} maxLargo={3} /></strong>
              {numero(pendiente.montoUsd) !== null && <> <span className="text-muted">(USD {numero(pendiente.montoUsd)})</span></>}
            </td>
          </tr>
          <tr>
            <th>Tipo de cambio aplicado</th>
            <td>
              {numero(pendiente.tcoAplicado) ?? '—'}
              {typeof pendiente.tcoFecha === 'string' && <> <span className="text-muted">del {pendiente.tcoFecha}</span></>}
            </td>
          </tr>
          <tr>
            <th>Vence</th>
            <td>
              {typeof pendiente.venceEn === 'number' ? fechaCorta(pendiente.venceEn) : '—'}
              {vencido && <> <span role="alert">— ya venció: cancélelo y emita otro.</span></>}
            </td>
          </tr>
          <tr><th>En el banco</th><td>{ESTADO_DEL_COBRO[estado] ?? estado}</td></tr>
        </tbody>
      </table>

      {pendiente.fichaQr
        ? (
          <p>
            {/* Sin `crossOrigin` ni token: la ficha ES la credencial, y la
                Function devuelve 404 apenas el cobro se cierra. */}
            <img src={urlDeFuncionHttp('imagenDePago', { f: pendiente.fichaQr })}
              alt="Código QR para pagar" width={320} height={320} />
          </p>
        )
        : <p className="ayuda">El QR todavía no está disponible. Actualícelo en unos minutos.</p>}

      <p className="ayuda">
        Escanee el QR desde su aplicación bancaria. NovuChat no ve su cuenta ni confirma
        pagos: la confirmación la da el banco, y cuando llega, esta pantalla lo muestra.
        {consultado
          ? ' Lo que ve recién se consultó al banco.'
          : ' Todavía no se pudo consultar al banco; lo que ve es lo último registrado.'}
      </p>

      <button type="button" className="btn btn-secondary" disabled={trabajando} onClick={onConsultar}>
        {trabajando ? 'Consultando…' : 'Ya pagué: consultar al banco'}
      </button>{' '}
      <button type="button" className="btn btn-secondary" disabled={trabajando} onClick={onAnular}>
        Cancelar este cobro
      </button>
    </>
  );
}

/**
 * El mensaje del servidor, si lo hay. Las Functions del prepago escriben
 * mensajes para el comercio, no para el registro: repetirlos es mejor que
 * taparlos con «ocurrió un error».
 */
function mensajeDeError(e: unknown, respaldo: string): string {
  const mensaje = (e as FunctionsError | undefined)?.message;
  return typeof mensaje === 'string' && mensaje.trim() !== '' && !/^internal$/i.test(mensaje)
    ? mensaje : respaldo;
}
