<script lang="ts">
	import type { DayLog } from '#lib/domain/log.ts';
	import type { Block } from '#lib/domain/plan.ts';
	import HardDot from '#lib/ui/HardDot.svelte';
	import { backOffAt } from '#lib/domain/block-progress.ts';
	import { blockLines, contingencies, loggedText } from './prescription-lines.ts';

	let {
		block,
		blockIndex,
		log,
		mark,
		group,
		canMark = false,
		markDone,
		undoMark
	}: {
		block: Block;
		blockIndex: number;
		log?: DayLog;
		mark?: string | undefined;
		group: string;
		canMark?: boolean;
		markDone?: (blockIndex: number) => Promise<string[]>;
		undoMark?: (ids: string[]) => Promise<void>;
	} = $props();
	let marked = $state<string[]>();
	let busy = false;
	async function act(work: () => Promise<void>): Promise<void> {
		if (busy) return;
		busy = true;
		try {
			await work();
		} finally {
			busy = false;
		}
	}
	const markIt = () => act(async () => {
		if (markDone) marked = await markDone(blockIndex);
	});
	const undoIt = () => act(async () => {
		if (marked && undoMark) await undoMark(marked);
		marked = undefined;
	});
	const lines = $derived(blockLines(block));
	const ifs = $derived(contingencies(block));
	const backOffStart = $derived(lines.findIndex((line) => line.at !== undefined && backOffAt(block, line.at.prescriptionIndex)));
</script>

<details class="block" name={group}>
	<summary>
		<span class="name">{block.name}</span>
		{#if block.hard}<HardDot />{/if}
		{#if mark === 'done'}
			<svg class="done" role="img" aria-label="Done" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>
		{:else if mark}
			<span class="partial num" aria-label="{mark.replace('/', ' of ')} done">{mark}</span>
		{:else}
			<span class="minutes num">{block.minutes}</span>
		{/if}
	</summary>
	<div class="lines">
		{#each lines as line, i (i)}
			{#if i === backOffStart}<p class="group-label">Back-off</p>{/if}
			{@const logged = log ? loggedText(line, blockIndex, log) : undefined}
			{#if logged}
				<p class="{line.tone} with-log">
					<span>{line.text}</span>
					<span class="logged num">{logged}</span>
				</p>
			{:else}
				<p class={line.tone}>{line.text}</p>
			{/if}
		{/each}
		{#if block.detail?.length || ifs.length}
			<details class="more">
				<summary>More</summary>
				<div class="parts">
					{#each ifs as text, i (i)}<p class="quiet">{text}</p>{/each}
					{#each block.detail ?? [] as part, i (i)}<p class="quiet"><strong>{part.label}.</strong> {part.text}</p>{/each}
				</div>
			</details>
		{/if}
		{#if marked?.length && undoMark}
			<button type="button" class="action" onclick={undoIt}>Undo</button>
		{:else if canMark && markDone}
			<button type="button" class="action" onclick={markIt}>Mark done</button>
		{/if}
	</div>
</details>

<style>
	.more summary {
		min-height: 44px;
		padding: 0;
		display: flex;
		align-items: center;
		border: 0;
		color: var(--text-muted);
		font-size: 15px;
	}

	.action {
		align-self: flex-start;
		min-height: 44px;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		font-size: 15px;
		color: var(--text-muted);
		cursor: pointer;
		touch-action: manipulation;
	}

	.parts {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.parts p {
		font-size: 15px;
	}

	.more strong {
		font-weight: 500;
		color: var(--text-primary);
	}

	.block {
		border-top: 1px solid var(--border-glass);
	}

	summary {
		min-height: 60px;
		padding: 0 8px;
		display: flex;
		align-items: center;
		gap: 10px;
		background: transparent;
		border: 0;
		list-style: none;
		font-size: 17px;
		text-align: left;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	.name {
		flex: 1;
	}

	.minutes,
	.partial {
		color: var(--text-muted);
		font-size: 14px;
	}

	.done {
		color: var(--accent);
	}

	.group-label {
		margin-top: 8px;
		font-size: 13px;
		color: var(--text-muted);
	}

	.lines {
		padding: 0 8px 18px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	[open] .lines {
		animation: reveal 200ms var(--ease-out);
	}

	@keyframes reveal {
		from {
			opacity: 0;
			translate: 0 -4px;
		}
	}

	p {
		margin: 0;
		font-size: 17px;
		line-height: 1.4;
	}

	.quiet {
		color: var(--text-muted);
	}

	.with-log {
		display: flex;
		gap: 12px;
	}

	.with-log > :first-child {
		flex: 1;
	}

	.logged {
		font-size: 14px;
		font-weight: 400;
		color: var(--text-muted);
	}

	.strong {
		font-weight: 600;
	}

	@media (hover: hover) and (pointer: fine) {
		summary:hover {
			background: var(--bg-glass);
		}
	}
</style>
