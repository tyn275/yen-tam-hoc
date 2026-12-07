import { createClient } from '@supabase/supabase-js'

// Khai báo tối thiểu cho môi trường hàm máy chủ trên Vercel để không phụ thuộc @types/node.
declare const process: { env: Record<string, string | undefined> }

export interface VercelRequestLike {
  method?: string
  headers: Record<string, string | string[] | undefined>
}

export interface VercelResponseLike {
  status: (code: number) => VercelResponseLike
  json: (body: unknown) => void
}

interface DueOccurrenceRow {
  id: string
  user_id: string
  channel: 'Teams' | 'Slack'
  scheduled_at: string
}

interface PushSubscriptionRow {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth_key: string
  locale: 'vi' | 'ja'
}

interface DeliveryRow {
  occurrence_id: string
  subscription_id: string
  status: 'pending' | 'sending' | 'sent' | 'failed'
  attempt_count: number
}

const encoder = new TextEncoder()
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000
const MAX_ATTEMPTS = 5

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (input.length % 4)) % 4)
  const base64 = (input + padding).replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64)
  const buffer = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0)
  const buffer = new ArrayBuffer(total)
  const result = new Uint8Array(buffer)
  let offset = 0
  for (const arr of arrays) {
    result.set(arr, offset)
    offset += arr.length
  }
  return result
}

async function hkdfDeriveBytes(
  ikm: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  byteLength: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const baseKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info,
    },
    baseKey,
    byteLength * 8,
  )
  return new Uint8Array(bits)
}

// Mã hóa nội dung Web Push theo chuẩn RFC 8291 (aes128gcm) bằng Web Crypto API sẵn có.
export async function encryptWebPushPayload(
  plaintext: string,
  uaPublicBase64Url: string,
  authSecretBase64Url: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublicBytes = fromBase64Url(uaPublicBase64Url)
  const authSecretBytes = fromBase64Url(authSecretBase64Url)
  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Khóa công khai p256dh của thiết bị không hợp lệ')
  }

  const ephemeralPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )
  const asPublicBytes = new Uint8Array(
    await crypto.subtle.exportKey('raw', ephemeralPair.publicKey),
  )
  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      ephemeralPair.privateKey,
      256,
    ),
  )

  const keyInfo = concatBytes(
    encoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes,
  )
  const ikm = await hkdfDeriveBytes(sharedSecret, authSecretBytes, keyInfo, 32)

  const salt = new Uint8Array(new ArrayBuffer(16))
  crypto.getRandomValues(salt)

  const cek = await hkdfDeriveBytes(
    ikm,
    salt,
    encoder.encode('Content-Encoding: aes128gcm\0'),
    16,
  )
  const nonce = await hkdfDeriveBytes(
    ikm,
    salt,
    encoder.encode('Content-Encoding: nonce\0'),
    12,
  )

  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, [
    'encrypt',
  ])
  // Thêm byte phân tách bản ghi cuối cùng 0x02 theo RFC 8188 / RFC 8291.
  const paddedPlaintext = concatBytes(encoder.encode(plaintext), new Uint8Array([0x02]))
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, tagLength: 128 },
      aesKey,
      paddedPlaintext,
    ),
  )

  const recordSize = new Uint8Array(new ArrayBuffer(4))
  new DataView(recordSize.buffer).setUint32(0, 4096, false)
  const keyIdLength = new Uint8Array([asPublicBytes.length])

  return concatBytes(salt, recordSize, keyIdLength, asPublicBytes, ciphertext)
}

// Tạo chữ ký VAPID ES256 theo chuẩn RFC 8292.
export async function createVapidAuthorizationHeader(
  endpoint: string,
  subject: string,
  vapidPublicKeyBase64Url: string,
  vapidPrivateKeyBase64Url: string,
): Promise<string> {
  const pubBytes = fromBase64Url(vapidPublicKeyBase64Url)
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('VAPID_PUBLIC_KEY phải là khóa P-256 không nén 65 byte (base64url)')
  }
  const x = toBase64Url(pubBytes.slice(1, 33))
  const y = toBase64Url(pubBytes.slice(33, 65))
  const d = toBase64Url(fromBase64Url(vapidPrivateKeyBase64Url))

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )

  const origin = new URL(endpoint).origin
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60
  const headerToken = toBase64Url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const payloadToken = toBase64Url(
    encoder.encode(JSON.stringify({ aud: origin, exp, sub: subject })),
  )
  const signingInput = `${headerToken}.${payloadToken}`
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      privateKey,
      encoder.encode(signingInput),
    ),
  )

  const jwt = `${signingInput}.${toBase64Url(signature)}`
  return `vapid t=${jwt}, k=${vapidPublicKeyBase64Url}`
}

