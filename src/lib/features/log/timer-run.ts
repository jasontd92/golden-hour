import { z } from 'zod';
import type { TimerRun } from '#lib/domain/interval-timer.ts';

const timerKey = 'golden-hour.timer';

const SavedRun = z.strictObject({ key: z.string(), startedAt: z.number(), marks: z.array(z.number()) });

export function savedRun(key: string, storage: Storage = localStorage): TimerRun | undefined {
	try {
		const saved = SavedRun.parse(JSON.parse(storage.getItem(timerKey) ?? 'null'));
		return saved.key === key ? { startedAt: saved.startedAt, marks: saved.marks } : undefined;
	} catch {
		return undefined;
	}
}

export function saveRun(key: string, run: TimerRun | undefined, storage: Storage = localStorage): void {
	if (run) storage.setItem(timerKey, JSON.stringify({ key, ...run }));
	else storage.removeItem(timerKey);
}
