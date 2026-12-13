<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();

	const uid = $props.id();

	const show = (dialog: HTMLDialogElement) => {
		dialog.showModal();
		dialog.querySelector<HTMLElement>('.sheet')?.focus();
	};
</script>

<dialog {@attach show} aria-labelledby="{uid}-title" {onclose} onclick={(e) => e.target === e.currentTarget && onclose()}>
	<div class="sheet" tabindex="-1">
		<div class="head">
			<h2 id="{uid}-title">{title}</h2>
			<button type="button" class="close" aria-label="Close" onclick={onclose}>
				<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>
			</button>
		</div>
		{@render children()}
	</div>
</dialog>

<style>
	dialog {
		width: 100%;
		max-width: 440px;
		margin: auto auto 0;
		padding: 0;
		border: 1px solid var(--border-glass);
		border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		background: var(--bg-base);
		color: var(--text-primary);
	}

	dialog::backdrop {
		background: var(--scrim);
	}

	.sheet {
		outline: none;
		padding: var(--space-6) var(--space-4) calc(var(--space-6) + var(--safe-bottom));
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	h2 {
		padding: 0 var(--space-2);
		font-size: var(--type-title-3);
	}

	.close {
		width: 44px;
		height: 44px;
		display: flex;
		align-items: center;
		justify-content: center;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--text-muted);
		cursor: pointer;
	}

	@media (hover: hover) and (pointer: fine) {
		dialog {
			margin: auto;
			border-radius: var(--radius-lg);
		}
	}
</style>
