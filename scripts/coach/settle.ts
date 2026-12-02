import { coachNames, coaches, type Coach } from '#lib/domain/plan.ts';
import { verdictOn, type Answer, type Ruling, type Verdict } from './answers.ts';
import { appliedFixes, applyFixes, changedLines, clash, type Fix } from './fixes.ts';
import { changeOf, watchersOf } from './route.ts';
import type { Shown } from './rounds.ts';
import type { CoachSettings } from './settings.ts';
import { hashOf } from './signatures.ts';
import type { Unit } from './units.ts';

export interface Dispute {
	unit: string;
	positions: { coach: Coach; says: string }[];
}

export interface Outcome {
	unit: string;
	signed: Coach[];
	ruled: boolean;
	open: string[];
	waiting: Coach[];
	confirm: { coach: Coach; hash: string; lines: string[] }[];
	dispute: Dispute | undefined;
}

type ShownUnit = Shown['units'][string];
type Answers = Partial<Record<Coach, Answer>>;

const name = (coach: Coach) => coachNames[coach];
const fixesOf = (verdict: Verdict | undefined): Fix[] => (verdict?.verdict === 'FIX' ? verdict.fixes : []);

const says = (verdict: Verdict | undefined): string => {
	if (!verdict) return 'no answer yet';
	if (verdict.verdict === 'SIGN') return 'signs the text as shown';
	if (verdict.verdict === 'DISPUTE') return `on "${verdict.line}": ${verdict.position}`;
	return verdict.fixes.map((f) => `"${f.wrong}" -> "${f.right}"${f.reason ? `: ${f.reason}` : ''}`).join('\n');
};

function disputeOn(id: string, shown: ShownUnit, verdicts: Map<Coach, Verdict | undefined>): Dispute | undefined {
	const all = [...verdicts].flatMap(([coach, v]) => fixesOf(v).map((fix) => ({ coach, fix })));
	const clashing = all.filter((a) => all.some((b) => a.coach !== b.coach && clash(shown.text, a.fix, b.fix))).map((a) => a.coach);
	const raised = [...verdicts].flatMap(([coach, v]) => (v?.verdict === 'DISPUTE' ? [coach, v.against] : []));
	const parties = [...new Set([...clashing, ...raised])];
	return parties.length === 0 ? undefined : { unit: id, positions: parties.map((coach) => ({ coach, says: says(verdicts.get(coach)) })) };
}

const nothing = (unit: string): Outcome => ({ unit, signed: [], ruled: false, open: [], waiting: [], confirm: [], dispute: undefined });

function mismatch(shown: ShownUnit, current: string, fixes: readonly Fix[]): string[] {
	const wanted = applyFixes(shown.text, fixes.filter((f) => f.grade === 'MEANING'));
	const missing = fixes.filter((f) => f.grade === 'MEANING' && (current.includes(f.wrong) && !f.right.includes(f.wrong) ? true : !current.includes(f.right)));
	const extra = changedLines(wanted, current);
	return [
		...missing.map((f) => `fix not in: "${f.wrong}" -> "${f.right}"`),
		...(current === shown.text ? [] : [`text differs from what was signed, so nothing here is signed (${shown.owners.map(name).join(', ')}):`, ...extra])
	];
}

export function settleUnit(
	id: string,
	shown: ShownUnit,
	current: Unit | undefined,
	answers: Answers,
	ruling: Ruling | undefined,
	settings: CoachSettings
): Outcome {
	const out = nothing(id);
	if (!current) return { ...out, open: ['no longer in the plan'] };
	const asked = coaches.filter((c) => shown.coaches[c]);
	const verdicts = new Map(asked.map((c) => [c, verdictOn(answers[c], id)] as const));
	const waiting = asked.filter((c) => !verdicts.get(c));
	const dispute = disputeOn(id, shown, verdicts);
	if (dispute && !ruling) return { ...out, waiting, dispute };
	const fixes = ruling ? ruling.fixes.map((f): Fix => ({ ...f, grade: 'MEANING' })) : [...verdicts.values()].flatMap(fixesOf);
	const applied = appliedFixes(shown.text, current.text, fixes);
	if (waiting.length > 0 || !applied) return { ...out, waiting, open: applied ? [] : mismatch(shown, current.text, fixes) };
	const confirm = ruling ? [] : toConfirm(id, shown, current, verdicts, answers, applied, settings);
	if (confirm.length > 0) return { ...out, confirm };
	return { ...out, signed: [...new Set([...asked, ...current.owners])], ruled: ruling !== undefined };
}

function toConfirm(
	id: string,
	shown: ShownUnit,
	current: Unit,
	verdicts: Map<Coach, Verdict | undefined>,
	answers: Answers,
	applied: readonly Fix[],
	settings: CoachSettings
): Outcome['confirm'] {
	if (changeOf(shown.text, current.text) !== 'work') return [];
	const hash = hashOf(current.text);
	const wroteAll = (coach: Coach) => applied.every((f) => fixesOf(verdicts.get(coach)).some((g) => g.wrong === f.wrong && g.right === f.right));
	const others = watchersOf(current, settings).map((w) => w.coach);
	return [...new Set([...verdicts.keys(), ...others])]
		.filter((coach) => !wroteAll(coach) && !answers[coach]?.confirmed?.some((c) => c.unit === id && c.hash === hash))
		.map((coach) => ({ coach, hash, lines: changedLines(shown.text, current.text) }));
}
