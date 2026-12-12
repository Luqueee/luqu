import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

export const collections = {
  docs: defineCollection({
    loader: glob({ base: './src/content/docs/docs', pattern: '**/*.{md,mdx}' }),
    schema: z.object({ title: z.string().trim().min(1), description: z.string().trim().min(1) }),
  }),
};
