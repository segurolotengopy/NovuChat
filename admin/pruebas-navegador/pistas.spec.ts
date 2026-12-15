import { expect, test } from '@playwright/test';
import { USUARIOS } from './entorno';
import { ingresar } from './ayudas/ingresar';
import { abrirConfiguracion } from './ayudas/configuracion';

/**
 * LAS PISTAS («?») de la consola (15/12/2026): se abren con clic y con teclado, se cierran con Escape y al tocar
 * afuera, y en un celular el globo queda dentro de la pantalla sin agrandar la página.
 * Se prueba sobre «Dirección del local» de Configuración, que lleva la explicación más larga de un campo.
 */
test.describe.configure({ timeout: 90_000 });

const NOMBRE = 'Más sobre Enlace de Google Maps (opcional)';

test.describe('Pistas de la consola', () => {
  test.beforeEach(async ({ page }) => {
    await ingresar(page, USUARIOS.adminFogon);
    await abrirConfiguracion(page);
  });

  test('abre con clic y cierra con Escape devolviendo el foco al botón', async ({ page }) => {
    const boton = page.getByRole('button', { name: NOMBRE });
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await boton.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'true');
    const globo = page.locator(`#${await boton.getAttribute('aria-controls')}`);
    await expect(globo).toBeVisible();
    await expect(globo).toContainText('Para obtenerlo');
    await page.keyboard.press('Escape');
    await expect(globo).toBeHidden();
    await expect(boton).toBeFocused();
  });

  test('abre con el teclado (Enter) y el campo conserva su nombre accesible', async ({ page }) => {
    // La pista no está dentro del <label>: el campo se sigue encontrando por su rótulo exacto.
    await expect(page.getByLabel('Enlace de Google Maps (opcional)')).toBeVisible();
    const boton = page.getByRole('button', { name: NOMBRE });
    await boton.focus();
    await page.keyboard.press('Enter');
    await expect(boton).toHaveAttribute('aria-expanded', 'true');
  });

  test('cierra al tocar afuera', async ({ page }) => {
    const boton = page.getByRole('button', { name: NOMBRE });
    await boton.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('heading', { name: 'Configuración del negocio' }).click();
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
  });

  test('en 375 px el globo queda dentro de la pantalla y la página no se ensancha', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    const antes = await page.evaluate(() => document.documentElement.scrollWidth);
    const boton = page.getByRole('button', { name: NOMBRE });
    await boton.scrollIntoViewIfNeeded();
    await boton.click();
    const globo = page.locator(`#${await boton.getAttribute('aria-controls')}`);
    await expect(globo).toBeVisible();
    const caja = await globo.boundingBox();
    expect(caja).not.toBeNull();
    expect(caja!.x).toBeGreaterThanOrEqual(0);
    expect(caja!.x + caja!.width).toBeLessThanOrEqual(375);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(antes);
    // Área tocable cómoda en el celular.
    const area = await boton.boundingBox();
    expect(area!.width).toBeGreaterThanOrEqual(32);
  });
});
