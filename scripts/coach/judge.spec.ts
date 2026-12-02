import { beforeAll, describe, expect, it } from 'vitest';
import type { Coach } from '#lib/domain/plan.ts';
import { signedSandbox, tempo, week3, type Sandbox } from '../fixtures/coach/sandbox.ts';

let base: Sandbox;
beforeAll(() => {
	base = signedSandbox();
}, 60_000);
const slow = { timeout: 60_000 };

const longer = { grade: 'MEANING', wrong: '2.5 mi continuous', right: '2.25 mi continuous' };
// why: not 2 mi, which is the text signed before the round, so applying it would rightly read as signed
const other = { grade: 'MEANING', wrong: '2.5 mi continuous', right: '2.75 mi continuous' };

function roundOnTempoWorkChangeAskingFirstHinshawSeiler(): Sandbox {
	const sb = base.clone();
	sb.edit(week3, '**2 mi continuous at', '**2.5 mi continuous at');
	expect(sb.coach('open', 'r1').status).toBe(0);
	expect(sb.askedOn('r1', tempo)).toStrictEqual(['first', 'hinshaw', 'seiler']);
	return sb;
}
const answer = (sb: Sandbox, coach: Coach, verdict: Record<string, unknown> | 'SIGN', round = 'r1') =>
	sb.answer(round, coach, {
		coach,
		packet: sb.packetCode(round, coach),
		answers: verdict === 'SIGN' ? [] : [{ unit: tempo, ...verdict }],
		signRest: true
	});
const fixes = (...list: unknown[]) => ({ verdict: 'FIX', fixes: list });
const tempoUnsigned = (sb: Sandbox) => sb.unsigned().includes(`${tempo}|first`);

describe('claim 5: every coach asked must sign', () => {
	it('the owner and one watcher signing is not enough while the other watcher has not answered (rules out owner-only signing)', slow, () => {
		const sb = roundOnTempoWorkChangeAskingFirstHinshawSeiler();
		answer(sb, 'first', 'SIGN');
		answer(sb, 'seiler', 'SIGN');
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(true);
		answer(sb, 'hinshaw', 'SIGN');
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(false);
	});

	it("a watcher's unapplied MEANING fix holds the unit, though the owner signed (rules out majority signing)", slow, () => {
		const sb = roundOnTempoWorkChangeAskingFirstHinshawSeiler();
		answer(sb, 'first', 'SIGN');
		answer(sb, 'seiler', 'SIGN');
		answer(sb, 'hinshaw', fixes(longer));
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(true);
	});

	it('the same fix filed by every coach asked, applied word for word, signs with no re-read', slow, () => {
		const sb = roundOnTempoWorkChangeAskingFirstHinshawSeiler();
		for (const coach of ['first', 'hinshaw', 'seiler'] as const) answer(sb, coach, fixes(longer));
		sb.edit(week3, '**2.5 mi continuous at', '**2.25 mi continuous at');
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(false);
	});

	it('a coach who signed the shown numbers has not signed the fixed numbers; filing the same fix signs (rules out signing work a coach never saw)', slow, () => {
		const sb = roundOnTempoWorkChangeAskingFirstHinshawSeiler();
		answer(sb, 'first', fixes(longer));
		answer(sb, 'hinshaw', fixes(longer));
		answer(sb, 'seiler', 'SIGN');
		sb.edit(week3, '**2.5 mi continuous at', '**2.25 mi continuous at');
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(true);
		answer(sb, 'seiler', fixes(longer));
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(false);
	});
});

describe('claim 5: conflicts go to the judge', () => {
	const conflict = () => {
		const sb = roundOnTempoWorkChangeAskingFirstHinshawSeiler();
		answer(sb, 'first', fixes(longer));
		answer(sb, 'hinshaw', fixes(other));
		answer(sb, 'seiler', 'SIGN');
		return sb;
	};
	const ruling = (sb: Sandbox, body: unknown) => sb.write('team/evo5/rounds/r1/answers/judge.json', JSON.stringify(body, null, '\t'));

	it('conflicting fixes never sign, even with one of them applied, and are put to the judge with both positions (rules out last-writer-wins)', slow, () => {
		const sb = conflict();
		sb.edit(week3, '**2.5 mi continuous at', '**2.25 mi continuous at');
		const out = sb.coach('settle').out;
		expect(tempoUnsigned(sb)).toBe(true);
		expect(out).toMatch(/dispute/i);
		expect(out).toContain('2.25 mi continuous');
		expect(out).toContain('2.75 mi continuous');
	});

	it("the judge's ruling, applied, signs the unit for everyone asked", slow, () => {
		const sb = conflict();
		ruling(sb, { round: 'r1', rulings: [{ unit: tempo, fixes: [longer], reason: 'shorter than FIRST short tempo already' }] });
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(true);
		sb.edit(week3, '**2.5 mi continuous at', '**2.25 mi continuous at');
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(false);
	});

	it("the losing coach's fix applied instead of the ruling never signs (rules out any fix satisfying a ruling)", slow, () => {
		const sb = conflict();
		ruling(sb, { round: 'r1', rulings: [{ unit: tempo, fixes: [longer], reason: 'ruled' }] });
		sb.edit(week3, '**2.5 mi continuous at', '**2.75 mi continuous at');
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(true);
	});

	it('a ruling written for another round does not count (rules out stale rulings)', slow, () => {
		const sb = conflict();
		ruling(sb, { round: 'earlier', rulings: [{ unit: tempo, fixes: [longer], reason: 'ruled' }] });
		sb.edit(week3, '**2.5 mi continuous at', '**2.25 mi continuous at');
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(true);
	});

	it('a DISPUTE holds the unit though the others signed; a ruling that the text stands signs it unchanged', slow, () => {
		const sb = roundOnTempoWorkChangeAskingFirstHinshawSeiler();
		answer(sb, 'first', 'SIGN');
		answer(sb, 'seiler', 'SIGN');
		answer(sb, 'hinshaw', { verdict: 'DISPUTE', against: 'first', line: 'Main: 2.5 mi continuous', position: 'Too long for the gear I set this week.' });
		const out = sb.coach('settle').out;
		expect(tempoUnsigned(sb)).toBe(true);
		expect(out).toMatch(/dispute/i);
		expect(out).toContain('Too long for the gear I set this week.');
		ruling(sb, { round: 'r1', rulings: [{ unit: tempo, fixes: [], reason: 'the text stands' }] });
		sb.coach('settle');
		expect(tempoUnsigned(sb)).toBe(false);
	});
});
