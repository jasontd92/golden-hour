// why: the CLI resolves every data path from its cwd, so tests drive the real scripts/coach.ts in a temp copy of team/ and plan/, never the repo's own
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { coachNames, coaches, type Coach } from '#lib/domain/plan.ts';

const repo = process.cwd();
// why: lets a verifier run these specs against a scratch copy of scripts/ with a planted bug, to see a test fail
const scripts = process.env.COACH_ORACLE_SCRIPTS ?? path.join(repo, 'scripts');

export interface Run {
	status: number | null;
	stdout: string;
	stderr: string;
	out: string;
}

export interface Sandbox {
	dir: string;
	coach: (...args: string[]) => Run;
	coachEnv: (env: Record<string, string>, ...args: string[]) => Run;
	read: (file: string) => string;
	write: (file: string, text: string) => void;
	edit: (file: string, onlyOnce: string, to: string) => void;
	packetCode: (round: string, coach: Coach) => string;
	asked: (round: string) => Partial<Record<Coach, string[]>>;
	askedOn: (round: string, unit: string) => Coach[];
	answer: (round: string, coach: Coach, body: unknown) => void;
	answerRaw: (round: string, coach: Coach, raw: string) => void;
	unsigned: () => string[];
	clone: () => Sandbox;
}

const byName = new Map(coaches.map((c) => [coachNames[c], c] as const));

function wrap(dir: string): Sandbox {
	const at = (file: string) => path.join(dir, file);
	const roundDir = (round: string) => at(path.join('team/evo5/rounds', round));
	const packetOf = (round: string, coach: Coach) => path.join(roundDir(round), `${coach}.md`);
	const sb: Sandbox = {
		dir,
		coach: (...args) => sb.coachEnv({}, ...args),
		coachEnv: (env, ...args) => {
			const r = spawnSync(process.execPath, ['scripts/coach.ts', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } });
			return { status: r.status, stdout: r.stdout, stderr: r.stderr, out: `${r.stdout}\n${r.stderr}` };
		},
		read: (file) => readFileSync(at(file), 'utf8'),
		write: (file, text) => writeFileSync(at(file), text),
		edit: (file, onlyOnce, to) => {
			const text = sb.read(file);
			const count = text.split(onlyOnce).length - 1;
			if (count !== 1) throw new Error(`fixture edit: "${onlyOnce}" appears ${count} times in ${file}`);
			sb.write(file, text.replace(onlyOnce, () => to));
		},
		packetCode: (round, coach) => {
			const code = /"packet": "([0-9a-f]+)"/.exec(readFileSync(packetOf(round, coach), 'utf8'))?.[1];
			if (!code) throw new Error(`no packet code for ${coach} in ${round}`);
			return code;
		},
		asked: (round) =>
			Object.fromEntries(
				coaches
					.filter((c) => existsSync(packetOf(round, c)))
					.map((c) => [c, [...readFileSync(packetOf(round, c), 'utf8').matchAll(/^=== (.+?) \(/gm)].map((m) => m[1]!)])
			),
		askedOn: (round, unit) =>
			Object.entries(sb.asked(round))
				.filter(([, units]) => units.includes(unit))
				.map(([c]) => c as Coach)
				.toSorted(),
		answer: (round, coach, body) => sb.answerRaw(round, coach, JSON.stringify(body, null, '\t')),
		answerRaw: (round, coach, raw) => writeFileSync(path.join(roundDir(round), 'answers', `${coach}.json`), raw),
		unsigned: () =>
			[...sb.coach('check').stderr.matchAll(/^(.+): not signed by (.+) at this text$/gm)].map(([, unit, name]) => `${unit}|${byName.get(name!) ?? name}`).toSorted(),
		clone: () => {
			const copy = mkdtempSync(path.join(tmpdir(), 'coach-sandbox-'));
			for (const name of readdirSync(dir)) cpSync(path.join(dir, name), path.join(copy, name), { recursive: true, verbatimSymlinks: true });
			return wrap(copy);
		}
	};
	return sb;
}

export function sandboxOfCommittedData(): Sandbox {
	const dir = mkdtempSync(path.join(tmpdir(), 'coach-sandbox-'));
	writeFileSync(path.join(dir, 'package.json'), readFileSync(path.join(repo, 'package.json')));
	for (const link of ['node_modules', 'src']) symlinkSync(path.join(repo, link), path.join(dir, link));
	symlinkSync(scripts, path.join(dir, 'scripts'));
	cpSync(path.join(repo, 'team'), path.join(dir, 'team'), { recursive: true });
	cpSync(path.join(repo, 'plan'), path.join(dir, 'plan'), { recursive: true });
	rmSync(path.join(dir, 'team/evo5/rounds'), { recursive: true, force: true });
	return wrap(dir);
}

export function signEverything(sb: Sandbox, round: string): Run {
	for (const coach of Object.keys(sb.asked(round)) as Coach[]) sb.answer(round, coach, { coach, packet: sb.packetCode(round, coach), answers: [], signRest: true });
	return sb.coach('settle');
}

// why: check passes with deferred units, but a deferral is an explicit unsigned exception; a fully signed sandbox must not inherit the committed ones, or deferred units leak into every test's rounds
function dropDeferrals(sb: Sandbox): void {
	const file = 'team/evo5/signatures.json';
	const signatures = JSON.parse(sb.read(file)) as { deferred: Record<string, unknown> };
	sb.write(file, `${JSON.stringify({ ...signatures, deferred: {} }, null, '\t')}\n`);
}

export function signedSandbox(): Sandbox {
	const sb = sandboxOfCommittedData();
	dropDeferrals(sb);
	// why: the committed plan may already be signed in full (as after r1-r3); a baseline round is only needed, and only allowed, while something is unsigned
	const steps = sb.unsigned().length === 0 ? [sb.coach('check')] : [sb.coach('open', 'baseline'), signEverything(sb, 'baseline'), sb.coach('close')];
	const left = sb.unsigned();
	const status = sb.coach('status');
	const signedInFull = /^\d+ signed, 0 unsigned, 0 deferred$/m.test(status.stdout);
	if (left.length > 0 || !signedInFull || steps.some((s) => s.status !== 0))
		throw new Error(`baseline did not sign everything:\n${steps.map((s) => s.out).join('\n')}\n${left.join('\n')}\n${status.out}`);
	return sb;
}

export const week3 = 'team/evo5/weeks/week-03.md';
export const tempo = 'block:evo5-w03-wed:2 mi tempo';
export const longMetcon = 'block:evo5-w03-mon:Long metcon';

// why: a lint-clean work change to the Wed tempo that shows in its block and in the week view (Total), on lines no signed coach fix covers; a fix in team/evo5/app-text.json rewrites the Main line, so editing its source breaks generation by design
export function lengthenTempo(sb: Sandbox): void {
	sb.edit(week3, 'total 3.25 mi.', 'total 3.5 mi.');
	sb.edit(week3, 'Warmup: 0.75 mi easy', 'Warmup: 1 mi easy');
}
