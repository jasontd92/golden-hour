import { coachNames, coaches, type Coach } from '#lib/domain/plan.ts';
import { readAnswer, readRulings, type Answer } from './coach/answers.ts';
import { planProblems, readabilityWarnings } from './coach/lint.ts';
import { route, type Asked } from './coach/route.ts';
import { makeShown, openRound, packet, roundDir, wakeOrder, writePackets, writeShown, type Shown } from './coach/rounds.ts';
import { readSettings } from './coach/settings.ts';
import { settleUnit, type Outcome } from './coach/settle.ts';
import { goneUnits, hashOf, readSignatures, sign, unsignedBy, writeSignatures, type Signatures } from './coach/signatures.ts';
import { planUnits, type Unit } from './coach/units.ts';
import { generatePlan } from './plan-sessions.ts';
import { readInputs } from './plan-generate.ts';

const help = `pnpm coach <command>: coaches sign the exact app text, once.

  status              what is unsigned or deferred, and which coach owns it
  show <coach>        that coach's text as the app shows it now, unsigned lines marked
  lint                rote checks: run sums, minutes, hard days, leg isolation, long-run growth; readability warnings
  open <round> [--all]  batch every unsigned change into one round: one packet per coach, wake order printed;
                      --all also puts each owner's signed text in their packet, for a full rewrite pass
  settle              read the answers on disk, sign what matches, list what is still open
  close [--carry]     end the round; refuses while anything is unsigned unless --carry
  check               CI: fails if any app text is unsigned (this is the freeze)
  defer <unit> <coach> <reason>   record an explicit unsigned exception; check reports it
  inputs              app text that differs because of entered results (signed with the frozen inputs)

To change signed text after the freeze: edit the source, run plan:generate, then open a round. check fails until it is signed.`;

const fail = (message: string): never => {
	console.error(message);
	process.exit(1);
};

const load = () => {
	const settings = readSettings();
	const signatures = readSignatures() ?? fail('team/evo5/signatures.json is missing');
	const units = planUnits(signatures.inputs, settings);
	return { settings, signatures, units };
};

const today = () => new Date().toISOString().slice(0, 10);

function pending(signatures: Signatures, units: readonly Unit[]) {
	const unsigned = unsignedBy(signatures, units);
	const deferred = unsigned.filter(({ unit, coach }) => signatures.deferred[unit.id]?.[coach]?.hash === hashOf(unit.text));
	return { unsigned: unsigned.filter((u) => !deferred.includes(u)), deferred };
}

function status(): void {
	const { signatures, units } = load();
	const { unsigned, deferred } = pending(signatures, units);
	const signed = units.flatMap((u) => u.owners).length - unsigned.length - deferred.length;
	console.log(`${signed} signed, ${unsigned.length} unsigned, ${deferred.length} deferred`);
	for (const coach of coaches) {
		const mine = unsigned.filter((u) => u.coach === coach);
		if (mine.length > 0) console.log(`${coachNames[coach]}: ${mine.map((u) => u.unit.id).join(', ')}`);
	}
	for (const { unit, coach } of deferred) console.log(`deferred ${unit.id} (${coachNames[coach]}): ${signatures.deferred[unit.id]?.[coach]?.reason}`);
	const round = openRound();
	if (round) console.log(`round ${round.round} is open: pnpm coach settle`);
}

function show(coach: Coach): void {
	const { settings, signatures, units } = load();
	const mine = units.filter((u) => u.owners.includes(coach));
	const asked = route(unsignedBy(signatures, mine).filter((u) => u.coach === coach), settings);
	const ids = new Set(asked.map((a) => a.unit.id));
	const preview: Shown = makeShown('preview', [
		...asked,
		...mine.filter((u) => !ids.has(u.id)).map((unit) => ({ unit, change: 'words' as const, before: unit.text, coaches: { [coach]: 'yours' } }))
	]);
	console.log(packet(preview, coach, settings));
}

function lint(): number {
	const plan = generatePlan(readInputs());
	const problems = planProblems(plan);
	for (const p of problems) console.error(p);
	const warnings = readabilityWarnings(plan);
	for (const w of warnings) console.log(`warning: ${w}`);
	console.log(`lint: ${problems.length} problems, ${warnings.length} readability warnings`);
	return problems.length;
}

function withEverything(asked: Asked[], units: readonly Unit[]): Asked[] {
	const byId = new Map(asked.map((a) => [a.unit.id, a]));
	for (const unit of units) {
		const entry = byId.get(unit.id) ?? { unit, change: 'words' as const, before: unit.text, coaches: {} };
		for (const owner of unit.owners) entry.coaches[owner] ??= 'yours';
		byId.set(unit.id, entry);
	}
	return [...byId.values()];
}

function open(name: string, all: boolean): void {
	if (!/^[a-z0-9-]+$/.test(name)) fail('round names are lower-case letters, digits and dashes');
	const current = openRound();
	if (current) fail(`round ${current.round} is still open: settle and close it first`);
	if (lint() > 0) fail('fix the lint problems before coaches read the text');
	const { settings, signatures, units } = load();
	const routed = route(unsignedBy(signatures, units), settings);
	if (routed.length === 0 && !all) fail('nothing is unsigned; no round needed');
	const asked = all ? withEverything(routed, units) : routed;
	const shown = makeShown(name, asked);
	writeShown(shown);
	writePackets(shown, settings);
	const order = wakeOrder(shown, settings);
	console.log(`round ${name}: ${asked.length} units, packets in ${roundDir(name)}/`);
	console.log(`wake at most three at a time, ${coachNames[settings.judge]} last: ${order.map((c) => coachNames[c]).join(', ')}`);
}

