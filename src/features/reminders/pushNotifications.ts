import type { Language } from '../../lib/i18n'
import { supabase } from '../../lib/supabase'

export const DEVICE_PUSH_CHANGED = 'device-push-changed'

export type PushUiStatus =
  | 'loading'
  | 'unsupported'
  | 'missing_key'
  | 'denied'
  | 'enabled'
  | 'disabled'

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export function isIosWithoutStandalone() {
  if (typeof window === 'undefined') return false
  const ua = navigator.userAgent
  const isIos = /iPad|iPhone|iPod/.test(ua)
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  return isIos && !isStandalone
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

async function getServiceWorkerRegistration() {
  const existing = await navigator.serviceWorker.getRegistration('/sw.js')
  if (existing) return existing
  return navigator.serviceWorker.register('/sw.js')
}

function matchesKey(subscription: PushSubscription, key: string) {
  const bytes = new Uint8Array(subscription.options.applicationServerKey ?? new ArrayBuffer(0))
  const expected = urlBase64ToUint8Array(key)
  return bytes.length === expected.length && expected.every((byte,i) => bytes[i] === byte)
}

export async function inspectDevicePushStatus(): Promise<PushUiStatus> {
  if (!isPushSupported()) return 'unsupported'
  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
  if (!vapidPublicKey) return 'missing_key'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission !== 'granted') return 'disabled'

  const registration = await getServiceWorkerRegistration()
  const subscription = await registration.pushManager.getSubscription()
  if (!subscription || !matchesKey(subscription,vapidPublicKey)) return 'disabled'

  const { data, error } = await supabase.rpc('get_push_subscription_status', {
    p_endpoint: subscription.endpoint,
  })
  if (error) throw error
  return data ? 'enabled' : 'disabled'
}

export async function enableDevicePush(locale: Language): Promise<PushUiStatus> {
  if (!isPushSupported()) return 'unsupported'
  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
  if (!vapidPublicKey) return 'missing_key'

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    return permission === 'denied' ? 'denied' : 'disabled'
  }

  const registration = await getServiceWorkerRegistration()
  await navigator.serviceWorker.ready

  let subscription = await registration.pushManager.getSubscription()
  if (subscription && !matchesKey(subscription,vapidPublicKey)) {
    await disableDevicePush()
    subscription = null
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    })
  }

  const json = subscription.toJSON()
  const p256dh = json.keys?.p256dh ?? ''
  const authKey = json.keys?.auth ?? ''

  const { error } = await supabase.rpc('upsert_push_subscription', {
    p_endpoint: subscription.endpoint,
    p_p256dh: p256dh,
    p_auth_key: authKey,
    p_locale: locale,
    p_user_agent: navigator.userAgent.slice(0,512),
  })
  if (error) throw error

  window.dispatchEvent(new Event(DEVICE_PUSH_CHANGED))
  return 'enabled'
}

export async function disableDevicePush(): Promise<PushUiStatus> {
  if (!isPushSupported()) return 'unsupported'
  const registration = await navigator.serviceWorker.getRegistration('/sw.js')
  const subscription = await registration?.pushManager.getSubscription()
  if (subscription) {
    const { error } = await supabase.rpc('disable_push_subscription', {
      p_endpoint: subscription.endpoint,
    })
    const removed = await subscription.unsubscribe()
    if (error && !removed) throw error
  }
  window.dispatchEvent(new Event(DEVICE_PUSH_CHANGED))
  return 'disabled'
}

export async function syncDevicePushLocale(locale: Language) {
  if (!isPushSupported() || Notification.permission !== 'granted') return
  try {
    const registration = await navigator.serviceWorker.getRegistration('/sw.js')
    const subscription = await registration?.pushManager.getSubscription()
    if (!subscription) return
    await supabase.rpc('set_push_subscription_locale', {
      p_endpoint: subscription.endpoint,
      p_locale: locale,
    })
  } catch {
    // Không chặn thao tác chuyển ngôn ngữ trên giao diện nếu mạng tạm thời gián đoạn.
  }
}
