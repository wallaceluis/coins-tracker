import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Gera os ícones do PWA (192, 512, maskable e apple-touch) a partir do SVG em public/
// Rodar com: npx pwa-assets-generator
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    // Fundo escuro do tema nos ícones "maskable" e no do iPhone
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#070b14' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#070b14' } },
  },
  images: ['public/app-icon.svg'],
})
