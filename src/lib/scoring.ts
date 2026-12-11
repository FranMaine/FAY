// Types
export interface ResultadoRegata {
  regataNumero: number;
  puesto: number;
  puntos: number;
  descartado: boolean;
  observacion: string | null;
}

export interface ClasificacionRegatista {
  regatistaId: string;
  nombre: string;
  club: string | null;
  flota: string | null;
  resultados: ResultadoRegata[];
  totalBruto: number;
  totalNeto: number;
  posicionFinal: number;
  // Presente solo cuando agruparTripulaciones() combinó a varias personas
  // en esta fila (ej: "Fulano & Mengano" en un 29er) -cada una con su
  // propio id, para poder linkear al perfil de cada una en vez de solo al
  // de la primera.
  integrantes?: { regatistaId: string; nombre: string }[];
  // Columnas "personalizadas" que el admin conservó al importar (ej:
  // "Categoría", "DNI") -se muestran como columnas extra en la tabla de
  // posiciones. null/undefined cuando el campeonato no tiene ninguna.
  datosExtra?: Record<string, string> | null;
}

// Forma mínima de Regata/Resultado que necesita agruparPorRegatista -así
// sirve tanto para lo que devuelve Prisma directo como para datos armados
// a mano, sin acoplarse al tipo exacto que genera el cliente.
export interface RegataConResultados {
  numero: number;
  resultados: Array<{
    regatistaId: string;
    regatista: { id: string; nombre: string; club?: { nombre: string } | null; clubId?: string | null };
    puesto: number;
    puntos: number;
    observacion: string | null;
    flota?: string | null;
    flotaOrden?: number | null;
    puestoOficial?: number | null;
    totalOficial?: number | null;
    // Prisma tipa las columnas Json como JsonValue (unknown en la práctica)
    // -acá siempre son un objeto {nombreDeColumna: valor} o null, armado por
    // armarParseResult(), pero el tipo del cliente no puede saber eso.
    datosExtra?: unknown;
  }>;
}

/**
 * Agrupa las Regatas/Resultados de un campeonato por regatista, en la forma
 * que espera generarClasificacion. Centraliza esto en un solo lugar porque
 * se repetía (con copy-paste, y algún olvido) en cada página/endpoint que
 * arma una clasificación: /campeonatos/[id], /admin/api/campeonatos/[id],
 * /regatistas/[id] y /mi-perfil (vía getRegatistaProfile), /rankings.
 */
export function agruparPorRegatista(regatas: RegataConResultados[]) {
  const map = new Map<string, {
    regatistaId: string;
    nombre: string;
    club: string | null;
    flota: string | null;
    flotaOrden: number | null;
    puestoOficial: number | null;
    totalOficial: number | null;
    datosExtra: Record<string, string> | null;
    resultados: Array<{ regataNumero: number; puesto: number; puntos: number; observacion: string | null }>;
  }>();

  for (const regata of regatas) {
    for (const res of regata.resultados) {
      const { regatista } = res;
      if (!map.has(regatista.id)) {
        map.set(regatista.id, {
          regatistaId: regatista.id,
          nombre: regatista.nombre,
          club: regatista.club?.nombre ?? regatista.clubId ?? null,
          flota: null,
          flotaOrden: null,
          puestoOficial: null,
          totalOficial: null,
          datosExtra: null,
          resultados: [],
        });
      }
      const entry = map.get(regatista.id)!;
      if (entry.flota === null && res.flota) {
        entry.flota = res.flota;
        entry.flotaOrden = res.flotaOrden ?? null;
      }
      if (entry.puestoOficial === null && res.puestoOficial !== null && res.puestoOficial !== undefined) {
        entry.puestoOficial = res.puestoOficial;
        entry.totalOficial = res.totalOficial ?? null;
      }
      if (entry.datosExtra === null && res.datosExtra && typeof res.datosExtra === 'object') {
        entry.datosExtra = res.datosExtra as Record<string, string>;
      }
      entry.resultados.push({
        regataNumero: regata.numero,
        puesto: res.puesto,
        puntos: res.puntos,
        observacion: res.observacion,
      });
    }
  }

  return Array.from(map.values());
}

// Constants for penalty codes
export const PENALTY_CODES = ['DNF', 'DNS', 'DNC', 'DSQ', 'OCS', 'BFD', 'UFD', 'RET', 'DNE', 'TLE', 'SCP', 'ZFP'] as const;
export type PenaltyCode = typeof PENALTY_CODES[number];

