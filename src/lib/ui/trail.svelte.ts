import { resolve } from '$app/paths';
import { afterNavigate } from '$app/navigation';
import { activeTab, shownTab, tabHome, tabLabels, tabOf, type Place, type Tab } from './navigation.ts';
import type { View } from './viewport.svelte.ts';

interface Step extends Place {
	href: string;
	title: string;
}

let steps = $state.raw<Step[]>([]);
let lastTab = $state<Tab>('today');

export interface BackTarget {
	href: string;
	label: string;
	inApp: boolean;
}

export const trail = {
	get lastTab(): Tab {
		return lastTab;
	},
	back(here: Place, view: View): BackTarget {
		const previous = steps.at(-2);
		if (previous) return { href: previous.href, label: previous.routeId === '/' ? tabLabels[shownTab('today', view)] : previous.title, inApp: true };
		const tab = activeTab(here, view, lastTab);
		return { href: resolve(tabHome(tab, view)), label: tabLabels[tab], inApp: false };
	}
};

function stepOf(to: { url: URL; route: { id: string | null }; params: Record<string, string> | null }): Step {
	return { routeId: to.route.id, params: to.params ?? {}, hash: to.url.hash.slice(1), href: to.url.pathname + to.url.search + to.url.hash, title: document.title.split(' · ')[0] ?? '' };
}

// why: mirrors the browser history so Back can name, by its page title, and return to the screen the athlete came from
export function trackTrail(): void {
	afterNavigate((navigation) => {
		const { to } = navigation;
		if (!to) return;
		const step = stepOf(to);
		const tab = tabOf(step.routeId);
		if (tab) lastTab = tab;
		if (navigation.type === 'enter') steps = [step];
		else if (navigation.type === 'popstate' && navigation.delta < 0) {
			const kept = steps.slice(0, Math.max(0, steps.length + navigation.delta));
			steps = kept.at(-1)?.href === step.href ? kept : [step];
		} else if (steps.at(-1)?.href !== step.href) steps = [...steps, step];
	});
}
