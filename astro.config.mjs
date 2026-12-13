// @ts-check
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import sitemap from '@astrojs/sitemap';

const site = 'https://finaltouch.academy';

export default defineConfig({
  site,
  trailingSlash: 'always',
  compressHTML: true,
  // Static pages by default; the booking pages and /api routes run on the server.
  adapter: node({ mode: 'standalone' }),
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/404'),
      customPages: [`${site}/book-a-demo/`, `${site}/book-a-consultation/`],
    }),
  ],
});
