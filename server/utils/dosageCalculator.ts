/**
 * Conservative clinical dosing & formulation utilities.
 * Never invents missing dosage, never confuses strength (e.g. 500mg) with prescribed dose (e.g. 1 tablet),
 * and calculates total daily dose ONLY when single-dose quantity and daily frequency are unambiguous.
 */

export function extractFormulation(name: string, dose?: string, instructions?: string): string {
  const combined = `${name || ''} ${dose || ''} ${instructions || ''}`.toLowerCase();
  if (/\b(tab|tablet|tablets)\b/.test(combined)) return 'Tablet';
  if (/\b(cap|capsule|capsules)\b/.test(combined)) return 'Capsule';
  if (/\b(syrup|susp|suspension|oral solution|drops)\b/.test(combined)) return 'Oral Liquid / Syrup';
  if (/\b(inj|injection|vial|ampoule|iv|im)\b/.test(combined)) return 'Injection';
  if (/\b(inhaler|mdi|rotacap|nebulizer)\b/.test(combined)) return 'Inhaler / Respiratory';
  if (/\b(ointment|cream|gel|lotion)\b/.test(combined)) return 'Topical';
  if (/\b(eye drop|ear drop|nasal spray)\b/.test(combined)) return 'Drops / Spray';
  return 'Not Specified';
}

export function extractStrengthIfAbsent(name: string, existingStrength?: string): string {
  if (existingStrength && existingStrength.trim() && existingStrength.trim().toLowerCase() !== 'not specified') {
    return existingStrength.trim();
  }
  const m = String(name || '').match(/(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%|mg\/\d+\s*ml))/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : 'Not Specified';
}

function parseFrequencyMultiplier(frequency: string): number | null {
  const lower = String(frequency || '').trim().toLowerCase();
  if (!lower || lower === 'not specified') return null;

  // Ambiguous / variable / non-daily frequencies must NEVER be auto-calculated
  if (/\b(sos|prn|when required|as needed|if needed|stat|weekly|once a week|alternate|every other|taper)\b/.test(lower)) {
    return null;
  }

  // Numeric regimen pattern e.g. "1-0-1" -> handle separately if needed; here detect standard explicit frequency keywords
  if (/\b(od|once daily|once a day|1 time daily|daily once|hs|at bedtime|every 24 hours|q24h)\b/.test(lower)) return 1;
  if (/\b(bd|bid|twice daily|twice a day|2 times daily|two times daily|every 12 hours|q12h)\b/.test(lower)) return 2;
  if (/\b(tid|tds|three times daily|three times a day|3 times daily|thrice daily|every 8 hours|q8h)\b/.test(lower)) return 3;
  if (/\b(qid|four times daily|four times a day|4 times daily|every 6 hours|q6h)\b/.test(lower)) return 4;

  return null;
}

export function calculateSafeDailyDose(params: {
  prescribedDose?: string;
  frequency?: string;
  strength?: string;
}): string | null {
  const doseStr = String(params.prescribedDose || '').trim();
  const freqStr = String(params.frequency || '').trim();
  if (!doseStr || !freqStr) return null;

  const doseLower = doseStr.toLowerCase();
  if (doseLower === 'not specified' || doseLower.includes('uncertain')) return null;

  // Refuse ranges like "1-2 tablets" or "1 to 2"
  if (/\b\d+\s*(?:-|to)\s*\d+\b/i.test(doseStr)) return null;

  // Check explicit frequency multiplier first
  const mult = parseFrequencyMultiplier(freqStr);
  if (!mult) return null;

  // Match unambiguous single quantity + countable unit or ml/mg
  const m = doseStr.match(/^(\d+(?:\.\d+)?)\s*(tablet|tablets|tab|tabs|capsule|capsules|cap|caps|ml|puff|puffs|drop|drops)\b/i);
  if (!m) return null;

  const qty = Number(m[1]);
  if (!Number.isFinite(qty) || qty <= 0 || qty > 20) return null;

  const rawUnit = m[2].toLowerCase();
  const total = Number((qty * mult).toFixed(2));

  const singularMap: Record<string, [string, string]> = {
    tab: ['tablet', 'tablets'],
    tablet: ['tablet', 'tablets'],
    tablets: ['tablet', 'tablets'],
    cap: ['capsule', 'capsules'],
    capsule: ['capsule', 'capsules'],
    capsules: ['capsule', 'capsules'],
    ml: ['ml', 'ml'],
    puff: ['puff', 'puffs'],
    puffs: ['puff', 'puffs'],
    drop: ['drop', 'drops'],
    drops: ['drop', 'drops'],
  };
  const [sing, plur] = singularMap[rawUnit] || [rawUnit, rawUnit];
  const unitLabel = total === 1 ? sing : plur;

  const strengthNote =
    params.strength &&
    params.strength.trim().toLowerCase() !== 'not specified' &&
    !doseLower.includes(params.strength.trim().toLowerCase())
      ? ` (${params.strength.trim()} each)`
      : '';

  return `${total} ${unitLabel} per day${strengthNote}`;
}
