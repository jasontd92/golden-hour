import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { Coach, coachNames, coaches } from '#lib/domain/plan.ts';
import type { Asked } from './route.ts';
import type { CoachSettings } from './settings.ts';
import { hashOf } from './signatures.ts';

export const roundsDir = 'team/evo5/rounds';

const ShownUnit = z.strictObject({
	text: z.string(),
	before: z.string().optional(),
	change: z.enum(['new', 'work', 'words']),
	owners: z.array(Coach),
	coaches: z.partialRecord(Coach, z.string())
});
export const Shown = z.strictObject({ round: z.string(), closed: z.boolean(), units: z.record(z.string(), ShownUnit) });
export type Shown = z.infer<typeof Shown>;

export const roundDir = (name: string) => path.join(roundsDir, name);
const shownFile = (name: string) => path.join(roundDir(name), 'shown.json');

export const roundNames = (): string[] => (existsSync(roundsDir) ? readdirSync(roundsDir).filter((name) => existsSync(shownFile(name))) : []);
export const readShown = (name: string): Shown => Shown.parse(JSON.parse(readFileSync(shownFile(name), 'utf8')));
export const openRound = (): Shown | undefined => roundNames().map(readShown).find((r) => !r.closed);

export function writeShown(shown: Shown): void {
	mkdirSync(path.join(roundDir(shown.round), 'answers'), { recursive: true });
	writeFileSync(shownFile(shown.round), `${JSON.stringify(shown, null, '\t')}\n`);
}

export const makeShown = (round: string, asked: readonly Asked[]): Shown => ({
	round,
	closed: false,
	units: Object.fromEntries(
		asked.map(({ unit, change, before, coaches: who }) => [
			unit.id,
			{ text: unit.text, ...(before === undefined ? {} : { before }), change, owners: unit.owners, coaches: who }
		])
	)
});

export const unitsFor = (shown: Shown, coach: Coach) => Object.entries(shown.units).filter(([, unit]) => unit.coaches[coach]);
export const packetHash = (shown: Shown, coach: Coach) => hashOf(`${shown.round}\n${unitsFor(shown, coach).map(([id, u]) => `${id}\n${u.text}`).join('\n')}`);

export const wakeOrder = (shown: Shown, settings: CoachSettings): Coach[] =>
	[...coaches.filter((c) => c !== settings.judge), settings.judge].filter((c) => unitsFor(shown, c).length > 0);

const howTo = (shown: Shown, coach: Coach) => `# ${coachNames[coach]}, round ${shown.round}

This is the exact text. FACE is on the screen, MORE is behind More, WORK is the logged work. ">" marks a line you have not signed, WAS is the line it replaced.

Write one file, ${path.join(roundDir(shown.round), 'answers', `${coach}.json`)}. Send no messages about what you sign.
{ "coach": "${coach}", "packet": "${packetHash(shown, coach)}", "answers": [...], "signRest": true }
- { "unit": "...", "verdict": "SIGN" }
- { "unit": "...", "verdict": "FIX", "fixes": [{ "grade": "MEANING" or "WORDING", "wrong": "...", "right": "..." }] }: "wrong" is copied exactly from below and appears once in the unit. Once the text matches your "right" exactly, you have signed it and nobody asks you again. MEANING: he could do the wrong thing. WORDING is applied if it can be, and you sign either way.
- { "unit": "...", "verdict": "DISPUTE", "against": "<coach>", "line": "...", "position": "..." }: you two could not agree directly. ${coachNames.glassman} rules on both positions.
"signRest": true signs every unit here you did not list. Leave it out and they stay unsigned.
A shared day: agree directly with that coach first, then both file the same fix.
`;

export function packet(shown: Shown, coach: Coach, settings: CoachSettings): string {
	const sections = unitsFor(shown, coach).map(([id, unit]) => {
		const old = unit.before?.split('\n');
		const now = unit.text.split('\n');
		const gone = old?.filter((l) => !now.includes(l)).map((l) => `WAS ${l}`) ?? [];
		const lines = now.map((l) => (!old || !old.includes(l) ? `> ${l}` : `  ${l}`));
		return [`=== ${id} (${unit.coaches[coach]})`, ...gone, ...lines].join('\n');
	});
	const mine = settings.watches.filter((w) => w.coach === coach).map((w) => `- ${w.interest} (${w.source})`);
	const watching = mine.length > 0 ? `You are asked about other coaches' changed work only when it touches:\n${mine.join('\n')}\n` : '';
	return [howTo(shown, coach), watching, ...sections].join('\n\n') + '\n';
}

export function writePackets(shown: Shown, settings: CoachSettings): void {
	for (const coach of wakeOrder(shown, settings)) writeFileSync(path.join(roundDir(shown.round), `${coach}.md`), packet(shown, coach, settings));
}

