import type { ParseResult } from '@/lib/extractors/csv-parser';

// Carga automática de los resultados del 54º Campeonato Argentino de Optimist
// y del Encuentro Nacional de Principiantes 2026 (Mendoza, 8 al 11 de
// diciembre), que se publican en vivo en Regattas Live. Una tarea de GitHub
// Actions (ver .github/workflows/regattaslive-optimist.yml) llama cada 10
// minutos a /api/cron/regattaslive, que lee la página, convierte las tablas y
// las importa. Este archivo tiene las partes puras (sin base ni red).
//
// La página trae los datos dos veces: en el HTML de la tabla y como JSON dentro
// de los scripts de Next ("flight"). Se usa el JSON porque separa limpio el
// número de vela, el club y los puntos de cada regata (el HTML mezcla el
// nombre del barco con el club).

export const PAGINA_REGATTASLIVE = 'https://regattaslive.com/c/amy/cao-potre-2026/resultados';

// Código de cada clase en la página -> campeonato de Orzando (nombre y año).
export const CLASES_REGATTASLIVE: Record<string, { nombre: string; anio: number }> = {
  CAO: { nombre: 'Campeonato Argentino de Optimist', anio: 2026 },
  ENP: { nombre: 'Encuentro Nacional de Principiantes', anio: 2026 },
};

// Días de regata (fecha de Argentina) y horas en las que se mira la página.
export const FECHAS_DE_REGATA = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
export const HORA_DESDE = 9;

/** ¿Es un día del campeonato y ya pasó HORA_DESDE de Argentina (UTC-3)? */
export function dentroDeVentana(ahora: Date = new Date()): boolean {
  const ar = new Date(ahora.getTime() - 3 * 60 * 60 * 1000);
  return FECHAS_DE_REGATA.includes(ar.toISOString().slice(0, 10)) && ar.getUTCHours() >= HORA_DESDE;
}

interface CeldaRL {
  v: string;
  discarded?: boolean;
  // Flota de esa regata (Roja/Azul/Amarilla en la clasificatoria, Oro/Plata/
  // Bronce en la final); sin flotas la página manda "$undefined".
  fleet?: string;
}
interface FilaRL {
  rank: number;
  sail: string;
  name: string;
  club: string | null;
  net: string;
  cells: CeldaRL[];
  // Flota de la serie final (Oro/Plata/Bronce) cuando la clase ya se dividió;
  // sin dividir la página manda "$undefined".
  group?: { label?: string } | string | null;
}

/**
 * Sube cuando cambia cómo se lee la página: entra en el hash de la tabla, así
 * la próxima corrida vuelve a importar aunque la página no haya cambiado.
 */
export const VERSION_LECTURA = 2;

export interface ClaseRegattasLive {
  codigo: string;
  filas: FilaRL[];
}

/** Junta el JSON que Next incrusta en los scripts de la página. */
function textoDeFlight(html: string): string {
  let texto = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      texto += JSON.parse(m[1]) as string;
    } catch {
      /* fragmento que no es texto: se ignora */
    }
  }
  return texto;
}

/** Corta el arreglo JSON que empieza en `inicio` (un '['), respetando los textos. */
function arregloJSON(texto: string, inicio: number): string | null {
  let profundidad = 0;
  let enTexto = false;
  for (let i = inicio; i < texto.length; i++) {
    const c = texto[i];
    if (enTexto) {
      if (c === '\\') i++;
      else if (c === '"') enTexto = false;
    } else if (c === '"') enTexto = true;
    else if (c === '[') profundidad++;
    else if (c === ']' && --profundidad === 0) return texto.slice(inicio, i + 1);
  }
  return null;
}

/** Las tablas de resultados de la página, una por clase. */
export function leerClasesRegattasLive(html: string): ClaseRegattasLive[] {
  const texto = textoDeFlight(html);
  const clases: ClaseRegattasLive[] = [];
  for (const m of texto.matchAll(/"id":"clase-([A-Za-z0-9_-]+)"/g)) {
    const desde = m.index! + m[0].length;
    const marca = texto.indexOf('"rows":[', desde);
    if (marca === -1) continue;
    const json = arregloJSON(texto, marca + '"rows":'.length);
    if (!json) continue;
    try {
      clases.push({ codigo: m[1], filas: JSON.parse(json) as FilaRL[] });
    } catch {
      /* tabla ilegible: se ignora esa clase */
    }
  }
  return clases;
}

const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'von', 'da', 'di', 'y', 'van']);

