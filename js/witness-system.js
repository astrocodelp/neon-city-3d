// Crime witnessing. Pure rules so the random part of police response is testable without the game.
//
// A crime is only reported if somebody who can see it reacts. Police who are close and have
// line of sight may notice; otherwise a nearby civilian may call it in. An official sighting is
// full heat (`seen: true`), a civilian report is the reduced unwitnessed value, and no report
// adds no heat at all. Crimes committed against a police officer are always official.

export const WITNESS_RULES = {
  'vehicle-theft': { policeRadius: 38, policeNotice: 0.55, bystanderRadius: 24, bystanderReport: 0.45 },
  assault: { policeRadius: 46, policeNotice: 0.8, bystanderRadius: 30, bystanderReport: 0.6 },
  'assault-officer': { policeRadius: 0, policeNotice: 1, bystanderRadius: 0, bystanderReport: 0 },
  death: { policeRadius: 46, policeNotice: 0.9, bystanderRadius: 30, bystanderReport: 0.75 },
  'ped-hit': { policeRadius: 38, policeNotice: 0.7, bystanderRadius: 26, bystanderReport: 0.6 },
};

const position = entry => entry?.position || entry;
const near = (list, x, z, radius, lineOfSight) => {
  const out = [];
  for (const entry of list || []) {
    const p = position(entry);
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    if (Math.hypot(p.x - x, p.z - z) <= radius && lineOfSight(p, { x, z })) out.push(p);
  }
  return out;
};

export function assessCrime({
  type,
  x = 0,
  z = 0,
  police = [],
  civilians = [],
  lineOfSight = () => true,
  random = Math.random,
  officerVictim = false,
} = {}) {
  const rule = WITNESS_RULES[type];
  if (officerVictim || type === 'assault-officer') {
    return { seen: true, reported: true, source: 'officer', witnesses: 1 };
  }
  if (!rule) return { seen: false, reported: false, source: 'none', witnesses: 0 };
  const los = (a, b) => {
    try { return lineOfSight(a, b) !== false; } catch { return true; }
  };
  const officers = near(police, x, z, rule.policeRadius, los);
  for (let i = 0; i < officers.length; i++) {
    if (random() < rule.policeNotice) return { seen: true, reported: true, source: 'police', witnesses: officers.length };
  }
  const bystanders = near(civilians, x, z, rule.bystanderRadius, los);
  // One roll for the whole crowd, capped: a busy corner is risky but never certain to call.
  const n = bystanders.length;
  if (n && random() < Math.min(0.8, 1 - (1 - rule.bystanderReport) ** n)) return { seen: false, reported: true, source: 'civilian', witnesses: n };
  return { seen: false, reported: false, source: 'none', witnesses: officers.length + bystanders.length };
}