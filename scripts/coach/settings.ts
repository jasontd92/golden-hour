import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { weekdays } from '#lib/domain/evolution.ts';
import { BlockKind, Coach } from '#lib/domain/plan.ts';
import { MovementId } from '#lib/domain/movements.ts';

export const Watch = z.strictObject({
	coach: Coach,
	interest: z.string().min(1),
	source: z.string().min(1),
	days: z.array(z.enum(weekdays)).min(1).optional(),
	weeks: z.array(z.int().positive()).min(1).optional(),
	kinds: z.array(BlockKind).min(1).optional(),
	movements: z.array(MovementId).min(1).optional()
});
export type Watch = z.infer<typeof Watch>;

export const CoachSettings = z.strictObject({
	judge: Coach,
	rules: z.record(z.string(), z.array(Coach).min(1)),
	watches: z.array(Watch)
});
export type CoachSettings = z.infer<typeof CoachSettings>;

export const settingsFile = 'team/coaches.json';

export const readSettings = (file = settingsFile) => CoachSettings.parse(JSON.parse(readFileSync(file, 'utf8')));
