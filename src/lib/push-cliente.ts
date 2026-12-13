// Lado navegador de las notificaciones push (ver src/lib/push.ts).

export function pushSoportado(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function suscripcionActual(): Promise<PushSubscription | null> {
  if (!pushSoportado()) return null;
  const registro = await navigator.serviceWorker.getRegistration('/');
  return registro ? registro.pushManager.getSubscription() : null;
}

/** Saca este dispositivo (al desactivar o al cerrar sesión, para que no sigan llegando avisos de esa cuenta). */
export async function desactivarPush(): Promise<void> {
  const suscripcion = await suscripcionActual();
  if (!suscripcion) return;
  await fetch('/api/push', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: suscripcion.endpoint }),
  });
  await suscripcion.unsubscribe();
}

/**
 * Pide el permiso y deja este dispositivo suscripto. Hay que llamarla directo
 * desde un toque: iOS no muestra el permiso de otra forma. Devuelve false si
 * la persona no lo aceptó.
 */
export async function activarPush(clave: string): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await navigator.serviceWorker.register('/sw.js');
  const registro = await navigator.serviceWorker.ready;
  const suscripcion = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
  const res = await fetch('/api/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(suscripcion.toJSON()),
  });
  if (!res.ok) throw new Error((await res.json()).error || 'No se pudo activar');
  return true;
}
