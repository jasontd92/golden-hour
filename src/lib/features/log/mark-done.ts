import type { LogRecord } from '#lib/domain/log.ts';
import type { PlanSession } from '#lib/domain/plan.ts';
import { newLogEntry, type LoggedSet } from './entry.ts';
import { loggedAt, logSteps } from './steps.ts';
import type { LogStore } from './store.ts';

// why: a block done but not logged is recorded at its prescribed values; a set with no prescribed load (enter-load) has nothing to record
export function remainingSets(session: PlanSession, blockIndex: number, records: readonly LogRecord[]): LoggedSet[] {
	const steps = logSteps(session);
	const logged = loggedAt(steps, records.filter((r) => r.sessionDate === session.date));
	return steps.flatMap((step, i) =>
		step.blockIndex !== blockIndex || logged[i] || step.enterLoad || (step.reps === undefined && !step.hold)
			? []
			: [
					{
						sessionId: session.id,
						sessionDate: session.date,
						blockIndex,
						prescriptionIndex: step.prescriptionIndex,
						setIndex: step.setIndex,
						movement: step.movement,
						reps: step.reps ?? 1,
						...(step.hold ? { seconds: step.hold.seconds } : {}),
						...(step.load === undefined ? {} : { load: step.load })
					}
				]
	);
}

export async function markBlockDone(store: LogStore, session: PlanSession, blockIndex: number, device: string, now = Date.now()): Promise<string[]> {
	const ids: string[] = [];
	for (const [i, set] of remainingSets(session, blockIndex, await store.entries()).entries()) ids.push((await store.save(newLogEntry(set, device, new Date(now + i)))).id);
	return ids;
}
