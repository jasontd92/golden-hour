import { mergeConfig } from 'vite';
import base from '../vite.config.ts';
import { frozenCoachHistory } from './coach-history.ts';

// why: the app's own config with the coach history frozen to e2e/fixtures/coach; not named vite.config.ts, so svelte-check and editors never load it as e2e/'s own config
export default mergeConfig(base, { plugins: [frozenCoachHistory()] });
