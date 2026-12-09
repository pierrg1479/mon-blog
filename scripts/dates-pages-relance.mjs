// Lancé après `astro build` (npm run build). Si l'intégration dates-pages a changé dans le
// registre une date qu'un article affichait déjà, les pages ont été produites avec l'ancienne :
// on relance le build une fois pour qu'elles montrent la nouvelle. Sinon, rien à faire.
// Chez Vercel le registre n'est jamais réécrit, donc pas de relance.
import { existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { RELANCE } from '../src/integrations/dates-pages.mjs';

if (existsSync(RELANCE)) {
	rmSync(RELANCE);
	console.log('[dates-pages] date de modification changée : nouveau build pour l’afficher');
	const build = spawnSync('npx', ['astro', 'build'], { stdio: 'inherit' });
	if (build.status !== 0) process.exit(build.status ?? 1);
	if (existsSync(RELANCE)) {
		console.error('[dates-pages] les dates affichées ne suivent toujours pas le registre après le second build');
		process.exit(1);
	}
}