/**
 * Puntos de penalidad en el sistema "low point": no depende de CUÁL
 * penalidad sea (DNF, DSQ, etc.) -todas puntúan lo mismo, el total de
 * inscriptos + 1. Por eso no recibe el código como parámetro (antes lo
 * recibía sin usarlo, lo que sugería una diferenciación por tipo que en
 * realidad no existe en este sistema de puntaje).
 */
export function calcularPuntosPenalidad(totalInscritos: number): number {
  return totalInscritos + 1;
}

/**
 * Check if an observation string contains a penalty code
 */
export function esPenalidad(observacion: string | null): PenaltyCode | null {
  if (!observacion) return null;
  const upper = observacion.toUpperCase().trim();
  return PENALTY_CODES.find(code => upper === code) || null;
}

/**
 * Apply discards to a list of results.
 * Marks the N worst results as discarded.
 * Returns a new array with descartado flags updated.
 */
export function aplicarDescartes(
  resultados: ResultadoRegata[],
  cantidadDescartes: number
): ResultadoRegata[] {
  if (cantidadDescartes <= 0 || resultados.length <= cantidadDescartes) {
    return resultados.map(r => ({ ...r, descartado: false }));
  }

  // Sort by points descending to find worst results.
  // DNE y DGM no se pueden descartar (RRS 90.3(b) / A5): quedan fuera de los
  // candidatos aunque sean el peor puntaje (ej: Copa Piston 2026, un DNE de 32
  // contaba en vez de descartarse un 26).
  const NO_DESCARTABLES = new Set(['DNE', 'DGM']);
  const indexedResults = resultados.map((r, idx) => ({ ...r, originalIndex: idx }));
  const sorted = indexedResults
    .filter(r => !NO_DESCARTABLES.has((r.observacion ?? '').trim().toUpperCase()))
    .sort((a, b) => b.puntos - a.puntos);

  // Mark the worst N as discarded
  const discardIndices = new Set(sorted.slice(0, cantidadDescartes).map(r => r.originalIndex));

  return resultados.map((r, idx) => ({
    ...r,
    descartado: discardIndices.has(idx),
  }));
}

/**
 * Calculate net total (sum of non-discarded results)
 */
export function calcularTotalNeto(resultados: ResultadoRegata[]): number {
  return resultados
    .filter(r => !r.descartado)
    .reduce((sum, r) => sum + r.puntos, 0);
}

/**
 * Calculate gross total (sum of all results)
 */
export function calcularTotalBruto(resultados: ResultadoRegata[]): number {
  return resultados.reduce((sum, r) => sum + r.puntos, 0);
}

/**
 * Tiebreaker: compare two sailors with the same net total.
 * Uses "most first places, then most second places, etc." rule (Appendix A, RRS)
 * Returns negative if a wins, positive if b wins, 0 if still tied.
 */
export function desempatar(
  resultadosA: ResultadoRegata[],
  resultadosB: ResultadoRegata[]
): number {
  const noDescartadosA = resultadosA.filter(r => !r.descartado);
  const noDescartadosB = resultadosB.filter(r => !r.descartado);

  // Count results at each position
  const maxPos = Math.max(
    ...noDescartadosA.map(r => r.puesto),
    ...noDescartadosB.map(r => r.puesto)
  );

  for (let pos = 1; pos <= maxPos; pos++) {
    const countA = noDescartadosA.filter(r => r.puesto === pos).length;
    const countB = noDescartadosB.filter(r => r.puesto === pos).length;
    if (countA !== countB) return countB - countA; // more is better (lower pos = better)
  }

  return 0; // truly tied
}

/**
 * Generate the full classification for a championship.
 * Takes raw data and returns sorted classification with all calculations.
 */
