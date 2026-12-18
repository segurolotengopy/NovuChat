import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { USUARIOS } from './entorno';
import { ingresar } from './ayudas/ingresar';
import prepararDatos from './preparar-datos';

const fila = (page: Page, nombre: string) => page.getByRole('row', { name: new RegExp(nombre) });
const contador = (page: Page) => page.locator('.uso-plan');

function crc32(b: Buffer): number {
  let c = ~0;
  for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); }
  return ~c >>> 0;
}
function trozo(tipo: string, datos: Buffer): Buffer {
  const t = Buffer.concat([Buffer.from(tipo, 'latin1'), datos]);
  const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(t));
  return Buffer.concat([largo, t, crc]);
}
function pngDe(ancho: number, alto: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4); ihdr[8] = 8; ihdr[9] = 2;
  const filaPx = Buffer.alloc(1 + ancho * 3, 0x80); filaPx[0] = 0;
  const crudo = Buffer.concat(Array.from({ length: alto }, () => filaPx));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    trozo('IHDR', ihdr), trozo('IDAT', deflateSync(crudo)), trozo('IEND', Buffer.alloc(0))]);
}

const alta = (page: Page) => page.locator('#catalogo-agregar-campos');
const campoNombre = (page: Page) => alta(page).getByLabel('Nombre');
const campoPrecio = (page: Page) => alta(page).getByLabel(/^Precio/);
const botonAbrir = (page: Page) => page.getByRole('button', { name: 'Agregar producto', exact: true });
const botonAgregar = (page: Page) => page.getByRole('button', { name: 'Agregar', exact: true });

/** El formulario de alta nace cerrado: se abre si hace falta. */
async function abrirAlta(page: Page): Promise<void> {
  if ((await botonAbrir(page).getAttribute('aria-expanded')) !== 'true') await botonAbrir(page).click();
  await expect(botonAbrir(page)).toHaveAttribute('aria-expanded', 'true');
}

async function agregar(page: Page, nombre: string, precio: string): Promise<void> {
  await abrirAlta(page);
  await campoNombre(page).fill(nombre);
  if (precio !== '') await campoPrecio(page).fill(precio);
  await botonAgregar(page).click();
  await expect(page.getByText('Agregado. El asistente lo ofrece desde ahora.')).toBeVisible();
}

