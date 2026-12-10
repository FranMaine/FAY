import { describe, it, expect } from 'vitest';
import {
  aParseResult,
  clubNormalizado,
  dentroDeVentana,
  leerClasesRegattasLive,
  nombrePropio,
  velaNormalizada,
} from '../regattaslive';

const c = (v: string, discarded = false) => ({ v, discarded });
const fila = (rank: number, sail: string, name: string, club: string | null, net: string, cells: ReturnType<typeof c>[]) => ({
  entryId: `e${rank}`, rank, sail, boat: null, name, club, category: null, net, followed: false, group: '$undefined', cells,
});

// Lo mismo que incrusta Next en la página: un texto con el JSON de la tabla.
function paginaCon(clases: Record<string, unknown[]>): string {
  const flight = Object.entries(clases)
    .map(([codigo, rows]) => `["$","div",null,{"className":"x","id":"clase-${codigo}","children":[["$","$L2b",null,{"rows":${JSON.stringify(rows)},"otro":"]"}]]}]`)
    .join(',');
  return `<html><script>self.__next_f.push([1,${JSON.stringify(flight)}])</script></html>`;
}

describe('dentroDeVentana', () => {
  const ar = (iso: string) => new Date(`${iso}-03:00`);
  it('abre a las 9 h de Argentina los días del campeonato', () => {
    expect(dentroDeVentana(ar('2026-12-08T08:59:00'))).toBe(false);
    expect(dentroDeVentana(ar('2026-12-08T09:00:00'))).toBe(true);
    expect(dentroDeVentana(ar('2026-12-11T22:30:00'))).toBe(true);
    expect(dentroDeVentana(ar('2026-12-12T12:00:00'))).toBe(false);
    expect(dentroDeVentana(ar('2026-12-07T12:00:00'))).toBe(false);
  });
});

describe('normalizaciones', () => {
  it('nombres: solo toca los que vienen todo en mayúsculas o minúsculas', () => {
    expect(nombrePropio('MAXIMO COROMINAS')).toBe('Maximo Corominas');
    expect(nombrePropio('juan bautista FIGUEROA')).toBe('juan bautista FIGUEROA'); // mezclado: se deja como viene
    expect(nombrePropio('joaquin figueroa')).toBe('Joaquin Figueroa');
    expect(nombrePropio('Domingo Leon de la Cerda')).toBe('Domingo Leon de la Cerda');
    expect(nombrePropio('AMELIA MATEA BELARDI DE LEON')).toBe('Amelia Matea Belardi de Leon');
  });
  it('velas', () => {
    expect(velaNormalizada('ARG4133')).toBe('ARG 4133');
    expect(velaNormalizada('Arg 4355')).toBe('ARG 4355');
    expect(velaNormalizada('4204')).toBe('ARG 4204');
    expect(velaNormalizada('3924 ARG')).toBe('ARG 3924');
    expect(velaNormalizada('CH424')).toBe('CHI 424');
    expect(velaNormalizada('Usa 111')).toBe('USA 111');
    expect(velaNormalizada('CHI-408')).toBe('CHI 408');
  });
  it('clubes', () => {
    expect(clubNormalizado('Cnsp')).toBe('CNSP');
    expect(clubNormalizado('CRSN, CNVC')).toBe('CRSN');
    expect(clubNormalizado('CPNLB-CBRIO')).toBe('CPNLB');
    expect(clubNormalizado('Carpincho del Parana')).toBe('');
    expect(clubNormalizado(null)).toBe('');
  });
});

describe('leerClasesRegattasLive', () => {
  it('lee una tabla por clase, aunque haya "]" dentro de otros textos', () => {
    const html = paginaCon({
      CAO: [fila(1, 'ARG 1', 'Uno', 'CNSP', '2', [c('1'), c('1')])],
      ENP: [fila(1, 'ARG 2', 'Dos', 'CVSI', '3', [c('1'), c('2')]), fila(2, 'ARG 3', 'Tres', null, '5', [c('2'), c('3')])],
    });
    const clases = leerClasesRegattasLive(html);
    expect(clases.map((x) => [x.codigo, x.filas.length])).toEqual([['CAO', 1], ['ENP', 2]]);
  });
  it('sin tablas devuelve vacío', () => {
    expect(leerClasesRegattasLive('<html></html>')).toEqual([]);
  });
});