export function generarClasificacion(
  regatistas: Array<{
    regatistaId: string;
    nombre: string;
    club: string | null;
    // Flota/split (Gold/Silver/Bronze, etc.) cuando el campeonato divide la
    // flota por nivel, y su orden (0 = la mejor). null/undefined para
    // campeonatos sin flotas -todos quedan en el mismo nivel y compiten
    // solo por puntaje, como antes.
    flota?: string | null;
    flotaOrden?: number | null;
    // Puesto y puntos totales ya calculados por la fuente (ej: columnas
    // "puesto"/"Total puntos" del Excel importado). Cuando TODOS los
    // regatistas de la lista los traen, se usan tal cual -sin recalcular
    // descartes, desempates ni orden de flota- para evitar justamente el
    // tipo de discrepancias que tuvimos tratando de reproducir el cálculo
    // de puntaje de Sailwave nosotros mismos.
    puestoOficial?: number | null;
    totalOficial?: number | null;
    datosExtra?: Record<string, string> | null;
    resultados: Array<{
      regataNumero: number;
      puesto: number;
      puntos: number;
      observacion: string | null;
    }>;
  }>,
  cantidadDescartes: number
): ClasificacionRegatista[] {
  const todosConOficial = regatistas.length > 0 && regatistas.every(
    r => r.puestoOficial !== null && r.puestoOficial !== undefined
      && r.totalOficial !== null && r.totalOficial !== undefined
  );

  if (todosConOficial) {
    // Seguimos confiando en puestoOficial para el ORDEN final -evita que
    // tengamos que reproducir nosotros los desempates y el orden de flota
    // de la fuente, que es justamente lo que este atajo quiere evitar. Pero
    // totalOficial NO se usa más como el puntaje neto tal cual: en
    // archivos que traen "Total" (bruto, sin descartar nada) Y "Nett"
    // (neto) como dos columnas separadas -Vela Fest, Semana de Buenos
    // Aires-, la columna que matchea el detector de encabezados es
    // "Total", así que totalOficial terminaba siendo el puntaje BRUTO. Acá
    // adentro se mostraba tal cual como si fuera el neto -inflado en
    // exactamente los puntos de la regata descartada, para cualquier
    // campeonato con descartes > 0- y ninguna regata quedaba marcada como
    // descartada en la tabla. Recalculamos el descarte nosotros (la parte
    // simple y ya verificada: tirar las N peores regatas crudas) en vez de
    // confiar en totalOficial para el VALOR del puntaje.
    const clasificacion = regatistas.map(r => {
      const resultadosConDescartes = aplicarDescartes(
        r.resultados.map(res => ({ ...res, descartado: false })),
        cantidadDescartes
      );
      return {
        regatistaId: r.regatistaId,
        nombre: r.nombre,
        club: r.club,
        flota: r.flota ?? null,
        datosExtra: r.datosExtra ?? null,
        resultados: resultadosConDescartes,
        totalBruto: calcularTotalBruto(resultadosConDescartes),
        totalNeto: calcularTotalNeto(resultadosConDescartes),
        posicionFinal: r.puestoOficial as number,
      };
    });
    clasificacion.sort((a, b) => a.posicionFinal - b.posicionFinal);
    return clasificacion;
  }

  // 1. Apply discards to each sailor's results
  const clasificacion = regatistas.map(r => {
    const resultadosConDescartes = aplicarDescartes(
      r.resultados.map(res => ({ ...res, descartado: false })),
      cantidadDescartes
    );
    return {
      regatistaId: r.regatistaId,
      nombre: r.nombre,
      club: r.club,
      flota: r.flota ?? null,
      flotaOrden: r.flotaOrden ?? 0,
      datosExtra: r.datosExtra ?? null,
      resultados: resultadosConDescartes,
      totalBruto: calcularTotalBruto(resultadosConDescartes),
      totalNeto: calcularTotalNeto(resultadosConDescartes),
      posicionFinal: 0,
    };
  });

  // 2. Sort by flota first -en una clasificación combinada por flotas, TODA
  // una flota (ej: Gold) va antes que la siguiente (ej: Silver), aunque sus
  // rangos de puntos se solapen; no es una comparación directa de puntaje
  // entre flotas distintas. Dentro de la misma flota (o cuando no hay
  // flotas: todos con flotaOrden 0), se ordena por puntaje neto y
  // desempate como siempre.
  clasificacion.sort((a, b) => {
    if (a.flotaOrden !== b.flotaOrden) return a.flotaOrden - b.flotaOrden;
    if (a.totalNeto !== b.totalNeto) return a.totalNeto - b.totalNeto;
    return desempatar(a.resultados, b.resultados);
  });

  // 3. Assign final positions
  clasificacion.forEach((c, idx) => {
    c.posicionFinal = idx + 1;
  });

  // Se destructura flotaOrden a propósito para sacarlo del objeto devuelto
  // (no es parte de ClasificacionRegatista), no para usarlo.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return clasificacion.map(({ flotaOrden, ...c }) => c);
}

