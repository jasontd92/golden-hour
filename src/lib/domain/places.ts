import type { Location } from './plan.ts';

// why: the place names and what each has, apart from the movement lists, so the app shell can name a place without loading the coach's equipment table
export const placeFacts: Record<Location, { name: string; summary: string }> = {
	home: { name: 'Home', summary: 'Barbell and rack, dumbbells to 80 lb, rings, box, vest, assault bike, treadmill. No flat bench (floor press instead), rower, kettlebells or overhead room.' },
	rec: { name: 'Rec center', summary: 'Full gym with rowers and an indoor track.' },
	globo: { name: 'Globo gym', summary: 'Commercial gym: squat racks, barbells, dumbbells, benches, cardio machines, a pull-up station. Rarely a CrossFit area.' },
	hotel: { name: 'Hotel gym', summary: 'Light to moderate dumbbells (to 50 lb), a bench and a treadmill. Sometimes a pull-up bar.' },
	outdoor: { name: 'Running paths', summary: 'Roads, paths or trails. No equipment.' }
};

export const placeSummary = (place: Location) => placeFacts[place].summary;
