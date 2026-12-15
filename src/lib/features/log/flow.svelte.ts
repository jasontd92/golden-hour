import type { LogRecord, RoundTimes, RunLog, SessionRecord, SessionScore } from '#lib/domain/log.ts';
import type { PlanSession, SessionId } from '#lib/domain/plan.ts';
import { newLogEntry, newSessionLog } from './entry.ts';
import { wallClock, type Rest } from './rest.ts';
import { asksForRun, emptyStationTexts, readStationRep, readStationReps, stationGrid, stationTexts, type StationGrid, durationText, readDistance, readDuration, hasCap, readRun, readScore, readSplit, readSplits, scoredPrescriptions, scoreText, splitsFor, splitsText, type ScoredPrescription } from './session-step.ts';
import { canSkip, loggedAt, logSteps, nextLabel, passedOver, type LogStep } from './steps.ts';
import type { LogStore } from './store.ts';

export interface FlowDeps {
	store: () => Promise<LogStore>;
	deviceId: () => string;
	recallRest: () => Rest | undefined;
	keepRest: (rest: Rest | undefined) => void;
	saved: () => void;
	now?: () => Date;
	// why: the round times tapped on the timer, read when the session is saved
	roundTimes?: () => RoundTimes | undefined;
}

const emptyBar = 45;
const loadStep = 5;

export const sessionStepLabel = 'Session';

export class LogFlow {
	index = $state(0);
	reps = $state(0);
	load = $state<number | undefined>();
	rpe = $state<number | undefined>();
	note = $state('');
	saved = $state<LogRecord | undefined>();
	restEndsAt = $state<number | undefined>();
	sessionRpe = $state<number | undefined>();
	score = $state('');
	distance = $state('');
	duration = $state('');
	splits = $state<string[]>([]);
	stationTexts = $state<string[][]>([]);
	savedSession = $state<SessionRecord | undefined>();
	ready = $state(false);
	readonly sessionDate: string;
	readonly #sessionId: SessionId;
	readonly steps: readonly LogStep[];
	readonly #scored: ScoredPrescription | undefined;
	readonly #canCap: boolean;
	readonly #others: ScoredPrescription[];
	readonly #othersCap: boolean[];
	otherScoreTexts = $state<string[]>([]);
	othersCapped = $state<boolean[]>([]);
	readonly asksForRun: boolean;
	readonly splitLabels: string[];
	readonly stations: StationGrid | undefined;
	capped = $state(false);
	readonly #deps: FlowDeps;
	#busy = false;
	#existing: SessionRecord | undefined;

	constructor(session: PlanSession, deps: FlowDeps) {
		this.sessionDate = session.date;
		this.#sessionId = session.id;
		this.steps = logSteps(session);
		const [first, ...others] = scoredPrescriptions(session);
		this.#scored = first;
		this.#canCap = first !== undefined && hasCap(session, first);
		this.#others = others;
		this.#othersCap = others.map((scored) => hasCap(session, scored));
		this.otherScoreTexts = others.map(() => '');
		this.othersCapped = others.map(() => false);
		this.asksForRun = asksForRun(session);
		this.splitLabels = splitsFor(session);
		this.splits = this.splitLabels.map(() => '');
		this.stations = stationGrid(session);
		this.stationTexts = emptyStationTexts(this.stations);
		this.#deps = deps;
		this.#show(0);
	}

	get step(): LogStep | undefined {
		return this.steps[this.index];
	}

	get onSession(): boolean {
		return this.index === this.steps.length;
	}

	get next(): string | undefined {
		if (this.onSession) return undefined;
		return nextLabel(this.steps, this.index) ?? sessionStepLabel;
	}

	// why: a for-time workout that hits its cap is scored in reps done by the cap, not a time
	get scored(): ScoredPrescription | undefined {
		const base = this.#scored;
		return base && this.capped && base.type === 'time' ? { ...base, type: 'reps' } : base;
	}

	get canCap(): boolean {
		return this.#scored?.type === 'time' && this.#canCap;
	}

	// why: each further scored test is capped on its own, like the first
	get others(): ScoredPrescription[] {
		return this.#others.map((scored, i) => (this.othersCapped[i] && scored.type === 'time' ? { ...scored, type: 'reps' } : scored));
	}

	canCapOther(index: number): boolean {
		return this.#others[index]?.type === 'time' && this.#othersCap[index] === true;
	}

	toggleOtherCap(index: number): void {
		if (!this.canCapOther(index)) return;
		this.othersCapped[index] = !this.othersCapped[index];
		this.otherScoreTexts[index] = '';
	}

	otherScoreInvalid(index: number): boolean {
		const scored = this.others[index];
		return scored !== undefined && readScore(this.otherScoreTexts[index] ?? '', scored) === 'invalid';
	}

	get otherScoresInvalid(): boolean {
		return this.others.some((_, i) => this.otherScoreInvalid(i));
	}

