import { describe, it, expect } from 'vitest';
import {
  calcularPuntosPenalidad,
  esPenalidad,
  aplicarDescartes,
  calcularTotalNeto,
  calcularTotalBruto,
  desempatar,
  generarClasificacion,
  agruparTripulaciones,
  type ResultadoRegata,
  type ClasificacionRegatista,
} from '../scoring';
import { maxTripulantesPorBote } from '../clases-tripulacion';

describe('esPenalidad', () => {
  it('detects valid penalty codes', () => {
    expect(esPenalidad('DNF')).toBe('DNF');
    expect(esPenalidad('dsq')).toBe('DSQ');
    expect(esPenalidad('OCS')).toBe('OCS');
    expect(esPenalidad(' DNS ')).toBe('DNS');
  });

  it('returns null for non-penalty strings', () => {
    expect(esPenalidad(null)).toBeNull();
    expect(esPenalidad('')).toBeNull();
    expect(esPenalidad('normal')).toBeNull();
  });
});

describe('calcularPuntosPenalidad', () => {
  it('returns entries + 1 regardless of penalty type (low-point system)', () => {
    expect(calcularPuntosPenalidad(20)).toBe(21);
    expect(calcularPuntosPenalidad(5)).toBe(6);
  });
});

describe('aplicarDescartes', () => {
  const resultados: ResultadoRegata[] = [
    { regataNumero: 1, puesto: 3, puntos: 3, descartado: false, observacion: null },
    { regataNumero: 2, puesto: 1, puntos: 1, descartado: false, observacion: null },
    { regataNumero: 3, puesto: 5, puntos: 5, descartado: false, observacion: null },
    { regataNumero: 4, puesto: 2, puntos: 2, descartado: false, observacion: null },
    { regataNumero: 5, puesto: 8, puntos: 8, descartado: false, observacion: null },
  ];

  it('discards the worst result with 1 discard', () => {
    const result = aplicarDescartes(resultados, 1);
    expect(result[4].descartado).toBe(true); // 8 pts is worst
    expect(result.filter(r => r.descartado).length).toBe(1);
  });

  it('no descarta un DNE ni un DGM aunque sean el peor puntaje', () => {
    // Caso real: Copa Piston 2026, puesto 18 (9, 1, 32 DNE, 26, 24, 21 → neto 87).
    const conDNE: ResultadoRegata[] = [9, 1, 32, 26, 24, 21].map((p, i) => ({
      regataNumero: i + 1, puesto: p, puntos: p, descartado: false, observacion: i === 2 ? 'DNE' : null,
    }));
    const result = aplicarDescartes(conDNE, 1);
    expect(result[2].descartado).toBe(false);
    expect(result[3].descartado).toBe(true);
    expect(aplicarDescartes(conDNE.map((r, i) => (i === 2 ? { ...r, observacion: 'DGM' } : r)), 1)[2].descartado).toBe(false);
  });

  it('discards the 2 worst results with 2 discards', () => {
    const result = aplicarDescartes(resultados, 2);
    expect(result[4].descartado).toBe(true); // 8 pts
    expect(result[2].descartado).toBe(true); // 5 pts
    expect(result.filter(r => r.descartado).length).toBe(2);
  });

  it('handles 0 discards', () => {
    const result = aplicarDescartes(resultados, 0);
    expect(result.every(r => !r.descartado)).toBe(true);
  });

  it('handles discards >= results count', () => {
    const result = aplicarDescartes(resultados, 10);
    expect(result.every(r => !r.descartado)).toBe(true);
  });
});

describe('calcularTotalNeto', () => {
  it('sums only non-discarded results', () => {
    const resultados: ResultadoRegata[] = [
      { regataNumero: 1, puesto: 3, puntos: 3, descartado: false, observacion: null },
      { regataNumero: 2, puesto: 1, puntos: 1, descartado: false, observacion: null },
      { regataNumero: 3, puesto: 5, puntos: 5, descartado: true, observacion: null },
    ];
    expect(calcularTotalNeto(resultados)).toBe(4);
  });
});

describe('calcularTotalBruto', () => {
  it('sums all results', () => {
    const resultados: ResultadoRegata[] = [
      { regataNumero: 1, puesto: 3, puntos: 3, descartado: false, observacion: null },
      { regataNumero: 2, puesto: 1, puntos: 1, descartado: true, observacion: null },
    ];
    expect(calcularTotalBruto(resultados)).toBe(4);
  });
});

