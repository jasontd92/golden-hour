import type { DayLog } from '#lib/domain/log.ts';
import { isContingency, prescriptionRest, saysRestOrAlternation, type Block, type MovementWork, type PercentSet, type Prescription } from '#lib/domain/plan.ts';
import { formatScore } from '#lib/domain/score.ts';
import { wendlerSet } from '#lib/domain/strength.ts';
import { movementLabels } from '#lib/ui/movement-labels.ts';
import type { MovementId } from '#lib/domain/movements.ts';

export type LineTone = 'plain' | 'quiet' | 'strong';

export interface LinePosition {
	prescriptionIndex: number;
	setIndexes: number[];
	enterLoad?: true;
}

export interface Line {
	text: string;
	tone: LineTone;
	at?: LinePosition;
}

const plain = (text: string): Line => ({ text, tone: 'plain' });
const quiet = (text: string): Line => ({ text, tone: 'quiet' });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const label = (movement: MovementId, count: number) => movementLabels[movement][count === 1 ? 0 : 1];

const metersPerMile = 1609.344;

export function distance(meters: number): string {
	const miles = Math.round(meters / metersPerMile);
	if (miles >= 1 && Math.abs(miles * metersPerMile - meters) < 1) return `${miles} mi`;
	const parts = Math.round((meters / metersPerMile) * 20) / 20;
	if (parts > 0 && Math.abs(parts * metersPerMile - meters) < 0.01) return `${parts} mi`;
	return meters >= 1000 && meters % 1000 === 0 ? `${meters / 1000} km` : `${meters} m`;
}

export const duration = (seconds: number) => (seconds >= 60 && seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} s`);

export function movementLine(work: MovementWork): string {
	// why: the variant the coach wrote is on the line itself, not only in a note under it
	const from = work.hang ? 'hang ' : '';
	const name = from + movementLabels[work.movement][0];
	const amount =
		'reps' in work
			? `${work.reps} ${from}${label(work.movement, work.reps)}`
			: 'meters' in work
				? `${distance(work.meters)} ${name}`
				: 'calories' in work
					? `${work.calories} cal ${name}`
					: `${duration(work.seconds)} ${name}`;
	const load = work.load === undefined ? '' : `, ${work.load} lb`;
	const height = work.heightInches === undefined ? '' : `, ${work.heightInches}"`;
	return amount + load + height;
}

const sameSet = (a: PercentSet, b: PercentSet) => a.pct === b.pct && a.reps === b.reps && a.amrap === b.amrap;

const indexes = (count: number) => Array.from({ length: count }, (_, i) => i);

function percentSetLines(trainingMax: number, sets: PercentSet[], prescriptionIndex: number): Line[] {
	const [first] = sets;
	if (first && sets.length > 1 && !first.amrap && sets.every((set) => sameSet(set, first))) {
		const text = `${sets.length} × ${first.reps} at ${wendlerSet(trainingMax, first.pct)} lb`;
		return [{ ...plain(text), at: { prescriptionIndex, setIndexes: indexes(sets.length) } }];
	}
	return sets.map((set, setIndex) => {
		const text = `${wendlerSet(trainingMax, set.pct)} lb × ${set.reps}`;
		const at = { prescriptionIndex, setIndexes: [setIndex] };
		return set.amrap ? { text: `${text}+`, tone: 'strong', at } : { ...plain(text), at };
	});
}

function schemeHeader(p: Extract<Prescription, { kind: 'amrap' | 'emom' | 'forTime' | 'intervals' }>): string | undefined {
	switch (p.kind) {
		case 'amrap':
			return `AMRAP ${p.minutes}`;
		case 'emom':
			return `EMOM ${p.minutes}`;
		case 'forTime': {
			const scheme = p.rounds === 1 ? 'For time' : `${p.rounds} rounds for time`;
			return p.timeCapMinutes === undefined ? scheme : `${scheme} · ${p.timeCapMinutes} min cap`;
		}
		case 'intervals':
			if (p.restSeconds === 0) return p.rounds === 1 ? undefined : `${p.rounds} rounds`;
			return `${p.rounds} rounds · ${duration(p.restSeconds)} rest`;
	}
}

