// Service Worker xử lý nhận thông báo Web Push khi trang đã đóng và mở đúng lượt nhắc khi người dùng chạm vào.

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', event => {
  let payload = {
    title: 'Yên Tâm Học · 安心して学ぶ',
    body: 'Đến giờ kiểm tra Teams / Slack!',
    occurrenceId: '',
    url: '/',
  }

  if (event.data) {
    try {
      const parsed = event.data.json()
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || payload.body,
        occurrenceId: parsed.occurrenceId || '',
        url:
          parsed.url ||
          (parsed.occurrenceId
            ? '/?confirm=' + encodeURIComponent(parsed.occurrenceId)
            : '/'),
      }
    } catch {
      payload.body = event.data.text() || payload.body
    }
  }

  const options = {
    body: payload.body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: payload.occurrenceId ? 'reminder-' + payload.occurrenceId : 'yen-tam-hoc-reminder',
    renotify: true,
    data: {
      url: payload.url,
      occurrenceId: payload.occurrenceId,
    },
  }

  event.waitUntil(self.registration.showNotification(payload.title, options))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const data = event.notification.data || {}
  const occurrenceId = data.occurrenceId || ''
  const relativeUrl =
    data.url || (occurrenceId ? '/?confirm=' + encodeURIComponent(occurrenceId) : '/')
  const targetUrl = new URL(relativeUrl, self.location.origin).href

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async windowClients => {
        for (const client of windowClients) {
          if (new URL(client.url).origin === self.location.origin) {
            if (occurrenceId) {
              client.postMessage({ type: 'OPEN_CONFIRM', occurrenceId })
            }
            if ('navigate' in client) {
              await client.navigate(targetUrl)
            }
            return client.focus()
          }
        }
        return self.clients.openWindow(targetUrl)
      }),
  )
})
