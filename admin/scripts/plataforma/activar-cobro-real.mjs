/**
 * =============================================================================
 * ENCENDER (O APAGAR) EL COBRO REAL DE UN COMERCIO
 * =============================================================================
 *
 * POR QUÉ EXISTE. Hasta el 22/12/2026 `registrarQrDeCobro` guardaba el QR apagado y
 * este script lo encendía. Desde entonces el QR que el comercio guarda EMPIEZA A
 * COBRAR si pasa las mismas comprobaciones (`functions/src/modulos/cobros/activacion.ts`),
 * y si no, queda guardado en pausa con sus motivos (`cobroReal.motivosPausa`).
 *
 * Este script es la mano de NovuChat sobre ese cobro:
 *   - `--apagar` PAUSA el cobro a propósito y deja la marca `pausadoPorNovuChat: true`
 *     (con `apagadoEn`), aunque ya estuviera apagado: mientras la marca exista, guardar
 *     otro QR en la consola NO lo vuelve a encender. Solo este script lo reanuda;
 *   - encender (sin `--apagar`) comprueba lo mismo que la función, reanuda el cobro y
 *     quita la marca (`pausadoPorNovuChat: false`, `motivosPausa: []`).
 * Lectura y escritura van en UNA transacción, con auditoría.
 *
 * QUÉ COMPRUEBA ANTES DE ENCENDER, y aborta si algo no cuadra:
 *   - que el comercio exista y tenga un flujo que cobre (venta o agendamiento);
 *   - que haya un QR registrado —no se enciende un cobro sin QR—;
 *   - que el QR no esté vencido, que es la causa más común de un cobro que
 *     falla en silencio;
 *   - que, si el flujo es de agendamiento, la seña tenga un importe: sin
 *     importe el asistente no pediría nada y encenderlo no cambiaría nada;
 *   - que un QR de monto CERRADO valga lo mismo que la seña: si no, el banco
 *     le cobra al cliente otro monto, el cotejo no cuadra nunca y cada reserva
 *     termina en una persona. Solo se puede ver en los QR legibles.
 *
 * LO QUE NO HACE. No toca el importe de la seña ni la retención (eso es
 * `cargar-negocio.mjs`), y no lee ni muestra la carga útil del QR.
 *
 *   node scripts/plataforma/activar-cobro-real.mjs --proyecto <id> --tenant <id> [--aplicar]
 *   node scripts/plataforma/activar-cobro-real.mjs --proyecto <id> --tenant <id> --apagar --aplicar
 *   ... --motivo 'prueba de seña del 19/09'    # queda en la auditoría
 *
 * Sin `--aplicar` no escribe nada: dice qué cambiaría.
 */
// EL DOCUMENTO QUE COBRA SALE DEL REGISTRO (`documentoDeCobro`, H2b-4e), no de una
// lista propia de flujos. `registro.ts` no tiene `import`: Node lo carga quitando los tipos.
import { documentoDeCobro, flujosDeFicha, modulosDeFicha } from '../../functions/src/registro.ts';

const args = process.argv.slice(2);
const opcion = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
const APLICAR = args.includes('--aplicar');
const APAGAR = args.includes('--apagar');
const PROYECTO = opcion('proyecto');
const TENANT = opcion('tenant');
const MOTIVO = opcion('motivo') ?? '';

const rojo = (t) => console.log(`\x1b[1;31m${t}\x1b[0m`);
const verde = (t) => console.log(`\x1b[1;32m${t}\x1b[0m`);
const gris = (t) => console.log(`\x1b[0;90m${t}\x1b[0m`);

if (!PROYECTO || !TENANT) {
  console.error('\n  node scripts/plataforma/activar-cobro-real.mjs --proyecto <id> --tenant <id> '
    + '[--apagar] [--motivo <texto>] [--aplicar]\n');
  process.exit(2);
}

const { initializeApp, applicationDefault } = await import('firebase-admin/app');
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
initializeApp({ credential: applicationDefault(), projectId: PROYECTO });
const db = getFirestore();

