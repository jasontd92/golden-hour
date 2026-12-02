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
