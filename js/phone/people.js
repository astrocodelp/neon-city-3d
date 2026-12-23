// Who can be in the phone. Invented people only. `joins` says when a thread appears:
// from the start, once their contract is near (or you wrote first), or with their first text.

export const FEED_NAME = 'Kerbglow';

export const PEOPLE = [
  { id: 'mara', name: 'Mara Chen', handle: 'mara_violethour', job: 'owner of the club Violet Hour', voice: 'short, dry, notices everything', joins: 'start', contract: 'after-hours-ledger' },
  { id: 'rook', name: 'Rook', handle: 'rook_wheels', job: 'mechanic at Torque Works', voice: 'plain, cars before feelings', joins: 'start', spot: 'Torque Works' },
  { id: 'patch', name: 'Patch', handle: 'patch_fixes', job: 'mechanic at the Harbor', voice: 'gruff, kind, talks of tools and boats', joins: 'contract', contract: 'harbor-ghost' },
  { id: 'dex', name: 'Dex Holloway', handle: 'dex_onair', job: 'information broker', voice: 'smooth, radio words, always selling', joins: 'contract', contract: 'dead-drop-frequency' },
  { id: 'victor', name: 'Victor Sato', handle: 'v_sato', job: 'executive', voice: 'exact, cold, no small talk', joins: 'contract', contract: 'heights-ransom' },
  { id: 'luna', name: 'Luna Reyes', handle: 'luna_eastside', job: 'street artist', voice: 'warm, of the street, neighbors first', joins: 'contract', contract: 'eastside-dawn' },
  { id: 'rin', name: 'Rin', handle: 'rin_counter', job: 'clerk at the market counter', voice: 'bored, honest', joins: 'text' },
  { id: 'ada', name: 'Ada Quill', handle: 'citywire', job: 'reporter', voice: 'careful with facts', joins: 'text' },
  // Automated senders and clue texts: they cannot be answered.
  { id: 'precinct', name: 'South Precinct', joins: 'text', auto: true },
  { id: 'credit', name: 'Harbor Credit', joins: 'text', auto: true },
  { id: 'unknown', name: 'Unknown number', joins: 'text', auto: true },
];

/** By id or by name: the story and street lanes know people by name. */
export const personById = who => PEOPLE.find(p => p.id === who || p.name === who) ?? null;
