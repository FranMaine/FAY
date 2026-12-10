import { describe, expect, it } from 'vitest';
import { flotasEnBloques } from '@/components/tables/resultados-table';

const filas = (...flotas: (string | null)[]) => flotas.map((flota) => ({ flota }));

describe('flotasEnBloques', () => {
  it('muestra encabezados cuando la clasificación va por flotas finales en bloques', () => {
    expect(flotasEnBloques(filas('Oro', 'Oro', 'Plata', 'Plata', 'Bronce'))).toBe(true);
  });

  it('no con una sola flota o sin flotas', () => {
    expect(flotasEnBloques(filas('Oro', 'Oro'))).toBe(false);
    expect(flotasEnBloques(filas(null, null))).toBe(false);
    expect(flotasEnBloques([])).toBe(false);
  });

  it('no cuando la "flota" son categorías mezcladas (ej: Grand Prix Cerrato)', () => {
    expect(flotasEnBloques(filas('U17', 'Master', 'U17', 'F'))).toBe(false);
  });

  it('no si algún regatista no tiene flota', () => {
    expect(flotasEnBloques(filas('Oro', null, 'Plata'))).toBe(false);
  });
});
