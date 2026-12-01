<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import EffortButtons from '#lib/ui/EffortButtons.svelte';
	import { estimatedOneRm } from '#lib/domain/strength.ts';
	import { deviceId } from './device.ts';
	import { logSync, requestSync, restCountdown, resumeOnOpen } from './effects.svelte.ts';
	import { persistLocalLog } from './effects.ts';
	import { LogFlow, sessionStepLabel } from './flow.svelte.ts';
	import { localLog } from './local.ts';
	import { formatRest, rememberedRest, rememberRest } from './rest.ts';
	import { clockDigits, maxRpe, minRpe, runLines, scoreField, scoreText } from './session-step.ts';
	import { repsTarget, stepTitle } from './steps.ts';

	let { session }: { session: PlanSession } = $props();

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
	const rest = restCountdown(() => flow.restEndsAt);

	let noteOpen = $state(false);
	const rpeChoices = Array.from({ length: 19 }, (_, i) => 1 + i / 2);
	const status = $derived(!logSync.online ? 'Offline' : logSync.notSynced ? 'Not synced' : undefined);

	function typeScore(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		if (flow.scored?.type === 'time') input.value = clockDigits(input.value);
		flow.score = input.value;
	}

	async function done() {
		await flow.done();
		noteOpen = false;
	}
</script>

