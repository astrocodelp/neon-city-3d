// Original Neon City content written for the ElevenLabs voice pass (tools/gen-ai-assets.mjs).
// Pure data: the generator voices every entry, and the runtime (radio.js, ai-media.js) uses the
// same text as subtitles, so audio and on-screen text can never drift apart.
// All names, places, stations and products are invented for this game.

export const STATION = { name: 'NEON 88.7', show: 'Night Current', dj: 'Vesper', anchor: 'Ada Quill' };

// Police dispatch. crime: what triggers it; heat: minimum heat band (1 low, 2 medium, 3 high).
export const DISPATCH = [
  // vehicle theft
  { id: 'theft-1', crime: 'vehicle-theft', heat: 1, text: 'All units, carjacking in progress. Driver pulled from a sedan. Suspect is now mobile.' },
  { id: 'theft-2', crime: 'vehicle-theft', heat: 1, text: 'Dispatch to patrol. Stolen vehicle report, owner on scene and very upset. Watch the cross streets.' },
  { id: 'theft-3', crime: 'vehicle-theft', heat: 1, district: 'Neon Strip', text: 'Grand theft auto on the Neon Strip. Witnesses say the suspect waved before driving off.' },
  { id: 'theft-4', crime: 'vehicle-theft', heat: 1, district: 'The Harbor', text: 'Harbor units, a vehicle was taken near the container yard. Check the service roads.' },
  { id: 'theft-5', crime: 'vehicle-theft', heat: 2, text: 'Second vehicle theft in this sector tonight. Same description. Treat it as one suspect.' },
  { id: 'theft-6', crime: 'vehicle-theft', heat: 1, district: 'Eastside', text: 'Eastside patrol, a market van was just driven off with the keys still swinging. Respond code two.' },
  { id: 'theft-7', crime: 'vehicle-theft', heat: 2, district: 'Downtown Core', text: 'Downtown Core, stolen car heading toward the financial towers. Do not let it reach the tunnels.' },
  { id: 'theft-8', crime: 'vehicle-theft', heat: 3, text: 'Repeat offender behind the wheel again. Units, this one does not stop for lights.' },
  // assault and shots
  { id: 'shots-1', crime: 'assault', heat: 1, text: 'Reports of a pulse weapon discharged on a public street. Civilians are taking cover.' },
  { id: 'shots-2', crime: 'assault', heat: 1, text: 'Caller reports an assault on the sidewalk. Suspect is armed with an energy sidearm.' },
  { id: 'shots-3', crime: 'assault', heat: 2, district: 'Old Town', text: 'Old Town units, shots fired near the residential blocks. Lights and sirens.' },
  { id: 'shots-4', crime: 'assault', heat: 2, text: 'Multiple callers, same suspect, same weapon. All available units, converge on the signal.' },
  { id: 'shots-5', crime: 'assault', heat: 1, district: 'The Heights', text: 'Private security in The Heights reports a disturbance. They are requesting real police.' },
  { id: 'shots-6', crime: 'assault', heat: 3, text: 'This is escalating. Suspect is armed and moving. Clear the sidewalks, now.' },
  // assault on an officer
  { id: 'officer-1', crime: 'assault-officer', heat: 2, text: 'Officer down, officer down. Suspect fled the scene on foot. All units respond.' },
  { id: 'officer-2', crime: 'assault-officer', heat: 2, text: 'An officer took a stun pulse. Patrol, this is now a priority one.' },
  { id: 'officer-3', crime: 'assault-officer', heat: 3, text: 'Second officer assaulted tonight. Tactical is rolling. Nobody goes in alone.' },
  { id: 'officer-4', crime: 'assault-officer', heat: 2, district: 'Downtown Core', text: 'Downtown Core, attack on a patrol officer at the plaza. Seal the intersections.' },
  { id: 'officer-5', crime: 'assault-officer', heat: 3, text: 'Command authorizes full pursuit. Suspect is considered dangerous.' },
  // a death
  { id: 'death-1', crime: 'death', heat: 2, text: 'Medical units requested. A civilian is not breathing. Suspect is still in the area.' },
  { id: 'death-2', crime: 'death', heat: 3, text: 'We have a fatality. This is now a homicide investigation. Lock the district down.' },
  { id: 'death-3', crime: 'death', heat: 2, text: 'Coroner is en route. Witnesses say the shooter walked away calmly.' },
  { id: 'death-4', crime: 'death', heat: 3, district: 'Neon Strip', text: 'Body on the Neon Strip. The clubs are emptying. Keep the crowd back.' },
  // heist alarms, one per contract
  { id: 'heist-after-hours-ledger', crime: 'heist', heat: 1, heist: 'after-hours-ledger', text: 'Silent alarm at the After Dark nightclub. Possible break-in at the office level.' },
  { id: 'heist-harbor-ghost', crime: 'heist', heat: 1, heist: 'harbor-ghost', text: 'Harbor security reports a container seal broken. Nothing listed on the manifest. Odd.' },
  { id: 'heist-dead-drop-frequency', crime: 'heist', heat: 1, heist: 'dead-drop-frequency', text: 'Unauthorized access at a broadcast relay. The dead band just went quiet.' },
  { id: 'heist-heights-ransom', crime: 'heist', heat: 1, heist: 'heights-ransom', text: 'Power failure on a private grid in The Heights. Alarm company says it was not an accident.' },
  { id: 'heist-eastside-dawn', crime: 'heist', heat: 1, heist: 'eastside-dawn', text: 'Break-in reported at Neon Bank. Strange. The vault log shows money going in, not out.' },
  // pursuit escalation
  { id: 'pursuit-1', crime: 'pursuit', heat: 1, text: 'Unit four, eyes on the suspect vehicle. Keep your distance and call the turns.' },
  { id: 'pursuit-2', crime: 'pursuit', heat: 2, text: 'Suspect is running red lights. Pursuit is authorized. Watch the pedestrians.' },
  { id: 'pursuit-3', crime: 'pursuit', heat: 2, text: 'All units, suspect is heading for the harbor road. Block the bridge if you can.' },
  { id: 'pursuit-4', crime: 'pursuit', heat: 3, text: 'Air unit is up. We have a spotlight on the target. Do not lose this one.' },
  { id: 'pursuit-5', crime: 'pursuit', heat: 3, text: 'Every unit in the city is on this channel. Box them in at the next junction.' },
  { id: 'pursuit-6', crime: 'pursuit', heat: 2, text: 'Suspect just cut through an alley. Visual lost for a moment. Keep looking.' },
  // lost / clear
  { id: 'clear-1', crime: 'clear', heat: 1, text: 'Suspect lost. All units, return to patrol and stay alert.' },
  { id: 'clear-2', crime: 'clear', heat: 1, text: 'Search grid came up empty. Downgrading the call. Log it and move on.' },
  { id: 'clear-3', crime: 'clear', heat: 1, text: 'No sign of the vehicle. Somebody in this city is very good at disappearing.' },
  { id: 'clear-4', crime: 'clear', heat: 1, text: 'Dispatch to all units, stand down. We will get them next time.' },
  // routine chatter (ambient)
  { id: 'routine-1', crime: 'routine', heat: 0, text: 'Unit nine, noise complaint at the night market. Somebody is playing the same song for the fourth hour.' },
  { id: 'routine-2', crime: 'routine', heat: 0, text: 'Traffic unit, a signal is stuck on red at the Downtown loop. Please direct traffic until repair arrives.' },
  { id: 'routine-3', crime: 'routine', heat: 0, text: 'Patrol, check on a parked car with its hazards on outside the Heights gate. Probably nothing.' },
];

