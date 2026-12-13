import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { handleApiError } from '@/lib/api-error';
import { permitir } from '@/lib/rate-limit';
import { clavePublicaPush, endpointValido, enviarPush } from '@/lib/push';

const MAXIMO_POR_CUENTA = 10;

const endpointSchema = z.string().max(1000).refine(endpointValido, 'Dispositivo no admitido');
const suscripcionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

/** La clave pública para suscribirse (null: las notificaciones no están configuradas). */
export async function GET() {
  return NextResponse.json({ clave: clavePublicaPush() });
}

/** Activa las notificaciones en este dispositivo. */
export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    const userId = session.user.id;

    const { endpoint, keys } = suscripcionSchema.parse(await request.json());
    // Si el dispositivo lo usaba otra cuenta, pasa a esta.
    const datos = { userId, p256dh: keys.p256dh, auth: keys.auth };
    await prisma.suscripcionPush.upsert({ where: { endpoint }, create: { endpoint, ...datos }, update: datos });

    const sobrantes = await prisma.suscripcionPush.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip: MAXIMO_POR_CUENTA,
      select: { id: true },
    });
    if (sobrantes.length > 0) await prisma.suscripcionPush.deleteMany({ where: { id: { in: sobrantes.map((s) => s.id) } } });

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, 'POST /api/push');
  }
}

/** Manda una notificación de prueba a los dispositivos de la propia cuenta. */
export async function PUT() {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    if (!(await permitir(`push-prueba:${session.user.id}`, 5, 10 * 60 * 1000))) {
      return NextResponse.json({ error: 'Demasiados intentos. Probá de nuevo en unos minutos.' }, { status: 429 });
    }
    const enviados = await enviarPush([session.user.id], {
      titulo: 'Orzando',
      texto: 'Las notificaciones funcionan ⛵',
      url: '/mi-perfil/configuracion',
    });
    return NextResponse.json({ enviados });
  } catch (error) {
    return handleApiError(error, 'PUT /api/push');
  }
}

/** Desactiva las notificaciones en este dispositivo. */
export async function DELETE(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(await request.json());
    await prisma.suscripcionPush.deleteMany({ where: { endpoint, userId: session.user.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, 'DELETE /api/push');
  }
}
