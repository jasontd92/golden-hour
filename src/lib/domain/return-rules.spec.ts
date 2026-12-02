import { describe, expect, it } from 'vitest';
import rulesJson from '../../../plan/rules.json' with { type: 'json' };
import { returnRules, RulesPage } from './rules.ts';
import { timeOffReasons, type TimeOffReason } from './time-off.ts';

const titles = RulesPage.parse(rulesJson).sections.map((s) => s.title);
const every = ['Start here', 'Runs: every reason', 'Hard days', 'Lifting', 'Metcons and skills', 'Tests'];

const expected: Record<TimeOffReason, string[]> = {
	sick: [...every, 'Runs: sick'],
	hurt: [...every, 'Runs: hurt'],
	travel: [...every, 'Runs: travel or other'],
	unavailable: [...every, 'Runs: travel or other'],
	other_activity: [...every, 'Runs: travel or other', 'Ski days']
};

describe('Coming back: the rules shown for each reason', () => {
	for (const reason of timeOffReasons) {
		it(`${reason}: Start here, Runs: every reason, its own Runs section, Hard days, Lifting, Metcons and skills, Tests${reason === 'other_activity' ? ', Ski days' : ''} (rules out another reason's Runs section, or every section)`, () => {
			expect(returnRules[reason].toSorted()).toEqual(expected[reason].toSorted());
		});
	}

	it('every title it names is a section of plan/rules.json, so a filter never silently drops one (rules out a hand-typed title that matches nothing)', () => {
		for (const reason of timeOffReasons) for (const title of returnRules[reason]) expect(titles, `${reason}: ${title}`).toContain(title);
	});
});
