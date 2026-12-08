import { createClient } from '@supabase/supabase-js'

// Khai báo tối thiểu cho môi trường hàm máy chủ trên Vercel để không phụ thuộc @types/node.
declare const process: { env: Record<string, string | undefined> }

export const maxDuration = 60

export interface VercelRequestLike {
  method?: string
  headers: Record<string, string | string[] | undefined>
}

export interface VercelResponseLike {
  status: (code: number) => VercelResponseLike
  json: (body: unknown) => void
}

interface ClaimedDelivery {
  id: string
  content?: string | null
  channel?: string
  title?: string
  scheduled_at: string
  subscription_id: string
  endpoint: string
  p256dh: string
  auth_key: string
  locale: 'vi' | 'ja'
  attempt: number
}
export const trustedPushEndpoint = new RegExp("^https://(fcm\\.googleapis\\.com|updates\\.push\\.services\\.mozilla\\.com|web\\.push\\.apple\\.com|([a-z0-9-]+\\.)*notify\\.windows\\.com)/")

const encoder = new TextEncoder()
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000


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

function buildLocalizedNotification(occ: ClaimedDelivery, locale: 'vi' | 'ja') {
  if (occ.title !== undefined) return JSON.stringify({
    title: locale === 'ja' ? 'タスクの期限が近づいています' : 'Nhiệm vụ sắp đến hạn',
    body: occ.title, taskId: occ.id, url: '/?tab=tasks&task=' + encodeURIComponent(occ.id),
  })
  const hm = formatVietnamHm(occ.scheduled_at)
  const url = `/?confirm=${encodeURIComponent(occ.id)}`
  if (locale === 'ja') {
    return JSON.stringify({
      title: `安心して学ぶ・${occ.channel}の確認時間です`,
      body: occ.content || `⏰ ${hm} のリマインド — タップして確認完了を記録（+10 EXP）`,
      occurrenceId: occ.id,
      channel: occ.channel,
      scheduledAt: occ.scheduled_at,
      url,
    })
  }
  return JSON.stringify({
    title: `Yên Tâm Học · Đến giờ kiểm tra ${occ.channel}`,
    body: occ.content || `⏰ Khung giờ ${hm} — Chạm để mở và xác nhận đã kiểm tra (+10 EXP).`,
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

  let sent = 0
  let failed = 0
  const signingKeys = { publicKey: vapidPublicKey, privateKey: vapidPrivateKey }
  async function deliver(kind: 'task' | 'reminder', job: ClaimedDelivery) {
    let failure: string | null = null
    let expired = false
    try {
      const url = new URL(job.endpoint)
      if (!trustedPushEndpoint.test(url.href) || url.username || url.password) {
        throw new Error('Endpoint Web Push không được hỗ trợ')
      }
      const payload = buildLocalizedNotification(job, job.locale)
      const body = await encryptWebPushPayload(payload, job.p256dh, job.auth_key)
      const authorization = await createVapidAuthorizationHeader(url.href, vapidSubject, signingKeys.publicKey, signingKeys.privateKey)
      const response = await fetch(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { Authorization: authorization, 'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream', TTL: '3600', Urgency: 'high' }, body,
      })
      if (!response.ok) {
        expired = response.status === 404 || response.status === 410
        failure = 'HTTP ' + response.status
      }
    } catch (err) {
      failure = err instanceof Error ? err.message.slice(0,240) : 'Push failed'
    }
    const now = new Date().toISOString()
    let update = supabaseAdmin.from(kind === 'task' ? 'task_push_deliveries' : 'push_deliveries')
      .update({ status: failure ? 'failed' : 'sent', last_error: failure, sent_at: failure ? null : now })
      .eq(kind === 'task' ? 'task_id' : 'occurrence_id', job.id).eq('subscription_id', job.subscription_id)
      .eq('attempt_count', job.attempt).eq('status','sending')
    if (kind === 'task') update = update.eq('notify_at',job.scheduled_at)
    const result = await update
    if (result.error) throw result.error
    if (expired) {
      const disabled = await supabaseAdmin.from('push_subscriptions').update({ disabled_at: now, updated_at: now })
        .eq('id',job.subscription_id).eq('endpoint',job.endpoint)
      if (disabled.error) throw disabled.error
    }
    if (failure) failed++
    else sent++
  }

  let hadError = false
  function recordError(stage: string, err: unknown) {
    hadError = true
    const code = err && typeof err === 'object' && 'code' in err ? err.code : undefined
    console.error('send-reminders', stage, code, err instanceof Error ? err.message : 'Database operation failed')
  }

  try {
    const scheduled = await supabaseAdmin.rpc('enqueue_upcoming_occurrences')
    if (scheduled.error) throw scheduled.error
  } catch (err) { recordError('enqueue_upcoming_occurrences', err) }

  const deadline = Date.now() + 16000
  const stopped = new Set<string>()
  do {
    let claimed = 0
    for (const kind of ['reminder', 'task'] as const) {
      if (stopped.has(kind)) continue
      try {
        const { data, error } = await supabaseAdmin.rpc(kind === 'task' ? 'claim_task_deliveries' : 'claim_push_deliveries')
        if (error) throw error
        const jobs = (data ?? []) as ClaimedDelivery[]
        claimed += jobs.length
        const outcomes = await Promise.allSettled(jobs.map(job => deliver(kind, job)))
        for (const outcome of outcomes) {
          if (outcome.status === 'rejected') {
            recordError(kind + ' delivery update', outcome.reason)
            stopped.add(kind)
          }
        }
      } catch (err) {
        recordError(kind + ' claim', err)
        stopped.add(kind)
      }
    }
    if (!claimed) break
  } while (Date.now() < deadline)
  if (hadError) res.status(500).json({ ok: false, sent, failed, error: 'Không thể xử lý hàng đợi thông báo' })
  else res.status(200).json({ ok: true, sent, failed })
}
