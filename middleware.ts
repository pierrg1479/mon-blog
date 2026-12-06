// Relevé des visites des robots (Vercel Routing Middleware, passe avant le cache).
// Chaque visite d'un robot (moteur, IA, outil SEO, script) est notée dans la base Upstash
// « robots-blog », que le crawler SEO relit chaque nuit avec une clé en lecture seule.
// Les visiteurs humains ne sont jamais enregistrés. L'écriture part après la réponse
// (waitUntil) et toute erreur est avalée : le site n'attend jamais la base et n'en dépend pas.
//
// Contrat avec le relevé (ne pas le changer d'un seul côté) :
// - une liste par jour UTC, `robots:AAAA-MM-JJ` : RPUSH d'une ligne JSON puis EXPIRE 14 jours,
//   en un seul appel /pipeline ; la clé de lecture ne peut pas lister les clés, d'où ces noms fixes ;
// - ligne : t (heure en ms), m (méthode), p (chemin et paramètres), ua (user agent, 300 car. au plus),
//   ip, pays (x-vercel-ip-country), ref (referer, 200 car. au plus), id (x-vercel-id, contre les doublons).
// Variables : KV_REST_API_URL et KV_REST_API_TOKEN (intégration Upstash, gardées chez Vercel).
// Pour arrêter la collecte : supprimer ce fichier.

export const config = {
	runtime: 'nodejs',
	// Pages, versions .md et fichiers pour robots (robots.txt, sitemaps, llms.txt, RSS), y compris les
	// adresses inconnues (404). Jamais les images, polices, CSS, JS ni les fichiers d'Astro : le
	// programme compte dans le quota d'appels de l'offre gratuite. Ni la mesure d'audience (depuis le
	// 06/12/2026) : chaque page vue envoie un POST à `/<16 caractères hexa>/view`, chemin propre au projet
	// que Vercel donne au script en production (`/_vercel/insights/view` est le chemin par défaut).
	matcher: [
		'/((?!_astro/|_vercel/|[0-9a-f]{16}/|_image|_server-islands/|api/|images/|fonts/|.*\\.(?:avif|webp|png|jpe?g|gif|svg|ico|css|js|mjs|map|json|woff2?|ttf|otf|mp4|webm|pdf)$).*)',
	],
};

const DUREE_CONSERVATION = 14 * 24 * 3600; // secondes : la purge se fait par l'expiration

// Robots nommés (mêmes familles que le classement du relevé) et scripts sans « bot » dans leur nom
const ROBOTS_NOMMES =
	/Google-|GoogleOther|Mediapartners-Google|APIs-Google|BingPreview|msnbot|adidxbot|ChatGPT-User|Claude-User|Perplexity-User|meta-external|meta-webindexer|facebookexternalhit|Amzn-|MistralAI-|Slurp|Ecosia|Qwantify|Screaming Frog|Barkrowler|Oncrawl|HeadlessChrome|WhatsApp|Mastodon|python-requests|python-urllib|aiohttp|httpx|curl\/|Wget|Go-http-client|node-fetch|undici|axios|okhttp|Java\/|libwww|HttpClient|Scrapy/i;
// Mots qu'on ne trouve que chez les robots (Googlebot, GPTBot, ClaudeBot, Bytespider, CCBot...)
const MOTS_ROBOT = /bot|crawl|spider|scrap|fetch|archiv/i;
// Faux positif connu : Cubot, marque de téléphones Android, dont le nom figure dans le user agent
const PAS_UN_ROBOT = /cubot/gi;

export function estUnRobot(ua: string): boolean {
	if (!ua.trim()) return true; // aucun navigateur n'envoie un user agent vide
	const sansFauxPositifs = ua.replace(PAS_UN_ROBOT, '');
	return MOTS_ROBOT.test(sansFauxPositifs) || ROBOTS_NOMMES.test(sansFauxPositifs);
}

function adresseIp(entetes: Headers): string {
	const transmise = entetes.get('x-forwarded-for')?.split(',')[0]?.trim();
	return entetes.get('x-real-ip') || transmise || '';
}

async function noter(ligne: string, jour: string): Promise<void> {
	const base = process.env.KV_REST_API_URL;
	const jeton = process.env.KV_REST_API_TOKEN;
	if (!base || !jeton) return;
	const cle = `robots:${jour}`;
	try {
		const reponse = await fetch(`${base.replace(/\/+$/, '')}/pipeline`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
			body: JSON.stringify([
				['RPUSH', cle, ligne],
				['EXPIRE', cle, String(DUREE_CONSERVATION)],
			]),
			signal: AbortSignal.timeout(5000),
		});
		if (!reponse.ok) {
			console.error(`Relevé des robots : Upstash a répondu ${reponse.status}`);
			return;
		}
		const resultats: unknown = await reponse.json();
		const erreur = Array.isArray(resultats) && resultats.find((r) => r && typeof r === 'object' && 'error' in r);
		if (erreur) console.error(`Relevé des robots : ${String(erreur.error).slice(0, 200)}`);
	} catch (e) {
		console.error(`Relevé des robots : écriture impossible (${e instanceof Error ? e.name : 'erreur'})`);
	}
}

type Contexte = { waitUntil?: (promesse: Promise<unknown>) => void };

// Ne renvoie jamais rien : la demande continue telle quelle vers le site
export default function middleware(request: Request, context?: Contexte): void {
	try {
		const entetes = request.headers;
		const ua = entetes.get('user-agent') ?? '';
		if (!estUnRobot(ua)) return;
		const adresse = new URL(request.url);
		const t = Date.now();
		const ligne = JSON.stringify({
			t,
			m: request.method,
			p: (adresse.pathname + adresse.search).slice(0, 2000),
			ua: ua.slice(0, 300),
			ip: adresseIp(entetes),
			pays: entetes.get('x-vercel-ip-country') ?? '',
			ref: (entetes.get('referer') ?? '').slice(0, 200),
			id: entetes.get('x-vercel-id') ?? '',
		});
		const ecriture = noter(ligne, new Date(t).toISOString().slice(0, 10));
		context?.waitUntil?.(ecriture);
	} catch {
		// le relevé ne doit jamais bloquer une page
	}
}
