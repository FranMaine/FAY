import { NextResponse } from 'next/server';
import { refrescarSitio } from '@/lib/refrescar-cache';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { registrarAuditoria, actorDe } from '@/lib/auditoria';
import { prisma } from '@/lib/db';
import { handleApiError } from '@/lib/api-error';

const bodySchema = z.object({ nombre: z.string().trim().min(2, 'Mínimo 2 caracteres') });

// Renombra un regatista puntual -pensado para "completar" un apellido
// suelto (ej: "PRUDEN") con el nombre completo real cuando un admin lo
// investigó y confirmó que es una persona distinta a los candidatos
// sugeridos, en vez de dejarlo para siempre como una sola palabra (ver
// /admin/regatistas/duplicados, opción "Crear como nuevo regatista").
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    const { id } = await params;
    const { nombre } = bodySchema.parse(await request.json());

    const anterior = await prisma.regatista.findUnique({ where: { id }, select: { nombre: true } });
    const regatista = await prisma.regatista.update({ where: { id }, data: { nombre } });
    void registrarAuditoria(actorDe(session), 'regatista.renombrar', 'Regatista', id, {
      nombreAnterior: anterior?.nombre,
      nombreNuevo: regatista.nombre,
    });
    refrescarSitio();
    return NextResponse.json(regatista);
  } catch (error) {
    return handleApiError(error, 'PATCH /api/admin/regatistas/[id]');
  }
}

// Elimina un regatista que sobra (ej: un nombre cargado por error, sin
// ningún resultado). Para no borrar historial ni dejar una cuenta sin ficha
// por accidente, se rechaza si tiene resultados o una cuenta vinculada: en
// esos casos hay que fusionarlo con la ficha correcta (conserva los
// resultados) o desvincular la cuenta primero.
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    const { id } = await params;
    const regatista = await prisma.regatista.findUnique({
      where: { id },
      select: { nombre: true, user: { select: { id: true } }, _count: { select: { resultados: true } } },
    });
    if (!regatista) return NextResponse.json({ error: 'Regatista no encontrado' }, { status: 404 });

    if (regatista.user) {
      return NextResponse.json(
        { error: 'Tiene una cuenta vinculada: desvinculala primero para poder eliminarlo.' },
        { status: 409 }
      );
    }
    const resultados = regatista._count.resultados;
    if (resultados > 0) {
      return NextResponse.json(
        {
          error: `Tiene ${resultados} resultado${resultados === 1 ? '' : 's'} cargado${resultados === 1 ? '' : 's'}: no se puede eliminar sin perder historial. Si es un duplicado, usá "Fusionar regatistas".`,
        },
        { status: 409 }
      );
    }

    // Aliases, favoritos y solicitudes de vinculación se borran en cascada.
    await prisma.regatista.delete({ where: { id } });
    void registrarAuditoria(actorDe(session), 'regatista.eliminar', 'Regatista', id, { nombre: regatista.nombre });
    refrescarSitio();
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, 'DELETE /api/admin/regatistas/[id]');
  }
}
