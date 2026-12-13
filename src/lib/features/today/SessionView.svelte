<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { ago, type LastScore } from '#lib/domain/last-score.ts';
	import type { DayLog } from '#lib/domain/log.ts';
	import { coachNames, sessionMinutes, type PlanSession } from '#lib/domain/plan.ts';
	import { blockProgress, unloggedRecordable } from '#lib/domain/block-progress.ts';
	import BlockRow from './BlockRow.svelte';

	let {
		session,
		dayLabel,
		startable = false,
		nested = false,
		status,
		log,
		last = [],
		today,
		actions,
		markDone,
		undoMark
	}: {
		session: PlanSession;
		dayLabel: string;
		startable?: boolean;
		nested?: boolean;
		status?: string;
		log?: DayLog;
		last?: LastScore[];
		today?: string;
		actions?: Snippet;
		markDone?: (blockIndex: number) => Promise<string[]>;
		undoMark?: (ids: string[]) => Promise<void>;
	} = $props();

	const rpe = $derived(log?.session ? ` · RPE ${log.session.rpe}` : '');
	const progress = $derived(log ? blockProgress(session, log) : undefined);
	const started = $derived(log !== undefined && (log.session !== undefined || log.sets.length > 0));
	const startLabel = $derived(log?.session ? 'Review' : started ? 'Continue' : 'Start');
	function markOf(i: number): string | undefined {
		const p = progress?.[i];
		if (!p || !started) return undefined;
		if (p.done === p.total) return 'done';
		return p.done > 0 ? `${p.done}/${p.total}` : undefined;
	}

	const markable = $derived(log !== undefined && today !== undefined && session.date <= today);
	const canMark = (i: number) => markable && log !== undefined && (progress?.[i]?.done ?? 0) < (progress?.[i]?.total ?? 0) && unloggedRecordable(session.blocks[i]!, i, log) > 0;

	const uid = $props.id();
</script>

<div class="screen" class:nested>
	<header>
		<p class="day">{dayLabel}</p>
		<svelte:element this={nested ? 'h2' : 'h1'} class="title">{session.title}</svelte:element>
		<p class="minutes"><span class="num">{sessionMinutes(session)}</span> min{status ? ` · ${status}` : ''}{rpe}</p>
		{#each last as score (score.workout)}
			{@const text = `${(session.tests?.length ?? 0) > 1 ? `${score.name} ` : 'Last '}${score.score} · ${today ? ago(score.date, today) : score.date}`}
			{#if score.linked}<a class="last" href={resolve('/progress/benchmarks/[id]', { id: score.workout })}>{text}</a>{:else}<p class="last">{text}</p>{/if}
		{/each}
	</header>
	<svelte:element this={nested ? 'div' : 'main'} class="blocks">
		{#each session.blocks as block, i (i)}
			<BlockRow {block} blockIndex={i} {log} mark={markOf(i)} group="{uid}-blocks" canMark={canMark(i)} {markDone} {undoMark} />
		{/each}
		<div class="rule"></div>
		<details class="why">
			<summary><span class="closed">Why this session</span><span class="opened">Hide why</span></summary>
			<p class="why-text">{session.why}</p>
			{#each session.check?.split('\n') ?? [] as line, i (i)}<p class="why-text">{line}</p>{/each}
			{#if session.signedBy.length > 0}<p class="signed">Signed, {session.signedBy.map((coach) => coachNames[coach]).join(', ')}</p>{/if}
		</details>
	</svelte:element>
	{#if startable}
		<div class="start">
			<a href={resolve('/log/[date]', { date: session.date })}>{startLabel}</a>
		</div>
	{/if}
	{@render actions?.()}
</div>

<style>
	.screen {
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	header {
		padding: 24px 24px 28px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	header p {
		margin: 0;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	header .last {
		margin: 0;
		font-size: var(--type-secondary);
		color: var(--text-muted);
		text-decoration: none;
	}


	.title {
		font-size: var(--type-title-1);
		line-height: 1.08;
	}

	.nested header {
		padding: 0 0 var(--space-6);
	}

	.nested .title {
		font-size: var(--type-title-2);
		line-height: 1.1;
	}

	.nested .blocks {
		padding: 0;
	}

	.blocks {
		flex: 1;
		padding: 0 var(--space-4);
		display: flex;
		flex-direction: column;
	}

	.rule {
		border-top: 1px solid var(--border-glass);
	}

	.why {
		margin-top: 14px;
	}

	summary {
		width: fit-content;
		min-height: 44px;
		padding: 0 var(--space-2);
		display: flex;
		align-items: center;
		list-style: none;
		color: var(--text-muted);
		font-size: var(--type-secondary);
	}

	summary::-webkit-details-marker {
		display: none;
	}

	.why[open] .closed,
	.why:not([open]) .opened {
		display: none;
	}

	.why-text {
		margin: 0;
		padding: 0 var(--space-2);
		max-width: 34ch;
		font-size: var(--type-secondary);
		line-height: 1.5;
		color: var(--text-muted);
	}

	.signed {
		margin: var(--space-3) 0 0;
		padding: 0 var(--space-2);
		font-size: var(--type-secondary);
		font-style: italic;
		color: var(--text-primary);
	}


	.why[open] .why-text {
		animation: reveal 200ms var(--ease-out);
	}

	@keyframes reveal {
		from {
			opacity: 0;
		}
	}

	.start {
		padding: var(--space-3) var(--space-4);
	}

	.start a {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 56px;
		border-radius: var(--radius-lg);
		background: var(--accent);
		color: var(--bg-base);
		font-weight: 600;
		font-size: var(--type-body);
		text-decoration: none;
		user-select: none;
		-webkit-user-select: none;
		touch-action: manipulation;
		transition: transform var(--press-duration) var(--ease-out);
	}

	.start a:active {
		transform: scale(0.97);
	}
</style>
