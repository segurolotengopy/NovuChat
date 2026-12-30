// FRANJA DE SOLO DELIVERY (módulo Pedidos; prefijo `frj`, sin dependencias). El dato del comercio `franjasSoloDelivery` («HH:MM-HH:MM», varias con coma; hora de
// La Paz, UTC-4 fijo) dice en qué horas el pedido sale SOLO por delivery. Dentro de una franja, la configuración del turno deja de ofrecer recoger en el local
// (`aceptaRetiroEnLocal: false`) y anota desde qué hora se puede (`recojoDesde`): todo lo que ya respeta las modalidades del comercio la respeta también.
// Sin el dato, fuera de la franja o sin las DOS modalidades activas, devuelve la MISMA configuración: nada cambia. La franja no abre ni cierra el local: eso es `horario`.

// El fin («HH:MM») de la franja que contiene ese instante, o '' si ninguna. El fin no está incluido; un tramo mal escrito se ignora.
function frjHasta(franjas, ahoraMs) {
  if (typeof franjas !== 'string' || typeof ahoraMs !== 'number' || !isFinite(ahoraMs)) return '';
  const local = new Date(ahoraMs - 4 * 3600000);
  const ahora = local.getUTCHours() * 60 + local.getUTCMinutes();
  for (const tramo of franjas.split(',')) {
    const m = /^\s*([01]?\d|2[0-3]):([0-5]\d)\s*-\s*([01]?\d|2[0-3]):([0-5]\d)\s*$/.exec(tramo);
    if (!m) continue;
    if (ahora >= Number(m[1]) * 60 + Number(m[2]) && ahora < Number(m[3]) * 60 + Number(m[4])) return (m[3].length < 2 ? '0' : '') + m[3] + ':' + m[4];
  }
  return '';
}

// La configuración del turno. `turno` es lo que dejó `Interpretar entrada` (su `ahoraMs`).
function frjConfig(cfg, turno) {
  if (!cfg || cfg.panelSinRespuesta === true || cfg.aceptaDelivery === false || cfg.aceptaRetiroEnLocal === false) return cfg;
  const hasta = frjHasta(cfg.franjasSoloDelivery, Number(turno && turno.ahoraMs) || Date.now());
  return hasta ? Object.assign({}, cfg, { aceptaRetiroEnLocal: false, recojoDesde: hasta }) : cfg;
}

// «Puedes recoger en el local desde las 12:00.» para pegar detrás de un texto que habla de las entregas; '' fuera de la franja.
function frjSufijo(cfg) {
  return cfg && cfg.recojoDesde ? ' Puedes recoger en el local desde las ' + cfg.recojoDesde + '.' : '';
}

// La nota de cuando el pedido va por delivery por la franja (el cliente pidió recoger, o no eligió): qué pasa ahora y desde cuándo puede recoger.
function frjFrase(cfg) {
  return cfg && cfg.recojoDesde ? 'Por ahora tu pedido va por delivery; puedes recoger en el local desde las ' + cfg.recojoDesde + '.' : '';
}

// Agrega la nota a las del turno, una sola vez.
function frjAnotar(cfg, notas) {
  const frase = frjFrase(cfg);
  if (frase && notas.indexOf(frase) < 0) notas.push(frase);
}
