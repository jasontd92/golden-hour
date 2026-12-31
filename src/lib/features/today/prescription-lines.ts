import { stationTotal, type DayLog } from '#lib/domain/log.ts';
import { hasSets, isContingency, prescriptionRest, saysRestOrAlternation, type Block, type PercentSet, type Prescription } from '#lib/domain/plan.ts';
import { durationText } from '#lib/domain/run-text.ts';
import { formatScore } from '#lib/domain/score.ts';
import { wendlerSet } from '#lib/domain/strength.ts';
import { movementLabels } from '#lib/ui/movement-labels.ts';
import { duration, movementLine, schemeHeader } from '#lib/ui/workout-text.ts';
import type { MovementId } from '#lib/domain/movements.ts';

export type LineTone = 'plain' | 'quiet' | 'strong';

export interface LinePosition {
	prescriptionIndex: number;
	setIndexes: number[];
	enterLoad?: true;
	hold?: true;
	load?: number;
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

export { distance, duration, movementLine } from '#lib/ui/workout-text.ts';

const sameSet = (a: PercentSet, b: PercentSet) => a.pct === b.pct && a.reps === b.reps && a.amrap === b.amrap;

const indexes = (count: number) => Array.from({ length: count }, (_, i) => i);

const planned = (load: number | undefined) => (load === undefined ? {} : { load });

function percentSetLines(trainingMax: number, sets: PercentSet[], prescriptionIndex: number): Line[] {
	const [first] = sets;
	if (first && sets.length > 1 && !first.amrap && sets.every((set) => sameSet(set, first))) {
		const load = wendlerSet(trainingMax, first.pct);
		return [{ ...plain(`${sets.length} × ${first.reps} at ${load} lb`), at: { prescriptionIndex, setIndexes: indexes(sets.length), load } }];
	}
	return sets.map((set, setIndex) => {
		const load = wendlerSet(trainingMax, set.pct);
		const text = `${load} lb × ${set.reps}`;
		const at = { prescriptionIndex, setIndexes: [setIndex], load };
		return set.amrap ? { text: `${text}+`, tone: 'strong', at } : { ...plain(text), at };
	});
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
			return [{ ...plain(text), at: { prescriptionIndex, setIndexes: indexes(p.sets), ...enterLoad, ...planned(p.load) } }];
		}
		case 'holdSets': {
			const load = p.load === undefined ? '' : ` at ${p.load} lb`;
			const caption = p.caption === undefined ? '' : ` · ${p.caption}`;
			const seconds = p.secondsTo === undefined ? p.seconds : `${p.seconds}-${p.secondsTo}`;
			const text = `${p.name ?? capitalize(label(p.movement, 1))} ${p.sets} × ${seconds} s${load}${caption}`;
			return [{ ...plain(text), at: { prescriptionIndex, setIndexes: indexes(p.sets), hold: true, ...planned(p.load) } }];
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

const loadsText = (sets: DayLog['sets']): string => {
	const loads = sets.map((set) => set.load ?? '–');
	return `${new Set(loads).size === 1 ? loads[0] : loads.join('/')} lb`;
};

// why: the line beside it states the planned weight, so a set lifted at another says so; an older set with no weight on record is never given the plan's
const changedLoad = (sets: DayLog['sets'], plan: number | undefined): string =>
	sets.every((set) => set.load === undefined || set.load === plan) ? '' : ` at ${loadsText(sets)}`;

export function loggedText(line: Line, blockIndex: number, log: DayLog): string | undefined {
	if (!line.at) return undefined;
	const { prescriptionIndex, setIndexes, enterLoad, hold, load } = line.at;
	if (setIndexes.length === 0) {
		const scores = [...(log.session?.score ? [log.session.score] : []), ...(log.session?.otherScores ?? [])];
		const score = scores.find((s) => s.blockIndex === blockIndex && s.prescriptionIndex === prescriptionIndex);
		if (score) return `✓ ${formatScore(score.value, score.type)}`;
		const times = log.session?.intervalTimes?.find((t) => t.blockIndex === blockIndex && t.prescriptionIndex === prescriptionIndex);
		if (times) return `✓ ${times.seconds.map((s) => (s === null ? '–' : durationText(s))).join(' · ')}`;
		const stations = log.session?.stationReps;
		return stations && stations.blockIndex === blockIndex && stations.prescriptionIndex === prescriptionIndex ? `✓ ${stationTotal(stations)} reps` : undefined;
	}
	const logged = setIndexes.flatMap((setIndex) => {
		const set = log.sets.findLast(
			(r) => r.blockIndex === blockIndex && r.prescriptionIndex === prescriptionIndex && r.setIndex === setIndex
		);
		return set ? [set] : [];
	});
	if (enterLoad) {
		const passed = log.session !== undefined || log.sets.some((r) => r.blockIndex > blockIndex || (r.blockIndex === blockIndex && r.prescriptionIndex > prescriptionIndex));
		return logged.length > 0 ? `✓ ${loadsText(logged)}` : passed ? 'Skipped' : undefined;
	}
	if (logged.length === 0) return undefined;
	const changed = changedLoad(logged, load);
	if (!hold) return `✓ ${logged.map((set) => set.reps).join('/')}${changed}`;
	// why: a hold logged before the app timed them has no seconds, and its "1 rep" is not one second
	return logged.some((set) => set.seconds !== undefined) ? `✓ ${logged.map((set) => set.seconds ?? '–').join('/')} s${changed}` : `✓${changed}`;
}
