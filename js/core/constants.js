// GymDex – feste Listen: Muskeln, Gruppen, Kategorien, Trainingsarten, Mahlzeiten, Standard-Maschinen.

export const MUSCLES = [
  'Brust', 'Oberer Rücken', 'Latissimus', 'Unterer Rücken', 'Schultern', 'Bizeps', 'Trizeps',
  'Quadrizeps', 'Beinbeuger', 'Gesäß', 'Waden', 'Adduktoren/Abduktoren', 'Bauch',
];

/** Filter-Gruppen im Dex. `cardio` kommt über die Kategorie. */
export const MUSCLE_GROUPS = [
  { id: 'chest', label: 'Brust', muscles: ['Brust'] },
  { id: 'back', label: 'Rücken', muscles: ['Oberer Rücken', 'Latissimus', 'Unterer Rücken'] },
  { id: 'shoulders', label: 'Schultern', muscles: ['Schultern'] },
  { id: 'arms', label: 'Arme', muscles: ['Bizeps', 'Trizeps'] },
  { id: 'legs', label: 'Beine', muscles: ['Quadrizeps', 'Beinbeuger', 'Gesäß', 'Waden', 'Adduktoren/Abduktoren'] },
  { id: 'core', label: 'Bauch', muscles: ['Bauch'] },
  { id: 'cardio', label: 'Cardio', muscles: [] },
];
export function groupOfMuscle(muscle) {
  const g = MUSCLE_GROUPS.find((x) => x.muscles.includes(muscle));
  return g ? g.id : null;
}
/** Gruppen-IDs einer Maschine (eine Maschine kann in mehreren Gruppen stehen). */
export function groupsOf(machine) {
  const ids = new Set();
  if (!machine) return [];
  if (machine.category === 'Cardio') ids.add('cardio');
  for (const m of machine.muscles || []) { const g = groupOfMuscle(m); if (g) ids.add(g); }
  return Array.from(ids);
}

export const CATEGORIES = ['Maschine', 'Kabelzug', 'Freihantel', 'Körpergewicht', 'Cardio'];

/** Trainingsarten für Kalender/Heute. `code` = 2 Buchstaben im Kästchen. */
export const TRAINING_TYPES = [
  { id: 'push', label: 'Push', code: 'PU' },
  { id: 'pull', label: 'Pull', code: 'PL' },
  { id: 'legs', label: 'Beine', code: 'BE' },
  { id: 'upper', label: 'Oberkörper', code: 'OK' },
  { id: 'full', label: 'Ganzkörper', code: 'GK' },
  { id: 'cardio', label: 'Cardio', code: 'CA' },
  { id: 'other', label: 'Sonstiges', code: 'SO' },
];
export const typeById = (id) => TRAINING_TYPES.find((t) => t.id === id) || null;
export const typeLabel = (id) => (typeById(id) || {}).label || '';
export const typeCode = (id) => (typeById(id) || {}).code || '';

/** Muskel-Eimer für die automatische Tagesart. */
export const PUSH_MUSCLES = ['Brust', 'Schultern', 'Trizeps'];
export const PULL_MUSCLES = ['Oberer Rücken', 'Latissimus', 'Unterer Rücken', 'Bizeps'];
export const LEG_MUSCLES = ['Quadrizeps', 'Beinbeuger', 'Gesäß', 'Waden', 'Adduktoren/Abduktoren'];

export const MEALS = [
  { id: 'breakfast', label: 'Frühstück' },
  { id: 'lunch', label: 'Mittag' },
  { id: 'dinner', label: 'Abend' },
  { id: 'snack', label: 'Snacks' },
];
export const mealLabel = (id) => (MEALS.find((m) => m.id === id) || MEALS[3]).label;
/** Mahlzeit nach Uhrzeit: <11 Frühstück · 11–14:29 Mittag · 14:30–17:29 Snacks · 17:30–21:59 Abend · ab 22 Snacks */
export function autoMeal(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 11) return 'breakfast';
  if (h < 14.5) return 'lunch';
  if (h < 17.5) return 'snack';
  if (h < 22) return 'dinner';
  return 'snack';
}

/** Name normalisieren – gleiche nameNorm = gleiche Maschine. */
export function nameNorm(s) {
  return String(s || '').toLowerCase().trim().replace(/\s+/g, ' ')
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
}

