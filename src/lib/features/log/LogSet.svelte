<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { weekdayShort } from '#lib/domain/calendar.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { beep, cue, unlockAudio } from '#lib/ui/beep.ts';
	import Button from '#lib/ui/Button.svelte';
	import Mark from '#lib/ui/Mark.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import { clock, countsRounds, leadSeconds, roundSplits, timerAt, timerPhases } from '#lib/domain/interval-timer.ts';
	import { stationTotal, type RoundTimes } from '#lib/domain/log.ts';
	import { ago, type LastScore } from '#lib/domain/last-score.ts';
	import IntervalTimer from './IntervalTimer.svelte';
	import { pieceKey, rememberedPieces, rememberPieces } from './pieces.ts';
	import PieceStep from './PieceStep.svelte';
	import { savedRun, saveRun } from './timer-run.ts';
	import { estimatedOneRm } from '#lib/domain/strength.ts';
	import { deviceId } from './device.ts';
	import { briefly, restCountdown, stayAwake, timerTicker } from '#lib/ui/timers.svelte.ts';
	import { followTimers, keepDrafts, keepNote, logSync, requestSync, resumeOnOpen } from './effects.svelte.ts';
	import { persistLocalLog } from './effects.ts';
	import { LogFlow, sessionStepLabel } from './flow.svelte.ts';
	import { localLog } from './local.ts';
	import { formatRest, rememberedRest, rememberRest } from './rest.ts';
	import { clockDigits, durationDigits, durationText, paceText, readStationReps, rpeScale, runLines, scoredName, scoreField, scoreText, splitsText, runName, withoutRpe } from './session-step.ts';
	import { canSkip, holdTarget, offHold, offTarget, repRange, stepTitle, type Hold } from './steps.ts';

	let { session, last = [], today }: { session: PlanSession; last?: LastScore[]; today: string } = $props();

	const flow = untrack(
		() =>
			new LogFlow(session, {
				store: localLog,
				deviceId: () => deviceId(),
				recallRest: () => rememberedRest(),
				keepRest: (rest) => rememberRest(rest),
				saved: () => {
					persistLocalLog();
					requestSync();
				},
				past: session.date < today,
				recallPieces: () => rememberedPieces(),
				keepPieces: (progress) => rememberPieces(progress),
				timerRun: (piece) => savedRun(pieceKey(session.date, piece)),
				keepTimerRun: (piece, run) => saveRun(pieceKey(session.date, piece), run),
				roundTimes: (): RoundTimes | undefined => {
					for (const piece of flow.pieces) {
						if (piece.kind !== 'timed' || !countsRounds(piece.prescription)) continue;
						const run = savedRun(pieceKey(session.date, piece));
						const seconds = run ? roundSplits(run) : [];
						if (seconds.length > 0) return { blockIndex: piece.blockIndex, prescriptionIndex: piece.prescriptionIndex, seconds };
					}
					return undefined;
				}
			})
	);
	resumeOnOpen(flow);
	followTimers(flow);
	keepDrafts(flow);
	keepNote(flow);
	stayAwake(() => !flow.savedSession);
	const runText = $derived(runLines(session).map(withoutRpe).filter(Boolean));
	const timed = $derived(flow.timedBehind);
	const pieceText = $derived.by(() => {
		const block = flow.piece && session.blocks[flow.piece.blockIndex];
		return block ? runLines({ blocks: [block] }) : [];
	});
	const pieceResting = $derived(flow.piece?.kind === 'timed' && flow.piece.blockIndex === flow.stations?.blockIndex && flow.piece.prescriptionIndex === flow.stations.prescriptionIndex ? restReps : undefined);
	let timerOpen = $state(false);
	let openedOn: number | undefined;
	// why: a finished timer opened again is there to be read or reset, so only a run that finishes while it is open closes it
	function openTimer(): void {
		const run = timed && savedRun(pieceKey(session.date, timed));
		openedOn = run && timed && timerAt(timerPhases(timed.prescription), run, Date.now()).finished ? run.startedAt : undefined;
		timerOpen = true;
	}
	function timerFinished(): void {
		if (timed && openedOn !== undefined && savedRun(pieceKey(session.date, timed))?.startedAt === openedOn) return;
		timerOpen = false;
		flow.readTimers();
	}
	let noteOpen = $state(false);
	let writing = $state(false);
	function closeNote(): void {
		noteOpen = false;
		writing = false;
	}
	// why: on iPhone a tap on a button can leave the keyboard up and the field focused, so putting the note away saves it itself
	function toggleNote(): void {
		if (!noteOpen) noteOpen = true;
		else {
			void flow.saveNote();
			closeNote();
		}
	}
	function next(): void {
		closeNote();
		flow.advance();
	}
	const rest = restCountdown(() => flow.restEndsAt, () => {
		const waits = flow.waitsForStart;
		// why: some browsers keep a hidden page's clock ticking, and a hold nobody can see, or starts while typing a note, must not start and log itself
		const follows = document.visibilityState === 'visible' && !writing && flow.followHold(true);
		if (follows) {
			closeNote();
			settle.start();
			holdClock.sync();
		}
		// why: "Work" is a promise that work has begun, so it is not said while a clock still waits for Start
		if (follows || (flow.setNext && !waits)) cue('work');
		else beep(true);
	}, () => flow.holdFollows && !writing && beep(true));
	const readying = $derived(flow.holdFollows && !writing && rest.left !== undefined && rest.over === undefined && rest.left <= leadSeconds);
	const holdClock = timerTicker(() => flow.holdRun, () => flow.holdPhases, (seconds) => endHold(() => flow.holdEnded(seconds)), () => !flow.step?.restSeconds || flow.step.noRest === true);
	const holdAt = $derived(flow.holdRun ? timerAt(flow.holdPhases, flow.holdRun, holdClock.now) : undefined);

	function cueRest(): void {
		if (flow.restEndsAt !== undefined && flow.restEndsAt > Date.now()) cue('rest');
	}

	// why: Next takes Stop's place the moment a hold ends, so a tap meant for Stop must not skip the rest
	const settle = briefly(1000);
	function endHold(end: () => Promise<void>): void {
		settle.start();
		void end().then(cueRest);
	}

	function startHold(): void {
		unlockAudio();
		closeNote();
		flow.startHold();
		holdClock.sync();
	}

	function skipRest(): void {
		unlockAudio();
		settle.start();
		closeNote();
		flow.followHold();
		holdClock.sync();
	}

	let changingAt = $state<number>();
	const changingLoad = $derived(changingAt === flow.index);
	const syncLabels = { offline: 'Offline', pending: 'Waiting to sync', failed: 'Not synced' } as const;
	const sync = $derived(logSync.state === 'synced' ? undefined : { label: syncLabels[logSync.state], failed: logSync.state === 'failed' });
	const restFraction = $derived.by(() => {
		const total = flow.step?.restSeconds;
		return total && rest.left !== undefined ? Math.min(1, rest.left / total) : undefined;
	});
	// why: DESIGN.md §7, a disabled primary says why when the reason is not obvious
	const fieldWhy = $derived(
		flow.scoreInvalid || flow.otherScoresInvalid ? 'Fix the score' : flow.distanceInvalid ? 'Fix the distance' : flow.durationInvalid ? 'Fix the duration' : flow.splitsInvalid ? 'Fix the splits' : flow.stationsInvalid ? 'Fix the reps' : flow.intervalsInvalid ? 'Fix the times' : undefined
	);
	const sessionWhy = $derived(fieldWhy ?? (flow.sessionRpe === undefined ? 'Pick an RPE' : undefined));
	const pace = $derived.by(() => {
		const run = flow.run;
		return run && run !== 'invalid' ? paceText(run) : undefined;
	});
	// why: the running total of a stations workout (Fight Gone Bad) is its score, shown as the reps are typed
	const stationSum = $derived.by(() => {
		const grid = flow.stations;
		const reps = grid ? readStationReps(flow.stationTexts, grid) : undefined;
		return reps && reps !== 'invalid' ? stationTotal(reps) : undefined;
	});
	const setWhy = $derived(flow.loadMissing ? 'Enter a weight' : undefined);

	function typeScore(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		if (flow.scored?.type === 'time') input.value = clockDigits(input.value);
		flow.score = input.value;
	}

	function typeDuration(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		input.value = durationDigits(input.value);
		flow.duration = input.value;
	}

	function typeOtherScore(index: number, event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		if (flow.others[index]?.type === 'time') input.value = clockDigits(input.value);
		flow.otherScoreTexts[index] = input.value;
	}

	// why: with two scored tests on one day, or a score and a steady run, each field names its block ("400 · Time", "Grace · Time")
	const named = $derived(flow.others.length > 0 || (flow.scored !== undefined && flow.asksForRun));
	const runLabel = $derived(runName(session));

	function typeInterval(set: number, round: number, event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		input.value = clockDigits(input.value);
		flow.intervalTexts[set]![round] = input.value;
	}

	function typeSplit(index: number, event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		input.value = clockDigits(input.value);
		flow.splits[index] = input.value;
	}

	async function done() {
		unlockAudio();
		await flow.done();
		cueRest();
		closeNote();
	}
