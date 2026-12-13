import { describe, expect, it } from 'vitest';
import { activeTab, isPushed, nameOf, tabHome, tabOf, type Place } from './navigation.ts';

const at = (routeId: string | null, params: Record<string, string> = {}, hash = ''): Place => ({ routeId, params, hash });

describe('tabOf', () => {
	it('puts each screen under its parent tab', () => {
		expect(tabOf('/')).toBe('today');
		expect(tabOf('/week')).toBe('plan');
		expect(tabOf('/day/[date]')).toBe('plan');
		expect(tabOf('/rules')).toBe('plan');
		expect(tabOf('/progress')).toBe('progress');
		expect(tabOf('/progress/benchmarks/[id]')).toBe('progress');
		expect(tabOf('/sync')).toBeUndefined();
		expect(tabOf('/progressive')).toBeUndefined();
	});
});

describe('activeTab', () => {
	it('shows Today as Plan on desktop, where Today is the plan pane', () => {
		expect(activeTab(at('/'), 'phone', 'today')).toBe('today');
		expect(activeTab(at('/'), 'desk', 'today')).toBe('plan');
	});

	it('highlights the tab Sync was opened from', () => {
		expect(activeTab(at('/sync'), 'phone', 'progress')).toBe('progress');
		expect(activeTab(at('/sync'), 'desk', 'today')).toBe('plan');
	});
});

describe('isPushed', () => {
	it('treats tab roots as not pushed and everything below them as pushed', () => {
		for (const route of ['/', '/week', '/progress']) expect(isPushed(at(route), 'phone')).toBe(false);
		for (const route of ['/day/[date]', '/rules', '/sync', '/progress/lifts', '/progress/lifts/[id]']) expect(isPushed(at(route), 'phone')).toBe(true);
	});

	it('pushes a searched history on phone, but selects it in the pane on desktop', () => {
		expect(isPushed(at('/progress', {}, 'lift:back-squat~1'), 'phone')).toBe(true);
		expect(isPushed(at('/progress', {}, 'lift:back-squat~1'), 'desk')).toBe(false);
	});
});

describe('nameOf', () => {
	it('names a back target the way its tab or title reads', () => {
		expect(nameOf(at('/'), 'phone')).toBe('Today');
		expect(nameOf(at('/'), 'desk')).toBe('Plan');
		expect(nameOf(at('/week'), 'phone')).toBe('Plan');
		expect(nameOf(at('/day/[date]', { date: '2026-12-04' }), 'phone')).toBe('Friday');
		expect(nameOf(at('/progress/benchmarks'), 'phone')).toBe('Benchmarks');
		expect(nameOf(at('/somewhere'), 'phone')).toBe('Back');
	});
});

describe('tabHome', () => {
	it('sends Plan to the week on phone and the grid on desktop', () => {
		expect(tabHome('plan', 'phone')).toBe('/week');
		expect(tabHome('plan', 'desk')).toBe('/');
		expect(tabHome('today', 'phone')).toBe('/');
		expect(tabHome('progress', 'desk')).toBe('/progress');
	});
});
