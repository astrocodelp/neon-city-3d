import { DISTRICTS, OUTER_DISTRICTS } from './districts.js';

export const SKILLS = {
  driving: {name: 'Driving', source: 'Finish street jobs that require a vehicle.'},
  endurance: {name: 'Endurance', source: 'Explore districts, work studio shifts, or complete deliveries and stakeouts.'},
  communication: {name: 'Communication', source: 'Make a dialogue choice with a new contact or buy a home.'},
  technology: {name: 'Technology', source: 'Complete story contracts or beat Pixel Arena score milestones.'},
};

export const PERKS = [
  {id: 'brake-control', title: 'Brake Control', skill: 'driving', training: 32, level: 2, detail: 'The brake pedal slows vehicles 20% faster.'},
  {id: 'conditioning', title: 'Conditioning', skill: 'endurance', training: 36, level: 2, detail: 'Sprint 10% faster on foot.'},
  {id: 'recovery', title: 'Recovery', skill: 'endurance', training: 70, level: 3, requires: 'conditioning', detail: 'Sleeping restores up to 10 extra health.'},
  {id: 'goodwill', title: 'Neighborhood Goodwill', skill: 'communication', training: 30, level: 2, detail: 'Earn 2 Community when you make your first dialogue choice with a new contact.'},
  {id: 'shield-buffer', title: 'Shield Buffer', skill: 'technology', training: 45, level: 2, detail: 'Start Pixel Arena with four shields.'},
];

const STORY_NAMES = new Set(DISTRICTS.map(district => district.name));
export const ACHIEVEMENTS = [
  {id: 'explorer', title: 'City Explorer', description: 'Visit all seven districts.', target: DISTRICTS.length, count: data => data.districts.filter(name => STORY_NAMES.has(name)).length},
  {id: 'shift', title: 'Clocked In', description: 'Work a shift at Signal Works.', target: 1, count: data => data.shifts},
  {id: 'homeowner', title: 'Homeowner', description: 'Buy an additional home.', target: 1, count: data => data.properties.length},
  {id: 'contracts', title: 'Contract Closer', description: 'Finish three different story contracts.', target: 3, count: data => data.contracts.length},
  {id: 'street-work', title: 'Street Professional', description: 'Complete five street jobs.', target: 5, count: data => data.jobs},
  {id: 'contacts', title: 'Good Company', description: 'Make dialogue choices with three different contacts.', target: 3, count: data => data.contacts.length},
  {id: 'arcade', title: 'Arcade Regular', description: 'Score at least 250 in Pixel Arena.', target: 250, count: data => data.arcade},
  {id: 'skill', title: 'Practice Pays', description: 'Unlock your first perk.', target: 1, count: data => data.perks.length},
];

const DISTRICT_NAMES = new Set([...DISTRICTS, ...OUTER_DISTRICTS].map(district => district.name));
const SCORE_MARKS = [100, 250, 500, 1000];
const XP_PER_LEVEL = 60;
const integer = value => Number.isSafeInteger(value) ? Math.max(0, Math.min(1000000, value)) : 0;
const unique = value => [...new Set(Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.length <= 80) : [])].slice(0, 100);

export function readProgression(saved) {
  const xp = Object.fromEntries(Object.keys(SKILLS).map(skill => [skill, integer(saved?.xp?.[skill])]));
  const data = {
    xp, districts: unique(saved?.districts).filter(name => DISTRICT_NAMES.has(name)),
    contacts: unique(saved?.contacts), properties: unique(saved?.properties), contracts: unique(saved?.contracts),
    jobs: integer(saved?.jobs), shifts: integer(saved?.shifts), lastShiftDay: integer(saved?.lastShiftDay), arcade: integer(saved?.arcade),
    perks: [], earned: {},
  };
  const perks = unique(saved?.perks);
  for (const perk of PERKS) {
    if (perks.includes(perk.id) && !perkRequirement(data, perk)) data.perks.push(perk.id);
  }
  for (const {id} of ACHIEVEMENTS) {
    const day = integer(saved?.earned?.[id]);
    if (day > 0) data.earned[id] = day;
  }
  return data;
}

export function levelInfo(data) {
  const xp = Object.values(data.xp).reduce((sum, value) => sum + value, 0);
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  return {xp, level, goal: level * XP_PER_LEVEL, progress: xp % XP_PER_LEVEL,
    step: XP_PER_LEVEL, points: level - 1 - data.perks.length};
}

export function perkRequirement(data, perk) {
  if (data.perks.includes(perk.id)) return 'Unlocked';
  const {level, points} = levelInfo(data);
  if (level < perk.level) return 'Reach level ' + perk.level;
  if (data.xp[perk.skill] < perk.training) return 'Earn ' + perk.training + ' ' + SKILLS[perk.skill].name + ' XP';
  if (perk.requires && !data.perks.includes(perk.requires)) return 'Unlock ' + PERKS.find(item => item.id === perk.requires).title;
  return points > 0 ? '' : 'Earn a skill point';
}

function stamp(data, day) {
  if (!integer(day)) return data;
  const earned = {...data.earned};
  for (const achievement of ACHIEVEMENTS) {
    if (!earned[achievement.id] && achievement.count(data) >= achievement.target) earned[achievement.id] = day;
  }
  return {...data, earned};
}

function collect(data, field, value) {
  if (typeof value !== 'string' || !value || value.length > 80 || data[field].length >= 100 || data[field].includes(value)) return null;
  return {...data, [field]: [...data[field], value]};
}

export function createProgression(saved) {
  let data = readProgression(saved);
  return {
    get data() { return data; },
    restore(value) { data = readProgression(value); },
    has(id) { return data.perks.includes(id); },
    award(kind, value, day) {
      let next, skill, amount;
      switch (kind) {
        case 'district':
          if (!DISTRICT_NAMES.has(value)) return false;
          next = collect(data, 'districts', value); skill = 'endurance'; amount = 18; break;
        case 'contact':
          next = collect(data, 'contacts', value); skill = 'communication'; amount = 16; break;
        case 'property':
          next = collect(data, 'properties', value); skill = 'communication'; amount = 24; break;
        case 'contract':
          next = collect(data, 'contracts', value); skill = 'technology'; amount = 55; break;
        case 'job':
          next = {...data, jobs: integer(data.jobs + 1)};
          skill = ['steal', 'getaway', 'tail'].includes(value) ? 'driving' : 'endurance';
          amount = 32; break;
        case 'shift':
          if (!integer(day) || day <= data.lastShiftDay) return false;
          next = {...data, lastShiftDay: day, shifts: integer(data.shifts + 1)}; skill = 'endurance'; amount = 24; break;
        case 'arcade':
          if (integer(value) <= data.arcade) return false;
          next = {...data, arcade: integer(value)};
          skill = 'technology'; amount = SCORE_MARKS.filter(mark => mark > data.arcade && mark <= next.arcade).length * 24; break;
        default: return false;
      }
      if (!next) return false;
      data = stamp({...next, xp: {...data.xp, [skill]: integer(data.xp[skill] + amount)}}, day);
      return true;
    },
    unlock(id, day, save) {
      const perk = PERKS.find(item => item.id === id);
      if (!perk) return 'Unknown perk.';
      const requirement = perkRequirement(data, perk);
      if (requirement) return requirement + '.';
      const previous = data;
      data = stamp({...data, perks: [...data.perks, id]}, day);
      if (save()) return perk.title + ' unlocked.';
      data = previous;
      return 'Save unavailable. Your skill point is still available.';
    },
  };
}
