// SUBIDA DE MEDIOS, paso 1: ¿lo recibido se puede mandar al relé?
//
// Pieza común: un PDF llega por el webhook y este nodo lo deja listo para la
// subida de medios del relé. El número sale SIEMPRE de `Config base`,
// nunca del pedido: quien tenga la ruta y la clave no puede elegir por qué línea sube.
// El relé vuelve a comprobar tipo, firma y tamaño; aquí solo se corta lo evidente.
//
// El tamaño se toma del `Content-Length` del pedido (no se abre el binario).
const MAXIMO = 16 * 1024 * 1024;
const entrada = $('Recibir PDF').first();
const cabeceras = entrada.json.headers || {};
const binario = (entrada.binary || {}).data;
const numero = String($('Config base').first().json.phoneNumberId || '');

const rechazar = (estado, codigo) => [{ json: { valido: false, estado, cuerpo: { error: { codigo } } } }];

if (!/^[0-9]{1,20}$/.test(numero)) return rechazar(500, 'CONFIG_SIN_NUMERO');
if (String(cabeceras['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/pdf') return rechazar(415, 'TIPO_NO_ADMITIDO');
const largo = String(cabeceras['content-length'] || '');
if (!/^[0-9]{1,15}$/.test(largo)) return rechazar(411, 'SIN_CONTENT_LENGTH');
if (Number(largo) === 0 || !binario) return rechazar(400, 'CUERPO_VACIO');
if (Number(largo) > MAXIMO) return rechazar(413, 'DEMASIADO_GRANDE');
const idempotencia = String(cabeceras['idempotency-key'] || '');
if (!/^[A-Za-z0-9_.:-]{16,128}$/.test(idempotencia)) return rechazar(400, 'IDEMPOTENCY_KEY_INVALIDA');

return [{
  json: { valido: true, idempotencia },
  binary: { data: { ...binario, mimeType: 'application/pdf', fileName: 'documento.pdf' } },
}];