// Neon Radio segments. kind: dj | news | ad | traffic. after: an event tag that unlocks or
// prioritises the segment (see radio.js). speaker is a cast key from assets/ai/cast.json.
export const RADIO = [
  // DJ links
  { id: 'dj-1', kind: 'dj', speaker: 'dj', text: 'You are locked to NEON 88.7, Night Current. I am Vesper, and the rain is not stopping, so neither are we.' },
  { id: 'dj-2', kind: 'dj', speaker: 'dj', text: 'That one goes out to everyone driving with no particular place to be. Keep the wipers slow and the bass low.' },
  { id: 'dj-3', kind: 'dj', speaker: 'dj', text: 'It is late, the streets are wet, and somebody out there just made a very bad decision. Not you, of course. Never you.' },
  { id: 'dj-4', kind: 'dj', speaker: 'dj', text: 'Quick reminder from the station: the Harbor bridge sways in the wind. It is fine. Probably. Here is more music.' },
  { id: 'dj-5', kind: 'dj', speaker: 'dj', text: 'Night Current, all synth, no sleep. Call the request line if you can find a payphone that still works.' },
  { id: 'dj-6', kind: 'dj', speaker: 'dj', text: 'I can hear sirens through the studio window. Whoever you are, slow down. Or at least turn the radio up.', after: 'heat' },
  { id: 'dj-7', kind: 'dj', speaker: 'dj', text: 'Somebody just called in to say the Heights are dark. A whole hill of mansions, no lights. Sounds peaceful to me.', after: 'heist:heights-ransom:complete' },
  { id: 'dj-8', kind: 'dj', speaker: 'dj', text: 'Eastside is having a block party tonight. Murals, music, and free noodles. Tell them Vesper sent you.', after: 'heist:eastside-dawn:complete' },
  { id: 'dj-9', kind: 'dj', speaker: 'dj', text: 'Three in the morning. The hour when the city stops pretending. Here is something to drive to.' },
  { id: 'dj-10', kind: 'dj', speaker: 'dj', text: 'Welcome to everyone new in town tonight. Your apartment is small, your debt is big, and your radio is set to the right station.' },
  // news (Neon City Wire)
  { id: 'news-1', kind: 'news', speaker: 'anchor', text: 'Neon City Wire, I am Ada Quill. The After Dark nightclub confirms a break-in at its private office. Owner Mara Chen says nothing of value was taken, then declined further questions.', after: 'heist:after-hours-ledger:complete' },
  { id: 'news-2', kind: 'news', speaker: 'anchor', text: 'At the harbor, a container that officially never existed has been found empty. Community groups say a set of seized hard drives has been returned to their owners overnight.', after: 'heist:harbor-ghost:complete' },
  { id: 'news-3', kind: 'news', speaker: 'anchor', text: 'The pirate broadcast that read private debts on a dead frequency has gone silent. Regulators say they had nothing to do with it. Listeners say good riddance.', after: 'heist:dead-drop-frequency:complete' },
  { id: 'news-4', kind: 'news', speaker: 'anchor', text: 'A power failure across three private estates in The Heights. Residents report their security systems recorded nothing at all. Investigators call it a professional job.', after: 'heist:heights-ransom:complete' },
  { id: 'news-5', kind: 'news', speaker: 'anchor', text: 'Good news from Eastside. A community fund reported stolen last month has reappeared in the market ledger, with interest. Organizer Luna Reyes says the mural goes up tonight.', after: 'heist:eastside-dawn:complete' },
  { id: 'news-6', kind: 'news', speaker: 'anchor', text: 'Police report a spike in vehicle thefts tonight. Residents are urged to lock their cars and, apparently, to stop leaving them running.', after: 'crime:vehicle-theft' },
  { id: 'news-7', kind: 'news', speaker: 'anchor', text: 'A high speed pursuit through the city center ended without an arrest. Police say the suspect simply vanished. Witnesses describe the driving as rude but impressive.', after: 'crime:clear' },
  { id: 'news-8', kind: 'news', speaker: 'anchor', text: 'City council will vote this week on a midnight curfew for the Neon Strip. Club owners call it the end of nightlife. Residents call it the end of noise.' },
  { id: 'news-9', kind: 'news', speaker: 'anchor', text: 'Weather for the city: rain, followed by rain, with a strong chance of more rain. Visibility poor, neon excellent.' },
  { id: 'news-10', kind: 'news', speaker: 'anchor', text: 'Reports of shots fired downtown tonight. Police ask anyone with information to come forward, and everyone else to stay indoors.', after: 'crime:assault' },
  // fictional ads
  { id: 'ad-1', kind: 'ad', speaker: 'announcer', text: 'Halcyon Umbrellas. Because in this city, it is always raining on someone. Find us under any awning on the Neon Strip.' },
  { id: 'ad-2', kind: 'ad', speaker: 'announcer', text: 'Overclock Energy Gum. Stay awake for the night shift, the double shift, and whatever comes after. Chew responsibly.' },
  { id: 'ad-3', kind: 'ad', speaker: 'announcer', text: 'Lumen Auto Glass. Cracked windshield? Mysterious dents? We do not ask questions. Open all night in Old Town.' },
  { id: 'ad-4', kind: 'ad', speaker: 'announcer', text: 'Paper Moon Insurance. We cover floods, fires and freak accidents. Car chases are, regrettably, not an accident.' },
  { id: 'ad-5', kind: 'ad', speaker: 'announcer', text: 'The Eastside Night Market. Noodles, spare parts and second-hand dreams. Cash only. Bring an umbrella.' },
  { id: 'ad-6', kind: 'ad', speaker: 'announcer', text: 'Second Shift Laundromat. Wash, dry, fold, forget. Whatever is on that jacket, it is coming out.' },
  // traffic
  { id: 'traffic-1', kind: 'traffic', speaker: 'dj', text: 'Traffic check. The Downtown loop is moving, the harbor road is flooded, and somebody parked a van across two lanes in Old Town. Classic.' },
  { id: 'traffic-2', kind: 'traffic', speaker: 'dj', text: 'Police are stacked up around the Neon Strip right now. If you value your evening, take the long way round.', after: 'heat' },
  { id: 'traffic-3', kind: 'traffic', speaker: 'dj', text: 'Roadworks at the Heights gate again. Same hole, same cones, same three workers looking at it.' },
  { id: 'traffic-4', kind: 'traffic', speaker: 'dj', text: 'Clear roads across the city right now. Rare. Enjoy it while it lasts.' },
];