/**
 * Para tablas de posiciones: junta en una sola fila a los regatistas que
 * navegaron el mismo bote (clases de doble tripulación como 29er, 420,
 * etc., donde cada tripulante queda como su propio Regatista -tiene su
 * propio historial- pero deberían verse juntos, no como dos botes
 * distintos con la misma puntuación calcada).
 *
 * Se detectan por tener EXACTAMENTE el mismo puntaje en cada regata -algo
 * prácticamente imposible salvo que hayan competido en el mismo bote-, en
 * vez de depender de algún campo separado que habría que mantener
 * sincronizado.
 *
 * Excepción real a "prácticamente imposible": una penalidad (DNF, DSQ,
 * etc.) siempre puntúa inscriptos+1 en esa regata (ver
 * calcularPuntosPenalidad), el mismo número para CUALQUIERA que la reciba
 * en esa regata puntual -no es evidencia de nada compartido, es una
 * garantía de la fórmula. En una flota chica donde dos personas navegan
 * botes distintos pero nunca terminan ninguna regata, esa coincidencia
 * podría fusionarlas por error. Por eso alguien sin ningún resultado real
 * (todo penalidades) nunca se agrupa con nadie: no hay forma de
 * distinguir "es la misma tripulación" de "la fórmula da lo mismo".
 */
export function agruparTripulaciones(
  clasificacion: ClasificacionRegatista[],
  maxPorBote = Infinity
): ClasificacionRegatista[] {
  const firma = (c: ClasificacionRegatista) =>
    c.resultados
      .map((r) => `${r.regataNumero}:${r.puntos}`)
      .sort()
      .join('|');

  const tieneResultadoReal = (c: ClasificacionRegatista) =>
    c.resultados.some((r) => !esPenalidad(r.observacion));

  // Columnas que identifican al bote mismo (vela, número de proa). Si están, alcanzan:
  // cada tripulante puede ser de otro club (ej: Copa Pistón 2026, último puesto
  // todo DNC con un regatista de CPNLB y otro de CNSI en el mismo 420).
  const ES_ID_DE_BOTE = /^(vela|sail|sail ?(no|n[º°]|number|#)|bow|bow ?(no|number|#)|b ?#|proa|n[º°o]? ?(de )?(vela|proa))$/i;

  const firmaDeBote = (c: ClasificacionRegatista) => {
    const extra = Object.entries(c.datosExtra ?? {}).filter(([, v]) => String(v).trim() !== '');
    if (extra.length === 0 || c.resultados.length === 0) return null;
    const ids = extra.filter(([k]) => ES_ID_DE_BOTE.test(k.trim()));
    if (ids.length > 0) return JSON.stringify(ids.sort(([a], [b]) => a.localeCompare(b)));
    return JSON.stringify([c.club, ...extra.sort(([a], [b]) => a.localeCompare(b))]);
  };

  const procesados = new Set<string>();
  const agrupado: ClasificacionRegatista[] = [];

  for (const c of clasificacion) {
    if (procesados.has(c.regatistaId)) continue;

    const suFirma = c.resultados.length > 0 && tieneResultadoReal(c) ? firma(c) : null;
    // Quien tiene todo penalidades no se puede distinguir por el puntaje, pero si
    // el archivo trae datos propios del bote (número de vela, nombre del barco...)
    // y son idénticos, es el mismo bote (ej: dos DNC del mismo 420).
    const suBote = suFirma === null ? firmaDeBote(c) : null;
    const companeros = suFirma
      ? clasificacion.filter((otro) => !procesados.has(otro.regatistaId) && firma(otro) === suFirma)
      : suBote
        ? clasificacion.filter((otro) => !procesados.has(otro.regatistaId) && !tieneResultadoReal(otro) && firma(otro) === firma(c) && firmaDeBote(otro) === suBote)
        : [c];

    companeros.forEach((g) => procesados.add(g.regatistaId));

    // Un grupo más grande de lo que cabe en un bote de esa clase no es una
    // tripulación sino una coincidencia de puntajes (ver maxTripulantesPorBote
    // en clases-tripulacion.ts): cada uno queda como fila propia.
    if (companeros.length > maxPorBote) {
      agrupado.push(...companeros);
      continue;
    }

    agrupado.push(
      companeros.length > 1
        ? {
            ...companeros[0],
            nombre: companeros.map((g) => g.nombre).join(' & '),
            integrantes: companeros.map((g) => ({ regatistaId: g.regatistaId, nombre: g.nombre })),
          }
        : c
    );
  }

  return agrupado.sort((a, b) => a.posicionFinal - b.posicionFinal);
}
