<script module lang="ts">
	import { timeOffLabels, type TimeOffReason } from '#lib/domain/time-off.ts';

	export type MarkKind = 'hard' | 'done' | 'partial' | 'open' | 'off' | 'away' | 'conflict' | 'sync';

	// why: today is an outline a container draws around itself (a date, a cell), not a glyph of its own
	export const todayOutline = 'mark-today';

	const labels: Record<Exclude<MarkKind, 'off'>, string> = {
		hard: 'Hard effort',
		done: 'Done',
		partial: 'In progress',
		open: 'Not logged',
		away: 'Away',
		conflict: 'Sources disagree',
		sync: 'Not synced'
	};

	const titles: Partial<Record<MarkKind, string>> = { conflict: 'Sources disagree on a result' };

	const offGlyphs: Record<TimeOffReason, string> = {
		sick: 'M10 13.5V5a2 2 0 1 1 4 0v8.5a4 4 0 1 1-4 0z',
		hurt: 'M4.5 14.5l10-10a3.5 3.5 0 0 1 5 5l-10 10a3.5 3.5 0 0 1-5-5zM10.5 10.5l3 3',
		travel: 'M3 11l18-7-7 18-3-8z',
		other_activity: 'M3 12h4l3-7 4 14 3-7h4',
		unavailable: 'M5.6 5.6l12.8 12.8M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z'
	};
</script>

<script lang="ts">
	let {
		kind,
		reason,
		label,
		failed = false,
		pending = false
	}: { kind: MarkKind; reason?: TimeOffReason | undefined; label?: string | undefined; failed?: boolean; pending?: boolean } = $props();

	const name = $derived(label ?? (kind === 'off' ? (reason ? timeOffLabels[reason] : 'Time off') : labels[kind]));
</script>

<span class="mark {kind}" class:failed class:pending data-mark={kind} data-pending={pending || undefined} role="img" aria-label={name} title={titles[kind]}>
	{#if kind === 'done'}
		<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>
	{:else if kind === 'off'}
		<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={offGlyphs[reason ?? 'unavailable']}></path></svg>
	{:else if kind === 'away'}
		<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"></path>{#if !pending}<circle cx="12" cy="10" r="2.2"></circle>{/if}</svg>
	{:else if kind === 'sync'}
		<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.5-4.5M4 13a8 8 0 0 0 14.5 4.5"></path><path d="M5 3v4h4M19 21v-4h-4"></path></svg>
	{/if}
</span>

<style>
	.mark {
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		align-self: center;
	}

	.hard {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--effort);
	}

	.done {
		color: var(--text-primary);
	}

	.partial,
	.open {
		width: 12px;
		height: 12px;
		border: 1.5px solid var(--text-primary);
		border-radius: 50%;
	}

	.partial {
		background: linear-gradient(to top, var(--text-primary) 50%, transparent 50%);
	}

	.off,
	.away,
	.sync {
		color: var(--text-muted);
	}

	/* why: an away day the plan does not reflect yet draws its pin broken, provisional until the coach rewrites it (DESIGN-SYSTEM.md §2) */
	.away.pending path {
		stroke-dasharray: 4 3;
		stroke-linecap: butt;
	}

	.sync.failed {
		color: var(--attention);
	}

	.conflict {
		width: 6px;
		height: 6px;
		border: 1px solid var(--text-muted);
		border-radius: 50%;
	}
</style>
