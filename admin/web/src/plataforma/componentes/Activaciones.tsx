import { ROTULO_ESTADO, activacionesDeFicha } from '../lib/activaciones';

/**
 * QUÉ ESTÁ ENCENDIDO EN ESTE COMERCIO (Plataforma), de SOLO LECTURA: no hay botones ni escribe nada. Dibuja lo que
 * decide `lib/activaciones.ts` sobre la ficha que la página ya leyó. Vive dentro de la cuenta de un negocio, que solo
 * ve el propietario de NovuChat.
 */
export function Activaciones({ ficha }: { ficha: Record<string, unknown> | null | undefined }) {
  return (
    <section>
      <h3>Activaciones</h3>
      <p className="ayuda">
        Solo para consultar. Para encender o apagar algo, se pide a NovuChat y se hace con respaldo y aprobación.
      </p>
      {ficha?.['estado'] !== 'activo' && (
        <p className="situacion alerta">El negocio no está activo: lo que figura encendido no está operando.</p>
      )}
      {activacionesDeFicha(ficha).map((grupo) => (
        <div key={grupo.id}>
          <h4 id={`activaciones-${grupo.id}`}>{grupo.titulo}</h4>
          <table className="table" aria-labelledby={`activaciones-${grupo.id}`}>
            <thead><tr><th scope="col">Función</th><th scope="col">Estado</th><th scope="col">Detalle</th></tr></thead>
            <tbody>
              {grupo.filas.map((f) => (
                <tr key={f.id}>
                  <th scope="row">{f.titulo}</th>
                  <td>{f.estado === 'apagado' ? ROTULO_ESTADO[f.estado] : <strong>{ROTULO_ESTADO[f.estado]}</strong>}</td>
                  <td>{f.detalle ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}
