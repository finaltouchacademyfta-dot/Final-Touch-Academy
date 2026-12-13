// @ts-check
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import netlify from '@astrojs/netlify';
import sitemap from '@astrojs/sitemap';

const site = 'https://finaltouch.academy';
// Netlify sets NETLIFY=true during its builds. There the server parts run as Netlify Functions and
// enquiries are kept in Netlify Blobs; elsewhere a standalone Node server keeps them in SQLite.
const onNetlify = process.env.NETLIFY === 'true' || process.env.FTA_ADAPTER === 'netlify';

export default defineConfig({
  site,
  trailingSlash: 'always',
  compressHTML: true,
  // Static pages by default; the booking pages and /api routes run on the server.
  adapter: onNetlify ? netlify() : node({ mode: 'standalone' }),
  vite: { define: { __FTA_STORE__: JSON.stringify(onNetlify ? 'blobs' : 'sqlite') } },
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/404'),
      customPages: [`${site}/book-a-demo/`, `${site}/book-a-consultation/`],
    }),
  ],
});
