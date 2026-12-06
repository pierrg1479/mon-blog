// Archivage du trafic (Vercel Web Analytics) au-delà des 30 jours de l'offre gratuite.
// Tâche planifiée Vercel (schedule « archive-trafic » de vercel.json), privée : seul le planificateur
// de Vercel peut l'appeler, elle n'a pas d'adresse publique. Chaque nuit, elle relit les chiffres des
// 3 derniers jours UTC terminés (une nuit manquée est rattrapée, un chiffre tardif est mis à jour) et
// les copie dans la base Upstash « robots-blog », que le 104 relève avec sa clé en lecture seule.
//
// Contrat avec le relevé du 104 (ne pas le changer d'un seul côté) :
// - une clé par jour UTC, `trafic:AAAA-MM-JJ` : SET d'une valeur JSON, EX 30 jours (rattrapage
//   possible pendant 30 jours) ; réécrite telle quelle à chaque passage, le 104 garde la dernière ;
// - valeur : { v: 1, jour, copie (heure en ms), total, par: { requestPath, referrerHostname, country,
//   deviceType } } ; `total` est le champ `data` de l'API visits/count, chaque liste de `par` le champ
//   `data` de visits/aggregate pour cette dimension (100 lignes au plus, le reste groupé par l'API).
//   Les lignes sont gardées telles que l'API les rend (ex. { requestPath: "/confidentialite", visitors: 1,
//   pageviews: 1 }, chemins sans / final) : le 104 les interprète.
// - Statistiques agrégées seulement : aucune adresse IP, aucun identifiant de visiteur.
// Variables : VERCEL_ANALYTICS_TOKEN (jeton Vercel créé par Pierre, sensible, Production), VERCEL_TEAM_ID
// (facultatif, si l'API le demande), KV_REST_API_URL et KV_REST_API_TOKEN (déjà là pour middleware.ts).
// VERCEL_PROJECT_ID est fourni par Vercel. Pour arrêter : retirer ce fichier et le schedule de vercel.json.

import { handleSchedule } from '@vercel/schedules';

const API = 'https://api.vercel.com/v1/query/web-analytics/visits';
const JOURS = 3;
const DUREE_CONSERVATION = 30 * 24 * 3600; // secondes
const DIMENSIONS = ['requestPath', 'referrerHostname', 'country', 'deviceType'] as const;
const LIMITE = 100; // maximum de l'API

// Bornes d'un jour UTC. L'API arrondit `until` selon le grain (relevé le 06/12/2026) : visits/count le
// prend comme borne exclue (minuit suivant), visits/aggregate inclut l'heure qu'il désigne (23:00 pour
// finir à minuit). Toute réponse dont les bornes renvoyées ne sont pas minuit à minuit est refusée.
type Jour = { jour: string; debut: string; fin: string; derniereHeure: string };

// Les `n` derniers jours UTC terminés, du plus ancien au plus récent
function joursTermines(maintenant: Date, n: number): Jour[] {
	const jours: Jour[] = [];
	for (let i = n; i >= 1; i--) {
		const debut = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate() - i));
		const jour = debut.toISOString().slice(0, 10);
		jours.push({
			jour,
			debut: debut.toISOString(),
			fin: new Date(debut.getTime() + 24 * 3600 * 1000).toISOString(),
			derniereHeure: `${jour}T23:00:00.000Z`,
		});
	}
	return jours;
}

type Reponse = { data?: unknown; query?: { since?: string; until?: string } };

async function interroger(chemin: string, parametres: Record<string, string>, jeton: string, jour: Jour): Promise<unknown> {
	const adresse = new URL(`${API}/${chemin}`);
	for (const [cle, valeur] of Object.entries(parametres)) adresse.searchParams.set(cle, valeur);
	const reponse = await fetch(adresse, {
		headers: { Authorization: `Bearer ${jeton}` },
		signal: AbortSignal.timeout(20000),
	});
	if (!reponse.ok) {
		// Le corps d'erreur de l'API ne contient pas le jeton : on en garde le début pour comprendre
		throw new Error(`API Web Analytics ${chemin} : ${reponse.status} ${(await reponse.text()).slice(0, 300)}`);
	}
	const corps = (await reponse.json()) as Reponse;
	const { since, until } = corps.query ?? {};
	if (since !== jour.debut || until !== jour.fin) {
		throw new Error(`API Web Analytics ${chemin} : période ${since} → ${until} au lieu de ${jour.debut} → ${jour.fin}`);
	}
	return corps.data ?? null;
}

async function ecrire(cle: string, valeur: string): Promise<void> {
	const base = process.env.KV_REST_API_URL;
	const jeton = process.env.KV_REST_API_TOKEN;
	if (!base || !jeton) throw new Error('KV_REST_API_URL ou KV_REST_API_TOKEN absente');
	const reponse = await fetch(`${base.replace(/\/+$/, '')}/pipeline`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
		body: JSON.stringify([['SET', cle, valeur, 'EX', String(DUREE_CONSERVATION)]]),
		signal: AbortSignal.timeout(10000),
	});
	if (!reponse.ok) throw new Error(`Upstash a répondu ${reponse.status}`);
	const resultats: unknown = await reponse.json();
	const erreur = Array.isArray(resultats) && resultats.find((r) => r && typeof r === 'object' && 'error' in r);
	if (erreur) throw new Error(`Upstash : ${String(erreur.error).slice(0, 200)}`);
}

export const POST = handleSchedule(async (metadata) => {
	const jeton = process.env.VERCEL_ANALYTICS_TOKEN;
	const projectId = process.env.VERCEL_PROJECT_ID;
	if (!jeton || !projectId) {
		// Sans jeton, rien à faire : l'exécution le dit dans les journaux et finit sans erreur
		console.error(`Archivage du trafic : ${!jeton ? 'VERCEL_ANALYTICS_TOKEN' : 'VERCEL_PROJECT_ID'} absente, rien copié`);
		return;
	}
	const commun: Record<string, string> = { projectId };
	if (process.env.VERCEL_TEAM_ID) commun.teamId = process.env.VERCEL_TEAM_ID;

	for (const j of joursTermines(metadata.scheduledAt, JOURS)) {
		const [total, ...listes] = await Promise.all([
			interroger('count', { ...commun, since: j.debut, until: j.fin }, jeton, j),
			...DIMENSIONS.map((by) =>
				interroger('aggregate', { ...commun, since: j.debut, until: j.derniereHeure, by, limit: String(LIMITE) }, jeton, j),
			),
		]);
		const par = Object.fromEntries(DIMENSIONS.map((d, i) => [d, listes[i]]));
		await ecrire(`trafic:${j.jour}`, JSON.stringify({ v: 1, jour: j.jour, copie: Date.now(), total, par }));
		console.log(`Archivage du trafic : ${j.jour} copié (${JSON.stringify(total).slice(0, 120)})`);
	}
});
