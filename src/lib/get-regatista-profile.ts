import { prisma } from "@/lib/db";
import { generarClasificacion, agruparPorRegatista } from "@/lib/scoring";
import { calcularLogros, type LogroHistorialEntry } from "@/lib/logros";
import { REGATAS_CLASIFICACION } from "@/lib/regatas-clasificacion";

// Data del perfil de un regatista -usada tanto por el perfil público
// (/regatistas/[id]) como por el dashboard propio (/mi-perfil), para que
// sean exactamente la misma información (antes el dashboard tenía su
// propia versión recortada, sin logros).
export async function getRegatistaProfile(id: string) {
  const regatista = await prisma.regatista.findUnique({
    where: { id },
    include: {
      club: true,
      otrosClubes: true,
      // Solo el apodo (decorativo) de la cuenta vinculada: nunca el email ni nada más.
      user: { select: { apodo: true } },
      // Solo hace falta saber en qué campeonatos corrió. Antes se traía cada
      // resultado con su regata, campeonato, clase y sede completos (repetidos
      // por cada regata): mucho más de lo que se usa.
      resultados: { select: { regata: { select: { campeonatoId: true } } } },
    },
  });

  if (!regatista) return null;

  // Encontrar todos los campeonatos únicos en los que participó
  const campeonatosIds = new Set(regatista.resultados.map((r) => r.regata.campeonatoId));
  const historial = [];
  const chartData = [];
  const historialLogros: LogroHistorialEntry[] = [];

  // Para saber su posición final, necesitamos calcular la clasificación de
  // todo cada campeonato. Una sola consulta con "in" en vez de un
  // findUnique por campeonato (antes, un regatista con 50 campeonatos
  // hacía 50 viajes seguidos a la base -más lento cuanto más historial).
  const campeonatos = await prisma.campeonato.findMany({
    where: { id: { in: [...campeonatosIds] }, estado: "PUBLICADO" },
    include: {
      clase: true,
      sede: true,
      // Solo las columnas que usa la clasificación (nada de fotos, JSON ni el
      // club entero repetido por cada resultado de toda la flota).
      regatas: REGATAS_CLASIFICACION,
    },
  });

  for (const campeonato of campeonatos) {
    const clasificacion = generarClasificacion(agruparPorRegatista(campeonato.regatas), campeonato.descartes);
    const miClasificacion = clasificacion.find((c) => c.regatistaId === id);

    if (miClasificacion) {
      historial.push({
        campeonato,
        posicion: miClasificacion.posicionFinal,
        totalInscriptos: clasificacion.length,
        puntosNetos: miClasificacion.totalNeto,
      });

      const fecha = campeonato.fechaInicio || new Date(campeonato.anio, 0, 1);
      chartData.push({
        campeonato: campeonato.nombre,
        posicion: miClasificacion.posicionFinal,
        anio: campeonato.anio,
        date: fecha,
      });

      // Diferencia de puntos con el 2° puesto, solo tiene sentido cuando
      // ganó (ver "margen-amplio" en logros.ts).
      const diferenciaSegundo =
        miClasificacion.posicionFinal === 1 && clasificacion[1]
          ? Math.round((clasificacion[1].totalNeto - miClasificacion.totalNeto) * 100) / 100
          : null;

      historialLogros.push({
        campeonatoId: campeonato.id,
        campeonatoNombre: campeonato.nombre,
        evento: campeonato.evento,
        claseId: campeonato.claseId,
        anio: campeonato.anio,
        fecha,
        posicion: miClasificacion.posicionFinal,
        totalInscriptos: clasificacion.length,
        diferenciaSegundo,
        resultados: miClasificacion.resultados.map((r) => ({
          regataNumero: r.regataNumero,
          puesto: r.puesto,
          descartado: r.descartado,
        })),
      });
    }
  }

  // Ordenar historial cronológicamente (más nuevo primero): por año y, dentro
  // del año, por fecha de inicio -antes solo por año, y los del mismo año
  // quedaban en el orden en que venían de la base. Sin fecha: al final del año.
  const tiempo = (c: { fechaInicio: Date | null }) => c.fechaInicio?.getTime() ?? -Infinity;
  historial.sort(
    (a, b) =>
      b.campeonato.anio - a.campeonato.anio ||
      tiempo(b.campeonato) - tiempo(a.campeonato) ||
      a.campeonato.nombre.localeCompare(b.campeonato.nombre)
  );

  // Ordenar chartData cronológicamente (más viejo primero para el gráfico)
  chartData.sort((a, b) => a.date.getTime() - b.date.getTime());

  const logros = await calcularLogros(
    { id: regatista.id, clubId: regatista.clubId, otrosClubesIds: regatista.otrosClubes.map((c) => c.id) },
    historialLogros
  );

  return { regatista, historial, chartData, logros };
}

export type RegatistaProfileData = NonNullable<Awaited<ReturnType<typeof getRegatistaProfile>>>;
