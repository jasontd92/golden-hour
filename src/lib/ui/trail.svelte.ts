import { resolve } from '$app/paths';
import { afterNavigate } from '$app/navigation';
import { page } from '$app/state';
import { untrack } from 'svelte';
import { activeTab, shownTab, tabHome, tabLabels, tabOf, type Place, type Tab } from './navigation.ts';
import type { View } from './viewport.svelte.ts';

interface Step {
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
		if (previous) return { href: previous.href, label: previous.title || tabLabels[shownTab('today', view)], inApp: true };
		const tab = activeTab(here, view, lastTab);
		return { href: resolve(tabHome(tab, view)), label: tabLabels[tab], inApp: false };
	}
};

// why: mirrors the browser history so Back can name, by its page title, and return to the screen the athlete came from; Today's title is the bare app name, so it is left blank and named by its tab
export function trackTrail(): void {
	afterNavigate((navigation) => {
		const { to, type } = navigation;
		if (!to) return;
		const tab = tabOf(to.route.id);
		if (tab) lastTab = tab;
		const step = { href: to.url.href, title: to.route.id === '/' ? '' : (document.title.split(' · ')[0] ?? '') };
		const back = type === 'popstate' && navigation.delta < 0;
		const kept = back ? steps.slice(0, navigation.delta) : steps;
		if (type === 'enter') steps = [step];
		else if (kept.at(-1)?.href !== step.href) steps = back ? [step] : [...kept, step];
		else steps = kept;
	});

	// why: a hash change on the same page (a search result on Progress) fires no afterNavigate, yet the browser's Back returns to it, so the trail records it too
	$effect(() => {
		const href = page.url.href;
		untrack(() => {
			const last = steps.at(-1);
			if (!last || last.href === href || last.href.split('#')[0] !== href.split('#')[0]) return;
			steps = steps.at(-2)?.href === href ? steps.slice(0, -1) : [...steps, { href, title: last.title }];
		});
	});
}