/** "MAXIMO COROMINAS" / "joaquin figueroa" -> "Maximo Corominas". Los que ya vienen bien se dejan. */
export function nombrePropio(nombre: string): string {
  const n = nombre.replace(/\s+/g, ' ').trim();
  if (n !== n.toUpperCase() && n !== n.toLowerCase()) return n;
  return n
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && PARTICULAS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

/** "arg4133" / "Arg 4355" / "3924 ARG" / "CH424" -> "ARG 4133" / "ARG 4355" / "ARG 3924" / "CHI 424". */
export function velaNormalizada(vela: string): string {
  const m = vela.match(/^\s*([A-Za-z]{2,3})?[\s-]*(\d+)\s*([A-Za-z]{2,3})?\s*$/);
  if (!m) return vela.trim();
  const pais = (m[1] ?? m[3] ?? 'ARG').toUpperCase();
  return `${{ CH: 'CHI', AR: 'ARG' }[pais] ?? pais} ${m[2]}`;
}

// Clubes que la fuente escribe distinto de como están en Orzando.
const CLUB_EQUIVALENTE: Record<string, string> = {
  'CLUB NÁUTICO ALBATROS': 'CNAS',
  'CYA-YCA': 'CYA',
  'CNP CHI- CRSN': 'CNP CHI',
  'CRSN, CNVC': 'CRSN',
  'CNBB/CGLNM': 'CGLNM',
  'CPNLB-CBRIO': 'CPNLB',
  'CNPA-WIND': 'CNPA',
  CYLH: 'CYH',
};
// Lo que a veces se carga en el campo de club pero es el nombre del barco.
const NO_ES_CLUB = new Set(['CARPINCHO DEL PARANA', 'OHANA']);

export function clubNormalizado(club: string | null | undefined): string {
  const c = (club ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (!c || NO_ES_CLUB.has(c)) return '';
  return CLUB_EQUIVALENTE[c] ?? c;
}

const esNumero = (v: string) => /^\d+(\.\d+)?$/.test(v.trim());

/**
 * Convierte una tabla de la página al formato del importador. La página muestra
 * solo el código (DNC, BFD...) sin el puntaje: se lo deduce del total del barco
 * (neto = suma de las regatas no descartadas). Como todos los que reciben el
 * mismo código en una regata se llevan lo mismo, se toma el valor más repetido
 * entre los barcos donde se puede despejar. Si algo no cierra, lanza un error y
 * no se importa nada.
 */
export function aParseResult(filas: FilaRL[]): ParseResult[] {
  // Por rondas: primero las regatas que se despejan de barcos con un solo código;
  // con esos valores ya conocidos, barcos que tenían varios códigos (ej: DNC en
  // las regatas 3 y 4) pasan a tener uno solo, y así hasta que no haya avance.
  // No se promedia: el valor de un código cambia de regata a regata.
  const valores = new Map<number, number>();
  for (let avance = true; avance; ) {
    avance = false;
    const votos = new Map<number, Map<number, number>>();
    for (const f of filas) {
      let conocido = 0;
      const incognitas: number[] = [];
      f.cells.forEach((c, i) => {
        if (c.discarded || !c.v.trim()) return;
        if (esNumero(c.v)) conocido += Number(c.v);
        else if (valores.has(i)) conocido += valores.get(i)!;
        else incognitas.push(i);
      });
      if (incognitas.length !== 1) continue;
      const valor = Number(f.net) - conocido;
      if (!Number.isFinite(valor) || valor <= 0) continue;
      const porValor = votos.get(incognitas[0]) ?? new Map<number, number>();
      porValor.set(valor, (porValor.get(valor) ?? 0) + 1);
      votos.set(incognitas[0], porValor);
    }
    for (const [regata, porValor] of votos) {
      valores.set(regata, [...porValor.entries()].sort((a, b) => b[1] - a[1])[0][0]);
      avance = true;
    }
  }
  // Respaldo: cuando no se puede despejar (ej: todos los códigos de la regata
  // están descartados, o en barcos con varios códigos), un código vale lo que
  // la flota más grande de esa regata + 1 -es lo que se vio siempre en esta
  // página (57/56 en Timoneles según la regata, 79 en Principiantes). Igual se
  // valida abajo contra el total de cada barco.
  const respaldo = (regata: number): number | null => {
    const porFlota = new Map<string, number>();
    for (const f of filas) {
      const c = f.cells[regata];
      if (!c || !c.v.trim()) continue;
      const flota = c.fleet && c.fleet !== '$undefined' ? c.fleet : '';
      porFlota.set(flota, (porFlota.get(flota) ?? 0) + 1);
    }
    return porFlota.size ? Math.max(...porFlota.values()) + 1 : null;
  };
  const valorDelCodigo = (regata: number): number | null => valores.get(regata) ?? respaldo(regata);

  // Flotas finales en el orden en que aparecen (la mejor primero): en la
  // clasificación combinada toda una flota va antes que la siguiente.
  const flotaDe = (f: FilaRL) => (typeof f.group === 'object' && f.group?.label?.trim()) || null;
  const ordenFlotas = [...new Set(filas.map(flotaDe).filter((x): x is string => !!x))];

  const resultados: ParseResult[] = [];
  for (const f of filas) {
    const regatas: ParseResult['regatas'] = [];
    let neto = 0;
    f.cells.forEach((c, i) => {
      const v = c.v.trim();
      if (!v) return;
      let puntos: number;
      let observacion: string | null = null;
      if (esNumero(v)) puntos = Number(v);
      else {
        const valor = valorDelCodigo(i);
        if (valor === null) throw new Error(`No se pudo deducir el puntaje del código ${v} en la regata ${i + 1}`);
        puntos = valor;
        observacion = v.toUpperCase();
      }
      regatas.push({ numero: i + 1, puntajeBruto: puntos, observacion });
      if (!c.discarded) neto += puntos;
    });
    const total = Number(f.net);
    if (Math.abs(neto - total) > 0.01) throw new Error(`${f.name}: las regatas suman ${neto} y la página dice ${f.net}`);
    resultados.push({
      vela: velaNormalizada(f.sail),
      nombre: nombrePropio(f.name),
      club: clubNormalizado(f.club),
      puestoOficial: f.rank,
      totalOficial: total,
      ...(flotaDe(f) ? { flota: flotaDe(f)!, flotaOrden: ordenFlotas.indexOf(flotaDe(f)!) } : {}),
      regatas,
    });
  }
  return resultados;
}