function formatVietnamHm(isoString: string) {
  const shifted = new Date(new Date(isoString).getTime() + VIETNAM_OFFSET_MS)
  const hh = String(shifted.getUTCHours()).padStart(2, '0')
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function buildLocalizedNotification(occ: DueOccurrenceRow, locale: 'vi' | 'ja') {
  const hm = formatVietnamHm(occ.scheduled_at)
  const url = `/?confirm=${encodeURIComponent(occ.id)}`
  if (locale === 'ja') {
    return JSON.stringify({
      title: `安心して学ぶ・${occ.channel}の確認時間です`,
      body: `⏰ ${hm} のリマインド — タップして確認完了を記録（+10 EXP）`,
      occurrenceId: occ.id,
      channel: occ.channel,
      scheduledAt: occ.scheduled_at,
      url,
    })
  }
  return JSON.stringify({
    title: `Yên Tâm Học · Đến giờ kiểm tra ${occ.channel}`,
    body: `⏰ Khung giờ ${hm} — Chạm để mở và xác nhận đã kiểm tra (+10 EXP).`,
    occurrenceId: occ.id,
    channel: occ.channel,
    scheduledAt: occ.scheduled_at,
    url,
  })
}

function readHeader(headers: VercelRequestLike['headers'], name: string) {
  const value = headers[name] ?? headers[name.toLowerCase()]
  return Array.isArray(value) ? value[0] : value
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' })
    return
  }

  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    res.status(500).json({ error: 'Missing CRON_SECRET environment variable' })
    return
  }

  const authHeader = readHeader(req.headers, 'authorization')
  const customSecret = readHeader(req.headers, 'x-cron-secret')
  const authorized =
    authHeader === `Bearer ${cronSecret}` || customSecret === cronSecret

  if (!authorized) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const vapidPublicKey = process.env.VAPID_PUBLIC_KEY ?? process.env.VITE_VAPID_PUBLIC_KEY
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY
  const vapidSubject = process.env.VAPID_SUBJECT ?? 'mailto:admin@yentamhoc.app'

  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
    res.status(500).json({
      error:
        'Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY, or VAPID_PRIVATE_KEY',
    })
    return
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Bổ sung trước các lượt nhắc kế tiếp cho toàn bộ lịch đang hoạt động.
  await supabaseAdmin.rpc('enqueue_upcoming_occurrences')

  const now = new Date()
  const windowStartIso = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString()
  const nowIso = now.toISOString()

  const { data: dueRows, error: dueError } = await supabaseAdmin
    .from('reminder_occurrences')
    .select('id,user_id,channel,scheduled_at')
    .is('cancelled_at', null)
    .is('confirmed_at', null)
    .lte('scheduled_at', nowIso)
    .gte('scheduled_at', windowStartIso)
    .order('scheduled_at', { ascending: true })
    .limit(200)

  if (dueError) {
    res.status(500).json({ error: dueError.message })
    return
  }

  const occurrences = (dueRows ?? []) as DueOccurrenceRow[]
  if (!occurrences.length) {
    res.status(200).json({ ok: true, processedOccurrences: 0, sent: 0, failed: 0, skipped: 0 })
    return
  }

  const userIds = [...new Set(occurrences.map(item => item.user_id))]
  const occurrenceIds = occurrences.map(item => item.id)

  const [subsRes, deliveriesRes] = await Promise.all([
    supabaseAdmin
      .from('push_subscriptions')
      .select('id,user_id,endpoint,p256dh,auth_key,locale')
      .in('user_id', userIds)
      .is('disabled_at', null),
    supabaseAdmin
      .from('push_deliveries')
      .select('occurrence_id,subscription_id,status,attempt_count')
      .in('occurrence_id', occurrenceIds),
  ])

  if (subsRes.error) {
    res.status(500).json({ error: subsRes.error.message })
    return
  }
  if (deliveriesRes.error) {
    res.status(500).json({ error: deliveriesRes.error.message })
    return
  }

  const subsByUser = new Map<string, PushSubscriptionRow[]>()
  for (const sub of (subsRes.data ?? []) as PushSubscriptionRow[]) {
    const list = subsByUser.get(sub.user_id) ?? []
    list.push(sub)
    subsByUser.set(sub.user_id, list)
  }

  const deliveryMap = new Map<string, DeliveryRow>()
  for (const row of (deliveriesRes.data ?? []) as DeliveryRow[]) {
    deliveryMap.set(`${row.occurrence_id}:${row.subscription_id}`, row)
  }

  let sent = 0
  let failed = 0
  let skipped = 0

  for (const occ of occurrences) {
    const devices = subsByUser.get(occ.user_id) ?? []
    for (const device of devices) {
      const key = `${occ.id}:${device.id}`
      const existing = deliveryMap.get(key)

      // Bỏ qua thiết bị đã gửi thành công hoặc đã vượt quá số lần thử lại tối đa.
      if (existing?.status === 'sent' || (existing?.attempt_count ?? 0) >= MAX_ATTEMPTS) {
        skipped += 1
        continue
      }

      const nextAttemptCount = (existing?.attempt_count ?? 0) + 1
      const attemptAtIso = new Date().toISOString()

      await supabaseAdmin.from('push_deliveries').upsert(
        {
          user_id: occ.user_id,
          occurrence_id: occ.id,
          subscription_id: device.id,
          status: 'sending',
          attempt_count: nextAttemptCount,
          last_attempt_at: attemptAtIso,
          sent_at: null,
        },
        { onConflict: 'occurrence_id,subscription_id' },
      )

      try {
        const payload = buildLocalizedNotification(occ, device.locale)
        const encryptedBody = await encryptWebPushPayload(payload, device.p256dh, device.auth_key)
        const authorization = await createVapidAuthorizationHeader(
          device.endpoint,
          vapidSubject,
          vapidPublicKey,
          vapidPrivateKey,
        )

        const pushResponse = await fetch(device.endpoint, {
          method: 'POST',
          headers: {
            Authorization: authorization,
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: '3600',
            Urgency: 'high',
          },
          body: encryptedBody,
        })

        if (pushResponse.ok) {
          const sentAtIso = new Date().toISOString()
          await supabaseAdmin
            .from('push_deliveries')
            .update({
              status: 'sent',
              sent_at: sentAtIso,
              last_error: null,
            })
            .eq('occurrence_id', occ.id)
            .eq('subscription_id', device.id)
          sent += 1
        } else {
          const responseText = (await pushResponse.text()).slice(0, 240)
          const errorSummary = `HTTP ${pushResponse.status}${responseText ? `: ${responseText}` : ''}`
          await supabaseAdmin
            .from('push_deliveries')
            .update({
              status: 'failed',
              sent_at: null,
              last_error: errorSummary,
            })
            .eq('occurrence_id', occ.id)
            .eq('subscription_id', device.id)

          // Nếu endpoint đã bị hủy phía trình duyệt (404/410), tự động tắt thiết bị để không gửi lại vô ích.
          if (pushResponse.status === 404 || pushResponse.status === 410) {
            await supabaseAdmin
              .from('push_subscriptions')
              .update({
                disabled_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              })
              .eq('id', device.id)
          }
          failed += 1
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown push error'
        await supabaseAdmin
          .from('push_deliveries')
          .update({
            status: 'failed',
            sent_at: null,
            last_error: message.slice(0, 240),
          })
          .eq('occurrence_id', occ.id)
          .eq('subscription_id', device.id)
        failed += 1
      }
    }
  }

  res.status(200).json({
    ok: true,
    processedOccurrences: occurrences.length,
    sent,
    failed,
    skipped,
  })
}
