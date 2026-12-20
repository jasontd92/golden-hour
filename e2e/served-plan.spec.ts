import { describe, expect, it } from 'vitest';
import type { PlanSession } from '../src/lib/domain/plan.ts';
import { servedSession, testBlock } from './served-plan.ts';

const graceDay = servedSession('the 400 test and Grace on one day', (s) => s.tests?.includes('run-400m') === true && s.tests.includes('grace'));
const fran = servedSession('Fran as its only test', (s) => s.tests?.length === 1 && s.tests[0] === 'fran');
const mile = servedSession('the Mile test', (s) => s.tests?.includes('mile-time-trial') === true);
const cases = [
	['run-400m', graceDay],
	['grace', graceDay],
	['fran', fran],
	['mile-time-trial', mile]
] as const;

const easyRun = (name: string): PlanSession['blocks'][number] => ({ ...mile.blocks[0]!, name, kind: 'conditioning', prescriptions: [{ kind: 'steady', movement: 'run', minutes: 10 }] });
const renamed = (session: PlanSession): PlanSession => ({
	...session,
	blocks: [easyRun('Mile, 400, Grace and Fran warm-up'), ...session.blocks.map((b, i) => ({ ...b, name: `Part ${i + 1}` })), easyRun('Easy running')]
});

describe('claim: the e2e specs find a test block by its scored work, whatever the coach calls it', () => {
	it.each(cases)('%s: its block, renamed "Part N" behind an easy block that names every test, is still found (rules out a match on the name, or the first block)', (test, session) => {
		const original = testBlock(session, test);
		const found = testBlock(renamed(session), test);
		expect(found.name).toBe(`Part ${session.blocks.indexOf(original) + 1}`);
		expect(found.prescriptions).toEqual(original.prescriptions);
	});

	it('the 400 and Grace on one day are told apart in either block order (rules out the first scored block standing for both)', () => {
		for (const day of [graceDay, { ...graceDay, blocks: graceDay.blocks.toReversed() }]) {
			const scoredMovements = (test: 'run-400m' | 'grace') => testBlock(day, test).prescriptions.flatMap((p) => (p.kind === 'forTime' ? p.movements.map((m) => m.movement) : []));
			expect(scoredMovements('run-400m')).toEqual(['run']);
			expect(scoredMovements('grace')).toEqual(['clean_and_jerk']);
		}
	});

	it('a day without the test id, without its scored work, or with that work twice is refused (rules out a spec quietly proving its claim on another block)', () => {
		const block = testBlock(mile, 'mile-time-trial');
		expect(() => testBlock({ ...mile, tests: [] }, 'mile-time-trial')).toThrow(/does not carry/);
		expect(() => testBlock({ ...mile, blocks: mile.blocks.filter((b) => b !== block) }, 'mile-time-trial')).toThrow(/^0 blocks/);
		expect(() => testBlock({ ...mile, blocks: [...mile.blocks, block] }, 'mile-time-trial')).toThrow(/^2 blocks/);
	});
});
