import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
    base: process.env.VITE_BASE || '/',
    plugins: [react()],
    server: {
        host: true,
        port: 3000,
        watch: {
            usePolling: true
        },
        proxy: {
            '/api': {
                target: 'http://backend:8000',
                changeOrigin: true,
                secure: false,
                timeout: 600000,          // 10 minutes
                proxyTimeout: 600000      // 10 minutes
            }
        }
    }
})
