// Pages en ligne mais hors index : balise robots « noindex, follow » (les liens restent suivis),
// hors sitemap, hors llms.txt, sans version .md. Elles restent dans le menu et le pied de page.
// Lu par BaseHead, astro.config.mjs (sitemap) et llms.txt. Pour réindexer une page : la retirer d'ici.
// En .mjs pour être importable depuis astro.config.mjs.
export const NOINDEX_PATHS = [
	// Page matériel FR et EN, sortie de l'index le 04/12/2026 (demande de Pierre)
	'/mon-materiel/',
	'/en/my-equipment/',
	// Page confidentialité FR et EN (06/12/2026) : elle informe, elle ne vise aucune requête
	'/confidentialite/',
	'/en/privacy/',
];

/** Vrai si la page doit porter « noindex, follow » (chemin avec ou sans / final) */
export const isNoindexPath = (pathname) =>
	NOINDEX_PATHS.includes(pathname.endsWith('/') ? pathname : `${pathname}/`);