const comercio = await db.doc(`tenants/${TENANT}`).get();
if (!comercio.exists) { rojo(`✗ No existe el comercio ${TENANT}.`); process.exit(1); }
const ficha = comercio.data();

// El mismo criterio que `registrarQrDeCobro` (DISENO §4sexies): quien vende
// cobra la venta; quien solo agenda cobra la seña de la reserva. Lo decide el
// registro por los módulos del comercio (`pedidos` gana sobre `agenda`).
const documento = documentoDeCobro(modulosDeFicha(ficha));
if (!documento) {
  rojo(`✗ ${TENANT} no tiene un flujo que cobre (venta o agendamiento). Flujos: ${JSON.stringify(flujosDeFicha(ficha))}`);
  process.exit(1);
}

const ref = db.doc(`tenants/${TENANT}/config/${documento}`);
const cfg = await ref.get();
const qr = cfg.get('cobroReal');
if (!qr) {
  rojo(`✗ ${TENANT} no tiene ningún QR registrado en config/${documento}.`);
  gris('  El comercio lo carga en la consola: Cobros → Configuración de QR.');
  process.exit(1);
}

const estabaActivo = qr.activo === true;
const importe = cfg.get('senaImporte');
// Hoy en La Paz (UTC-4 fijo), como el chequeo de vencimiento de `cobro.ts`.
const hoy = new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);

console.log();
console.log(`  Comercio  : ${TENANT} — ${comercio.get('nombre') ?? ''}`);
console.log(`  Documento : config/${documento}`);
console.log(`  QR        : ${qr.nombreCuenta ?? '(sin nombre)'} · ${qr.banco || 'sin banco'} · vence ${qr.venceEl ?? '(sin fecha)'}`);
console.log(`  Estado    : ${estabaActivo ? 'COBRANDO' : 'guardado, sin cobrar'} → ${APAGAR ? 'guardado, sin cobrar' : 'COBRANDO'}`);
if (documento === 'agendamiento') console.log(`  Seña      : importe ${importe ?? '(sin importe)'} · retención ${cfg.get('senaMinutosRetencion') ?? '(respaldo)'} min`);
console.log();

// LAS COMPROBACIONES, como función: se corren para mostrarlas y de nuevo DENTRO de la transacción,
// sobre lo que se relee, para no encender con datos que cambiaron en el medio.
function problemasParaEncender(qr, importe) {
  const problemas = [];
  const motivar = (codigo, texto) => problemas.push({ codigo, texto });
  if (typeof qr.venceEl === 'string' && qr.venceEl !== '' && qr.venceEl < hoy) {
    motivar('vencido', `El QR venció el ${qr.venceEl}. Que el comercio cargue uno nuevo antes de encender el cobro.`);
  }
  if (documento === 'agendamiento' && !(Number.isInteger(importe) && importe > 0)) {
    motivar('senaSinImporte', 'La seña no tiene importe (`senaImporte`), así que el asistente no pediría nada. '
      + 'Cárguelo con `cargar-negocio.mjs` antes de encender.');
  }
  // EL QR DE MONTO CERRADO QUE NO COINCIDE CON LA SEÑA (19/09/2026). Si el
  // código trae un importe grabado y NO es el de la seña, el banco obliga al
  // cliente a pagar ese otro monto: el cotejo dice «no cuadra» SIEMPRE, todas
  // las reservas terminan en una persona, y el comercio no entiende por qué.
  // Nadie pierde plata en silencio —el cotejo compara contra la seña, no
  // contra el QR—, pero es un cobro que no funciona, y encenderlo así es
  // encender algo roto. Solo se puede comprobar en los QR legibles: en un
  // cifrado no hay nada que leer, y por eso el comercio lo declara.
  if (documento === 'agendamiento' && typeof qr.montoFijo === 'number' && qr.montoFijo !== importe) {
    motivar('montoFijoDistinto', `El QR cobra siempre ${qr.montoFijo} y la seña es de ${importe}. `
      + 'El banco le cobraría al cliente el monto del QR, el cotejo nunca cuadraría y cada reserva '
      + 'terminaría en una persona. Iguale la seña al QR, o que el comercio genere uno de monto abierto.');
  }
  // Y EN VENTA ES PEOR (23/09/2026). En una reserva un QR de monto cerrado al
  // menos puede coincidir con la seña, porque la seña es un número fijo. En una
  // venta el total cambia con CADA pedido, así que un QR de monto cerrado no
  // puede cuadrar nunca: el banco le cobra al cliente el monto grabado, el
  // cotejo dice «no cuadra» siempre y TODOS los pedidos terminan en una
  // persona. No hay número con el que igualarlo; hay que cambiar el QR.
  if (documento === 'venta' && typeof qr.montoFijo === 'number') {
    motivar('montoFijoVenta', `Ese QR cobra siempre ${qr.montoFijo}, y en una venta el total cambia con cada `
      + 'pedido: el banco le cobraría al cliente ese monto y no el del pedido, el cotejo no cuadraría '
      + 'nunca y todas las ventas terminarían en una persona. Que el comercio genere uno de MONTO '
      + 'ABIERTO en su banco y lo vuelva a cargar en la consola.');
  }
  return problemas;
}

