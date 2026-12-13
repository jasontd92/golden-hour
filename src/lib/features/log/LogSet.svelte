<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { unlockAudio } from '#lib/ui/beep.ts';
	import EffortButtons from '#lib/ui/EffortButtons.svelte';
	import { clock, isTimed } from '#lib/domain/interval-timer.ts';
	import { ago, type LastScore } from '#lib/domain/last-score.ts';
	import IntervalTimer from './IntervalTimer.svelte';
	import { estimatedOneRm } from '#lib/domain/strength.ts';
	import { deviceId } from './device.ts';
	import { logSync, requestSync, restCountdown, resumeOnOpen } from './effects.svelte.ts';
	import { persistLocalLog } from './effects.ts';
	import { LogFlow, sessionStepLabel } from './flow.svelte.ts';
	import { localLog } from './local.ts';
	import { formatRest, rememberedRest, rememberRest } from './rest.ts';
	import { clockDigits, maxRpe, minRpe, runLines, scoreField, scoreText } from './session-step.ts';
	import { canSkip, offTarget, repRange, stepTitle } from './steps.ts';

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
				}
			})
	);
	resumeOnOpen(flow);
	const runText = $derived(runLines(session));
	const timed = $derived.by(() => {
		const all = session.blocks.flatMap((block, b) => block.prescriptions.flatMap((p, i) => (isTimed(p) ? [{ p, key: `${session.date}:${b}:${i}`, b, i }] : [])));
		const scored = flow.scored;
		return all.find((t) => scored && t.b === scored.blockIndex && t.i === scored.prescriptionIndex) ?? all[0];
	});
	// why: the session step shows one phase at a time: the timer, then the score it filled in, then the whole-day RPE
	let timerDone = $state(false);
	let timerOpen = $state(false);
	function timerFinished(seconds: number): void {
		timerDone = true;
		timerOpen = false;
		if (timed?.p.kind !== 'forTime' || flow.score) return;
		const cap = timed.p.timeCapMinutes;
		if (cap !== undefined && seconds >= cap * 60) {
			if (!flow.capped) flow.toggleCap();
		} else if (flow.scored?.type === 'time') flow.score = clock(seconds);
	}
	const onTimer = $derived(timed !== undefined && !timerDone && flow.score === '' && flow.sessionRpe === undefined);
	const showTimer = $derived(onTimer || timerOpen);
	const askRpe = $derived(!onTimer && !flow.scoreInvalid);
	const rest = restCountdown(() => flow.restEndsAt);

	let noteOpen = $state(false);
	let changingAt = $state<number>();
	const changingLoad = $derived(changingAt === flow.index);
	const status = $derived(!logSync.online ? 'Offline' : logSync.notSynced ? 'Not synced' : undefined);

	function typeScore(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		if (flow.scored?.type === 'time') input.value = clockDigits(input.value);
		flow.score = input.value;
	}

	async function done() {
		unlockAudio();
		await flow.done();
		noteOpen = false;
	}
</script>

