import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  integrations: [mdx(), react()],
  markdown: { shikiConfig: { theme: 'github-dark' } },
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      // Astro islands can request these after Vite's initial dependency scan.
      include: ['@radix-ui/react-tabs', 'lucide-react'],
    },
  },
});
