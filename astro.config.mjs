// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
	site: 'https://www.jadevega.com',
	// One address per page; vercel.json redirects the other form.
	trailingSlash: 'never',
	integrations: [sitemap()],
});
