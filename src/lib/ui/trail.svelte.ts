import { resolve } from '$app/paths';
import { afterNavigate } from '$app/navigation';
import { activeTab, nameOf, tabHome, tabLabels, tabOf, type Place, type Tab } from './navigation.ts';
import type { View } from './viewport.svelte.ts';

interface Step extends Place {
	href: string;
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
		if (previous) return { href: previous.href, label: nameOf(previous, view), inApp: true };
		const tab = activeTab(here, view, lastTab);
		return { href: resolve(tabHome(tab, view)), label: tabLabels[tab], inApp: false };
	}
};

function stepOf(to: { url: URL; route: { id: string | null }; params: Record<string, string> | null }): Step {
	return { routeId: to.route.id, params: to.params ?? {}, hash: to.url.hash.slice(1), href: to.url.pathname + to.url.search + to.url.hash };
}

// why: mirrors the browser history so Back can name, and return to, the screen the athlete came from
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
