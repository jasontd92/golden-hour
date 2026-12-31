import type { Page } from '@playwright/test';

// why: stands in for the phone's screen, with the parts of the real thing an app can trip on: hiding the page drops every lock and marks it released, and a hidden page is refused one
function stubWakeLock(): void {
	class Lock extends EventTarget {
		type = 'screen';
		released = false;
		async release(): Promise<void> {
			if (this.released) return;
			this.released = true;
			held.delete(this);
			this.dispatchEvent(new Event('release'));
		}
	}
	const held = new Set<Lock>();
	(window as unknown as { screenLocks: Set<Lock> }).screenLocks = held;
	document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && held.forEach((lock) => void lock.release()), true);
	Object.defineProperty(navigator, 'wakeLock', {
		configurable: true,
		value: {
			request: async () => {
				if (document.visibilityState === 'hidden') throw new DOMException('The page is hidden', 'NotAllowedError');
				const lock = new Lock();
				held.add(lock);
				return lock;
			}
		}
	});
}

export const recordWakeLock = (page: Page) => page.addInitScript(stubWakeLock);

export const awake = (page: Page) => page.evaluate(() => (window as unknown as { screenLocks: Set<object> }).screenLocks.size > 0);

export const setVisibility = (page: Page, state: 'hidden' | 'visible') =>
	page.evaluate((value) => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => value === 'hidden' });
		document.dispatchEvent(new Event('visibilitychange'));
	}, state);
