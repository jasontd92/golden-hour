import { z } from 'zod';
import type { TimerRun } from '#lib/domain/interval-timer.ts';

const timerKey = 'golden-hour.timer';

const SavedRun = z.strictObject({ key: z.string(), startedAt: z.number(), marks: z.array(z.number()), rounds: z.array(z.number()).optional() });
type SavedRun = z.infer<typeof SavedRun>;

// why: a day can have more than one timer (a mile, then an easy run), so each keeps its run; a single run is the shape an older build stored
const SavedRuns = z.union([z.array(SavedRun), SavedRun.transform((run) => [run])]);

function savedRuns(storage: Storage): SavedRun[] {
	try {
		return SavedRuns.parse(JSON.parse(storage.getItem(timerKey) ?? '[]'));
	} catch {
		return [];
	}
}

export function savedRun(key: string, storage: Storage = localStorage): TimerRun | undefined {
	const saved = savedRuns(storage).find((run) => run.key === key);
	return saved && { startedAt: saved.startedAt, marks: saved.marks, ...(saved.rounds?.length ? { rounds: saved.rounds } : {}) };
}

const dayOf = (key: string) => key.split(':')[0];

export function saveRun(key: string, run: TimerRun | undefined, storage: Storage = localStorage): void {
	const others = savedRuns(storage).filter((saved) => saved.key !== key && dayOf(saved.key) === dayOf(key));
	const runs = run ? [...others, { key, ...run }] : others;
	if (runs.length > 0) storage.setItem(timerKey, JSON.stringify(runs));
	else storage.removeItem(timerKey);
}
