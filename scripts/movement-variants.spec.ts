import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { isTimed, timerPhases } from '#lib/domain/interval-timer.ts';
import { MovementId } from '#lib/domain/movements.ts';
import { PlanSession, PlanWeek, type Block, type MovementWork } from '#lib/domain/plan.ts';
import { logSteps, nextLabel, stepTitle } from '#lib/features/log/steps.ts';
import { blockLines } from '#lib/features/today/prescription-lines.ts';
import SessionView from '#lib/features/today/SessionView.svelte';

// why: real data, the committed 13-week plan the athlete trains from
const plan: PlanSession[] = Array.from({ length: 13 }, (_, i) =>
	PlanWeek.parse(JSON.parse(readFileSync(`plan/week-${String(i + 1).padStart(2, '0')}.json`, 'utf8')))
).flat();
const session = (id: string) => plan.find((s) => s.id === id) ?? expect.fail(`no session ${id}`);
const block = (id: string, name: string) => session(id).blocks.find((b) => b.name === name) ?? expect.fail(`no block ${name} on ${id}`);
const lines = (b: Block) => blockLines(b).map((l) => l.text);
// why: coach prose (freeText, notes, contingencies) is the plan's text, not the app naming a movement; claim 3 keeps it unchanged
const structured = (b: Block) =>
	lines({ name: b.name, kind: b.kind, minutes: b.minutes, hard: b.hard, prescriptions: b.prescriptions.filter((p) => p.kind !== 'freeText') });
const metcon = (w: MovementWork): Block => ({ name: 'Metcon', kind: 'conditioning', minutes: 10, hard: false, prescriptions: [{ kind: 'amrap', minutes: 10, movements: [w] }] });
const works = plan.flatMap((s) =>
	s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => ('movements' in p ? p.movements.map((w) => ({ id: s.id, block: b.name, w })) : [])))
);
const html = (s: PlanSession) => render(SessionView, { props: { session: s, dayLabel: 'Today' } }).body;

describe('claim 1: a movement marked hang is named "hang power clean(s)"; the logged movement stays power_clean', () => {
	it('Week 3 Monday (2026-12-14) Long metcon reads "6 hang power cleans" (rules out the line ignoring the hang field: "6 power cleans")', () => {
		expect(session('evo5-w03-mon').date).toBe('2026-12-14');
		expect(structured(block('evo5-w03-mon', 'Long metcon'))).toEqual(['AMRAP 20', '0.3 mi bike', '6 hang power cleans', '3 strict pull-ups']);
	});

	it('Week 7 Monday dumbbell Long metcon reads "8 hang power cleans, 35 lb" (rules out hang dropped when a load follows, or "hang" placed after the count wrongly)', () => {
		expect(structured(block('evo5-w07-mon', 'Long metcon'))).toEqual(['AMRAP 20', '0.3 mi bike', '12 sit-ups', '8 hang power cleans, 35 lb']);
	});

	it("Today's rendered session for 2026-12-14 shows \"6 hang power cleans\" and never a bare \"6 power cleans\" (rules out a Today view that names the movement from another path)", () => {
		const body = html(session('evo5-w03-mon'));
		expect(body).toContain('6 hang power cleans');
		expect(body).not.toMatch(/6 power cleans/);
	});

	it('the other three power cleans in the plan (Week 5 Monday 12-9-6) stay "power cleans" (rules out every power clean becoming hang)', () => {
		expect(structured(block('evo5-w05-mon', 'Metcon'))).toEqual([
			'For time · 8 min cap',
			'12 power cleans',
			'12 dips',
			'9 power cleans',
			'9 dips',
			'6 power cleans',
			'6 dips'
		]);
	});

	it('across the whole plan exactly two movements carry hang, both power_clean, on Weeks 3 and 7 Monday; the other three power cleans do not (rules out a hand-edited or missing flag)', () => {
		const hung = works.filter((x) => x.w.hang === true).map((x) => `${x.id} ${x.block} ${x.w.movement}`);
		expect(hung).toEqual(['evo5-w03-mon Long metcon power_clean', 'evo5-w07-mon Long metcon power_clean']);
		expect(works.filter((x) => x.w.movement === 'power_clean' && x.w.hang === undefined).map((x) => x.id)).toEqual(['evo5-w05-mon', 'evo5-w05-mon', 'evo5-w05-mon']);
	});

	it('every structured line in the plan naming a power clean says "hang" exactly where the flag is (rules out a text match on the coach note deciding the wording)', () => {
		const named = plan.flatMap((s) => s.blocks.flatMap((b) => structured(b).filter((l) => /power clean/.test(l)).map((l) => `${s.id} ${l}`)));
		expect(named).toEqual([
			'evo5-w03-mon 6 hang power cleans',
			'evo5-w05-mon 12 power cleans',
			'evo5-w05-mon 9 power cleans',
			'evo5-w05-mon 6 power cleans',
			'evo5-w07-mon 8 hang power cleans, 35 lb'
		]);
	});

	it('the hang movements keep the movement id power_clean, and there is no separate hang movement id (rules out a new movement that would split history and progress)', () => {
		for (const id of ['evo5-w03-mon', 'evo5-w07-mon']) {
			const w = works.find((x) => x.id === id && x.w.hang === true)?.w;
			expect(w?.movement, id).toBe('power_clean');
		}
		expect(MovementId.options.filter((m) => /hang/.test(m))).toEqual([]);
	});

	it('singular and other amount kinds say hang too: "1 hang power clean", "30 s hang power clean" (rules out hang only on the plural reps path)', () => {
		const one: MovementWork = { movement: 'power_clean', hang: true, reps: 1 };
		const timed: MovementWork = { movement: 'power_clean', hang: true, seconds: 30 };
		expect(structured(metcon(one))).toContain('1 hang power clean');
		expect(structured(metcon(timed)).some((l) => /hang power clean/.test(l))).toBe(true);
	});

	it('in the logging flow, the two hang metcons name no movement at all: no set steps and no timer phase carries power_clean (rules out the log flow showing a bare "power clean" for them)', () => {
		for (const id of ['evo5-w03-mon', 'evo5-w07-mon']) {
			const s = session(id);
			expect(logSteps(s).filter((step) => step.movement === 'power_clean'), id).toEqual([]);
			const long = s.blocks.find((b) => b.name === 'Long metcon')!;
			const phases = long.prescriptions.filter(isTimed).flatMap(timerPhases);
			expect(phases.length, id).toBeGreaterThan(0);
			expect(phases.filter((p) => p.movement !== undefined), id).toEqual([]);
		}
	});
});

