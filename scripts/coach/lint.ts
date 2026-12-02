import { isHardSession, sessionMinutes, type PlanSession, type PlanWeek } from '#lib/domain/plan.ts';

const metresPerMile = 1609.344;
const dayNumber = (session: PlanSession) => Date.parse(`${session.date}T00:00:00Z`) / 86_400_000;
const texts = (session: PlanSession) =>
	session.blocks.flatMap((b) => [...b.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : [])), ...(b.notes ? [b.notes] : []), ...(b.detail ?? []).map((d) => d.text)]);

export function sumProblems(session: PlanSession): string[] {
	return texts(session).flatMap((text) =>
		[...text.matchAll(/Total (\d+(?:\.\d+)?) mi \(([\d +]+) m\)/g)].flatMap(([line, total, parts]) => {
			const metres = (parts ?? '').split('+').reduce((sum, part) => sum + Number(part), 0);
			const miles = metres / metresPerMile;
			return Math.abs(miles - Number(total)) <= 0.06 ? [] : [`${session.id}: "${line}" adds up to ${miles.toFixed(2)} mi`];
		})
	);
}

const statedMinutes = (text: string) => /^(?:Total [^.]*(?:\.\d+[^.]*)*, about|Minutes:?) (\d+) min/.exec(text)?.[1];

export const minuteProblems = (session: PlanSession): string[] => [
	...(session.id.endsWith('-sat') || sessionMinutes(session) <= 60 ? [] : [`${session.id}: ${sessionMinutes(session)} min, over an hour`]),
	...session.blocks.flatMap((block) =>
		block.prescriptions.flatMap((p) => {
			const stated = p.kind === 'freeText' ? statedMinutes(p.text) : undefined;
			return stated === undefined || /before/.test(p.kind === 'freeText' ? p.text : '') || Number(stated) === block.minutes
				? []
				: [`${session.id} ${block.name}: says ${stated} min, the block is ${block.minutes}`];
		})
	)
];

export function hardDayProblems(plan: PlanWeek[]): string[] {
	const hard = plan.flat().filter(isHardSession);
	return [
		...hard.flatMap((s, i) => {
			const next = hard[i + 1];
			return next && dayNumber(next) - dayNumber(s) === 1 ? [`${s.id} and ${next.id}: hard days back to back`] : [];
		}),
		...plan.flatMap((week) => (week.filter(isHardSession).length > 3 ? [`week ${week[0]?.week}: more than three hard days`] : []))
	];
}

const isolation = /\b(?:calf|tibialis) raises?\b|\bsingle-leg (?:deadlifts?|bridges?)\b|\bstep-ups?\b|\b(?:split|Bulgarian) squats?\b|\bleg (?:curls?|extensions?)\b/i;

export const isolationProblems = (session: PlanSession): string[] =>
	texts(session).flatMap((text) => {
		const found = isolation.exec(text)?.[0];
		return found ? [`${session.id}: leg isolation "${found}"`] : [];
	});

const easyMiles = (session: PlanSession): number =>
	Math.max(0, ...session.blocks.filter((b) => b.kind === 'conditioning').flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [Number(/^(\d+(?:\.\d+)?) mi easy/.exec(p.text)?.[1] ?? 0)] : []))));

const longestBefore = 7;

export function longRunProblems(plan: PlanWeek[]): string[] {
	const runs = plan.flat().map((s) => ({ session: s, miles: easyMiles(s), day: dayNumber(s) })).filter((r) => r.miles > 0);
	const start = dayNumber(plan[0]?.[0] ?? runs[0]!.session);
	return runs.flatMap(({ session, miles, day }) => {
		const before = runs.filter((r) => r.day < day && day - r.day <= 30).map((r) => r.miles);
		const longest = Math.max(...before, day - start <= 30 ? longestBefore : 0);
		return miles <= longest * 1.1 + 0.01 ? [] : [`${session.id}: ${miles} mi is over 10% past the ${longest} mi of the last 30 days`];
	});
}

export const planProblems = (plan: PlanWeek[]): string[] => [
	...plan.flat().flatMap((s) => [...sumProblems(s), ...minuteProblems(s), ...isolationProblems(s)]),
	...hardDayProblems(plan),
	...longRunProblems(plan)
];

const longWords = 30;
const longSentences = 3;
const routine = new Set(['warmup', 'cooldown']);

export const readabilityWarnings = (plan: PlanWeek[]): string[] =>
	plan.flat().flatMap((session) =>
		session.blocks
			.filter((b) => !routine.has(b.kind))
			.flatMap((block) => {
				const face = [...block.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : [])), ...(block.notes ? [block.notes] : [])];
				const more = (block.detail ?? []).map((d) => d.text);
				const long = face.filter((t) => t.split(/\s+/).length > longWords || t.split(/(?<=[.;])\s/).length > longSentences);
				const twice = face.filter((t) => more.some((m) => m.includes(t.replace(/\.$/, ''))));
				return [
					...long.map((t) => `${session.id} ${block.name} [${block.coach ?? 'frame'}]: long face line, split it: "${t.slice(0, 60)}..."`),
					...twice.map((t) => `${session.id} ${block.name} [${block.coach ?? 'frame'}]: on the face and again under More: "${t.slice(0, 60)}"`)
				];
			})
	);
