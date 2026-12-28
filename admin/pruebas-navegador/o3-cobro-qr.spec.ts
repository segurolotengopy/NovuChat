import { test, type Page } from '@playwright/test';
import { USUARIOS } from './entorno';
import prepararDatos from './preparar-datos';
import { fijarCobroReal, fijarConsolaOculta } from './ayudas/datos';
import { FOGON, entrar, esperar as expect } from './o3-comun';
import { qrEnPng } from './ayudas/qr';
import { simularFuncion } from './ayudas/funciones';

/**
 * COB-02 — «Cambiar el QR» cuando el cobro real ya está activo (riesgo R7 de la matriz). Desde el 22/12/2026 un registro que pasa las comprobaciones
 * sigue cobrando y uno que no las pasa deja el cobro en pausa (`cobro.ts`); antes siempre lo apagaba. NovuChat puede esconder ese formulario con el id
 * `reemplazoQr` de `consolaOculta`, y la pantalla lo esconde SOLO si el cobro real está activo: el primer QR sigue pudiéndose cargar.
 *
 *   consolaOculta        cobroReal          formulario de reemplazo
 *   ['reemplazoQr']      activo: true       NO se pinta (avisa que hay que hablar con NovuChat)
 *   ['reemplazoQr']      activo: false      sí
 *   ['reemplazoQr']      sin registrar      sí («Cargar mi QR»)
 *   sin lista / otros    activo: true       sí, sin ninguna advertencia previa (el comportamiento de siempre)
 *
 * Es solo presentación: el servidor no cambia.
 */

const REGISTRADO = { nombreCuenta: 'Q Taco de Prueba SRL', cuentas: ['123456789'], banco: 'Banco de Prueba', venceEl: '2027-12-31' };
const ACTIVO = { ...REGISTRADO, activo: true, ficha: 'ficha-de-prueba', cargaUtil: 'SINTETICO-QR-DE-PRUEBA-0001' };
const AVISO_OCULTO = 'Su QR está cobrando. Para cambiarlo, comuníquese con NovuChat: así el cobro no se corta mientras se reemplaza.';

const cambiar = (page: Page) => page.getByRole('heading', { name: 'Cambiar el QR' });
const cargar = (page: Page) => page.getByRole('heading', { name: 'Cargar mi QR' });
const formulario = (page: Page) => page.getByRole('button', { name: 'Guardar mi QR' });

