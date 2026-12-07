import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

// Đăng ký trước Service Worker để hỗ trợ cài đặt PWA và bắt sự kiện chạm thông báo; chỉ xin quyền thông báo khi người dùng bấm nút bật.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Bỏ qua lỗi đăng ký trên môi trường không hỗ trợ Service Worker.
    })
  })
}

createRoot(document.getElementById('root')!).render(<App />)
