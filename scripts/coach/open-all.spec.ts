import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Coach } from '#lib/domain/plan.ts';
import { signedSandbox, tempo, week3, type Sandbox } from '../fixtures/coach/sandbox.ts';

let base: Sandbox;
beforeAll(() => {
	base = signedSandbox();
}, 60_000);
const fresh = () => base.clone();
const slow = { timeout: 120_000 };

interface ShownUnit {
	text: string;
	before?: string;
	change: string;
	owners: Coach[];
	coaches: Partial<Record<Coach, string>>;
}
interface SignaturesFile {
	signed: Record<string, Partial<Record<Coach, { hash: string; round: string }>>>;
	texts: Record<string, string>;
}

const shownOf = (sb: Sandbox, round: string) => (JSON.parse(sb.read(`team/evo5/rounds/${round}/shown.json`)) as { units: Record<string, ShownUnit> }).units;
const signaturesOf = (sb: Sandbox) => JSON.parse(sb.read('team/evo5/signatures.json')) as SignaturesFile;
const packetOf = (sb: Sandbox, round: string, coach: Coach) => sb.read(`team/evo5/rounds/${round}/${coach}.md`);
const sectionOf = (packet: string, unit: string) => {
	const start = packet.indexOf(`=== ${unit} (`);
	if (start < 0) throw new Error(`no section for ${unit}`);
	const next = packet.indexOf('\n=== ', start + 1);
	return packet.slice(start, next < 0 ? undefined : next);
};

// why: the real reference for "every signed unit and its owners" is the signed sandbox's own signatures.json, written by the baseline round
function signedByCoach(sb: Sandbox): Partial<Record<Coach, string[]>> {
	const out: Partial<Record<Coach, string[]>> = {};
	for (const [unit, by] of Object.entries(signaturesOf(sb).signed)) for (const coach of Object.keys(by) as Coach[]) (out[coach] ??= []).push(unit);
	return Object.fromEntries(Object.entries(out).map(([c, units]) => [c, units.toSorted()]));
}
const askedSorted = (sb: Sandbox, round: string) => Object.fromEntries(Object.entries(sb.asked(round)).map(([c, units]) => [c, units.toSorted()]));

const fileHashes = (root: string, dirs: string[], files: string[]) =>
	Object.fromEntries(
		[...dirs.flatMap((dir) => readdirSync(path.join(root, dir)).map((name) => `${dir}/${name}`)), ...files].map((f) => [
			f,
			createHash('sha256').update(readFileSync(path.join(root, f))).digest('hex')
		])
	);

const answerAll = (sb: Sandbox, round: string, overrides: Partial<Record<Coach, unknown[]>> = {}) => {
	for (const coach of Object.keys(sb.asked(round)) as Coach[])
		sb.answer(round, coach, { coach, packet: sb.packetCode(round, coach), answers: overrides[coach] ?? [], signRest: true });
};
const atAll = { grade: 'MEANING', wrong: 'Do not race it.', right: 'Do not race it at all.' };

