import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { longMetcon, signedSandbox, tempo, week3, type Sandbox } from '../fixtures/coach/sandbox.ts';

let base: Sandbox;
beforeAll(() => {
	base = signedSandbox();
}, 60_000);
const slow = { timeout: 60_000 };

// why: "Cooldown: 0.5 mi easy." is in the Wednesday tempo once, in the source and as shown; "RPE 6-7" is in it twice. Not "Do not race it.": a signed coach fix in team/evo5/app-text.json covers that sentence, so editing its source breaks generation by design
const fix = (wrong: string, right: string, grade: 'MEANING' | 'WORDING' = 'MEANING') => ({ grade, wrong, right });
const shown = 'Cooldown: 0.5 mi easy.';
const fixed = 'Cooldown: 0.5 mi easy, or walk.';
const atAll = fix(shown, fixed);

function roundAskingFirstAloneAfterWordingEdit(): Sandbox {
	const sb = base.clone();
	sb.edit(week3, 'relaxed pick-ups', 'loose pick-ups');
	expect(sb.coach('open', 'r1').status).toBe(0);
	expect(sb.asked('r1')).toStrictEqual({ first: [tempo] });
	return sb;
}
const firstAnswers = (sb: Sandbox, answers: unknown[], extra: Record<string, unknown> = {}) =>
	sb.answer('r1', 'first', { coach: 'first', packet: sb.packetCode('r1', 'first'), answers, ...extra });
const fixing = (...fixes: unknown[]) => [{ unit: tempo, verdict: 'FIX', fixes }];
const stillUnsigned = (sb: Sandbox) => expect(sb.unsigned()).toStrictEqual([`${tempo}|first`]);
const signedNow = (sb: Sandbox) => expect(sb.unsigned()).toStrictEqual([]);

describe('claim 4: what settle signs', () => {
	it('positive control: SIGN signs', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, [{ unit: tempo, verdict: 'SIGN' }]);
		expect(sb.coach('settle').status).toBe(0);
		signedNow(sb);
	});

	it('signRest signs what is not listed, and leaving it out leaves the unit unsigned (rules out silence as consent)', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, []);
		sb.coach('settle');
		stillUnsigned(sb);
		firstAnswers(sb, [], { signRest: true });
		sb.coach('settle');
		signedNow(sb);
	});

	it('an exact FIX applied word for word signs on the same answer, with no re-read (rules out asking the coach again)', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, fixing(atAll));
		sb.coach('settle');
		stillUnsigned(sb);
		sb.edit(week3, shown, fixed);
		sb.coach('settle');
		signedNow(sb);
	});

	it('a fix applied with a one-character difference never signs (rules out fuzzy matching)', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, fixing(atAll));
		sb.edit(week3, shown, 'Cooldown: 0.5 mi easy, or walk!');
		sb.coach('settle');
		stillUnsigned(sb);
	});

	it('the fix plus any other edit never signs (rules out checking only that the fix is present)', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, fixing(atAll));
		sb.edit(week3, shown, fixed);
		sb.edit(week3, 'loose pick-ups', 'light pick-ups');
		sb.coach('settle');
		stillUnsigned(sb);
	});

	it('a MEANING fix that was not applied never signs (rules out signing the text as shown)', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, fixing(atAll));
		sb.coach('settle');
		stillUnsigned(sb);
	});

	it('of two MEANING fixes, applying one never signs (rules out any-fix-applied)', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, fixing(atAll, fix('loose pick-ups', 'loose strides')));
		sb.edit(week3, shown, fixed);
		sb.coach('settle');
		stillUnsigned(sb);
		sb.edit(week3, 'loose pick-ups', 'loose strides');
		sb.coach('settle');
		signedNow(sb);
	});

	it('a WORDING fix signs whether or not it was applied, as the packet promises', slow, () => {
		const unapplied = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(unapplied, fixing(fix(shown, fixed, 'WORDING')));
		unapplied.coach('settle');
		signedNow(unapplied);
		const applied = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(applied, fixing(fix(shown, fixed, 'WORDING')));
		applied.edit(week3, shown, fixed);
		applied.coach('settle');
		signedNow(applied);
	});

	it('a WORDING fix applied with a typo never signs', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, fixing(fix(shown, fixed, 'WORDING')));
		sb.edit(week3, shown, 'Cooldown: 0.5 mi easy, or wlk.');
		sb.coach('settle');
		stillUnsigned(sb);
	});
});

