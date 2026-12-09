// Dates de modification des pages : un seul registre, src/dates-pages.json.
// Il alimente la date « Modifié le » affichée, le dateModified du JSON-LD, la balise
// article:modified_time, le champ `updated` du .md et le lastmod du sitemap.
// Tenu en fin de build par src/integrations/dates-pages.mjs : une date ne change que si
// l'empreinte du contenu de la page change. Jamais la date du fichier.
// Fonctions pures (sans accès disque) : importables depuis les mises en page.

/** Clé du registre : chemin de la page, avec / au début et à la fin */
export const cleDe = (pathname) => {
	const chemin = pathname.startsWith('/') ? pathname : `/${pathname}`;
	return chemin.endsWith('/') ? chemin : `${chemin}/`;
};

const deuxChiffres = (n) => String(n).padStart(2, '0');

/** Jour AAAA-MM-JJ d'une date, tel que la page l'affiche (heure locale, comme toLocaleDateString) */
export const jourLocal = (date) =>
	`${date.getFullYear()}-${deuxChiffres(date.getMonth() + 1)}-${deuxChiffres(date.getDate())}`;

/** Jour AAAA-MM-JJ d'aujourd'hui à Paris */
export const aujourdhuiParis = () =>
	new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
		new Date()
	);

/**
 * Date de modification d'une page, lue dans le registre (minuit UTC du jour inscrit).
 * Page absente du registre (nouvel article avant son premier build) : jour de publication.
 */
export const dateModifiee = (registre, pathname, publication) =>
	new Date(`${registre[cleDe(pathname)]?.date ?? jourLocal(publication)}T00:00:00Z`);
