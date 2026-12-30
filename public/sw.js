self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// a push from the server: show it unless the chat is already on screen
self.addEventListener('push', (e) => {
  const data = e.data.json();
  e.waitUntil(clients.matchAll({ type: 'window' }).then((list) => {
    if (list.some((c) => c.visibilityState === 'visible')) return;
    return self.registration.showNotification(data.title, {
      body: data.body,
      tag: data.tag,
      renotify: true,
      icon: '/icon-192.png',
      vibrate: data.tag === 'call' ? [500, 200, 500, 200, 500] : [200],
      requireInteraction: data.tag === 'call',
    });
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then((list) =>
    list[0] ? list[0].focus() : clients.openWindow('/')));
});