describe('claim 4: answer files that are never read as a signature', () => {
	const notRead = (sb: Sandbox) => {
		const settled = sb.coach('settle');
		stillUnsigned(sb);
		return settled.out;
	};

	it('a "wrong" string not in the text shown', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, fixing(fix('Cooldown: 0.5 mi easy, always.', 'Cooldown: 0.5 mi walk.')));
		sb.edit(week3, shown, 'Cooldown: 0.5 mi walk.');
		expect(notRead(sb)).toMatch(/not read/);
	});

	it('a "wrong" string that appears twice in the text shown (rules out replacing the first match)', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, fixing(fix('RPE 6-7', 'RPE 6')));
		expect(notRead(sb)).toMatch(/not read/);
	});

	it('the same "wrong" fixed twice in one answer', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, fixing(atAll, fix(shown, 'Cooldown: 0.5 mi walk.')));
		expect(notRead(sb)).toMatch(/not read/);
	});

	it('no answer file: the unit waits on that coach', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		expect(notRead(sb)).toMatch(/waiting on FIRST/);
	});

	it('an empty answer file', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		sb.answerRaw('r1', 'first', '');
		expect(notRead(sb)).toMatch(/not read/);
	});

	it('an answer file that is not JSON', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		sb.answerRaw('r1', 'first', `{ "coach": "first", "packet": "${sb.packetCode('r1', 'first')}", "signRest": true`);
		expect(notRead(sb)).toMatch(/not read/);
	});

	it('an answer with an unknown verdict', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, [{ unit: tempo, verdict: 'OK' }]);
		expect(notRead(sb)).toMatch(/not read/);
	});

	it('an answer signed by a different coach than its file (rules out trusting the file name or the coach field alone)', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		sb.answer('r1', 'first', { coach: 'seiler', packet: sb.packetCode('r1', 'first'), answers: [{ unit: tempo, verdict: 'SIGN' }] });
		expect(notRead(sb)).toMatch(/not read/);
	});

	it('a packet code that is not the one shown (rules out ignoring the packet code)', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		const code = sb.packetCode('r1', 'first');
		sb.answer('r1', 'first', { coach: 'first', packet: `${code.slice(0, -1)}${code.endsWith('0') ? '1' : '0'}`, answers: [{ unit: tempo, verdict: 'SIGN' }] });
		expect(notRead(sb)).toMatch(/not read/);
	});

	it("last round's packet code, carried into the next round, never signs; the new code does (rules out a code that ignores the round)", slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		const stale = sb.packetCode('r1', 'first');
		sb.coach('settle');
		expect(sb.coach('close', '--carry').status).toBe(0);
		expect(sb.coach('open', 'r2').status).toBe(0);
		expect(sb.packetCode('r2', 'first')).not.toBe(stale);
		sb.answer('r2', 'first', { coach: 'first', packet: stale, answers: [{ unit: tempo, verdict: 'SIGN' }] });
		sb.coach('settle');
		stillUnsigned(sb);
		sb.answer('r2', 'first', { coach: 'first', packet: sb.packetCode('r2', 'first'), answers: [{ unit: tempo, verdict: 'SIGN' }] });
		sb.coach('settle');
		signedNow(sb);
	});

	it("an answer about a unit outside that coach's packet signs nothing for that coach (rules out coaches signing others' text)", slow, () => {
		const sb = base.clone();
		sb.edit(week3, 'relaxed pick-ups', 'loose pick-ups');
		sb.edit(week3, 'Target even rounds;', 'Keep the rounds even;');
		expect(sb.coach('open', 'r1').status).toBe(0);
		expect(sb.askedOn('r1', longMetcon)).toStrictEqual(['glassman']);
		firstAnswers(sb, [
			{ unit: tempo, verdict: 'SIGN' },
			{ unit: longMetcon, verdict: 'SIGN' }
		]);
		const out = sb.coach('settle').out;
		expect(out).toMatch(/not read/);
		expect(sb.unsigned()).toContain(`${tempo}|first`);
		const signatures = JSON.parse(readFileSync(path.join(sb.dir, 'team/evo5/signatures.json'), 'utf8')) as { signed: Record<string, Record<string, unknown>> };
		expect(Object.keys(signatures.signed[longMetcon] ?? {})).not.toContain('first');
	});

	it('the same unit answered twice', slow, () => {
		const sb = roundAskingFirstAloneAfterWordingEdit();
		firstAnswers(sb, [
			{ unit: tempo, verdict: 'SIGN' },
			{ unit: tempo, verdict: 'FIX', fixes: [atAll] }
		]);
		expect(notRead(sb)).toMatch(/not read/);
	});
});
