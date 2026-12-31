import { maxSplitSeconds, type LogRecord, type RoundTimes, type RunLog, type SessionRecord, type SessionScore } from '#lib/domain/log.ts';
import { clock, holdPhases, intervalSplits, leadSeconds, timerAt, timerPhases, type Phase, type TimerRun } from '#lib/domain/interval-timer.ts';
import { maxHoldSeconds, type PlanSession, type SessionId } from '#lib/domain/plan.ts';
import { newLogEntry, newSessionLog } from './entry.ts';
import { pieceLabel, sessionPieces, type Draft, type Piece, type PieceProgress, type TimedPiece } from './pieces.ts';
import { wallClock, type Rest } from './rest.ts';
import { asksForRun, emptyStationTexts, intervalSets, intervalTexts, readIntervalTimes, type IntervalSet, readStationRep, readStationReps, stationGrid, stationTexts, type StationGrid, durationText, readDistance, readDuration, hasCap, readRun, readScore, readSplit, readSplits, scoredPrescriptions, scoreText, splitsFor, splitsText, type ScoredPrescription } from './session-step.ts';
import { canSkip, holdFollows, loggedAt, logSteps, nextLabel, passedOver, type LogStep } from './steps.ts';
import type { Amendment, LogStore } from './store.ts';

export interface FlowDeps {
	store: () => Promise<LogStore>;
	deviceId: () => string;
	recallRest: () => Rest | undefined;
	keepRest: (rest: Rest | undefined) => void;
	saved: () => void;
	now?: () => Date;
	// why: the round times tapped on the timer, read when the session is saved
	roundTimes?: () => RoundTimes | undefined;
	recallPieces?: () => PieceProgress | undefined;
	keepPieces?: (progress: PieceProgress) => void;
	timerRun?: (piece: TimedPiece) => TimerRun | undefined;
	keepTimerRun?: (piece: TimedPiece, run: TimerRun | undefined) => void;
	// why: a past day fixes the record; it is not trained again
	past?: boolean;
}

const emptyBar = 45;
const loadStep = 5;

const capFill = 'cap ';

export type PieceResult = { kind: 'score' } | { kind: 'otherScore'; index: number } | { kind: 'run' } | { kind: 'stations' } | { kind: 'intervals'; index: number };

const isAt = (at: { blockIndex: number; prescriptionIndex: number } | undefined, piece: TimedPiece) => at?.blockIndex === piece.blockIndex && at.prescriptionIndex === piece.prescriptionIndex;

export const sessionStepLabel = 'Session';

export class LogFlow {
	index = $state(0);
	reps = $state(0);
	seconds = $state(0);
	holdRun = $state<TimerRun | undefined>();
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
	intervalTexts = $state<string[][]>([]);
	savedSession = $state<SessionRecord | undefined>();
	ready = $state(false);
	readonly sessionDate: string;
	readonly #sessionId: SessionId;
	readonly steps: readonly LogStep[];
	readonly pieces: readonly Piece[];
	#passed = $state(0);
	// why: a block marked done on Today is already recorded, so moving on goes past it; stopping there would save its sets twice
	#recorded = $state.raw<readonly boolean[]>([]);
	#setsEnded = false;
	#reached: number | undefined;
	// why: what the timers last put in each field, so a value the athlete typed over it is told apart from it
	#fills: Record<string, string> = {};
	setupEndsAt = $state<number | undefined>();
	entering = $state(false);
	#keptDraft = '';
	#corrects: string | undefined;
	readonly #scored: ScoredPrescription | undefined;
	readonly #canCap: boolean;
	readonly #others: ScoredPrescription[];
	readonly #othersCap: boolean[];
	otherScoreTexts = $state<string[]>([]);
	othersCapped = $state<boolean[]>([]);
	readonly asksForRun: boolean;
	readonly splitLabels: string[];
	readonly stations: StationGrid | undefined;
	readonly intervals: IntervalSet[];
	capped = $state(false);
	readonly #deps: FlowDeps;
	#busy = false;
	#noteUnsent = false;
	#existing: SessionRecord | undefined;

	constructor(session: PlanSession, deps: FlowDeps) {
		this.sessionDate = session.date;
		this.#sessionId = session.id;
		this.steps = logSteps(session);
		this.pieces = sessionPieces(session, this.steps, deps.past);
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
		this.intervals = intervalSets(session);
		this.intervalTexts = intervalTexts(this.intervals);
		this.#deps = deps;
		this.#show(0);
	}

