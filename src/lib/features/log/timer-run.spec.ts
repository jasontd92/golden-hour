import { describe, expect, it } from 'vitest';
import { savedRun, saveRun } from './timer-run.ts';

class MemoryStorage implements Storage {
	#items = new Map<string, string>();
	get length() {
		return this.#items.size;
	}
	clear = () => this.#items.clear();
	getItem = (key: string) => this.#items.get(key) ?? null;
	key = (index: number) => [...this.#items.keys()][index] ?? null;
	removeItem = (key: string) => void this.#items.delete(key);
	setItem = (key: string, value: string) => void this.#items.set(key, value);
}

describe('the timer run is stored so a reload picks it up, and Reset clears it', () => {
	it('a saved start time and Done taps come back for the same timer (rules out a run kept only in memory)', () => {
		const storage = new MemoryStorage();
		saveRun('2026-12-07:2:0', { startedAt: 1_000, marks: [294_000] }, storage);
		expect(savedRun('2026-12-07:2:0', storage)).toEqual({ startedAt: 1_000, marks: [294_000] });
	});

	it("another session's timer does not resume this one (rules out one global run shown on every session)", () => {
		const storage = new MemoryStorage();
		saveRun('2026-12-07:2:0', { startedAt: 1_000, marks: [] }, storage);
		expect(savedRun('2027-02-12:2:0', storage)).toBeUndefined();
	});

	it('Reset (saving no run) forgets it, and junk in storage reads as no run (rules out a Reset that only clears the screen)', () => {
		const storage = new MemoryStorage();
		saveRun('k', { startedAt: 1_000, marks: [] }, storage);
		saveRun('k', undefined, storage);
		expect(savedRun('k', storage)).toBeUndefined();
		storage.setItem('golden-hour.timer', '{not json');
		expect(savedRun('k', storage)).toBeUndefined();
	});
});
