<script module lang="ts">
	export type SheetStep = 'reason' | 'length' | 'activity';
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { gearChoices, gearLabels, timeOffLabels, timeOffReasons, type TimeOffReason, type TimeOffRecord } from '#lib/domain/time-off.ts';
	import { deviceId } from './device.ts';
	import { dayRecords } from './effects.svelte.ts';
	import { newActivity, newTimeOff } from './entry.ts';
	import EffortButtons from '#lib/ui/EffortButtons.svelte';
	import { maxRpe, minRpe } from './session-step.ts';

	let {
		date,
		today,
		title,
		step: opening,
		timeOff: existing,
		skipped,
		onclose
	}: {
		date: string;
		today: string;
		title: string;
		step: SheetStep;
		timeOff?: TimeOffRecord | undefined;
		skipped: boolean;
		onclose: () => void;
	} = $props();

	let step = $state(untrack(() => opening));
	let timeOff = $state.raw(untrack(() => existing));
	let name = $state('');
	let minutes = $state<number | undefined>();
	let rpe = $state<number | undefined>();
	let until = $state(false);

	const uid = $props.id();
	const ready = $derived(name.trim().length > 0 && Number.isInteger(minutes) && (minutes ?? 0) > 0 && rpe !== undefined);
	const span = $derived(!timeOff ? undefined : timeOff.to === undefined ? 'open' : timeOff.to === timeOff.from && !until ? 'day' : 'until');

	const show = (dialog: HTMLDialogElement) => {
		dialog.showModal();
		dialog.querySelector<HTMLElement>('.sheet')?.focus();
	};

	async function pick(reason: TimeOffReason): Promise<void> {
		if (reason === 'other_activity' && date <= today) {
			step = 'activity';
			return;
		}
		timeOff = await dayRecords.addTimeOff(newTimeOff({ from: date, to: date, reason }, deviceId()));
		step = 'length';
	}

	async function change(next: { to?: string | undefined; gear?: TimeOffRecord['gear']; note?: string | undefined }): Promise<void> {
		if (!timeOff) return;
		await dayRecords.changeTimeOff(timeOff.id, next as Parameters<typeof dayRecords.changeTimeOff>[1]);
		timeOff = { ...timeOff, ...next } as TimeOffRecord;
	}

	async function undo(): Promise<void> {
		if (timeOff) await dayRecords.remove(timeOff.id);
		onclose();
	}

	async function saveActivity(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (!ready || minutes === undefined || rpe === undefined) return;
		if (skipped) await dayRecords.addTimeOff(newTimeOff({ from: date, to: date, reason: 'other_activity' }, deviceId()));
		await dayRecords.addActivity(newActivity({ date, name: name.trim(), minutes, rpe }, deviceId()));
		onclose();
	}
</script>