describe('claim 2: pull-ups are named "strict pull-up(s)" wherever the app names the movement', () => {
	it('a set line: Week 1 Tuesday "Strict pull-ups 5 × 5" (rules out the old "Pull-ups 5 × 5")', () => {
		expect(structured(block('evo5-w01-tue', 'Pull-ups'))).toEqual(['Strict pull-ups 5 × 5']);
	});

	it('a metcon line: 2026-12-14 "3 strict pull-ups", Fran "21 strict pull-ups" (rules out strict only on set lines)', () => {
		expect(structured(block('evo5-w03-mon', 'Long metcon'))).toContain('3 strict pull-ups');
		expect(structured(block('evo5-w02-mon', 'Fran'))).toContain('21 strict pull-ups');
	});

	it('a max-reps line: Week 12 "Max strict pull-ups" (rules out strict missing on the maxReps path)', () => {
		expect(structured(block('evo5-w12-mon', 'Pull-up max'))).toEqual(['Max strict pull-ups']);
	});

	it('a single rep reads "1 strict pull-up" (rules out only the plural label changing)', () => {
		expect(structured(metcon({ movement: 'pull_up', reps: 1 }))).toContain('1 strict pull-up');
	});

	it('log step titles and group summaries: "Strict pull-up · 1 of 5", "Strict pull-ups 5 × 5", Week 12 "Max strict pull-ups" (rules out the log flow keeping its own label)', () => {
		const tue = logSteps(session('evo5-w01-tue'));
		const pulls = tue.filter((s) => s.movement === 'pull_up');
		expect(pulls).toHaveLength(5);
		expect(stepTitle(pulls[0]!)).toBe('Strict pull-up · 1 of 5');
		expect(pulls[0]!.groupSummary).toBe('Strict pull-ups 5 × 5');
		const max = logSteps(session('evo5-w12-mon')).find((s) => s.movement === 'pull_up')!;
		expect(stepTitle(max)).toBe('Strict pull-up · 1 of 1');
		expect(max.groupSummary).toBe('Max strict pull-ups');
	});

	it('the "next" label into the pull-ups names them strict (rules out the next-set label using another wording)', () => {
		const steps = logSteps(session('evo5-w01-tue'));
		const first = steps.findIndex((s) => s.movement === 'pull_up');
		expect(first).toBeGreaterThan(0);
		expect(nextLabel(steps, first - 1)).toBe('Strict pull-ups 5 × 5');
		expect(nextLabel(steps, first)).toBe('5 strict pull-ups');
	});

	it('no structured line or log label anywhere in the plan names a pull-up without "strict" (rules out a path the change missed)', () => {
		const loose = (t: string) => /pull-up/i.test(t) && !/strict pull-up/i.test(t);
		const fromLines = plan.flatMap((s) => s.blocks.flatMap((b) => structured(b).filter(loose).map((l) => `${s.id} ${l}`)));
		const fromLog = plan.flatMap((s) => {
			const steps = logSteps(s);
			return steps.flatMap((st, i) => [stepTitle(st), st.groupSummary, nextLabel(steps, i) ?? ''].filter(loose).map((l) => `${s.id} ${l}`));
		});
		expect(fromLines).toEqual([]);
		expect(fromLog).toEqual([]);
		// why: a positive control, so the scan cannot pass by seeing no pull-ups at all
		expect(plan.flatMap((s) => s.blocks.flatMap(structured)).filter((l) => /strict pull-up/i.test(l)).length).toBeGreaterThan(20);
	});
});

