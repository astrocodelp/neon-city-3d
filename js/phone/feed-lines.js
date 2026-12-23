// Every scripted word in Kerbglow. None of it is voiced. A line with a {slot} is used only when
// the slot can be filled. Residents are invented, like everybody else in this phone.

export const RESIDENTS = [
  { id: 'late_tram', name: 'Late Tram', sign: 'tram', bio: 'Drives the night line. Tired of detours.' },
  { id: 'noodle_ledger', name: 'Noodle Ledger', sign: 'bowl', bio: 'Stall owner by the market. Counts everything.' },
  { id: 'roof_cat_nc', name: 'Roof Cat', sign: 'cat', bio: 'Sees all of it from above. Stays calm.' },
  { id: 'sidewalk_judge', name: 'Sidewalk Judge', sign: 'pen', bio: 'Complains. Scores out of ten.' },
  { id: 'kerb_poet', name: 'Kerb Poet', sign: 'moon', bio: 'Two short lines at a time.' },
  { id: 'two_blocks_over', name: 'Two Blocks Over', sign: 'pin', bio: 'Always nearly there when it happens.' },
];

export const CITY = {
  chase: [
    { w: 'late_tram', x: '{stars} stars over {district} and my stop is closed again. I would like to speak to whoever is driving.' },
    { w: 'kerb_poet', x: 'Blue light on wet stone.\nSomebody is late for everything.' },
    { w: 'sidewalk_judge', x: 'Sirens in {district}. Driving: three out of ten. Commitment: nine.' },
    { w: 'two_blocks_over', x: 'Heard sirens in {district}. Ran there. It had already left.' },
    { w: 'roof_cat_nc', x: 'Lights going round in {district}. From up here it is almost pretty.' },
    { w: 'noodle_ledger', x: 'A chase past the stall. Two customers left without paying.' },
    { w: 'late_tram', x: 'The police want the road in {district}. So did I, for my timetable.' },
  ],
  crash: [
    { w: 'sidewalk_judge', x: 'Parking in {district}: two out of ten. The wall gets a nine.' },
    { w: 'two_blocks_over', x: 'Heard a crash in {district}. I was two blocks over. I am always two blocks over.' },
    { w: 'roof_cat_nc', x: 'Something met something in {district}. Both will recover.' },
    { w: 'late_tram', x: 'Loud noise in {district}. Not mine. Mine sounds sadder.' },
    { w: 'noodle_ledger', x: 'Bang outside. Three bowls spilled. I have written them down.' },
    { w: 'kerb_poet', x: 'Glass on the kerb.\nThe night keeps every piece.' },
  ],
  arrest: [
    { w: 'noodle_ledger', x: 'One arrest in {district}, four bowls sold to the people watching.' },
    { w: 'roof_cat_nc', x: 'They put him in the car gently. The rain did the rest.' },
    { w: 'sidewalk_judge', x: 'Arrest in {district}. Exit: one out of ten.' },
    { w: 'two_blocks_over', x: 'Someone got taken in near {district}. I arrived for the tail lights.' },
    { w: 'late_tram', x: 'Saw a driver led away. My tram did not even slow down.' },
    { w: 'kerb_poet', x: 'A door shuts, blue.\nThe street goes back to its rain.' },
  ],
  holdup: [
    { w: 'noodle_ledger', x: 'Someone emptied the till at {shop}. The clerk is fine. The till is not.' },
    { w: 'sidewalk_judge', x: 'Robbery at {shop}. Manners: zero out of ten.' },
    { w: 'roof_cat_nc', x: 'Quick feet out of {shop}. I watched them the whole way.' },
    { w: 'two_blocks_over', x: 'Alarm at {shop}. I was nearly there. Again.' },
    { w: 'late_tram', x: 'Alarm going at {shop}. The whole tram turned to look.' },
  ],
  contract: [
    { w: 'roof_cat_nc', x: 'Lights went out, lights came on, and something in {district} is where it belongs.' },
    { w: 'noodle_ledger', x: 'Quiet men are buying soup tonight. Somebody finished something big.' },
    { w: 'kerb_poet', x: 'A debt moves in the dark.\nOne window in {district} goes out.' },
    { w: 'two_blocks_over', x: 'Something big happened in {district}. I missed it by a street.' },
    { w: 'sidewalk_judge', x: 'Whatever that was in {district}, it was tidy. Eight out of ten.' },
    { w: 'late_tram', x: 'Three black cars and one very calm face. Somebody had a good night.' },
  ],
  job: [
    { w: 'late_tram', x: 'A courier passed my tram. My tram was moving.' },
    { w: 'noodle_ledger', x: 'Delivery at my door on time. I checked the clock twice.' },
    { w: 'sidewalk_judge', x: 'Fast run through {district}. Seven out of ten, one for the puddle.' },
    { w: 'roof_cat_nc', x: 'A small car threading {district}. It knew where it was going.' },
    { w: 'two_blocks_over', x: 'Someone just drove past very quickly and looked pleased about it.' },
    { w: 'kerb_poet', x: 'Headlights, a parcel.\nSomebody sleeps easier.' },
  ],
  clip: [
    { w: 'sidewalk_judge', x: 'I have it on video. Camera work: one out of ten. Drama: ten.' },
    { w: 'two_blocks_over', x: 'There is a clip. I am not in it. I was nearly in it.' },
    { w: 'roof_cat_nc', x: 'Someone filmed it. From my angle it looked better.' },
    { w: 'late_tram', x: 'Everyone on my tram is watching the same clip. Nobody is watching the doors.' },
    { w: 'noodle_ledger', x: 'Watched the clip nine times. Sold nothing while doing it.' },
  ],
  calm: [
    { w: 'kerb_poet', x: '{hour}. The city breathes out.\nNobody writes it down.' },
    { w: 'noodle_ledger', x: 'Quiet hour. Free egg for whoever says something nice about the soup.' },
    { w: 'late_tram', x: 'Line clear, seats warm, nobody on fire. I do not trust it.' },
    { w: 'roof_cat_nc', x: 'Still night over {district}. I recommend the roof by the sign.' },
    { w: 'sidewalk_judge', x: 'No noise, no nonsense. Six out of ten. I am bored.' },
    { w: 'two_blocks_over', x: 'Nothing happening here, so I assume it is happening elsewhere.' },
    { w: 'noodle_ledger', x: 'Rain sells soup. Today I have counted forty one umbrellas.' },
    { w: 'late_tram', x: '{hour} on the night line. One passenger, asleep, very good company.' },
    { w: 'kerb_poet', x: 'Pink sign in a puddle.\nIt looks better down there.' },
    { w: 'roof_cat_nc', x: 'Steam off the vents, neon off the glass. Stay a minute.' },
  ],
};

