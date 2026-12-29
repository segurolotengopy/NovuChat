/**
 * LA RED DE PARIDAD DE CASA BERMEJO (etapa E0b de su migración a la nueva arquitectura; meta cerrada en `PARIDAD.md`). Módulo compartido por `paridad.test.ts` (no es una suite).
 * Modelo: `../walisuma/paridad.ts`. Corre el MISMO guion contra dos flujos (ANTES: copia congelada de origin/main al 14/12/2026; AHORA: el JSON versionado) con los mismos dobles y el mismo reloj,
 * sobre el arnés de mundo simulado de esta carpeta (`mundo.ts`), y de cada turno saca una HUELLA canónica y serializable: lo que el cliente recibe (el cuerpo completo enviado a Meta), los avisos
 * al comercio, lo que se reporta a la ingesta, la llamada al modelo, el cotejo y el guardado del comprobante, las escrituras del miniCRM (Google Sheets), las esperas, el fallo, las respuestas del
 * webhook y TODAS las llamadas a dobles del turno (ingesta/eventos, `pedirAliasArs`, `cotejarAliasArs`, catálogo, etc.); y al final del guion, el estado guardado por teléfono (la ficha).
 *
 * NORMALIZACIONES (solo lo que no es determinista por construcción): (1) el orden de las claves de los objetos (`canonico`); (2) los ids de mensaje y de entrega entrantes se fijan por paso
 * (`wamid.PAR…`, `entrega.PAR…`); (3) se descartan las credenciales (cabeceras, autenticación, `Bearer …`, `access_token=…`). Nada más.
 * El modelo simulado de un guion depende del TEXTO del cliente, nunca de un contador compartido entre los dos flujos.
 */
import { normalizarLecturasDelCrm } from '../../modulos/crm/orden-de-lecturas';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Flujo, J } from '../../lib/flujo';
import type { Doble, LlamadaDoble, Mundo, ResultadoTurno } from '../../lib/n8n-de-mentira';
import {
  ANA, ARGENTINO, BETO, CATALOGO, COMPROBANTE, ENTREGA, ENVIO_AR, ENVIO_BO, EXTRANJERO, PID, REC, SUSPENDIDO, CELULAR_AR, CELULAR_BO, crear, entrega, mAudio, mDocumento, mImagen, mLista, mSticker, mTexto, mToque, mUbicacion, modelo,
  catalogoOk, panelConQr, panelOk, panelSinCobro, sembrarEntrega, valorMeta, type Opciones,
} from './mundo';
import { electro } from './catalogo-electro';
import {
  canonico, compararConDetalle, describirDiferencia, type Cotejo, type Diferencia, type DiferenciaDeclarada, type Huella, type ResultadoGuion, type Guion as GuionComun, type Paso as PasoComun,
  type PasoCarrito as PasoCarritoComun, type PasoMensaje as PasoMensajeComun,
} from '../../lib/paridad';

export { canonico, compararConDetalle, describirDiferencia };
export type { Cotejo, Diferencia, DiferenciaDeclarada, Huella, ResultadoGuion };
/** Las opciones del mundo de un guion (todas las de `mundo.ts` menos el flujo, que lo pone `correrGuion`). */
export type OpcionesGuion = Omit<Opciones, 'flujo'> & {
  /** Mueve el reloj a ese instante (ms UTC) antes del turno del paso. */ ahoraMs?: number;
  /** Campos de la ficha de un teléfono ya presentes ANTES del turno (sembrado explícito, como en `no-sabe-recepcion-09-12.test.ts`). */ fichasPrevias?: Record<string, J>;
};
export type PasoMensaje = PasoMensajeComun<OpcionesGuion>;
export type PasoCarrito = PasoCarritoComun<OpcionesGuion>;
export type Paso = PasoComun<OpcionesGuion>;
export type Guion = GuionComun<OpcionesGuion>;

// ------------------------------------------------------------------------------------------------ la tabla de diferencias declaradas
/**
 * Las diferencias INTENCIONALES entre ANTES y AHORA. Hoy: una, el reclamo del nombre del 14/12. Cada diferencia futura es una fila con el guion, el turno (`'*'` = todos; `'final'` = el estado), el `campo` (la ruta de la huella;
 * también vale el prefijo), el `porque` y quién la autorizó (`autorizadoPor`). `compararConDetalle` las descuenta; una prueba falla si una declarada YA NO ocurre, así que la tabla solo puede achicarse.
 */