	get step(): LogStep | undefined {
		return this.steps[this.index];
	}

	get onSession(): boolean {
		return this.index === this.steps.length;
	}

	// why: the setup or timed piece the plan puts before the current set (or, after the last set, before the session step)
	get piece(): Piece | undefined {
		return this.savedSession ? undefined : this.#pieceBefore(this.#passed, this.index);
	}

	get lastPiece(): boolean {
		return this.piece !== undefined && this.onSession && this.#passed === this.pieces.length - 1;
	}

	// why: the session step follows the last piece and asks for its result; every other piece is followed by more work, so it asks for its own
	get result(): PieceResult | undefined {
		const { piece } = this;
		if (piece?.kind !== 'timed' || this.lastPiece) return undefined;
		if (isAt(this.#scored, piece)) return { kind: 'score' };
		const index = this.#others.findIndex((scored) => isAt(scored, piece));
		if (index !== -1) return { kind: 'otherScore', index };
		if (isAt(this.stations, piece)) return { kind: 'stations' };
		const interval = this.intervals.findIndex((set) => isAt(set, piece));
		if (interval !== -1) return { kind: 'intervals', index: interval };
		// why: a session keeps one distance and duration for all its steady work, so they are asked for after the last of it
		const steady = this.pieces.findLast((p) => p.kind === 'timed' && p.prescription.kind === 'steady');
		return this.asksForRun && piece === steady ? { kind: 'run' } : undefined;
	}

	get #resultTyped(): boolean {
		const { result } = this;
		switch (result?.kind) {
			case 'score':
				return this.score !== '' || this.capped;
			case 'otherScore':
				return (this.otherScoreTexts[result.index] ?? '') !== '' || this.othersCapped[result.index] === true;
			case 'run':
				return this.distance !== '' || this.duration !== '';
			case 'stations':
				return this.stationTexts.flat().some((text) => text !== '');
			case 'intervals':
				return this.intervalTexts[result.index]?.some((text) => text !== '') ?? false;
			case undefined:
				return false;
		}
	}

	enterResult(): void {
		if (!this.result) return;
		this.#leaveTimer();
		this.entering = true;
		this.readTimers();
	}

	backToTimer(): void {
		this.readTimers();
		this.entering = false;
	}

	// why: the timer that can be opened again beside the score is the scored piece's, or else the last one done
	get timedBehind(): TimedPiece | undefined {
		const behind = this.pieces.slice(0, this.#passed).filter((piece) => piece.kind === 'timed');
		return behind.find((piece) => piece.blockIndex === this.#scored?.blockIndex && piece.prescriptionIndex === this.#scored.prescriptionIndex) ?? behind.at(-1);
	}

	get next(): string | undefined {
		if (this.piece) {
			const after = this.#pieceBefore(this.#passed + 1, this.index);
			return after ? pieceLabel(after) : (nextLabel(this.steps, -1, this.index) ?? sessionStepLabel);
		}
		if (this.onSession) return undefined;
		const piece = this.#pieceBefore(this.#passed, this.#following);
		return piece ? pieceLabel(piece) : (nextLabel(this.steps, this.index, this.#following) ?? sessionStepLabel);
	}

	get #following(): number {
		const open = this.steps.findIndex((_, i) => i > this.index && !this.#recorded[i]);
		return open === -1 ? this.steps.length : open;
	}

	get setNext(): boolean {
		return this.#following < this.steps.length && !this.#pieceBefore(this.#passed, this.#following);
	}

	get waitsForStart(): boolean {
		return this.setNext && this.steps[this.#following]?.hold !== undefined && this.#deps.past !== true;
	}

	#pieceBefore(at: number, stepIndex: number): Piece | undefined {
		const piece = this.pieces[at];
		return piece && piece.before <= stepIndex ? piece : undefined;
	}

	get #draft(): Draft {
		return {
			score: this.score,
			capped: this.capped,
			others: [...this.otherScoreTexts],
			othersCapped: [...this.othersCapped],
			distance: this.distance,
			duration: this.duration,
			splits: [...this.splits],
			stations: this.stationTexts.map((round) => [...round]),
			intervals: this.intervalTexts.map((times) => [...times])
		};
	}

	// why: the plan can be rewritten between two openings, so a draft fills the fields the session has now
	#restoreDraft(draft: Draft): void {
		this.score = draft.score;
		this.capped = draft.capped && this.canCap;
		this.otherScoreTexts = this.#others.map((_, i) => draft.others[i] ?? '');
		this.othersCapped = this.#others.map((_, i) => draft.othersCapped[i] === true && this.canCapOther(i));
		this.distance = draft.distance;
		this.duration = draft.duration;
		this.splits = this.splitLabels.map((_, i) => draft.splits[i] ?? '');
		this.stationTexts = emptyStationTexts(this.stations).map((round, r) => round.map((_, i) => draft.stations[r]?.[i] ?? ''));
		this.intervalTexts = this.intervals.map((set, s) => Array.from({ length: set.rounds }, (_, r) => draft.intervals[s]?.[r] ?? ''));
	}

	// why: storage holds one day's progress, so a day only opened to be read must not replace the day being trained
	keepDraft(): void {
		const draft = JSON.stringify(this.#draft);
		if (this.ready && !this.savedSession && draft !== this.#keptDraft) this.#keepPieces();
	}

	#keepPieces(): void {
		const { setupEndsAt } = this;
		const draft = this.#draft;
		this.#keptDraft = JSON.stringify(draft);
		this.#deps.keepPieces?.({ sessionDate: this.sessionDate, passed: this.#passed, ...(this.#reached === undefined ? {} : { reached: this.#reached }), fills: this.#fills, draft, ...(this.#corrects === undefined ? {} : { corrects: this.#corrects }), ...(setupEndsAt === undefined ? {} : { setupEndsAt }), ...(this.#setsEnded ? { setsEnded: true } : {}) });
	}

	// why: a setup counts down from the moment the work before it ends; one that opens the session has nothing to count from
	#arrive(): void {
		const piece = this.piece;
		// why: ending the sets early passes over none of them, so reopening can still go back to the open one
		if (!this.#setsEnded) this.#reached = this.index;
		this.setupEndsAt = piece?.kind === 'setup' ? this.#now().getTime() + piece.minutes * 60_000 : undefined;
		this.#keepPieces();
	}

	// why: leaving a steady effort ends it there, so the time done is kept and no clock runs on behind the athlete
	#leaveTimer(): void {
		const piece = this.piece;
		if (piece?.kind !== 'timed' || piece.prescription.kind !== 'steady') return;
		const run = this.#deps.timerRun?.(piece);
		if (!run) return;
		const now = this.#now().getTime();
		const at = timerAt(timerPhases(piece.prescription), run, now);
		if (!at.finished) this.#deps.keepTimerRun?.(piece, at.index === -1 ? undefined : { ...run, marks: [...run.marks, now] });
	}

	passPiece(): void {
		if (!this.piece) return;
		this.#leaveTimer();
		this.entering = false;
		this.#passed += 1;
		this.readTimers();
		this.#arrive();
	}

	// why: the saved clocks are the one record of what was timed; the fields follow them, except where the athlete typed something else
	readTimers(): void {
		if (this.savedSession || !(this.entering || (this.onSession && !this.piece))) return;
		for (const piece of this.pieces.slice(0, this.entering ? this.#passed + 1 : undefined)) {
			if (piece.kind !== 'timed') continue;
			this.#fillScore(piece);
			this.#fillIntervals(piece);
		}
		if (!this.asksForRun) return;
		const measured = this.#steadyText();
		if (!this.#mayFill('duration', this.duration, measured)) return;
		this.duration = measured;
		this.#keepFill('duration', measured);
	}

	// why: a blank field is open to a new time, but a time the athlete cleared does not come straight back
	#mayFill(field: string, shown: string, measured: string): boolean {
		const filled = this.#fills[field] ?? '';
		return measured !== filled && (shown === '' || shown === filled);
	}

	#keepFill(field: string, text: string): void {
		this.#fills[field] = text;
		if (this.ready) this.#keepPieces();
	}

	#finishedSeconds(piece: TimedPiece): number | undefined {
		const run = this.#deps.timerRun?.(piece);
		const at = run && timerAt(timerPhases(piece.prescription), run, this.#now().getTime());
		return at?.finished ? at.total : undefined;
	}

	#steadyText(): string {
		const seconds = this.pieces.reduce((sum, piece) => sum + (piece.kind === 'timed' && piece.prescription.kind === 'steady' ? (this.#finishedSeconds(piece) ?? 0) : 0), 0);
		return seconds > 0 ? durationText(seconds) : '';
	}

	#measuredScore(piece: TimedPiece): string {
		const p = piece.prescription;
		if (p.kind === 'amrap') return String(this.#deps.timerRun?.(piece)?.rounds?.length ?? '');
		const seconds = p.kind === 'forTime' ? this.#finishedSeconds(piece) : undefined;
		if (p.kind !== 'forTime' || seconds === undefined) return '';
		return p.timeCapMinutes !== undefined && seconds >= p.timeCapMinutes * 60 ? capFill : clock(seconds);
	}

	#fillScore(piece: TimedPiece): void {
		const first = isAt(this.#scored, piece);
		const i = this.#others.findIndex((scored) => isAt(scored, piece));
		if (!first && i === -1) return;
		const field = `${piece.blockIndex}:${piece.prescriptionIndex}`;
		const shown = first ? (this.capped ? capFill : '') + this.score : (this.othersCapped[i] ? capFill : '') + (this.otherScoreTexts[i] ?? '');
		const measured = this.#measuredScore(piece);
		if (!this.#mayFill(field, shown, measured)) return;
		const capped = measured === capFill;
		const text = capped ? '' : measured;
		if (first) {
			this.capped = capped;
			this.score = text;
		} else {
			this.othersCapped[i] = capped;
			this.otherScoreTexts[i] = text;
		}
		this.#keepFill(field, measured);
	}

	#fillIntervals(piece: TimedPiece): void {
		const i = this.intervals.findIndex((set) => isAt(set, piece));
		const texts = this.intervalTexts[i];
		if (!texts) return;
		const run = this.#deps.timerRun?.(piece);
		const splits = run ? intervalSplits(timerPhases(piece.prescription), run, this.#now().getTime()) : [];
		for (const [r, shown] of texts.entries()) {
			const field = `${piece.blockIndex}:${piece.prescriptionIndex}:${r}`;
			const split = splits[r] ?? 0;
			// why: a clock left running past what a field takes would hold Save on a time nobody typed
			const measured = split > 0 && split <= maxSplitSeconds ? durationText(split) : '';
			if (!this.#mayFill(field, shown, measured)) continue;
			texts[r] = measured;
			this.#keepFill(field, measured);
		}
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

	intervalInvalid(set: number, round: number): boolean {
		return readSplit(this.intervalTexts[set]?.[round] ?? '') === 'invalid';
	}

	get intervalsInvalid(): boolean {
		return readIntervalTimes(this.intervalTexts, this.intervals) === 'invalid';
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
		this.seconds = saved?.seconds ?? this.steps[index]?.hold?.seconds ?? 0;
		this.holdRun = undefined;
		this.load = saved?.load;
		this.rpe = saved?.rpe;
		this.note = saved?.note ?? '';
		this.savedSession = undefined;
		this.sessionRpe = undefined;
	}

	#showSession(existing = this.#existing): void {
		this.#show(this.steps.length);
		this.savedSession = existing?.deletedAt ? undefined : existing;
		this.note = existing?.note ?? '';
		if (!existing) return this.readTimers();
		this.sessionRpe = existing.rpe;
		this.capped = existing.score?.type === 'reps';
		this.score = existing.score ? scoreText(existing.score) : '';
		this.othersCapped = this.#others.map((scored) => existing.otherScores?.some((o) => o.blockIndex === scored.blockIndex && o.prescriptionIndex === scored.prescriptionIndex && o.type === 'reps') ?? false);
		this.otherScoreTexts = this.#others.map((scored) => {
			const found = existing.otherScores?.find((o) => o.blockIndex === scored.blockIndex && o.prescriptionIndex === scored.prescriptionIndex);
			return found ? scoreText(found) : '';
		});
		this.distance = existing.run?.distanceMi === undefined ? '' : String(existing.run.distanceMi);
		this.duration = existing.run?.seconds === undefined ? '' : durationText(existing.run.seconds);
		this.splits = this.splitLabels.map((_, i) => (existing.splits ? (splitsText(existing.splits)[i] ?? '') : ''));
		this.stationTexts = stationTexts(this.stations, existing.stationReps);
		this.intervalTexts = intervalTexts(this.intervals, existing.intervalTimes);
	}

	async resume(): Promise<void> {
		const store = await this.#deps.store();
		const records = (await store.entries()).filter((r) => r.sessionDate === this.sessionDate);
		this.#existing = await store.sessionOn(this.sessionDate);
		const sessionLog = this.#existing?.deletedAt ? undefined : this.#existing;
		const logged = loggedAt(this.steps, records);
		this.#recorded = logged.map((record) => record !== undefined);
		const kept = this.#deps.recallPieces?.();
		const progress = kept?.sessionDate === this.sessionDate ? kept : undefined;
		this.#reached = progress?.reached;
		const skipped = passedOver(this.steps, logged, this.#reached);
		const firstOpen = logged.findIndex((record, i) => !record && !skipped[i]);
		const lastLogged = logged.findLastIndex((record) => record !== undefined);
		// why: with the sets ended early, timed work started since then holds the athlete's place, also once it is done; before that, reopening goes back to the open set
		this.#setsEnded = progress?.setsEnded === true && this.pieces.some((piece) => piece.kind === 'timed' && piece.before > firstOpen && this.#deps.timerRun?.(piece) !== undefined);
		const reached = firstOpen === -1 || this.#setsEnded ? this.steps.length : firstOpen;
		// why: a set still open keeps the pieces after it ahead; with no place kept, a set logged after a piece puts the piece behind the athlete
		const behind = this.#reached === undefined ? this.pieces.filter((piece) => piece.before <= lastLogged).length : 0;
		const ahead = this.pieces.filter((piece) => piece.before <= reached).length;
		this.#passed = this.#existing ? this.pieces.length : Math.min(ahead, Math.max(behind, progress?.passed ?? 0));
		if (progress?.draft) this.#restoreDraft(progress.draft);
		// why: a fill says what a clock put in a field, so it means nothing when the field itself was not kept (an older build's progress)
		this.#fills = this.#existing || progress?.draft ? { ...progress?.fills } : {};
		this.setupEndsAt = this.#passed === progress?.passed ? progress?.setupEndsAt : undefined;
		const rest = this.#deps.recallRest();
		const restingAt = rest ? logged.findIndex((record) => record?.id === rest.entryId) : -1;
		const resting = firstOpen === -1 || restingAt < firstOpen ? logged[restingAt] : undefined;
		if (rest && resting && !sessionLog) this.#show(restingAt, resting, rest.endsAt);
		else if (reached === this.steps.length || sessionLog) this.#showSession();
		else this.#show(Math.max(0, firstOpen));
		this.#corrects = this.#existing?.deletedAt && progress?.corrects === this.#existing.id ? this.#existing.id : undefined;
		if (this.#corrects && progress?.draft) this.#restoreDraft(progress.draft);
		// why: a finished clock opens the fields itself, and a running one is what the athlete came back to
		this.entering = this.#resultTyped && this.piece?.kind === 'timed' && this.#deps.timerRun?.(this.piece) === undefined;
		this.#keptDraft = JSON.stringify(this.#draft);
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
		if (this.#busy || this.holdRun) return;
		void this.saveNote();
		this.#leaveTimer();
		this.#setsEnded = true;
		this.entering = false;
		if (this.piece) this.#passed = this.pieces.length;
		// why: ending the sets early still leaves the timed work, as a cut lift does not cut the metcon; its setup goes with the sets
		else while (this.pieces[this.#passed]?.kind === 'setup') this.#passed += 1;
		this.#deps.keepRest(undefined);
		this.#showSession();
		this.#arrive();
	}

	// why: what was held is known only after the hold, so its seconds and its effort are corrected on the set just saved, while the rest runs
	async amendHold(change: Pick<Amendment, 'rpe' | 'seconds'>): Promise<void> {
		const { saved } = this;
		if (!saved || !this.step?.hold || this.#busy) return;
		this.saved = { ...saved, ...change };
		await (await this.#deps.store()).amend(saved.id, change);
		this.#deps.saved();
	}

	async holdLonger(by: number): Promise<void> {
		const held = this.saved?.seconds;
		if (held !== undefined) await this.amendHold({ seconds: Math.min(maxHoldSeconds, Math.max(0, held + by)) });
	}

	less(): void {
		if (this.step?.hold) this.seconds = Math.max(0, this.seconds - 1);
		else this.reps = Math.max(0, this.reps - 1);
	}

	more(): void {
		if (this.step?.hold) this.seconds = Math.min(maxHoldSeconds, this.seconds + 1);
		else this.reps += 1;
	}

	get holdPhases(): Phase[] {
		const hold = this.step?.hold;
		return hold ? holdPhases(hold.seconds, hold.secondsTo) : [];
	}

	// why: a past day fixes the record, so its holds are typed, not timed
	get canTime(): boolean {
		return this.step?.hold !== undefined && !this.saved && this.#deps.past !== true;
	}

	startHold(): void {
		if (this.canTime && !this.holdRun) this.holdRun = { startedAt: this.#now().getTime(), marks: [] };
	}

	get holdFollows(): boolean {
		return this.saved !== undefined && this.#deps.past !== true && this.#following === this.index + 1 && holdFollows(this.steps, this.index);
	}

	// why: the end of the rest is the get-ready count, so the next hold's clock starts from it; a rest skipped or run over still leaves the full count to get into position
	followHold(restRanOut = false): boolean {
		const endsAt = this.restEndsAt;
		if (!this.holdFollows || endsAt === undefined || this.#busy) return false;
		const now = this.#now().getTime();
		const ready = endsAt - leadSeconds * 1000;
		this.advance();
		this.holdRun = { startedAt: restRanOut || endsAt > now ? Math.min(now, ready) : now, marks: [] };
		return true;
	}

	resetHold(): void {
		this.holdRun = undefined;
	}

	async stopHold(): Promise<void> {
		const run = this.holdRun;
		if (!run) return;
		const now = this.#now().getTime();
		const at = timerAt(this.holdPhases, run, now);
		if (at.index === -1) return;
		// why: a tap in the first second is a slip, not a hold
		if (at.total === 0) this.resetHold();
		else await this.holdEnded(at.total);
	}

	// why: the rest starts when the hold ends, so the set saves itself with Undo in place
	async holdEnded(seconds: number): Promise<void> {
		if (!this.holdRun) return;
		this.holdRun = undefined;
		this.seconds = seconds;
		await this.done();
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
		if (!step || this.saved || this.loadMissing || this.holdRun) return;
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
					...(step.hold ? { reps: 1, seconds: this.seconds } : { reps: this.reps }),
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
		this.readTimers();
		const score = this.scored ? readScore(this.score, this.scored) : undefined;
		const rpe = this.sessionRpe;
		const run = this.run;
		const splits = this.splitLabels.length > 0 ? readSplits(this.splits) : undefined;
		const stationReps = this.stations ? readStationReps(this.stationTexts, this.stations) : undefined;
		const intervalTimes = readIntervalTimes(this.intervalTexts, this.intervals);
		if (this.savedSession || intervalTimes === 'invalid' || score === 'invalid' || run === 'invalid' || splits === 'invalid' || stationReps === 'invalid' || this.otherScoresInvalid || rpe === undefined) return;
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
					...(intervalTimes.length > 0 ? { intervalTimes } : {}),
					...(note ? { note } : {})
				},
				this.#deps.deviceId(),
				this.#now()
			);
			this.savedSession = this.#existing = await (await this.#deps.store()).saveSession(sessionLog);
			this.#passed = this.pieces.length;
			this.#corrects = undefined;
			this.#deps.keepRest(undefined);
			this.#keepPieces();
			this.#deps.saved();
		});
	}

	// why: a saved session stays open to a note, so marking it done never locks the athlete out of saying how it went
	async saveNote(): Promise<void> {
		if (this.saved) {
			await this.typeNote();
			if (this.#noteUnsent) this.#deps.saved();
			this.#noteUnsent = false;
			return;
		}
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

	// why: kept on the phone at every keystroke, since a reload gives no time to save, and synced once the athlete is done; it never holds up the rest or the hold that follows it
	async typeNote(): Promise<void> {
		const set = this.saved;
		const note = this.note.trim() || undefined;
		if (!set || note === set.note) return;
		this.#noteUnsent = true;
		const { note: _, ...rest } = set;
		this.saved = note === undefined ? rest : { ...rest, note };
		await (await this.#deps.store()).amend(set.id, { note });
	}

	async undo(): Promise<void> {
		const saved = this.savedSession ?? this.saved;
		if (!saved) return;
		await this.#guarded(async () => {
			await (await this.#deps.store()).undo(saved.id, this.#now());
			this.#deps.keepRest(undefined);
			if (this.savedSession) {
				this.#corrects = saved.id;
				this.#keepPieces();
			}
			this.saved = undefined;
			this.savedSession = undefined;
			this.restEndsAt = undefined;
			// why: the step shows its target again, so that is what Done must save
			if (this.canTime) this.seconds = this.step?.hold?.seconds ?? 0;
			this.#deps.saved();
		});
	}

	advance(): void {
		if (!this.saved || this.onSession) return;
		void this.saveNote();
		this.#deps.keepRest(undefined);
		this.#next();
	}

	#next(): void {
		const following = this.#following;
		if (following === this.steps.length) this.#showSession();
		else this.#show(following);
		this.#arrive();
	}
}