describe('desempatar', () => {
  it('breaks tie by most first places', () => {
    const a: ResultadoRegata[] = [
      { regataNumero: 1, puesto: 1, puntos: 1, descartado: false, observacion: null },
      { regataNumero: 2, puesto: 3, puntos: 3, descartado: false, observacion: null },
    ];
    const b: ResultadoRegata[] = [
      { regataNumero: 1, puesto: 2, puntos: 2, descartado: false, observacion: null },
      { regataNumero: 2, puesto: 2, puntos: 2, descartado: false, observacion: null },
    ];
    expect(desempatar(a, b)).toBeLessThan(0); // a wins (has a 1st)
  });

  it('returns 0 for identical results', () => {
    const a: ResultadoRegata[] = [
      { regataNumero: 1, puesto: 2, puntos: 2, descartado: false, observacion: null },
    ];
    expect(desempatar(a, a)).toBe(0);
  });

  // El importador de CSV/Excel guarda `puesto` == `puntos` para una
  // penalidad (DNF, DSQ, etc. -ver el comentario en import-service.ts),
  // porque no hay una posición de llegada real que registrar. Este test
  // prueba que ese valor fabricado (inscriptos+1) sigue rankeando peor que
  // cualquier llegada real en el countback, que es justo lo que tiene que
  // pasar: no llegar nunca no puede "ganarle" a haber salido último de
  // verdad.
  it('treats a fabricated puesto for a penalty as worse than any real finish', () => {
    const flota = 4;
    const conDnf: ResultadoRegata[] = [
      { regataNumero: 1, puesto: 1, puntos: 1, descartado: false, observacion: null },
      { regataNumero: 2, puesto: flota + 1, puntos: flota + 1, descartado: false, observacion: 'DNF' },
    ];
    const ultimoRealDeVerdad: ResultadoRegata[] = [
      { regataNumero: 1, puesto: 1, puntos: 1, descartado: false, observacion: null },
      { regataNumero: 2, puesto: flota, puntos: flota, descartado: false, observacion: null },
    ];
    // b (llegó último de verdad) le gana el desempate a a (DNF) a pesar de
    // que ambos tienen un 1er puesto y el mismo total: a positivo == "b gana".
    expect(desempatar(conDnf, ultimoRealDeVerdad)).toBeGreaterThan(0);
  });
});

describe('generarClasificacion', () => {
  it('generates correct classification with discards', () => {
    const regatistas = [
      {
        regatistaId: 'r1',
        nombre: 'Juan Pérez',
        club: 'YCA',
        resultados: [
          { regataNumero: 1, puesto: 1, puntos: 1, observacion: null },
          { regataNumero: 2, puesto: 3, puntos: 3, observacion: null },
          { regataNumero: 3, puesto: 2, puntos: 2, observacion: null },
          { regataNumero: 4, puesto: 5, puntos: 5, observacion: null },
        ],
      },
      {
        regatistaId: 'r2',
        nombre: 'María García',
        club: 'CNSI',
        resultados: [
          { regataNumero: 1, puesto: 2, puntos: 2, observacion: null },
          { regataNumero: 2, puesto: 1, puntos: 1, observacion: null },
          { regataNumero: 3, puesto: 1, puntos: 1, observacion: null },
          { regataNumero: 4, puesto: 4, puntos: 4, observacion: null },
        ],
      },
    ];

    const result = generarClasificacion(regatistas, 1);

    // María: 2+1+1 = 4 neto (descarta 4)
    // Juan: 1+3+2 = 6 neto (descarta 5)
    expect(result[0].nombre).toBe('María García');
    expect(result[0].totalNeto).toBe(4);
    expect(result[0].posicionFinal).toBe(1);
    expect(result[1].nombre).toBe('Juan Pérez');
    expect(result[1].totalNeto).toBe(6);
    expect(result[1].posicionFinal).toBe(2);
  });

  it('handles penalties correctly', () => {
    const regatistas = [
      {
        regatistaId: 'r1',
        nombre: 'Test Sailor',
        club: 'TC',
        resultados: [
          { regataNumero: 1, puesto: 1, puntos: 1, observacion: null },
          { regataNumero: 2, puesto: 1, puntos: 1, observacion: null },
        ],
      },
    ];

    const result = generarClasificacion(regatistas, 0);
    expect(result[0].totalNeto).toBe(2);
  });

  it('con puestoOficial/totalOficial, recalcula el neto propio en vez de usar totalOficial tal cual', () => {
    // Reproduce el bug real: un archivo con columnas "Total" (bruto) Y
    // "Nett" (neto) separadas mapeaba totalCol a "Total" -totalOficial
    // terminaba siendo el puntaje BRUTO, y este atajo (todos los
    // regatistas traen puesto/total "oficial") lo usaba tal cual como si
    // fuera el neto: el punteo mostrado quedaba inflado en exactamente los
    // puntos de la regata descartada, y ninguna regata quedaba marcada
    // como descartada.
    const regatistas = [
      {
        regatistaId: 'r1',
        nombre: 'Vito Torino',
        club: 'CVB',
        // Puntos reales: [2,3,2,2,2,8,2,3] -bruto=24, neto (con 1
        // descarte, se tira el 8) = 16.
        puestoOficial: 2,
        totalOficial: 24, // el archivo solo traía "Total" (bruto), no "Nett"
        resultados: [
          { regataNumero: 1, puesto: 2, puntos: 2, observacion: null },
          { regataNumero: 2, puesto: 3, puntos: 3, observacion: null },
          { regataNumero: 3, puesto: 2, puntos: 2, observacion: null },
          { regataNumero: 4, puesto: 2, puntos: 2, observacion: null },
          { regataNumero: 5, puesto: 2, puntos: 2, observacion: null },
          { regataNumero: 6, puesto: 8, puntos: 8, observacion: null },
          { regataNumero: 7, puesto: 2, puntos: 2, observacion: null },
          { regataNumero: 8, puesto: 3, puntos: 3, observacion: null },
        ],
      },
    ];

    const result = generarClasificacion(regatistas, 1);
    expect(result[0].totalNeto).toBe(16); // NO 24 (el bug)
    expect(result[0].totalBruto).toBe(24);
    expect(result[0].posicionFinal).toBe(2); // sigue confiando en puestoOficial para el orden
    expect(result[0].resultados.find((r) => r.regataNumero === 6)!.descartado).toBe(true);
  });
});

