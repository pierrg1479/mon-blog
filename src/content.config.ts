import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const blogSchema = ({ image }) =>
	z.object({
		h1: z.string().optional(),
		title: z.string(),
		description: z.string(),
		// Transform string to Date object
		pubDate: z.coerce.date(),
		// Pas de date de modification ici : elle vient du registre src/dates-pages.json
		heroImage: image().optional(),
		// Texte alternatif de l'image principale (par défaut : le H1)
		heroAlt: z.string().optional(),
		author: z.object({
			name: z.string(),
			avatar: z.string(),
			url: z.string().url().optional(),
		}),
		draft: z.boolean().optional(),
		// En ligne mais non répertorié : noindex, absent des listes, du flux, du sitemap, de llms.txt et des .md
		unlisted: z.boolean().optional(),
		// Slugs des articles à proposer en fin d'article (complétés par les plus récents)
		related: z.array(z.string()).optional(),
	});

const blog = defineCollection({
	// Load Markdown and MDX files in the `src/content/blog/` directory.
	loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
	// Type-check frontmatter using a schema
	schema: blogSchema,
});

const blogEn = defineCollection({
	// Load Markdown and MDX files in the `src/content/blog-en/` directory.
	loader: glob({ base: './src/content/blog-en', pattern: '**/*.{md,mdx}' }),
	// Type-check frontmatter using a schema
	schema: blogSchema,
});

export const collections = { blog, blogEn };
