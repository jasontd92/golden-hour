import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Node = { [key: string]: unknown };
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null;

function objectSchemas(node: unknown, out: Node[] = []): Node[] {
	if (Array.isArray(node)) node.forEach((n) => objectSchemas(n, out));
	else if (isNode(node)) {
		if (isNode(node.properties)) out.push(node);
		Object.values(node).forEach((v) => objectSchemas(v, out));
	}
	return out;
}
const kindOf = (schema: Node) => {
	const kind = (schema.properties as Node).kind;
	return isNode(kind) ? (kind.const as string | undefined) : undefined;
};
const prop = (schema: Node, name: string) => (schema.properties as Node)[name] as Node | undefined;

describe.each(['schemas/plan-week.json', 'schemas/plan-session.json'])('claim: the emitted JSON schema %s describes the rest and alternation fields', (file) => {
	const schemas = objectSchemas(JSON.parse(readFileSync(file, 'utf8')));
	const block = schemas.find((s) => prop(s, 'prescriptions') && prop(s, 'minutes'))!;

	it('Block.alternate and Block.restSeconds have descriptions naming rounds and rest after each set (rules out bare fields the model cannot read)', () => {
		expect(block).toBeDefined();
		expect(prop(block, 'alternate')?.description).toMatch(/round/i);
		expect(prop(block, 'restSeconds')?.description).toMatch(/rest/i);
		expect(prop(block, 'restSeconds')).toMatchObject({ type: 'integer' });
	});

	it('percentSets and fixedSets each carry an optional, described restSeconds; maxReps does not (rules out the override on only one kind, or making it required)', () => {
		for (const kind of ['percentSets', 'fixedSets']) {
			const p = schemas.find((s) => kindOf(s) === kind)!;
			expect(prop(p, 'restSeconds'), kind).toMatchObject({ type: 'integer' });
			expect(prop(p, 'restSeconds')?.description, kind).toMatch(/block/i);
			expect((p.required as string[]) ?? [], kind).not.toContain('restSeconds');
		}
		expect(prop(schemas.find((s) => kindOf(s) === 'maxReps')!, 'restSeconds')).toBeUndefined();
	});
});
