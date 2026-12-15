import type { LogStore } from './store.ts';

let opened: Promise<LogStore> | undefined;

// why: the store validates every record kind, so it loads when first opened, not with the first screen (scripts/budgets.ts)
export const localLog = (): Promise<LogStore> =>
	(opened ??= import('./store.ts')
		.then(({ openLogStore }) => openLogStore())
		.catch((error: unknown) => {
			opened = undefined;
			throw error;
		}));
