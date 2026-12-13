<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Mark from '#lib/ui/Mark.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';
	import { logSync, useSyncToken } from './effects.svelte.ts';

	let token = $state('');

	const labels = { offline: 'Offline', pending: 'Waiting to sync', failed: 'Not synced' } as const;
	const sync = $derived(logSync.state);
	const todo = $derived(logSync.hasToken ? 'Not synced: the token was refused. Enter it again.' : 'Not synced: enter your sync token.');

	function save(event: SubmitEvent) {
		event.preventDefault();
		if (!token.trim()) return;
		useSyncToken(token);
		token = '';
	}
</script>

<div class="screen">
	<ScreenHeader title="Sync">
		{#snippet meta()}
			<span class="count">
				{#if sync !== 'synced'}<Mark kind="sync" label={labels[sync]} failed={sync === 'failed'} />{/if}
				<span><span class="num">{logSync.pending}</span> {logSync.pending === 1 ? 'entry' : 'entries'} waiting to sync</span>
			</span>
			{#if sync === 'failed'}<span class="todo">{todo}</span>{:else if sync === 'offline'}<span>{logSync.pending ? 'Offline: they send when you reconnect.' : 'Offline'}</span>{/if}
		{/snippet}
	</ScreenHeader>
	<form onsubmit={save}>
		<label for="sync-token">Sync token</label>
		<div class="field">
			<input
				id="sync-token"
				type="password"
				bind:value={token}
				autocomplete="off"
				aria-invalid={sync === 'failed'}
				placeholder={logSync.hasToken ? 'Token saved on this device' : 'Sync token'}
			/>
			<Button type="submit">Save</Button>
		</div>
	</form>
</div>

<style>
	.screen {
		display: flex;
		flex-direction: column;
	}

	.count {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.todo {
		color: var(--attention);
	}

	form {
		padding: 0 var(--space-6);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	label {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.field {
		display: flex;
		gap: var(--space-2);
	}

	input {
		flex: 1;
		min-width: 0;
		min-height: 48px;
		padding: 0 var(--space-4);
		background: var(--bg-glass);
		border: 1px solid var(--border-glass);
		border-radius: var(--radius-md);
		color: var(--text-primary);
	}

	input[aria-invalid='true'] {
		border-color: var(--attention);
	}
</style>
