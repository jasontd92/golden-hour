<script lang="ts">
	let { lines }: { lines: string[] } = $props();
</script>

<div class="about">
	{#each lines as line, i (i)}<p>{line}</p>{/each}
</div>

<style>
	.about {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: var(--type-secondary);
		line-height: 1.4;
		color: var(--text-muted);
	}

	p {
		margin: 0;
		max-width: 70ch;
	}
</style>
