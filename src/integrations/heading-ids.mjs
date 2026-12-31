// Ancres des titres : une espace insécable (avant « ? », « : »...) compte comme une espace normale,
// sinon corriger la typographie d'un titre changerait son ancre et casserait les liens vers elle.
import Slugger from 'github-slugger';
import { visit } from 'unist-util-visit';

const textOf = (node) => {
	let text = '';
	visit(node, 'text', (child) => {
		text += child.value;
	});
	return text;
};

export default function headingIds() {
	return (tree) => {
		const slugger = new Slugger();
		visit(tree, 'element', (node) => {
			if (!/^h[1-6]$/.test(node.tagName) || node.properties?.id) return;
			const id = slugger.slug(textOf(node).replace(/[\u00a0\u202f]/g, ' ')).replace(/-$/, '');
			node.properties = { ...node.properties, id };
		});
	};
}
