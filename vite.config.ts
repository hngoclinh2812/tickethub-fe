import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// Local: /api/auth được proxy về auth-service (localhost:8081), /api còn lại về
// order service (localhost:8080). Trên AWS, ALB định tuyến theo đúng hai path này
// nên FE không cần đổi gì.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      // Đặt trước '/api': Vite so khớp theo thứ tự khai báo
      '/api/auth': 'http://localhost:8081',
      '/api': 'http://localhost:8080',
    },
  },
})
