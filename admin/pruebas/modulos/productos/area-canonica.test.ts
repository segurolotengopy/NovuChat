/**
 * El área de un ítem se guarda con la forma que el comercio YA usa. NO NECESITA
 * EMULADOR. Pedido de la auditoría de Silvana del 19/12/2026, punto 10.3: la
 * consola guardaba el área en minúsculas y el catálogo web, que agrupa por el
 * texto exacto, partía el grupo. Datos inventados.
 *
 * Las pruebas están escritas NEGANDO: lo que no debe pasar es que un área
 * existente cambie de forma, ni que una nueva pierda sus mayúsculas.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { areaCanonica, areasCanonicas, claveDeArea } from '../../../web/src/modulos/productos/area.ts';
import { validarCsv } from '../../../web/src/central/lib/csv.ts';

const EXISTENTES = ['Textiles', 'Textiles', 'Textiles', 'Joyería', 'Cerámica y Hogar', undefined, ''];

describe('areaCanonica: la forma que ya existe manda', () => {
  it('NO guarda en minúsculas un área que el comercio escribe con mayúscula', () => {
    expect(areaCanonica('textiles', EXISTENTES)).toBe('Textiles');
    expect(areaCanonica('textiles', EXISTENTES)).not.toBe('textiles');
  });

  it('ni las tildes ni los espacios de más abren un grupo nuevo', () => {
    expect(areaCanonica('  joyeria ', EXISTENTES)).toBe('Joyería');
    expect(areaCanonica('CERÁMICA   y hogar', EXISTENTES)).toBe('Cerámica y Hogar');
  });

  it('un área NUEVA queda como se escribió, no en minúsculas', () => {
    expect(areaCanonica('  Cuero y  Calzado ', EXISTENTES)).toBe('Cuero y Calzado');
    expect(areaCanonica('Cuero', [])).toBe('Cuero');
  });

  it('un área parecida pero distinta NO se confunde con una existente', () => {
    expect(areaCanonica('Textil', EXISTENTES)).toBe('Textil');
    expect(areaCanonica('Joyería fina', EXISTENTES)).toBe('Joyería fina');
  });

  it('vacía o que no es texto: sin área', () => {
    expect(areaCanonica('   ', EXISTENTES)).toBe('');
    expect(areaCanonica(undefined, EXISTENTES)).toBe('');
    expect(areaCanonica(7, EXISTENTES)).toBe('');
  });

  it('con dos formas de la misma área gana la más usada, y a igual uso la que tiene mayúscula', () => {
    expect(areaCanonica('ROPA', ['ropa', 'Ropa', 'Ropa'])).toBe('Ropa');
    expect(areaCanonica('ROPA', ['ropa', 'ropa', 'Ropa'])).toBe('ropa');
    expect(areaCanonica('ROPA', ['ropa', 'Ropa'])).toBe('Ropa');
    expect(areaCanonica('ROPA', ['Ropa', 'ropa'])).toBe('Ropa');
  });

  it('nunca pasa de 40 caracteres, que es el tope de la regla del servidor', () => {
    expect(areaCanonica('A'.repeat(60), []).length).toBe(40);
  });

  it('claveDeArea iguala lo que una persona lee igual, y nada más', () => {
    expect(claveDeArea(' Joyería ')).toBe(claveDeArea('JOYERIA'));
    expect(claveDeArea('Joyería')).not.toBe(claveDeArea('Joyerías'));
  });
});

describe('areasCanonicas: una planilla entera', () => {
  it('cada fila toma la forma existente; un área nueva escrita de dos formas queda con la primera', () => {
    expect(areasCanonicas(['textiles', 'Cuero', 'cuero', '', 'JOYERIA'], EXISTENTES))
      .toEqual(['Textiles', 'Cuero', 'Cuero', '', 'Joyería']);
  });

  it('NO devuelve ninguna forma en minúsculas cuando el comercio la escribe con mayúscula', () => {
    const salida = areasCanonicas(['textiles', 'joyería', 'cerámica y hogar'], EXISTENTES);
    for (const forma of salida) expect(forma).not.toBe(forma.toLowerCase());
  });
});

describe('los tres caminos de la consola pasan por la misma función', () => {
  it('la planilla ya NO llega en minúsculas al guardado', () => {
    const r = validarCsv('nombre,area\nManta de alpaca,Textiles', false);
    expect(r.filas[0]?.fila.area).toBe('Textiles');
  });

  it('Catalogo.tsx no vuelve a pasar el área a minúsculas al guardar', () => {
    const fuente = readFileSync(new URL('../../../web/src/modulos/productos/Catalogo.tsx', import.meta.url), 'utf8');
    expect(fuente).not.toMatch(/area[^\n]*\.toLowerCase\(\)\s*\}/);
    expect(fuente).not.toMatch(/area:\s*(nuevo|borrador|fila)\.area\b/);
    // Crear, editar en la fila y las dos escrituras de la importación.
    expect(fuente.match(/areaCanonica\(/g)?.length).toBe(2);
    expect(fuente.match(/areaDe\(fila\)/g)?.length).toBeGreaterThanOrEqual(3);
  });
});
