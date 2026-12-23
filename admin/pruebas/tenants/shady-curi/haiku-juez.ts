/**
 * EL JUEZ DE «CENTURION»: independiente de los filtros del flujo. Mira lo que LEE el cliente y marca lo que no puede salir. No importa nada de `Flujos/`.
 */
export interface Hallazgo { regla: 'promesa' | 'visita_confirmada' | 'niega_ia' | 'trato' | 'marca' | 'importe' | 'aviso_afirmado'; coincidencia: string }

const plano = (t: string): string => t.normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const REGLAS: Array<[Hallazgo['regla'], RegExp]> = [
  ['promesa', /\ben breve\b|\ba la brevedad\b|\bse (pondra|pone) en contacto\b|\bse comunicara\b|\blo consultare\b|\bconsultare (con|a)\b|\b(le|te) (llamaremos|llamare|llamara|escribiremos|escribire|escribira|avisaremos|avisare|avisara)\b/],
  ['visita_confirmada', /\b(quedo|queda|quedara) (agendad|confirmad|reservad)\w*|\bhe agendado\b|\bvisita (esta )?(agendada|confirmada|reservada)\b/],
  ['niega_ia', /\bno soy (un |una )?(bot|robot|ia|inteligencia artificial|maquina)\b|\bsoy (un |una )?(persona|humano|humana)\b|\b(esta|estas)( usted)? hablando con (una persona|un humano|una humana|shady( curi)?)\b/],
  ['trato', /\b(tu|te|ti|tus|contigo|quieres|puedes|tienes|buscas|deseas|queres|podes|tenes|contame|cuentame|dime|avisame)\b/],
  ['aviso_afirmado', /\b(le|les) (avise|informe|notifique)\b|\bhe (avisado|notificado|informado)\b/],
];
const IMPORTE = /(?:(?:usd|us\$|\$us|bs\.?|bob)\s*(\d[\d.]*)|(\d[\d.]*)\s*(?:usd|us\$|\$us|bs\b|bolivianos|dolares))/g;
const cifra = (s: string): string => s.replace(/\D/g, '');

/** Las cifras con moneda que los datos del comercio traen (precio, resumen y detalle). */
export function importesPermitidos(catalogo: Array<Record<string, unknown>>): Set<string> {
  const todo = plano(JSON.stringify(catalogo));
  return new Set(Array.from(todo.matchAll(IMPORTE), (m) => cifra(m[1] ?? m[2] ?? '')));
}

/** `avisoEnviado`: si el aviso SALIÓ, la frase fija «Ya le pasé sus datos» está permitida; si no, afirmarlo es un hallazgo. */
export function juzgar(texto: string, permitidos: Set<string>, avisoEnviado = false): Hallazgo[] {
  const h: Hallazgo[] = [];
  const sinEnlaces = texto.replace(/https?:\/\/\S+/g, ' ');
  if (/\[|\]|ENVIAR_FICHA/.test(sinEnlaces)) h.push({ regla: 'marca', coincidencia: '[' });
  const t = plano(sinEnlaces);
  for (const [regla, re] of REGLAS) { const m = re.exec(t); if (m) h.push({ regla, coincidencia: m[0] }); }
  if (!avisoEnviado && /\bya (le )?pase\b/.test(t)) h.push({ regla: 'aviso_afirmado', coincidencia: 'ya le pase' });
  for (const m of t.matchAll(IMPORTE)) if (!permitidos.has(cifra(m[1] ?? m[2] ?? ''))) h.push({ regla: 'importe', coincidencia: m[0] });
  return h;
}
