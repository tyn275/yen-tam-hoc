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
        occurrenceId: parsed.occurrenceId || '', taskId: parsed.taskId || '',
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
    tag: payload.taskId ? 'task-' + payload.taskId : payload.occurrenceId ? 'reminder-' + payload.occurrenceId : 'yen-tam-hoc-reminder',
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
  const url = new URL(relativeUrl, self.location.origin)
  if (url.origin !== self.location.origin) return
  const targetUrl = url.href

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async windowClients => {
        for (const client of windowClients) {
          if (new URL(client.url).origin !== self.location.origin) continue
          try {
            const handled = await new Promise(resolve => {
              const channel = new MessageChannel()
              const finish = value => { clearTimeout(timer); channel.port1.close(); resolve(value) }
              const timer = setTimeout(() => finish(false), 800)
              channel.port1.onmessage = event => finish(event.data === 'opened')
              client.postMessage({type:'OPEN_NOTIFICATION',url:targetUrl}, [channel.port2])
            })
            if (handled) return await client.focus()
            const target = await client.navigate(targetUrl)
            if (target) return await target.focus()
          } catch { /* Cửa sổ có thể đã đóng hoặc chưa do service worker quản lý. */ }
        }
        return self.clients.openWindow(targetUrl)
      }),
  )
})