// What comes back under your posts, by what the post was about and how the writer feels.
export const REPLIES = {
  car: { kind: ['Smooth lines tonight.', 'That one deserves a wash.'], dry: ['Bold of you to call that parking.'], curious: ['Which garage did that?'], cross: ['Some of us are trying to cross, @you.'] },
  people: { kind: ['Good to know somebody looks around.'], dry: ['People. There are a lot of them.'], curious: ['Anyone I know?'], cross: ['Leave people out of your feed.'] },
  food: { kind: ['Now I am hungry. Thank you.'], dry: ['Soup is not news.', 'Count the bowls before you praise them.'], curious: ['Which stall?'], cross: ['I queued for that and got nothing.'] },
  police: { kind: ['Stay safe out there.'], dry: ['Very brave, posting that.'], curious: ['Are they still around?'], cross: ['Some of us like the police less quiet.'] },
  night: { kind: ['This made my shift shorter.', 'Same sky here. Good one.'], dry: ['Night again. Who knew.'], curious: ['Is that the crane by pier four?'], cross: ['Some of us are trying to sleep, @you.'] },
  art: { kind: ['The wall says thank you.', 'Keep this one.'], dry: ['Art is what you call paint you like.'], curious: ['Who painted it?'], cross: ['Paint over it. I dare you.'] },
  thanks: { kind: ['You are welcome. Probably.', 'That is a nice thing to read at night.'], dry: ['Somebody is in a good mood.'], curious: ['What did they fix?'], cross: ['Nobody ever thanks me.'] },
  complaint: { kind: ['I hear you. Same here.'], dry: ['File it with the rain.', 'Noted. Nothing will happen.'], curious: ['Where was this?'], cross: ['Yes. Finally somebody says it.'] },
  district: { kind: ['Best part of town, on a good night.'], dry: ['Still standing, then.'], curious: ['What street is that?'], cross: ['Do not send tourists. We are full.'] },
  none: { kind: ['Saw this and liked it.', 'More of these.'], dry: ['A post. Remarkable.', 'Fine. Sure.'], curious: ['Meaning what?'], cross: ['Why is this in my feed?'] },
};
export const TONES = ['kind', 'dry', 'curious', 'cross'];

