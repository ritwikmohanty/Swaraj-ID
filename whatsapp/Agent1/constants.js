/**
 * Agent 1: Kaam Dhundo (Job Finder) — Constants
 * 
 * Skill aliases, city aliases, and default wage tiers
 * for normalizing free-form Hindi/English input.
 */

// ── Skill Aliases ────────────────────────────────────────────────────
// Maps informal Hindi/English terms to canonical skill names.
const SKILL_ALIASES = {
  // Construction
  'construction': 'Construction',
  'building': 'Construction',
  'imaarat': 'Construction',
  'nirman': 'Construction',
  'mistri': 'Construction',
  'mason': 'Construction',
  'raaj mistri': 'Construction',
  'rajmistri': 'Construction',

  // Concrete / Foundation
  'concrete': 'Concrete Pouring',
  'concrete pouring': 'Concrete Pouring',
  'foundation': 'Concrete Pouring',
  'neev': 'Concrete Pouring',
  'dhalaai': 'Concrete Pouring',

  // Painting
  'painting': 'Painting',
  'painter': 'Painting',
  'paint': 'Painting',
  'rang': 'Painting',
  'rangaai': 'Painting',
  'colour': 'Painting',
  'color': 'Painting',

  // Plumbing
  'plumbing': 'Plumbing',
  'plumber': 'Plumbing',
  'nalon': 'Plumbing',
  'paani': 'Plumbing',
  'pipe': 'Plumbing',
  'pipeline': 'Plumbing',

  // Electrical
  'electrical': 'Electrical',
  'electrician': 'Electrical',
  'bijli': 'Electrical',
  'wiring': 'Electrical',
  'electric': 'Electrical',

  // Carpentry
  'carpentry': 'Carpentry',
  'carpenter': 'Carpentry',
  'lakdi': 'Carpentry',
  'badhai': 'Carpentry',
  'wood': 'Carpentry',
  'furniture': 'Carpentry',

  // Welding
  'welding': 'Welding',
  'welder': 'Welding',
  'weld': 'Welding',
  'loha': 'Welding',

  // Tile / Flooring
  'tile': 'Tiling',
  'tiles': 'Tiling',
  'tiling': 'Tiling',
  'flooring': 'Tiling',
  'floor': 'Tiling',

  // Driving
  'driving': 'Driving',
  'driver': 'Driving',
  'chalana': 'Driving',
  'gaadi': 'Driving',

  // Demolition
  'demolition': 'Demolition',
  'todna': 'Demolition',
  'tod phod': 'Demolition',

  // House / Domestic
  'ghar ka kaam': 'Domestic',
  'domestic': 'Domestic',
  'safai': 'Domestic',
  'cleaning': 'Domestic',

  // General Labour
  'labour': 'General Labour',
  'mazdoor': 'General Labour',
  'mazdoori': 'General Labour',
  'helper': 'General Labour',
  'general': 'General Labour',
  'kuli': 'General Labour',
  'coolie': 'General Labour'
};

// ── City Aliases ─────────────────────────────────────────────────────
const CITY_ALIASES = {
  'mumbai': 'Mumbai',
  'bombay': 'Mumbai',
  'bambai': 'Mumbai',

  'delhi': 'Delhi',
  'dilli': 'Delhi',
  'new delhi': 'Delhi',
  'nai dilli': 'Delhi',

  'pune': 'Pune',
  'poona': 'Pune',

  'bangalore': 'Bangalore',
  'bengaluru': 'Bangalore',

  'hyderabad': 'Hyderabad',

  'chennai': 'Chennai',
  'madras': 'Chennai',

  'kolkata': 'Kolkata',
  'calcutta': 'Kolkata',

  'ahmedabad': 'Ahmedabad',

  'surat': 'Surat',

  'jaipur': 'Jaipur',

  'lucknow': 'Lucknow',

  'nagpur': 'Nagpur',

  'nashik': 'Nashik',
  'nasik': 'Nashik',

  'thane': 'Thane',

  'navi mumbai': 'Navi Mumbai',

  'indore': 'Indore',

  'bhopal': 'Bhopal',

  'patna': 'Patna',

  'vadodara': 'Vadodara',
  'baroda': 'Vadodara',

  'gurgaon': 'Gurgaon',
  'gurugram': 'Gurgaon',

  'noida': 'Noida',

  'faridabad': 'Faridabad',

  'ghaziabad': 'Ghaziabad'
};

// ── Wage Tiers Based on Swaraj Score ─────────────────────────────────
const WAGE_TIERS = {
  skilled:     { min: 700, label: 'Skilled',     range: 'Rs 1,000–1,200/day' },
  semiSkilled: { min: 500, label: 'Semi-Skilled', range: 'Rs 800–1,000/day' },
  entry:       { min: 0,   label: 'Entry',        range: 'Rs 600–800/day' }
};

function getWageTier(score) {
  if (score >= WAGE_TIERS.skilled.min)     return WAGE_TIERS.skilled;
  if (score >= WAGE_TIERS.semiSkilled.min) return WAGE_TIERS.semiSkilled;
  return WAGE_TIERS.entry;
}

// ── Normalize skill from free text ───────────────────────────────────
function normalizeSkill(raw) {
  if (!raw) return null;
  const t = raw.toLowerCase().trim();
  if (SKILL_ALIASES[t]) return SKILL_ALIASES[t];
  // Partial match
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    if (t.includes(alias) || alias.includes(t)) return canonical;
  }
  // Capitalize first letter as fallback
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

// ── Normalize city from free text ────────────────────────────────────
function normalizeCity(raw) {
  if (!raw) return null;
  const t = raw.toLowerCase().trim();
  if (CITY_ALIASES[t]) return CITY_ALIASES[t];
  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    if (t.includes(alias) || alias.includes(t)) return canonical;
  }
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

module.exports = {
  SKILL_ALIASES,
  CITY_ALIASES,
  WAGE_TIERS,
  getWageTier,
  normalizeSkill,
  normalizeCity
};
