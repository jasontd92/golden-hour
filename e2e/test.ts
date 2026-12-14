import { test as base, expect, type Locator, type Page, type Response } from '@playwright/test';

export { expect };

// why: a tap on prerendered HTML before hydration has no handler and is silently lost
export async function hydrated(page: Page): Promise<void> {
	await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

async function untilHydrated(page: Page, response: Response | null): Promise<Response | null> {
	if (response === null || response.ok()) await hydrated(page);
	return response;
}

// why: Playwright maps summary to no role, so getByRole cannot find it; first summary of a details is what HTML exposes as its disclosure control
export const disclosure = (scope: Page | Locator, name: string | RegExp) =>
	scope.locator('details > summary:first-of-type').filter({ hasText: name });

const axProbe = 'data-ax-probe';

async function chromiumAxNode(summary: Locator): Promise<{ role: string; name: string; expanded: unknown }> {
	const page = summary.page();
	const cdp = await page.context().newCDPSession(page);
	try {
		await summary.evaluate((el, attr) => el.setAttribute(attr, ''), axProbe);
		const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
		const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[${axProbe}]` });
		const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
		const [node] = nodes;
		return {
			role: String(node?.role?.value ?? ''),
			name: String(node?.name?.value ?? ''),
			expanded: node?.properties?.find((p) => p.name === 'expanded')?.value.value
		};
	} finally {
		await summary.evaluate((el, attr) => el.removeAttribute(attr), axProbe);
		await cdp.detach();
	}
}

export async function expectDisclosure(summary: Locator, { name, expanded }: { name: string | RegExp; expanded: boolean }): Promise<void> {
	await expect(summary).toHaveAccessibleName(name);
	await expect(summary.locator('xpath=..')).toHaveJSProperty('open', expanded);
	// why: only Chromium lets a test read the browser's own accessibility tree; WebKit's is checked by hand with VoiceOver
	if (summary.page().context().browser()?.browserType().name() !== 'chromium') return;
	await expect
		.poll(() => chromiumAxNode(summary))
		.toEqual({ role: expect.stringMatching(/^DisclosureTriangle/), name: typeof name === 'string' ? name : expect.stringMatching(name), expanded });
}

export async function openDisclosure(scope: Page | Locator, name: string | RegExp): Promise<Locator> {
	const summary = disclosure(scope, name);
	await expectDisclosure(summary, { name, expanded: false });
	await summary.click();
	await expectDisclosure(summary, { name, expanded: true });
	return summary;
}

// why: WebKit has no --mute-audio, so on a host run every node the app sends to the speakers goes through a zero gain instead; the context, its state and its clock are untouched
function silenceAudioOutput(): void {
	const real = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'destination')?.get;
	if (!real) return;
	const silent = new WeakMap<BaseAudioContext, GainNode>();
	Object.defineProperty(BaseAudioContext.prototype, 'destination', {
		configurable: true,
		get(this: BaseAudioContext) {
			let node = silent.get(this);
			if (!node) {
				node = this.createGain();
				node.gain.value = 0;
				node.connect(real.call(this) as AudioDestinationNode);
				silent.set(this, node);
			}
			return node;
		}
	});
}

// why: GET /api/sync/records returns every record on the one e2e database, which every worker and both mobile projects share, so a device that saved the token would pull sessions and sets other tests pushed for the same days and render them as its own. By default a test sees only the records its own page pushed: the response is the real server's, only filtered, so the push, the store and the client merge stay real. It wraps fetch in the page because WebKit does not route requests from a page a service worker controls. A spec about the pull itself sets serverState: 'shared'.
function ownServerState(): void {
	const key = 'e2e.pushed-ids';
	const pushed = () => new Set<string>(JSON.parse(sessionStorage.getItem(key) ?? '[]') as string[]);
	const real = window.fetch.bind(window);
	window.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input), location.href);
		const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
		if (url.pathname === '/api/sync' && method === 'POST' && typeof init?.body === 'string') {
			const ids = pushed();
			for (const record of (JSON.parse(init.body) as { records?: { id: string }[] }).records ?? []) ids.add(record.id);
			sessionStorage.setItem(key, JSON.stringify([...ids]));
		}
		const response = await real(input, init);
		if (url.pathname !== '/api/sync/records' || method !== 'GET' || !response.ok) return response;
		const body = (await response.json()) as { records: { id: string }[] };
		const own = pushed();
		return new Response(JSON.stringify({ ...body, records: body.records.filter((record) => own.has(record.id)) }), { status: response.status, headers: response.headers });
	};
}

export const test = base.extend<{ serverState: 'own' | 'shared' }>({
	serverState: ['own', { option: true }],
	page: async ({ page, javaScriptEnabled, browserName, serverState }, use) => {
		if (serverState === 'own') await page.addInitScript(ownServerState);
		if (browserName === 'webkit' && !process.env.CI) await page.addInitScript(silenceAudioOutput);
		const goto = page.goto.bind(page);
		const reload = page.reload.bind(page);
		page.goto = async (url, options) => {
			const response = await goto(url, options);
			return javaScriptEnabled === false || options?.waitUntil === 'commit' ? response : untilHydrated(page, response);
		};
		page.reload = async (...args) => untilHydrated(page, await reload(...args));
		await use(page);
	}
});