describe('aParseResult', () => {
  it('convierte filas, puestos y totales', () => {
    const r = aParseResult([fila(1, 'ARG4260', 'GINO PICHETTI', 'Cnsp', '5', [c('3'), c('1'), c('1')])]);
    expect(r).toEqual([
      {
        vela: 'ARG 4260', nombre: 'Gino Pichetti', club: 'CNSP', puestoOficial: 1, totalOficial: 5,
        regatas: [
          { numero: 1, puntajeBruto: 3, observacion: null },
          { numero: 2, puntajeBruto: 1, observacion: null },
          { numero: 3, puntajeBruto: 1, observacion: null },
        ],
      },
    ]);
  });

  it('deduce el puntaje de los códigos a partir del total (BFD/DNC no muestran número)', () => {
    const r = aParseResult([
      fila(1, 'ARG 1', 'Ana', 'A', '59', [c('1'), c('1'), c('BFD')]), // 57
      fila(2, 'ARG 2', 'Beto', 'B', '84', [c('23'), c('DNC'), c('4')]), // 57
      fila(3, 'ARG 3', 'Carla', 'C', '115', [c('1'), c('DNC'), c('BFD')]),
    ]);
    // R3 se deduce de Ana (57); R2 de Beto (57); Carla usa esos valores.
    expect(r[0].regatas[2]).toEqual({ numero: 3, puntajeBruto: 57, observacion: 'BFD' });
    expect(r[1].regatas[1]).toEqual({ numero: 2, puntajeBruto: 57, observacion: 'DNC' });
    expect(r[2].regatas.map((x) => x.puntajeBruto)).toEqual([1, 57, 57]);
  });

  it('respeta las regatas descartadas al sumar', () => {
    const r = aParseResult([fila(1, 'ARG 1', 'Ana', 'A', '10', [c('3'), c('7'), c('40', true)])]);
    expect(r[0].totalOficial).toBe(10);
    expect(r[0].regatas).toHaveLength(3);
  });

  it('falla (y no importa nada) si la suma no coincide con el total', () => {
    expect(() => aParseResult([fila(1, 'ARG 1', 'Ana', 'A', '9', [c('3'), c('7')])])).toThrow(/suman 10/);
  });

  it('falla si hay un código y no se puede deducir su puntaje', () => {
    // Sin forma de despejarlo, el respaldo (flota + 1 = 2) no cierra con el total.
    expect(() => aParseResult([fila(1, 'ARG 1', 'Ana', 'A', '171', [c('DNC'), c('BFD')])])).toThrow(/suman 4/);
  });

  it('si el código no se puede despejar (descartado o con otro código), vale la flota más grande + 1', () => {
    // Caso real (Timoneles, regata 6): el único BFD de la regata 3 sin descartar
    // estaba en un barco que también tenía BFD en la regata 2.
    const r = aParseResult([
      fila(1, 'ARG 1', 'Ana', 'A', '3', [c('1'), c('1'), c('1'), c('DNC', true)]),
      fila(2, 'ARG 2', 'Beto', 'B', '12', [c('BFD', true), c('5'), c('5'), c('2')]),
      fila(3, 'ARG 3', 'Carla', 'C', '13', [c('3'), c('BFD'), c('BFD'), c('3', true)]),
      fila(4, 'ARG 4', 'Dino', 'D', '10', [c('4'), c('3'), c('3'), c('4', true)]),
    ]);
    expect(r[2].regatas.map((x) => x.puntajeBruto)).toEqual([3, 5, 5, 3]);
    expect(r[0].regatas[3].puntajeBruto).toBe(5);
  });

  it('deduce en rondas cuando ningún barco tiene un único código en la regata', () => {
    // Caso real (Principiantes, regata 4): el DNC de la regata 4 solo aparecía en
    // barcos con DNC también en la 3; la 3 se despeja de otro barco.
    const r = aParseResult([
      fila(1, 'ARG 3', 'Carla', 'C', '82', [c('1'), c('1'), c('DNC'), c('1')]),
      fila(2, 'ARG 1', 'Ana', 'A', '296', [c('68'), c('70'), c('DNC'), c('DNC')]),
      fila(3, 'ARG 2', 'Beto', 'B', '316', [c('DNC'), c('DNC'), c('DNC'), c('DNC')]),
      fila(4, 'ARG 4', 'Dino', 'D', '83', [c('DNC'), c('2'), c('1'), c('1')]),
      fila(5, 'ARG 5', 'Eva', 'E', '83', [c('2'), c('DNC'), c('1'), c('1')]),
    ]);
    expect(r[1].regatas.map((x) => x.puntajeBruto)).toEqual([68, 70, 79, 79]);
    expect(r[2].regatas.map((x) => x.puntajeBruto)).toEqual([79, 79, 79, 79]);
  });

  it('guarda la flota final (Oro/Plata/Bronce) en el orden de la página', () => {
    const conFlota = (f: ReturnType<typeof fila>, label: string) => ({ ...f, group: { label, color: '#000' } });
    const r = aParseResult([
      conFlota(fila(1, 'ARG 1', 'Ana', 'A', '2', [c('1'), c('1')]), 'Oro'),
      conFlota(fila(2, 'ARG 2', 'Beto', 'B', '4', [c('2'), c('2')]), 'Plata'),
      conFlota(fila(3, 'ARG 3', 'Carla', 'C', '6', [c('3'), c('3')]), 'Bronce'),
    ]);
    expect(r.map((x) => [x.flota, x.flotaOrden])).toEqual([['Oro', 0], ['Plata', 1], ['Bronce', 2]]);
    // Sin dividir (la página manda "$undefined") no se pone flota.
    expect(aParseResult([fila(1, 'ARG 1', 'Ana', 'A', '1', [c('1')])])[0]).not.toHaveProperty('flota');
  });

  it('no promedia: el código puede valer distinto en cada regata', () => {
    // Caso real (Timoneles, flotas divididas): DNC vale 57 en unas regatas y 56 en otras.
    const r = aParseResult([
      fila(1, 'ARG 1', 'Ana', 'A', '60', [c('1'), c('2'), c('DNC')]),
      fila(2, 'ARG 2', 'Beto', 'B', '60', [c('1'), c('DNC'), c('2')]),
      fila(3, 'ARG 3', 'Carla', 'C', '58', [c('DNC'), c('1'), c('1')]),
      fila(4, 'ARG 4', 'Dino', 'D', '170', [c('DNC'), c('DNC'), c('DNC')]),
    ]);
    expect(r[3].regatas.map((x) => x.puntajeBruto)).toEqual([56, 57, 57]);
  });
});
