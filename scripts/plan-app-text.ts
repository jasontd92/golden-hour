import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { Block, PlanSession, Prescription } from '#lib/domain/plan.ts';
import { collectProblems, PlanProblems } from './plan-fixes.ts';

export const appTextFile = 'team/evo5/app-text.json';

const lines = z.array(z.string().min(1));
const byName = z.record(z.string(), z.string().min(1));

const swaps = z.record(z.string(), z.array(z.tuple([z.string().min(1), z.string()])));

const BlockText = z.strictObject({
	dropNote: z.literal(true).optional(),
	before: lines.optional(),
	after: lines.optional(),
	replace: byName.optional(),
	extend: byName.optional(),
	more: byName.optional(),
	rewrite: byName.optional(),
	swap: swaps.optional(),
	reword: swaps.optional(),
	fix: z.array(z.tuple([z.string().min(1), z.string()])).optional()
});
type BlockText = z.infer<typeof BlockText>;

const AppText = z.record(z.string(), z.strictObject({ check: z.string().min(1).optional(), blocks: z.record(z.string(), BlockText).optional() }));
export type AppText = z.infer<typeof AppText>;

export const readAppText = (file = appTextFile): AppText => AppText.parse(JSON.parse(readFileSync(file, 'utf8')));

const spoken = (text: string): Prescription => ({ kind: 'freeText', text });

function editLine(prescriptions: Prescription[], start: string, where: string, edit: (text: string) => string) {
	const found = prescriptions.filter((p) => p.kind === 'freeText' && p.text.startsWith(start));
	if (found.length !== 1) throw new PlanProblems([`${where}: ${found.length} lines start with "${start}"`]);
	return prescriptions.map((p) => (p === found[0] && p.kind === 'freeText' ? spoken(edit(p.text)) : p));
}

function swapped(text: string, pairs: [string, string][], where: string) {
	let out = text;
	for (const [from, to] of pairs) {
		if (!out.includes(from)) throw new PlanProblems([`${where}: "${from}" not found`]);
		out = out.replace(from, () => to);
	}
	return out.replaceAll(/ {2,}/g, ' ').replaceAll(/\s+([.,;])/g, '$1');
}

function editBlock(block: Block, edit: BlockText, where: string): Block {
	let prescriptions = block.prescriptions;
	for (const [start, text] of Object.entries(edit.replace ?? {})) prescriptions = editLine(prescriptions, start, where, () => text);
	for (const [start, text] of Object.entries(edit.extend ?? {})) prescriptions = editLine(prescriptions, start, where, (line) => `${line} ${text}`);
	for (const [start, pairs] of Object.entries(edit.reword ?? {})) prescriptions = editLine(prescriptions, start, where, (line) => swapped(line, pairs, where));
	const detail = new Map((block.detail ?? []).map((d) => [d.label, d.text]));
	for (const [label, pairs] of Object.entries(edit.swap ?? {})) detail.set(label, swapped(detail.get(label) ?? '', pairs, `${where}, ${label}`));
	for (const [label, text] of Object.entries(edit.rewrite ?? {})) {
		if (!detail.has(label)) throw new PlanProblems([`${where}: no line "${label}" to rewrite`]);
		detail.set(label, text);
	}
	for (const [label, text] of Object.entries(edit.more ?? {})) {
		if (detail.has(label)) throw new PlanProblems([`${where}: "${label}" is already there`]);
		detail.set(label, text);
	}
	const { notes, ...rest } = block;
	if (edit.dropNote && notes === undefined) throw new PlanProblems([`${where}: no note to drop`]);
	return {
		...rest,
		prescriptions: [...(edit.before ?? []).map(spoken), ...prescriptions, ...(edit.after ?? []).map(spoken)],
		...(notes === undefined || edit.dropNote ? {} : { notes }),
		...(detail.size > 0 ? { detail: [...detail].map(([label, text]) => ({ label, text })) } : {})
	};
}

export function withAppText(session: PlanSession, texts: AppText): PlanSession {
	const text = texts[session.id];
	if (!text) return session;
	const edits = text.blocks ?? {};
	const missing = Object.keys(edits).filter((name) => !session.blocks.some((b) => b.name === name));
	if (missing.length > 0) throw new PlanProblems([`${session.id}: no block named ${missing.join(', ')}`]);
	return {
		...session,
		...(text.check ? { check: text.check } : {}),
		blocks: collectProblems(session.blocks, (block) => {
			const edit = edits[block.name];
			return edit ? editBlock(block, edit, `${session.id}, ${block.name}`) : block;
		})
	};
}

const saysAlternate = /\balternate\b/i;

export function withAlternation(session: PlanSession): PlanSession {
	const alternates = (block: Block) =>
		block.prescriptions.filter((p) => p.kind === 'fixedSets').length > 1 && block.prescriptions.some((p) => p.kind === 'freeText' && saysAlternate.test(p.text));
	if (!session.blocks.some(alternates)) return session;
	return { ...session, blocks: session.blocks.map((block) => (alternates(block) ? { ...block, alternate: true as const } : block)) };
}

const statedRest = /\brest (\d+)(?:\s*[-\u2013]\s*\d+)?\s*s\b/i;
const detailRest = /(\d+)(?:\s*[-\u2013]\s*\d+)?\s*(s|min)\b/i;

const seconds = (match: RegExpExecArray | null) => (match ? Number(match[1]) * (match[2]?.toLowerCase() === 'min' ? 60 : 1) : undefined);
const loggable = (p: Prescription) => p.kind === 'fixedSets' || p.kind === 'percentSets' || p.kind === 'maxReps';

// why: the rest timer starts at the low end of a stated range; the athlete may take the rest of it
export function withRest(session: PlanSession): PlanSession {
	const restOf = (block: Block) => {
		if (!block.prescriptions.some(loggable)) return undefined;
		const stated = block.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [statedRest.exec(p.text)?.[1]] : [])).find((s) => s !== undefined);
		if (stated !== undefined) return Number(stated);
		const detail = block.detail?.find((part) => part.label.toLowerCase() === 'rest');
		return detail ? seconds(detailRest.exec(detail.text)) : undefined;
	};
	if (!session.blocks.some((block) => restOf(block) !== undefined)) return session;
	return {
		...session,
		blocks: session.blocks.map((block) => {
			const restSeconds = restOf(block);
			return restSeconds === undefined ? block : { ...block, restSeconds };
		})
	};
}

const dayRpe = /\bRPE (\d+)(?:\.\d)? for the day\b/i;

// why: the log screen asks the whole-day RPE against the plan's number, so the generator reads the coaches' "RPE N for the day" into the field
export function withSessionRpe(session: PlanSession): PlanSession {
	const stated = session.blocks
		.flatMap((block) => block.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [dayRpe.exec(p.text)?.[1]] : [])))
		.find((n) => n !== undefined);
	return stated === undefined ? session : { ...session, rpe: Number(stated) };
}
