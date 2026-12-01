import { z } from 'zod';

export const RulesPage = z.strictObject({
	sections: z.array(z.strictObject({ title: z.string().min(1), lines: z.array(z.string().min(1)).min(1) })).min(1)
});
export type RulesPage = z.infer<typeof RulesPage>;
