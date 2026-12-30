// Needed to show notifications on Android, and to reopen the chat when tapped
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then((list) => list[0]?.focus()));
});
