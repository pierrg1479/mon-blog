// Registre des dates de modification (src/dates-pages.json), tenu en fin de build.
// Pour chaque page générée au build, l'empreinte (SHA-256) de son contenu, tiré de la page HTML
// finie comme la version .md (sans menu, pied de page, articles liés ni dates), est comparée
// à celle du registre :
// - même empreinte : la date ne bouge pas, quel que soit le nombre de builds ;
// - empreinte différente : la date passe à aujourd'hui (Paris) ;
// - page absente du registre : date de publication affichée par la page (article),
//   sinon aujourd'hui ; entrée sans empreinte : sa date est gardée (initialisation).
// Jamais la date du fichier, qui changerait tout le site à chaque build.
//
// En local, le registre est réécrit ; si une date affichée par un article a changé, le build
// est relancé une fois (scripts/dates-pages-relance.mjs) pour que la page montre la bonne.
// Chez Vercel, rien n'est écrit : le registre commité fait foi, un écart est seulement signalé
// (il vient d'un commit poussé sans `npm run build` local).
// Placée avant le sitemap dans astro.config.mjs : le lastmod lit le registre à jour.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { contentMarkdown } from './markdown-versions.mjs';
import { aujourdhuiParis, cleDe } from '../dates-pages.mjs';

const REGISTRE = fileURLToPath(new URL('../dates-pages.json', import.meta.url));
// Repère lu par scripts/dates-pages-relance.mjs (dossier .astro, hors dépôt)
export const RELANCE = fileURLToPath(new URL('../../.astro/dates-pages-relance', import.meta.url));

/** Registre tel qu'il est sur le disque (relu à chaque appel) */
export const lireRegistre = () => (existsSync(REGISTRE) ? JSON.parse(readFileSync(REGISTRE, 'utf-8')) : {});

const empreinteDe = (texte) => createHash('sha256').update(texte).digest('hex').slice(0, 16);

const trier = (registre) => Object.fromEntries(Object.entries(registre).sort(([a], [b]) => a.localeCompare(b)));

export default function datesPages() {
	return {
		name: 'dates-pages',
		hooks: {
			'astro:build:done': async ({ dir, pages, logger }) => {
				const outDir = fileURLToPath(dir);
				const chezVercel = process.env.VERCEL === '1' || Boolean(process.env.CI);
				const aujourdhui = aujourdhuiParis();
				const ancien = lireRegistre();
				const registre = {};
				const modifiees = [];
				const nouvelles = [];
				let relancer = false;

				for (const { pathname } of pages) {
					const htmlPath = `${outDir}${pathname}index.html`;
					if (!existsSync(htmlPath)) continue;
					const html = await readFile(htmlPath, 'utf-8');
					const cle = cleDe(pathname);
					const contenu = contentMarkdown(html, cle);
					if (contenu === null) continue;
					const empreinte = empreinteDe(contenu);
					// Date que la page affiche déjà (articles) : balise article:modified_time
					const affichee = html.match(/<meta property="article:modified_time" content="(\d{4}-\d{2}-\d{2})/)?.[1];
					const avant = ancien[cle];
					let entree;
					if (!avant) {
						entree = { date: affichee ?? aujourdhui, empreinte };
						nouvelles.push(cle);
					} else if (!avant.empreinte) {
						entree = { date: avant.date, empreinte };
					} else if (avant.empreinte === empreinte) {
						entree = avant;
					} else {
						entree = { date: aujourdhui, empreinte };
						modifiees.push(cle);
					}
					registre[cle] = entree;
					if (affichee && affichee !== entree.date) relancer = true;
				}

				if (chezVercel) {
					const ecarts = [...nouvelles, ...modifiees];
					if (ecarts.length > 0) {
						logger.warn(
							`registre pas à jour pour ${ecarts.join(', ')} : dates du registre gardées. Lancer npm run build en local et commiter src/dates-pages.json.`
						);
					} else {
						logger.info(`${Object.keys(registre).length} pages, registre à jour`);
					}
					return;
				}

				const retirees = Object.keys(ancien).filter((cle) => !(cle in registre));
				const texte = `${JSON.stringify(trier(registre), null, '\t')}\n`;
				if (!existsSync(REGISTRE) || readFileSync(REGISTRE, 'utf-8') !== texte) await writeFile(REGISTRE, texte);
				if (relancer) await writeFile(RELANCE, 'les dates affichées ne sont plus celles du registre\n');
				else await rm(RELANCE, { force: true });

				const detail = [
					modifiees.length && `modifiée(s) aujourd'hui : ${modifiees.join(', ')}`,
					nouvelles.length && `nouvelle(s) : ${nouvelles.join(', ')}`,
					retirees.length && `retirée(s) : ${retirees.join(', ')}`,
				].filter(Boolean);
				logger.info(
					`${Object.keys(registre).length} pages, ${detail.length ? detail.join(' ; ') : 'aucune date changée'}`
				);
			},
		},
	};
}
