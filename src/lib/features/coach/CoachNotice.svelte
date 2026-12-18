<script lang="ts">
	import { resolve } from '$app/paths';
	import { addDays } from '#lib/domain/calendar.ts';
	import type { Signal } from '#lib/domain/coach-decide.ts';
	import Row from '#lib/ui/Row.svelte';
	import { coachSeen, trackCoachSeen } from './effects.svelte.ts';
	import SignalMarks from './SignalMarks.svelte';

	export interface LatestUpdate {
		id: string;
		at: string;
		today: string;
		title: string;
		signals: Signal[];
	}

	let { latest, today }: { latest: LatestUpdate | undefined; today: string } = $props();

	trackCoachSeen();

	// why: the coach's reply shows where the athlete already looks, until they open it; a week-old update on a new device is history, not news
	const shown = $derived(latest !== undefined && coachSeen.isNew(latest.at) && latest.today >= addDays(today, -7));
</script>

{#if shown && latest}
	<div>
		<Row href={resolve('/coach/[id]', { id: latest.id })}>
			<span class="text">Coach {latest.title.charAt(0).toLowerCase()}{latest.title.slice(1)}</span>
			{#snippet marks()}<SignalMarks signals={latest.signals} />{/snippet}
		</Row>
	</div>
{/if}

<style>
	.text {
		flex: 1;
	}
</style>