export const DIFERENCIAS_ANTERIORES: DiferenciaDeclarada[] = [
  // Reclamo de Andres (14/12/2026): el bucle del nombre completo. ANTES, con el CI y el celular ya dados, «Mario luis quispe» volvía a pedir el nombre; AHORA se guarda y sale el resumen
  // (turno 4: ingesta, llamadas y mensajes; y el estado final). Una diferencia, cuatro filas por los cuatro campos que toca; solo este guion, que existe para eso.
  { guion: 'nombre-pedido-sin-bucle-14-12', turno: 4, campo: 'ingesta', porque: 'reclamo, botón de Andres 14/12: el nombre pedido que devuelve el modelo se acepta en minúsculas o con mayúsculas mezcladas sin número en el mismo mensaje', autorizadoPor: 'Andres, botón del 14/12/2026 («Diagnóstico + datos + bucle»)' },
  { guion: 'nombre-pedido-sin-bucle-14-12', turno: 4, campo: 'llamadas', porque: 'reclamo, botón de Andres 14/12: el nombre pedido que devuelve el modelo se acepta en minúsculas o con mayúsculas mezcladas sin número en el mismo mensaje', autorizadoPor: 'Andres, botón del 14/12/2026 («Diagnóstico + datos + bucle»)' },
  { guion: 'nombre-pedido-sin-bucle-14-12', turno: 4, campo: 'mensajes', porque: 'reclamo, botón de Andres 14/12: el nombre pedido que devuelve el modelo se acepta en minúsculas o con mayúsculas mezcladas sin número en el mismo mensaje', autorizadoPor: 'Andres, botón del 14/12/2026 («Diagnóstico + datos + bucle»)' },
  { guion: 'nombre-pedido-sin-bucle-14-12', turno: 'final', campo: 'estado', porque: 'reclamo, botón de Andres 14/12: el nombre pedido que devuelve el modelo se acepta en minúsculas o con mayúsculas mezcladas sin número en el mismo mensaje', autorizadoPor: 'Andres, botón del 14/12/2026 («Diagnóstico + datos + bucle»)' },
  // Reclamos de la auditoría de venta (15/12/2026): una fila por guion, turno y campo. Todas en guiones NUEVOS, salvo «derivacion-por-motivo» (decisión directa del 15/12, B13 segundo caso).
  { guion: 'consultas-confianza-b15', turno: 1, campo: 'ingesta', porque: 'B15, botón de Andres 15/12: «¿son confiables?» y «¿tiene garantía?» reciben el texto de confianza del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-confianza-b15', turno: 1, campo: 'llamadas', porque: 'B15, botón de Andres 15/12: «¿son confiables?» y «¿tiene garantía?» reciben el texto de confianza del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-confianza-b15', turno: 1, campo: 'mensajes', porque: 'B15, botón de Andres 15/12: «¿son confiables?» y «¿tiene garantía?» reciben el texto de confianza del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-confianza-b15', turno: 1, campo: 'modelo', porque: 'B15, botón de Andres 15/12: «¿son confiables?» y «¿tiene garantía?» reciben el texto de confianza del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-confianza-b15', turno: 2, campo: 'ingesta', porque: 'B15, botón de Andres 15/12: «¿son confiables?» y «¿tiene garantía?» reciben el texto de confianza del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-confianza-b15', turno: 2, campo: 'llamadas', porque: 'B15, botón de Andres 15/12: «¿son confiables?» y «¿tiene garantía?» reciben el texto de confianza del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-confianza-b15', turno: 2, campo: 'mensajes', porque: 'B15, botón de Andres 15/12: «¿son confiables?» y «¿tiene garantía?» reciben el texto de confianza del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-confianza-b15', turno: 2, campo: 'modelo', porque: 'B15, botón de Andres 15/12: «¿son confiables?» y «¿tiene garantía?» reciben el texto de confianza del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-confianza-b15', turno: 'final', campo: 'estado', porque: 'B15, botón de Andres 15/12: «¿son confiables?» y «¿tiene garantía?» reciben el texto de confianza del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-envios-b9', turno: 1, campo: 'ingesta', porque: 'B9, botón de Andres 15/12: «¿hacen envíos?» recibe el texto de envíos del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-envios-b9', turno: 1, campo: 'llamadas', porque: 'B9, botón de Andres 15/12: «¿hacen envíos?» recibe el texto de envíos del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-envios-b9', turno: 1, campo: 'mensajes', porque: 'B9, botón de Andres 15/12: «¿hacen envíos?» recibe el texto de envíos del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-envios-b9', turno: 1, campo: 'modelo', porque: 'B9, botón de Andres 15/12: «¿hacen envíos?» recibe el texto de envíos del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-envios-b9', turno: 4, campo: 'ingesta', porque: 'B9, botón de Andres 15/12: «¿hacen envíos?» recibe el texto de envíos del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-envios-b9', turno: 4, campo: 'llamadas', porque: 'B9, botón de Andres 15/12: «¿hacen envíos?» recibe el texto de envíos del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-envios-b9', turno: 4, campo: 'mensajes', porque: 'B9, botón de Andres 15/12: «¿hacen envíos?» recibe el texto de envíos del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-envios-b9', turno: 4, campo: 'modelo', porque: 'B9, botón de Andres 15/12: «¿hacen envíos?» recibe el texto de envíos del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'consultas-envios-b9', turno: 'final', campo: 'estado', porque: 'B9, botón de Andres 15/12: «¿hacen envíos?» recibe el texto de envíos del comercio, sin modelo ni aviso', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'corporativo-abre-ventana-b13', turno: 'final', campo: 'estado', porque: 'B13 (segundo caso), botón de Andres 15/12: la derivación «corporativo» abre la ventana de 2 horas (derivadoMs)', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'derivacion-por-motivo', turno: 'final', campo: 'estado', porque: 'B13 (segundo caso), botón de Andres 15/12 («deja de vender 2 horas»): el pedido corporativo ahora abre la ventana; cambia solo derivadoMs del teléfono del corporativo (reemplaza la decisión I2 del 28/11 para ese motivo)', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'destino-unico-b19', turno: 4, campo: 'ingesta', porque: 'B19, botón de Andres 15/12: dos departamentos en la ciudad se repregunta y otro departamento vuelve a la lista', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'destino-unico-b19', turno: 4, campo: 'llamadas', porque: 'B19, botón de Andres 15/12: dos departamentos en la ciudad se repregunta y otro departamento vuelve a la lista', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'destino-unico-b19', turno: 4, campo: 'mensajes', porque: 'B19, botón de Andres 15/12: dos departamentos en la ciudad se repregunta y otro departamento vuelve a la lista', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'destino-unico-b19', turno: 5, campo: 'ingesta', porque: 'B19, botón de Andres 15/12: dos departamentos en la ciudad se repregunta y otro departamento vuelve a la lista', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'destino-unico-b19', turno: 5, campo: 'llamadas', porque: 'B19, botón de Andres 15/12: dos departamentos en la ciudad se repregunta y otro departamento vuelve a la lista', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'destino-unico-b19', turno: 5, campo: 'mensajes', porque: 'B19, botón de Andres 15/12: dos departamentos en la ciudad se repregunta y otro departamento vuelve a la lista', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'destino-unico-b19', turno: 5, campo: 'modelo', porque: 'B19, botón de Andres 15/12: dos departamentos en la ciudad se repregunta y otro departamento vuelve a la lista', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'destino-unico-b19', turno: 'final', campo: 'estado', porque: 'B19, botón de Andres 15/12: dos departamentos en la ciudad se repregunta y otro departamento vuelve a la lista', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'especificaciones-b11', turno: 1, campo: 'llamadas', porque: 'B11, instrucción de Andres 15/12: el prompt lleva 300 caracteres de la ficha de la pieza nombrada y la guía de aires del comercio', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'especificaciones-b11', turno: 1, campo: 'modelo', porque: 'B11, instrucción de Andres 15/12: el prompt lleva 300 caracteres de la ficha de la pieza nombrada y la guía de aires del comercio', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'estado-del-pedido-b20', turno: 1, campo: 'avisos', porque: 'B20, botón de Andres 15/12: «¿cómo va mi pedido?» dice lo que el código sabe y pasa con recepción (aviso más botón), sin abrir la ventana', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'estado-del-pedido-b20', turno: 1, campo: 'ingesta', porque: 'B20, botón de Andres 15/12: «¿cómo va mi pedido?» dice lo que el código sabe y pasa con recepción (aviso más botón), sin abrir la ventana', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'estado-del-pedido-b20', turno: 1, campo: 'llamadas', porque: 'B20, botón de Andres 15/12: «¿cómo va mi pedido?» dice lo que el código sabe y pasa con recepción (aviso más botón), sin abrir la ventana', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'estado-del-pedido-b20', turno: 1, campo: 'mensajes', porque: 'B20, botón de Andres 15/12: «¿cómo va mi pedido?» dice lo que el código sabe y pasa con recepción (aviso más botón), sin abrir la ventana', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'estado-del-pedido-b20', turno: 1, campo: 'modelo', porque: 'B20, botón de Andres 15/12: «¿cómo va mi pedido?» dice lo que el código sabe y pasa con recepción (aviso más botón), sin abrir la ventana', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'estado-del-pedido-b20', turno: 'final', campo: 'estado', porque: 'B20, botón de Andres 15/12: «¿cómo va mi pedido?» dice lo que el código sabe y pasa con recepción (aviso más botón), sin abrir la ventana', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'moneda-del-carrito-b18', turno: 1, campo: 'ingesta', porque: 'B18, botón de Andres 15/12: un carrito en otra moneda se atiende en la del teléfono con la frase que lo explica, 0 mensajes agregados', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'moneda-del-carrito-b18', turno: 1, campo: 'llamadas', porque: 'B18, botón de Andres 15/12: un carrito en otra moneda se atiende en la del teléfono con la frase que lo explica, 0 mensajes agregados', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'moneda-del-carrito-b18', turno: 1, campo: 'mensajes', porque: 'B18, botón de Andres 15/12: un carrito en otra moneda se atiende en la del teléfono con la frase que lo explica, 0 mensajes agregados', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'moneda-del-carrito-b18', turno: 2, campo: 'ingesta', porque: 'B18, botón de Andres 15/12: un carrito en otra moneda se atiende en la del teléfono con la frase que lo explica, 0 mensajes agregados', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'moneda-del-carrito-b18', turno: 2, campo: 'llamadas', porque: 'B18, botón de Andres 15/12: un carrito en otra moneda se atiende en la del teléfono con la frase que lo explica, 0 mensajes agregados', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'moneda-del-carrito-b18', turno: 2, campo: 'mensajes', porque: 'B18, botón de Andres 15/12: un carrito en otra moneda se atiende en la del teléfono con la frase que lo explica, 0 mensajes agregados', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'moneda-del-carrito-b18', turno: 'final', campo: 'estado', porque: 'B18, botón de Andres 15/12: un carrito en otra moneda se atiende en la del teléfono con la frase que lo explica, 0 mensajes agregados', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'pregunta-en-datos-b4', turno: 3, campo: 'avisos', porque: 'B4 (a), botón de Andres 15/12: en un paso de datos, la consulta que el modelo no sabe pasa con recepción y el dato pendiente se conserva', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'pregunta-en-datos-b4', turno: 3, campo: 'ingesta', porque: 'B4 (a), botón de Andres 15/12: en un paso de datos, la consulta que el modelo no sabe pasa con recepción y el dato pendiente se conserva', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'pregunta-en-datos-b4', turno: 3, campo: 'llamadas', porque: 'B4 (a), botón de Andres 15/12: en un paso de datos, la consulta que el modelo no sabe pasa con recepción y el dato pendiente se conserva', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'pregunta-en-datos-b4', turno: 3, campo: 'mensajes', porque: 'B4 (a), botón de Andres 15/12: en un paso de datos, la consulta que el modelo no sabe pasa con recepción y el dato pendiente se conserva', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'pregunta-en-datos-b4', turno: 'final', campo: 'estado', porque: 'B4 (a), botón de Andres 15/12: en un paso de datos, la consulta que el modelo no sabe pasa con recepción y el dato pendiente se conserva', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'qr-abierto-anular-b3a', turno: 5, campo: 'ingesta', porque: 'botón de Andres 18/12/2026 («Anula el asistente», reemplaza B3a del 15/12): con el QR abierto, «ya no lo quiero» ya no pasa con una persona: plan `qr_anular`, que resuelve el código (lo conecta el integrador)', autorizadoPor: 'Andres, botón del 18/12/2026' },
  { guion: 'qr-abierto-anular-b3a', turno: 5, campo: 'llamadas', porque: 'botón de Andres 18/12/2026 («Anula el asistente», reemplaza B3a del 15/12): con el QR abierto, «ya no lo quiero» ya no pasa con una persona: plan `qr_anular`, que resuelve el código (lo conecta el integrador)', autorizadoPor: 'Andres, botón del 18/12/2026' },
  { guion: 'qr-abierto-anular-b3a', turno: 5, campo: 'mensajes', porque: 'botón de Andres 18/12/2026 («Anula el asistente», reemplaza B3a del 15/12): con el QR abierto, «ya no lo quiero» ya no pasa con una persona: plan `qr_anular`, que resuelve el código (lo conecta el integrador)', autorizadoPor: 'Andres, botón del 18/12/2026' },
  { guion: 'qr-abierto-anular-b3a', turno: 5, campo: 'modelo', porque: 'botón de Andres 18/12/2026 («Anula el asistente», reemplaza B3a del 15/12): con el QR abierto, «ya no lo quiero» ya no pasa con una persona: plan `qr_anular`, que resuelve el código (lo conecta el integrador)', autorizadoPor: 'Andres, botón del 18/12/2026' },
  { guion: 'qr-abierto-anular-b3a', turno: 'final', campo: 'estado', porque: 'botón de Andres 18/12/2026 («Anula el asistente», reemplaza B3a del 15/12): con el QR abierto, «ya no lo quiero» ya no pasa con una persona: plan `qr_anular`, que resuelve el código (lo conecta el integrador)', autorizadoPor: 'Andres, botón del 18/12/2026' },
  { guion: 'qr-abierto-consulta-b3b', turno: 5, campo: 'avisos', porque: 'B3b, botón de Andres 15/12: con el QR abierto, una pregunta que solo recibiría el recordatorio pasa con recepción (aviso más botón); el turno siguiente cambia solo por el historial', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'qr-abierto-consulta-b3b', turno: 5, campo: 'ingesta', porque: 'B3b, botón de Andres 15/12: con el QR abierto, una pregunta que solo recibiría el recordatorio pasa con recepción (aviso más botón); el turno siguiente cambia solo por el historial', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'qr-abierto-consulta-b3b', turno: 5, campo: 'llamadas', porque: 'B3b, botón de Andres 15/12: con el QR abierto, una pregunta que solo recibiría el recordatorio pasa con recepción (aviso más botón); el turno siguiente cambia solo por el historial', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'qr-abierto-consulta-b3b', turno: 5, campo: 'mensajes', porque: 'B3b, botón de Andres 15/12: con el QR abierto, una pregunta que solo recibiría el recordatorio pasa con recepción (aviso más botón); el turno siguiente cambia solo por el historial', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'qr-abierto-consulta-b3b', turno: 6, campo: 'llamadas', porque: 'B3b, botón de Andres 15/12: con el QR abierto, una pregunta que solo recibiría el recordatorio pasa con recepción (aviso más botón); el turno siguiente cambia solo por el historial', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'qr-abierto-consulta-b3b', turno: 6, campo: 'modelo', porque: 'B3b, botón de Andres 15/12: con el QR abierto, una pregunta que solo recibiría el recordatorio pasa con recepción (aviso más botón); el turno siguiente cambia solo por el historial', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'qr-abierto-consulta-b3b', turno: 'final', campo: 'estado', porque: 'B3b, botón de Andres 15/12: con el QR abierto, una pregunta que solo recibiría el recordatorio pasa con recepción (aviso más botón); el turno siguiente cambia solo por el historial', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'recojo-limpia-destino-b8a', turno: 6, campo: 'llamadas', porque: 'B8a, instrucción de Andres 15/12: al pasar a recojo se borran el destino y la aclaración del envío, de la ficha y del prompt', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'recojo-limpia-destino-b8a', turno: 6, campo: 'modelo', porque: 'B8a, instrucción de Andres 15/12: al pasar a recojo se borran el destino y la aclaración del envío, de la ficha y del prompt', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'recojo-limpia-destino-b8a', turno: 'final', campo: 'estado', porque: 'B8a, instrucción de Andres 15/12: al pasar a recojo se borran el destino y la aclaración del envío, de la ficha y del prompt', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'sitio-reemplaza-armado-b8b', turno: 2, campo: 'ingesta', porque: 'B8b, botón de Andres 15/12: un segundo carrito del sitio reemplaza el armado y el mismo mensaje lo dice', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'sitio-reemplaza-armado-b8b', turno: 2, campo: 'llamadas', porque: 'B8b, botón de Andres 15/12: un segundo carrito del sitio reemplaza el armado y el mismo mensaje lo dice', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'sitio-reemplaza-armado-b8b', turno: 2, campo: 'mensajes', porque: 'B8b, botón de Andres 15/12: un segundo carrito del sitio reemplaza el armado y el mismo mensaje lo dice', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'sitio-reemplaza-armado-b8b', turno: 4, campo: 'ingesta', porque: 'B8b, botón de Andres 15/12: un segundo carrito del sitio reemplaza el armado y el mismo mensaje lo dice', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'sitio-reemplaza-armado-b8b', turno: 4, campo: 'llamadas', porque: 'B8b, botón de Andres 15/12: un segundo carrito del sitio reemplaza el armado y el mismo mensaje lo dice', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'sitio-reemplaza-armado-b8b', turno: 4, campo: 'mensajes', porque: 'B8b, botón de Andres 15/12: un segundo carrito del sitio reemplaza el armado y el mismo mensaje lo dice', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'sitio-reemplaza-armado-b8b', turno: 'final', campo: 'estado', porque: 'B8b, botón de Andres 15/12: un segundo carrito del sitio reemplaza el armado y el mismo mensaje lo dice', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'texto-del-modelo-b5-b6', turno: 2, campo: 'ingesta', porque: 'B5 y B6, instrucción de Andres 15/12: las entidades HTML y la «7» en lugar de «í» del texto del modelo salen limpias', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'texto-del-modelo-b5-b6', turno: 2, campo: 'llamadas', porque: 'B5 y B6, instrucción de Andres 15/12: las entidades HTML y la «7» en lugar de «í» del texto del modelo salen limpias', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'texto-del-modelo-b5-b6', turno: 2, campo: 'mensajes', porque: 'B5 y B6, instrucción de Andres 15/12: las entidades HTML y la «7» en lugar de «í» del texto del modelo salen limpias', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'texto-del-modelo-b5-b6', turno: 'final', campo: 'estado', porque: 'B5 y B6, instrucción de Andres 15/12: las entidades HTML y la «7» en lugar de «í» del texto del modelo salen limpias', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'varios-productos-b10', turno: 1, campo: 'ingesta', porque: 'B10, instrucción de Andres 15/12: varios productos separados por puntos se responden por categoría en un mensaje, sin modelo', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'varios-productos-b10', turno: 1, campo: 'llamadas', porque: 'B10, instrucción de Andres 15/12: varios productos separados por puntos se responden por categoría en un mensaje, sin modelo', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'varios-productos-b10', turno: 1, campo: 'mensajes', porque: 'B10, instrucción de Andres 15/12: varios productos separados por puntos se responden por categoría en un mensaje, sin modelo', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'varios-productos-b10', turno: 1, campo: 'modelo', porque: 'B10, instrucción de Andres 15/12: varios productos separados por puntos se responden por categoría en un mensaje, sin modelo', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  { guion: 'varios-productos-b10', turno: 'final', campo: 'estado', porque: 'B10, instrucción de Andres 15/12: varios productos separados por puntos se responden por categoría en un mensaje, sin modelo', autorizadoPor: 'Andres, botones e instrucción del 15/12/2026' },
  // (Las filas de «qr-abierto-anular-b3a» se reescribieron el 18/12/2026, agente F: botón de Andres «Anula el asistente»; la de `avisos` se quitó porque ya no se avisa a recepción.)
  // E5/E6, agente F (18/12/2026): los ajustes de Silvana del nodo «Decidir turno» (n.º 2, n.º 5 y «persona real»). Guiones que ya existían; una fila por guion, turno y campo.
  { guion: 'carrito-catalogo-web', turno: 2, campo: 'llamadas', porque: 'Ajuste de Silvana n.º 2, botón de Andres 17/12/2026: la «Nota:» del carrito web va al modelo (una llamada más, con la nota entre las marcas de dato); el pedido y los mensajes los sigue armando el código', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'carrito-catalogo-web', turno: 2, campo: 'modelo', porque: 'Ajuste de Silvana n.º 2, botón de Andres 17/12/2026: la «Nota:» del carrito web va al modelo (una llamada más, con la nota entre las marcas de dato); el pedido y los mensajes los sigue armando el código', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'carrito-catalogo-web', turno: 10, campo: 'llamadas', porque: 'Ajuste de Silvana n.º 2, botón de Andres 17/12/2026: la «Nota:» del carrito web va al modelo (una llamada más, con la nota entre las marcas de dato); el pedido y los mensajes los sigue armando el código', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'carrito-catalogo-web', turno: 10, campo: 'modelo', porque: 'Ajuste de Silvana n.º 2, botón de Andres 17/12/2026: la «Nota:» del carrito web va al modelo (una llamada más, con la nota entre las marcas de dato); el pedido y los mensajes los sigue armando el código', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'ofrecida-no-se-empuja-b13', turno: 1, campo: 'llamadas', porque: 'Ajuste de Silvana n.º 5, botón de Andres 17/12/2026: el catálogo por código solo contesta un pedido puro de menú; «¿tienen X?» de algo que no figura o una pregunta técnica van al modelo (su texto con el pedido vacío lo libera el ajuste n.º 7)', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'ofrecida-no-se-empuja-b13', turno: 1, campo: 'modelo', porque: 'Ajuste de Silvana n.º 5, botón de Andres 17/12/2026: el catálogo por código solo contesta un pedido puro de menú; «¿tienen X?» de algo que no figura o una pregunta técnica van al modelo (su texto con el pedido vacío lo libera el ajuste n.º 7)', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'baja-e-identidad', turno: 6, campo: 'ingesta', porque: '«Persona real» (ajuste de Silvana n.º 4, defecto 1; botón de Andres 17/12/2026): el texto fijo de identidad invita a escribir «quiero hablar con una persona» en lugar de prometer el paso con recepción', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'baja-e-identidad', turno: 6, campo: 'llamadas', porque: '«Persona real» (ajuste de Silvana n.º 4, defecto 1; botón de Andres 17/12/2026): el texto fijo de identidad invita a escribir «quiero hablar con una persona» en lugar de prometer el paso con recepción', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'baja-e-identidad', turno: 6, campo: 'mensajes', porque: '«Persona real» (ajuste de Silvana n.º 4, defecto 1; botón de Andres 17/12/2026): el texto fijo de identidad invita a escribir «quiero hablar con una persona» en lugar de prometer el paso con recepción', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'baja-e-identidad', turno: 7, campo: 'ingesta', porque: '«Persona real» (ajuste de Silvana n.º 4, botón de Andres 17/12/2026): la identidad la decide `ctPideIdentidadAmplia` de core (variante del 18/12/2026, integrador): «¿hablo con una persona o con una inteligencia artificial?» sigue siendo la pregunta por la identidad, y sale el texto nuevo de identidad (propuesta de F: ofrece pasar con una persona, y escribirlo pasa con recepción)', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'baja-e-identidad', turno: 7, campo: 'llamadas', porque: '«Persona real» (ajuste de Silvana n.º 4, botón de Andres 17/12/2026): la identidad la decide `ctPideIdentidadAmplia` de core (variante del 18/12/2026, integrador): «¿hablo con una persona o con una inteligencia artificial?» sigue siendo la pregunta por la identidad, y sale el texto nuevo de identidad (propuesta de F: ofrece pasar con una persona, y escribirlo pasa con recepción)', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'baja-e-identidad', turno: 7, campo: 'mensajes', porque: '«Persona real» (ajuste de Silvana n.º 4, botón de Andres 17/12/2026): la identidad la decide `ctPideIdentidadAmplia` de core (variante del 18/12/2026, integrador): «¿hablo con una persona o con una inteligencia artificial?» sigue siendo la pregunta por la identidad, y sale el texto nuevo de identidad (propuesta de F: ofrece pasar con una persona, y escribirlo pasa con recepción)', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' },
  { guion: 'catalogo-agotado', turno: 4, campo: 'llamadas', porque: 'Casos 3 y 4 de Silvana n.º 5 («Silvana prevalece», orden de Andres del 18/12/2026, integrador E5/E6): «¿tienen X?» de algo que no figura (aquí «guitarra» y «biletra») va primero al MODELO (una llamada más); con el modelo de prueba su texto no pasa y responde el catálogo por código como antes (los mensajes no cambian)', autorizadoPor: 'Andres, orden del 18/12/2026 («Silvana prevalece»), por el coordinador de E5/E6' },
  { guion: 'catalogo-agotado', turno: 4, campo: 'modelo', porque: 'Casos 3 y 4 de Silvana n.º 5 («Silvana prevalece», orden de Andres del 18/12/2026, integrador E5/E6): «¿tienen X?» de algo que no figura (aquí «guitarra» y «biletra») va primero al MODELO (una llamada más); con el modelo de prueba su texto no pasa y responde el catálogo por código como antes (los mensajes no cambian)', autorizadoPor: 'Andres, orden del 18/12/2026 («Silvana prevalece»), por el coordinador de E5/E6' },
  { guion: 'coincidencias-ambiguas', turno: 6, campo: 'llamadas', porque: 'Casos 3 y 4 de Silvana n.º 5 («Silvana prevalece», orden de Andres del 18/12/2026, integrador E5/E6): «¿tienen X?» de algo que no figura (aquí «guitarra» y «biletra») va primero al MODELO (una llamada más); con el modelo de prueba su texto no pasa y responde el catálogo por código como antes (los mensajes no cambian)', autorizadoPor: 'Andres, orden del 18/12/2026 («Silvana prevalece»), por el coordinador de E5/E6' },
  { guion: 'coincidencias-ambiguas', turno: 6, campo: 'modelo', porque: 'Casos 3 y 4 de Silvana n.º 5 («Silvana prevalece», orden de Andres del 18/12/2026, integrador E5/E6): «¿tienen X?» de algo que no figura (aquí «guitarra» y «biletra») va primero al MODELO (una llamada más); con el modelo de prueba su texto no pasa y responde el catálogo por código como antes (los mensajes no cambian)', autorizadoPor: 'Andres, orden del 18/12/2026 («Silvana prevalece»), por el coordinador de E5/E6' },
  // Prompt nuevo de Silvana (`promptVoz`, 17/12/2026; agente H de E5/E6): cambia SOLO el texto de las instrucciones al modelo (`systemInstruction`) en cada guion que llama al modelo; con el modelo simulado,
  // ningún mensaje, aviso, reporte ni estado cambia (medido el 18/12/2026: 245 diferencias, todas en `systemInstruction`). Una fila por guion y por campo; el índice de la llamada es el de la corrida.
  // 18/12/2026 (Haiku 5.5): las filas `modelo[0].systemInstruction` se quitaron (32): con Claude el registro `modelo` del nodo ya no lleva el cuerpo de Gemini (el nodo es el Code que lee la respuesta), así que esa ruta ya no ocurre; el cuerpo de la llamada va ahora en `llamadas` (nodo «Conversar con el modelo (Anthropic)») y lo cubren las filas de `DIFERENCIAS_HAIKU`.
  ...([
    ['argentina-alias-abierto', 'llamadas[5].cuerpo.systemInstruction'],
    ['argentina-alias-cotejos', 'llamadas[5].cuerpo.systemInstruction'],
    ['argentina-alias-terminales', 'llamadas[5].cuerpo.systemInstruction'],
    ['argentina-pedido-sin-cobro', 'llamadas[5].cuerpo.systemInstruction'],
    ['baja-e-identidad', 'llamadas[5].cuerpo.systemInstruction'],
    ['carrito-catalogo-web', 'llamadas[5].cuerpo.systemInstruction'],
    ['carrito-catalogo-web-argentina', 'llamadas[5].cuerpo.systemInstruction'],
    ['coincidencias-ambiguas', 'llamadas[5].cuerpo.systemInstruction'],
    ['compra-por-mensaje-del-sitio', 'llamadas[5].cuerpo.systemInstruction'],
    ['consultas-envios-b9', 'llamadas[5].cuerpo.systemInstruction'],
    ['corporativo-abre-ventana-b13', 'llamadas[5].cuerpo.systemInstruction'],
    ['derivacion-por-motivo', 'llamadas[5].cuerpo.systemInstruction'],
    ['destino-unico-b19', 'llamadas[5].cuerpo.systemInstruction'],
    ['entrega-envio-bo', 'llamadas[5].cuerpo.systemInstruction'],
    ['entrega-recojo-y-confirmo', 'llamadas[5].cuerpo.systemInstruction'],
    ['fallas-del-modelo', 'llamadas[5].cuerpo.systemInstruction'],
    ['grupo-de-whatsapp', 'llamadas[5].cuerpo.systemInstruction'],
    ['medios', 'llamadas[8].cuerpo.systemInstruction'],
    ['miniCRM', 'llamadas[5].cuerpo.systemInstruction'],
    ['nombre-pedido-sin-bucle-14-12', 'llamadas[5].cuerpo.systemInstruction'],
    ['pregunta-en-datos-b4', 'llamadas[5].cuerpo.systemInstruction'],
    ['puerta', 'llamadas[5].cuerpo.systemInstruction'],
    ['qr-abierto-anular-b3a', 'llamadas[5].cuerpo.systemInstruction'],
    ['qr-abierto-consulta-b3b', 'llamadas[5].cuerpo.systemInstruction'],
    ['qr-sin-imagen-del-comercio', 'llamadas[5].cuerpo.systemInstruction'],
    ['recojo-limpia-destino-b8a', 'llamadas[5].cuerpo.systemInstruction'],
    ['sitio-reemplaza-armado-b8b', 'llamadas[5].cuerpo.systemInstruction'],
    ['texto-del-modelo-b5-b6', 'llamadas[5].cuerpo.systemInstruction'],
    ['venta-bo-comprobante-sin-cotejo', 'llamadas[5].cuerpo.systemInstruction'],
    ['venta-bo-comprobantes', 'llamadas[5].cuerpo.systemInstruction'],
    ['venta-bo-valido', 'llamadas[5].cuerpo.systemInstruction'],
  ] as const).map(([guion, campo]): DiferenciaDeclarada => ({ guion, turno: '*', campo, porque: 'Prompt nuevo de Silvana (cambios 6 y 3 a 10), botón de Andres 17/12/2026: el texto de las instrucciones al modelo cambia; la conducta del código no', autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' })),
  // Compuerta «solo números de prueba» (botón de Andres, 19/12/2026): los guiones de paridad hablan desde teléfonos que NO son de prueba, así que la compuerta 2 del #1371 (la gestión del modelo pasa con
  // recepción) y el n.º 5 en «ofrecida-no-se-empuja-b13» ya no difieren de main: sus filas se quitaron. Lo cubren, con un teléfono de la lista, compuerta-telefonos-de-prueba y ataque-texto-libre.
  // Antes: Compuerta 2 del #1371 (18/12/2026): la promesa de gestión del modelo pasa con recepción. Una diferencia, cuatro filas (los campos que toca el turno 4 y el estado final); solo el guion «fallas-del-modelo».
];

/**
 * AJUSTES DE SILVANA n.º 6 y n.º 2, parte de contexto (agente B de E5/E6, 18/12/2026): el cuerpo de la llamada al modelo cambia a propósito. Antes todo iba en `systemInstruction`; ahora el bloque estable (voz y reglas) va solo en `systemInstruction`
 * —para la caché de prompt de Claude Haiku 5.5— y lo que cambia en cada turno (fecha, pedido, nota del carrito, catálogo vivo compacto) va en una segunda parte del último turno del cliente. SOLO cambian el cuerpo que recibe el modelo (`llamadas` y `modelo`);
 * lo que el cliente y el comercio reciben (`mensajes`, `avisos`, `ingesta`, `estado`) sigue idéntico: el modelo de los guiones responde lo mismo. Los turnos son los 130 en que el flujo llama al modelo, por guion.
 */
const TURNOS_CON_CUERPO_NUEVO: Record<string, number[]> = {
  'venta-bo-valido': [1, 2, 4, 7],
  'venta-bo-comprobantes': [1, 3],
  'venta-bo-comprobante-sin-cotejo': [2, 4],
  'carrito-catalogo-web': [11],
  'carrito-catalogo-web-argentina': [2, 3],
  'compra-por-mensaje-del-sitio': [1, 2, 3, 4, 5],
  'entrega-envio-bo': [1, 4, 5, 7, 10, 11],
  'entrega-recojo-y-confirmo': [1, 2, 4, 5],
  'nombre-pedido-sin-bucle-14-12': [1, 3, 4],
  'argentina-pedido-sin-cobro': [1, 3, 4, 5, 6, 8, 9, 10],
  'argentina-alias-abierto': [1, 3, 4, 5],
  'argentina-alias-cotejos': [1, 3, 4, 5],
  'argentina-alias-terminales': [1, 3, 4, 5, 7, 9, 10, 11, 14, 16, 17, 18, 20, 22, 23, 24, 27, 29, 30, 31, 34, 36, 37, 38, 41, 43, 44, 45],
  'coincidencias-ambiguas': [1, 2, 3, 4, 5, 7],
  'grupo-de-whatsapp': [4],
  'derivacion-por-motivo': [2, 3, 4, 6, 7, 8, 9, 12],
  'qr-sin-imagen-del-comercio': [1, 3],
  'baja-e-identidad': [2],
  'medios': [1],
  'puerta': [7],
  'fallas-del-modelo': [1, 2, 3, 4, 5, 6, 7],
  'miniCRM': [1, 2, 4, 10, 12, 13],
  'qr-abierto-anular-b3a': [1, 3],
  'qr-abierto-consulta-b3b': [1, 3, 5, 6],
  'pregunta-en-datos-b4': [1, 3],
  'texto-del-modelo-b5-b6': [1, 2],
  'recojo-limpia-destino-b8a': [1, 4, 5, 6],
  'sitio-reemplaza-armado-b8b': [1, 2, 3],
  'consultas-envios-b9': [2],
  'especificaciones-b11': [1],
  'corporativo-abre-ventana-b13': [2],
  'moneda-del-carrito-b18': [2],
  'destino-unico-b19': [1, 4, 5],
};
const PORQUE_CUERPO_DEL_MODELO = 'Ajuste de Silvana n.º 6 y n.º 2, botón de Andres 17/12/2026: el cuerpo del modelo separa el bloque estable (caché de prompt) del contexto del turno, con el catálogo vivo compacto y la nota del carrito';
export const DIFERENCIAS_CUERPO_DEL_MODELO: DiferenciaDeclarada[] = Object.entries(TURNOS_CON_CUERPO_NUEVO).flatMap(([guion, turnos]) => turnos.flatMap((turno) => ['llamadas', 'modelo'].map((campo) => ({ guion, turno, campo, porque: PORQUE_CUERPO_DEL_MODELO, autorizadoPor: 'Andres, botón del 17/12/2026 (ajustes de Silvana dentro de E5/E6)' }))));
/**
 * CLAUDE HAIKU 5.5 EN CASA BERMEJO (18/12/2026, orden de Andres; opción `modelo` del armador): «Conversar con el modelo» deja de ser una llamada HTTP a Gemini y pasa a la cadena común de Claude (`Preparar pedido (…)` → `… (Anthropic)` → Code que lee la respuesta).
 * SOLO cambian lo que se ve del modelo: la llamada (`llamadas`: la URL, el cuerpo de Anthropic en lugar del de Gemini y el nodo nuevo) y el registro `modelo`, en los MISMOS 130 turnos en que el flujo llama al modelo. Lo que el cliente y el comercio reciben
 * (`mensajes`, `avisos`, `ingesta`, `estado`) sigue idéntico: el modelo simulado responde lo mismo. Mensajes por conversación: 0.
 */
const PORQUE_HAIKU = 'Haiku 5.5, orden de Andres 18/12/2026: la conversación pasa de Gemini a Claude Haiku 5.5 (opción `modelo` del armador): cambian la llamada y su cuerpo (formato de Anthropic, sistema con caché), no lo que reciben el cliente ni el comercio';
export const DIFERENCIAS_HAIKU: DiferenciaDeclarada[] = Object.entries(TURNOS_CON_CUERPO_NUEVO).flatMap(([guion, turnos]) => turnos.flatMap((turno) => ['llamadas', 'modelo'].map((campo) => ({ guion, turno, campo, porque: PORQUE_HAIKU, autorizadoPor: 'Andres, orden del 18/12/2026 (Claude Haiku 5.5 en Casa Bermejo)' }))));
/** El saludo «bienvenido desde el Live» solo sale con señal del Live en el mensaje del cliente (revisión del 19/12/2026): los guiones de paridad no la traen, así que ya no hay diferencia del grupo que declarar. */
export const DIFERENCIAS_SILVANA_CODIGO: DiferenciaDeclarada[] = [];
/** Batería de 60 casos de Silvana, CB-34 (19/12/2026): en Argentina el resumen del pedido dice «• Recibe: <nombre>» (antes «• Recoge el envío: <nombre>»). Bolivia y el retiro no cambian. */
const PORQUE_SILVANA_RECIBE = 'Batería de Silvana CB-34 (19/12/2026): en el envío a Argentina el resumen dice «Recibe: <nombre>» y no «Recoge el envío», porque el pedido lo recibe esa persona';
const TURNOS_RESUMEN_AR: Record<string, number[]> = { 'carrito-catalogo-web-argentina': [3], 'argentina-pedido-sin-cobro': [4, 9], 'argentina-alias-abierto': [4], 'argentina-alias-cotejos': [4], 'argentina-alias-terminales': [4, 10, 17, 23, 30, 37, 44] };
export const DIFERENCIAS_SILVANA_RECIBE: DiferenciaDeclarada[] = Object.entries(TURNOS_RESUMEN_AR).flatMap(([guion, turnos]) => turnos.flatMap((turno) => ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text'].map((campo) => ({ guion, turno, campo, porque: PORQUE_SILVANA_RECIBE, autorizadoPor: 'Andres, orden del 19/12/2026 (batería de Silvana, carril código)' }))));
/**
 * AUDITORÍA DE LA COMERCIAL (23/12/2026): las diferencias intencionales de esa tanda, por causa. Cada entrada es guion → turno → campos exactos.
 */
/** Teléfonos ficticios de Argentina armados por partes (el saneo del repositorio público no admite el número escrito de corrido). */
const tel54 = (bloque: string): string => ['54', '9', '11', bloque, '0001'].join('');
type FilasPorTurno = Record<string, [number | 'final', string[]][]>;
const CAMPOS_2312_PASE: FilasPorTurno = {
  'venta-bo-valido': [[6, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']]],
  'venta-bo-comprobantes': [[5, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']], [6, ['ingesta[1].cuerpo.pase', 'llamadas[10].cuerpo.pase']], [7, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']], [8, ['ingesta[1].cuerpo.pase', 'llamadas[10].cuerpo.pase']], [10, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']], [11, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']], [12, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']]],
  'venta-bo-comprobante-sin-cotejo': [[1, ['ingesta[1].cuerpo.pase', 'llamadas[10].cuerpo.pase']], [6, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']], [7, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']]],
  'carrito-catalogo-web': [[9, ['ingesta[0].cuerpo.pase', 'llamadas[4].cuerpo.pase']]],
  'carrito-catalogo-web-argentina': [[4, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']]],
  'argentina-pedido-sin-cobro': [[5, ['ingesta[1].cuerpo.pase']], [10, ['ingesta[1].cuerpo.pase']]],
  'argentina-alias-abierto': [[5, ['ingesta[1].cuerpo.pase']]],
  'argentina-alias-cotejos': [[5, ['ingesta[1].cuerpo.pase']], [10, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']], [11, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']]],
  'argentina-alias-terminales': [[5, ['ingesta[1].cuerpo.pase']], [11, ['ingesta[1].cuerpo.pase']], [12, ['ingesta[2].cuerpo.pase', 'llamadas[7].cuerpo.pase']], [13, ['ingesta[1].cuerpo.pase', 'llamadas[9].cuerpo.pase']], [18, ['ingesta[1].cuerpo.pase']], [19, ['ingesta[2].cuerpo.pase', 'llamadas[7].cuerpo.pase']], [24, ['ingesta[1].cuerpo.pase']], [26, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']], [31, ['ingesta[1].cuerpo.pase']], [33, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']], [38, ['ingesta[1].cuerpo.pase']], [40, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']], [45, ['ingesta[1].cuerpo.pase']], [47, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']]],
  'catalogo-caido': [[1, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [2, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [3, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [4, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [5, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [6, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [7, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [8, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [9, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [10, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [11, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [12, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [13, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']]],
  'ubicacion-y-horario': [[8, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [9, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']]],
  'derivacion-por-motivo': [[1, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [2, ['ingesta[1].cuerpo.pase']], [3, ['ingesta[1].cuerpo.pase']], [4, ['ingesta[1].cuerpo.pase']], [5, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [8, ['ingesta[1].cuerpo.pase']], [9, ['ingesta[1].cuerpo.pase']], [10, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [11, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [13, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [14, ['ingesta[1].cuerpo.pase', 'llamadas[10].cuerpo.pase']], [15, ['ingesta[1].cuerpo.pase', 'llamadas[10].cuerpo.pase']]],
  'qr-sin-imagen-del-comercio': [[4, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']]],
  'puerta': [[2, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [3, ['ingesta[1].cuerpo.pase', 'llamadas[5].cuerpo.pase']]],
  'fallas-del-modelo': [[1, ['ingesta[1].cuerpo.pase']], [2, ['ingesta[1].cuerpo.pase']], [3, ['ingesta[1].cuerpo.pase']], [8, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [9, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']]],
  'miniCRM': [[6, ['ingesta[1].cuerpo.pase', 'llamadas[11].cuerpo.pase']], [7, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [8, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']], [10, ['ingesta[1].cuerpo.pase']]],
  'corporativo-abre-ventana-b13': [[1, ['ingesta[1].cuerpo.pase', 'llamadas[6].cuerpo.pase']]],
};
const CAMPOS_2312_TEMA: FilasPorTurno = {
  'venta-bo-valido': [['final', ['estado.sd.casabermejo.59100000011.tema']]],
  'venta-bo-comprobantes': [['final', ['estado.sd.casabermejo.59100000011.tema']]],
  'venta-bo-comprobante-sin-cotejo': [['final', ['estado.sd.casabermejo.59100000042.tema']]],
  'compra-por-mensaje-del-sitio': [['final', ['estado.sd.casabermejo.59100000053.tema', 'estado.sd.casabermejo.59100000054.tema', 'estado.sd.casabermejo.59100000055.tema']]],
  'entrega-envio-bo': [['final', ['estado.sd.casabermejo.59100000011.tema']]],
  'entrega-recojo-y-confirmo': [['final', ['estado.sd.casabermejo.59100000022.tema']]],
  'argentina-pedido-sin-cobro': [['final', [`estado.sd.casabermejo.${tel54('5550')}.tema`, `estado.sd.casabermejo.${tel54('5551')}.tema`]]],
  'argentina-alias-abierto': [['final', [`estado.sd.casabermejo.${tel54('5550')}.tema`]]],
  'argentina-alias-cotejos': [['final', [`estado.sd.casabermejo.${tel54('5550')}.tema`]]],
  'argentina-alias-terminales': [['final', [`estado.sd.casabermejo.${tel54('5552')}.tema`, `estado.sd.casabermejo.${tel54('5553')}.tema`, `estado.sd.casabermejo.${tel54('5554')}.tema`, `estado.sd.casabermejo.${tel54('5555')}.tema`, `estado.sd.casabermejo.${tel54('5556')}.tema`, `estado.sd.casabermejo.${tel54('5557')}.tema`, `estado.sd.casabermejo.${tel54('5558')}.tema`]]],
  'coincidencias-ambiguas': [['final', ['estado.sd.casabermejo.59100000011.tema', 'estado.sd.casabermejo.59100000022.tema']]],
  'qr-sin-imagen-del-comercio': [['final', ['estado.sd.casabermejo.59100000086.tema']]],
  'baja-e-identidad': [['final', ['estado.sd.casabermejo.59100000081.tema']]],
  'medios': [['final', ['estado.sd.casabermejo.59100000011.tema']]],
  'fallas-del-modelo': [['final', ['estado.sd.casabermejo.59100000021.tema', 'estado.sd.casabermejo.59100000022.tema', 'estado.sd.casabermejo.59100000023.tema']]],
  'miniCRM': [['final', ['estado.sd.casabermejo.59100000011.tema']]],
  'especificaciones-b11': [['final', ['estado.sd.casabermejo.59100000011.tema']]],
};
const CAMPOS_2312_DESPEDIDA: FilasPorTurno = {
  'carrito-catalogo-web': [[11, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.text.body']], ['final', ['estado.sd.casabermejo.59100000011.hist[0]', 'estado.sd.casabermejo.59100000011.hist[1]', 'estado.sd.casabermejo.59100000011.sinAvance']]],
};
const CAMPOS_2312_SIGNO: FilasPorTurno = {
  'carrito-catalogo-web-argentina': [[1, ['ingesta[0].cuerpo.texto', 'llamadas[2].cuerpo.text.body', 'llamadas[3].cuerpo.texto', 'mensajes[0].payload.text.body']], [4, ['ingesta[1].cuerpo.texto', 'llamadas[5].cuerpo.interactive.body.text', 'llamadas[6].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']]],
  'argentina-pedido-sin-cobro': [[1, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [2, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [5, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [6, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [7, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [10, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']]],
  'argentina-alias-abierto': [[1, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [2, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [5, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [6, ['ingesta[2].cuerpo.texto', 'llamadas[5].cuerpo.text.body', 'llamadas[6].cuerpo.texto', 'mensajes[0].payload.text.body']], [7, ['ingesta[2].cuerpo.texto', 'llamadas[5].cuerpo.text.body', 'llamadas[6].cuerpo.texto', 'mensajes[0].payload.text.body']]],
  'argentina-alias-cotejos': [[1, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [2, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [5, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [6, ['ingesta[2].cuerpo.texto', 'llamadas[5].cuerpo.text.body', 'llamadas[6].cuerpo.texto', 'mensajes[0].payload.text.body']], [7, ['ingesta[1].cuerpo.texto', 'llamadas[9].cuerpo.text.body', 'llamadas[10].cuerpo.texto', 'mensajes[0].payload.text.body']], [11, ['ingesta[1].cuerpo.texto', 'llamadas[10].cuerpo.interactive.body.text', 'llamadas[11].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']]],
  'argentina-alias-terminales': [[1, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [2, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [5, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [7, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [8, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [11, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [14, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [15, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [18, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [20, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [21, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [24, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [25, ['ingesta[2].cuerpo.texto', 'llamadas[5].cuerpo.text.body', 'llamadas[6].cuerpo.texto', 'mensajes[0].payload.text.body']], [27, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [28, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [31, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [32, ['ingesta[2].cuerpo.texto', 'llamadas[5].cuerpo.text.body', 'llamadas[6].cuerpo.texto', 'mensajes[0].payload.text.body']], [34, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [35, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [38, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [39, ['ingesta[2].cuerpo.texto', 'llamadas[5].cuerpo.text.body', 'llamadas[6].cuerpo.texto', 'mensajes[0].payload.text.body']], [41, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [42, ['ingesta[1].cuerpo.texto', 'llamadas[4].cuerpo.text.body', 'llamadas[5].cuerpo.texto', 'mensajes[0].payload.text.body']], [45, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']], [46, ['ingesta[2].cuerpo.texto', 'llamadas[5].cuerpo.text.body', 'llamadas[6].cuerpo.texto', 'mensajes[0].payload.text.body']]],
};
const CAMPOS_2312_MONEDAACLARADA: FilasPorTurno = {
  'carrito-catalogo-web-argentina': [['final', [`estado.sd.casabermejo.${tel54('5550')}.monedaAclarada`]]],
  'argentina-pedido-sin-cobro': [['final', [`estado.sd.casabermejo.${tel54('5550')}.monedaAclarada`, `estado.sd.casabermejo.${tel54('5551')}.monedaAclarada`]]],
  'argentina-alias-abierto': [['final', [`estado.sd.casabermejo.${tel54('5550')}.monedaAclarada`]]],
  'argentina-alias-cotejos': [['final', [`estado.sd.casabermejo.${tel54('5550')}.monedaAclarada`]]],
  'argentina-alias-terminales': [['final', [`estado.sd.casabermejo.${tel54('5552')}.monedaAclarada`, `estado.sd.casabermejo.${tel54('5553')}.monedaAclarada`, `estado.sd.casabermejo.${tel54('5554')}.monedaAclarada`, `estado.sd.casabermejo.${tel54('5555')}.monedaAclarada`, `estado.sd.casabermejo.${tel54('5556')}.monedaAclarada`, `estado.sd.casabermejo.${tel54('5557')}.monedaAclarada`, `estado.sd.casabermejo.${tel54('5558')}.monedaAclarada`]]],
};
const de2312 = (t: FilasPorTurno, porque: string): DiferenciaDeclarada[] => Object.entries(t).flatMap(([guion, filas]) => filas.flatMap(([turno, campos]) => campos.map((campo) => ({ guion, turno, campo, porque, autorizadoPor: 'Andres, botones del 23/12/2026 (auditoría de la comercial)' }))));
export const DIFERENCIAS_AUDITORIA_2312: DiferenciaDeclarada[] = [...de2312(CAMPOS_2312_PASE, 'punto 7 de la auditoría (23/12/2026): el reporte saliente lleva `pase: { motivo }` cuando el turno pasa con recepción (la consola marca «Necesita humano»); 0 mensajes'), ...de2312(CAMPOS_2312_TEMA, 'decisión 3 de Andres (23/12/2026): la ficha recuerda el tema de la conversación para resolver «el 130»; no cambia lo que recibe el cliente en estos guiones'), ...de2312(CAMPOS_2312_DESPEDIDA, 'punto 6c (23/12/2026): «gracias» con la conversación empezada se despide en lugar de volver a preguntar el producto'), ...de2312(CAMPOS_2312_SIGNO, 'punto 2a (23/12/2026): el «+54» ve «$ N» (con «pesos argentinos» la primera vez) en lugar de «ARS N»'), ...de2312(CAMPOS_2312_MONEDAACLARADA, 'punto 2a (23/12/2026): la ficha anota que ya se aclaró «pesos argentinos»')];
/**
 * QR DE COBRO REAL POR ENLACE (22/12/2026): el QR del comercio sale con `image.link` (el enlace que publica la consola) en lugar de `image.id` (media id de Meta), y el guardado de la imagen saliente suma la vía «enlace» (+2 nodos por flujo).
 * La declaración es lo más angosta posible: SOLO las hojas `image.id` y `image.link` del mensaje del QR (en `mensajes[1]` y, cuando la llamada a Meta no está ya cubierta por otra declaración del mismo turno, en la llamada que lo envía); nada más del mensaje
 * (pie, tipo, destinatario) se declara. Los 2 nodos nuevos se deshacen con el adaptador estructural `sinViaEnlace` (`pruebas/lib/via-enlace-del-guardado.ts`) y las llamadas de la rama del guardado de la imagen saliente no se registran en ninguno de los dos lados (ver `envolver`).
 * Cada fila es [guion, turno, índice de la llamada a Meta que envía el QR, o null si ese turno ya la declara entera otra tabla]. Una diferencia distinta NO queda cubierta y falla la paridad (prueba negada en `paridad.test.ts`).
 */
const QR_POR_ENLACE_AUTORIZADO = 'Andres (botón, 22/12/2026)';
const QR_POR_ENLACE_PORQUE = 'QR de cobro real por enlace (image.link desde la consola) en lugar de media id; vía enlace del guardado saliente, +2 nodos por flujo';
export const QR_POR_ENLACE: DiferenciaDeclarada[] = ([
  ['carrito-catalogo-web', 1, 3],
  ['carrito-catalogo-web', 2, null],
  ['carrito-catalogo-web', 5, 3],
  ['carrito-catalogo-web', 10, null],
  ['entrega-envio-bo', 7, null],
  ['entrega-recojo-y-confirmo', 5, null],
  ['miniCRM', 5, 5],
  ['qr-abierto-anular-b3a', 4, 5],
  ['qr-abierto-consulta-b3b', 4, 5],
  ['venta-bo-comprobante-sin-cotejo', 5, 5],
  ['venta-bo-comprobantes', 4, 5],
  ['venta-bo-valido', 5, 5]
] as const).flatMap(([guion, turno, llamada]) => ['mensajes[1].payload.image', ...(llamada === null ? [] : [`llamadas[${llamada}].cuerpo.image`])].flatMap((base) => ['id', 'link'].map((hoja): DiferenciaDeclarada => ({
  guion, turno, campo: `${base}.${hoja}`, porque: QR_POR_ENLACE_PORQUE, autorizadoPor: QR_POR_ENLACE_AUTORIZADO,
}))));
// Revisión del PR #1431: con el QR abierto y el carrito vacío, «gracias» se despide en lugar de reabrir el menú (la ficha no suma ese par al historial).
const CAMPOS_2312_DESPEDIDA_QR: FilasPorTurno = {
  'venta-bo-valido': [[7, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.text.body']], ['final', [`estado.sd.casabermejo.${'591' + '00000011'}.hist[8]`, `estado.sd.casabermejo.${'591' + '00000011'}.hist[9]`]]],
};
DIFERENCIAS_AUDITORIA_2312.push(...de2312(CAMPOS_2312_DESPEDIDA_QR, 'punto 6c (23/12/2026): «gracias» con el QR abierto y el carrito vacío es una despedida breve'));
// 24/12/2026 (PR siguiente al 1431, lista cerrada aprobada por Andres): con el modelo caído un saludo solo recibe la bienvenida sin pase ni aviso; el aviso interno del pase lleva el código de la falla; y «¿cómo pago?» con el QR abierto remite al QR ya enviado.
const DIFERENCIAS_2412: [string, number, string[]][] = [
  ['derivacion-por-motivo', 3, ['avisos[0]', 'ingesta[1].cuerpo.texto', 'ingesta[1].cuerpo.tipo', 'mensajes[0].payload.interactive', 'mensajes[0].payload.text', 'mensajes[0].payload.type']],
  ['derivacion-por-motivo', 4, ['avisos[0]', 'ingesta[1].cuerpo.texto', 'mensajes[0].payload.interactive.body.text']],
  ...[1, 2, 3].map((t): [string, number, string[]] => ['fallas-del-modelo', t, ['avisos[0].payload.template.components[0].parameters[0].text']]),
  ['qr-abierto-consulta-b3b', 6, ['ingesta[1].cuerpo.texto', 'mensajes[0].payload.text.body']],
];
// El turno 3 ya no pasa con recepción: su fila del `pase` dejó de ocurrir y se quita.
DIFERENCIAS_AUDITORIA_2312.splice(DIFERENCIAS_AUDITORIA_2312.findIndex((d) => d.guion === 'derivacion-por-motivo' && d.turno === 3 && d.campo === 'ingesta[1].cuerpo.pase'), 1);
DIFERENCIAS_AUDITORIA_2312.push(...DIFERENCIAS_2412.flatMap(([guion, turno, campos]) => campos.map((campo): DiferenciaDeclarada => ({ guion, turno, campo, porque: 'saludo con el modelo caído, código de la falla en el aviso y pago con el QR ya enviado (24/12/2026)', autorizadoPor: 'Andres (PR siguiente al 1431, 24/12/2026)' }))));

/**
 * DOS AVISOS AL COMERCIO (28/12/2026; orden y textos elegidos por Andres con botón): la consulta ya no sale con la plantilla de pedidos (cuyo texto fijo afirma un comprobante) sino, mientras las nuevas no estén APPROVED, con la de respaldo
 * de 4 y el comienzo «CONSULTA, no es un pedido»; por texto libre, los dos avisos llevan el MISMO texto de su plantilla nueva. SOLO cambia el aviso al comercio (y la llamada que lo envía): `modulos/pedidos/aviso-plantilla.test.ts` prueba la conducta.
 * Cada fila es `ruta del aviso` → `guion` → turnos.
 */
const DOS_AVISOS_2812: Record<string, Record<string, number[]>> = {
  'avisos[0].payload.template': { 'venta-bo-comprobantes': [10], 'venta-bo-comprobante-sin-cotejo': [1], 'carrito-catalogo-web': [9], 'argentina-alias-cotejos': [10, 11], 'argentina-alias-terminales': [12, 19, 26, 33, 40, 47], 'catalogo-caido': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], 'ubicacion-y-horario': [8, 9], 'derivacion-por-motivo': [1, 2, 5, 8, 9, 10, 11, 13, 14, 15], 'puerta': [2], 'fallas-del-modelo': [1, 2, 3, 8, 9], 'miniCRM': [7, 8, 10], 'corporativo-abre-ventana-b13': [1] },
  'llamadas[2].cuerpo.template': { 'carrito-catalogo-web': [9] },
  'llamadas[4].cuerpo.template': { 'catalogo-caido': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], 'ubicacion-y-horario': [8, 9], 'derivacion-por-motivo': [1, 5, 10, 11, 13], 'puerta': [2], 'fallas-del-modelo': [8, 9], 'miniCRM': [7, 8], 'corporativo-abre-ventana-b13': [1] },
  'llamadas[5].cuerpo.template': { 'argentina-alias-terminales': [12, 19] },
  'llamadas[8].cuerpo.template': { 'venta-bo-comprobante-sin-cotejo': [1], 'derivacion-por-motivo': [14, 15] },
  'llamadas[9].cuerpo.template': { 'venta-bo-comprobantes': [10], 'argentina-alias-cotejos': [10, 11], 'argentina-alias-terminales': [26, 33, 40, 47] },
};
export const DIFERENCIAS_DOS_AVISOS: DiferenciaDeclarada[] = Object.entries(DOS_AVISOS_2812).flatMap(([campo, guiones]) => Object.entries(guiones).flatMap(([guion, turnos]) => turnos.map((turno): DiferenciaDeclarada => ({
  guion, turno, campo, porque: 'dos avisos al comercio: consulta y confirmación, sin afirmar un comprobante que no llegó (28/12/2026)', autorizadoPor: 'Andres, orden y botón del 28/12/2026',
}))));
export const DIFERENCIAS_DECLARADAS: DiferenciaDeclarada[] = [...DIFERENCIAS_DOS_AVISOS, ...DIFERENCIAS_ANTERIORES, ...DIFERENCIAS_CUERPO_DEL_MODELO, ...DIFERENCIAS_HAIKU, ...DIFERENCIAS_SILVANA_CODIGO, ...DIFERENCIAS_SILVANA_RECIBE, ...DIFERENCIAS_AUDITORIA_2312, ...QR_POR_ENLACE];

// ------------------------------------------------------------------------------------------------ el miniCRM (dobles de Google Sheets)
const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '../../../..');
export const ID_PLANILLA = 'PlanillaDePruebaDeCasaBermejoParaElMiniCrm01';
type Col = { letra: string; titulo: string };
/** Los títulos de la fila 3 de la planilla, de la A a la T, del dato del tenant (los mismos que usa `crm.test.ts`). */
const TITULOS_PLANILLA: string[] = (() => {
  const mapa = (JSON.parse(readFileSync(join(RAIZ, 'admin/scripts/datos/casa-bermejo/casa-bermejo.json'), 'utf8')) as J)['crm'] as J;
  const todas: Col[] = [...Object.values(mapa['columnas'] as Record<string, Col>), ...Object.values(mapa['equipo'] as Record<string, Col>)];
  return todas.filter((c) => c.letra <= 'T').sort((a, b) => a.letra.localeCompare(b.letra)).map((c) => c.titulo);
})();
interface Planilla { dobles: Record<string, Doble>; escrituras: J[] }
/**
 * Una planilla de mentira. La búsqueda por teléfono solo devuelve una fila ya escrita para BETO (su primer turno ACTUALIZA); los demás teléfonos son filas nuevas («Agregar fila»).
 * Cada escritura se anota en `escrituras` (de a un turno).
 */
function planilla(): Planilla {
  const p: Planilla = { dobles: {}, escrituras: [] };
  const previa: J = { ...Object.fromEntries(TITULOS_PLANILLA.map((t) => [t, ''])), row_number: 7, 'ID Lead': 'LEAD-0900', 'Fecha Registro': '2026-10-01', 'Teléfono WhatsApp': BETO, 'Clasificación': 'Frío', 'Estado Comercial': 'Sin seguimiento', 'Origen / Canal': 'Chatbot WhatsApp IA' };
  // 17/12/2026: la búsqueda corre al final y una vez; el teléfono ya no viene en `ll.item` sino en el parámetro YA EVALUADO (lookupValue del primer filtro), como lo lee n8n.
  p.dobles['Buscar teléfono en planilla'] = (ll) => (String((((((ll.parametros['filtersUI'] as J | undefined) ?? {})['values'] as J[] | undefined) ?? [])[0] ?? {})['lookupValue'] ?? '') === BETO ? [{ ...previa }] : []);
  p.dobles['Leer IDs de la planilla'] = () => [{ row_number: 4, 'ID Lead': 'LEAD-1010' }];
  p.dobles['Leer encabezados de la planilla'] = () => [{ values: [TITULOS_PLANILLA] }];
  p.dobles['Agregar fila'] = (ll) => { p.escrituras.push({ nodo: 'Agregar fila', fila: ll.item }); return {}; };
  p.dobles['Actualizar fila'] = (ll) => { p.escrituras.push({ nodo: 'Actualizar fila', fila: ll.item }); return {}; };
  return p;
}

// ------------------------------------------------------------------------------------------------ correr un guion
const esCarrito = (p: Paso): p is PasoCarrito => 'carrito' in p;
const slug = (s: string): string => s.replace(/[^a-z0-9]+/gi, '-');

/** Cambia valores de «Config base» en un mundo ya armado (sirve para variar un dato de un paso a otro). */
function ponerBase(mundo: Mundo, base: Record<string, unknown>): void {
  const set = mundo.flujo.nodes.find((n) => n.name === 'Config base');
  const lista = (((set?.parameters as J | undefined)?.['assignments'] as J | undefined)?.['assignments'] as J[] | undefined) ?? [];
  for (const [nombre, valor] of Object.entries(base)) {
    const a = lista.find((x) => x['name'] === nombre);
    if (a) a['value'] = valor;
    else lista.push({ id: `cb_${nombre}`, name: nombre, type: typeof valor === 'number' ? 'number' : typeof valor === 'boolean' ? 'boolean' : 'string', value: valor });
  }
}
const BASE_PLANILLA = { planillaProspectosId: ID_PLANILLA, planillaProspectosHoja: 'Leads_CRM' };

const PARAMETROS_OCULTOS = ['headerParameters', 'sendHeaders', 'authentication', 'genericAuthType', 'nodeCredentialType', 'jsonBody', 'bodyParameters'];
const sinSecretos = (v: unknown): unknown => {
  if (typeof v === 'string') return v.replace(/Bearer\s+\S+/gi, 'Bearer [oculto]').replace(/(access_token|token)=[^&\s"']+/gi, '$1=[oculto]');
  if (Array.isArray(v)) return v.map(sinSecretos);
  if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v as J).map(([k, x]) => [k, sinSecretos(x)]));
  return v;
};
/** Siembra el paso de pedido (M3.4) en la ficha del teléfono, como `hablar` de `mundo.ts` (que no lo exporta): las fichas llegan con «¿Hacemos el pedido?» ya mostrado salvo `conPasoDePedido`. */
function sembrarPaso(m: Mundo, from: string): void {
  if (!/^\d{6,20}$/.test(from)) return;
  const mapa = ((m.sd['casabermejo'] ??= {}) as Record<string, J>);
  const previa = (mapa[from] ?? {}) as J;
  if (previa['pasoPedido'] === undefined) mapa[from] = { ultimoMs: m.ahora() - 1000, ...previa, pasoPedido: true };
}

/** La memoria de 24 h para el modelo (`kxRecientes`) hace que cada recuerdo de `hist` guarde la hora en que se dijo (`ms`). Es un dato de reloj, no de conducta: la conducta (qué ve el modelo) se prueba en
 *  `memoria-y-atributos.test.ts` y en `contexto-del-modelo.test.ts`; aquí se quita para que la paridad compare lo que importa (diferencia declarada, 20/12/2026, memoria de 24 h). */
function sinHoraDeRecuerdos<T>(valor: T): T {
  if (Array.isArray(valor)) return valor.map((x) => sinHoraDeRecuerdos(x)) as unknown as T;
  if (valor === null || typeof valor !== 'object') return valor;
  return Object.fromEntries(Object.entries(valor as Record<string, unknown>).map(([k, v]) => [k, k === 'hist' && Array.isArray(v) ? v.map((r) => (r !== null && typeof r === 'object' ? Object.fromEntries(Object.entries(r as Record<string, unknown>).filter(([c]) => c !== 'ms')) : r)) : sinHoraDeRecuerdos(v)])) as T;
}
/** Los nodos HTTP de la rama del guardado de la imagen saliente, por media id y por enlace: sus llamadas no entran en la red de paridad (ver `envolver`). */
const LLAMADAS_DEL_GUARDADO_SALIENTE = ['Pedir imagen a Meta (guardado saliente)', 'Descargar imagen de Meta (guardado saliente)', 'Descargar enlace (guardado saliente)', 'Guardar imagen enviada'];
export function correrGuion(flujo: Flujo, guion: Guion): ResultadoGuion {
  const crm = guion.planilla ? planilla() : null;
  /** Las llamadas a dobles del turno en curso (todas, en orden). */
  const llamadasDelTurno: J[] = [];
  const envolver = (dobles: Record<string, Doble>): void => {
    for (const nombre of Object.keys(dobles)) {
      const original = dobles[nombre] as Doble;
      dobles[nombre] = (ll: LlamadaDoble) => {
        const parametros = Object.fromEntries(Object.entries(ll.parametros).filter(([k]) => !PARAMETROS_OCULTOS.includes(k)));
        // Guardado de la imagen saliente (22/12/2026, QR por enlace, autorizado por Andres, botón del 22/12/2026): ANTES lo hace por media id (3 llamadas) y AHORA por enlace (2 llamadas), así que sus llamadas no se registran en ninguno de los dos lados
        // (el doble sí corre), para no correr los índices de `llamadas[n]` que siguen. Lo prueban su propia suite (`guardado-saliente.test.ts`, core) y las de armado.
        if (LLAMADAS_DEL_GUARDADO_SALIENTE.includes(ll.nodo)) return typeof original === 'function' ? original(ll) : original;
        llamadasDelTurno.push({ nodo: ll.nodo, metodo: ll.metodo, url: sinSecretos(ll.url), parametros: sinSecretos(parametros), cuerpo: sinSecretos(ll.cuerpo ?? null) } as J);
        return typeof original === 'function' ? original(ll) : original;
      };
    }
  };
  let vigentes: OpcionesGuion = { ...(guion.opciones ?? {}), ...(crm ? { base: { ...BASE_PLANILLA, ...(guion.opciones?.base ?? {}) } } : {}) };
  const sembrarFichas = (m: Mundo, fichas?: Record<string, J>): void => {
    if (!fichas) return;
    const mapa = ((m.sd['casabermejo'] ??= {}) as Record<string, J>);
    for (const [t, f] of Object.entries(fichas)) mapa[t] = { ultimoMs: m.ahora() - 1000, ...((mapa[t] ?? {}) as J), ...f };
  };
  const montar = (o: OpcionesGuion): Mundo => {
    const m = crear({ ...o, flujo });
    if (crm) Object.assign(m.dobles, crm.dobles);
    // El indicador de escritura es una llamada a Meta sin efecto en el turno (rama lateral y hoja): el arnés la deja pasar sin doble. Aquí lleva un doble vacío solo para que su cuerpo entre en la huella.
    if (!m.dobles['Indicador de escritura'] && flujo.nodes.some((n) => n.name === 'Indicador de escritura')) m.dobles['Indicador de escritura'] = () => ({});
    envolver(m.dobles);
    return m;
  };
  const mundo = montar(vigentes);
  sembrarFichas(mundo, vigentes.fichasPrevias);
  const turnos: Huella[] = [];
  const planes: (string | null)[] = [];
  let n = 0;
  /** El id del botón «Confirmar pedido» que salió en el turno anterior (lleva un sello del pedido que no se puede escribir de antemano): el marcador `@CONFIRMAR` de un paso lo toma de ahí. */
  let idConfirmar = 'sin-boton';
  for (const paso of guion.pasos) {
    n++;
    let reloj: number | undefined;
    if (paso.opciones) {
      const { base, ahoraMs, entregaPrevia, fichasPrevias, ...resto } = paso.opciones;
      reloj = ahoraMs;
      vigentes = { ...vigentes, ...resto, ...(base ? { base: { ...(vigentes.base ?? {}), ...base } } : {}) };
      if (Object.keys(resto).length > 0) Object.assign(mundo.dobles, montar(vigentes).dobles); // los dobles de las opciones nuevas; los del miniCRM vuelven a montarse con el mismo registro
      if (base) ponerBase(mundo, base);
      if (entregaPrevia) for (const t of [ANA, BETO, ARGENTINO]) sembrarEntrega(mundo, t, entregaPrevia);
      sembrarFichas(mundo, fichasPrevias);
    }
    if (reloj !== undefined) mundo.avanzar((reloj - mundo.ahora()) / 60_000);
    const opcionesTurno = { tolerarFallo: true, ...(reloj !== undefined ? { avanzarMin: 0 } : {}) };
    crm && (crm.escrituras.length = 0);
    llamadasDelTurno.length = 0;
    let t: ResultadoTurno;
    if (esCarrito(paso)) {
      const cabeceras = paso.cabeceras ?? { 'x-novuchat-numero': PID, 'x-novuchat-timestamp': String(mundo.ahora()), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` };
      const telCarrito = String(paso.carrito['telefono'] ?? '');
      if (vigentes.entregaPrevia) sembrarEntrega(mundo, telCarrito, vigentes.entregaPrevia);   // el cliente del carrito ya dio sus datos en una charla anterior
      if (vigentes.conPasoDePedido !== true) sembrarPaso(mundo, telCarrito);
      t = mundo.turno({ headers: cabeceras, body: paso.carrito }, { ...opcionesTurno, via: 'Carrito del catálogo' });
    } else {
      const id = `${slug(guion.nombre)}.${n}`;
      if (vigentes.conPasoDePedido !== true) sembrarPaso(mundo, paso.tel);
      const msgPaso = JSON.parse(JSON.stringify(paso.msg).replace('@CONFIRMAR', idConfirmar)) as J;
      t = mundo.turno(entrega(valorMeta(msgPaso, paso.tel, { wamid: paso.wamid ?? `wamid.PAR.${id}`, phoneId: paso.phoneId, contacto: paso.contacto }), paso.entrega ?? `entrega.PAR.${id}`), opcionesTurno);
    }
    idConfirmar = /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(t.mensajes.map((x) => JSON.stringify(x.payload)).join(' '))?.[1] ?? idConfirmar;
    // 17/12/2026: las tres lecturas de la planilla del miniCRM (Buscar teléfono, Leer IDs, Leer encabezados) cambiaron de orden entre ANTES y AHORA (la búsqueda va al final). Se reordenan SOLO esas tres, a un orden
    // canónico y en ambos lados; todo lo demás (mensajes, avisos, filas escritas, estado y las demás llamadas) se compara exacto y en orden.
    turnos.push(huellaDe(t, crm?.escrituras ?? [], normalizarLecturasDelCrm(llamadasDelTurno)));
    planes.push(((t.porNodo['Armar mensajes'] ?? [])[0]?.['plan'] as string | undefined) ?? null);
  }
  const repetidos = Object.fromEntries([...mundo.repetidos.entries()].map(([nodo, vistos]) => [nodo, [...vistos].sort()]));
  return { guion: guion.nombre, turnos, estado: canonico({ sd: sinHoraDeRecuerdos(mundo.sd), sdNodos: mundo.sdNodos, repetidos }), planes };
}

function huellaDe(t: ResultadoTurno, escrituras: J[], llamadas: J[]): Huella {
  const reg = (nodo: string): unknown[] => t.registro.filter((r) => r.nodo === nodo).map((r) => canonico(r.cuerpo ?? null));
  const envio = (e: ResultadoTurno['mensajes'][number]): J => ({ nodo: e.nodo, a: e.a, respaldo: e.respaldo, ok: e.ok, payload: canonico(e.payload) });
  return canonico({
    mensajes: t.mensajes.map(envio),
    avisos: t.avisos.map(envio),
    ingesta: t.registro.filter((r) => r.rol === 'ingesta').map((r) => ({ nodo: r.nodo, ok: r.ok, cuerpo: r.cuerpo ?? null })),
    modelo: reg('Conversar con el modelo'),
    cotejo: reg('Cotejar en el servidor'),
    guardarComprobante: reg('Guardar comprobante'),
    crm: escrituras.map((e) => ({ ...e })),
    esperas: t.esperas.map((e) => ({ nodo: e.nodo, segundos: e.segundos })),
    fallo: t.fallo ? { nodo: t.fallo.nodo, mensaje: t.fallo.mensaje } : null,
    llamadas: llamadas.map((l) => ({ ...l })),
    webhook: t.respuestasWebhook.map((r) => ({ nodo: r.nodo, codigo: r.codigo, respondWith: r.respondWith, cuerpo: r.cuerpo ?? null })),
  }) as Huella;
}

export const correrTodos = (flujo: Flujo, guiones: Guion[] = GUIONES): ResultadoGuion[] => guiones.map((g) => correrGuion(flujo, g));

// ------------------------------------------------------------------------------------------------ utilidades de los guiones
const msg = (tel: string, texto: string, op: Partial<PasoMensaje> = {}): PasoMensaje => ({ tel, msg: mTexto(texto), ...op });
const med = (tel: string, m: J, op: Partial<PasoMensaje> = {}): PasoMensaje => ({ tel, msg: m, ...op });
const toque = (tel: string, id: string, titulo: string, op: Partial<PasoMensaje> = {}): PasoMensaje => ({ tel, msg: mToque(id, titulo), ...op });
const lista = (tel: string, id: string, titulo: string, op: Partial<PasoMensaje> = {}): PasoMensaje => ({ tel, msg: mLista(id, titulo), ...op });
/** El último texto que escribió el cliente, tal como lo recibe el modelo. */
const ultimo = (ll: LlamadaDoble): string => { const c = ((ll.cuerpo?.['contents'] ?? []) as { parts: { text: string }[] }[]); return (c[c.length - 1]?.parts[0]?.text ?? '').replace(/^<<<\s*|\s*>>>$/g, '').trim(); };
/** Un modelo simulado que es función del TEXTO del cliente: la primera regla cuyo patrón coincide; si ninguna, `defecto`. Nunca depende de cuántas veces se lo llamó. */
const porTexto = (reglas: [RegExp, J | string][], defecto: J | string = modelo('Con gusto. ¿Qué pieza te interesa?')) => (ll: LlamadaDoble): J | string => {
  const t = ultimo(ll);
  for (const [re, r] of reglas) if (re.test(t)) return r;
  return defecto;
};
const BIL = [{ id: 'billetera-cuero', cantidad: 1 }];
/** El modelo sano de la venta: agrega la billetera y, ante un nombre con cifras de CI, lo devuelve como nombre (la captura real de la entrega la valida el código). */
// Reclamo del 14/12: el modelo devuelve el nombre tal como lo escribió el cliente («Mario luis quispe»), con el CI y el celular ya guardados.
const modeloNombreMinusculas = porTexto([[/^Mario luis quispe$/, modelo('Listo.', { lineas: BIL, entrega: { nombre: 'Mario luis quispe' } })], [/billetera|pagar/i, modelo('Con gusto, lo anoto.', { lineas: BIL })]], modelo('Con gusto, lo anoto.', { lineas: BIL }));
const modeloVenta = porTexto([[/^Ana P[eé]rez/, modelo('Listo.', { lineas: BIL, entrega: { nombre: 'Ana Pérez' } })], [/billetera|pagar/i, modelo('Con gusto, lo anoto.', { lineas: BIL })]], modelo('Con gusto, lo anoto.', { lineas: BIL }));
const IMG = (n: number, extra: J = {}): J => mImagen({ id: `media-comprobante-${n}`, caption: '', ...extra });
const cotejo = (estado: string, extra: J = {}): { statusCode: number; body: J } => ({ statusCode: 200, body: { estado, ...extra } });
const MONTO_DISTINTO = (leido: number, esperado: number, intentos: number): { statusCode: number; body: J } => cotejo(intentos >= 3 ? 'en_revision' : 'reintentar', {
  motivo: 'monto_distinto', importe: esperado, montoLeido: leido, montoEsperado: esperado, diferencia: Math.round((leido - esperado) * 100) / 100, intentos, intentosRestantes: Math.max(0, 3 - intentos), ...(intentos >= 3 ? { avisarComercio: true } : {}),
});

// ------------------------------------------------------------------------------------------------ los guiones
/** Los pasos de una venta por texto en Bolivia hasta el QR (el celular y la cédula son de prueba). */
const hastaElQr = (t: string = ANA): Paso[] => [
  msg(t, 'quiero una billetera'),
  toque(t, 'entrega:retiro', 'Recojo en tienda'),
  msg(t, 'Ana Pérez 4412345 ' + CELULAR_BO, { nota: 'resumen con «Confirmar pedido»' }),
  toque(t, '@CONFIRMAR', 'Confirmar pedido', { nota: 'sale el QR del comercio' }),
];

const tel = (n: number): string => `591000000${String(n).padStart(2, '0')}`;
const AR = ARGENTINO;
const ALIAS = 'casa.bermejo.pagos';
const FAMILIA_BO = [{ id: 'billetera-cuero', cantidad: 1 }];
/** El resultado del servidor al pedir el alias (abierto, con vencimiento fijo respecto del reloj del arnés). */
const aliasAbierto = (extra: J = {}): { statusCode: number; body: J } => ({ statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 45000000, moneda: 'ARS', venceEn: new Date(AHORA_G + 30 * 60_000 + 3 * 60 * 60_000).toISOString(), reutilizado: false, ...extra } });
const AHORA_G = Date.UTC(2026, 9, 5, 14, 0, 0);
const codigoAlias = (c: string, extra: J = {}): { statusCode: number; body: J } => ({ statusCode: 200, body: { codigo: c, intentosRestantes: 2, reintento: false, ...extra } });
const itemAr = { ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const CAT_AR = catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [itemAr as J]);
const COMPROBANTE_AR = { ...COMPROBANTE, monto: '450.000,00', cuentaDestino: '', alias: ALIAS, operacion: 'OP123456' };
/** Un teléfono de Argentina propio de cada caso (cada ficha tiene su propio alias). */
const arTel = (n: number): string => ['54', '9', '11', `555${n}`, '0001'].join('');
/** Argentina hasta el pedido anotado: envío por pasos, resumen y «quiero pagar» (el pedido queda sin cobro y se ofrece «Pagar»). */
const arHastaElPedido = (t: string = AR, opPagar: Partial<PasoMensaje> = {}): Paso[] => [
  msg(t, 'una billetera'),
  toque(t, 'entrega:envio', 'Envío'),
  msg(t, 'Córdoba, Río Cuarto, Av. Sabattini 120', { nota: 'provincia, ciudad y dirección en un mensaje' }),
  msg(t, 'Ana Pérez 30123456 ' + CELULAR_AR, { nota: 'nombre, DNI y celular' }),
  msg(t, 'quiero pagar', { nota: 'pedido anotado sin cobro: aviso a recepción y botón «Pagar»', ...opPagar }),
];
const OPC_AR: OpcionesGuion = { catalogo: CAT_AR, modeloDice: modeloVenta, medio: { clasificacion: COMPROBANTE_AR }, cobroPorAlias: undefined } as OpcionesGuion;
delete (OPC_AR as J)['cobroPorAlias'];
const cuerpoCarrito = (op: J = {}): J => ({
  tipo: 'carrito', tenantId: 'casa-bermejo', telefono: ANA, accion: 'responder', pedidoId: 'cat_par_1', conversacionId: `wa_${ANA}`, ventanaAbierta: true,
  items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 450, precioCentavos: 45000 }],
  total: 450, moneda: 'BOB', mercado: 'BO', catalogo: 'externo', entrega: 'retiro', costoEnvio: 0, direccion: '', nota: '', descartados: [], ...op,
});
const carrito = (op: J = {}, extra: Partial<PasoCarrito> = {}): PasoCarrito => ({ carrito: cuerpoCarrito(op), ...extra });
const ENTREGA_PREVIA = { nombre: 'Ana Pérez', documento: '4412345', celular: CELULAR_BO };
const MENSAJE_A = ['Hola, quiero comprar estos productos:', '1 x Billetera de cuero (cód. billetera-cuero): Bs 450 c/u, subtotal Bs 450', '2 x Llavero de llama (cód. llavero-llama): Bs 36 c/u, subtotal Bs 72', 'Total referencial: Bs 522', 'El precio final y el envío se confirman por WhatsApp'].join('\n');
const pieza = (id: string, nombre: string, area: string, precio: number, extra: J = {}): J => ({ id, nombre, descripcion: nombre, area, precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 10, disponible: true, ...extra });
const CAT_AGOTADO = catalogoOk({}, [pieza('tv', 'Televisor', 'Televisores', 14017), pieza('cargador-celular', 'Cargador de Celular', 'Celulares · Accesorios', 90, { stock: 0, disponible: false }), pieza('audifonos-bt', 'Audífonos Bluetooth', 'Audio · Audífonos', 150, { stock: 0 })] as J[]);
const CAIDAS: [string, NonNullable<Opciones['catalogo']>][] = [
  ['credencial', { statusCode: 401, body: { error: 'no_autorizado' } }],
  ['mercado_invalido', { statusCode: 400, body: { error: 'mercado' } }],
  ['respuesta_invalida', { statusCode: 200, body: { cosa: 'rara' } }],
  ['version_no_soportada', catalogoOk({ version: 2 })],
  ['moneda_distinta', catalogoOk({ moneda: 'USD' })],
  ['sin_cotizacion_503', { statusCode: 503, body: { error: 'sin_cotizacion' } }],
  ['interno_500', { statusCode: 500, body: { error: 'interno' } }],
  ['limite_429', { statusCode: 429, body: { error: 'limite' } }],
  ['version_404', { statusCode: 404, body: { error: 'no_encontrado' } }],
  ['cotizacion_vencida', catalogoOk({ cotizacion: { id: 'c1', par: 'USD/BOB', valor: 12, fecha: '2026-10-05', fuente: 'prueba', estado: 'ultimo_verificado' } })],
  ['sin_catalogo', catalogoOk({}, [])],
];
const DIR = 'Calle Ejemplo 123, zona Centro, Ciudad de Prueba';
const MAPA = 'https://maps.app.goo.gl/EjemploDePrueba1';
const HORARIO = 'lunes a sábado de 9 a 19';
const ENLACE_GRUPO = 'https://chat.whatsapp.com/' + 'AbCdEfGhIjKlMnOp';
const IMAGEN_GRUPO = 'https://storage.googleapis.com/almacen-de-ejemplo/medios/grupo-whatsapp.png';
/** Las opciones del mundo en su estado «normal»: sirve para que un paso con una falla no deje la falla puesta en los pasos que siguen (las opciones de un paso siguen vigentes). */
const NORMAL = (): OpcionesGuion => ({ modeloDice: modeloVenta, panel: panelOk(), ingesta: { ok: true }, catalogo: catalogoOk(), cotejo: undefined, envio: {}, aviso: 'acepta', medio: { clasificacion: COMPROBANTE } });
const con = (o: OpcionesGuion = {}): OpcionesGuion => ({ ...NORMAL(), ...o });
const MODELO_DERIVACION = porTexto([
      [/quiero hablar|persona/i, modelo('Una persona del equipo se encargará.', { quiereHablar: true })],
      [/cuero genuino/i, modelo('Lo siento, no tengo esa información.', { lineas: FAMILIA_BO })],
      [/corporativ|empresa|mayor/i, modelo('Con gusto.', { quiereHablar: true })],
      [/^quiero una billetera/i, modelo('Con gusto, lo anoto.', { lineas: FAMILIA_BO })],
    ]);
const conD = (o: OpcionesGuion = {}): OpcionesGuion => con({ modeloDice: MODELO_DERIVACION, ...o });
const BLOQUEADO = { ok: true, atencion: { estado: 'bloqueado' } };
const OPERADOR = { ok: true, atencion: { estado: 'operador', avisarRecepcion: 'operador' } };

/** Los pasos sin opciones propias vuelven al estado normal del mundo (para que la falla de un paso no se arrastre al siguiente). */
const normales = (pasos: Paso[], normal: (o?: OpcionesGuion) => OpcionesGuion = con): Paso[] => pasos.map((p) => (p.opciones ? p : { ...p, opciones: normal() }));
const GUIONES_BASE: Guion[] = [
  {
    nombre: 'venta-bo-valido',
    descripcion: 'saludo, pedido de una billetera, recojo, resumen, QR del comercio y comprobante válido',
    opciones: { modeloDice: modeloVenta, medio: { clasificacion: COMPROBANTE } },
    pasos: [msg(ANA, 'hola'), ...hastaElQr(), med(ANA, IMG(1), { opciones: { panel: panelConQr(450) }, nota: 'comprobante válido (el servidor no manda código)' }), msg(ANA, 'gracias')],
  },
  {
    nombre: 'venta-bo-comprobantes',
    descripcion: 'con el QR abierto: monto distinto (intentos 1, 2 y 3), ilegible, repetido, aproximado y válido; el texto nombra todas las diferencias',
    opciones: { modeloDice: modeloVenta, medio: { clasificacion: COMPROBANTE } },
    pasos: [
      ...hastaElQr(),
      med(ANA, IMG(1), { opciones: { panel: panelConQr(450), cotejo: MONTO_DISTINTO(50, 450, 1) }, nota: 'monto distinto, 1.er intento' }),
      med(ANA, IMG(2), { opciones: { cotejo: MONTO_DISTINTO(60, 450, 2) }, nota: '2.º intento' }),
      med(ANA, IMG(3), { opciones: { cotejo: MONTO_DISTINTO(70, 450, 3) }, nota: '3.er intento: en revisión' }),
      med(ANA, IMG(4), { opciones: { cotejo: cotejo('reintentar', { motivo: 'monto_menor', motivos: ['fecha_anterior', 'monto_menor', 'cuenta_distinta'], importe: 450, montoLeido: 50 }) }, nota: 'tres diferencias a la vez: cuenta, monto y fecha' }),
      med(ANA, IMG(5), { opciones: { cotejo: cotejo('reintentar', { motivo: 'ilegible', importe: 450 }) }, nota: 'ilegible: pide una foto más nítida' }),
      med(ANA, IMG(6), { opciones: { cotejo: cotejo('ya_resuelto') }, nota: 'repetido' }),
      med(ANA, IMG(7), { opciones: { cotejo: cotejo('aproximado', { importe: 450, avisarComercio: true }) }, nota: 'aproximado' }),
      med(ANA, IMG(8), { opciones: { cotejo: cotejo('valido', { importe: 450, avisarComercio: true }) }, nota: 'válido' }),
    ],
  },
  {
    nombre: 'venta-bo-comprobante-sin-cotejo',
    descripcion: 'comprobante sin pedido, con el cotejo caído y con la imagen que no es un comprobante',
    opciones: { modeloDice: modeloVenta, medio: { clasificacion: COMPROBANTE } },
    pasos: [
      med(tel(41), IMG(1), { nota: 'comprobante sin un pedido con QR abierto' }),
      ...hastaElQr(tel(42)),
      med(tel(42), IMG(2), { opciones: { panel: panelConQr(450), cotejo: 'cae' }, nota: 'el servidor de cotejo cae' }),
      med(tel(42), IMG(3), { opciones: { cotejo: cotejo('tardio', { importe: 450, avisarComercio: true }) }, nota: 'tardío: sin cotejo con causa' }),
      med(tel(43), IMG(4), { opciones: { medio: { clasificacion: { categoria: 'otro', texto: '' } } }, nota: 'una foto que no es un comprobante' }),
    ],
  },
  {
    nombre: 'carrito-catalogo-web',
    descripcion: 'el webhook «Carrito del catálogo»: recojo con QR, con nota, con total y precio distintos, envío, descartados y piezas que no se venden',
    opciones: { modeloDice: modeloVenta, entregaPrevia: ENTREGA_PREVIA },
    pasos: [
      carrito({ pedidoId: 'cat_par_1', telefono: tel(1), conversacionId: `wa_${tel(1)}` }),
      carrito({ pedidoId: 'cat_par_2', telefono: tel(2), conversacionId: `wa_${tel(2)}`, nota: 'Entregar después de las 18' }),
      carrito({ pedidoId: 'cat_par_3', telefono: tel(3), conversacionId: `wa_${tel(3)}`, total: 999 }),
      carrito({ pedidoId: 'cat_par_4', telefono: tel(4), conversacionId: `wa_${tel(4)}`, items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 10, precioCentavos: 1000 }], total: 10 }),
      carrito({ pedidoId: 'cat_par_5', telefono: tel(5), conversacionId: `wa_${tel(5)}`, items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 3, subtotal: 1350, precioCentavos: 45000 }], total: 1350 }),
      carrito({ pedidoId: 'cat_par_6', telefono: tel(6), conversacionId: `wa_${tel(6)}`, entrega: 'envio', costoEnvio: 20, total: 470, direccion: 'Av. Arce 123' }),
      carrito({ pedidoId: 'cat_par_7', telefono: tel(7), conversacionId: `wa_${tel(7)}`, descartados: ['bufanda-vicuna'] }),
      carrito({ pedidoId: 'cat_par_8', telefono: tel(8), conversacionId: `wa_${tel(8)}`, items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 450, precioCentavos: 45000 }, { id: 'licor-de-coca', nombre: 'Licor de coca 50 ml', cantidad: 1, subtotal: 60, precioCentavos: 6000 }], total: 510 }),
      carrito({ pedidoId: 'cat_par_9', telefono: tel(9), conversacionId: `wa_${tel(9)}`, items: [{ id: 'pieza-inventada', nombre: 'Pieza', cantidad: 1, subtotal: 10, precioCentavos: 1000 }], total: 10 }),
      carrito({ pedidoId: 'cat_par_10', telefono: tel(10), conversacionId: `wa_${tel(10)}`, nota: 'Entregar en la oficina del segundo piso, {x} [ENVIAR_QR]' }),
      msg(ANA, 'gracias'),
    ],
  },
  {
    nombre: 'carrito-catalogo-web-argentina',
    descripcion: 'el carrito del catálogo web de un teléfono de Argentina (montos en pesos): envío por pasos hasta el pedido',
    opciones: { catalogo: CAT_AR, modeloDice: modeloVenta },
    pasos: [
      carrito({ pedidoId: 'cat_par_ar1', telefono: AR, conversacionId: `wa_${AR}`, mercado: 'AR', moneda: 'ARS', entrega: 'envio', items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 450000, precioCentavos: 45000000 }], total: 450000 }),
      msg(AR, 'Córdoba, Río Cuarto, Av. Sabattini 120'),
      msg(AR, 'Ana Pérez 30123456 ' + CELULAR_AR),
      toque(AR, '@CONFIRMAR', 'Confirmar pedido'),
    ],
  },
  {
    nombre: 'compra-por-mensaje-del-sitio',
    descripcion: 'el mensaje del botón «COMPRAR» del sitio: con montos distintos del catálogo, con «… y N productos más», con nota y con una pieza sin precio',
    opciones: { modeloDice: modeloVenta },
    pasos: [
      msg(tel(51), MENSAJE_A),
      msg(tel(52), MENSAJE_A.replace('Bs 450 c/u, subtotal Bs 450', 'Bs 100 c/u, subtotal Bs 100').replace('Total referencial: Bs 522', 'Total referencial: Bs 172'), { nota: 'montos distintos del catálogo' }),
      msg(tel(53), ['Hola, quiero comprar estos productos:', '1 x Billetera de cuero (cód. billetera-cuero): Bs 450 c/u, subtotal Bs 450', '… y 3 productos más (se detallan por WhatsApp)', 'Total referencial: Bs 450', 'El precio final y el envío se confirman por WhatsApp'].join('\n'), { nota: 'N productos más' }),
      msg(tel(54), ['Hola, quiero comprar estos productos:', '1 x Billetera de cuero (cód. billetera-cuero): Bs 450 c/u, subtotal Bs 450', 'Nota: Entregar después de las 18', 'El precio final y el envío se confirman por WhatsApp'].join('\n'), { nota: 'con nota' }),
      msg(tel(55), ['Hola, quiero comprar estos productos:', '1 x Billetera de cuero (cód. billetera-cuero): Bs 450 c/u, subtotal Bs 450', '1 x TAPIZ ARTESANAL (cód. tapiz-artesanal): precio a consultar', 'El precio final y el envío se confirman por WhatsApp'].join('\n'), { nota: 'pieza sin precio' }),
    ],
  },
  {
    nombre: 'entrega-envio-bo',
    descripcion: 'envío en Bolivia por pasos: departamento (lista), ciudad y aclaración, nombre y cédula; resumen, «Corregir datos» y QR',
    opciones: { modeloDice: modeloVenta },
    pasos: [
      msg(ANA, 'quiero una billetera'),
      toque(ANA, 'entrega:envio', 'Envío'),
      lista(ANA, 'dep:cb', 'Cochabamba'),
      msg(ANA, 'Cochabamba, oficina Zona Sur'),
      msg(ANA, 'Ana Pérez 4412345 ' + CELULAR_BO, { nota: 'resumen con «Confirmar pedido» y «Corregir datos»' }),
      toque(ANA, 'pedido:confirmar:viejo', 'Confirmar pedido', { nota: 'un toque viejo no confirma' }),
      msg(ANA, 'Confirmo', { nota: '«Confirmo» a secas' }),
      toque(ANA, 'pedido:corregir', 'Corregir datos'),
      lista(ANA, 'dep:lp', 'La Paz'),
      msg(ANA, 'La Paz, Sopocachi'),
      msg(ANA, 'Ana Pérez 4412345 ' + CELULAR_BO),
      toque(ANA, '@CONFIRMAR', 'Confirmar pedido', { nota: 'el QR sale con el envío' }),
    ],
  },
  {
    nombre: 'entrega-recojo-y-confirmo',
    descripcion: 'recojo en tienda: «Confirmo» escrito a secas antes y después de los datos, y el toque del botón',
    opciones: { modeloDice: modeloVenta },
    pasos: [
      msg(BETO, 'quiero una billetera'),
      msg(BETO, 'Confirmo'),
      toque(BETO, 'entrega:retiro', 'Recojo en tienda'),
      msg(BETO, 'Beto Gómez 5512345 ' + CELULAR_BO),
      msg(BETO, 'Confirmo'),
      toque(BETO, '@CONFIRMAR', 'Confirmar pedido'),
      toque(BETO, '@CONFIRMAR', 'Confirmar pedido', { nota: 'el mismo botón otra vez' }),
    ],
  },
  {
    nombre: 'nombre-pedido-sin-bucle-14-12',
    descripcion: 'reclamo de Andres (14/12): con el CI y el celular ya dados, el nombre en minúsculas o mezclado («Mario luis quispe») se acepta a la primera',
    opciones: { modeloDice: modeloNombreMinusculas },
    pasos: [
      msg(tel(91), 'quiero una billetera'),
      toque(tel(91), 'entrega:retiro', 'Recojo en tienda'),
      msg(tel(91), '5512345 ' + CELULAR_BO, { nota: 'CI y celular sin nombre: el asistente pide solo el nombre' }),
      msg(tel(91), 'Mario luis quispe', { nota: 'ANTES: vuelve a pedir el nombre; AHORA: lo guarda y sale el resumen' }),
    ],
  },
  {
    nombre: 'argentina-pedido-sin-cobro',
    descripcion: 'Argentina: el pedido queda anotado sin cobro real (montos en ARS), con aviso a recepción y el botón «Pagar»; y con el aviso rechazado',
    opciones: OPC_AR,
    pasos: [...arHastaElPedido(AR), ...arHastaElPedido(arTel(1), { opciones: { aviso: 'error' }, nota: 'Meta rechaza el aviso a recepción: no se ofrece «Pagar»' })],
  },
  {
    nombre: 'argentina-alias-abierto',
    descripcion: 'Argentina: «Pagar» pide el alias (abierto, con monto y minutos), se repite idempotente y el texto «pagar» sigue valiendo',
    opciones: OPC_AR,
    pasos: [...arHastaElPedido(), toque(AR, 'pedido:alias', 'Pagar', { opciones: { cancelar: aliasAbierto() }, nota: 'pedirAliasArs: abierto' }), msg(AR, 'quiero pagar', { opciones: { cancelar: aliasAbierto({ reutilizado: true }) }, nota: 'idempotente' })],
  },
  {
    nombre: 'argentina-alias-cotejos',
    descripcion: 'Argentina con el alias abierto: comprobante con monto distinto, alias distinto, ilegible, repetido y ok (cotejarAliasArs)',
    opciones: OPC_AR,
    pasos: [
      ...arHastaElPedido(),
      toque(AR, 'pedido:alias', 'Pagar', { opciones: { cancelar: aliasAbierto() } }),
      med(AR, IMG(1), { opciones: { cotejo: codigoAlias('monto_distinto', { montoLeidoCentavos: 5000000 }) }, nota: 'monto distinto' }),
      med(AR, IMG(2), { opciones: { cotejo: codigoAlias('alias_distinto') }, nota: 'alias distinto' }),
      med(AR, IMG(3), { opciones: { cotejo: codigoAlias('ilegible') }, nota: 'ilegible' }),
      med(AR, IMG(4), { opciones: { cotejo: codigoAlias('repetido') }, nota: 'repetido' }),
      med(AR, IMG(5), { opciones: { cotejo: codigoAlias('ok') }, nota: 'ok: llegó y los datos coinciden' }),
    ],
  },
  {
    nombre: 'argentina-alias-terminales',
    descripcion: 'Argentina, un teléfono por caso: el alias apagado (409 cerrado), la caída del servidor, el alias vencido, en revisión y los comprobantes que el servidor no puede cotejar; recepción coordina con el botón',
    opciones: OPC_AR,
    pasos: [
      ...arHastaElPedido(arTel(2)),
      msg(arTel(2), 'pagar', { opciones: { cancelar: { statusCode: 409, body: { error: 'cerrado' } } }, nota: '409 cerrado' }),
      ...arHastaElPedido(arTel(3)),
      msg(arTel(3), 'pagar', { opciones: { cancelar: 'cae' }, nota: 'caída al pedir el alias' }),
      med(arTel(3), IMG(1), { opciones: { cotejo: 'cae' }, nota: 'comprobante sin alias abierto' }),
      ...arHastaElPedido(arTel(4)),
      msg(arTel(4), 'pagar', { opciones: { cancelar: { statusCode: 200, body: { estado: 'vencido', montoCentavos: 45000000, moneda: 'ARS', reutilizado: true } } }, nota: 'el servidor dice vencido' }),
      ...arHastaElPedido(arTel(5)),
      msg(arTel(5), 'pagar', { opciones: { cancelar: aliasAbierto() } }),
      med(arTel(5), IMG(2), { opciones: { cotejo: codigoAlias('vencido') }, nota: 'comprobante: vencido' }),
      ...arHastaElPedido(arTel(6)),
      msg(arTel(6), 'pagar', { opciones: { cancelar: aliasAbierto() } }),
      med(arTel(6), IMG(3), { opciones: { cotejo: codigoAlias('en_revision') }, nota: 'comprobante: en revisión' }),
      ...arHastaElPedido(arTel(7)),
      msg(arTel(7), 'pagar', { opciones: { cancelar: aliasAbierto() } }),
      med(arTel(7), IMG(4), { opciones: { cotejo: { statusCode: 409, body: { error: 'sin_pedido' } } }, nota: 'el servidor no encuentra el pedido' }),
      ...arHastaElPedido(arTel(8)),
      msg(arTel(8), 'pagar', { opciones: { cancelar: aliasAbierto() } }),
      med(arTel(8), IMG(5), { opciones: { cotejo: codigoAlias('pagado') }, nota: 'un código inventado' }),
    ],
  },
  {
    nombre: 'catalogo-caido',
    descripcion: 'el catálogo caído por cada motivo de ceVendibles: defecto (con alerta cada 6 h) o transitorio, el aviso y el mensaje al cliente',
    opciones: { modeloDice: modeloVenta },
    pasos: [
      ...CAIDAS.map(([motivo, cat], i) => msg(tel(10 + i), 'quiero una billetera', { opciones: { catalogo: cat }, nota: `catálogo caído: ${motivo}` })),
      msg(tel(30), 'quiero una billetera', { nota: 'mismo defecto dentro de las 6 h: no vuelve a alertar' , opciones: { catalogo: CAIDAS[0]![1] } }),
      msg(tel(32), 'quiero una billetera', { opciones: { ahoraMs: Date.UTC(2026, 9, 5, 21, 0, 0), catalogo: CAIDAS[0]![1] }, nota: 'pasadas las 6 h vuelve a alertar' }),
    ],
  },
  {
    nombre: 'catalogo-agotado',
    descripcion: 'lo agotado se nombra con su nombre del catálogo, con errata y como stock 0; lo que no existe «no figura»',
    opciones: { catalogo: CAT_AGOTADO, modeloDice: modelo('Con gusto.') as OpcionesGuion['modeloDice'] },
    pasos: [
      msg(ANA, '¿Tienen cargador de celular?'),
      msg(ANA, '¿tienen cargador de selular?'),
      msg(ANA, '¿tienen audifonos bluetooth?'),
      msg(ANA, '¿tienen una guitarra?'),
    ],
  },
  {
    nombre: 'coincidencias-ambiguas',
    descripcion: 'dos piezas casan con lo que dice el cliente: el código pregunta «¿Cuál de ellas…?» y no elige; luego la oferta, el asiento («sí, la quiero») y la errata que nombra una sola',
    opciones: {
      catalogo: catalogoOk({}, [...CATALOGO.filter((c) => c.activo && typeof (c as J)['precio'] === 'number').map((c) => ({ ...c, precioCentavos: Math.round(((c as J)['precio'] as number) * 100), stock: 10, disponible: true })), pieza('billetera-tela', 'Billetera de tela', 'Accesorios · Billeteras', 200)] as J[]),
      modeloDice: porTexto([[/de cuero|biletera|billetera/i, modelo('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] })], [/bufanda/i, modelo('Con gusto.', { lineas: [{ id: 'bufanda-vicuna', cantidad: 1 }] })], [/llavero|biletra/i, modelo('Con gusto.', { lineas: [{ id: 'llavero-llama', cantidad: 1 }] })]]),
    },
    pasos: [
      msg(ANA, 'quiero una biletera', { nota: 'ambigua: pregunta cuál' }),
      msg(ANA, 'la de cuero', { nota: 'elige' }),
      msg(BETO, '¿tienen bufanda?', { nota: 'una oferta' }),
      msg(BETO, 'sí, la quiero', { nota: 'asiento de la oferta' }),
      msg(BETO, 'no la quiero', { nota: 'un rechazo no arma' }),
      msg(tel(44), '¿tienen una biletra?', { nota: 'errata que nombra una sola' }),
      msg(tel(44), 'quiero pagar'),
    ],
  },
  {
    nombre: 'ubicacion-y-horario',
    descripcion: 'dónde queda la tienda y el horario: con el dato completo (botón al mapa), solo la dirección, solo el mapa, un mapa roto y sin dato (deriva)',
    opciones: { modeloDice: modelo('Estamos en Av. Inventada 999 y aquí está el mapa: https://maps.app.goo.gl/Inventado') as OpcionesGuion['modeloDice'], base: { ubicacionTienda: DIR, mapaTienda: MAPA, horarioTienda: HORARIO } },
    pasos: [
      msg(tel(61), 'dónde queda'),
      msg(tel(61), 'cual es la direccion'),
      msg(tel(61), '¿a qué hora abren?'),
      msg(tel(61), 'ubicacion y horario por favor'),
      msg(tel(62), 'dónde queda', { opciones: { base: { ubicacionTienda: DIR, mapaTienda: '', horarioTienda: '' } }, nota: 'solo la dirección' }),
      msg(tel(63), 'dónde queda', { opciones: { base: { ubicacionTienda: '', mapaTienda: MAPA, horarioTienda: '' } }, nota: 'solo el mapa' }),
      msg(tel(64), 'dónde queda', { opciones: { base: { ubicacionTienda: DIR, mapaTienda: 'http://maps.app.goo.gl/x' } }, nota: 'mapa sin https: no se usa' }),
      msg(tel(65), 'dónde queda', { opciones: { base: { ubicacionTienda: '', mapaTienda: '', horarioTienda: '' } }, nota: 'sin dato: deriva (ubicacion_sin_dato)' }),
      msg(tel(66), '¿a qué hora abren?', { nota: 'sin horario: deriva (horario_sin_dato)' }),
      msg(tel(67), 'dónde queda', { opciones: { base: { ubicacionTienda: DIR, mapaTienda: MAPA, tratamiento: 'usted' } }, nota: 'en usted' }),
    ],
  },
  {
    nombre: 'grupo-de-whatsapp',
    descripcion: 'el grupo de WhatsApp: imagen del QR con el enlace en el pie y, sin enlace cargado, el texto sin promesas',
    opciones: { base: { grupoEnlace: ENLACE_GRUPO, grupoImagen: IMAGEN_GRUPO } },
    pasos: [
      msg(ANA, '¿Tienen grupo de WhatsApp?'),
      msg(ANA, 'hay grupo de wsp?'),
      msg(ANA, '¿Tienen grupo de WhatsApp?', { opciones: { base: { grupoEnlace: ENLACE_GRUPO, grupoImagen: '', tratamiento: 'usted' } }, nota: 'sin imagen y en usted' }),
      msg(BETO, '¿Tienen grupo de WhatsApp?', { opciones: { base: { grupoEnlace: '', grupoImagen: '' } }, nota: 'sin grupo cargado' }),
    ],
  },
  {
    nombre: 'derivacion-por-motivo',
    descripcion: 'la derivación a recepción por cada motivo alcanzable con un teléfono propio: aviso con su motivo y mensaje con el botón',
    opciones: { modeloDice: MODELO_DERIVACION },
    pasos: [
      msg(tel(71), 'quiero hablar con una persona', { nota: 'quiere_hablar' }),
      msg(tel(72), '¿La billetera es de cuero genuino?', { opciones: conD({ fichasPrevias: { [tel(72)]: { carrito: [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }] } } }), nota: 'no_sabe: el modelo dice que no tiene el dato' }),
      msg(tel(73), 'hola', { opciones: conD({ modeloDice: 'cae' }), nota: 'modelo_caido' }),
      msg(tel(73), 'quiero una billetera', { opciones: conD({ modeloDice: 'cae' }), nota: 'modelo_caido, otra vez' }),
      msg(tel(74), 'quiero una billetera', { opciones: conD({ catalogo: 'cae' }), nota: 'sin_configuracion: el catálogo no se pudo leer' }),
      msg(tel(85), 'hola', { nota: 'sin_avance: tres mensajes sin saber qué pieza busca' }),
      msg(tel(85), 'hola?'),
      msg(tel(85), 'hmm'),
      msg(EXTRANJERO, 'hola', { nota: 'otro_pais' }),
      msg(tel(75), 'necesito factura a nombre de mi empresa', { nota: 'factura' }),
      msg(tel(76), 'quiero comprar al por mayor para mi empresa, regalos corporativos', { nota: 'corporativo' }),
      msg(tel(77), 'quiero el tapiz mujer río', { nota: 'pieza sin precio' }),
      msg(tel(78), 'hola', { opciones: conD({ ingesta: OPERADOR }), nota: 'atencion_humana (uso extendido)' }),
      med(tel(79), IMG(1), { opciones: conD({ medio: { clasificacion: COMPROBANTE } }), nota: 'comprobante_sin_cobro' }),
      med(tel(80), IMG(2), { opciones: conD({ medio: { clasificacion: { categoria: 'pago_con_problema', texto: 'Transferencia fallida' } } }), nota: 'pago con problema' }),
    ],
  },
  {
    nombre: 'qr-sin-imagen-del-comercio',
    descripcion: 'el comercio sin imagen de QR cargada: nunca sale un QR sin su imagen; el pedido queda anotado sin cobro y recepción coordina',
    // «Sin imagen de QR» son las dos formas: sin `venta.mediaIdQr` (la de ANTES) y sin `cobro.qr.url` (la de AHORA, QR por enlace del 22/12/2026); ANTES no lee `cobro.qr`, así que el mismo panel sirve a los dos lados.
    opciones: { modeloDice: modeloVenta, panel: panelOk({ venta: {}, cobro: { activo: true, qr: {}, pendiente: false, regla: 2 } }) },
    pasos: hastaElQr(tel(86)),
  },
  {
    nombre: 'baja-e-identidad',
    descripcion: 'la baja («no me escribas más», «stop», «dame de baja»), el aviso de baja con el QR abierto, volver a escribir y «¿eres una IA?»',
    opciones: { modeloDice: modeloVenta },
    pasos: [
      msg(tel(81), 'no me escribas más'),
      msg(tel(81), 'hola, quiero una billetera', { nota: 'vuelve después de la baja' }),
      msg(tel(82), 'dame de baja', { opciones: { base: { tratamiento: 'usted' } } }),
      msg(tel(83), 'stop'),
      msg(ANA, 'no me escribas más', { opciones: { panel: panelConQr(450) }, nota: 'baja con el QR abierto: el cobro se cancela' }),
      msg(tel(84), '¿eres un bot?'),
      msg(tel(84), '¿hablo con una persona o con una inteligencia artificial?'),
    ],
  },
  {
    nombre: 'medios',
    descripcion: 'audio (transcripción), imagen que no es comprobante, documento, sticker, ubicación y un tipo que el flujo no lee',
    opciones: { modeloDice: modeloVenta },
    pasos: [
      med(ANA, mAudio(), { opciones: { medio: { transcripcion: 'quiero una billetera' } }, nota: 'audio transcrito' }),
      med(ANA, mAudio(), { opciones: { medio: { transcripcion: null } }, nota: 'audio ilegible' }),
      med(ANA, mAudio({ id: 'media-aud-largo' }), { opciones: { medio: { bytes: 20_000_000, transcripcion: 'x' } }, nota: 'archivo pesado' }),
      med(ANA, mImagen({ caption: 'mira' }), { opciones: { medio: { clasificacion: { categoria: 'publicidad', texto: 'Billetera de cuero', titular_principal: 'Billetera de cuero', descripcion: 'anuncio' } } }, nota: 'imagen de anuncio' }),
      med(ANA, mImagen({ caption: '' }), { opciones: { medio: { clasificacion: { categoria: 'otro', texto: '' } } }, nota: 'imagen que no es comprobante' }),
      med(ANA, mDocumento(), { opciones: { medio: { clasificacion: { categoria: 'otro', texto: 'recibo' }, mime: 'application/pdf' } }, nota: 'documento' }),
      med(ANA, mSticker()),
      med(ANA, mUbicacion(), { nota: 'ubicación compartida: no se pide ni se guarda' }),
      med(ANA, { type: 'contacts', contacts: [{ name: { formatted_name: 'X' } }] }, { nota: 'tipo no leído: texto cortés' }),
    ],
  },
  {
    nombre: 'puerta',
    descripcion: 'la puerta del turno: comercio suspendido, uso extendido (aviso + botón) y pausa por Tomar (cero envíos, cero modelo)',
    opciones: { modeloDice: modeloVenta },
    pasos: [
      msg(tel(91), 'hola', { opciones: con({ panel: { statusCode: 409, body: { mensajeCortesia: SUSPENDIDO } } }), nota: 'suspendido' }),
      msg(tel(92), 'hola', { opciones: con({ panel: panelOk(), ingesta: OPERADOR }), nota: 'uso extendido' }),
      msg(tel(92), 'sigo aquí', { opciones: con({ ingesta: OPERADOR }), nota: 'uso extendido otra vez' }),
      msg(tel(93), 'hola', { opciones: con({ ingesta: BLOQUEADO }), nota: 'Tomar: pausa' }),
      med(tel(93), mAudio(), { opciones: con({ ingesta: BLOQUEADO }) }),
      med(tel(93), IMG(1), { opciones: con({ ingesta: BLOQUEADO }) }),
      msg(tel(94), 'hola', { opciones: con({ ingesta: { ok: true, atencion: { estado: 'normal' } } }), nota: 'normal' }),
    ],
  },
  {
    nombre: 'fallas-del-modelo',
    descripcion: 'el modelo cae, devuelve texto sin JSON, devuelve vacío o promete algo sin respaldo; y el envío o el aviso fallan',
    opciones: { modeloDice: modeloVenta },
    pasos: [
      msg(tel(21), 'quiero una billetera', { opciones: con({ modeloDice: 'cae' }), nota: 'el modelo cae' }),
      msg(tel(22), 'quiero una billetera', { opciones: con({ modeloDice: 'No encontré la pieza, pero aquí tienes un texto sin JSON.' }), nota: 'sin JSON' }),
      msg(tel(23), 'quiero una billetera', { opciones: con({ modeloDice: null }), nota: 'sin texto' }),
      msg(tel(24), '¿cuándo llega mi pedido?', { opciones: con({ modeloDice: modelo('Lo consulto con recepción y te aviso luego.') }), nota: 'promete sin respaldo' }),
      msg(tel(25), '¿cuándo llega mi pedido?', { opciones: con({ modeloDice: modelo('Te llamamos mañana para confirmar.') }), nota: 'promete llamar' }),
      msg(tel(26), 'hola', { opciones: con({ modeloDice: modelo('Con gusto.'), envio: { 'Enviar a WhatsApp': 'error' } }), nota: 'Meta rechaza el envío: respaldo' }),
      msg(tel(27), 'hola', { opciones: con({ envio: { 'Enviar a WhatsApp': 'lanza', 'Enviar respaldo': 'lanza' } }), nota: 'la red cae en el envío' }),
      msg(tel(28), 'quiero hablar con una persona', { opciones: con({ modeloDice: modelo('Ya la llamo.', { quiereHablar: true }), aviso: 'error' }), nota: 'el aviso a recepción falla' }),
      msg(tel(29), 'quiero hablar con una persona', { opciones: con({ aviso: 'lanza' }), nota: 'el aviso lanza' }),
    ],
  },
  {
    nombre: 'miniCRM',
    descripcion: 'las escrituras de la rama crm (Google Sheets): fila nueva, fila que se actualiza, QR y comprobante, sin guardar en uso extendido, Tomar ni otro país',
    planilla: true,
    opciones: { modeloDice: modeloVenta, medio: { clasificacion: COMPROBANTE } },
    pasos: [
      msg(ANA, 'hola'),
      ...hastaElQr(ANA).slice(0, 4),
      med(ANA, IMG(1), { opciones: con({ panel: panelConQr(450) }), nota: 'comprobante' }),
      msg(BETO, 'quiero hablar con una persona', { opciones: con({ modeloDice: modelo('Un momento.', { quiereHablar: true }) }), nota: 'fila previa: actualiza' }),
      msg(tel(95), 'hola', { opciones: con({ ingesta: OPERADOR }), nota: 'uso extendido: no guarda' }),
      msg(tel(96), 'hola', { opciones: con({ ingesta: BLOQUEADO }), nota: 'Tomar: no guarda' }),
      msg(EXTRANJERO, 'hola', { opciones: con({ ingesta: { ok: true } }), nota: 'otro país: no guarda' }),
      msg(tel(97), 'hola', { opciones: con({ panel: { statusCode: 409, body: { mensajeCortesia: SUSPENDIDO } } }), nota: 'suspendido: no guarda' }),
      msg(tel(98), 'hola', { opciones: con({ panel: panelOk({ crm: { activo: false } }) }), nota: 'plan sin miniCRM: no guarda' }),
      msg(tel(99), 'hola', { opciones: con({ base: { planillaProspectosId: '' } }), nota: 'sin id de planilla: no guarda' }),
    ],
  },
];

for (const g of GUIONES_BASE) if (['puerta', 'fallas-del-modelo'].includes(g.nombre)) g.pasos = normales(g.pasos);
for (const g of GUIONES_BASE) if (g.nombre === 'derivacion-por-motivo') g.pasos = normales(g.pasos, conD);
// ------------------------------------------------------------------------------------------------ los guiones de los reclamos de la auditoría (15/12/2026)
/** Un guion por punto corregido el 15/12/2026 (botones e instrucción de Andres). Sus diferencias son las ÚNICAS declaradas además de la del nombre (14/12) y de la del pedido corporativo (B13, guion existente). */
const CAT_ELECTRO = catalogoOk({}, electro());
const PARLANTE_SONY = String(electro().find((x) => /PARLANTE BLUETOOTH SONY/.test(String(x['nombre'])))?.['id']);
const AIRE_LARGO = pieza('aire-split', 'Aire Split Inverter', 'Aires acondicionados', 2600, { descripcion: 'Aire acondicionado de pared con control remoto, modo silencioso para dormitorios, filtro lavable, pantalla en el frente, función de deshumidificación y temporizador programable. Especificaciones: 220 V, gas R410A, consumo clase A.' });
const PEGADO = (lineas: string[], total: string): string => ['Hola, quiero comprar estos productos:', ...lineas, 'Total referencial: ' + total].join('\n');
const CON_QR = (o: OpcionesGuion = {}): OpcionesGuion => con({ panel: panelConQr(450), ...o });
const GUIONES_15_12: Guion[] = [
  { nombre: 'qr-abierto-anular-b3a', descripcion: 'B3a: con el QR abierto, «ya no lo quiero» pasa con una persona; el pedido y el QR quedan intactos', opciones: { modeloDice: modeloVenta },
    pasos: [...hastaElQr(tel(1)), msg(tel(1), 'ya no lo quiero', { opciones: CON_QR() })] },
  { nombre: 'qr-abierto-consulta-b3b', descripcion: 'B3b: con el QR abierto, una pregunta que solo recibiría el recordatorio pasa con recepción; «¿cómo pago?» sigue con el recordatorio', opciones: { modeloDice: modeloVenta },
    pasos: [...hastaElQr(tel(2)), msg(tel(2), '¿la billetera es de cuero legítimo?', { opciones: CON_QR({ modeloDice: modelo('Te aviso cuando lo sepa.', { lineas: BIL }) }) }), msg(tel(2), '¿cómo pago?', { opciones: CON_QR({ modeloDice: modelo('Te aviso cuando lo sepa.', { lineas: BIL }) }) })] },
  { nombre: 'pregunta-en-datos-b4', descripcion: 'B4 (a): en un paso de datos, una consulta que el modelo no sabe pasa con recepción y el dato pendiente se conserva', opciones: { modeloDice: modeloVenta },
    pasos: [msg(tel(3), 'quiero una billetera'), toque(tel(3), 'entrega:retiro', 'Recojo en tienda'), msg(tel(3), '¿la billetera es impermeable?', { opciones: con({ modeloDice: modelo('No tengo esa información sobre la billetera.', { lineas: BIL }) }) })] },
  { nombre: 'texto-del-modelo-b5-b6', descripcion: 'B5 y B6: entidades HTML y «7» en lugar de «í» en el texto del modelo salen limpios', opciones: { modeloDice: modeloVenta },
    pasos: [msg(tel(4), 'quiero una billetera'), msg(tel(4), '¿de qué material es la billetera?', { opciones: con({ modeloDice: modelo('Es de cuero leg7timo y tiene m&aacute;s compartimentos de lo habitual.', { lineas: BIL }) }) })] },
  { nombre: 'recojo-limpia-destino-b8a', descripcion: 'B8a: elegir el recojo después del envío borra el destino (departamento, ciudad, aclaración) de la ficha y del prompt', opciones: { modeloDice: modeloVenta },
    pasos: [msg(tel(5), 'quiero una billetera'), toque(tel(5), 'entrega:envio', 'Envío'), lista(tel(5), 'dep:cb', 'Cochabamba'), msg(tel(5), 'Cochabamba, flota Trans X'), msg(tel(5), 'mejor lo recojo en tienda'), msg(tel(5), '¿la billetera es de cuero?')] },
  { nombre: 'sitio-reemplaza-armado-b8b', descripcion: 'B8b: un segundo carrito del sitio (pegado o por el webhook) reemplaza el armado y el mismo mensaje lo dice', opciones: { modeloDice: modeloVenta },
    pasos: [msg(tel(6), MENSAJE_A), msg(tel(6), PEGADO(['1 x Llavero de llama (cód. llavero-llama): Bs 36 c/u, subtotal Bs 36'], 'Bs 36')), msg(tel(7), MENSAJE_A), carrito({ pedidoId: 'cat_par_b8', telefono: tel(7), conversacionId: `wa_${tel(7)}` })] },
  { nombre: 'consultas-envios-b9', descripcion: 'B9: «¿realizan envíos?» con el pedido vacío y con el nombre pendiente recibe el texto de envíos del comercio, sin modelo ni aviso', opciones: { modeloDice: modeloVenta },
    pasos: [msg(tel(8), '¿realizan envíos?'), msg(tel(9), 'quiero una billetera'), toque(tel(9), 'entrega:retiro', 'Recojo en tienda'), msg(tel(9), '¿Hacen envíos a Potosí?')] },
  { nombre: 'varios-productos-b10', descripcion: 'B10: varios productos separados por puntos, con una cifra de modelo, se responden por categoría y se dice lo que no figura', opciones: con({ catalogo: CAT_ELECTRO, modeloDice: modelo('Con gusto.') }),
    pasos: [msg(tel(10), 'precio de parlantes .bicicletas. tv 55tcl', { opciones: con({ catalogo: CAT_ELECTRO, modeloDice: modelo('Con gusto.') }) })] },
  { nombre: 'especificaciones-b11', descripcion: 'B11: la pieza nombrada lleva su ficha de 300 caracteres y la guía de aires del comercio va al prompt', opciones: con({ catalogo: catalogoOk({}, [AIRE_LARGO, ...(catalogoOk().body['items'] as J[])]), modeloDice: modelo('Con gusto.') }),
    pasos: [msg(tel(11), 'quiero el aire split inverter', { opciones: con({ catalogo: catalogoOk({}, [AIRE_LARGO, ...(catalogoOk().body['items'] as J[])]), modeloDice: modelo('Con gusto.') }) })] },
  { nombre: 'ofrecida-no-se-empuja-b13', descripcion: 'B13 (primer caso): la pieza ofrecida no entra al pedido si el cliente solo pregunta', opciones: con({ catalogo: CAT_ELECTRO }),
    pasos: [msg(tel(12), '¿cuántos watts tiene?', { opciones: con({ catalogo: CAT_ELECTRO, modeloDice: modelo('Tiene 20 W.', { lineas: [{ id: PARLANTE_SONY, cantidad: 1 }] }), fichasPrevias: { [tel(12)]: { ultimoMs: AHORA_G - 1000, ultimoMensajeMs: AHORA_G - 1000, pasoPedido: true, ofrecidos: [PARLANTE_SONY] } } }) })] },
  { nombre: 'corporativo-abre-ventana-b13', descripcion: 'B13 (segundo caso): la derivación «corporativo» abre la ventana de 2 h (derivadoMs); un producto nombrado con el modelo que lo devuelve se sigue anotando, como en toda ventana (comportamiento previo)', opciones: { modeloDice: modeloVenta },
    pasos: [msg(tel(13), 'quiero un regalo corporativo'), msg(tel(13), 'una billetera')] },
  { nombre: 'consultas-confianza-b15', descripcion: 'B15: «¿son confiables?» y «¿tiene garantía?» reciben el texto de confianza del comercio, sin modelo ni aviso', opciones: { modeloDice: modeloVenta },
    pasos: [msg(tel(14), '¿son confiables?'), msg(tel(15), '¿tiene garantía?')] },
  { nombre: 'moneda-del-carrito-b18', descripcion: 'B18: un carrito en pesos argentinos desde un número de Bolivia (webhook y mensaje pegado) se atiende en Bs y el mensaje dice por qué', opciones: { modeloDice: modeloVenta },
    pasos: [carrito({ pedidoId: 'cat_par_b18', telefono: tel(16), conversacionId: `wa_${tel(16)}`, items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 58000, precioCentavos: 5800000 }], total: 58000, moneda: 'ARS', mercado: 'AR' }),
      msg(tel(17), PEGADO(['1 x Billetera de cuero (cód. billetera-cuero): ARS 58.000 c/u, subtotal ARS 58.000'], 'ARS 58.000'))] },
  { nombre: 'destino-unico-b19', descripcion: 'B19: dos departamentos en la ciudad se repregunta; otro departamento vuelve a la lista', opciones: { modeloDice: modeloVenta },
    pasos: [msg(tel(18), 'quiero una billetera'), toque(tel(18), 'entrega:envio', 'Envío'), lista(tel(18), 'dep:sc', 'Santa Cruz'), msg(tel(18), 'Santa Cruz, Potosí'), msg(tel(18), 'Potosí')] },
  { nombre: 'estado-del-pedido-b20', descripcion: 'B20: «¿Cómo va mi pedido?» dice lo que el código sabe del último pedido y pasa con recepción (aviso + botón), sin abrir la ventana', opciones: { modeloDice: modeloVenta },
    pasos: [msg(tel(19), '¿Cómo va mi pedido?', { opciones: con({ fichasPrevias: { [tel(19)]: { ultimoMs: AHORA_G - 1000, pasoPedido: true, pedidos: 1, qrCarrito: [{ id: 'billetera-cuero', cantidad: 1, precioCentavos: 45000, detalle: '' }] } } }) })] },
];
export const GUIONES: Guion[] = [...GUIONES_BASE, ...GUIONES_15_12];

/** Lo que NO se pudo simular con el arnés existente, con su porqué. Se comprueba en `paridad.test.ts` que la lista siga declarada. */
export const GUIONES_PENDIENTES: { guion: string; porque: string }[] = [
  { guion: 'catalogo-caido: stock_insuficiente y pedido_rechazado', porque: 'son respuestas del servidor a la CREACIÓN de un pedido (409 con `faltantes`); el flujo de Casa Bermejo no crea pedidos en el servidor de la tienda (solo lee el catálogo), así que ningún turno las provoca y no hay suite existente que las simule.' },
  { guion: 'catalogo-caido: mercado_desconocido', porque: 'un teléfono de otro país se atiende como Bolivia (`ceMercadoDePrefijo(from) || \'BO\'`), de modo que el flujo nunca pide el catálogo sin moneda; el motivo solo existe en la pieza común y se prueba en su unidad.' },
  { guion: 'comprobante por correo, llamada o plantilla de Meta reales', porque: 'el arnés simula Meta, Gemini, la consola y el servidor; no hay doble de las plantillas aprobadas ni de la ventana de 24 h de Meta (el estado `PENDING` de la plantilla principal se fija en la configuración, no cambia por turno).' },
];