</script>

<div class="screen">
	<header>
		<span class="lead">
			<a class="back" href={resolve('/')} aria-label="Back to Today">
				<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"></path></svg>
			</a>
			{#if sync}<a class="sync" href={resolve('/sync')}><Mark kind="sync" label={sync.label} failed={sync.failed} /></a>{/if}
		</span>
		<span class="where">
			<span class="kicker">{weekdayShort(session.date)} · {session.title}</span>
			<span class="title">{flow.piece ? flow.piece.name : flow.step ? stepTitle(flow.step) : flow.onSession ? sessionStepLabel : '\u00a0'}</span>
		</span>
		<span class="end">
			{#if flow.savedSession}
				<Button variant="quiet" href={resolve('/')}>Finish</Button>
			{:else}
				<Button variant="quiet" disabled={!flow.ready || holdAt !== undefined || (flow.onSession && !flow.piece)} onclick={() => (closeNote(), flow.finishEarly())}>Finish</Button>
			{/if}
		</span>
	</header>
	{#if flow.ready && flow.piece}
		{@const piece = flow.piece}
		{#key piece}
			<PieceStep {flow} {piece} text={pieceText} resting={pieceResting} result={pieceResult} why={fieldWhy} />
		{/key}
	{:else if flow.ready && flow.onSession}
		<main>
			{#if runText.length > 0 && !flow.savedSession}
				<div class="run-text" data-testid="run-text">
					{#each runText as line, i (i)}<p>{line}</p>{/each}
				</div>
			{/if}
			{#if flow.savedSession}
				{@const saved = flow.savedSession}
				{@const savedPace = saved.run ? paceText(saved.run) : undefined}
				<div class="swap saved" data-testid="saved">
					<div class="saved-reps">Session saved</div>
					<div class="estimate">RPE <span class="num">{saved.rpe}</span>{#if session.rpe !== undefined}&nbsp;·&nbsp;planned <span class="num">{session.rpe}</span>{/if}{#if saved.score}&nbsp;·&nbsp;{#if named}{scoredName(session, saved.score)}&nbsp;{/if}<span class="num">{scoreText(saved.score)}</span>{/if}{#each saved.otherScores ?? [] as other (`${other.blockIndex}:${other.prescriptionIndex}`)}&nbsp;·&nbsp;{scoredName(session, other)}&nbsp;<span class="num">{scoreText(other)}</span>{/each}</div>
					{#if saved.splits}
						<div class="estimate split-summary" data-testid="split-summary">
							<span>{flow.splitLabels.length === 1 ? flow.splitLabels[0] : 'Splits'}</span>&nbsp;{#each splitsText(saved.splits) as time, i (i)}{#if i > 0}&nbsp;·&nbsp;{/if}<span class="num">{time || '–'}</span>{/each}
						</div>
					{/if}
					{#if saved.roundTimes}
						<div class="estimate" data-testid="round-times-summary">
							<span>Rounds</span>&nbsp;{#each saved.roundTimes.seconds as time, i (i)}{#if i > 0}&nbsp;·&nbsp;{/if}<span class="num">{clock(time)}</span>{/each}
						</div>
					{/if}
					{#each saved.intervalTimes ?? [] as times (`${times.blockIndex}:${times.prescriptionIndex}`)}
						<div class="estimate split-summary" data-testid="interval-summary">
							<span>{scoredName(session, times)}</span>&nbsp;{#each splitsText(times.seconds) as time, i (i)}{#if i > 0}&nbsp;·&nbsp;{/if}<span class="num">{time || '–'}</span>{/each}
						</div>
					{/each}
					{#if saved.stationReps}
						<div class="estimate" data-testid="station-summary">Total <span class="num">{stationTotal(saved.stationReps)}</span> reps</div>
					{/if}
					{#if saved.run}
						<div class="estimate run-summary" data-testid="run-summary">
							{#if runLabel}{runLabel}&nbsp;{/if}{#if saved.run.distanceMi !== undefined}<span class="num">{saved.run.distanceMi}</span>&nbsp;mi{/if}{#if saved.run.distanceMi !== undefined && saved.run.seconds !== undefined}&nbsp;·&nbsp;{/if}{#if saved.run.seconds !== undefined}<span class="num">{durationText(saved.run.seconds)}</span>{/if}{#if savedPace}&nbsp;·&nbsp;<span class="num">{savedPace}</span>&nbsp;min/mi{/if}
						</div>
					{/if}
				</div>
			{:else}
				{#if timed}
					<Button variant="quiet" aria-expanded={timerOpen} onclick={() => (timerOpen ? (timerOpen = false) : openTimer())}>{timerOpen ? 'Hide timer' : 'Timer'}</Button>
				{/if}
				{#if timed && timerOpen}
					<IntervalTimer prescription={timed.prescription} runKey={pieceKey(session.date, timed)} notes={timed.notes} onfinish={timerFinished} onreset={() => flow.readTimers()} resting={flow.stations && timed.blockIndex === flow.stations.blockIndex && timed.prescriptionIndex === flow.stations.prescriptionIndex ? restReps : undefined} />
				{/if}
				<div class="swap session-fields">
					{#each flow.intervals as set, i (`${set.blockIndex}:${set.prescriptionIndex}`)}{@render intervalFields(i)}{/each}
					{#if !flow.scored}{@render runFields()}{/if}
					{@render firstScore()}
					{@render stationFields()}
					{#each flow.others as other, i (`${other.blockIndex}:${other.prescriptionIndex}`)}{@render otherScore(i)}{/each}
					{#if flow.scored}{@render runFields()}{/if}
					{#if !flow.scoreInvalid}
						<div class="whole-day">
							<span class="count-label">Whole day</span>
							<Segmented choices={rpeScale} bind:value={flow.sessionRpe} label="Whole-day RPE" columns={5} size="large" />
						</div>
					{/if}
				</div>
			{/if}
		</main>
		{#if noteOpen}
			<div class="swap note" id="note" data-testid="note">
				<textarea bind:value={flow.note} maxlength="500" rows="3" placeholder="Note" aria-label="Note" onchange={() => flow.saveNote()}></textarea>
			</div>
		{/if}
		<footer>
			{#if !flow.savedSession}
				<p class="why" id="save-why">{sessionWhy ?? ''}</p>
				<Button variant="primary" disabled={sessionWhy !== undefined} aria-describedby={sessionWhy ? 'save-why' : undefined} onclick={done}>Save</Button>
			{:else}
				<p class="why" aria-hidden="true"></p>
				<Button variant="primary" href={resolve('/')}>Done</Button>
				<Button variant="quiet" aria-expanded={noteOpen} aria-controls="note" onclick={toggleNote}
					>{noteOpen ? 'Hide note' : flow.savedSession.note ? 'Edit note' : 'Add a note'}</Button
				>
				<Button variant="quiet" onclick={() => flow.undo()}>Undo</Button>
			{/if}
		</footer>
	{:else if flow.ready && flow.step}
		{@const step = flow.step}
		{@const saved = flow.saved}
		{@const reps = saved?.reps ?? step.reps}
		{@const load = saved?.load ?? flow.shownLoad}
		<main>
			<div class="target">
				{#if step.backOff}<div class="group">Back-off</div>{/if}
				{#if step.enterLoad && !saved}
					<div class="sub">{step.caption}</div>
				{:else if load !== undefined && !(step.hold && saved)}
					<div class="load-change">
						{#if changingLoad && !saved}<button type="button" class="step small" aria-label="Lighter" onclick={() => flow.lighter()}>−</button>{/if}
						<button type="button" class="load num load-button" class:logged={holdAt !== undefined || (saved !== undefined && flow.restEndsAt !== undefined)} aria-label="{load} lb, change weight" disabled={saved !== undefined || step.enterLoad === true} onclick={() => (changingAt = changingLoad ? undefined : flow.index)}>{load}</button>
						{#if changingLoad && !saved}<button type="button" class="step small" aria-label="Heavier" onclick={() => flow.heavier()}>+</button>{/if}
					</div>
					<div class="sub">{#if load !== step.load && step.load !== undefined}<s class="num">{step.load}</s>&nbsp;{/if}lb{#if !step.hold && reps !== undefined && (saved || step.amrap)}&nbsp;·&nbsp;<span class="num">{reps}</span>{#if step.amrap}<span class="plus">+</span>{/if}&nbsp;{reps === 1 ? 'rep' : 'reps'}{#if offTarget(step, reps)}&nbsp;<s class="num">{step.repsTo === undefined ? step.reps : `${step.reps}-${step.repsTo}`}</s>{/if}{/if}</div>
				{:else if step.hold}
					{#if saved}
						{@render held(saved.seconds, flow.restEndsAt !== undefined)}
						<div class="sub">s{@render missed(step.hold, saved.seconds)}{#if load !== undefined}&nbsp;·&nbsp;<span class="num">{load}</span>&nbsp;lb{/if}</div>
					{/if}
				{:else if saved || reps === undefined}
					<div class="load num" class:logged={saved !== undefined && flow.restEndsAt !== undefined}>{reps ?? 'Max'}</div>
					<div class="sub">{#if reps !== undefined}{reps === 1 ? 'rep' : 'reps'}{#if offTarget(step, reps)}&nbsp;<s class="num">{step.repsTo === undefined ? step.reps : `${step.reps}-${step.repsTo}`}</s>{/if}{/if}</div>
				{:else if step.repsTo !== undefined}
					<div class="sub">{repRange(step)}</div>
				{/if}
				{#if step.hold && !saved && (step.caption || (!flow.canTime && (step.hold.secondsTo !== undefined || flow.seconds !== step.hold.seconds)))}
					<div class="sub">{#if !flow.canTime && (step.hold.secondsTo !== undefined || flow.seconds !== step.hold.seconds)}Target <span class="num">{holdTarget(step.hold)}</span>{#if step.caption}&nbsp;·&nbsp;{/if}{/if}{step.caption ?? ''}</div>
				{/if}
			</div>
			{#if step.setCount > 1}
				<div class="sets" role="img" aria-label="{step.setIndex + (saved ? 1 : 0)} of {step.setCount} sets done">
					{#each { length: step.setCount }, i (i)}<span class="dot" class:filled={i < step.setIndex || (i === step.setIndex && saved !== undefined)}></span>{/each}
				</div>
			{/if}
			{#if saved}
				<div class="swap saved" data-testid="saved">
					{#if saved.load !== undefined && step.amrap}
						<div class="estimate">Estimated max <span class="num">{estimatedOneRm(saved.load, saved.reps)}</span> lb</div>
					{/if}
					<div class="rest-group">
						{#if rest.over !== undefined}
							<div class="rest num over" role="timer">+{formatRest(rest.over)}</div>
						{:else if rest.left !== undefined}
							<div class="rest num" role="timer">{formatRest(rest.left)}</div>
						{/if}
						{#if restFraction !== undefined}
							<div class="rest-bar" role="progressbar" aria-label="Rest" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round((restFraction ?? 0) * 100)}>
								<span style:transform="scaleX({restFraction ?? 0})"></span>
							</div>
							<div class="rest-label">{readying ? 'Get ready' : 'rest'}</div>
						{/if}
					</div>
					{#if step.hold && step.rateEffort}
						<div class="effort">
							<span class="count-label">Effort</span>
							<Segmented choices={rpeScale} value={saved.rpe} label="Set RPE" columns={5} onselect={(rpe) => flow.amendHold({ rpe })} />
						</div>
					{/if}
					{#if flow.next}<div class="next" id="next-up"><span class="count-label">Next</span> <span class="num">{flow.next}</span></div>{/if}
				</div>
			{:else if step.enterLoad}
				<div class="swap stepper">
					<button type="button" class="step" aria-label="Lighter" onclick={() => flow.lighter()}>−</button>
					<label class="count">
						<input class="num weight" type="number" inputmode="decimal" min="0" step="any" placeholder="–" aria-label="Weight" bind:value={() => flow.load ?? null, (v) => (flow.load = v ?? undefined)} />
						<span class="count-label">lb</span>
					</label>
					<button type="button" class="step" aria-label="Heavier" onclick={() => flow.heavier()}>+</button>
				</div>
			{:else if step.hold}
				<!-- why: the clock takes the stepper's place, under the dots, so the eye stays where the target was -->
				{#if holdAt}
					<div class="count hero">
						<span class="num running" role="timer">{holdAt.index === -1 ? holdAt.left : holdAt.total}</span>
						<span class="count-label">{#if holdAt.index === -1}Get ready{:else}of {holdTarget(step.hold)}{/if}</span>
						<Button variant="quiet" onclick={() => flow.resetHold()}>Reset</Button>
					</div>
				{:else if flow.canTime}
					<!-- why: a hold is done to its target and corrected after, so nothing asks for its seconds before it -->
					<div class="swap count" class:hero={load === undefined}>
						<span class="num">{holdTarget(step.hold).replace(' s', '')}</span>
						<span class="count-label">s</span>
					</div>
				{:else}
					<div class="swap stepper">
						<button type="button" class="step" aria-label="One second less" onclick={() => flow.less()}>−</button>
						<div class="count" class:hero={load === undefined}>
							<span class="num" aria-live="polite">{flow.seconds}</span>
							<span class="count-label">s</span>
						</div>
						<button type="button" class="step" aria-label="One second more" onclick={() => flow.more()}>+</button>
					</div>
				{/if}
			{:else}
				<div class="swap stepper">
					<button type="button" class="step" aria-label="One fewer rep" onclick={() => flow.less()}>−</button>
					<div class="count" class:hero={load === undefined}>
						<span class="num" aria-live="polite">{flow.reps}</span>
						<span class="count-label">reps</span>
					</div>
					<button type="button" class="step" aria-label="One more rep" onclick={() => flow.more()}>+</button>
				</div>
			{/if}
			{#if step.rateEffort && !step.hold && !saved}
				<div class="effort">
					<span class="count-label">Effort</span>
					<Segmented choices={rpeScale} bind:value={flow.rpe} label="Set RPE" columns={5} />
				</div>
			{/if}
		</main>
		{#if noteOpen}
			<div class="swap note" id="note" data-testid="note">
				<textarea bind:value={flow.note} maxlength="500" rows="3" placeholder="Note" aria-label="Note" onfocus={() => (writing = true)} onblur={() => (writing = false)} oninput={() => flow.typeNote()} onchange={() => flow.saveNote()}></textarea>
			</div>
		{/if}
		<footer>
			{#if holdAt}
				<p class="why" aria-hidden="true"></p>
				<Button variant="primary" disabled={holdAt.index === -1 || settle.active} onclick={() => endHold(() => flow.stopHold())}>Stop</Button>
				<div class="pair"></div>
			{:else if flow.canTime}
				<p class="why" aria-hidden="true"></p>
				<Button variant="primary" onclick={startHold}>Start</Button>
				<!-- why: one row, so Stop takes Start's place under the thumb when the clock runs -->
				<div class="pair">
					<Button variant="quiet" onclick={done}>Done</Button>
					{#if canSkip(step)}<Button variant="quiet" onclick={() => flow.skip()}>Skip</Button>{/if}
					<Button variant="quiet" aria-expanded={noteOpen} aria-controls="note" onclick={toggleNote}>{noteOpen ? 'Hide note' : 'Add a note'}</Button>
				</div>
			{:else if !flow.saved}
				<p class="why" id="done-why">{setWhy ?? ''}</p>
				<Button variant="primary" disabled={setWhy !== undefined} aria-describedby={setWhy ? 'done-why' : undefined} onclick={done}>Done</Button>
				<div class="pair stacked">
					{#if canSkip(step)}<Button variant="quiet" onclick={() => flow.skip()}>Skip</Button>{/if}
					<Button variant="quiet" aria-expanded={noteOpen} aria-controls="note" onclick={toggleNote}>{noteOpen ? 'Hide note' : 'Add a note'}</Button>
				</div>
			{:else}
				{#if flow.holdFollows}
					<Button variant="primary" disabled={settle.active} aria-describedby="next-up" onclick={skipRest}>{rest.over === undefined ? 'Skip rest' : 'Start'}</Button>
				{:else}
					<Button variant="primary" disabled={settle.active} aria-describedby="next-up" onclick={next}>Next</Button>
				{/if}
				<div class="pair">
					<Button variant="quiet" onclick={() => flow.undo()}>Undo</Button>
					<Button variant="quiet" aria-expanded={noteOpen} aria-controls="note" onclick={toggleNote}>{noteOpen ? 'Hide note' : flow.saved.note ? 'Edit note' : 'Add a note'}</Button>
				</div>
			{/if}
		</footer>
	{/if}
</div>


{#snippet held(seconds: number | undefined, logged: boolean)}
<div class="load-change">
	<button type="button" class="step small" aria-label="Held one second less" disabled={seconds === undefined} onclick={() => flow.holdLonger(-1)}>−</button>
	<div class="load num" class:logged>{seconds ?? '–'}</div>
	<button type="button" class="step small" aria-label="Held one second more" disabled={seconds === undefined} onclick={() => flow.holdLonger(1)}>+</button>
</div>
{/snippet}

{#snippet missed(hold: Hold, seconds: number | undefined)}
{#if seconds !== undefined && offHold(hold, seconds)}&nbsp;<s class="num">{holdTarget(hold)}</s>{/if}
{/snippet}

{#snippet stationRows(count: number, rounds: number[])}
{@const grid = flow.stations}
{#if grid}
	<div class="stations" style:--stations={count}>
		<span aria-hidden="true"></span>
		{#each grid.stations as name, i (i)}<span class="station-name" aria-hidden="true">{name}</span>{/each}
		{#each rounds as r (r)}
			<span class="round-no num" aria-hidden="true">{r + 1}</span>
			{#each grid.stations as name, i (i)}
				<input
					class="num"
					type="text"
					inputmode="numeric"
					autocomplete="off"
					placeholder="–"
					aria-label="{name}, round {r + 1}, reps"
					bind:value={flow.stationTexts[r]![i]}
					aria-invalid={flow.stationInvalid(r, i)}
					aria-describedby={flow.stationInvalid(r, i) ? 'save-why' : undefined}
				/>
			{/each}
		{/each}
	</div>
{/if}
{/snippet}

{#snippet restReps(round: number)}
{#if flow.stations}
	<fieldset class="station-grid rest-reps" data-testid="rest-reps">
		<legend>Round {round} reps</legend>
		{@render stationRows(flow.stations.stations.length, [round - 1])}
	</fieldset>
{/if}
{/snippet}

{#snippet firstScore()}
{#if flow.scored}
	{@const field = scoreField[flow.scored.type]}
	<!-- why: on a two-score day each score keeps its own cap and the run test's splits beside it, named for its block -->
	<div class="score-group" class:grouped={named} role={named ? 'group' : undefined} aria-label={named ? scoredName(session, flow.scored) : undefined}>
		<label class="score">
			<span>{named && flow.scored ? `${scoredName(session, flow.scored)} · ${field.label}` : field.label}</span>
			<input
				class="num"
				type="text"
				inputmode={field.inputmode}
				autocomplete="off"
				placeholder={field.placeholder}
				value={flow.score}
				aria-invalid={flow.scoreInvalid}
				aria-describedby={flow.scoreInvalid ? 'score-hint' : undefined}
				oninput={typeScore}
			/>
		</label>
		{#if flow.scoreInvalid}<p class="hint" id="score-hint">{field.hint}</p>{:else if flow.scored.type === 'rounds_reps' && /^\d+$/.test(flow.score.trim())}<p class="hint">Add +reps for a part round</p>{/if}
		{#if session.tests?.length === 1 && last[0] && !flow.capped}<p class="hint last">Last {last[0].score} · {ago(last[0].date, today)}</p>{/if}
		{#if flow.canCap}<Button variant="quiet" aria-pressed={flow.capped} onclick={() => flow.toggleCap()}>{flow.capped ? 'Finished' : 'Hit the cap'}</Button>{/if}
		{@render splitFields()}
	</div>
{:else}
	{@render splitFields()}
{/if}
{/snippet}

{#snippet otherScore(i: number)}
{@const other = flow.others[i]}
{#if other}
	{@const field = scoreField[other.type]}
	<div class="score-group grouped" role="group" aria-label={scoredName(session, other)}>
		<label class="score">
			<span>{scoredName(session, other)} · {field.label}</span>
			<input
				class="num"
				type="text"
				inputmode={field.inputmode}
				autocomplete="off"
				placeholder={field.placeholder}
				value={flow.otherScoreTexts[i]}
				aria-invalid={flow.otherScoreInvalid(i)}
				aria-describedby={flow.otherScoreInvalid(i) ? `score-hint-${i}` : undefined}
				oninput={(event) => typeOtherScore(i, event)}
			/>
		</label>
		{#if flow.otherScoreInvalid(i)}<p class="hint" id="score-hint-{i}">{field.hint}</p>{/if}
		{#if flow.canCapOther(i)}<Button variant="quiet" aria-pressed={flow.othersCapped[i]} onclick={() => flow.toggleOtherCap(i)}>{flow.othersCapped[i] ? 'Finished' : 'Hit the cap'}</Button>{/if}
	</div>
{/if}
{/snippet}

{#snippet stationFields()}
{#if flow.stations}
	<fieldset class="station-grid" data-testid="station-reps">
		<legend>Reps per station</legend>
		{@render stationRows(flow.stations.stations.length, Array.from({ length: flow.stations.rounds }, (_, r) => r))}
		<p class="station-total" aria-live="polite">{#if stationSum !== undefined}Total <span class="num">{stationSum}</span> reps{/if}</p>
	</fieldset>
{/if}
{/snippet}

{#snippet intervalFields(set: number)}
{@const interval = flow.intervals[set]}
{#if interval}
	<fieldset class="splits" data-testid="interval-times" style:--columns={interval.rounds <= 4 ? interval.rounds : 3}>
		<legend>{scoredName(session, interval)} · Time</legend>
		{#each flow.intervalTexts[set] as time, r (r)}
			<label class="field">
				<span>Round {r + 1}</span>
				<input
					class="num"
					type="text"
					inputmode="numeric"
					autocomplete="off"
					placeholder="0:00"
					value={time}
					aria-invalid={flow.intervalInvalid(set, r)}
					aria-describedby={flow.intervalInvalid(set, r) ? 'save-why' : undefined}
					oninput={(event) => typeInterval(set, r, event)}
				/>
			</label>
		{/each}
	</fieldset>
{/if}
{/snippet}

{#snippet pieceResult()}
{@const result = flow.result}
<div class="swap session-fields" data-testid="piece-result">
	{#if result?.kind === 'score'}{@render firstScore()}{:else if result?.kind === 'otherScore'}{@render otherScore(result.index)}{:else if result?.kind === 'stations'}{@render stationFields()}{:else if result?.kind === 'intervals'}{@render intervalFields(result.index)}{:else if result?.kind === 'run'}{@render runFields()}{/if}
</div>
{/snippet}

{#snippet runFields()}
{#if flow.asksForRun}
	<div class="run-group" role={runLabel ? 'group' : undefined} aria-label={runLabel}>
		{#if runLabel}<span class="count-label">{runLabel}</span>{/if}
		<div class="run-fields" data-testid="run-fields">
			<div class="field">
				<label for="run-distance">Distance<span class="visually-hidden"> in miles</span></label>
				<span class="with-unit">
					<input
						id="run-distance"
						class="num"
						type="text"
						inputmode="decimal"
						autocomplete="off"
						placeholder="0.0"
						bind:value={flow.distance}
						aria-invalid={flow.distanceInvalid}
						aria-describedby={flow.distanceInvalid ? 'save-why' : undefined}
					/>
					<span class="unit" aria-hidden="true">mi</span>
				</span>
			</div>
			<div class="field">
				<label for="run-duration">Duration</label>
				<input
					id="run-duration"
					class="num"
					type="text"
					inputmode="numeric"
					autocomplete="off"
					placeholder="0:00"
					value={flow.duration}
					aria-invalid={flow.durationInvalid}
					aria-describedby={flow.durationInvalid ? 'save-why' : undefined}
					oninput={typeDuration}
				/>
			</div>
		</div>
		<p class="pace" data-testid="pace" aria-live="polite">{#if pace}Pace <span class="num">{pace}</span>&nbsp;min/mi{/if}</p>
	</div>
{/if}
{/snippet}

{#snippet splitFields()}
{#if flow.splitLabels.length > 0}
	<fieldset class="splits" data-testid="splits" style:--columns={flow.splitLabels.length <= 4 ? flow.splitLabels.length : 3}>
		<legend>Splits</legend>
		{#each flow.splitLabels as name, i (name)}
			<label class="field">
				<span>{name}</span>
				<input
					class="num"
					type="text"
					inputmode="numeric"
					autocomplete="off"
					placeholder="0:00"
					value={flow.splits[i]}
					aria-invalid={flow.splitInvalid(i)}
					aria-describedby={flow.splitInvalid(i) ? 'save-why' : undefined}
					oninput={(event) => typeSplit(i, event)}
				/>
			</label>
		{/each}
	</fieldset>
{/if}
{/snippet}
<style>
	.screen {
		flex: 1;
		display: flex;
		flex-direction: column;
		min-height: calc(100dvh - var(--safe-top) - var(--safe-bottom));
		font-variant-numeric: tabular-nums;
	}

	header {
		padding: var(--space-2) var(--space-2) 0;
		display: grid;
		grid-template-columns: 88px 1fr 88px;
		align-items: center;
	}

	.lead {
		display: flex;
		align-items: center;
	}

	.back,
	.sync {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		color: var(--text-primary);
	}

	.where {
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.kicker,
	.title {
		max-width: 100%;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.kicker {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.title {
		font-size: var(--type-secondary);
		font-weight: 600;
		color: var(--text-primary);
	}

	.end {
		justify-self: end;
	}

	main {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 36px;
		padding: 0 var(--space-6);
	}

	.target,
	.saved,
	.count {
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.target {
		gap: var(--space-1);
	}

	.load {
		font-size: var(--type-hero);
		line-height: 1;
		font-weight: 650;
		letter-spacing: -0.03em;
	}

	.running {
		color: var(--accent);
	}

	.load-button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--text-primary);
		font-family: inherit;
		cursor: pointer;
		text-decoration: underline dotted var(--border-glass);
		text-underline-offset: 8px;
		text-decoration-thickness: 2px;
	}

	.load-button:disabled {
		text-decoration: none;
		opacity: 1;
		cursor: default;
	}

	.load-change {
		display: flex;
		align-items: center;
		gap: var(--space-4);
	}

	.step.small {
		width: 48px;
		height: 48px;
		font-size: var(--type-title-3);
	}

	.group {
		font-size: var(--type-caption);
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--accent);
	}

	.count.hero .num {
		font-size: var(--type-hero);
		line-height: 1;
		font-weight: 650;
	}

	.plus {
		color: var(--accent);
		font-weight: 650;
	}

	.sub s {
		opacity: 0.7;
	}

	.sets {
		display: flex;
		gap: var(--space-2);
		margin-top: -20px;
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		border: 1.5px solid var(--text-muted);
	}

	.dot.filled {
		background: var(--accent);
		border-color: var(--accent);
	}

	.whole-day {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-2);
	}

	.effort {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		width: 100%;
	}

	.saved .effort {
		margin-top: var(--space-6);
	}

	.session-fields {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 28px;
	}

	.score-group {
		display: contents;
	}

	.score-group.grouped {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-4);
	}

	.score {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.score input {
		width: 9ch;
		min-height: 44px;
		padding: 0 var(--space-3);
		text-align: center;
	}

	.run-group {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-2);
	}

	.run-group .pace {
		margin-top: 0;
	}

	.run-fields {
		display: flex;
		gap: var(--space-4);
	}

	.field {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.with-unit {
		display: flex;
		align-items: baseline;
		gap: var(--space-1);
	}

	.splits {
		display: grid;
		grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
		gap: var(--space-3);
		width: 100%;
		max-width: 400px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.station-grid {
		width: 100%;
		max-width: 400px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.station-grid legend {
		width: 100%;
		margin-bottom: var(--space-2);
		padding: 0;
		text-align: center;
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.stations {
		display: grid;
		grid-template-columns: var(--space-4) repeat(var(--stations), minmax(0, 1fr));
		gap: var(--space-2);
		align-items: center;
	}

	.station-name,
	.round-no {
		font-size: var(--type-caption);
		color: var(--text-muted);
		text-align: center;
		line-height: 1.2;
	}

	.stations input {
		width: 100%;
		min-height: 44px;
		padding: 0;
		text-align: center;
		font-size: var(--type-input);
		background: var(--bg-glass);
		border: 1px solid var(--border-glass);
		border-radius: var(--radius-md);
		color: var(--text-primary);
	}

	.stations input[aria-invalid='true'] {
		border-color: var(--attention);
	}

	.station-total {
		margin: var(--space-2) 0 0;
		min-height: 1lh;
		text-align: center;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.splits legend {
		width: 100%;
		margin-bottom: var(--space-2);
		padding: 0;
		text-align: center;
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.splits input {
		width: 100%;
	}

	.field input,
	.score input {
		background: var(--bg-glass);
		border: 1px solid var(--border-glass);
		border-radius: var(--radius-md);
		color: var(--text-primary);
	}

	.field input {
		width: 8ch;
		min-height: 44px;
		padding: 0 var(--space-3);
		text-align: center;
	}

	#run-duration {
		width: 11ch;
	}

	.unit {
		font-size: var(--type-secondary);
	}

	.pace {
		margin: calc(-1 * var(--space-4)) 0 0;
		min-height: 1lh;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.pace .num {
		color: var(--text-primary);
	}

	.field input[aria-invalid='true'],
	.score input[aria-invalid='true'] {
		border-color: var(--attention);
	}

	.hint.last {
		margin-top: -16px;
	}

	.hint {
		margin: -20px 0 0;
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.sub {
		font-size: var(--type-body);
		color: var(--text-muted);
	}

	.swap {
		transition:
			opacity 200ms var(--ease-out),
			transform 200ms var(--ease-out);

		@starting-style {
			opacity: 0;
			transform: translateY(6px);
		}
	}

	.run-text {
		align-self: stretch;
		padding: 0 24px 20px;
		display: flex;
		flex-direction: column;
		gap: 10px;
		font-size: var(--type-secondary);
		line-height: 1.5;
		color: var(--text-primary);
	}

	.run-text p {
		margin: 0;
	}

	.stepper {
		display: flex;
		align-items: center;
		gap: 28px;
	}

	.step {
		width: 64px;
		height: 64px;
		border-radius: 50%;
		background: var(--bg-glass);
		border: 0;
		color: var(--text-primary);
		font-size: var(--type-title-2);
		transition: none;
	}

	.step:active {
		transform: none;
		background: var(--border-glass);
	}

	.count {
		min-width: 72px;
	}

	.count .num {
		font-size: var(--type-metric);
		font-weight: 600;
	}

	.weight {
		width: 4ch;
		border: 0;
		background: transparent;
		color: var(--text-primary);
		font-size: var(--type-metric);
		font-weight: 600;
		text-align: center;
		appearance: textfield;
	}

	.weight::-webkit-inner-spin-button {
		appearance: none;
	}

	.count-label,
	.rest-label {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.saved {
		gap: 6px;
	}

	.saved-reps {
		font-size: var(--type-body);
		font-weight: 600;
	}

	.estimate {
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.rest.over {
		color: var(--text-muted);
	}

	.rest {
		margin-top: var(--space-4);
		font-size: var(--type-metric);
		font-weight: 600;
		color: var(--accent);
	}

	.load.logged {
		font-size: var(--type-title-1);
	}

	.rest-group {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		text-align: center;
	}

	.rest-bar {
		height: var(--space-1);
		margin-top: var(--space-2);
		border-radius: var(--radius-pill);
		background: var(--border-glass);
		overflow: hidden;
	}

	.rest-bar span {
		display: block;
		height: 100%;
		background: var(--accent);
		transform-origin: left;
		/* why: the countdown ticks every 250 ms, so a linear 250 ms slide makes the bar move continuously instead of in steps */
		transition: transform 250ms linear;
	}

	.next {
		margin-top: var(--space-4);
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		font-size: var(--type-body);
	}

	.why {
		margin: 0;
		min-height: 1lh;
		text-align: center;
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	@media (prefers-reduced-motion: reduce) {
		.rest-bar span {
			transition: none;
		}
	}

	.note {
		padding: 0 var(--space-4) var(--space-3);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.note textarea {
		padding: var(--space-3);
		resize: none;
	}

	.pair {
		display: flex;
		justify-content: center;
		gap: var(--space-6);
		min-height: 44px;
	}

	.pair.stacked {
		flex-direction: column;
		gap: var(--space-2);
	}

	footer {
		padding: 0 16px 40px;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

</style>