const roundOrFail = () => openRound() ?? fail('no round is open');

function settle(): Outcome[] {
	const shown = roundOrFail();
	const { settings, signatures, units } = load();
	const dir = roundDir(shown.round);
	const reads = coaches.map((c) => [c, readAnswer(dir, c, shown)] as const);
	const rulings = readRulings(dir, shown);
	for (const p of [...reads.flatMap(([, r]) => r.problems), ...rulings.problems]) console.error(`not read: ${p}`);
	const answers: Partial<Record<Coach, Answer>> = Object.fromEntries(reads.flatMap(([c, r]) => (r.value ? [[c, r.value]] : [])));
	const byId = new Map(units.map((u) => [u.id, u]));
	const outcomes = Object.entries(shown.units).map(([id, unit]) =>
		settleUnit(id, unit, byId.get(id), answers, rulings.value?.find((r) => r.unit === id), settings)
	);
	for (const outcome of outcomes) {
		const unit = byId.get(outcome.unit);
		if (!unit) continue;
		for (const coach of outcome.signed) sign(signatures, unit, coach, outcome.ruled ? `${shown.round} (ruled)` : shown.round);
	}
	writeSignatures(signatures);
	report(outcomes);
	return outcomes;
}

function report(outcomes: readonly Outcome[]): void {
	const signed = outcomes.filter((o) => o.signed.length > 0);
	console.log(`${signed.length} of ${outcomes.length} units signed`);
	for (const o of outcomes.filter((o) => o.signed.length === 0)) {
		const why = [
			...(o.waiting.length > 0 ? [`waiting on ${o.waiting.map((c) => coachNames[c]).join(', ')}`] : []),
			...o.open,
			...(o.dispute ? [`dispute for the judge:\n${o.dispute.positions.map((p) => `  ${coachNames[p.coach]}: ${p.says}`).join('\n')}`] : []),
			...o.confirm.map((c) => `${coachNames[c.coach]} to confirm the fixed text (hash ${c.hash}):\n  ${c.lines.join('\n  ')}`)
		];
		console.log(`- ${o.unit}: ${why.join('\n  ')}`);
	}
}

function close(carry: boolean): void {
	const shown = roundOrFail();
	const { signatures, units } = load();
	const left = pending(signatures, units).unsigned.filter((u) => shown.units[u.unit.id]);
	if (left.length > 0 && !carry) fail(`${left.length} units in this round are unsigned; settle, or close --carry to put them in the next round`);
	writeShown({ ...shown, closed: true });
	console.log(`round ${shown.round} closed${left.length > 0 ? `; ${left.length} carried to the next round` : ''}`);
}

function check(): void {
	const { signatures, units } = load();
	const { unsigned, deferred } = pending(signatures, units);
	const gone = goneUnits(signatures, units);
	for (const { unit, coach } of unsigned) console.error(`${unit.id}: not signed by ${coachNames[coach]} at this text`);
	for (const id of gone) console.error(`${id}: signed, but no longer in the plan; remove it from team/evo5/signatures.json`);
	if (unsigned.length + gone.length > 0) {
		console.error('App text changed without a sign-off. Open a round: pnpm coach open <name>');
		process.exitCode = 1;
		return;
	}
	console.log(`coach check: every unit signed (${deferred.length} deferred)`);
}

function defer(id: string, coach: Coach, reason: string): void {
	const { signatures, units } = load();
	const unit = units.find((u) => u.id === id) ?? fail(`no unit ${id}`);
	if (!unit.owners.includes(coach)) fail(`${coachNames[coach]} does not own ${id}`);
	(signatures.deferred[id] ??= {})[coach] = { hash: hashOf(unit.text), reason, on: today() };
	writeSignatures(signatures);
	console.log(`${id}: deferred for ${coachNames[coach]}`);
}

function inputs(): void {
	const settings = readSettings();
	const signatures = readSignatures() ?? fail('team/evo5/signatures.json is missing');
	const frozen = new Map(planUnits(signatures.inputs, settings).map((u) => [u.id, u.text]));
	const live = planUnits(readInputs(), settings).filter((u) => frozen.get(u.id) !== u.text);
	for (const unit of live) console.log(`${unit.id} (${unit.owners.map((c) => coachNames[c]).join(', ')}) changes with the results entered`);
	console.log(`${live.length} units read differently with the results entered. Signed text uses the inputs frozen in signatures.json; entering results never un-signs anything.`);
}

const isCoach = (value: string | undefined): value is Coach => coaches.some((c) => c === value);
const coachArg = (value: string | undefined): Coach => (isCoach(value) ? value : fail(`coach is one of ${coaches.join(', ')}`));

const [command, ...args] = process.argv.slice(2);
switch (command) {
	case 'status':
		status();
		break;
	case 'show':
		show(coachArg(args[0]));
		break;
	case 'lint':
		if (lint() > 0) process.exitCode = 1;
		break;
	case 'open':
		open(args[0] ?? fail('pnpm coach open <round> [--all]'), args.includes('--all'));
		break;
	case 'settle':
		settle();
		break;
	case 'close':
		close(args.includes('--carry'));
		break;
	case 'check':
		check();
		break;
	case 'defer':
		defer(args[0] ?? fail('pnpm coach defer <unit> <coach> <reason>'), coachArg(args[1]), args.slice(2).join(' ') || fail('give a reason'));
		break;
	case 'inputs':
		inputs();
		break;
	case undefined:
	case 'help':
		console.log(help);
		break;
	default:
		console.error(help);
		process.exitCode = 1;
}
