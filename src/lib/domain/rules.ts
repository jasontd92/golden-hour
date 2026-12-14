import type { TimeOffReason } from './time-off.ts';
import { z } from 'zod';

export const RulesPage = z.strictObject({
	sections: z.array(z.strictObject({ title: z.string().min(1), lines: z.array(z.string().min(1)).min(1) })).min(1)
});
export type RulesPage = z.infer<typeof RulesPage>;

const everyReturn = ['Start here', 'Runs: every reason', 'Hard days', 'Lifting', 'Metcons and skills', 'Tests'];

export const returnRules: Record<TimeOffReason, string[]> = {
	sick: [...everyReturn, 'Runs: sick'],
	hurt: [...everyReturn, 'Runs: hurt'],
	travel: [...everyReturn, 'Runs: travel or other'],
	unavailable: [...everyReturn, 'Runs: travel or other'],
	other_activity: [...everyReturn, 'Runs: travel or other', 'Ski days']
};

export interface Condition {
	text: string;
	steps: string[];
	then: string[];
}

interface Pick {
	section: string;
	starts: string;
	steps?: string[];
	then?: string[];
}

const earliestHardDay: Pick = { section: 'Hard days', starts: 'Earliest hard session', steps: ['1-2 days off:', '3-6:', '7-13:', '14 or more:'], then: ['A metcon, Wednesday quality run or test before that'] };

const hardAgainPicks: Record<TimeOffReason, Pick[]> = {
	sick: [{ section: 'Start here', starts: 'Sick:' }, earliestHardDay],
	hurt: [{ section: 'Start here', starts: 'Hurt:' }, { section: 'Start here', starts: 'Any pain:' }, earliestHardDay],
	travel: [earliestHardDay],
	unavailable: [earliestHardDay],
	other_activity: [earliestHardDay]
};

export const sentencesOf = (line: string): string[] => line.split(/(?<=\.) (?=\S)/);

// why: each condition is a whole sentence cut from the coach-signed rule text, never retyped, so the words stay the coach's
export function hardAgain(page: RulesPage, reason: TimeOffReason): Condition[] {
	return hardAgainPicks[reason].map((pick) => {
		const sentences = page.sections.filter((s) => s.title === pick.section).flatMap((s) => s.lines.flatMap(sentencesOf));
		const find = (starts: string) => {
			const found = sentences.find((sentence) => sentence.startsWith(starts));
			if (!found) throw new Error(`${pick.section}: no sentence starts "${starts}"`);
			return found;
		};
		return { text: find(pick.starts), steps: (pick.steps ?? []).map(find), then: (pick.then ?? []).map(find) };
	});
}
