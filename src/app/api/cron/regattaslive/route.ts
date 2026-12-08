import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { permitir } from '@/lib/rate-limit';
import { registrarAuditoria } from '@/lib/auditoria';
import { refrescarSitio } from '@/lib/refrescar-cache';
import { mensajeDeError } from '@/lib/utils';
import { importCampeonatoResults } from '@/lib/extractors/import-service';
import { validarResultados } from '@/lib/barlovento';
import {
  CLASES_REGATTASLIVE,
  PAGINA_REGATTASLIVE,
  aParseResult,
  dentroDeVentana,
  leerClasesRegattasLive,
} from '@/lib/regattaslive';

export const maxDuration = 60;

const ACCION = 'regattaslive.importar';
const ACCION_FALLO = 'regattaslive.fallo';
const ACTOR = { email: 'sistema', name: 'Importación automática (Regattas Live)' };

// Lee la página de resultados en vivo del Campeonato Argentino de Optimist y del
// Encuentro Nacional de Principiantes 2026 (Mendoza) e importa cada tabla al
// campeonato que corresponde. La llama una tarea de GitHub Actions cada 10
// minutos los días del campeonato (ver .github/workflows/regattaslive-optimist.yml).
//
// Los campeonatos ya existen en Orzando y NO se publican acá: los resultados son
// provisorios y publicar manda mails a los regatistas. Se cargan en el estado que
// tengan (borrador) y se publican a mano cuando estén los finales. Idempotente:
// si la tabla no cambió desde la última carga, no hace nada.
//
// Sin clave, igual que la de Barlovento: siempre lee la misma página fija.
// ?prueba=1 solo lee y muestra qué haría; ?forzar=1 (solo admin) se salta la
// ventana de días y horas; ?reintentar=1 vuelve a intentar una versión que falló.
export async function POST(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const prueba = params.get('prueba') === '1';
    const forzar = params.get('forzar') === '1';
    const reintentar = params.get('reintentar') === '1';

    if (!(await permitir('cron-regattaslive', 8, 60 * 1000))) {
      return NextResponse.json({ error: 'Demasiados pedidos' }, { status: 429 });
    }
    if (forzar) {
      const session = await auth();
      if (!session || session.user.role !== 'ADMIN') {
        return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
      }
    }
    if (!prueba && !forzar && !dentroDeVentana()) {
      return NextResponse.json({ saltado: 'Fuera de los días y horarios del campeonato' });
    }

    const pagina = await fetch(PAGINA_REGATTASLIVE, {
      signal: AbortSignal.timeout(20_000),
      headers: { 'User-Agent': 'Orzando/1.0 (+https://orzando.com.ar)' },
    });
    if (!pagina.ok) throw new Error(`Regattas Live respondió ${pagina.status}`);
    const clases = leerClasesRegattasLive(await pagina.text()).filter((c) => CLASES_REGATTASLIVE[c.codigo]);
    if (clases.length === 0) {
      return NextResponse.json({ clases: 0, mensaje: 'No se encontraron tablas de resultados en la página' });
    }

    const respuesta: Record<string, unknown>[] = [];
    let hayError: string | null = null;

    for (const clase of clases) {
      const { nombre, anio } = CLASES_REGATTASLIVE[clase.codigo];
      const entidadFallo = `regattaslive-${clase.codigo}`;
      try {
        const campeonato = await prisma.campeonato.findFirst({
          where: { nombre: { equals: nombre, mode: 'insensitive' }, anio },
          select: { id: true },
        });
        if (!campeonato) throw new Error(`No existe el campeonato "${nombre}" ${anio} en Orzando`);

        const hash = createHash('sha256').update(JSON.stringify(clase.filas)).digest('hex');
        if (!prueba) {
          const previo = await prisma.auditLog.findFirst({
            where: { accion: ACCION, entidadId: campeonato.id },
            orderBy: { createdAt: 'desc' },
            select: { detalle: true },
          });
          if ((previo?.detalle as { hash?: string } | null)?.hash === hash) {
            respuesta.push({ clase: clase.codigo, sinCambios: true });
            continue;
          }
          if (!reintentar) {
            const fallo = await prisma.auditLog.findFirst({
              where: { accion: ACCION_FALLO, entidadId: entidadFallo },
              orderBy: { createdAt: 'desc' },
              select: { detalle: true },
            });
            if ((fallo?.detalle as { hash?: string } | null)?.hash === hash) {
              respuesta.push({ clase: clase.codigo, falloConocido: true });
              continue;
            }
          }
        }

        let filas;
        try {
          filas = aParseResult(clase.filas);
          const problemas = validarResultados(filas);
          if (problemas.length > 0) throw new Error(`No se importó: ${problemas.join('; ')}`);
        } catch (error) {
          if (!prueba) await registrarAuditoria(ACTOR, ACCION_FALLO, 'Campeonato', entidadFallo, { hash, motivo: mensajeDeError(error) });
          throw error;
        }

        const resumen = { clase: clase.codigo, participantes: filas.length, regatas: Math.max(...filas.map((f) => f.regatas.length)) };
        if (prueba) {
          respuesta.push({ prueba: true, ...resumen });
          continue;
        }
        const resultado = await importCampeonatoResults(campeonato.id, filas);
        await registrarAuditoria(ACTOR, ACCION, 'Campeonato', campeonato.id, { nombre, hash, ...resumen });
        respuesta.push({ importado: true, campeonatoId: campeonato.id, ...resumen, stats: resultado.stats });
      } catch (error) {
        hayError = mensajeDeError(error, 'Error al importar');
        respuesta.push({ clase: clase.codigo, error: hayError });
      }
    }

    if (!prueba) refrescarSitio();
    // 500 a propósito si alguna falló: así la tarea de GitHub queda en rojo y avisa por mail.
    return NextResponse.json({ resultados: respuesta }, { status: hayError ? 500 : 200 });
  } catch (error) {
    console.error('[regattaslive]', error);
    return NextResponse.json({ error: mensajeDeError(error, 'Error al importar') }, { status: 500 });
  }
}
