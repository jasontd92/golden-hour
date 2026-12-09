import { readFileSync } from 'node:fs';
import { MovementId, MovementVocabulary, movementTaggers, tagMovements, type MovementTagger } from '#lib/domain/movements.ts';
import type { Block, PlanSession, Prescription } from '#lib/domain/plan.ts';
import { blockLines as appLines } from '#lib/features/today/prescription-lines.ts';
import type { AppText } from './plan-app-text.ts';
import { resolveText, type Variables } from './plan-formula.ts';

export const blockHeader = (block: Block) =>
	`## ${block.name} | ${block.minutes} min${block.hard ? ' | hard' : ''}${block.optional ? ' | optional, not in the session minutes' : ''}`;

export const blockBody = (block: Block): string[] => [
	...appLines(block, { inline: true }).map((line) => `${line.tone === 'quiet' ? 'FACE' : 'WORK'} ${line.text}`),
	...block.prescriptions.flatMap((p) => (p.kind === 'fixedSets' && p.caption ? [`LOG STEP ${p.caption}`] : [])),
	...(block.detail ?? []).map((d) => `MORE ${d.label}: ${d.text}`)
];

export const blockText = (block: Block) => [blockHeader(block), ...blockBody(block)].join('\n');

let taggers: MovementTagger[] | undefined;
const vocabulary = () =>
	(taggers ??= movementTaggers(MovementVocabulary.parse(JSON.parse(readFileSync(new URL('../data/curated/movements.json', import.meta.url), 'utf8'))).movements));

const setShape = /^(.+?) (\d+) × (\d+)(?:-(\d+))?(?: at (\d+(?:\.\d+)?))?$/;

export function setLine(text: string, where: string): Prescription {
	const match = setShape.exec(text);
	const [, name = '', sets = '', reps = '', repsTo, load] = match ?? [];
	if (!match) throw new PlanProblems([`${where}: "${text}" is not a set line (<movement> <sets> × <reps>)`]);
	if (repsTo !== undefined && Number(repsTo) <= Number(reps)) throw new PlanProblems([`${where}: "${text}" needs repsTo above reps`]);
	const found = [...new Set(tagMovements(name, vocabulary()))];
	const [movement] = found;
	if (found.length !== 1 || movement === undefined) throw new PlanProblems([`${where}: "${name}" names ${found.length} movements in data/curated/movements.json`]);
	return {
		kind: 'fixedSets',
		movement: MovementId.parse(movement),
		name,
		sets: Number(sets),
		reps: Number(reps),
		...(repsTo === undefined ? {} : { repsTo: Number(repsTo) }),
		...(load === undefined ? {} : { load: Number(load) })
	};
}

export class PlanProblems extends Error {
	readonly problems: string[];

	constructor(problems: string[]) {
		super(problems.join('\n'));
		this.name = 'PlanProblems';
		this.problems = problems;
	}
}

export function collectProblems<T, R>(items: readonly T[], each: (item: T) => R): R[] {
	const problems: string[] = [];
	const results = items.flatMap((item) => {
		try {
			return [each(item)];
		} catch (error) {
			if (!(error instanceof PlanProblems)) throw error;
			problems.push(...error.problems);
			return [];
		}
	});
	if (problems.length > 0) throw new PlanProblems(problems);
	return results;
}

function fixed(text: string, pairs: readonly (readonly [string, string])[], variables: Variables, where: string): string {
	let out = text;
	const problems: string[] = [];
	for (const [from, to] of pairs) {
		const wrong = resolveText(from, variables);
		const count = out.split(wrong).length - 1;
		if (count === 1) out = out.replace(wrong, () => resolveText(to, variables));
		else problems.push(`${where}: app-text fix ${count === 0 ? 'not found in the source' : `found ${count} times`}: ${JSON.stringify(wrong)}`);
	}
	if (problems.length > 0) throw new PlanProblems(problems);
	return out;
}

function detailLine(text: string, labels: readonly string[], where: string) {
	const label = labels.find((l) => text.startsWith(`${l}: `)) ?? text.slice(0, Math.max(0, text.indexOf(': ')));
	const rest = text.slice(label.length + 2);
	if (!label || !rest) throw new PlanProblems([`${where}: "MORE ${text}" needs "<label>: <text>"`]);
	return { label, text: rest };
}

export function blockFrom(block: Block, text: string, where: string): Block {
	const [header, ...lines] = text.split('\n');
	if (header !== blockHeader(block)) throw new PlanProblems([`${where}: the block heading cannot change here ("${header}")`]);
	const structured = block.prescriptions.map((p) =>
		p.kind === 'freeText' ? undefined : blockBody({ name: block.name, kind: block.kind, minutes: block.minutes, hard: block.hard, prescriptions: [p] }).filter((l) => !l.startsWith('LOG STEP '))
	);
	const used = new Set<number>();
	const prescriptions: Prescription[] = [];
	const detail: NonNullable<Block['detail']> = [];
	const labels = (block.detail ?? []).map((d) => d.label);
	let notes: string | undefined;
	for (let i = 0; i < lines.length; ) {
		const line = lines[i] ?? '';
		const k = structured.findIndex((own, j) => own !== undefined && !used.has(j) && own.every((l, m) => lines[i + m] === l));
		const kept = block.prescriptions[k];
		if (kept) {
			prescriptions.push(kept);
			used.add(k);
			i += structured[k]?.length ?? 1;
			continue;
		}
		i += 1;
		const lastShown = !lines.slice(i).some((l) => /^(?:FACE|WORK) /.test(l));
		if (line.startsWith('WORK ')) prescriptions.push(setLine(line.slice(5), where));
		else if (line.startsWith('FACE ') && line.length > 5) {
			if (lastShown && block.notes !== undefined && line.slice(5) === block.notes) notes = block.notes;
			else prescriptions.push({ kind: 'freeText', text: line.slice(5) });
		} else if (line.startsWith('MORE ')) detail.push(detailLine(line.slice(5), labels, where));
		else if (!line.startsWith('LOG STEP ')) throw new PlanProblems([`${where}: cannot read "${line}"`]);
	}
	const dropped = structured.filter((own, j) => own !== undefined && !used.has(j));
	if (dropped.length > 0) throw new PlanProblems([`${where}: a fix changes structured work: ${dropped.flat().join(' / ')}`]);
	const { notes: _notes, detail: _detail, ...rest } = block;
	const rebuilt: Block = { ...rest, prescriptions, ...(notes === undefined ? {} : { notes }), ...(detail.length > 0 ? { detail } : {}) };
	if (blockText(rebuilt) !== text) throw new PlanProblems([`${where}: the fixed text cannot be shown exactly: ${JSON.stringify(text)}`]);
	return rebuilt;
}

export function withFixes(session: PlanSession, texts: AppText, variables: Variables): PlanSession {
	const edits = texts[session.id]?.blocks ?? {};
	if (!Object.values(edits).some((edit) => edit.fix)) return session;
	return {
		...session,
		blocks: collectProblems(session.blocks, (block) => {
			const pairs = edits[block.name]?.fix;
			if (!pairs) return block;
			const where = `${session.id}, ${block.name}`;
			return blockFrom(block, fixed(blockText(block), pairs, variables, where), where);
		})
	};
}