test.describe('Productos', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    prepararDatos(); // cada prueba parte del mismo catálogo (3 productos) y del mismo contador del plan
    await ingresar(page, USUARIOS.adminFogon);
    await page.getByRole('link', { name: 'Productos', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Productos', exact: true })).toBeVisible();
  });

  test('muestra lo cargado y cuánto del plan se usa', async ({ page }) => {
    await expect(fila(page, 'Pique macho')).toContainText('65');
    await expect(fila(page, 'Silpancho')).toContainText('Se ofrece');
    await expect(page.getByText(/3 de \d+ productos/)).toBeVisible();
  });

  test('alta, edición de precio, baja, volver a ofrecer y eliminación del todo, con el contador del plan al día', async ({ page }) => {
    await agregar(page, 'E2E Taco', '21');
    await expect(fila(page, 'E2E Taco')).toContainText('21');
    await expect(fila(page, 'E2E Taco')).toContainText('Se ofrece');
    await expect(page.getByText(/4 de \d+ productos/)).toBeVisible();

    await fila(page, 'E2E Taco').getByRole('button', { name: 'Editar' }).click();
    await page.getByPlaceholder('vacío = a consultar').fill('25.5');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Guardado. El asistente lo dice así desde el próximo mensaje.')).toBeVisible();
    await expect(fila(page, 'E2E Taco')).toContainText('25.5');

    await fila(page, 'E2E Taco').getByRole('button', { name: 'Dar de baja' }).click();
    await expect(fila(page, 'E2E Taco')).toContainText('Dado de baja');
    await fila(page, 'E2E Taco').getByRole('button', { name: 'Volver a ofrecer' }).click();
    await expect(fila(page, 'E2E Taco')).toContainText('Se ofrece');

    await fila(page, 'E2E Taco').getByRole('button', { name: 'Dar de baja' }).click();
    await fila(page, 'E2E Taco').getByRole('button', { name: 'Eliminar' }).click();
    await expect(page.getByText('¿Eliminar del todo? No se puede deshacer.')).toBeVisible();
    await page.getByRole('button', { name: 'Sí, eliminar' }).click();
    await expect(page.getByText('Eliminado. Se liberó un lugar de su plan.')).toBeVisible();
    await expect(fila(page, 'E2E Taco')).toHaveCount(0);
    await expect(page.getByText(/3 de \d+ productos/)).toBeVisible();
  });

  test('NEGATIVA: Eliminar no existe mientras el producto se ofrece (solo se elimina lo dado de baja)', async ({ page }) => {
    await expect(fila(page, 'Refresco').getByRole('button', { name: 'Eliminar' })).toHaveCount(0);
  });

  test('NEGATIVA: «No» en la confirmación no elimina nada', async ({ page }) => {
    await agregar(page, 'E2E Conservar', '5');
    await fila(page, 'E2E Conservar').getByRole('button', { name: 'Dar de baja' }).click();
    await fila(page, 'E2E Conservar').getByRole('button', { name: 'Eliminar' }).click();
    await page.getByRole('button', { name: 'No', exact: true }).click();
    await expect(fila(page, 'E2E Conservar')).toBeVisible();
  });

  test('NEGATIVA: una foto que no es https se rechaza al editar y dice por qué', async ({ page }) => {
    await fila(page, 'Refresco').getByRole('button', { name: 'Editar' }).click();
    await page.getByPlaceholder('https://… foto (opcional)').fill('http://sitio.example/foto.png');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('La foto tiene que ser una dirección https.')).toBeVisible();
  });

  test('NEGATIVA: sin nombre no se agrega nada', async ({ page }) => {
    await abrirAlta(page);
    await campoPrecio(page).fill('10');
    await botonAgregar(page).click();
    await expect(page.getByText('Agregado.')).toHaveCount(0);
    await expect(page.getByText(/3 de \d+ productos/)).toBeVisible();
  });

  test('NEGATIVA: un precio negativo no se agrega (el campo no lo deja pasar) y el contador no cambia', async ({ page }) => {
    await abrirAlta(page);
    await campoNombre(page).fill('E2E Negativo');
    await campoPrecio(page).fill('-5');
    await botonAgregar(page).click();
    await expect(page.getByText('Agregado.')).toHaveCount(0);
    expect(await campoPrecio(page).evaluate((i: HTMLInputElement) => i.validity.rangeUnderflow)).toBe(true);
    await expect(fila(page, 'E2E Negativo')).toHaveCount(0);
    await expect(page.getByText(/3 de \d+ productos/)).toBeVisible();
  });

  test('NEGATIVA: un nombre que ya existe (o que se escribe casi igual) no pisa al anterior y manda a «Editar»', async ({ page }) => {
    // Se usa un ítem cargado por la propia pantalla: el identificador sale del nombre. (Los de la siembra llevan otro identificador
    // —`item-1`—, y la pantalla no los reconoce como repetidos: ver el informe del carril 3.)
    await agregar(page, 'E2E Repetido', '10');
    await campoNombre(page).fill('e2e  REPETIDO');
    await campoPrecio(page).fill('99');
    await botonAgregar(page).click();
    await expect(page.getByText(/Ya hay un ítem con ese nombre/)).toBeVisible();
    await expect(fila(page, 'E2E Repetido')).toContainText('10 BOB'); // el precio original sigue
    await expect(page.getByText(/4 de \d+ productos/)).toBeVisible();
  });

  test('DEFECTO (PRO-02): un nombre que ya existe en un ítem cargado por script (identificador `item-1`) tampoco debería poder repetirse', async ({ page }) => {
    await abrirAlta(page);
    // Prueba hermana: «un nombre que ya existe (o que se escribe casi igual)…», que pasa porque ese ítem se cargó por la pantalla.
    // `agregar` compara el identificador derivado del nombre con los ítems cargados: un ítem sembrado o importado con otro
    // identificador (la siembra usa `item-1`) no se reconoce y la pantalla crea un duplicado. Hoy FALLA; si se corrige, se quita la marca.
    test.fail(true, 'PRO-02 (matriz): nombre repetido en un ítem con otro identificador crea un duplicado en vez de decir «Ya hay un ítem con ese nombre»');
    await campoNombre(page).fill('Pique macho');
    await campoPrecio(page).fill('1');
    await botonAgregar(page).click();
    // Lo correcto: sigue habiendo UNA sola fila «Pique macho» y el contador no sube. El síntoma de hoy: aparece una segunda fila y el contador pasa a 4.
    await expect(page.getByText('Agregado.')).toHaveCount(0, { timeout: 5_000 });
    await expect(fila(page, 'Pique macho')).toHaveCount(1, { timeout: 5_000 });
    await expect(page.getByText(/3 de \d+ productos/)).toBeVisible({ timeout: 5_000 });
  });

  test('el alta arranca cerrada arriba de la lista; al abrir, el foco queda en «Nombre»', async ({ page }) => {
    await expect(botonAbrir(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#catalogo-agregar-campos')).toHaveCount(0);
    await botonAbrir(page).click();
    await expect(botonAbrir(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(campoNombre(page)).toBeFocused();
    // arriba: el botón va antes de la tabla
    const yBoton = (await botonAbrir(page).boundingBox())!.y;
    const yTabla = (await page.getByRole('table').first().boundingBox())!.y;
    expect(yBoton).toBeLessThan(yTabla);
  });

  test('«Cancelar» cierra, descarta lo escrito y devuelve el foco al botón', async ({ page }) => {
    await abrirAlta(page);
    await campoNombre(page).fill('E2E Descartado');
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(botonAbrir(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(botonAbrir(page)).toBeFocused();
    await botonAbrir(page).click();
    await expect(campoNombre(page)).toHaveValue('');
    await expect(fila(page, 'E2E Descartado')).toHaveCount(0);
  });

  test('alta con foto subida: se guarda tras crear el producto, se ve en la fila y entra en «Con foto»; el panel sigue abierto y vacío', async ({ page }) => {
    await abrirAlta(page);
    await campoNombre(page).fill('E2E Con foto');
    await campoPrecio(page).fill('12');
    await page.getByLabel('Subir foto del nuevo ítem').setInputFiles({ name: 'ancha.png', mimeType: 'image/png', buffer: pngDe(1600, 400) });
    await expect(page.getByRole('button', { name: 'Quitar' }).first()).toBeVisible();
    await botonAgregar(page).click();
    await expect(page.getByText('Agregado con su foto. El asistente lo ofrece desde ahora.')).toBeVisible();
    await expect(fila(page, 'E2E Con foto').locator('img.miniatura[src^="data:image/"]')).toBeVisible();
    await expect(botonAbrir(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(campoNombre(page)).toHaveValue('');
    await expect(campoNombre(page)).toBeFocused();
    await page.locator('.filtros-catalogo label').filter({ hasText: /^Foto/ }).locator('select').selectOption('con');
    await expect(fila(page, 'E2E Con foto')).toBeVisible();
  });

  test('NEGATIVA: un archivo que no es imagen no se acepta como foto y no se crea nada', async ({ page }) => {
    await abrirAlta(page);
    await campoNombre(page).fill('E2E Texto');
    await page.getByLabel('Subir foto del nuevo ítem').setInputFiles({ name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('no soy una foto') });
    await expect(page.locator('.foto-mal')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Quitar' })).toHaveCount(0);
    await expect(fila(page, 'E2E Texto')).toHaveCount(0);
    await expect(page.getByText(/3 de \d+ productos/)).toBeVisible();
  });

  test('NEGATIVA: un enlace http:// sigue rechazado en el alta y no se crea nada', async ({ page }) => {
    await abrirAlta(page);
    await campoNombre(page).fill('E2E Http');
    await alta(page).getByPlaceholder('https://…').fill('http://sitio.example/foto.png');
    await botonAgregar(page).click();
    await expect(page.getByText('La foto tiene que ser una dirección https.')).toBeVisible();
    await expect(fila(page, 'E2E Http')).toHaveCount(0);
    await expect(page.getByText(/3 de \d+ productos/)).toBeVisible();
  });

  test('alta solo con enlace https funciona', async ({ page }) => {
    await abrirAlta(page);
    await campoNombre(page).fill('E2E Enlace');
    await alta(page).getByPlaceholder('https://…').fill('https://sitio.example/foto.png');
    await botonAgregar(page).click();
    await expect(page.getByText('Agregado. El asistente lo ofrece desde ahora.')).toBeVisible();
    await expect(fila(page, 'E2E Enlace')).toBeVisible();
  });

  test('buscar por nombre deja solo lo que coincide', async ({ page }) => {
    await page.getByLabel('Buscar').fill('pique');
    await expect(fila(page, 'Pique macho')).toBeVisible();
    await expect(fila(page, 'Silpancho')).toHaveCount(0);
  });

  test('NEGATIVA (aislamiento): lo de otro comercio no se ve', async ({ page }) => {
    // Por el nombre y la descripción sembrados del otro comercio: «Corte» a secas coincide con «sin recortes» de la ayuda de la foto.
    await expect(page.getByText(/Corte de cabello|Corte y peinado/)).toHaveCount(0);
  });
});
