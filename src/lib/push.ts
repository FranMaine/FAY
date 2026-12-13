import webpush from 'web-push';
import { prisma } from '@/lib/db';
import { SITE_URL } from '@/lib/site';

// Notificaciones push (Web Push): llegan al celular o la compu sin pasar por
// el mail. En iPhone solo funcionan con la web agregada a la pantalla de
// inicio (iOS 16.4 o más). Sin las claves VAPID configuradas no se manda nada,
// igual que sendEmail sin RESEND_API_KEY.

export interface Aviso {
  titulo: string;
  texto: string;
  /** Ruta del sitio que se abre al tocar la notificación. */
  url: string;
}

export function clavePublicaPush(): string | null {
  return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY : null;
}

// El endpoint lo manda el navegador del usuario y el servidor le hace un POST:
// solo se aceptan los servicios de push reales.
const SERVICIOS = ['fcm.googleapis.com', '.push.apple.com', '.push.services.mozilla.com', '.notify.windows.com'];

export function endpointValido(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && SERVICIOS.some((s) => (s.startsWith('.') ? url.hostname.endsWith(s) : url.hostname === s));
  } catch {
    return false;
  }
}

/** Manda el aviso a todos los dispositivos de esas cuentas. Nunca lanza: un aviso que falla no debe romper la acción que lo disparó. */
export async function enviarPush(userIds: string[], aviso: Aviso): Promise<number> {
  try {
    const publica = clavePublicaPush();
    if (!publica || userIds.length === 0) return 0;
    const suscripciones = await prisma.suscripcionPush.findMany({ where: { userId: { in: userIds } } });
    if (suscripciones.length === 0) return 0;

    webpush.setVapidDetails(SITE_URL, publica, process.env.VAPID_PRIVATE_KEY!);
    const carga = JSON.stringify(aviso);
    const vencidas: string[] = [];
    let enviados = 0;
    await Promise.all(
      suscripciones.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, { TTL: 60 * 60 * 24, timeout: 10_000 });
          enviados++;
        } catch (error) {
          const estado = (error as { statusCode?: number }).statusCode;
          // 404/410: el dispositivo borró la app o quitó el permiso.
          if (estado === 404 || estado === 410) vencidas.push(s.id);
          else console.error('[push] No se pudo mandar:', estado, (error as Error).message);
        }
      })
    );
    if (vencidas.length > 0) await prisma.suscripcionPush.deleteMany({ where: { id: { in: vencidas } } });
    return enviados;
  } catch (error) {
    console.error('[push]', error);
    return 0;
  }
}

/** Aviso a todas las cuentas administradoras. */
export async function enviarPushAdmins(aviso: Aviso): Promise<number> {
  try {
    const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
    return await enviarPush(admins.map((a) => a.id), aviso);
  } catch (error) {
    console.error('[push]', error);
    return 0;
  }
}
