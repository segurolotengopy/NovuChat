import { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import { auth, funciones } from '../../core/lib/firebase';
import {
  CALLABLE_REINICIO, TIEMPO_DE_ESPERA_REINICIO_MS, armarConfirmacion, faltaConfirmar, hayAlgoParaBorrar, leerResultado, leerVerificacion,
  limpiarTelefono, lineasDeResumen, pedidoVerificar, pideVolverAEntrar, telefonoValido, textoDeError, textoDeVeredicto, ultimos4,
  verificacionVigente, type ResultadoReinicio, type Verificacion,
} from '../lib/reinicio';

/**
 * REINICIAR UN TELÉFONO DE ESTE COMERCIO (Andres, 10/12/2026). Solo el propietario; el servidor lo exige (`reiniciarTelefono`).
 *
 * Tres tiempos: 1) se escribe el teléfono y se verifica (solo lectura); 2) se muestra lo que se borraría, con conteos y banderas, nunca
 * el teléfono completo ni ids; 3) se escriben los últimos 4 dígitos y el identificador del comercio, y recién entonces «Reiniciar».
 * La verificación vale 5 minutos y se usa una sola vez. El respaldo lo restaura el script, a mano; la pantalla no lo ofrece.
 *
 * El teléfono completo vive solo en la memoria del componente (para armar el pedido) y no se vuelve a mostrar después de verificar.
 */
export function ReiniciarTelefono({ tenantId }: { tenantId: string }) {
  const [tel, setTel] = useState('');
  const [ver, setVer] = useState<(Verificacion & { tel: string }) | null>(null);
  const [ult4, setUlt4] = useState('');
  const [idEscrito, setIdEscrito] = useState('');
  const [resultado, setResultado] = useState<ResultadoReinicio | null>(null);
  const [ocupado, setOcupado] = useState<'verificando' | 'reiniciando' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pideEntrar, setPideEntrar] = useState(false);

  const telLimpio = limpiarTelefono(tel);
  const llamar = httpsCallable(funciones, CALLABLE_REINICIO, { timeout: TIEMPO_DE_ESPERA_REINICIO_MS });

  const olvidar = () => { setVer(null); setUlt4(''); setIdEscrito(''); };

  const verificar = async () => {
    if (!telefonoValido(telLimpio)) { setError('Revise el teléfono: solo dígitos, con el código de país (por ejemplo 591…).'); return; }
    setOcupado('verificando'); setError(null); setResultado(null); setPideEntrar(false); olvidar();
    try {
      const r = leerVerificacion((await llamar(pedidoVerificar(tenantId, telLimpio))).data);
      if (!r) throw new Error('El servidor devolvió una respuesta que no se pudo leer.');
      setVer({ ...r, tel: telLimpio });
      setTel('');
    } catch (e) {
      setPideEntrar(pideVolverAEntrar(e));
      setError(textoDeError(e));
    } finally { setOcupado(null); }
  };

  const reiniciar = async () => {
    if (!ver) return;
    const pedido = armarConfirmacion({ tenantId, tel: ver.tel, token: ver.token }, ult4, idEscrito);
    if (!pedido) { setError('La confirmación no coincide: escriba los últimos 4 dígitos del teléfono y el identificador del comercio.'); return; }
    if (!verificacionVigente(ver.expira, Date.now())) { setError('La verificación venció (vale 5 minutos): verifique el teléfono de nuevo.'); olvidar(); return; }
    setOcupado('reiniciando'); setError(null); setPideEntrar(false);
    try {
      const r = leerResultado((await llamar(pedido)).data);
      if (!r) throw new Error('El servidor devolvió una respuesta que no se pudo leer. Verifique el teléfono de nuevo.');
      setResultado(r);
      olvidar(); // la verificación es de un solo uso: para otro intento hay que verificar de nuevo
    } catch (e) {
      setPideEntrar(pideVolverAEntrar(e));
      setError(textoDeError(e));
    } finally { setOcupado(null); }
  };

  const volverAEntrar = async () => {
    if (!auth.currentUser) return;
    try {
      const proveedor = new GoogleAuthProvider();
      proveedor.setCustomParameters({ prompt: 'select_account' });
      await reauthenticateWithPopup(auth.currentUser, proveedor);
      setPideEntrar(false); setError(null);
    } catch (e) { setError(textoDeError(e, 'No se pudo volver a iniciar sesión.')); }
  };

  const falta = ver ? faltaConfirmar({ tenantId, tel: ver.tel }, ult4, idEscrito) : [];
  const texto = resultado ? textoDeVeredicto(resultado.veredicto) : null;
  const espera = ocupado !== null;

  return (
    <section aria-labelledby="reinicio-titulo">
      <h3 id="reinicio-titulo">Reiniciar un teléfono</h3>
      <p className="ayuda">
        Deja a un teléfono de este comercio como cliente nuevo: sus sesiones, el cobro pendiente, la atención y la memoria en el flujo.
        Primero se verifica (no se cambia nada) y después se confirma.
      </p>

      <label htmlFor="reinicio-tel">Teléfono, con código de país</label>
      <input id="reinicio-tel" type="tel" inputMode="numeric" autoComplete="off" value={tel} disabled={espera}
        onChange={(e) => setTel(e.target.value)} placeholder="Por ejemplo: 591…" />
      <p>
        <button type="button" className="btn btn-secondary" disabled={espera || telLimpio === ''} onClick={() => void verificar()}>
          {ocupado === 'verificando' ? 'Verificando…' : 'Verificar'}
        </button>
      </p>

      {espera && <p role="status" className="ayuda">{ocupado === 'verificando' ? 'Verificando el teléfono…' : 'Reiniciando: puede tardar unos minutos. No cierre esta pantalla.'}</p>}
      {error && <p role="alert">{error}</p>}
      {pideEntrar && (
        <p><button type="button" className="btn btn-primary" disabled={espera} onClick={() => void volverAEntrar()}>Volver a entrar con Google</button></p>
      )}

      {ver && (
        <div>
          <p>Teléfono terminado en <strong>{ultimos4(ver.tel)}</strong>. Esto es lo que se limpiaría:</p>
          <ul>{lineasDeResumen(ver.resumen).map((l) => <li key={l}>{l}</li>)}</ul>
          {!hayAlgoParaBorrar(ver.resumen) && <p className="ayuda">No hay nada que limpiar en este teléfono.</p>}
          <p className="ayuda">La verificación vale 5 minutos y se usa una sola vez.</p>
          <label htmlFor="reinicio-ult4">Para confirmar, escriba los últimos 4 dígitos del teléfono</label>
          <input id="reinicio-ult4" type="text" inputMode="numeric" autoComplete="off" maxLength={4} value={ult4} disabled={espera}
            onChange={(e) => setUlt4(e.target.value)} />
          <label htmlFor="reinicio-id">y el identificador del comercio (<code>{tenantId}</code>)</label>
          <input id="reinicio-id" type="text" autoComplete="off" maxLength={60} value={idEscrito} disabled={espera}
            onChange={(e) => setIdEscrito(e.target.value)} />
          {falta.length > 0 && <p className="ayuda">Falta escribir: {falta.join(' y ')}.</p>}
          <p>
            <button type="button" className="btn btn-peligro" disabled={espera || falta.length > 0} onClick={() => void reiniciar()}>
              {ocupado === 'reiniciando' ? 'Reiniciando…' : 'Reiniciar'}
            </button>{' '}
            <button type="button" className="btn btn-secondary" disabled={espera} onClick={olvidar}>Cancelar</button>
          </p>
        </div>
      )}

      {resultado && texto && (
        <div role="status" className={texto.tono === 'ok' ? 'situacion ok' : 'situacion alerta'}>
          <p><strong>{texto.titulo}.</strong> {texto.detalle}</p>
          {resultado.avisos.length > 0 && <ul>{resultado.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
          <p className="ayuda">Quedó así:</p>
          <ul>{lineasDeResumen(resultado.despues).map((l) => <li key={l}>{l}</li>)}</ul>
          {texto.volverAVerificar && <p className="ayuda">Escriba el teléfono y pulse «Verificar» para ver el estado actual.</p>}
        </div>
      )}
    </section>
  );
}