function prescriptionLines(p: Prescription, blockName: string, prescriptionIndex: number): Line[] {
	switch (p.kind) {
		case 'percentSets':
			return percentSetLines(p.trainingMax, p.sets, prescriptionIndex);
		case 'fixedSets': {
			const load = p.load === undefined ? '' : ` at ${p.load} lb`;
			const name = p.name ?? capitalize(label(p.movement, p.reps));
			const reps = p.repsTo === undefined ? p.reps : `${p.reps}-${p.repsTo}`;
			const caption = p.caption === undefined ? '' : ` · ${p.caption}`;
			const text = p.enterLoad ? `${name} · log the weight` : `${name} ${p.sets} × ${reps}${load}${caption}`;
			const enterLoad = p.enterLoad ? { enterLoad: p.enterLoad } : {};
			return [{ ...plain(text), at: { prescriptionIndex, setIndexes: indexes(p.sets), ...enterLoad } }];
		}
		case 'maxReps':
			return [{ ...plain(`Max ${label(p.movement, 2)}`), at: { prescriptionIndex, setIndexes: [0] } }];
		case 'steady':
			return [plain(`${p.minutes} min ${movementLabels[p.movement][0]}`)];
		case 'freeText':
			return [quiet(p.text)];
		case 'amrap':
		case 'emom':
		case 'forTime':
		case 'intervals': {
			const header = schemeHeader(p);
			const lines = p.movements.map((work) => plain(movementLine(work)));
			const [first, ...rest] = header && header !== blockName ? [quiet(header), ...lines] : lines;
			return first ? [{ ...first, at: { prescriptionIndex, setIndexes: [] } }, ...rest] : [];
		}
	}
}

const hasSets = (p: Prescription) => p.kind === 'percentSets' || p.kind === 'fixedSets' || p.kind === 'maxReps';

export function restLine(block: Block): Line | undefined {
	if (!block.prescriptions.some(hasSets) || saysRestOrAlternation(block)) return undefined;
	const rest = block.restSeconds === undefined ? undefined : `${duration(block.restSeconds)} rest`;
	if (block.alternate) return quiet(rest ? `Alternate · ${rest} after each round` : 'Alternate');
	return rest ? quiet(rest) : undefined;
}

// why: a prescription resting differently from its block (back-off sets) says so on its own line
const ownRest = (block: Block, p: Prescription, lines: Line[]): Line[] => {
	const rest = prescriptionRest(block, p);
	const last = lines.at(-1);
	if (!last || rest === undefined || rest === block.restSeconds || saysRestOrAlternation(block)) return lines;
	return [...lines.slice(0, -1), { ...last, text: `${last.text} · ${duration(rest)} rest` }];
};

export const contingencies = (block: Block): string[] =>
	block.prescriptions.flatMap((p) => (p.kind === 'freeText' && isContingency(p.text) ? [p.text] : []));

// why: Today moves contingencies under More; signed text (scripts/plan-fixes.ts) keeps every line where the coach put it
export function blockLines(block: Block, { inline = false }: { inline?: boolean } = {}): Line[] {
	const rest = restLine(block);
	// why: the block's rest sits under the last sets it applies to, above back-off sets that rest their own way and any coach text
	const after = block.prescriptions.findLastIndex((p) => hasSets(p) && prescriptionRest(block, p) === block.restSeconds);
	const lines = block.prescriptions.flatMap((p, i) => {
		if (!inline && p.kind === 'freeText' && isContingency(p.text)) return rest && i === after ? [rest] : [];
		const own = ownRest(block, p, prescriptionLines(p, block.name, i));
		return rest && i === after ? [...own, rest] : own;
	});
	return block.notes ? [...lines, quiet(block.notes)] : lines;
}

export function loggedText(line: Line, blockIndex: number, log: DayLog): string | undefined {
	if (!line.at) return undefined;
	const { prescriptionIndex, setIndexes, enterLoad } = line.at;
	if (setIndexes.length === 0) {
		const scores = [...(log.session?.score ? [log.session.score] : []), ...(log.session?.otherScores ?? [])];
		const score = scores.find((s) => s.blockIndex === blockIndex && s.prescriptionIndex === prescriptionIndex);
		return score ? `✓ ${formatScore(score.value, score.type)}` : undefined;
	}
	const here = log.sets.findLast((r) => r.blockIndex === blockIndex && r.prescriptionIndex === prescriptionIndex);
	if (enterLoad) {
		const passed = log.session !== undefined || log.sets.some((r) => r.blockIndex > blockIndex || (r.blockIndex === blockIndex && r.prescriptionIndex > prescriptionIndex));
		return here ? `✓ ${here.load} lb` : passed ? 'Skipped' : undefined;
	}
	const reps = setIndexes.flatMap((setIndex) => {
		const set = log.sets.findLast(
			(r) => r.blockIndex === blockIndex && r.prescriptionIndex === prescriptionIndex && r.setIndex === setIndex
		);
		return set ? [set.reps] : [];
	});
	return reps.length > 0 ? `✓ ${reps.join('/')}` : undefined;
}
