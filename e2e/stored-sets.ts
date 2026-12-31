import type { Page } from '@playwright/test';
import type { PlanSession } from '../src/lib/domain/plan.ts';
import { logSteps } from '../src/lib/features/log/steps.ts';

export interface SetRow {
	id: string;
	pending: 0 | 1;
	record: {
		kind?: string;
		sessionDate: string;
		blockIndex: number;
		prescriptionIndex: number;
		setIndex: number;
		movement: string;
		reps: number;
		seconds?: number;
		load?: number;
		rpe?: number;
		note?: string;
		loggedAt: string;
		revision: number;
		deletedAt?: string;
	};
}

export async function storedRows(page: Page): Promise<SetRow[]> {
	return page.evaluate(
		() =>
			new Promise<SetRow[]>((resolve, reject) => {
				const open = indexedDB.open('golden-hour-log');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const all = open.result.transaction('records').objectStore('records').getAll();
					all.onerror = () => reject(all.error);
					all.onsuccess = () => {
						open.result.close();
						resolve(all.result as SetRow[]);
					};
				};
			})
	);
}

// why: in plan order, so a row's place is its set's place in the session
export async function storedSets(page: Page, session: PlanSession): Promise<SetRow[]> {
	const steps = logSteps(session);
	const place = ({ record: r }: SetRow) => steps.findIndex((s) => s.blockIndex === r.blockIndex && s.prescriptionIndex === r.prescriptionIndex && s.setIndex === r.setIndex);
	return (await storedRows(page)).filter((r) => r.record.kind === undefined && r.record.sessionDate === session.date && !r.record.deletedAt).toSorted((a, b) => place(a) - place(b));
}

// why: everything a note or a correction must leave as it was
export const untouched = ({ id, record }: SetRow, ...changed: (keyof SetRow['record'])[]): Record<string, unknown> => ({
	id,
	...Object.fromEntries(Object.entries(record).filter(([key]) => key !== 'revision' && !(changed as string[]).includes(key)))
});

export const setsAsPlanned = (session: PlanSession, from = 0, to?: number): Record<string, unknown>[] =>
	logSteps(session)
		.slice(from, to)
		.map((step) => ({
			id: crypto.randomUUID().replace(/^(.{14})./, '$17'),
			sessionId: session.id,
			sessionDate: session.date,
			blockIndex: step.blockIndex,
			prescriptionIndex: step.prescriptionIndex,
			setIndex: step.setIndex,
			movement: step.movement,
			reps: step.reps ?? 1,
			...(step.hold ? { seconds: step.hold.seconds } : {}),
			...(step.load === undefined ? {} : { load: step.load }),
			loggedAt: `${session.date}T08:00:00.000-07:00`,
			deviceId: 'e2e'
		}));
