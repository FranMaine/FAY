import { createHash } from 'node:crypto';
import { after, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { permitir } from '@/lib/rate-limit';
import { registrarAuditoria } from '@/lib/auditoria';
import { refrescarSitio } from '@/lib/refrescar-cache';
import { avisarResultadosPublicados } from '@/lib/avisos-resultados';
import { sendEmail } from '@/lib/email';
import { SITE_URL } from '@/lib/site';
import { mensajeDeError } from '@/lib/utils';
import { importCampeonatoResults } from '@/lib/extractors/import-service';
import { validarResultados } from '@/lib/barlovento';
import {
  CLASES_REGATTASLIVE,
  PAGINA_REGATTASLIVE,
  aParseResult,
  dentroDeVentana,
  leerClasesRegattasLive,
  VERSION_LECTURA,
} from '@/lib/regattaslive';

export const maxDuration = 60;

const ACCION = 'regattaslive.importar';
const ACCION_FALLO = 'regattaslive.fallo';
// Máximo de regatistas que una carga puede quitar de un campeonato por haber desaparecido de la fuente.
const MAX_BAJAS = 5;
const ACTOR = { email: 'sistema', name: 'Importación automática (Regattas Live)' };
// Quien recibe un mail por cada cambio que se carga (o que no se pudo cargar).
const AVISO_CAMBIOS = 'franmaine1@gmail.com';

function escaparHTML(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function avisarCambio(subject: string, cuerpo: string) {
  try {
    await sendEmail({
      to: AVISO_CAMBIOS,
      subject,
      html: `<div style="font-family: sans-serif; max-width: 520px; margin: 0 auto;">${cuerpo}<p style="color: #94a3b8; font-size: 12px;">Fuente: ${PAGINA_REGATTASLIVE}</p></div>`,
    });
  } catch (error) {
    console.error('[regattaslive] no se pudo mandar el aviso', error);
  }
}

// Quienes reciben el aviso de que se cargó el primer resultado de cada campeonato.
const AVISAR_A = ['orzandovela@gmail.com', 'franmaine1@gmail.com'];

// Lee la página de resultados en vivo del Campeonato Argentino de Optimist y del
// Encuentro Nacional de Principiantes 2026 (Mendoza) e importa cada tabla al
// campeonato que corresponde. La llama una tarea de GitHub Actions cada 10
// minutos los días del campeonato (ver .github/workflows/regattaslive-optimist.yml).
//
// Los campeonatos ya existen en Orzando. Cada carga los deja PUBLICADOS (como la
// del Argentino de 420) y avisa por mail a quienes figuran: al publicar, a todos;
// en las actualizaciones siguientes, solo a quienes les cambió algo. Idempotente:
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
          select: { id: true, estado: true },
        });
        if (!campeonato) throw new Error(`No existe el campeonato "${nombre}" ${anio} en Orzando`);

        const hash = createHash('sha256').update(`v${VERSION_LECTURA}:${JSON.stringify(clase.filas)}`).digest('hex');
        let regatasAntes: number | null = null;
        let participantesAntes: number | null = null;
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
          const detallePrevio = previo?.detalle as { regatas?: number; participantes?: number } | null;
          regatasAntes = detallePrevio?.regatas ?? null;
          participantesAntes = detallePrevio?.participantes ?? null;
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
          if (!prueba) {
            await registrarAuditoria(ACTOR, ACCION_FALLO, 'Campeonato', entidadFallo, { hash, motivo: mensajeDeError(error) });
            // Una sola vez por versión de la tabla: las siguientes corridas la ven como falloConocido.
            const motivo = mensajeDeError(error);
            after(() =>
              avisarCambio(
                `No se pudo cargar: ${nombre}`,
                `<p>La carga automática desde Regattas Live encontró cambios en <strong>${nombre}</strong> pero <strong>no los importó</strong> porque algo no cierra:</p>
                 <p style="color:#b91c1c;">${escaparHTML(motivo)}</p>
                 <p>En Orzando quedan los resultados anteriores. Se vuelve a intentar sola cuando la tabla cambie.</p>`
              )
            );
          }
          throw error;
        }

        // La página marca qué regatas se descartan: la cantidad de descartes del
        // campeonato es la mayor que tenga algún barco (Orzando la usa para la tabla).
        const descartes = Math.max(0, ...clase.filas.map((f) => f.cells.filter((c) => c.discarded).length));
        const resumen = { clase: clase.codigo, participantes: filas.length, regatas: Math.max(...filas.map((f) => f.regatas.length)), descartes };
        if (prueba) {
          respuesta.push({ prueba: true, ...resumen });
          continue;
        }
        const resultado = await importCampeonatoResults(campeonato.id, filas);

        // Si los organizadores sacan a alguien de la tabla (ej: lo pasaron a otra
        // clase), el import solo actualiza y su fila vieja quedaría ahí, con un
        // puesto repetido. Se borran los resultados de quienes ya no figuran. Con
        // un tope: si desaparecen muchos de golpe, es más probable que la página
        // haya devuelto una tabla incompleta que un cambio real, y se avisa.
        const sobrantes = await prisma.resultado.findMany({
          where: { regata: { campeonatoId: campeonato.id }, regatistaId: { notIn: resultado.regatistaIds } },
          select: { id: true, regatista: { select: { nombre: true } } },
        });
        let quitados: string[] = [];
        if (sobrantes.length > 0) {
          const quienes = [...new Set(sobrantes.map((s) => s.regatista.nombre))];
          if (quienes.length > MAX_BAJAS) {
            const motivo = `${quienes.length} regatistas dejaron de figurar en la tabla de ${clase.codigo}: no se los quitó, revisar a mano (${quienes.slice(0, 5).join(', ')}...)`;
            // Con el hash: las corridas siguientes la ven como falloConocido y no repiten el mail.
            await registrarAuditoria(ACTOR, ACCION_FALLO, 'Campeonato', entidadFallo, { hash, motivo });
            after(() => avisarCambio(`Revisar a mano: ${nombre}`, `<p>${escaparHTML(motivo)}</p><p>El resto de la tabla sí se actualizó.</p>`));
            throw new Error(`${quienes.length} regatistas dejaron de figurar en la tabla de ${clase.codigo}: no se borró nada, revisar a mano (${quienes.slice(0, 5).join(', ')}...)`);
          }
          await prisma.resultado.deleteMany({ where: { id: { in: sobrantes.map((s) => s.id) } } });
          await registrarAuditoria(ACTOR, 'regattaslive.quitar', 'Campeonato', campeonato.id, { nombre, quitados: quienes });
          quitados = quienes;
        }
        const esPrimero = !(await prisma.auditLog.findFirst({ where: { accion: ACCION, entidadId: campeonato.id }, select: { id: true } }));
        await prisma.campeonato.update({
          where: { id: campeonato.id },
          data: { estado: 'PUBLICADO', fuenteUrl: PAGINA_REGATTASLIVE, descartes },
        });
        await registrarAuditoria(ACTOR, ACCION, 'Campeonato', campeonato.id, { nombre, hash, ...resumen });
        const campeonatoId = campeonato.id;
        after(() => avisarResultadosPublicados(campeonatoId));
        // Primera carga: aviso a los administradores para que lo revisen enseguida.
        if (esPrimero) {
          const enlace = `${SITE_URL}/campeonatos/${campeonatoId}`;
          after(async () => {
            for (const to of AVISAR_A) {
              await sendEmail({
                to,
                subject: `Se cargaron los resultados: ${nombre}`,
                html: `<div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
                  <h2 style="color: #1e293b;">Ya están los resultados en Orzando</h2>
                  <p>Se importaron y publicaron automáticamente desde Regattas Live (<strong>${nombre}</strong>): <strong>${resumen.participantes}</strong> participantes, <strong>${resumen.regatas}</strong> regatas. Son resultados provisorios y se van actualizando solos.</p>
                  <p style="margin: 24px 0;"><a href="${enlace}" style="background: #2563eb; color: white; padding: 10px 20px; border-radius: 8px; text-decoration: none; display: inline-block;">Revisar la tabla</a></p>
                </div>`,
              });
            }
          });
        }
        // Aviso de cada cambio que se cargó (la primera carga ya tiene su propio mail arriba).
        if (!esPrimero) {
          const enlace = `${SITE_URL}/campeonatos/${campeonatoId}`;
          const novedades: string[] = [];
          if (regatasAntes !== null && resumen.regatas !== regatasAntes) novedades.push(`Regatas: ${regatasAntes} → <strong>${resumen.regatas}</strong>`);
          if (participantesAntes !== null && resumen.participantes !== participantesAntes) novedades.push(`Participantes: ${participantesAntes} → <strong>${resumen.participantes}</strong>`);
          if (quitados.length > 0) novedades.push(`Ya no figuran (se quitaron): ${quitados.map(escaparHTML).join(', ')}`);
          const flotas = new Map<string, number>();
          for (const f of filas) if (f.flota) flotas.set(f.flota, (flotas.get(f.flota) ?? 0) + 1);
          if (flotas.size > 0) novedades.push(`Flotas: ${[...flotas].map(([n, c]) => `${escaparHTML(n)} (${c})`).join(', ')}`);
          if (novedades.length === 0) novedades.push('Correcciones en puntos o puestos (misma cantidad de regatas y participantes).');
          after(() =>
            avisarCambio(
              `Se actualizaron los resultados: ${nombre} (${resumen.regatas} regatas)`,
              `<p>La carga automática desde Regattas Live actualizó <strong>${nombre}</strong> en Orzando:</p>
               <ul>${novedades.map((n) => `<li>${n}</li>`).join('')}</ul>
               <p style="margin: 24px 0;"><a href="${enlace}" style="background: #2563eb; color: white; padding: 10px 20px; border-radius: 8px; text-decoration: none; display: inline-block;">Ver la tabla</a></p>`
            )
          );
        }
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