/** Standardliste – fürs manuelle Anlegen und als Namensvorschlag für die KI. */
export const STANDARD_MACHINES = [
  // Brust
  { name: 'Brustpresse', muscles: ['Brust', 'Trizeps', 'Schultern'], category: 'Maschine' },
  { name: 'Butterfly', muscles: ['Brust'], category: 'Maschine' },
  { name: 'Kabelzug Crossover', muscles: ['Brust'], category: 'Kabelzug' },
  { name: 'Bankdrücken', muscles: ['Brust', 'Trizeps', 'Schultern'], category: 'Freihantel' },
  // Rücken
  { name: 'Latzug', muscles: ['Latissimus', 'Bizeps'], category: 'Kabelzug' },
  { name: 'Rudermaschine', muscles: ['Oberer Rücken', 'Latissimus', 'Bizeps'], category: 'Maschine' },
  { name: 'Rudern Kabelzug', muscles: ['Oberer Rücken', 'Latissimus', 'Bizeps'], category: 'Kabelzug' },
  { name: 'T-Bar Rudern', muscles: ['Oberer Rücken', 'Latissimus'], category: 'Freihantel' },
  { name: 'Reverse Fly', muscles: ['Oberer Rücken', 'Schultern'], category: 'Maschine' },
  { name: 'Rückenstrecker', muscles: ['Unterer Rücken', 'Gesäß'], category: 'Maschine' },
  { name: 'Klimmzug-Assist', muscles: ['Latissimus', 'Bizeps'], category: 'Maschine' },
  { name: 'Kreuzheben', muscles: ['Unterer Rücken', 'Gesäß', 'Beinbeuger'], category: 'Freihantel' },
  // Schultern
  { name: 'Schulterpresse', muscles: ['Schultern', 'Trizeps'], category: 'Maschine' },
  { name: 'Seitheben-Maschine', muscles: ['Schultern'], category: 'Maschine' },
  // Arme
  { name: 'Bizeps-Curl-Maschine', muscles: ['Bizeps'], category: 'Maschine' },
  { name: 'Trizeps-Maschine', muscles: ['Trizeps'], category: 'Maschine' },
  { name: 'Trizepsdrücken Kabel', muscles: ['Trizeps'], category: 'Kabelzug' },
  { name: 'Dip-Assist', muscles: ['Trizeps', 'Brust'], category: 'Maschine' },
  { name: 'Kurzhantel-Curls', muscles: ['Bizeps'], category: 'Freihantel' },
  // Beine
  { name: 'Beinpresse', muscles: ['Quadrizeps', 'Gesäß', 'Beinbeuger'], category: 'Maschine' },
  { name: 'Hack Squat', muscles: ['Quadrizeps', 'Gesäß'], category: 'Maschine' },
  { name: 'Beinstrecker', muscles: ['Quadrizeps'], category: 'Maschine' },
  { name: 'Beinbeuger', muscles: ['Beinbeuger'], category: 'Maschine' },
  { name: 'Adduktoren', muscles: ['Adduktoren/Abduktoren'], category: 'Maschine' },
  { name: 'Abduktoren', muscles: ['Adduktoren/Abduktoren', 'Gesäß'], category: 'Maschine' },
  { name: 'Wadenheben', muscles: ['Waden'], category: 'Maschine' },
  { name: 'Hip Thrust', muscles: ['Gesäß', 'Beinbeuger'], category: 'Maschine' },
  { name: 'Multipresse', muscles: ['Quadrizeps', 'Gesäß'], category: 'Maschine' },
  { name: 'Kniebeugen', muscles: ['Quadrizeps', 'Gesäß', 'Beinbeuger'], category: 'Freihantel' },
  // Bauch
  { name: 'Bauchmaschine', muscles: ['Bauch'], category: 'Maschine' },
  // Cardio
  { name: 'Laufband', muscles: [], category: 'Cardio' },
  { name: 'Crosstrainer', muscles: [], category: 'Cardio' },
  { name: 'Rudergerät', muscles: [], category: 'Cardio' },
  { name: 'Fahrrad', muscles: [], category: 'Cardio' },
  { name: 'Stairmaster', muscles: [], category: 'Cardio' },
];

export const LIMITS = {
  weight: { min: 0, max: 500 },
  reps: { min: 1, max: 100 },
  grams: { min: 1, max: 5000 },
  kcal: { min: 0, max: 5000 },
  bodyKg: { min: 30, max: 300 },
};
