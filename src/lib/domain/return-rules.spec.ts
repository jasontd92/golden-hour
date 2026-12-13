import { describe, expect, it } from 'vitest';
import rulesJson from '../../../plan/rules.json' with { type: 'json' };
import { hardAgain, returnRules, RulesPage, sentencesOf } from './rules.ts';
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

describe('Rules: the rules shown for each reason', () => {
	for (const reason of timeOffReasons) {
		it(`${reason}: Start here, Runs: every reason, its own Runs section, Hard days, Lifting, Metcons and skills, Tests${reason === 'other_activity' ? ', Ski days' : ''} (rules out another reason's Runs section, or every section)`, () => {
			expect(returnRules[reason].toSorted()).toEqual(expected[reason].toSorted());
		});
	}

	it('every title it names is a section of plan/rules.json, so a filter never silently drops one (rules out a hand-typed title that matches nothing)', () => {
		for (const reason of timeOffReasons) for (const title of returnRules[reason]) expect(titles, `${reason}: ${title}`).toContain(title);
	});
});

describe('When can I train hard again: conditions cut from the coach text', () => {
	const page = RulesPage.parse(rulesJson);
	const coachText = page.sections.flatMap((s) => s.lines).join('\n');

	it('sick: 24 h with no fever first, then the earliest hard day by days off (rules out the hurt walk test, or a retyped day ladder)', () => {
		expect(hardAgain(page, 'sick')).toEqual([
			{ text: 'Sick: 24 h with no fever and no symptoms first.', steps: [], then: [] },
			{
				text: 'Earliest hard session, counting the day you return as day 1.',
				steps: ['1-2 days off: the next planned one.', '3-6: day 2.', '7-13: day 4.', '14 or more: day 8.'],
				then: ['A metcon, Wednesday quality run or test before that is dropped and becomes 20-25 min easy; lifts follow Lifting.']
			}
		]);
	});

	it('hurt adds no pain at rest and the pain stop; travel, unavailable and other carry only the day ladder (rules out one list for every reason)', () => {
		expect(hardAgain(page, 'hurt').map((c) => c.text)).toEqual([
			'Hurt: no pain at rest first; 3 or more days off, two separate 30 min walks without pain too.',
			'Any pain: stop, bike, log it.',
			'Earliest hard session, counting the day you return as day 1.'
		]);
		for (const reason of ['travel', 'unavailable', 'other_activity'] as const) expect(hardAgain(page, reason).map((c) => c.text), reason).toEqual(['Earliest hard session, counting the day you return as day 1.']);
	});

	it('every condition and step is a byte-identical piece of plan/rules.json for every reason (rules out a reworded condition)', () => {
		for (const reason of timeOffReasons)
			for (const condition of hardAgain(page, reason)) for (const text of [condition.text, ...condition.steps, ...condition.then]) expect(coachText, `${reason}: ${text}`).toContain(text);
	});

	it('splitting a line into sentences loses no character (rules out dropped or doubled text)', () => {
		for (const line of page.sections.flatMap((s) => s.lines)) expect(sentencesOf(line).join(' ')).toBe(line);
	});
});
