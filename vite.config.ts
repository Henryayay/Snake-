import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  base: './',
  preview: {
    allowedHosts: true,
  },
  plugins:
    mode === 'capacitor'
      ? []
      : [
          VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'],
            manifest: {
              name: 'SNAKE+',
              short_name: 'SNAKE+',
              description: 'Classic 16x16 Snake meets front-loaded Match-3 digestion and untimed Combo Shatters.',
              theme_color: '#0d0d12',
              background_color: '#0d0d12',
              display: 'standalone',
              orientation: 'any',
              start_url: './',
              scope: './',
              icons: [
                {
                  src: 'icons/icon-192.png',
                  sizes: '192x192',
                  type: 'image/png',
                  purpose: 'any maskable',
                },
                {
                  src: 'icons/icon-512.png',
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'any maskable',
                },
                {
                  src: 'icons/icon.svg',
                  sizes: 'any',
                  type: 'image/svg+xml',
                  purpose: 'any',
                },
              ],
            },
            workbox: {
              globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
            },
          }),
        ],
}));
