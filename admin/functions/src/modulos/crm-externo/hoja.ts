/**
 * CRM EXTERNO: la lectura de la hoja. Suplanta a la cuenta `crm-<tenant>` (la misma que usa n8n y los editores) con
 * el alcance `spreadsheets.readonly`, así que no puede escribir. Ningún error lleva el id de la hoja ni un valor.
 */
const IAM = 'https://iamcredentials.googleapis.com/v1';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
export const ALCANCE_LECTURA = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const TIEMPO_GOOGLE_MS = 10_000;

export class ErrorDeHoja extends Error {
  constructor(public readonly codigo: string) { super(codigo); this.name = 'ErrorDeHoja'; }
}

export type Bloques = unknown[][][];
export type LectorDeHoja = (archivoId: string, rangos: string[]) => Promise<Bloques>;

export function crearLectorDeHoja(o: {
  cuentaServicio: string; tokenDeLaFunction: () => Promise<string>; fetch?: typeof fetch;
}): LectorDeHoja {
  const pedir = o.fetch ?? fetch;
  let token: string | null = null;

  async function json(url: string, init: RequestInit, paso: string): Promise<Record<string, unknown>> {
    let r: Response;
    try {
      r = await pedir(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(TIEMPO_GOOGLE_MS) });
      if (!r.ok) throw new ErrorDeHoja(`${paso}_${r.status}`);
      return (await r.json()) as Record<string, unknown>;
    } catch (e) {
      if (e instanceof ErrorDeHoja) throw e;
      throw new ErrorDeHoja(`${paso}_sin_respuesta`);
    }
  }

  return async (archivoId, rangos) => {
    if (token === null) {
      let propio: string;
      try { propio = await o.tokenDeLaFunction(); } catch { throw new ErrorDeHoja('token_sin_respuesta'); }
      const c = await json(`${IAM}/projects/-/serviceAccounts/${encodeURIComponent(o.cuentaServicio)}:generateAccessToken`, {
        method: 'POST',
        headers: { authorization: `Bearer ${propio}`, 'content-type': 'application/json' },
        body: JSON.stringify({ scope: [ALCANCE_LECTURA] }),
      }, 'token');
      if (typeof c['accessToken'] !== 'string' || c['accessToken'] === '') throw new ErrorDeHoja('token_vacio');
      token = c['accessToken'];
    }
    const q = new URLSearchParams({ majorDimension: 'ROWS', valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING' });
    for (const r of rangos) q.append('ranges', r);
    const c = await json(`${SHEETS}/${encodeURIComponent(archivoId)}/values:batchGet?${q.toString()}`,
      { method: 'GET', headers: { authorization: `Bearer ${token}` } }, 'hoja');
    const lista = c['valueRanges'];
    if (!Array.isArray(lista) || lista.length !== rangos.length) throw new ErrorDeHoja('hoja_respuesta');
    return lista.map((v) => {
      const filas = (v as { values?: unknown }).values;
      return Array.isArray(filas) ? filas.map((f) => (Array.isArray(f) ? f as unknown[] : [])) : [];
    });
  };
}
