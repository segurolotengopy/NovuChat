#!/usr/bin/env node
// =============================================================================
// listar-functions.cjs <lib/index.js> — los nombres de las Cloud Functions que exporta el código compilado, uno por línea.
// =============================================================================
// Lo usa scripts/desplegar-por-tandas.sh para armar las tandas de `firebase deploy --only functions:admin:<id>,…`.
// Mismo criterio que admin/pruebas/frontera/despliegue.test.ts: cada exportación de index es una Function, y una Function
// es lo que trae `__endpoint` (la forma que lee firebase-tools para descubrirla).
//
// FALLA (código 1, con ::error::), antes de que el despliegue escriba nada, si:
//   · una exportación no trae `__endpoint`: un grupo (`exports.grupo = { a, b }`, que firebase-tools despliega como
//     «grupo-a») o un valor suelto; las tandas no sabrían nombrarla y quedaría fuera de todas;
//   · un id no cumple ^[A-Za-z][A-Za-z0-9_]*$: firebase-tools parte el selector de --only por «-» y «.» y lo empareja
//     también como PREFIJO («fn» alcanzaría a «fn-x»), así que un id con esos caracteres podría colarse en otra tanda;
//   · la lista sale vacía.
// Necesita GCLOUD_PROJECT, como firebase-tools al descubrir las Functions (core/opcionesGlobales.ts falla sin ella).
'use strict';

const { resolve } = require('node:path');

const fallar = (motivo) => {
  process.stderr.write(`::error::listar-functions: ${motivo}\n`);
  process.exit(1);
};

if (!process.argv[2]) fallar('uso: listar-functions.cjs <lib/index.js>');
// Lo que el código imprima al cargarse va a stderr: stdout es solo la lista.
console.log = console.info = console.error;
let indice;
try {
  indice = require(resolve(process.argv[2]));
} catch (e) {
  fallar(`no se pudo cargar ${process.argv[2]}: ${e && e.message}`);
}

const nombres = Object.keys(indice).sort();
const noFunctions = nombres.filter((n) => !indice[n] || indice[n].__endpoint === undefined);
if (noFunctions.length) fallar(`exportaciones que no son una Function (¿un grupo?): ${noFunctions.join(', ')}`);
const invalidos = nombres.filter((n) => !/^[A-Za-z][A-Za-z0-9_]*$/.test(n));
if (invalidos.length) fallar(`ids fuera de ^[A-Za-z][A-Za-z0-9_]*$: ${invalidos.join(', ')}`);
if (!nombres.length) fallar('el código no exporta ninguna Function');
process.stdout.write(`${nombres.join('\n')}\n`, () => process.exit(0));
