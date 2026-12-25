import type { MovementId } from './movements.ts';
import { isRoutine, type MovementWork, type PlanSession, type Prescription } from './plan.ts';

export interface WeekDose {
	sessions: number;
	minutes: number;
	hardSessions: number;
	hardMinutes: number;
	conditioningMinutes: number;
	runMiles: number;
	steadyRunMinutes: number;
	mainLiftSets: number;
	prSets: number;
	otherStrengthSets: number;
	hedges: number;
}

export const metersPerMile = 1609.34;

const hedgePattern =
	/\b(scal(e|ed|ing)|skip|stop|pain|unwell|sick|illness|optional|in doubt|back off|if (you|your|legs|tired|sore|heavy|short)|drop(ped)? if|cut (it|to))\b/gi;

export const hedgeCount = (text: string) => text.match(hedgePattern)?.length ?? 0;

const roundsOf = (p: Prescription) => (p.kind === 'forTime' || p.kind === 'intervals' ? p.rounds : 1);

const runMeters = (p: Prescription) => {
	if (p.kind !== 'forTime' && p.kind !== 'intervals') return 0;
	const perRound = p.movements
		.filter((m: MovementWork) => m.movement === 'run' && 'meters' in m)
		.reduce((sum, m) => sum + ('meters' in m ? m.meters : 0), 0);
	return perRound * roundsOf(p);
};

const texts = (session: PlanSession) => [
	session.why,
	...session.blocks.flatMap((b) => [
		b.notes ?? '',
		...b.prescriptions.map((p) => (p.kind === 'freeText' ? p.text : ''))
	])
];

export function weekDose(sessions: PlanSession[]): WeekDose {
	const blocks = sessions.flatMap((s) => s.blocks);
	const prescriptions = blocks.flatMap((b) => b.prescriptions);
	// why: the methods count working sets; warm-up sets and jumps prepare for them (profiles/wendler.md, Volume and dose)
	const strength = blocks.filter((b) => !isRoutine(b)).flatMap((b) => b.prescriptions);
	const percentSets = strength.flatMap((p) => (p.kind === 'percentSets' ? p.sets : []));
	const round1 = (n: number) => Math.round(n * 10) / 10;
	return {
		sessions: sessions.length,
		minutes: blocks.reduce((t, b) => t + b.minutes, 0),
		hardSessions: sessions.filter((s) => s.blocks.some((b) => b.hard)).length,
		hardMinutes: blocks.filter((b) => b.hard).reduce((t, b) => t + b.minutes, 0),
		conditioningMinutes: blocks
			.filter((b) => b.kind === 'metcon' || b.kind === 'conditioning')
			.reduce((t, b) => t + b.minutes, 0),
		runMiles: round1(prescriptions.reduce((t, p) => t + runMeters(p), 0) / metersPerMile),
		steadyRunMinutes: prescriptions.reduce(
			(t, p) => t + (p.kind === 'steady' && p.movement === 'run' ? p.minutes : 0),
			0
		),
		mainLiftSets: percentSets.length,
		prSets: percentSets.filter((s) => s.amrap).length,
		otherStrengthSets: strength.reduce((t, p) => t + (p.kind === 'fixedSets' || p.kind === 'holdSets' ? p.sets : 0), 0),
		hedges: sessions.flatMap(texts).reduce((t, text) => t + hedgeCount(text), 0)
	};
}

const movementsOf = (p: Prescription): MovementId[] => {
	switch (p.kind) {
		case 'percentSets':
			return [p.lift];
		case 'fixedSets':
		case 'holdSets':
		case 'maxReps':
		case 'steady':
			return [p.movement];
		case 'amrap':
		case 'forTime':
		case 'emom':
		case 'intervals':
			return p.movements.map((m) => m.movement);
		case 'freeText':
			return [];
	}
};

export function movementsOutside(sessions: PlanSession[], allowed: ReadonlySet<MovementId>) {
	return sessions.flatMap((s) =>
		s.blocks.flatMap((b) =>
			b.prescriptions
				.flatMap(movementsOf)
				.filter((m) => !allowed.has(m))
				.map((movement) => ({ date: s.date, block: b.name, movement }))
		)
	);
}

export const smallestLoadLb = 2.5;

export function implausibleLoads(sessions: PlanSession[]): string[] {
	return sessions.flatMap((s) =>
		s.blocks.flatMap((b) =>
			b.prescriptions.flatMap((p) => {
				const loads = p.kind === 'fixedSets' || p.kind === 'holdSets' ? [p.load] : 'movements' in p ? p.movements.map((m) => m.load) : [];
				return loads
					.filter((load): load is number => load !== undefined && load < smallestLoadLb)
					.map((load) => `${s.date} ${b.name}: load ${load} lb is below the smallest plate; omit load for bodyweight work.`);
			})
		)
	);
}