<div class="screen">
	<header>
		<a class="back" href={resolve('/')} aria-label="Back to today">
			<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"></path></svg>
		</a>
		<span class="title">{flow.step ? stepTitle(flow.step) : flow.onSession ? sessionStepLabel : session.title}</span>
		<span class="status">{#if status}<a href={resolve('/sync')}>{status}</a>{/if}</span>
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
				<div class="swap session-fields">
					<EffortButtons bind:value={flow.sessionRpe} min={minRpe} max={maxRpe} label="RPE" />
					<span class="count-label">RPE</span>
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
					{/if}
				</div>
			{/if}
		</main>
		{#if noteOpen && !flow.savedSession}
			<div class="swap note" id="note" data-testid="note">
				<textarea bind:value={flow.note} maxlength="500" rows="3" placeholder="Note" aria-label="Note"></textarea>
			</div>
		{/if}
		<footer>
			{#if !flow.savedSession}
				<button type="button" class="primary" disabled={flow.scoreInvalid || flow.sessionRpe === undefined} onclick={done}>Done</button>
				<button
					type="button"
					class="secondary"
					aria-expanded={noteOpen}
					aria-controls="note"
					onclick={() => (noteOpen = !noteOpen)}>{noteOpen ? 'Hide note' : 'Add a note'}</button
				>
			{:else}
				<a class="primary" href={resolve('/')}>Finish</a>
				<button type="button" class="secondary" onclick={() => flow.undo()}>Undo</button>
			{/if}
		</footer>
	{:else if flow.ready && flow.step}
		{@const step = flow.step}
		<main>
			<div class="target">
				{#if step.enterLoad}
					<div class="load session-title">{stepTitle(step).split(' · ')[0]}</div>
					<div class="sub">Last sound single</div>
				{:else if step.load === undefined}
					<div class="load bodyweight">Bodyweight</div>
					<div class="sub">{repsTarget(step)}</div>
				{:else}
					<div class="load num">{step.load}</div>
					<div class="sub">lb · {repsTarget(step)}</div>
				{/if}
			</div>
			{#if flow.saved}
				{@const saved = flow.saved}
				<div class="swap saved" data-testid="saved">
					<div class="saved-reps">{#if step.enterLoad}{saved.load} lb saved{:else}{saved.reps} {saved.reps === 1 ? 'rep' : 'reps'} saved{/if}</div>
					{#if saved.load !== undefined && !step.enterLoad}
						<div class="estimate">Estimated max <span class="num">{estimatedOneRm(saved.load, saved.reps)}</span> lb</div>
					{/if}
					{#if rest.left !== undefined}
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
					<div class="count">
						<span class="num" aria-live="polite">{flow.reps}</span>
						<span class="count-label">reps</span>
					</div>
					<button type="button" class="step" aria-label="One more rep" onclick={() => flow.more()}>+</button>
				</div>
			{/if}
		</main>
		{#if noteOpen && !flow.saved}
			<div class="swap note" id="note" data-testid="note">
				<label>
					<span>RPE</span>
					<select bind:value={flow.rpe}>
						<option value={undefined}>—</option>
						{#each rpeChoices as choice (choice)}<option value={choice}>{choice}</option>{/each}
					</select>
				</label>
				<textarea bind:value={flow.note} maxlength="500" rows="3" placeholder="Note" aria-label="Note"></textarea>
			</div>
		{/if}
		<footer>
			{#if !flow.saved}
				<button type="button" class="primary" disabled={flow.loadMissing} onclick={done}>Done</button>
				{#if step.enterLoad}<button type="button" class="secondary" onclick={() => flow.skip()}>Skip</button>{/if}
				<button
					type="button"
					class="secondary"
					aria-expanded={noteOpen}
					aria-controls="note"
					onclick={() => (noteOpen = !noteOpen)}>{noteOpen ? 'Hide note' : 'Add a note'}</button
				>
				{#if noteOpen}<button type="button" class="secondary" onclick={() => ((noteOpen = false), flow.finishEarly())}>Finish early</button>{/if}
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

	.title {
		text-align: center;
		font-size: 15px;
		color: var(--text-muted);
	}

	.status {
		justify-self: end;
		font-size: 13px;
	}

	.status a {
		display: flex;
		align-items: center;
		min-height: 44px;
		padding: 0 8px;
		color: var(--text-muted);
		text-decoration: none;
	}

	main {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 36px;
		padding: 0 24px;
	}

	.target,
	.saved,
	.count {
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.target {
		gap: 4px;
	}

	.load {
		font-size: 80px;
		line-height: 1;
		font-weight: 650;
		letter-spacing: -0.03em;
	}

	.bodyweight {
		font-size: 44px;
		letter-spacing: -0.02em;
	}

	.session-title {
		font-size: 34px;
		line-height: 1.08;
		letter-spacing: -0.02em;
		text-align: center;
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
		font-size: 13px;
		color: var(--text-muted);
	}

	.score input {
		width: 9ch;
		min-height: 44px;
		padding: 0 12px;
		text-align: center;
	}

	.score input[aria-invalid='true'] {
		border-color: var(--text-muted);
	}

	.hint {
		margin: -20px 0 0;
		font-size: 13px;
		color: var(--text-muted);
	}

	.primary:disabled {
		opacity: 0.4;
	}

	.sub {
		font-size: 17px;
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
		font-size: 15px;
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
		font-size: 30px;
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
		font-size: 44px;
		font-weight: 600;
	}

	.weight {
		width: 4ch;
		border: 0;
		background: transparent;
		color: var(--text-primary);
		font-size: 44px;
		font-weight: 600;
		text-align: center;
		appearance: textfield;
	}

	.weight::-webkit-inner-spin-button {
		appearance: none;
	}

	.count-label,
	.rest-label {
		font-size: 13px;
		color: var(--text-muted);
	}

	.saved {
		gap: 6px;
	}

	.saved-reps {
		font-size: 17px;
		font-weight: 600;
	}

	.estimate {
		font-size: 15px;
		color: var(--text-muted);
	}

	.rest {
		margin-top: 18px;
		font-size: 36px;
		font-weight: 600;
		color: var(--accent);
	}

	.note {
		padding: 0 16px 12px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.note label {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 44px;
		font-size: 15px;
		color: var(--text-muted);
	}

	.note select,
	.note textarea,
	.score input {
		background: var(--bg-glass);
		border: 1px solid var(--border-glass);
		border-radius: 12px;
		color: var(--text-primary);
		font-size: 16px;
	}

	.note select {
		appearance: none;
		-webkit-appearance: none;
		min-height: 44px;
		min-width: 72px;
		padding: 0 26px 0 12px;
		text-align: center;
		text-align-last: center;
		background-image:
			linear-gradient(45deg, transparent 50%, var(--text-muted) 50%),
			linear-gradient(135deg, var(--text-muted) 50%, transparent 50%);
		background-position:
			calc(100% - 17px) 50%,
			calc(100% - 12px) 50%;
		background-size: 5px 5px;
		background-repeat: no-repeat;
	}

	.note textarea {
		padding: 12px;
		resize: none;
	}

	footer {
		padding: 0 16px 40px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.primary {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 56px;
		border-radius: var(--radius);
		background: var(--accent);
		border: 0;
		color: var(--bg-base);
		font-weight: 600;
		font-size: 17px;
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
		font-size: 15px;
	}
</style>
