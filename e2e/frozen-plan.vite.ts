import { mergeConfig, type Plugin, type PluginOption } from 'vite';
import base from '../vite.config.ts';
import { frozenPlan } from './frozen-plan.ts';

async function flatten(option: PluginOption): Promise<Plugin[]> {
	const plugin = await option;
	return Array.isArray(plugin) ? (await Promise.all(plugin.map(flatten))).flat() : plugin ? [plugin] : [];
}

const plugins = await flatten(base.plugins);
const kit = plugins.find((p) => p.name === 'vite-plugin-sveltekit-setup')?.api as { options?: { outDir?: string } } | undefined;
if (!kit?.options?.outDir) throw new Error('SvelteKit no longer exposes its outDir here; give the frozen e2e build its own output directory another way');
// why: the live build is served from .svelte-kit at the same time, and each preview reads its files from disk as they are asked for
kit.options.outDir = '.svelte-kit/frozen';

// why: the app's own config with plan/ and head-coach/ frozen to e2e/fixtures; not named vite.config.ts, so svelte-check and editors never load it as e2e/'s own config
export default mergeConfig({ ...base, plugins }, { plugins: [frozenPlan()] });