describe('agruparTripulaciones', () => {
  function fila(overrides: Partial<ClasificacionRegatista>): ClasificacionRegatista {
    return {
      regatistaId: overrides.regatistaId!,
      nombre: overrides.nombre ?? overrides.regatistaId!,
      club: null,
      flota: null,
      resultados: [],
      totalBruto: 0,
      totalNeto: 0,
      posicionFinal: 0,
      ...overrides,
    };
  }

  it('groups two sailors with identical real results as a crew', () => {
    const a = fila({
      regatistaId: 'a',
      posicionFinal: 1,
      resultados: [
        { regataNumero: 1, puesto: 1, puntos: 1, descartado: false, observacion: null },
        { regataNumero: 2, puesto: 2, puntos: 2, descartado: false, observacion: null },
      ],
    });
    const b = fila({
      regatistaId: 'b',
      posicionFinal: 1,
      resultados: [
        { regataNumero: 1, puesto: 1, puntos: 1, descartado: false, observacion: null },
        { regataNumero: 2, puesto: 2, puntos: 2, descartado: false, observacion: null },
      ],
    });

    const result = agruparTripulaciones([a, b]);
    expect(result).toHaveLength(1);
    expect(result[0].integrantes).toHaveLength(2);
  });

  // Ver el comentario arriba de agruparTripulaciones en scoring.ts: dos
  // botes distintos que nunca terminan ninguna regata en una flota chica
  // comparten el mismo puntaje de penalidad (inscriptos+1) en cada regata
  // por pura fórmula, no porque sean la misma tripulación -no deben
  // agruparse.
  it('does NOT group two sailors whose only shared results are penalties', () => {
    const flota = 3;
    const a = fila({
      regatistaId: 'a',
      posicionFinal: 4,
      resultados: [
        { regataNumero: 1, puesto: flota + 1, puntos: flota + 1, descartado: false, observacion: 'DNS' },
        { regataNumero: 2, puesto: flota + 1, puntos: flota + 1, descartado: false, observacion: 'DNS' },
      ],
    });
    const b = fila({
      regatistaId: 'b',
      posicionFinal: 4,
      resultados: [
        { regataNumero: 1, puesto: flota + 1, puntos: flota + 1, descartado: false, observacion: 'DNS' },
        { regataNumero: 2, puesto: flota + 1, puntos: flota + 1, descartado: false, observacion: 'DNS' },
      ],
    });

    const result = agruparTripulaciones([a, b]);
    expect(result).toHaveLength(2);
    expect(result.every((r) => !r.integrantes)).toBe(true);
  });

  it('groups all-penalty sailors when the file says they share the boat (same sail number)', () => {
    const dnc = [1, 2].map((n) => ({ regataNumero: n, puesto: 32, puntos: 32, descartado: false, observacion: 'DNC' }));
    const bote = { SailNo: '83', Boat: 'Turron' };
    const a = fila({ regatistaId: 'a', club: 'YCA', posicionFinal: 31, resultados: dnc, datosExtra: bote });
    const b = fila({ regatistaId: 'b', club: 'YCA', posicionFinal: 31, resultados: dnc, datosExtra: bote });
    const otro = fila({ regatistaId: 'c', club: 'YCA', posicionFinal: 31, resultados: dnc, datosExtra: { SailNo: '99', Boat: 'Otro' } });

    const result = agruparTripulaciones([a, b, otro], 2);
    expect(result).toHaveLength(2);
    expect(result.find((r) => r.integrantes)?.integrantes).toHaveLength(2);
  });

  it('groups an all-penalty crew from different clubs when sail and bow match (Copa Pistón 2026)', () => {
    const dnc = [1, 2].map((n) => ({ regataNumero: n, puesto: 32, puntos: 32, descartado: false, observacion: 'DNC' }));
    const a = fila({ regatistaId: 'a', club: 'CPNLB', posicionFinal: 30, resultados: dnc, datosExtra: { Bow: '74', Vela: '55350' } });
    const b = fila({ regatistaId: 'b', club: 'CNSI', posicionFinal: 30, resultados: dnc, datosExtra: { Bow: '74', Vela: '55350' } });
    const otro = fila({ regatistaId: 'c', club: 'CNSI', posicionFinal: 30, resultados: dnc, datosExtra: { Bow: '75', Vela: '55351' } });

    const result = agruparTripulaciones([a, b, otro], 2);
    expect(result).toHaveLength(2);
    expect(result.find((r) => r.integrantes)?.integrantes?.map((i) => i.regatistaId)).toEqual(['a', 'b']);
  });

  it('without a sail/bow column, all-penalty sailors from different clubs stay apart', () => {
    const dnc = [1, 2].map((n) => ({ regataNumero: n, puesto: 32, puntos: 32, descartado: false, observacion: 'DNC' }));
    const a = fila({ regatistaId: 'a', club: 'CPNLB', posicionFinal: 30, resultados: dnc, datosExtra: { Categoria: 'Sub 17' } });
    const b = fila({ regatistaId: 'b', club: 'CNSI', posicionFinal: 30, resultados: dnc, datosExtra: { Categoria: 'Sub 17' } });
    expect(agruparTripulaciones([a, b], 2)).toHaveLength(2);
  });

  // Bug real (Gran Prix del Litoral, Optimist): 12 regatistas empatados con el
  // mismo puntaje en todas las regatas se juntaban en UNA fila de 12 nombres,
  // que ensanchaba la tabla y escondía las regatas y el neto.
  function igualesConPuntaje(n: number, puntos: number[]) {
    return Array.from({ length: n }, (_, i) =>
      fila({
        regatistaId: `r${i}`,
        posicionFinal: 5,
        resultados: puntos.map((p, k) => ({ regataNumero: k + 1, puesto: p, puntos: p, descartado: false, observacion: null })),
      })
    );
  }

  it('does NOT group tied sailors in a single-handed class (max 1 per boat)', () => {
    const result = agruparTripulaciones(igualesConPuntaje(12, [7, 9, 4]), 1);
    expect(result).toHaveLength(12);
    expect(result.every((r) => !r.integrantes)).toBe(true);
  });

  it('keeps a crew of two when the class allows two per boat', () => {
    const result = agruparTripulaciones(igualesConPuntaje(2, [1, 2]), 2);
    expect(result).toHaveLength(1);
    expect(result[0].integrantes).toHaveLength(2);
  });

  it('does not merge a tie bigger than the boat size, not even partially', () => {
    // 7 empatados en una clase de hasta 5 por bote: ninguna tripulación válida.
    const result = agruparTripulaciones(igualesConPuntaje(7, [3, 3]), 5);
    expect(result).toHaveLength(7);
    expect(result.every((r) => !r.integrantes)).toBe(true);
  });
});

describe('maxTripulantesPorBote', () => {
  it('knows how many sail each class', () => {
    expect(maxTripulantesPorBote('Optimist Timoneles')).toBe(1);
    expect(maxTripulantesPorBote('ILCA 6 (Laser Radial)')).toBe(1);
    expect(maxTripulantesPorBote('Finn')).toBe(1);
    expect(maxTripulantesPorBote('29er')).toBe(2);
    expect(maxTripulantesPorBote('Snipe')).toBe(2);
    expect(maxTripulantesPorBote('J70')).toBe(5);
    expect(maxTripulantesPorBote('Clase desconocida')).toBe(5);
  });
});
