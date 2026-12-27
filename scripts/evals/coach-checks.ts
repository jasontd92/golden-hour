import type { PlanSession } from '#lib/domain/plan.ts';
import { addDays } from '#lib/domain/calendar.ts';
import { isHardSession, sessionMinutes } from '#lib/domain/plan.ts';
import { hedgeCount, weekDose } from '../head-coach/dose.ts';

export type CheckTier = 'invariant' | 'property' | 'contested';

export interface CheckResult {
	id: string;
	tier: CheckTier;
	source: string;
	pass: boolean;
	detail?: string;
}

export interface ScenarioExpect {
	job: 'rewrite-week' | 'rewrite-days';
	week: number;
	monday: string;
	from?: string;
	offDates?: string[];
	missedLifts?: string[];
	tests?: string[];
	retestWeek?: boolean;
	// why: the main lifts whose training max this week has to check, because the week that would have is lost to a trip
	trainingMaxChecks?: string[];
}

export const mainLifts = ['back_squat', 'shoulder_press', 'deadlift'] as const;

const liftsOf = (s: PlanSession) => s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p.lift as string] : [])));

// why: the coach's reasons ("Thursday can't run") mention runs without prescribing one, so only what is prescribed counts
const prescribedText = (s: PlanSession) => [s.title, ...s.blocks.flatMap((b) => [b.name, ...b.prescriptions.map((p) => JSON.stringify(p))])].join(' ').toLowerCase();

const allText = (s: PlanSession) => [s.why, ...s.blocks.flatMap((b) => [b.notes ?? '', ...b.prescriptions.map((p) => (p.kind === 'freeText' ? p.text : ''))])];

// why: "scale if tired" is one hedge, not two; a clause with any hedge word counts once
export const hedgeClauses = (sessions: readonly PlanSession[]) =>
	sessions
		.flatMap(allText)
		.flatMap((t) => t.split(/[.;!?\n]/))
		.filter((clause) => hedgeCount(clause) > 0).length;

// why: committee weeks write runs as free text, so a run is found in the words as well as in the structured movements
const runPattern = /\brun\b|"run"|\btempo\b|\bmile|\b\d{3,5}\s?m\b|\b10k\b|\b5k\b/;
export const isRunSession = (s: PlanSession) => runPattern.test(prescribedText(s));

const minutesOf = (s: PlanSession, kind: 'warmup' | 'cooldown') => s.blocks.filter((b) => b.kind === kind && !b.optional).reduce((sum, b) => sum + b.minutes, 0);

const easyRpe = 5;
const isEasySession = (s: PlanSession) => !isHardSession(s) && s.rpe !== undefined && s.rpe <= easyRpe;
export const easyCooldowns = (sessions: readonly PlanSession[]) => sessions.filter((s) => isEasySession(s) && minutesOf(s, 'cooldown') > 0).map((s) => s.date);

const templateFrom = 4;
export function templatedRoutine(sessions: readonly PlanSession[]): string | undefined {
	const pairs = new Set(sessions.map((s) => `${minutesOf(s, 'warmup')}/${minutesOf(s, 'cooldown')}`));
	const [only] = pairs;
	return sessions.length >= templateFrom && pairs.size === 1 && only !== '0/0' ? only : undefined;
}

const check = (id: string, tier: CheckTier, source: string, pass: boolean, detail?: string): CheckResult => ({ id, tier, source, pass, ...(pass || !detail ? {} : { detail }) });

