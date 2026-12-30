import { useEffect, useRef } from 'react';
import { sanearTexto, TextoSeguro } from '../../central/componentes/TextoSeguro';
import {
  FORMAS_DE_PAGO, montoEnCentavos, TEXTO_NO_PRUEBA_EL_PAGO, TEXTO_SOLO_PRODUCTOS, textoDeLaDecision, totalDeProductos,
  type EstadoDeVenta, type VentaParecida,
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
  const { pregunta, lista, enviando, lineas } = estado;
  // El foco va a la pregunta cuando aparece (o cambia): quien usa teclado o lector de pantalla se entera.
  const zona = useRef<HTMLDivElement>(null);
  useEffect(() => { if (pregunta !== null) zona.current?.focus(); }, [pregunta, lista, lineas]);
  const decision = pregunta === 'parecidas' ? null : textoDeLaDecision(estado);
  const sinForma = estado.formaPago === null;
  const motivo = `falta-forma-de-pago-${pedidoId}`;
  const describe = sinForma ? motivo : undefined;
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
      {sinForma && <p id={motivo} className="ayuda">Elija una forma de pago para confirmar.</p>}
      {decision && (
        <p>
          <TextoSeguro valor={decision} maxLargo={120} />{' '}
          <button type="button" className="btn btn-secondary" disabled={enviando}
            onClick={() => alCambiar({ ...estado, parecidas: null, pregunta: 'parecidas', lineas: [], mensaje: null })}>
            Cambiar
          </button>
        </p>
      )}

      {pregunta === 'parecidas' && lista && (
        <div ref={zona} tabIndex={-1} role="group" aria-label="Ventas de caja parecidas">
          <p>Ventas de caja parecidas: se muestran {lista.candidatas.length} de {lista.total}. Al unir, vale la forma de pago del recibo de caja.</p>
          <ul>
            {lista.candidatas.map((v) => (
              <li key={v.ventaId}>
                <Candidata v={v} />
                {!v.sinUnir && (
                  <button type="button" className="btn btn-secondary" disabled={enviando || sinForma} aria-describedby={describe}
                    aria-label={`Unir a esta venta: recibo ${sanearTexto(String(v.numero), 40)}`}
                    onClick={() => alConfirmar({ ...estado, parecidas: { unirA: v.ventaId } })}>
                    Unir a esta venta
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="acciones">
            <button type="button" className="btn btn-primary" disabled={enviando || sinForma} aria-describedby={describe}
              onClick={() => alConfirmar({ ...estado, parecidas: { ninguna: true, vistasHasta: lista.vistasHasta } })}>
              Ninguna es esta compra
            </button>
          </div>
        </div>
      )}

      {pregunta === 'precio' && (
        <div ref={zona} tabIndex={-1} role="group" aria-label="Precios distintos a los de lista">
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
            <button type="button" className="btn btn-primary" disabled={enviando || sinForma} aria-describedby={describe}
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
          <button type="button" className="btn btn-primary" disabled={enviando || sinForma} aria-describedby={describe}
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
