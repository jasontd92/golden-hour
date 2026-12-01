import { failureReason } from '#lib/server/failure.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request }) => {
	try {
		return await (await import('#lib/server/sync-env.ts')).pull(request);
	} catch (error) {
		const reason = failureReason(error);
		console.error(`sync: pull failed (${reason})`);
		return Response.json({ error: 'The log could not be read.', reason }, { status: 503 });
	}
};