async function abrirQr(page: Page): Promise<void> {
  await entrar(page, USUARIOS.adminFogon);
  await page.goto(`/negocio/${FOGON}/cobro`);
  await expect(page.getByRole('heading', { name: 'Configuración de QR' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Su QR de cobro' })).toBeVisible();
}

test.describe('COB-02 · «Cambiar el QR» con el cobro real activo (reemplazoQr)', () => {
  test.beforeEach(async () => {
    test.setTimeout(90_000);
    prepararDatos();
    await fijarCobroReal(FOGON, null);
    await fijarConsolaOculta(FOGON, null);
  });

  test('con `reemplazoQr` y el cobro real ACTIVO el formulario no se pinta: queda «Cobrando» y el aviso de hablar con NovuChat', async ({ page }) => {
    await fijarCobroReal(FOGON, ACTIVO);
    await fijarConsolaOculta(FOGON, ['reemplazoQr']);
    await abrirQr(page);
    await expect(page.getByText(AVISO_OCULTO)).toBeVisible();
    await expect(page.getByText('Cobrando', { exact: true })).toBeVisible();
    await expect(cambiar(page)).toHaveCount(0);
    await expect(cargar(page)).toHaveCount(0);
    await expect(formulario(page)).toHaveCount(0);
    await expect(page.getByLabel('Imagen del QR')).toHaveCount(0);
    await expect(page.getByLabel(/Miré en mi banco y confirmo/)).toHaveCount(0);
  });

  test('con `reemplazoQr` y el cobro real INACTIVO (registrado sin cobrar) el formulario SÍ se pinta, y no aparece el aviso', async ({ page }) => {
    await fijarCobroReal(FOGON, { ...REGISTRADO, activo: false });
    await fijarConsolaOculta(FOGON, ['reemplazoQr']);
    await abrirQr(page);
    await expect(cambiar(page)).toBeVisible();
    await expect(formulario(page)).toBeVisible();
    await expect(page.getByText('Guardado, todavía sin cobrar')).toBeVisible();
    await expect(page.getByText(AVISO_OCULTO)).toHaveCount(0);
  });

  test('con `reemplazoQr` y NINGÚN QR registrado el formulario SÍ se pinta como «Cargar mi QR» (el primer QR no se bloquea)', async ({ page }) => {
    await fijarConsolaOculta(FOGON, ['reemplazoQr']);
    await abrirQr(page);
    await expect(cargar(page)).toBeVisible();
    await expect(formulario(page)).toBeVisible();
    await expect(page.getByText('Todavía no cargó ningún QR propio')).toBeVisible();
    await expect(page.getByText(AVISO_OCULTO)).toHaveCount(0);
  });

  test('sin la lista `consolaOculta` y con el cobro activo la pantalla es la de siempre: «Cambiar el QR» con su formulario y sin aviso', async ({ page }) => {
    await fijarCobroReal(FOGON, ACTIVO);
    await abrirQr(page);
    await expect(page.getByText('Cobrando', { exact: true })).toBeVisible();
    await expect(cambiar(page)).toBeVisible();
    await expect(formulario(page)).toBeVisible();
    await expect(page.getByText(AVISO_OCULTO)).toHaveCount(0);
  });

  test('una lista con OTROS ids (sin `reemplazoQr`) tampoco cambia nada: con el cobro activo se ofrece «Cambiar el QR»', async ({ page }) => {
    await fijarCobroReal(FOGON, ACTIVO);
    await fijarConsolaOculta(FOGON, ['horario', 'invitar']);
    await abrirQr(page);
    await expect(cambiar(page)).toBeVisible();
    await expect(page.getByText(AVISO_OCULTO)).toHaveCount(0);
  });

  test('en vivo: con la pantalla abierta, activar el cobro esconde el formulario y desactivarlo lo vuelve a mostrar', async ({ page }) => {
    await fijarCobroReal(FOGON, { ...REGISTRADO, activo: false });
    await fijarConsolaOculta(FOGON, ['reemplazoQr']);
    await abrirQr(page);
    await expect(cambiar(page)).toBeVisible();
    await fijarCobroReal(FOGON, ACTIVO);
    await expect(page.getByText(AVISO_OCULTO)).toBeVisible();
    await expect(cambiar(page)).toHaveCount(0);
    await fijarCobroReal(FOGON, { ...ACTIVO, activo: false });
    await expect(cambiar(page)).toBeVisible();
    await expect(page.getByText(AVISO_OCULTO)).toHaveCount(0);
  });

  test('en vivo: si NovuChat quita `reemplazoQr` de la lista, el formulario reaparece sin recargar', async ({ page }) => {
    await fijarCobroReal(FOGON, ACTIVO);
    await fijarConsolaOculta(FOGON, ['reemplazoQr']);
    await abrirQr(page);
    await expect(page.getByText(AVISO_OCULTO)).toBeVisible();
    await fijarConsolaOculta(FOGON, null);
    await expect(cambiar(page)).toBeVisible();
    await expect(page.getByText(AVISO_OCULTO)).toHaveCount(0);
  });

  async function llenarYEnviar(page: Page): Promise<void> {
    await page.getByLabel('Imagen del QR').setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: qrEnPng('SINTETICO-QR-DE-PRUEBA-0002') });
    await page.getByLabel('¿A nombre de quién está la cuenta?').fill('Q Taco de Prueba SRL');
    await page.getByLabel('Número de la cuenta que recibe el dinero').fill('123456789');
    await page.getByLabel('¿Qué día vence el QR?').fill('2027-12-31');
    await page.getByLabel(/Miré en mi banco y confirmo/).check();
    await page.getByLabel(/NO tiene un importe fijo grabado/).check();
    await formulario(page).click();
  }

  test('cambiar el QR con el cobro activo se envía sin casilla y, si el servidor lo deja cobrando, la pantalla lo dice', async ({ page }) => {
    const { llamadas } = await simularFuncion(page, 'registrarQrDeCobro', { resultado: { registrado: true, problemas: [], advertencias: [], documento: 'venta', activo: true, motivos: [] } });
    await fijarCobroReal(FOGON, ACTIVO);
    await abrirQr(page);
    await expect(page.getByText('Cobrando', { exact: true })).toBeVisible();
    await llenarYEnviar(page);
    await expect(page.getByText('QR guardado. Su asistente ya cobra con este QR.')).toBeVisible();
    expect(llamadas).toHaveLength(1);
  });

  test('si el servidor lo deja en pausa, la pantalla dice por qué y pasa a «todavía sin cobrar»', async ({ page }) => {
    const motivo = 'Ese QR cobra siempre 150, y en una venta el total cambia con cada pedido.';
    const { llamadas } = await simularFuncion(page, 'registrarQrDeCobro', { resultado: { registrado: true, problemas: [], advertencias: [], documento: 'venta', activo: false, motivos: [motivo] } });
    await fijarCobroReal(FOGON, ACTIVO);
    await abrirQr(page);
    await llenarYEnviar(page);
    await expect(page.getByText('QR guardado, en pausa: ' + motivo)).toBeVisible();
    expect(llamadas).toHaveLength(1);
    // Lo que hace el servidor al registrar (`cobro.ts`): el cobro queda `activo: false`.
    await fijarCobroReal(FOGON, { ...ACTIVO, activo: false });
    await expect(page.getByText('Guardado, todavía sin cobrar')).toBeVisible();
  });

  test('NEGATIVA: con el cobro real activo ya no se pide ninguna casilla de pausa', async ({ page }) => {
    await fijarCobroReal(FOGON, ACTIVO);
    await abrirQr(page);
    await expect(cambiar(page)).toBeVisible();
    await expect(page.getByText(/el cobro real queda en pausa/)).toHaveCount(0);
  });
});
