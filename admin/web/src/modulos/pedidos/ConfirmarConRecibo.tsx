import { TextoSeguro } from '../../central/componentes/TextoSeguro';
import {
  FORMAS_DE_PAGO, montoEnCentavos, TEXTO_NO_PRUEBA_EL_PAGO, TEXTO_SOLO_PRODUCTOS, totalDeProductos, type EstadoDeVenta, type VentaParecida,
} from './recibo';

/**
 * «Confirmar» con recibo. No guarda nada propio: el estado de las preguntas vive en `Pedidos()` (la fila se vuelve a
 * dibujar cuando el pedido pasa por «Confirmando…») y cada pedido tiene el suyo.
 */
export function ConfirmarConRecibo({ pedidoId, items, moneda, estado, alCambiar, alConfirmar }: {
  pedidoId: string; items: unknown; moneda: unknown; estado: EstadoDeVenta;
  alCambiar: (siguiente: EstadoDeVenta) => void; alConfirmar: (con: EstadoDeVenta) => void;
}) {
  const total = totalDeProductos(items);
  const { pregunta, lista, enviando } = estado;
  return (
    <div className="pedido-recibo">
      <p className="ayuda">{TEXTO_SOLO_PRODUCTOS}{total !== null && <> Total de productos: {montoEnCentavos(total, moneda)}.</>}</p>
      <p className="ayuda">{TEXTO_NO_PRUEBA_EL_PAGO}</p>
      <fieldset disabled={enviando}>
        <legend>Forma de pago</legend>
        {FORMAS_DE_PAGO.map((f) => (
          <label key={f.valor}>
            <input type="radio" name={`forma-de-pago-${pedidoId}`} value={f.valor} checked={estado.formaPago === f.valor}
              onChange={() => alCambiar({ ...estado, formaPago: f.valor })} />
            {' '}{f.rotulo}{' '}
          </label>
        ))}
      </fieldset>
      {estado.mensaje && <p role="alert" className="pedido-nota"><TextoSeguro valor={estado.mensaje} maxLargo={300} /></p>}

      {pregunta === 'parecidas' && lista && (
        <div>
          <p>Ventas de caja parecidas: se muestran {lista.candidatas.length} de {lista.total}. Al unir, vale la forma de pago del recibo de caja.</p>
          <ul>
            {lista.candidatas.map((v) => (
              <li key={v.ventaId}>
                <Candidata v={v} />
                <button type="button" className="btn btn-secondary" disabled={enviando || estado.formaPago === null}
                  onClick={() => alConfirmar({ ...estado, parecidas: { unirA: v.ventaId } })}>
                  Unir a esta venta
                </button>
              </li>
            ))}
          </ul>
          <div className="acciones">
            <button type="button" className="btn btn-primary" disabled={enviando || estado.formaPago === null}
              onClick={() => alConfirmar({ ...estado, parecidas: { ninguna: true, vistasHasta: lista.vistasHasta } })}>
              Ninguna es esta compra
            </button>
          </div>
        </div>
      )}

      {pregunta === 'precio' && (
        <div>
          <ul>
            {estado.lineas.map((l) => (
              <li key={l.productoId}>
                <TextoSeguro valor={l.nombre} maxLargo={80} />
                {' · '}precio del pedido: {montoEnCentavos(l.enviadoCentavos, moneda)}
                {' · '}{l.listaCentavos === null ? 'sin precio de lista' : `precio de lista: ${montoEnCentavos(l.listaCentavos, moneda)}`}
              </li>
            ))}
          </ul>
          <div className="acciones">
            <button type="button" className="btn btn-primary" disabled={enviando || estado.formaPago === null}
              onClick={() => alConfirmar({ ...estado, preciosAceptados: true })}>
              Aceptar estos precios y confirmar
            </button>
            <button type="button" className="btn btn-secondary" disabled={enviando}
              onClick={() => alCambiar({ ...estado, pregunta: null, lineas: [], mensaje: null })}>
              No confirmar
            </button>
          </div>
        </div>
      )}

      {pregunta === null && !estado.definitivo && (
        <div className="acciones">
          <button type="button" className="btn btn-primary" disabled={enviando || estado.formaPago === null}
            onClick={() => alConfirmar(estado)}>
            {enviando ? 'Confirmando…' : 'Confirmar'}
          </button>
        </div>
      )}
    </div>
  );
}

function Candidata({ v }: { v: VentaParecida }) {
  const fecha = new Date(v.fecha);
  return (
    <p>
      Recibo <TextoSeguro valor={String(v.numero)} maxLargo={40} />
      {' · '}{Number.isNaN(fecha.getTime()) ? <TextoSeguro valor={v.fecha} maxLargo={40} /> : fecha.toLocaleString('es-BO')}
      {' · '}{montoEnCentavos(v.totalCentavos, v.moneda)}
      {v.exacta && ' · mismos productos y cantidades'}
      {v.mismoTelefono && ' · mismo teléfono'}
      <br />
      <TextoSeguro valor={v.items.map((i) => `${i.cantidad}× ${i.nombre}`).join(' · ')} maxLargo={900} />
      {v.totalItems > v.items.length && ` · y ${v.totalItems - v.items.length} más`}
    </p>
  );
}
