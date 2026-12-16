import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { PlanSession, PlanWeek, type Block } from '#lib/domain/plan.ts';
import { blockLines, contingencies } from './prescription-lines.ts';
import SessionView from './SessionView.svelte';

// why: frozen copies of the weeks served on 2026-12-16, so these prove how Today renders, not what the coach or committee writes next
const frozen = 'scripts/fixtures/served-2026-12-16';
const weekOf = (file: string) => PlanWeek.parse(JSON.parse(readFileSync(`${frozen}/${file}`, 'utf8')));
const planned = [1, 2, 7].flatMap((n) => weekOf(`plan/week-0${n}.json`));
const session = (id: string) => planned.find((s) => s.id === id)!;
const block = (id: string, name: string) => session(id).blocks.find((b) => b.name === name)!;
const coachMonday = weekOf('head-coach/weeks/week-02.json').find((s) => s.date === '2026-12-07')!;

const html = (s: PlanSession) => render(SessionView, { props: { session: s, dayLabel: 'Today' } }).body;
const mores = (body: string) => [...body.matchAll(/<details class="more[^"]*">([\s\S]*?)<\/details>/g)].map((m) => m[1]!);
const face = (body: string) => body.replaceAll(/<details class="more[^"]*">[\s\S]*?<\/details>/g, '');
const why = (body: string) => /<details class="why[^"]*">([\s\S]*?)<\/details>/.exec(body)?.[1] ?? '';
const header = (body: string) => /<header[^>]*>([\s\S]*?)<\/header>/.exec(body)?.[1] ?? '';
const paragraphs = (part: string) => [...part.matchAll(/<p class="why-text[^"]*">([^<]*)<\/p>/g)].map((m) => m[1]);

const pain = 'Pain or calf tightness: stop, walk home, log it.';
const longRun = block('evo5-w07-sat', 'Long run');

describe('claim: the session check is inside the "Why this session" disclosure, not the header', () => {
	const wednesday = session('evo5-w01-wed');

	it('frozen Dec 2: Why shows the why, then the check, one paragraph per line; the header has no check (rules out the check left in the header, or shown twice)', () => {
		expect(wednesday.check).toBeDefined();
		const body = html(wednesday);
		expect(paragraphs(why(body))).toEqual([wednesday.why, wednesday.check]);
		expect(header(body)).not.toContain(wednesday.check!);
		expect(body.split(wednesday.check!).length - 1).toBe(1);
	});

	it('a two-line check is two paragraphs under Why (rules out one paragraph with a newline, which a browser shows as one line)', () => {
		const twoLines = PlanSession.parse({ ...wednesday, check: 'Fever in the last 24 h: rest.\nIn doubt: easy.' });
		expect(paragraphs(why(html(twoLines)))).toEqual([wednesday.why, 'Fever in the last 24 h: rest.', 'In doubt: easy.']);
	});

	it('a session without a check has only its why under Why (rules out an empty check paragraph)', () => {
		const tuesday = session('evo5-w01-tue');
		expect(tuesday.check).toBeUndefined();
		expect(paragraphs(why(html(tuesday)))).toEqual([tuesday.why]);
	});
});

describe('claim: the always-on pain line is gone from Today (the Rules page has the pain rules)', () => {
	it.each(['evo5-w01-tue', 'evo5-w01-wed', 'evo5-w07-sat'])('%s renders no "Pain: stop that exercise and log it." (rules out the line kept on lift days or anywhere)', (id) => {
		expect(html(session(id))).not.toContain('Pain: stop that exercise and log it.');
	});
});

describe('claim: contingency free text moves from the block face into its More disclosure', () => {
	it('week 7 long run: the pain line is under More, before the detail parts, and not on the face; the pace lines stay on the face (rules out dropping it, showing it twice, or moving every line)', () => {
		const body = html(session('evo5-w07-sat'));
		const [more] = mores(body);
		expect(more).toContain(pain);
		expect(more!.indexOf(pain)).toBeLessThan(more!.indexOf('Scaling.'));
		expect(face(body)).not.toContain(pain);
		expect(face(body)).toContain('7.5 mi easy, no faster than 10:04/mi.');
		expect(face(body)).toContain('RPE 4 or less, full sentences the whole way.');
	});

	it('a block with contingencies but no detail still gets a More holding them (rules out More shown only when detail exists, which would hide the line entirely)', () => {
		const { detail: _detail, ...bare } = longRun;
		const noDetail = PlanSession.parse({ ...session('evo5-w07-sat'), blocks: [bare] });
		const body = html(noDetail);
		expect(mores(body)).toHaveLength(1);
		expect(mores(body)[0]).toContain(pain);
		expect(face(body)).not.toContain(pain);
	});

	it('a block with neither contingencies nor detail has no More (rules out an empty More)', () => {
		const cooldown = coachMonday.blocks.find((b) => b.name === 'Cool-down')!;
		expect(cooldown.detail).toBeUndefined();
		expect(mores(html(PlanSession.parse({ ...coachMonday, blocks: [cooldown] })))).toEqual([]);
	});
});

describe('claim: blockLines leaves contingencies off the face, and keeps them in place with { inline: true }', () => {
	const accessory = block('evo5-w02-tue', 'Accessory');
	const texts = (b: Block, inline?: boolean) => blockLines(b, inline === undefined ? undefined : { inline }).map((l) => l.text);

	it('week 2 Tuesday Accessory: contingencies() lists "Short of time...", "Time left..." and the "...? Build to RPE 8" question in plan order, and blockLines drops exactly those (rules out a filter that also drops the set lines or coach text)', () => {
		const ifs = contingencies(accessory);
		expect(ifs.map((t) => t.split(/[:?]/)[0])).toEqual(
			accessory.prescriptions.flatMap((p) => (p.kind === 'freeText' && /^(Short of time|Time left)|\? /.test(p.text) ? [p.text.split(/[:?]/)[0]] : []))
		);
		expect(ifs.length).toBeGreaterThanOrEqual(3);
		expect(texts(accessory)).toEqual(texts(accessory, true).filter((t) => !ifs.includes(t)));
		expect(texts(accessory).some((t) => ifs.includes(t))).toBe(false);
	});

	it('inline keeps every free text line where the coach put it, the same lines as before this change (rules out the round trip in plan-fixes losing a line)', () => {
		const inline = texts(longRun, true);
		expect(inline).toContain(pain);
		expect(inline.indexOf(pain)).toBeGreaterThan(inline.indexOf('RPE 4 or less, full sentences the whole way. Talk test beats pace, slower is never wrong, walk breaks are fine.'));
		expect(texts(longRun)).not.toContain(pain);
	});

	it('a block\'s rest line is kept when the last set prescription sits before a contingency (rules out the rest line dropped with the contingency)', () => {
		const pullUps = block('evo5-w01-tue', 'Pull-ups');
		const restLines = (b: Block, inline: boolean) => blockLines(b, { inline }).filter((l) => /rest/i.test(l.text)).map((l) => l.text);
		expect(contingencies(pullUps)).toContain('Pain: stop.');
		expect(restLines(pullUps, false)).toEqual(restLines(pullUps, true).filter((t) => t !== 'Pain: stop.'));
		expect(restLines(pullUps, false).length).toBeGreaterThan(0);
	});
});
