// Service worker de Orzando: solo recibe las notificaciones push (no cachea nada).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const aviso = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(aviso.titulo || 'Orzando', {
      body: aviso.texto || '',
      icon: '/icon.png',
      data: { url: aviso.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Solo rutas del propio sitio.
  const destino = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = destino.origin === self.location.origin ? destino.href : self.location.origin;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (ventanas) => {
      const abierta = ventanas[0];
      if (abierta) {
        const enfocada = await abierta.focus();
        if (enfocada.navigate) return enfocada.navigate(url);
      }
      return self.clients.openWindow(url);
    })
  );
});
