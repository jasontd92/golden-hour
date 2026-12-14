import { resolve } from '$app/paths';
import type { LogRecord, SessionRecord } from '#lib/domain/log.ts';
import { hasLogged, loggedHistory, withLogged } from '#lib/domain/logged-results.ts';
import type { ProgressInputs } from '#lib/domain/progress-inputs.ts';
import { benchmarkDetail, liftDetail, type ProgressDetail } from '#lib/domain/progress-detail.ts';
import { benchmarkRows, liftRows, type ProgressRow } from '#lib/domain/progress.ts';

let inputs = $state.raw<ProgressInputs | undefined>();
let requested = false;

function load(): void {
	if (requested) return;
	requested = true;
	fetch(resolve('/progress/inputs.json'))
		.then((response) => (response.ok ? (response.json() as Promise<ProgressInputs>) : undefined))
		.then((found) => {
			if (found) inputs = found;
			else requested = false;
		})
		.catch(() => {
			requested = false;
		});
}

export interface LoggedProgress {
	benchmark(row: ProgressRow): ProgressRow;
	lift(row: ProgressRow): ProgressRow;
	detail<T extends ProgressDetail>(detail: T): T;
}

// why: Progress is prerendered from the imported history; on the device, results logged on test days are laid over it with the same ranking rules
export function loggedProgress(records: () => readonly (LogRecord | SessionRecord)[]): LoggedProgress {
	$effect(() => {
		if (records().length > 0) load();
	});
	const merged = $derived.by(() => {
		const found = records();
		if (!inputs || found.length === 0) return undefined;
		const logged = loggedHistory(inputs.sessions, found, inputs.workouts);
		if (!hasLogged(logged)) return undefined;
		return {
			...withLogged(inputs, logged),
			firstMonday: inputs.firstMonday,
			loggedWorkouts: logged.results.map((r) => r.workout),
			loggedLifts: Object.keys(logged.lifts)
		};
	});
	const workout = (id: string) => (merged?.loggedWorkouts.includes(id) ? merged.workouts.find((w) => w.id === id) : undefined);
	const evidence = (id: string) => (merged?.loggedLifts.includes(id) ? merged.lifts[id] : undefined);
	return {
		benchmark(row) {
			const found = workout(row.id);
			return (found && merged && benchmarkRows([found], merged.results)[0]) || row;
		},
		lift(row) {
			const found = evidence(row.id);
			return (found && liftRows({ [row.id]: found })[0]) || row;
		},
		detail(detail) {
			if (!merged) return detail;
			if (detail.kind === 'benchmark') {
				const found = workout(detail.id);
				return found ? { ...detail, ...benchmarkDetail(found, merged.results, merged.firstMonday) } : detail;
			}
			const found = evidence(detail.id);
			return found ? { ...detail, ...liftDetail(detail.id, found, merged.firstMonday) } : detail;
		}
	};
}
