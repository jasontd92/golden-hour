import { backOffAt, setOrder } from '#lib/domain/block-progress.ts';
import type { LogRecord } from '#lib/domain/log.ts';
import type { MovementId } from '#lib/domain/movements.ts';
import { prescriptionRest, type Block, type PercentSet, type PlanSession, type Prescription } from '#lib/domain/plan.ts';
import { wendlerSet } from '#lib/domain/strength.ts';
import { movementLabels } from '#lib/ui/movement-labels.ts';

export interface LogStep {
	blockIndex: number;
	prescriptionIndex: number;
	setIndex: number;
	setCount: number;
	movement: MovementId;
	name?: string;
	load?: number;
	reps?: number;
	repsTo?: number;
	enterLoad?: true;
	caption?: string;
	amrap: boolean;
	groupSummary: string;
	backOff?: true;
	optional?: true;
	noRest?: true;
	restSeconds?: number;
	rateEffort?: true;
}

type SetPosition = Pick<LogRecord, 'blockIndex' | 'prescriptionIndex' | 'setIndex'>;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const repsLabel = (movement: MovementId, reps: number) => movementLabels[movement][reps === 1 ? 0 : 1];
const loadedSet = (load: number, reps: number, amrap: boolean) => `${load} lb × ${reps}${amrap ? '+' : ''}`;

function percentSummary(trainingMax: number, sets: PercentSet[]): string {
	const [first] = sets;
	if (!first) return '';
	const uniform = sets.length > 1 && !first.amrap && sets.every((s) => s.pct === first.pct && s.reps === first.reps && !s.amrap);
	const load = wendlerSet(trainingMax, first.pct);
	return uniform ? `${sets.length} × ${first.reps} at ${load} lb` : loadedSet(load, first.reps, first.amrap);
}

function prescriptionSteps(p: Prescription, blockIndex: number, prescriptionIndex: number): LogStep[] {
	const at = { blockIndex, prescriptionIndex };
	switch (p.kind) {
		case 'percentSets': {
			const groupSummary = percentSummary(p.trainingMax, p.sets);
			return p.sets.map((set, setIndex) => ({
				...at,
				setIndex,
				setCount: p.sets.length,
				movement: p.lift,
				load: wendlerSet(p.trainingMax, set.pct),
				reps: set.reps,
				amrap: set.amrap,
				groupSummary
			}));
		}
		case 'fixedSets': {
			const load = p.load === undefined ? '' : ` at ${p.load} lb`;
			const reps = p.repsTo === undefined ? p.reps : `${p.reps}-${p.repsTo}`;
			const groupSummary = `${p.name ?? capitalize(repsLabel(p.movement, p.reps))} ${p.sets} × ${reps}${load}`;
			return Array.from({ length: p.sets }, (_, setIndex) => ({
				...at,
				setIndex,
				setCount: p.sets,
				movement: p.movement,
				...(p.name === undefined ? {} : { name: p.name }),
				...(p.repsTo === undefined ? {} : { repsTo: p.repsTo }),
				...(p.load === undefined ? {} : { load: p.load }),
				...(p.enterLoad ? { enterLoad: p.enterLoad } : {}),
				...(p.caption === undefined ? {} : { caption: p.caption }),
				reps: p.reps,
				amrap: false,
				groupSummary
			}));
		}
		case 'maxReps':
			return [
				{ ...at, setIndex: 0, setCount: 1, movement: p.movement, amrap: true, groupSummary: `Max ${repsLabel(p.movement, 2)}` }
			];
		case 'amrap':
		case 'emom':
		case 'forTime':
		case 'intervals':
		case 'steady':
		case 'freeText':
			return [];
	}
}

function blockSteps(block: Block, blockIndex: number): LogStep[] {
	const byPrescription = block.prescriptions.map((p, i) => {
		const rest = prescriptionRest(block, p);
		const rate = p.kind === 'percentSets' || p.kind === 'fixedSets' || p.kind === 'maxReps' ? p.rateEffort : undefined;
		const steps = prescriptionSteps(p, blockIndex, i).map((step) => ({
			...step,
			...(rate ? { rateEffort: true as const } : {}),
			...(block.optional ? { optional: true as const } : {}),
			...(rest === undefined ? {} : { restSeconds: rest })
		}));
		return backOffAt(block, i) ? steps.map((step) => ({ ...step, backOff: true as const })) : steps;
	});
	const order = setOrder(block);
	return order.flatMap((slot, i) => {
		const step = byPrescription[slot.prescriptionIndex]?.[slot.setIndex];
		if (!step) return [];
		return order[i + 1]?.round === slot.round ? [{ ...step, noRest: true as const }] : [step];
	});
}

export const logSteps = (session: PlanSession): LogStep[] => session.blocks.flatMap((block, b) => blockSteps(block, b));

export const stepTitle = (step: LogStep) =>
	`${step.name ?? capitalize(movementLabels[step.movement][0])} · ${step.setIndex + 1} of ${step.setCount}`;

export const repRange = (step: LogStep) => (step.repsTo === undefined ? undefined : `${step.reps}-${step.repsTo} reps`);

export const offTarget = (step: LogStep, reps: number) =>
	step.reps !== undefined && (reps < step.reps || reps > (step.repsTo ?? step.reps));

export const canSkip = (step: LogStep) => step.enterLoad === true || step.optional === true;

export const repsTarget = (step: LogStep) =>
	step.reps === undefined ? 'max reps' : (repRange(step) ?? `${step.reps}${step.amrap ? ' or more' : ''} ${step.reps === 1 ? 'rep' : 'reps'}`);

export function nextLabel(steps: readonly LogStep[], index: number): string | undefined {
	const next = steps[index + 1];
	if (!next) return undefined;
	if (next.setIndex === 0 || next.reps === undefined) return next.groupSummary;
	const target = next.load !== undefined ? loadedSet(next.load, next.reps, next.amrap) : (repRange(next) ?? `${next.reps} ${next.name === undefined ? repsLabel(next.movement, next.reps) : 'reps'}`);
	return next.prescriptionIndex !== steps[index]?.prescriptionIndex ? `${stepTitle(next)} · ${target}` : target;
}

export const isAt = (record: SetPosition, step: SetPosition) =>
	record.blockIndex === step.blockIndex && record.prescriptionIndex === step.prescriptionIndex && record.setIndex === step.setIndex;

export function loggedAt(steps: readonly LogStep[], records: readonly LogRecord[]): (LogRecord | undefined)[] {
	return steps.map((step) => records.findLast((record) => isAt(record, step)));
}

export function passedOver(steps: readonly LogStep[], logged: readonly (LogRecord | undefined)[]): boolean[] {
	const last = logged.findLastIndex((record) => record !== undefined);
	return steps.map((step, i) => canSkip(step) && logged[i] === undefined && i < last);
}
