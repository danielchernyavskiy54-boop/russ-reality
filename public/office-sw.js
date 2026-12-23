// Alerts only. Private office pages and API responses never go into an offline cache.
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Russ Realty Group', {
      body: 'New inquiry. Open the office to review it.',
      icon: '/office-192.png',
      tag: 'office-inbox',
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const url = new URL('/admin', self.location.origin)
      for (const client of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
        if (new URL(client.url).pathname === url.pathname) {
          await client.focus()
          client.postMessage('inbox')
          return
        }
      }
      return self.clients.openWindow(url.href)
    })(),
  )
})
