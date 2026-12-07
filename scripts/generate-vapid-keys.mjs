// Tiện ích sinh cặp khóa VAPID (P-256 base64url) cho Web Push mà không cần cài thêm thư viện ngoài.
import crypto from 'node:crypto'

const ecdh = crypto.createECDH('prime256v1')
ecdh.generateKeys()

const publicKey = ecdh.getPublicKey('base64url')
const privateKey = ecdh.getPrivateKey('base64url')

console.log('# Dán khóa công khai vào .env.local và biến môi trường Vercel:')
console.log(`VITE_VAPID_PUBLIC_KEY=${publicKey}`)
console.log(`VAPID_PUBLIC_KEY=${publicKey}`)
console.log('\n# Chỉ lưu khóa riêng và bí mật Cron ở biến môi trường phía máy chủ Vercel:')
console.log(`VAPID_PRIVATE_KEY=${privateKey}`)
console.log('VAPID_SUBJECT=mailto:admin@yentamhoc.app')
console.log(`CRON_SECRET=${crypto.randomBytes(24).toString('base64url')}`)