// Voicemail from the fixer, played on the briefing card when a contract is accepted.
export const VOICEMAILS = {
  'after-hours-ledger': { speaker: 'mara', text: 'It is Mara. The ledger sits in my private office at After Dark. Photograph the guest list, loop the cameras, take the book. Staff entrances only. Leave my customers out of it, and I will remember that you did.' },
  'harbor-ghost': { speaker: 'patch', text: 'Patch here. The ghost container docks tonight. Copy the manifest, crack the seal, get those drives out before somebody wipes the paperwork. Bring a car. Something with a trunk that closes.' },
  'dead-drop-frequency': { speaker: 'dex', text: 'You are listening to Dex. The transmitter reads another street of debts at midnight. Tune the relay, clone the codes, pull the core. Keep the recordings. Silence without proof is just a favour to the wrong people.' },
  'heights-ransom': { speaker: 'victor', text: 'Victor Sato. An archive of purchased debts sits behind an executive key and a private grid. Clone the key, blind the grid, copy the archive. Copy, not delete. I prefer leverage to wreckage.' },
  'eastside-dawn': { speaker: 'luna', text: 'Hey, it is Luna. They moved our fund through a showroom account. Grab the paint and the plans, recover the money, put the real ledger back. Nobody gets hurt. Then we light the mural together.' },
};

