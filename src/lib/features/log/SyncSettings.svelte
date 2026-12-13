<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';
	import { logSync, useSyncToken } from './effects.svelte.ts';

	let token = $state('');

	function save(event: SubmitEvent) {
		event.preventDefault();
		if (!token.trim()) return;
		useSyncToken(token);
		token = '';
	}
</script>

<div class="screen">
	<ScreenHeader title="Sync">
		{#snippet meta()}<span><span class="num">{logSync.pending}</span> {logSync.pending === 1 ? 'entry' : 'entries'} waiting to sync</span>{/snippet}
	</ScreenHeader>
	<form onsubmit={save}>
		<input
			type="password"
			bind:value={token}
			autocomplete="off"
			aria-label="Sync token"
			placeholder={logSync.hasToken ? 'Token saved on this device' : 'Sync token'}
		/>
		<Button type="submit">Save</Button>
	</form>
</div>

<style>
	.screen {
		display: flex;
		flex-direction: column;
	}

	form {
		padding: 0 var(--space-4);
		display: flex;
		gap: var(--space-2);
	}

	input {
		flex: 1;
		min-width: 0;
		min-height: 48px;
		padding: 0 14px;
		background: var(--bg-glass);
		border: 1px solid var(--border-glass);
		border-radius: var(--radius-md);
		color: var(--text-primary);
	}
</style>