// why: real data: every block's rendered lines at main (abc901d^), produced by main's own code over main's plan, so the comparison does not trust this branch's renderer
const mainLines = JSON.parse(readFileSync('scripts/fixtures/movement-variants/main-block-lines.json', 'utf8')) as Record<string, string[]>;
const branchLines: Record<string, string[]> = Object.fromEntries(plan.flatMap((s) => s.blocks.map((b) => [`${s.id} ${b.name}`, lines(b)] as const)));
const namesTheseMovements = (l: string) => /pull-up|power clean/i.test(l);
const changed = Object.entries(branchLines).flatMap(([key, now]) =>
	now.flatMap((l, i) => (l === mainLines[key]?.[i] ? [] : [{ key, was: mainLines[key]?.[i] ?? '', now: l }]))
);

describe("claim 3: the plan's other text is unchanged; only lines naming these movements changed since main", () => {
	it('the same blocks with the same number of lines as main (rules out a block or line added, dropped or reordered)', () => {
		expect(Object.keys(branchLines)).toEqual(Object.keys(mainLines));
		for (const [key, now] of Object.entries(branchLines)) expect(now.length, key).toBe(mainLines[key]?.length);
	});

	it('every line not naming a pull-up or power clean, coach prose included, is byte for byte as on main (rules out any other wording drifting)', () => {
		for (const [key, now] of Object.entries(branchLines))
			now.forEach((l, i) => {
				const was = mainLines[key]?.[i] ?? '';
				if (!namesTheseMovements(was)) expect(l, `${key} line ${i}`).toBe(was);
			});
	});

	it("no coach prose line changed, even where it names these movements (rules out a blanket text substitution, e.g. \"3 strict strict pull-ups\" in Week 3's How)", () => {
		const prose = new Set(plan.flatMap((s) => s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : [])))));
		expect(changed.filter((c) => prose.has(c.now))).toEqual([]);
	});

	it('each of the 24 changed lines is the main line with only "strict" before pull-up, or "hang" before the two flagged power cleans (rules out numbers, loads or units changing on those lines)', () => {
		const expected = (key: string, was: string) =>
			/^evo5-w0[37]-mon Long metcon$/.test(key) && /power clean/.test(was)
				? was.replace('power clean', 'hang power clean')
				: was.replace(/^Pull-up/, 'Strict pull-up').replace(/(\d+|Max) pull-up/, '$1 strict pull-up');
		for (const c of changed) expect(c.now, `${c.key}: ${c.was}`).toBe(expected(c.key, c.was));
		expect(changed.every((c) => namesTheseMovements(c.was))).toBe(true);
		expect(changed).toHaveLength(24);
		expect(changed.filter((c) => /power clean/.test(c.now)).map((c) => `${c.key} | ${c.now}`)).toEqual([
			'evo5-w03-mon Long metcon | 6 hang power cleans',
			'evo5-w07-mon Long metcon | 8 hang power cleans, 35 lb'
		]);
	});
});
