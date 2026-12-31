import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel';
import { frToEnPaths } from './src/translations.mjs';
import { isNoindexPath } from './src/noindex-pages.mjs';
import markdownVersions from './src/integrations/markdown-versions.mjs';
import headingIds from './src/integrations/heading-ids.mjs';
import datesPages, { lireRegistre } from './src/integrations/dates-pages.mjs';
import { readdirSync, readFileSync } from 'node:fs';

const site = 'https://www.the-optimization-guy.com';

// Articles non répertoriés (`unlisted: true`) : hors sitemap
const unlistedPaths = new Set(
  [['src/content/blog', '/blog/'], ['src/content/blog-en', '/en/blog/']].flatMap(([dir, base]) =>
    readdirSync(dir)
      .filter((file) => /\.mdx?$/.test(file))
      .filter((file) => /^unlisted:\s*true\s*$/m.test(readFileSync(`${dir}/${file}`, 'utf-8').split(/^---\s*$/m)[1] ?? ''))
      .map((file) => `${base}${file.replace(/\.mdx?$/, '')}/`)
  )
);
const enToFrPaths = Object.fromEntries(Object.entries(frToEnPaths).map(([fr, en]) => [en, fr]));

// Sitemap : lastmod tiré du registre des dates (src/dates-pages.json, relu à jour en fin de build ;
// pages rendues à la demande comme l'accueil : pas de lastmod), et hreflang : mêmes paires que
// le <head> (BaseHead), x-default sur le FR
function withLastmodAndHreflang(item) {
  const path = new URL(item.url).pathname;
  const lastmod = lireRegistre()[path]?.date;
  if (lastmod) item.lastmod = lastmod;
  const frPath = frToEnPaths[path] ? path : enToFrPaths[path];
  if (!frPath) return item;
  const fr = new URL(frPath, site).href;
  const en = new URL(frToEnPaths[frPath], site).href;
  item.links = [
    { lang: 'fr', url: fr },
    { lang: 'en', url: en },
    { lang: 'x-default', url: fr },
  ];
  return item;
}

export default defineConfig({
  site,
  // Anciennes adresses de l'article tablette EN, encore connues de Google (404 relevées par le crawl du 04/12/2026)
  redirects: {
    '/en/blog/wall-mounted-home-wall-tablet/': { status: 301, destination: '/en/blog/wall-mounted-home-assistant-tablet/' },
    '/en/blog/wall-mounted-tablet-dashboard-home-assistant/': { status: 301, destination: '/en/blog/wall-mounted-home-assistant-tablet/' },
  },
  integrations: [
    mdx({ rehypePlugins: [headingIds] }),
    // Avant le sitemap : il lit le registre que cette intégration met à jour
    datesPages(),
    sitemap({
      filter: (page) => {
        const path = new URL(page).pathname;
        // Hors sitemap : admin, articles non répertoriés, pages hors index (src/noindex-pages.mjs)
        return path !== '/admin/' && !unlistedPaths.has(path) && !isNoindexPath(path);
      },
      serialize: withLastmodAndHreflang,
    }),
    markdownVersions(),
  ],
  output: 'server',
  adapter: vercel()
});