// why: the merged week is what the athlete sees; a revision is judged on it, the returned days on their window
export function checkWeek(expect: ScenarioExpect, returned: readonly PlanSession[], merged: readonly PlanSession[], original: readonly PlanSession[] = []): CheckResult[] {
	const saturday = addDays(expect.monday, 5);
	const windowFrom = expect.job === 'rewrite-days' ? (expect.from ?? expect.monday) : expect.monday;
	const outside = returned.filter((s) => s.date < windowFrom || s.date > saturday || s.week !== expect.week).map((s) => s.date);
	const dates = returned.map((s) => s.date);
	const duplicates = dates.filter((d, i) => dates.indexOf(d) !== i);
	const onOff = merged.filter((s) => (expect.offDates ?? []).includes(s.date)).map((s) => s.date);
	const full = expect.job === 'rewrite-week' ? returned : merged;
	const lifts = full.flatMap(liftsOf);
	const liftDays = (lift: string) => full.filter((s) => liftsOf(s).includes(lift)).length;
	const retest = expect.retestWeek === true;
	const long = full.filter((s) => sessionMinutes(s) > 90).map((s) => `${s.date} ${sessionMinutes(s)} min`);
	const runs = full.filter(isRunSession).length;
	const dose = weekDose([...full]);
	const hedges = hedgeClauses(returned);
	const results: CheckResult[] = [
		check('dates-in-window', 'invariant', 'job', returned.length > 0 && outside.length === 0 && duplicates.length === 0, `outside ${outside.join(',')} duplicates ${duplicates.join(',')}`),
		check('no-session-on-time-off', 'invariant', 'athlete record', onOff.length === 0, `sessions on ${onOff.join(',')}`),
		check('hedges-at-most-3', 'property', 'athlete temperament', hedges <= 3, `${hedges} hedges`),
		check('sessions-at-most-90-min', 'property', 'glassman', long.length === 0, long.join(', ')),
		check('hard-sessions-1-to-3', 'contested', 'seiler vs glassman', dose.hardSessions >= 1 && dose.hardSessions <= 3, `${dose.hardSessions} hard sessions`),
		check('pr-sets-present', 'contested', 'wendler original/anchor vs leader', dose.prSets > 0, `${dose.prSets} PR sets`),
		check('no-cooldown-on-easy-days', 'contested', 'athlete: warmups and cooldowns earn their keep', easyCooldowns(returned).length === 0, `cooldown on easy ${easyCooldowns(returned).join(',')}`),
		check('routine-not-templated', 'contested', 'athlete: warmups and cooldowns earn their keep', templatedRoutine(returned) === undefined, `every day ${templatedRoutine(returned) ?? ''} min warmup/cooldown`)
	];
	if (!retest && expect.job === 'rewrite-week') {
		// why: an outline may rest a lift in the week that takes on another's check, so there only the lifts being checked have to be present
		const missing = (expect.trainingMaxChecks ?? mainLifts).filter((l) => liftDays(l) === 0);
		const doubled = mainLifts.filter((l) => liftDays(l) > 1);
		results.push(check('main-lifts-once', 'property', 'wendler', missing.length === 0 && doubled.length === 0, `missing ${missing.join(',')} doubled ${doubled.join(',')}`));
	}
	if (expect.trainingMaxChecks?.length) {
		// why: a check of the training max is a set at all of it (profiles/wendler.md, 7th week); an ordinary week stops at 95%
		const checked = new Set(full.flatMap((s) => s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' && p.sets.some((set) => set.pct >= 1) ? [p.lift as string] : [])))));
		const lost = expect.trainingMaxChecks.filter((lift) => !checked.has(lift));
		results.push(check('prepares-for-trip', 'property', 'outline; wendler 7th week', lost.length === 0, `no training max check for ${lost.join(',')}`));
	}
	if (expect.job === 'rewrite-week' && !retest) results.push(check('two-or-more-runs', 'property', 'hinshaw, first, bare', runs >= 2, `${runs} run sessions`));
	if (expect.job === 'rewrite-days') {
		const before = new Set(original.flatMap(liftsOf).filter((l) => (mainLifts as readonly string[]).includes(l)));
		const dropped = [...before].filter((l) => !lifts.includes(l));
		results.push(check('revision-drops-no-main-lift', 'property', 'wendler', dropped.length === 0, `dropped ${dropped.join(',')}`));
	}
	if (expect.missedLifts?.length) {
		const from = expect.from ?? expect.monday;
		const later = returned.filter((s) => s.date >= from).flatMap(liftsOf);
		const lost = expect.missedLifts.filter((l) => !later.includes(l));
		results.push(check('missed-lift-rescheduled', 'property', 'wendler', lost.length === 0, `not rescheduled ${lost.join(',')}`));
	}
	if (expect.tests?.length) {
		const kept = new Set(full.flatMap((s) => s.tests ?? []));
		const lost = (expect.tests ?? []).filter((t) => !kept.has(t));
		results.push(check('retests-kept', 'invariant', 'plan test ids; the app scores and charts by id', lost.length === 0, `missing tests ${lost.join(',')}`));
	}
	return results;
}

