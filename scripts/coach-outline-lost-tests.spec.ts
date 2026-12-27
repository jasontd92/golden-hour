import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { addDays } from '#lib/domain/calendar.ts';
import { weekOf } from '#lib/domain/coach-decide.ts';
import type { DecisionRecord } from '#lib/domain/coach-updates.ts';
import { blockStart, blockWeek, dayOf, daysAs, makeScratch, mondayOf, night, startBlock, weekNumbers, withTraining, writtenWeeks } from './fixtures/coach-nights.ts';
import { canHold, judge } from './fixtures/coach-stand-in.ts';

// why: a benchmark the outline moved or dropped, followed over the tick's own nights to the end of the block; only the model is a stand-in, and all trips are invented
vi.mock('./head-coach/gateway.ts', async () => (await import('./fixtures/coach-stand-in.ts')).gateway);

const repo = process.cwd();
let scratch: string;
beforeAll(() => {
	scratch = makeScratch();
	process.chdir(scratch);
});
afterAll(() => {
	process.chdir(repo);
	rmSync(scratch, { recursive: true, force: true });
});

const outlinesIn = (log: readonly DecisionRecord[]) => log.flatMap((r) => (r.outline ? [r.outline] : []));
const plans = (n: number, id: string) => blockWeek(n).some((s) => s.tests?.includes(id));
const isFriday = (today: string) => today === dayOf(weekOf(blockStart, today), 4);

describe('claim 3: a moved test outlives an outline call that fails', () => {
	const testWeeks = weekNumbers.slice(1, 12).filter((n) => blockWeek(n).some((s) => s.tests?.some((id) => !canHold(id, 'outdoor'))));
	const directions = [['the week after', 'next'], ['the week before', 'first']] as const;
	const nights = [['Thursday', 3], ['Friday', 4], ['Saturday', 5], ['Sunday', 6]] as const;
	const cells = directions.flatMap(([where, take]) => nights.map(([name, day]) => [where, name, take, day] as const));
	it.each(cells)("a test moved to %s, then lost there to a trip told by the %s before, on whose night the outline call fails: the next night asks about the test, and by the block's end one week holds it (rules out forgetting a test because its new week was written without it, or has begun)", async (_where, _name, take, day) => {
		const wrong: string[] = [];
		let checked = 0;
		for (const n of testWeeks) {
			const m = take === 'next' ? n + 1 : n - 1;
			const first = Math.min(n, m) - 1;
			if (first < 1 || m > 12) continue;
			const [a, b] = [n, m].map((w) => daysAs(dayOf(w, 0), dayOf(w, 5), 'outdoor')) as [ReturnType<typeof daysAs>, ReturnType<typeof daysAs>];
			startBlock(first);
			judge.take = take;
			const log: DecisionRecord[] = [];
			const told = dayOf(m - 1, day);
			for (let today = dayOf(first, 1); today < told; today = addDays(today, 1)) await night(today, withTraining(today, [a]), log);
			const lost = outlinesIn(log).flatMap((o) => o.tests).filter((t) => t.to === m && !canHold(t.id, 'outdoor'));
			// why: some later week has to be open to it: neither away, nor already planned to hold the same test
			const due = lost.filter((t) => weekNumbers.some((w) => w > Math.max(n, m) && !plans(w, t.id)));
			if (due.length === 0) continue;
			checked++;
			judge.outlinesToFail = 1;
			await night(told, withTraining(told, [a, b]), log);
			judge.outlinesToFail = 0;
			if (log.filter((r) => r.action === 'outline').at(-1)?.outcome !== 'failed') wrong.push(`week ${n} to ${m}: no outline failed on ${told}`);
			const next = addDays(told, 1);
			const { outline } = await night(next, withTraining(next, [a, b]), log);
			const forgotten = due.filter((t) => !outline?.decision.moves.some((move) => move.id === t.id)).map((t) => t.id);
			if (forgotten.length > 0) wrong.push(`from week ${n} to ${m}: ${forgotten.join()} not asked about on ${next}`);
			for (let today = addDays(next, 1); today < mondayOf(13); today = addDays(today, 1)) if (today <= dayOf(m, 0) || isFriday(today)) await night(today, withTraining(today, [a, b]), log);
			const written = [...writtenWeeks()];
			for (const { id } of due) {
				const holders = written.filter(([w, sessions]) => (w === n || !plans(w, id)) && sessions.some((s) => s.tests?.includes(id))).map(([w]) => w);
				if (holders.length !== 1) wrong.push(`${id}, from week ${n} to ${m}: ends in ${holders.length === 0 ? 'no week' : `weeks ${holders.join()}`}`);
			}
		}
		expect(checked).toBeGreaterThan(2);
		expect(wrong.slice(0, 5)).toEqual([]);
	}, 60_000);
});

describe('claim 1: the coach may drop a test', () => {
	it('every test a week outdoors loses, answered with null: accepted the first time, held by no other week to the end of the block, and never asked about again (rules out refusing null, or asking every night until a week is named)', async () => {
		const wrong: string[] = [];
		let dropped = 0;
		judge.take = 'drop';
		for (const n of weekNumbers.slice(1)) {
			const trip = daysAs(dayOf(n, 0), dayOf(n, 5), 'outdoor');
			const start = Math.max(1, n - 2);
			startBlock(start);
			const log: DecisionRecord[] = [];
			const tries: number[] = [];
			for (let today = dayOf(start, 1); today < mondayOf(13); today = addDays(today, 1)) if (today <= dayOf(n, 1) || isFriday(today)) tries.push(...(await night(today, withTraining(today, [trip]), log)).tries);
			const gone = outlinesIn(log).flatMap((o) => o.tests);
			dropped += gone.length;
			if (outlinesIn(log).length !== 1 || gone.some((t) => t.to !== null)) wrong.push(`week ${n}: ${outlinesIn(log).length} outlines, tests ${JSON.stringify(gone)}`);
			if (log.some((r) => r.outcome !== 'applied') || tries.some((t) => t !== 1)) wrong.push(`week ${n}: ${log.find((r) => r.outcome !== 'applied')?.error ?? 'a second try'}`);
			for (const { id } of gone) for (const [w, sessions] of writtenWeeks()) if ((w === n || !plans(w, id)) && sessions.some((s) => s.tests?.includes(id))) wrong.push(`week ${n}: ${id} dropped, yet week ${w} holds it`);
		}
		expect(dropped).toBeGreaterThan(8);
		expect(wrong.slice(0, 5)).toEqual([]);
	}, 60_000);
});