describe('open --all: opening a round over already-signed text', () => {
	it('opens on a fully signed plan (rules out keeping the "nothing is unsigned" refusal for --all)', slow, () => {
		const sb = fresh();
		expect(sb.unsigned()).toStrictEqual([]);
		expect(sb.coach('open', 'r1', '--all').status).toBe(0);
	});

	it('every signed unit lands in each of its owners\' packets and nobody else\'s (rules out only unsigned units, only the first owner, or adding watchers)', slow, () => {
		const sb = fresh();
		const expected = signedByCoach(sb);
		expect(Object.keys(expected).length).toBeGreaterThan(1);
		expect(sb.coach('open', 'r1', '--all').status).toBe(0);
		expect(askedSorted(sb, 'r1')).toStrictEqual(expected);
	});

	it('watchers are not asked about signed units: tempo (Wednesday conditioning) goes to FIRST only (rules out routing signed units through the watch list)', slow, () => {
		const sb = fresh();
		expect(sb.coach('open', 'r1', '--all').status).toBe(0);
		expect(sb.askedOn('r1', tempo)).toStrictEqual(['first']);
		for (const [id, unit] of Object.entries(shownOf(sb, 'r1'))) expect(Object.keys(unit.coaches).toSorted(), id).toStrictEqual(unit.owners.toSorted());
	});

	it('each signed unit is a wording change whose before is its current, signed text (rules out "new" with no before, or a stale before)', slow, () => {
		const sb = fresh();
		const sigs = signaturesOf(sb);
		expect(sb.coach('open', 'r1', '--all').status).toBe(0);
		const shown = shownOf(sb, 'r1');
		expect(Object.keys(shown).toSorted()).toStrictEqual(Object.keys(sigs.signed).toSorted());
		for (const [id, unit] of Object.entries(shown)) {
			expect(unit.change, id).toBe('words');
			expect(unit.before, id).toBe(unit.text);
			for (const sig of Object.values(sigs.signed[id] ?? {})) expect(sigs.texts[sig.hash], id).toBe(unit.text);
		}
	});

	it('packets show signed text as unchanged lines: no ">" and no WAS (rules out marking every signed line as new to the coach)', slow, () => {
		const sb = fresh();
		expect(sb.coach('open', 'r1', '--all').status).toBe(0);
		for (const coach of Object.keys(sb.asked('r1')) as Coach[]) {
			const packet = packetOf(sb, 'r1', coach);
			expect(packet.split('\n').filter((l) => l.startsWith('> ') || l.startsWith('WAS ')), coach).toStrictEqual([]);
		}
		expect(sectionOf(packetOf(sb, 'r1', 'first'), tempo)).toMatch(/^ {2}.*Do not race it\./m);
	});

	it('a unit already unsigned keeps its own change, before and watchers under --all (rules out the signed-text entry overwriting the routed one)', slow, () => {
		const sb = fresh();
		sb.edit(week3, '**2 mi continuous at', '**2.5 mi continuous at');
		expect(sb.coach('open', 'r1', '--all').status).toBe(0);
		expect(sb.askedOn('r1', tempo)).toStrictEqual(['first', 'hinshaw', 'seiler']);
		const unit = shownOf(sb, 'r1')[tempo];
		expect(unit?.change).toBe('work');
		expect(unit?.before).toContain('2 mi continuous at');
		expect(unit?.text).toContain('2.5 mi continuous at');
		const section = sectionOf(packetOf(sb, 'r1', 'first'), tempo);
		expect(section).toMatch(/^WAS .*Main: 2 mi continuous at/m);
		expect(section).toMatch(/^> .*Main: 2\.5 mi continuous at/m);
		const expected = signedByCoach(sb);
		const asked = sb.asked('r1');
		for (const [coach, units] of Object.entries(expected)) expect(asked[coach as Coach]?.toSorted(), coach).toEqual(expect.arrayContaining(units));
	});

	it('without --all, open is unchanged: a wording edit opens a round of that one unit for its owner (rules out --all becoming the default)', slow, () => {
		const sb = fresh();
		sb.edit(week3, 'relaxed pick-ups', 'loose pick-ups');
		expect(sb.coach('open', 'r1').status).toBe(0);
		expect(sb.asked('r1')).toStrictEqual({ first: [tempo] });
		expect(Object.keys(shownOf(sb, 'r1'))).toStrictEqual([tempo]);
		const plain = fresh();
		expect(plain.coach('open', 'r1').status).not.toBe(0);
	});

	it('opening alone changes nothing in plan/, the week sources or signatures.json, and check stays green (rules out signing or un-signing on open)', slow, () => {
		const sb = fresh();
		const before = fileHashes(sb.dir, ['plan', 'team/evo5/weeks'], ['team/evo5/signatures.json']);
		expect(sb.coach('open', 'r1', '--all').status).toBe(0);
		expect(fileHashes(sb.dir, ['plan', 'team/evo5/weeks'], ['team/evo5/signatures.json'])).toStrictEqual(before);
		expect(sb.coach('check').status).toBe(0);
	});
});

describe('open --all: settle and close work as normal', () => {
	it('SIGN keeps the text: same hash, check green, plan untouched, close needs no --carry (rules out --all rounds requiring a change)', slow, () => {
		const sb = fresh();
		const hash = signaturesOf(sb).signed[tempo]?.first?.hash;
		const plan = fileHashes(sb.dir, ['plan', 'team/evo5/weeks'], []);
		expect(sb.coach('open', 'r1', '--all').status).toBe(0);
		answerAll(sb, 'r1', { first: [{ unit: tempo, verdict: 'SIGN' }] });
		expect(sb.coach('settle').status).toBe(0);
		expect(signaturesOf(sb).signed[tempo]?.first?.hash).toBe(hash);
		expect(sb.unsigned()).toStrictEqual([]);
		expect(sb.coach('close').status).toBe(0);
		expect(fileHashes(sb.dir, ['plan', 'team/evo5/weeks'], [])).toStrictEqual(plan);
		expect(sb.coach('open', 'r2').status).not.toBe(0);
	});

	it('an exact FIX on signed text, applied word for word, signs on the same answer and is not asked again (rules out a re-read or a second round)', slow, () => {
		const sb = fresh();
		expect(sb.coach('open', 'r1', '--all').status).toBe(0);
		answerAll(sb, 'r1', { first: [{ unit: tempo, verdict: 'FIX', fixes: [atAll] }] });
		expect(sb.coach('settle').status).toBe(0);
		sb.edit(week3, 'Do not race it.', 'Do not race it at all.');
		expect(sb.unsigned()).toStrictEqual([`${tempo}|first`]);
		expect(sb.coach('settle').status).toBe(0);
		expect(sb.unsigned()).toStrictEqual([]);
		expect(sb.coach('close').status).toBe(0);
		expect(sb.coach('open', 'r2').status).not.toBe(0);
	});

	it('a FIX on signed text applied with a one-character difference never signs (rules out --all rounds signing whatever text a "words" unit ends up with)', slow, () => {
		const sb = fresh();
		expect(sb.coach('open', 'r1', '--all').status).toBe(0);
		answerAll(sb, 'r1', { first: [{ unit: tempo, verdict: 'FIX', fixes: [atAll] }] });
		expect(sb.coach('settle').status).toBe(0);
		sb.edit(week3, 'Do not race it.', 'Do not race it at all!');
		expect(sb.coach('settle').status).toBe(0);
		expect(sb.unsigned()).toStrictEqual([`${tempo}|first`]);
		expect(sb.coach('close').status).not.toBe(0);
	});
});
