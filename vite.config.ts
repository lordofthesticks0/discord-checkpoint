import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function resolveOgImagePlugin(): Plugin {
  const vercelHost =
    process.env.VERCEL_ENV === 'production'
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
      : process.env.VERCEL_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;

  const ogImageUrl = vercelHost ? `https://${vercelHost}/og-image.png` : '/og-image.png';

  return {
    name: 'resolve-og-image',
    transformIndexHtml(html) {
      return html.replaceAll('content="/og-image.png"', `content="${ogImageUrl}"`);
    },
  };
}

export default defineConfig({
  plugins: [react(), resolveOgImagePlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
