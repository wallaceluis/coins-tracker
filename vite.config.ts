import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serve em /coins-tracker/; local e outros hosts usam a raiz
  base: process.env.BASE_PATH ?? '/',
  plugins: [
    vue(),
    vueJsx(),
    vueDevTools(),
    tailwindcss(),
    // App instalável (PWA): ícone na tela inicial, abre em tela cheia e funciona sem rede
    // para o "esqueleto" do app. Os dados vêm sempre do Supabase (não ficam em cache).
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'app-icon.svg'],
      manifest: {
        id: '/financas',
        name: 'Finanças — Market Tracker',
        short_name: 'Finanças',
        description: 'Gastos, orçamento, cartões e investimentos, sozinho ou compartilhado.',
        lang: 'pt-BR',
        start_url: '/financas',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#070b14',
        theme_color: '#070b14',
        categories: ['finance', 'productivity'],
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Atalhos ao segurar o ícone (Android)
        shortcuts: [
          { name: 'Nova despesa', short_name: 'Despesa', url: '/financas?novo=expense' },
          { name: 'Nova receita', short_name: 'Receita', url: '/financas?novo=income' },
          { name: 'Para revisar', short_name: 'Revisar', url: '/financas?tab=transactions' },
        ],
        // Android: "Compartilhar" o texto de um SMS ou notificação com o app vira um lançamento
        share_target: {
          action: '/financas/compartilhar',
          method: 'GET',
          params: { title: 'title', text: 'text', url: 'url' },
        },
      },
      workbox: {
        navigateFallback: '/index.html',
        // As rotas da API e o Supabase nunca vêm do cache
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    },
  },
})


