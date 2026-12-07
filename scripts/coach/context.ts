import type { PlanSession } from '#lib/domain/plan.ts';

export const coachNames = ['wendler', 'nick-bare', 'glassman-crossfit', 'seiler', 'first-running-frequency', 'hinshaw'] as const;

export interface CoachDocs {
	athlete: string;
	current: string;
	profiles: Record<string, string>;
	extra?: string;
}

export type CoachRequest =
	| { mode: 'write'; week: number; monday: string; prior: PlanSession[][]; note?: string }
	| { mode: 'revise'; week: number; monday: string; prior: PlanSession[][]; current: PlanSession[]; note: string };

const dayMs = 86_400_000;

export const addDays = (date: string, days: number) =>
	new Date(Date.parse(`${date}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);

export const weekMonday = (blockStart: string, week: number) => addDays(blockStart, (week - 1) * 7);

const section = (tag: string, body: string, attrs = '') => `<${tag}${attrs}>\n${body.trim()}\n</${tag}>`;

const json = (value: unknown) => JSON.stringify(value);

export function buildMessage(request: CoachRequest, docs: CoachDocs): string {
	const parts = [
		section('athlete', docs.athlete),
		section('current_state', docs.current),
		...Object.entries(docs.profiles).map(([name, text]) => section('profile', text, ` name="${name}"`)),
		...(docs.extra ? [section('additional_guidance', docs.extra)] : []),
		...request.prior.map((week) => section('written_week', json(week), ` number="${week[0]?.week ?? '?'}"`))
	];
	const saturday = addDays(request.monday, 5);
	const task =
		request.mode === 'write'
			? `Write week ${request.week}: Monday ${request.monday} to Saturday ${saturday}. Every session has week = ${request.week}.`
			: `Rewrite week ${request.week} (Monday ${request.monday} to Saturday ${saturday}) after this change. Return only the sessions from the change onward.\n\n${section('current_week', json(request.current))}`;
	const note = request.note ? `\n\n${section('change', request.note)}` : '';
	return `${parts.join('\n\n')}\n\n${task}${note}\n\nReturn {"sessions": [...]} matching the schema.`;
}

export function outputSchema(planWeekSchema: Record<string, unknown>) {
	const { $id: _id, $schema: _schema, ...week } = planWeekSchema;
	return {
		type: 'object',
		properties: { sessions: week },
		required: ['sessions'],
		additionalProperties: false
	};
}
