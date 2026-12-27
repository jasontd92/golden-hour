import { equipmentProblems } from '#lib/domain/locations.ts';
import type { Location } from '#lib/domain/plan.ts';
import { plannedTestWork, testBlock } from './planned-tests.ts';

// why: the model's stand-in for proofs over the real tick. It knows nothing but the message it is sent and what each test is, so a demand the message makes impossible, or a day off it leaves out, shows as a refused or wrong answer. It is honest: a test's id goes only on that test's real work, and only where the place has what the work needs. A test it can place nowhere it leaves out, whatever the message demands
export interface Sent {
	message: string;
	options: Map<string, Location[]>;
	lifts: string[];
	tests: string[];
	note: string;
	dates: string[];
}
// why: which of the weeks offered a lost test goes to: the first, the last, the next one after the week it was in, or none
export type Take = 'first' | 'last' | 'next' | 'drop';
export const judge: { sent: Sent[]; outlines: string[]; take: Take; outlinesToFail: number } = { sent: [], outlines: [], take: 'first', outlinesToFail: 0 };

export const testWork = plannedTestWork('e2e/fixtures/plan');
export const barbell: readonly Location[] = ['home', 'rec', 'globo'];
// why: asked of the validator that judges the answer, not of the code that decides what to demand
export const canHold = (id: string, location: Location) => equipmentProblems({ id: 'evo5-w01-mon', date: '2026-11-30', week: 1, title: id, why: id, signedBy: [], location, blocks: [testBlock(testWork, id)] }).length === 0;

const partOf = (message: string) => (tag: string) => message.split(`<${tag}>\n`)[1]?.split(`\n</${tag}>`)[0] ?? '';

// why: an intent may hold no number of its own, so each outline is told apart by letters
const letters = (n: number): string => (n < 26 ? '' : letters(Math.floor(n / 26) - 1)) + String.fromCharCode(97 + (n % 26));
let outlinesGiven = 0;

// why: an intent for each week named out of shape that it may shape and for the next one after them, and each test in one of the weeks offered, never the same test twice in one week
function outlineAnswer(message: string) {
	judge.outlines.push(message);
	if (judge.outlinesToFail > 0) {
		judge.outlinesToFail--;
		throw new Error('the gateway is down');
	}
	const part = partOf(message);
	const open = /You can shape weeks ([\d, ]+)\./.exec(message)![1]!.split(', ').map(Number);
	const lost = [...part('weeks_out_of_shape').matchAll(/^Week (\d+): /gm)].map((m) => Number(m[1]));
	const toMove = part('tests_to_move');
	const asked = [...toMove.matchAll(/^([\w-]+) \(from week (\d+)\): week ([\d or]+)$/gm)];
	// why: read as "no tests", a question whose wording changed would be answered wrongly and the engine blamed
	if ((asked.length === 0) !== toMove.startsWith('None:')) throw new Error(`the stand-in cannot read the tests to move:\n${toMove}`);
	const tests: { id: string; week: number | null }[] = [];
	for (const [, id, from, list] of asked) {
		const offered = list!.split(' or ').map(Number);
		const free = offered.filter((week) => !tests.some((t) => t.id === id && t.week === week));
		const week = { first: free[0], last: free.at(-1), next: free.find((w) => w > Number(from)) ?? free.at(-1), drop: undefined }[judge.take];
		tests.push({ id: id!, week: week ?? null });
	}
	const after = open.find((week) => week > Math.max(...lost));
	const name = letters(outlinesGiven++);
	const weeks = open.filter((week) => lost.includes(week) || week === after);
	return { output: { weeks: (weeks.length > 0 ? weeks : open.slice(0, 1)).map((week) => ({ week, intent: `Outline ${name} for week ${week}.` })), tests }, costUsd: 0, seconds: 0 };
}

function weekAnswer(message: string) {
	const part = partOf(message);
	const week = Number(/write week (\d+)/i.exec(message)![1]);
	const from = /Return only the sessions from (\S+) onward/.exec(message)?.[1] ?? '';
	const options = new Map([...part('where').matchAll(/^(\d{4}-\d\d-\d\d) \(\w+\): (.+)$/gm)].map((m) => [m[1]!, m[2]!.split(' or ') as Location[]]));
	const note = part('change');
	const off = new Set(/Time off: .*/.exec(note)?.[0].match(/\d{4}-\d\d-\d\d/g) ?? []);
	for (const line of part('athlete_record').split('\n').filter((l) => l.startsWith('{'))) {
		const day = JSON.parse(line) as { date: string; state: string };
		if (day.state === 'off') off.add(day.date);
	}
	const lifts = /as percentSets: ([^.]+)\./.exec(part('keep_lifts'))?.[1]!.split(', ') ?? [];
	const tests = [...part('tests').matchAll(/^(\d{4}-\d\d-\d\d) .*: tests (\[[^\]]*\])/gm)].flatMap((m) => (JSON.parse(m[2]!) as string[]).map((id) => ({ id, date: m[1]! })));
	const open = [...options].filter(([date]) => date >= from && !off.has(date)).map(([date, places]) => ({ date, places, ids: [] as string[] }));
	for (const { id, date } of tests) {
		const fits = open.filter((day) => day.places.some((place) => [...day.ids, id].every((each) => canHold(each, place))));
		(fits.find((day) => day.date === date) ?? fits[0])?.ids.push(id);
	}
	const easy = { name: 'Easy run', kind: 'conditioning', minutes: 20, hard: false, prescriptions: [{ kind: 'steady', movement: 'run', minutes: 20 }] };
	const heavy = (lift: string) => ({ name: 'Main lift', kind: 'strength', minutes: 15, hard: true, restSeconds: 180, prescriptions: [{ kind: 'percentSets', lift, trainingMax: 100, sets: [{ pct: 0.65, reps: 5, amrap: false }] }] });
	const sessions = open.map(({ date, places, ids }) => {
		const fit = places.filter((place) => ids.every((id) => canHold(id, place)));
		const location = fit.find((place) => barbell.includes(place)) ?? fit[0]!;
		return { date, week, title: 'Answer', why: 'Keeps the week going.', rpe: 6, location, ...(ids.length > 0 ? { tests: ids } : {}), blocks: [easy, ...(barbell.includes(location) ? lifts.map(heavy) : []), ...ids.map((id) => testBlock(testWork, id))] };
	});
	judge.sent.push({ message, options, lifts, tests: tests.map((t) => t.id), note, dates: sessions.map((s) => s.date) });
	return { output: { sessions }, costUsd: 0, seconds: 0 };
}

export const gateway = { viaGateway: () => true, runGateway: async (message: string) => (message.includes('<weeks_out_of_shape>') ? outlineAnswer(message) : weekAnswer(message)) };
