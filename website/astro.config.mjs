import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { discovery } from './src/discovery';

export default defineConfig({
  site: 'https://tinfra.luqueee.dev',
  integrations: [mdx(), react(), discovery],
  markdown: { shikiConfig: { theme: 'github-dark' } },
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      // Astro islands can request these after Vite's initial dependency scan.
      include: ['@radix-ui/react-tabs', 'lucide-react'],
    },
  },
});