// Short pedestrian barks. ctx: idle | flee | car | theft | weapon | rain.
export const BARKS = [
  { id: 'idle-1', ctx: 'idle', voice: 'ped1', text: 'Another night, another double shift.' },
  { id: 'idle-2', ctx: 'idle', voice: 'ped2', text: 'Have you seen the rent on the Strip lately?' },
  { id: 'idle-3', ctx: 'idle', voice: 'ped3', text: 'I swear this rain has been falling since I was born.' },
  { id: 'idle-4', ctx: 'idle', voice: 'ped4', text: 'Excuse me. Coming through.' },
  { id: 'idle-5', ctx: 'idle', voice: 'ped5', text: 'Nice night for a walk. If you like puddles.' },
  { id: 'idle-6', ctx: 'idle', voice: 'ped6', text: 'Do not look at me like that. I am late.' },
  { id: 'idle-7', ctx: 'idle', voice: 'ped1', text: 'The noodle place on Eastside is open again. Best news all week.' },
  { id: 'idle-8', ctx: 'idle', voice: 'ped3', text: 'Somebody keeps reading names on the radio. Creepy.' },
  { id: 'flee-1', ctx: 'flee', voice: 'ped2', text: 'He has a weapon! Run!' },
  { id: 'flee-2', ctx: 'flee', voice: 'ped4', text: 'Get down! Everybody get down!' },
  { id: 'flee-3', ctx: 'flee', voice: 'ped5', text: 'Not again. Not on this street.' },
  { id: 'flee-4', ctx: 'flee', voice: 'ped6', text: 'Somebody call the police!' },
  { id: 'flee-5', ctx: 'flee', voice: 'ped1', text: 'I did not see anything, I swear!' },
  { id: 'car-1', ctx: 'car', voice: 'ped3', text: 'Hey! Watch where you are driving!' },
  { id: 'car-2', ctx: 'car', voice: 'ped4', text: 'This is a sidewalk, genius!' },
  { id: 'car-3', ctx: 'car', voice: 'ped2', text: 'Slow down! There are kids around here!' },
  { id: 'car-4', ctx: 'car', voice: 'ped6', text: 'Learn to drive!' },
  { id: 'car-5', ctx: 'car', voice: 'ped5', text: 'Whoa! That was way too close!' },
  { id: 'theft-1', ctx: 'theft', voice: 'ped1', text: 'Hey! That is my car!' },
  { id: 'theft-2', ctx: 'theft', voice: 'ped4', text: 'Stop! Thief! Somebody stop them!' },
  { id: 'theft-3', ctx: 'theft', voice: 'ped2', text: 'I just made the last payment on that!' },
  { id: 'theft-4', ctx: 'theft', voice: 'ped6', text: 'Unbelievable. In broad neon light.' },
  { id: 'weapon-1', ctx: 'weapon', voice: 'ped5', text: 'Is that thing real? Put it away.' },
  { id: 'weapon-2', ctx: 'weapon', voice: 'ped3', text: 'Easy. Easy. I do not want any trouble.' },
  { id: 'weapon-3', ctx: 'weapon', voice: 'ped1', text: 'You are going to get somebody hurt.' },
  { id: 'weapon-4', ctx: 'weapon', voice: 'ped4', text: 'Nope. Nope. I am going the other way.' },
  { id: 'rain-1', ctx: 'rain', voice: 'ped2', text: 'Forgot my umbrella. Again.' },
  { id: 'rain-2', ctx: 'rain', voice: 'ped6', text: 'At least the rain makes the signs look pretty.' },
  { id: 'rain-3', ctx: 'rain', voice: 'ped3', text: 'My shoes are never going to dry.' },
  { id: 'rain-4', ctx: 'rain', voice: 'ped5', text: 'Neon and rain. Story of this city.' },
];

// Intro narration for the title cinematic (assets/ai/video/intro.mp4).
export const INTRO = [
  { id: 'intro-1', speaker: 'narrator', text: 'Neon City never sleeps. It just changes who it is robbing.' },
  { id: 'intro-2', speaker: 'narrator', text: 'Someone bought your debt, and signed your name on it. Five people know where the money went.' },
];