<div class="screen">
	<header>
		<a class="back" href={resolve('/')} aria-label="Back to today">
			<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"></path></svg>
		</a>
		<span class="middle">
			<span class="title">{flow.step ? stepTitle(flow.step) : flow.onSession ? sessionStepLabel : session.title}</span>
			{#if status}<a class="sync" href={resolve('/sync')}>{status}</a>{/if}
		</span>
		<span class="status">
			{#if flow.ready && flow.step && !flow.saved}<button type="button" class="end" onclick={() => ((noteOpen = false), flow.finishEarly())}>Finish early</button>{/if}
		</span>
	</header>
	{#if flow.ready && flow.onSession}
		<main>
			{#if runText.length > 0 && !flow.savedSession}
				<div class="run-text" data-testid="run-text">
					{#each runText as line, i (i)}<p>{line}</p>{/each}
				</div>
			{/if}
			<div class="target">
				<div class="load session-title">{session.title}</div>
			</div>
			{#if flow.savedSession}
				{@const saved = flow.savedSession}
				<div class="swap saved" data-testid="saved">
					<div class="saved-reps">Session saved</div>
					<div class="estimate">RPE <span class="num">{saved.rpe}</span>{#if saved.score} · <span class="num">{scoreText(saved.score)}</span>{/if}</div>
				</div>
			{:else}
				{#if showTimer && timed}
					<IntervalTimer prescription={timed.p} runKey={timed.key} onfinish={timerFinished} />
				{:else if timed && timerDone}
					<button type="button" class="phase-summary" onclick={() => (timerOpen = true)}>Timer</button>
				{/if}
				{#if !onTimer}
					<div class="swap session-fields">
						{#if flow.scored}
							{@const field = scoreField[flow.scored.type]}
							<label class="score">
								<span>{field.label}</span>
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
							{#if flow.scoreInvalid}<p class="hint" id="score-hint">{field.hint}</p>{/if}
							{#if session.tests?.length === 1 && last[0] && !flow.capped}<p class="hint last">Last {last[0].score} · {ago(last[0].date, today)}</p>{/if}
							{#if flow.canCap}<button type="button" class="quiet-toggle" aria-pressed={flow.capped} onclick={() => flow.toggleCap()}>{flow.capped ? 'Finished' : 'Hit the cap'}</button>{/if}
						{/if}
						{#if askRpe}
							<div class="whole-day">
								<span class="count-label">Whole day</span>
								<EffortButtons bind:value={flow.sessionRpe} min={minRpe} max={maxRpe} label="Whole-day RPE" planned={session.rpe} />
							</div>
						{/if}
					</div>
				{/if}
			{/if}
		</main>
		{#if noteOpen}
			<div class="swap note" id="note" data-testid="note">
				<textarea bind:value={flow.note} maxlength="500" rows="3" placeholder="Note" aria-label="Note" onchange={() => flow.saveNote()}></textarea>
			</div>
		{/if}
		<footer>
			{#if !flow.savedSession}
				{#if onTimer}
					<button type="button" class="secondary" onclick={() => (timerDone = true)}>{flow.scored ? 'Enter score' : 'Skip timer'}</button>
				{:else}
					<button type="button" class="primary" disabled={flow.scoreInvalid || flow.sessionRpe === undefined} onclick={done}>Save</button>
				{/if}
			{:else}
				<a class="primary" href={resolve('/')}>Finish</a>
				<button
					type="button"
					class="secondary"
					aria-expanded={noteOpen}
					aria-controls="note"
					onclick={() => (noteOpen = !noteOpen)}>{noteOpen ? 'Hide note' : flow.savedSession.note ? 'Edit note' : 'Add a note'}</button
				>
				<button type="button" class="secondary" onclick={() => flow.undo()}>Undo</button>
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
					<div class="load session-title">{stepTitle(step).split(' · ')[0]}</div>
					<div class="sub">{step.caption}</div>
				{:else if load !== undefined}
					<div class="load-change">
						{#if changingLoad && !saved}<button type="button" class="step small" aria-label="Lighter" onclick={() => flow.lighter()}>−</button>{/if}
						<button type="button" class="load num load-button" aria-label="{load} lb, change weight" disabled={saved !== undefined || step.enterLoad === true} onclick={() => (changingAt = changingLoad ? undefined : flow.index)}>{load}</button>
						{#if changingLoad && !saved}<button type="button" class="step small" aria-label="Heavier" onclick={() => flow.heavier()}>+</button>{/if}
					</div>
					<div class="sub">{#if load !== step.load && step.load !== undefined}<s class="num">{step.load}</s>&nbsp;{/if}lb{#if reps !== undefined && (saved || step.amrap)}&nbsp;·&nbsp;<span class="num">{reps}</span>{#if step.amrap}<span class="plus">+</span>{/if}&nbsp;{reps === 1 ? 'rep' : 'reps'}{#if offTarget(step, reps)}&nbsp;<s class="num">{step.repsTo === undefined ? step.reps : `${step.reps}-${step.repsTo}`}</s>{/if}{/if}</div>
				{:else if saved || reps === undefined}
					<div class="load num">{reps ?? 'Max'}</div>
					<div class="sub">{#if reps !== undefined}{reps === 1 ? 'rep' : 'reps'}{#if offTarget(step, reps)}&nbsp;<s class="num">{step.repsTo === undefined ? step.reps : `${step.reps}-${step.repsTo}`}</s>{/if}{/if}</div>
				{:else if step.repsTo !== undefined}
					<div class="sub">{repRange(step)}</div>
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
					{#if rest.over !== undefined}
						<div class="rest num over" role="timer">+{formatRest(rest.over)}</div>
						<div class="rest-label">rest</div>
					{:else if rest.left !== undefined}
						<div class="rest num" role="timer">{formatRest(rest.left)}</div>
						<div class="rest-label">rest</div>
					{/if}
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
			{#if step.rateEffort && !saved}
				<div class="effort">
					<span class="count-label">Effort</span>
					<EffortButtons bind:value={flow.rpe} min={minRpe} max={maxRpe} label="Set RPE" compact />
				</div>
			{/if}
		</main>
		{#if noteOpen && !flow.saved}
			<div class="swap note" id="note" data-testid="note">
				<textarea bind:value={flow.note} maxlength="500" rows="3" placeholder="Note" aria-label="Note"></textarea>
			</div>
		{/if}
		<footer>
			{#if !flow.saved}
				<button type="button" class="primary" disabled={flow.loadMissing} onclick={done}>Done</button>
				{#if canSkip(step)}<button type="button" class="secondary" onclick={() => flow.skip()}>Skip</button>{/if}
				<button
					type="button"
					class="secondary"
					aria-expanded={noteOpen}
					aria-controls="note"
					onclick={() => (noteOpen = !noteOpen)}>{noteOpen ? 'Hide note' : 'Add a note'}</button
				>
			{:else}
				<button type="button" class="primary" onclick={() => flow.advance()}>Next: {flow.next}</button>
				<button type="button" class="secondary" onclick={() => flow.undo()}>Undo</button>
			{/if}
		</footer>
	{/if}
</div>

<style>
	.screen {
		flex: 1;
		display: flex;
		flex-direction: column;
		min-height: calc(100dvh - var(--safe-top) - var(--safe-bottom));
		font-variant-numeric: tabular-nums;
	}

	header {
		padding: 10px 8px 0;
		display: grid;
		grid-template-columns: 88px 1fr 88px;
		align-items: center;
	}

	.back {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		color: var(--text-primary);
	}

	.middle {
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.title {
		text-align: center;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.middle .sync {
		font-size: var(--type-caption);
		color: var(--text-muted);
		text-decoration: none;
	}

	.status {
		justify-self: end;
		font-size: var(--type-caption);
	}

	.status .end {
		min-height: 44px;
		padding: 0 var(--space-2);
		border: 0;
		background: none;
		font: inherit;
		font-size: var(--type-caption);
		color: var(--text-muted);
		cursor: pointer;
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

	.session-title {
		font-size: var(--type-title-1);
		line-height: 1.08;
		letter-spacing: -0.02em;
		text-align: center;
	}

	.phase-summary,
	.quiet-toggle {
		min-height: 44px;
		padding: 0 var(--space-3);
		border: 0;
		background: none;
		font: inherit;
		font-size: var(--type-secondary);
		color: var(--text-muted);
		cursor: pointer;
		touch-action: manipulation;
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

	.session-fields {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 28px;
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

	.score input[aria-invalid='true'] {
		border-color: var(--text-muted);
	}

	.hint.last {
		margin-top: -16px;
	}

	.hint {
		margin: -20px 0 0;
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.primary:disabled {
		opacity: 0.4;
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
		margin-top: 18px;
		font-size: var(--type-metric);
		font-weight: 600;
		color: var(--accent);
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

	footer {
		padding: 0 16px 40px;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.primary {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 56px;
		border-radius: var(--radius-lg);
		background: var(--accent);
		border: 0;
		color: var(--bg-base);
		font-weight: 600;
		font-size: var(--type-body);
		text-decoration: none;
	}

	a.primary {
		user-select: none;
		-webkit-user-select: none;
		touch-action: manipulation;
		transition: transform var(--press-duration) var(--ease-out);
	}

	a.primary:active {
		transform: scale(0.97);
	}

	.secondary {
		min-height: 44px;
		background: transparent;
		border: 0;
		color: var(--text-muted);
		font-size: var(--type-secondary);
	}
</style>
