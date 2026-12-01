import { RulesPage } from '#lib/domain/rules.ts';
import rules from '../../../plan/rules.json';
import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = () => RulesPage.parse(rules);