	#otherScores(): SessionScore[] {
		return this.others.flatMap((scored, i) => {
			const score = readScore(this.otherScoreTexts[i] ?? '', scored);
			return score && score !== 'invalid' ? [score] : [];
		});
	}

	toggleCap(): void {
		if (!this.canCap) return;
		this.capped = !this.capped;
		this.score = '';
	}

	get scoreInvalid(): boolean {
		return this.scored !== undefined && readScore(this.score, this.scored) === 'invalid';
	}

	get run(): RunLog | undefined | 'invalid' {
		return this.asksForRun ? readRun(this.distance, this.duration) : undefined;
	}

	get distanceInvalid(): boolean {
		return this.asksForRun && readDistance(this.distance) === 'invalid';
	}

	splitInvalid(index: number): boolean {
		return readSplit(this.splits[index] ?? '') === 'invalid';
	}

	stationInvalid(round: number, station: number): boolean {
		return readStationRep(this.stationTexts[round]?.[station] ?? '') === 'invalid';
	}

	get stationsInvalid(): boolean {
		return this.stations !== undefined && readStationReps(this.stationTexts, this.stations) === 'invalid';
	}

	get splitsInvalid(): boolean {
		return readSplits(this.splits) === 'invalid';
	}

	get durationInvalid(): boolean {
		return this.asksForRun && readDuration(this.duration) === 'invalid';
	}

	#now = () => (this.#deps.now ?? wallClock)();

	#show(index: number, saved?: LogRecord, restEndsAt?: number): void {
		this.index = index;
		this.saved = saved;
		this.restEndsAt = restEndsAt;
		this.reps = saved?.reps ?? this.steps[index]?.reps ?? 0;
		this.load = saved?.load;
		this.rpe = saved?.rpe;
		this.note = saved?.note ?? '';
		this.savedSession = undefined;
		this.sessionRpe = undefined;
		this.capped = false;
		this.score = '';
		this.otherScoreTexts = this.#others.map(() => '');
		this.othersCapped = this.#others.map(() => false);
		this.distance = '';
		this.duration = '';
		this.splits = this.splitLabels.map(() => '');
		this.stationTexts = emptyStationTexts(this.stations);
	}

	#showSession(existing = this.#existing): void {
		this.#show(this.steps.length);
		this.savedSession = existing?.deletedAt ? undefined : existing;
		this.sessionRpe = existing?.rpe;
		this.capped = existing?.score?.type === 'reps';
		this.score = existing?.score ? scoreText(existing.score) : '';
		this.othersCapped = this.#others.map((scored) => existing?.otherScores?.some((o) => o.blockIndex === scored.blockIndex && o.prescriptionIndex === scored.prescriptionIndex && o.type === 'reps') ?? false);
		this.otherScoreTexts = this.#others.map((scored) => {
			const found = existing?.otherScores?.find((o) => o.blockIndex === scored.blockIndex && o.prescriptionIndex === scored.prescriptionIndex);
			return found ? scoreText(found) : '';
		});
		this.distance = existing?.run?.distanceMi === undefined ? '' : String(existing.run.distanceMi);
		this.duration = existing?.run?.seconds === undefined ? '' : durationText(existing.run.seconds);
		this.splits = this.splitLabels.map((_, i) => (existing?.splits ? (splitsText(existing.splits)[i] ?? '') : ''));
		this.stationTexts = stationTexts(this.stations, existing?.stationReps);
		this.note = existing?.note ?? '';
	}

	async resume(): Promise<void> {
		const store = await this.#deps.store();
		const records = (await store.entries()).filter((r) => r.sessionDate === this.sessionDate);
		this.#existing = await store.sessionOn(this.sessionDate);
		const sessionLog = this.#existing?.deletedAt ? undefined : this.#existing;
		const logged = loggedAt(this.steps, records);
		const skipped = passedOver(this.steps, logged);
		const firstOpen = logged.findIndex((record, i) => !record && !skipped[i]);
		const lastIndex = (firstOpen === -1 ? this.steps.length : firstOpen) - 1;
		const last = logged[lastIndex];
		const rest = this.#deps.recallRest();
		const resting = last && rest?.entryId === last.id ? rest.endsAt : undefined;
		if (last && resting !== undefined && !sessionLog) this.#show(lastIndex, last, resting);
		else if (firstOpen === -1 || sessionLog) this.#showSession();
		else this.#show(Math.max(0, firstOpen));
		this.ready = true;
	}

	get shownLoad(): number | undefined {
		return this.step?.enterLoad ? this.load : (this.load ?? this.step?.load);
	}

	get loadChanged(): boolean {
		const step = this.step;
		return step !== undefined && !step.enterLoad && this.load !== undefined && this.load !== step.load;
	}

	lighter(): void {
		if (this.load === undefined && !this.step?.enterLoad) this.load = this.step?.load;
		if (this.load === undefined) return;
		if (this.load > emptyBar) this.load -= loadStep;
		else if (this.step?.enterLoad) this.load = undefined;
	}

	heavier(): void {
		const from = this.load ?? (this.step?.enterLoad ? undefined : this.step?.load);
		this.load = from === undefined ? emptyBar : from + loadStep;
	}

	get loadMissing(): boolean {
		return this.step?.enterLoad === true && !(this.load !== undefined && this.load > 0);
	}

	skip(): void {
		if (this.#busy || !this.step || !canSkip(this.step) || this.saved) return;
		this.#deps.keepRest(undefined);
		this.#next();
	}

	finishEarly(): void {
		if (!this.#busy) this.#showSession();
	}

	less(): void {
		this.reps = Math.max(0, this.reps - 1);
	}

	more(): void {
		this.reps += 1;
	}

	async #guarded(work: () => Promise<void>): Promise<void> {
		if (this.#busy) return;
		this.#busy = true;
		try {
			await work();
		} finally {
			this.#busy = false;
		}
	}

	async done(): Promise<void> {
		if (this.onSession) return this.#doneSession();
		const step = this.step;
		const load = this.shownLoad;
		if (!step || this.saved || this.loadMissing) return;
		await this.#guarded(async () => {
			const note = this.note.trim();
			const entry = newLogEntry(
				{
					sessionId: this.#sessionId,
					sessionDate: this.sessionDate,
					blockIndex: step.blockIndex,
					prescriptionIndex: step.prescriptionIndex,
					setIndex: step.setIndex,
					movement: step.movement,
					reps: this.reps,
					...(load === undefined ? {} : { load }),
					...(this.rpe === undefined ? {} : { rpe: this.rpe }),
					...(note ? { note } : {})
				},
				this.#deps.deviceId(),
				this.#now()
			);
			const record = await (await this.#deps.store()).save(entry);
			// why: with no prescribed rest the timer counts up from the set, never a made-up countdown
			const endsAt = step.noRest ? undefined : Date.parse(record.loggedAt) + (step.restSeconds ?? 0) * 1000;
			this.#deps.keepRest(endsAt === undefined ? undefined : { sessionDate: this.sessionDate, entryId: record.id, endsAt });
			this.saved = record;
			this.restEndsAt = endsAt;
			this.#deps.saved();
		});
	}

	async #doneSession(): Promise<void> {
		const score = this.scored ? readScore(this.score, this.scored) : undefined;
		const rpe = this.sessionRpe;
		const run = this.run;
		const splits = this.splitLabels.length > 0 ? readSplits(this.splits) : undefined;
		const stationReps = this.stations ? readStationReps(this.stationTexts, this.stations) : undefined;
		if (this.savedSession || score === 'invalid' || run === 'invalid' || splits === 'invalid' || stationReps === 'invalid' || this.otherScoresInvalid || rpe === undefined) return;
		const otherScores = this.#otherScores();
		const roundTimes = this.#deps.roundTimes?.();
		await this.#guarded(async () => {
			const note = this.note.trim();
			const sessionLog = newSessionLog(
				{
					sessionId: this.#sessionId,
					sessionDate: this.sessionDate,
					rpe,
					...(score ? { score } : {}),
					...(otherScores.length > 0 ? { otherScores } : {}),
					...(run ? { run } : {}),
					...(splits ? { splits } : {}),
					...(roundTimes ? { roundTimes } : {}),
					...(stationReps ? { stationReps } : {}),
					...(note ? { note } : {})
				},
				this.#deps.deviceId(),
				this.#now()
			);
			this.savedSession = this.#existing = await (await this.#deps.store()).saveSession(sessionLog);
			this.#deps.keepRest(undefined);
			this.#deps.saved();
		});
	}

	// why: a saved session stays open to a note, so marking it done never locks the athlete out of saying how it went
	async saveNote(): Promise<void> {
		const saved = this.savedSession;
		if (!saved) return;
		const note = this.note.trim();
		if (note === (saved.note ?? '')) return;
		await this.#guarded(async () => {
			const { revision: _, deletedAt: __, note: ___, ...log } = saved;
			this.savedSession = this.#existing = await (await this.#deps.store()).saveSession({ ...log, ...(note ? { note } : {}) });
			this.#deps.saved();
		});
	}

	async undo(): Promise<void> {
		const saved = this.savedSession ?? this.saved;
		if (!saved) return;
		await this.#guarded(async () => {
			await (await this.#deps.store()).undo(saved.id, this.#now());
			this.#deps.keepRest(undefined);
			this.saved = undefined;
			this.savedSession = undefined;
			this.restEndsAt = undefined;
			this.#deps.saved();
		});
	}

	advance(): void {
		if (!this.saved || this.onSession) return;
		this.#deps.keepRest(undefined);
		this.#next();
	}

	#next(): void {
		if (this.index + 1 === this.steps.length) this.#showSession();
		else this.#show(this.index + 1);
	}
}