<dialog {@attach show} aria-labelledby="{uid}-title" {onclose} onclick={(e) => e.target === e.currentTarget && onclose()}>
	<div class="sheet" tabindex="-1">
		<div class="head">
			<h2 id="{uid}-title">{timeOff ? timeOffLabels[timeOff.reason] : title}</h2>
			<button type="button" class="close" aria-label="Close" onclick={onclose}>
				<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>
			</button>
		</div>
		{#if step === 'reason'}
			<div class="rows">
				{#each timeOffReasons as reason (reason)}
					<button type="button" class="row" onclick={() => pick(reason)}>{timeOffLabels[reason]}</button>
				{/each}
			</div>
		{:else if step === 'length' && timeOff}
			{@const saved = timeOff}
			<div class="choices" role="group" aria-label="How long">
				<button type="button" aria-pressed={span === 'day'} onclick={() => ((until = false), change({ to: saved.from }))}>One day</button>
				<button type="button" aria-pressed={span === 'until'} onclick={() => ((until = true), change({ to: saved.to ?? saved.from }))}>Until</button>
				<button type="button" aria-pressed={span === 'open'} onclick={() => ((until = false), change({ to: undefined }))}>Not sure yet</button>
			</div>
			{#if span === 'until'}
				<label class="field">
					<span>Last day off</span>
					<input
						type="date"
						min={saved.from}
						value={saved.to}
						onchange={(e) => e.currentTarget.value >= saved.from && change({ to: e.currentTarget.value })}
					/>
				</label>
			{/if}
			{#if saved.reason === 'travel'}
				<div class="choices" role="group" aria-label="What you’ll have">
					{#each gearChoices as gear (gear)}
						<button type="button" aria-pressed={saved.gear === gear} onclick={() => change({ gear: saved.gear === gear ? undefined : gear })}>{gearLabels[gear]}</button>
					{/each}
				</div>
			{/if}
			<details>
				<summary>{saved.note ? 'Note' : 'Add a note'}</summary>
				<textarea rows="3" maxlength="500" aria-label="Note" value={saved.note ?? ''} onchange={(e) => change({ note: e.currentTarget.value.trim() || undefined })}></textarea>
			</details>
			<div class="end">
				<button type="button" class="quiet" onclick={undo}>Undo</button>
				<button type="button" class="primary" onclick={onclose}>Done</button>
			</div>
		{:else}
			<form onsubmit={saveActivity}>
				<label class="field"><span>Activity</span><input type="text" maxlength="40" autocomplete="off" bind:value={name} /></label>
				<label class="field"><span>Minutes</span><input class="num" type="number" inputmode="numeric" min="1" max="1440" bind:value={minutes} /></label>
				<div class="field"><span>Effort</span></div>
				<EffortButtons bind:value={rpe} min={minRpe} max={maxRpe} label="Effort" />
				<div class="end"><button type="submit" class="primary" disabled={!ready}>Save</button></div>
			</form>
		{/if}
	</div>
</dialog>

<style>
	dialog {
		width: 100%;
		max-width: 440px;
		margin: auto auto 0;
		padding: 0;
		border: 1px solid var(--border-glass);
		border-radius: var(--radius) var(--radius) 0 0;
		background: var(--bg-base);
		color: var(--text-primary);
	}

	dialog::backdrop {
		background: #000a;
	}

	.sheet {
		outline: none;
		padding: 20px 16px calc(20px + var(--safe-bottom));
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	h2 {
		padding: 0 8px;
		font-size: 20px;
	}

	.close {
		width: 44px;
		height: 44px;
		min-height: 44px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		color: var(--text-muted);
	}

	.rows,
	form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.rows {
		gap: 0;
	}

	button {
		min-height: 48px;
		border: 0;
		background: none;
		font: inherit;
		color: var(--text-primary);
		cursor: pointer;
		user-select: none;
		-webkit-user-select: none;
		touch-action: manipulation;
		transition: transform var(--press-duration) var(--ease-out);
	}

	button:active {
		transform: scale(0.97);
	}

	.row {
		padding: 0 8px;
		border-top: 1px solid var(--border-glass);
		text-align: left;
		font-size: 17px;
	}

	.choices {
		display: flex;
		gap: 8px;
	}

	.choices button {
		flex: 1;
		padding: 0 8px;
		border-radius: var(--radius);
		background: var(--bg-glass);
		color: var(--text-muted);
		font-size: 15px;
	}

	.choices button[aria-pressed='true'] {
		color: var(--text-primary);
		box-shadow: inset 0 0 0 1px var(--accent);
	}

	.field {
		padding: 0 8px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		color: var(--text-muted);
		font-size: 15px;
	}

	input,
	textarea {
		min-height: 44px;
		padding: 0 12px;
		border: 1px solid var(--border-glass);
		border-radius: 12px;
		background: var(--bg-glass);
		color: var(--text-primary);
		font: inherit;
		font-size: 16px;
	}

	input {
		width: 60%;
	}

	textarea {
		width: 100%;
		padding: 12px;
		resize: none;
	}

	summary {
		padding: 0 8px;
		min-height: 44px;
		display: flex;
		align-items: center;
		list-style: none;
		color: var(--text-muted);
		font-size: 15px;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	.end {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}

	.quiet {
		padding: 0 16px;
		color: var(--text-muted);
	}

	.primary {
		padding: 0 28px;
		border-radius: var(--radius);
		background: var(--accent);
		color: var(--bg-base);
		font-weight: 600;
	}

	.primary:disabled {
		opacity: 0.4;
	}

	@media (hover: hover) and (pointer: fine) {
		dialog {
			margin: auto;
			border-radius: var(--radius);
		}
	}
</style>
