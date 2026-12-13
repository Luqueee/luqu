import { readFileSync, writeFileSync } from 'node:fs';
import type { AstroIntegration } from 'astro';
import { NodeHtmlMarkdown } from 'node-html-markdown';
import { parse, type HTMLElement } from 'node-html-parser';
import { repo } from './data/snippets';

const markdown = new NodeHtmlMarkdown(
  { ignore: ['button', 'svg', 'script', 'style'], blockElements: ['summary', 'details'] },
  {
    pre: ({ node }) => {
      const file = node.getAttribute('data-file');
      const language = node.getAttribute('data-language') ?? '';
      const source = node.textContent?.trimEnd() ?? '';
      const fence = source.includes('```') ? '~~~~' : '```';
      return {
        content: `${file ? `\`${file}\`\n\n` : ''}${fence}${language}\n${source}\n${fence}`,
        recurse: false,
        preserveWhitespace: true,
        surroundingNewlines: 2,
      };
    },
  },
);

function articleMarkdown(article: HTMLElement, canonical: string) {
  // The first file is server-rendered. The remaining tabs are readable without hydration.
  for (const fallback of article.querySelectorAll('noscript')) {
    fallback.replaceWith(...fallback.querySelectorAll('pre'));
  }
  for (const control of article.querySelectorAll(
    '[data-slot="code-block-header"], #exports, [aria-label="Exported symbols"]',
  )) {
    control.remove();
  }
  for (const link of article.querySelectorAll('a[href]')) {
    link.setAttribute('href', new URL(link.attributes.href, canonical).href);
  }
  const body = markdown.translate(article.innerHTML);
  for (const block of article.querySelectorAll('pre')) {
    if (!body.includes(block.textContent.trimEnd())) throw new Error(`Lost code in ${canonical}`);
  }
  return body;
}

function publishPage(dir: URL, pathname: string) {
  const folder = new URL(pathname, dir);
  const page = parse(readFileSync(new URL('index.html', folder), 'utf8'), {
    blockTextElements: { script: false, style: false },
  });
  const canonical = page.querySelector('link[rel="canonical"]')?.attributes.href;
  const description = page.querySelector('meta[name="description"]')?.attributes.content;
  const title = page.querySelector('h1')?.textContent.trim();
  if (!canonical || !description || !title || new URL(canonical).pathname !== `/${pathname}`) {
    throw new Error(`Missing or inconsistent page metadata: /${pathname}`);
  }
  const article = page.querySelector('.docs-prose');
  if (!article) {
    if (pathname.startsWith('docs/')) throw new Error(`Missing article: ${canonical}`);
    return { canonical, description };
  }
  const body = articleMarkdown(article, canonical);
  const text = `# ${title}\n\nSource: ${canonical}\n\n${body}\n`;
  writeFileSync(new URL('index.md', folder), text);
  return {
    canonical,
    description,
    text,
    entry: `- [${title}](${canonical}index.md): ${description}`,
  };
}

export const discovery: AstroIntegration = {
  name: 'tinfra-discovery',
  hooks: {
    'astro:build:done': ({ dir, pages }) => {
      const routes = pages.map(({ pathname }) => pathname).toSorted();
      const published = routes.map((path) => publishPage(dir, path));
      const home = published[0];
      if (!home || routes[0] !== '') throw new Error('Missing Tinfra home page');
      const urls = published.map(
        ({ canonical }) => `<url><loc>${canonical.replaceAll('&', '&amp;')}</loc></url>`,
      );
      writeFileSync(
        new URL('sitemap.xml', dir),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
      );
      writeFileSync(
        new URL('robots.txt', dir),
        `User-agent: *\nAllow: /\n\nSitemap: ${home.canonical}sitemap.xml\n`,
      );
      const docs = published.filter((page) => page.entry);
      const summary = `# Tinfra\n\n> ${home.description}\n\nTinfra 0.1.0 is experimental: install it with \`npm install --save-dev tinfra\`, try \`npx tinfra create demo\`, or run the examples from a repository checkout.`;
      const index = [
        summary,
        '## Documentation',
        docs.map(({ entry }) => entry).join('\n'),
        '## Optional',
        `- [All documentation](${home.canonical}llms-full.txt): Guides, examples and API declarations in one Markdown file.\n- [Source repository](${repo}): Code, tests and runnable examples.`,
      ];
      writeFileSync(new URL('llms.txt', dir), `${index.join('\n\n')}\n`);
      writeFileSync(
        new URL('llms-full.txt', dir),
        `${summary}\n\n${docs.map(({ text }) => text).join('\n---\n\n')}`,
      );
    },
  },
};