// People you work for answer as themselves.
export const OWN = {
  mara: ['Smile less.', 'You are on Kerbglow. I noticed.'],
  rook: ['Brakes first. Then pride.', 'If that is my car, we talk.'],
  patch: ['Less typing, more sleeping.', 'Looks fine. Check your tyres anyway.'],
  dex: ['Great line. I may borrow it on air.', 'You have a following now. I know a buyer.'],
  victor: ['Discretion is also a skill.', 'Noted.'],
  luna: ['Love this. The block sees you.', 'Come paint with us when you are done posting.'],
};

// Ready posts: [words, tag].
export const READY = {
  chase: [['Has anyone seen a quiet street? Asking for me.', 'police'], ['Lovely night for a long drive with company.', 'car'], ['I would like a word with whoever designed these corners.', 'complaint'], ['Blue lights all round. Very festive.', 'police']],
  crash: [['The wall started it.', 'car'], ['My car has a new shape. I am keeping it.', 'car'], ['Sorry to the lamp post. You were doing your best.', 'thanks'], ['Parking is a matter of opinion.', 'car']],
  arrest: [['Met some very polite officers. Would not repeat.', 'police'], ['Home late. Long story, short car ride.', 'police'], ['The seats in the back are not comfortable.', 'complaint'], ['Paid my fine. Kept my opinions.', 'police']],
  holdup: [['I only went in for noodles.', 'food'], ['Busy night at the counter.', 'people'], ['Some people should not be allowed near a till.', 'complaint'], ['Ran home. No reason. Good exercise.', 'night']],
  contract: [["Good night's work. Do not ask me which.", 'night'], ['Somebody owes me a drink and knows it.', 'people'], ['Quiet hands, warm coat, long walk home.', 'night'], ['One less thing on the list.', 'none']],
  job: [['Delivered. Early, even.', 'car'], ['Paid for driving in the rain. Not bad.', 'car'], ['Another parcel, another puddle.', 'night'], ['Ask me about my medal. Please.', 'none']],
  clip: [['That was not me. The one who looked good was.', 'people'], ['Film my better side next time.', 'people'], ['I did it for the camera.', 'art'], ['No comment. Nice angle though.', 'art']],
  calm: [['Whoever fixed the lights by the market: thank you.', 'thanks'], ['Rain on neon. That is the whole post.', 'night'], ['Who has soup at this hour?', 'food'], ['The city is pretty when it shuts up.', 'art']],
  home: [['New keys. Same rain.', 'night'], ['A door of my own. Knock quietly.', 'people'], ['Unpacked one box. Resting now.', 'none'], ['The view came with the rent.', 'art']],
};

// Ready answers under a post.
export const ANSWER_READY = ['Thank you.', 'It was not me.', 'Come and see.'];
// What the other one says back, once.
export const BACK = ['If you say so.', 'Noted, neighbor.', 'Alright. I believe you, mostly.', 'See you on the street.', 'Fair enough.', 'We will see about that.'];

export const WIRE = {
  careless: 'A driver wanted by the South Precinct just posted their own district. Officers are reading.',
};
export const FIXER_CARELESS = {
  mara: 'Take that down. I can see the street sign from here.',
  victor: 'You published your position. Why?',
  patch: 'Phone down, head down.',
};
