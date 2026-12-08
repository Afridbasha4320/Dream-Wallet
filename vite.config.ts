import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    TanStackRouterVite(),
    react(),
    tailwindcss(),
    tsconfigPaths(),
    VitePWA({
      // 'prompt', not 'autoUpdate': autoUpdate reloads the open page the moment a new version
      // activates (e.g. when the app comes back from Recents after a deploy) and a half-typed
      // expense was lost. Now the new version waits for "Update now" or the next cold start.
      registerType: 'prompt',
      includeAssets: ['logo.png', 'logo-text.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'DreamPocket',
        short_name: 'DreamPocket',
        description: 'Simple personal and family expense manager',
        theme_color: '#f5f5f7',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        maximumFileSizeToCacheInBytes: 5000000,
      },
      devOptions: {
        enabled: true
      }
    })
  ],
  server: {
    port: 8081,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2500,
  }
});
