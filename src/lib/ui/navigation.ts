import type { View } from './viewport.svelte.ts';

export type Tab = 'today' | 'plan' | 'progress';
export type TabHome = '/' | '/week' | '/progress';

export interface Place {
	routeId: string | null;
	params: Record<string, string>;
	hash: string;
}

export const tabLabels: Record<Tab, string> = { today: 'Today', plan: 'Plan', progress: 'Progress' };

const planRoutes: ReadonlySet<string | null> = new Set(['/week', '/day/[date]', '/rules']);
const pushedRoutes: ReadonlySet<string | null> = new Set(['/day/[date]', '/rules', '/sync']);
const isProgress = (routeId: string | null) => routeId === '/progress' || (routeId?.startsWith('/progress/') ?? false);

export function tabOf(routeId: string | null): Tab | undefined {
	if (routeId === '/') return 'today';
	if (planRoutes.has(routeId)) return 'plan';
	return isProgress(routeId) ? 'progress' : undefined;
}

export function shownTab(tab: Tab, view: View): Tab {
	return view === 'desk' && tab === 'today' ? 'plan' : tab;
}

export function isPushed(place: Place, view: View): boolean {
	if (place.routeId === '/progress') return view === 'phone' && place.hash.length > 0;
	return pushedRoutes.has(place.routeId) || isProgress(place.routeId);
}

export function tabHome(tab: Tab, view: View): TabHome {
	if (tab === 'progress') return '/progress';
	return view === 'phone' && tab === 'plan' ? '/week' : '/';
}

export function activeTab(place: Place, view: View, lastTab: Tab): Tab {
	return shownTab(tabOf(place.routeId) ?? lastTab, view);
}