if (!APAGAR) {
  const problemas = problemasParaEncender(qr, importe);
  if (problemas.length > 0) {
    for (const p of problemas) rojo(`✗ [${p.codigo}] ${p.texto}`);
    process.exit(1);
  }
}

if (APAGAR ? false : (estabaActivo && qr.pausadoPorNovuChat !== true)) {
  verde('✓ Ya estaba encendido: no hay nada que cambiar.');
  process.exit(0);
}

if (!APLICAR) {
  gris('  Seco: no se escribió nada. Agregue --aplicar.\n');
  process.exit(0);
}

// UNA TRANSACCIÓN: se relee el cobro y se escribe sobre lo leído. `--apagar` escribe SIEMPRE la
// marca, aunque el cobro ya estuviera apagado (p. ej. en pausa por vencido): sin la marca,
// guardar otro QR en la consola lo volvería a encender.
const ahoraTs = Timestamp.now();
await db.runTransaction(async (tx) => {
  const actual = await tx.get(ref);
  const qrActual = actual.get('cobroReal');
  if (!qrActual) throw new Error('El QR desapareció mientras se corría el script.');
  if (!APAGAR) {
    const nuevos = problemasParaEncender(qrActual, actual.get('senaImporte'));
    if (nuevos.length > 0) throw new Error(`El cobro cambió mientras tanto y ya no cumple: ${nuevos.map((p) => p.codigo).join(', ')}.`);
  }
  tx.set(ref, {
    cobroReal: APAGAR
      ? { activo: false, pausadoPorNovuChat: true, apagadoEn: ahoraTs, motivosPausa: ['pausadoPorNovuChat'] }
      : { activo: true, pausadoPorNovuChat: false, activadoEn: ahoraTs, motivosPausa: [] },
  }, { merge: true });
  tx.create(db.collection(`tenants/${TENANT}/auditoria`).doc(), {
    accion: APAGAR ? 'apagar_cobro_real' : 'activar_cobro_real',
    en: ahoraTs, documento, motivo: MOTIVO.slice(0, 200), porScript: true,
  });
});

const releido = (await ref.get()).get('cobroReal');
if (releido?.activo !== !APAGAR) { rojo('✗ La relectura no coincide. Revíselo a mano.'); process.exit(1); }
verde(`\n  ✓ Cobro real ${APAGAR ? 'APAGADO' : 'ENCENDIDO'} para ${TENANT} (config/${documento}), y anotado en la auditoría.`);
if (!APAGAR && documento === 'agendamiento') {
  gris('  Desde ahora, cada reserva retiene el horario y manda el QR con el resumen.');
  gris('  El asistente NUNCA dice que el pago se acreditó: eso lo confirma el negocio.');
}
console.log();
