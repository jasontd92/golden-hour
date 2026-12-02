import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { PlanInputs } from '#lib/domain/evolution.ts';
import { Coach } from '#lib/domain/plan.ts';
import type { Unit } from './units.ts';

const Signed = z.strictObject({ hash: z.string(), round: z.string() });
const Deferred = z.strictObject({ hash: z.string(), reason: z.string().min(1), on: z.iso.date() });
const perCoach = <T extends z.ZodType>(value: T) => z.partialRecord(Coach, value);

export const Signatures = z.strictObject({
	inputs: PlanInputs,
	signed: z.record(z.string(), perCoach(Signed)),
	deferred: z.record(z.string(), perCoach(Deferred)),
	texts: z.record(z.string(), z.string())
});
export type Signatures = z.infer<typeof Signatures>;

export const signaturesFile = 'team/evo5/signatures.json';

export const hashOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

export const readSignatures = (file = signaturesFile): Signatures | undefined =>
	existsSync(file) ? Signatures.parse(JSON.parse(readFileSync(file, 'utf8'))) : undefined;

export function writeSignatures(signatures: Signatures, file = signaturesFile): void {
	const used = new Set(Object.values(signatures.signed).flatMap((by) => Object.values(by).map((s) => s.hash)));
	const texts = Object.fromEntries(Object.entries(signatures.texts).filter(([hash]) => used.has(hash)));
	writeFileSync(file, `${JSON.stringify({ ...signatures, texts }, null, '\t')}\n`);
}

export const isSigned = (signatures: Signatures, unit: Unit, coach: Coach) => signatures.signed[unit.id]?.[coach]?.hash === hashOf(unit.text);
export const isDeferred = (signatures: Signatures, unit: Unit, coach: Coach) => signatures.deferred[unit.id]?.[coach]?.hash === hashOf(unit.text);

export function lastSignedText(signatures: Signatures, unit: Unit, coach: Coach): string | undefined {
	const hash = signatures.signed[unit.id]?.[coach]?.hash;
	return hash === undefined ? undefined : signatures.texts[hash];
}

export function sign(signatures: Signatures, unit: Unit, coach: Coach, round: string): void {
	const hash = hashOf(unit.text);
	(signatures.signed[unit.id] ??= {})[coach] = { hash, round };
	signatures.texts[hash] = unit.text;
	delete signatures.deferred[unit.id]?.[coach];
	if (Object.keys(signatures.deferred[unit.id] ?? {}).length === 0) delete signatures.deferred[unit.id];
}

export interface Unsigned {
	unit: Unit;
	coach: Coach;
	before: string | undefined;
	deferred: boolean;
}

export const unsignedBy = (signatures: Signatures, units: readonly Unit[]): Unsigned[] =>
	units.flatMap((unit) =>
		unit.owners.filter((coach) => !isSigned(signatures, unit, coach)).map((coach) => ({ unit, coach, before: lastSignedText(signatures, unit, coach), deferred: signatures.deferred[unit.id]?.[coach] !== undefined }))
	);

export const goneUnits = (signatures: Signatures, units: readonly Unit[]): string[] =>
	Object.keys(signatures.signed).filter((id) => !units.some((u) => u.id === id));
