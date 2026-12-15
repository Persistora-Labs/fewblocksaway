import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { type Plugin, defineConfig, loadEnv } from 'vite';

/**
 * Social cards and canonical links need absolute URLs, but the site origin is only known per
 * deployment. VITE_SITE_URL (Terraform's `site_url`, set by the deploy workflow) replaces
 * __SITE_URL__ in index.html. Without it (development), URLs stay relative and the canonical
 * link is dropped.
 */
function siteMeta(siteUrl: string): Plugin {
  const site = siteUrl.replace(/\/+$/, '');
  if (site && !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(site)) throw new Error(`VITE_SITE_URL must be an https origin, got "${site}"`);
  return {
    name: 'fewblocksaway-site-meta',
    transformIndexHtml(html) {
      let out = html.replaceAll('__SITE_URL__', site);
      if (!site) out = out.replace(/\s*<link rel="canonical"[^>]*>/, '');
      return out;
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), siteMeta(loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL ?? '')],
  server: {
    // WEB_PORT / API_PROXY_TARGET let the end-to-end tests run their own isolated pair of servers.
    port: Number(process.env.WEB_PORT ?? 5173),
    strictPort: true,
    // Same-origin in development: the API runs on :8787 behind this proxy.
    proxy: {
      '/v1': process.env.API_PROXY_TARGET ?? 'http://localhost:8787',
      '/media': process.env.API_PROXY_TARGET ?? 'http://localhost:8787',
      // Link-preview pages for shared links (served by the API; CloudFront /s/* in AWS).
      '/s/': process.env.API_PROXY_TARGET ?? 'http://localhost:8787',
    },
  },
  build: {
    target: 'es2022',
    // Maps are generated for debugging but not referenced from the bundles; deploys skip *.map.
    sourcemap: 'hidden',
    // Vite 8 bundles with Rolldown: long-lived vendor chunks are codeSplitting groups.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|react-router)[\\/]/ },
            { name: 'query', test: /[\\/]node_modules[\\/]@tanstack[\\/]react-query[\\/]/ },
          ],
        },
      },
    },
  },
}));
