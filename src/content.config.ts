import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { categorySlugs } from './data/site';

// One file per piece in src/content/works/. A piece is either an image or a video.
const works = defineCollection({
	loader: glob({ pattern: '*.yaml', base: './src/content/works' }),
	schema: ({ image }) =>
		z
			.object({
				category: z.enum(categorySlugs),
				order: z.number(),
				alt: z.string().min(1),
				image: image().optional(),
				video: z.string().optional(),
				poster: image().optional(),
				// Height of black bands baked into the top and bottom of a video and its poster, in their
				// own pixels. The page trims them off so the piece shows at its real shape.
				bars: z.number().optional(),
				title: z.string().optional(),
				year: z.union([z.string(), z.number()]).optional(),
				medium: z.string().optional(),
				dimensions: z.string().optional(),
			})
			.refine((w) => Boolean(w.image) !== Boolean(w.video), {
				message: 'Give each piece either an image or a video.',
			}),
});

export const collections = { works };
