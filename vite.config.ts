import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        // Tách riêng thư viện Supabase để giảm kích thước gói tải đầu tiên trên di động và tối ưu bộ nhớ đệm.
        manualChunks: {
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
})
