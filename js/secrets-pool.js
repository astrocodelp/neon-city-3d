// Data for the city secrets: places, times of day, actions, templates and their scripted clues.
// Rules live in js/city-secrets.js. No imports, so the tests and the model checks can read it too.

// r is the trigger radius in metres. `words` are what a clue must hint with. `where` is what the
// model is told; `plain` is only used in hints. `outer`: in the ring of streets round the old city.
const P = (x, z, r, words, where, plain, more = {}) => ({ x, z, r, words, where, plain, ...more });
const outer = { outer: true };
export const PLACES = {
  center: P(0, 0, 5, ['middle', 'centre', 'center', 'heart'], 'the quiet gap in the middle of the tallest towers', 'the passage between the four central towers, north of where you arrived'),
  kettle: P(14.5, 21.5, 4, ['coffee', 'cup', 'steam', 'espresso'], 'the pavement where the smell of fresh coffee is strongest', 'the pavement outside Copper Kettle'),
  bank: P(15.5, 36.5, 4, ['vault', 'bank', 'coins', 'savings'], 'the pavement beside a bank vault', 'the corner beside Meridian Trust'),
  club: P(-21.2, 5, 4, ['bass', 'dance', 'club', 'queue'], 'the pavement where club bass shakes the wall', 'the pavement between Violet Hour and Torque Works'),
  mural: P(-35, 56, 5, ['paint', 'mural', 'colour', 'color'], 'the lane that smells of fresh mural paint', 'the lane beside Luna in Old Town'),
  precinct: P(-35, 16, 4, ['police', 'badge', 'station', 'siren'], 'the side wall of a police station', 'the lane beside South Precinct'),
  market: P(56, 0, 5, ['noodle', 'noodles', 'market', 'stall'], 'a narrow passage that smells of market noodles', 'the passage in the middle of Eastside'),
  harbor: P(56, -56, 5, ['salt', 'gulls', 'gull', 'dock', 'docks'], 'a passage near the docks where the air tastes of salt', 'the passage on the west side of The Harbor'),
  heights: P(-56, -56, 5, ['hill', 'mansion', 'mansions', 'gate'], 'a service lane behind the mansions on the hill', 'the service lane in The Heights'),
  orion: P(13, -92, 4, ['server', 'servers', 'screens', 'data'], 'the pavement beside a building full of humming servers', 'the pavement beside Orion Data Annex'),
  empty: P(-92, -92, 6, ['empty', 'forgotten', 'dark', 'nobody'], 'an empty, forgotten corner that nobody visits', 'the corner in The Void, north-west of The Heights'),
  foundry: P(56, 92, 6, ['workshop', 'workshops', 'sparks', 'welding'], 'a pavement where workshop sparks fly all night', 'the pavement in Foundry Row, across the southern road from Eastside', outer),
  westgate: P(-92, 20, 6, ['curtains', 'curtain', 'neighbours', 'homes'], 'a quiet pavement where the neighbours watch from behind curtains', 'the pavement in Westgate, across the road from Old Town', outer),
  eastgate: P(92, 40, 6, ['shops', 'shop', 'shutters', 'shutter'], 'a pavement where the last shops pull their shutters down', 'the pavement in Eastgate, south of Eastside', outer),
  lookout: P(19.7, -127, 4, ['view', 'telescope', 'roofs', 'spyglass'], 'a telescope that looks over the roofs', 'the telescope at Skyline Lookout', outer),
  noodles: P(132, -9, 4, ['noodle', 'noodles', 'broth', 'owl'], 'a late noodle cart with an owl on it', 'Night Owl Noodles in Eastgate', outer),
  scanner: P(-42.9, 131.6, 4, ['scanner', 'static', 'band', 'crackle'], 'a shack full of crackling police scanners', 'the Scanner Shack in Foundry Row', outer),
  repairs: P(-132, 10, 4, ['repair', 'wrench', 'spanner', 'dents'], 'a roadside stand where dents are knocked out', 'Westgate Repairs', outer),
  bendSE: P(140, 140, 13, ['bend', 'turn', 'corner'], 'the wide bend where the outer road turns in the far south-east', 'the far south-east bend of the ring road, past Foundry Row', outer),
  bendNW: P(-140, -140, 13, ['bend', 'turn', 'corner'], 'the wide bend where the outer road turns in the far north-west', 'the far north-west bend of the ring road, past Westgate', outer),
  longS: P(0, 140, 12, ['long', 'straight', 'southern', 'south'], 'the long straight road past the workshops in the south', 'the middle of the southern ring road, in Foundry Row', outer),
  longN: P(0, -140, 12, ['long', 'straight', 'northern', 'north'], 'the long straight road past the glass towers in the north', 'the middle of the northern ring road, in Skyline Row', outer),
  kerbS: P(56, 145.6, 6, ['kerb', 'curb', 'south', 'southern'], 'a quiet kerb on the outer southern road', 'the far kerb of the southern ring road, below Foundry Row', outer),
  kerbE: P(145.6, 33.5, 6, ['kerb', 'curb', 'east', 'eastern'], 'a kerb on the outer eastern road', 'the far kerb of the eastern ring road, beyond Eastgate', outer),
  kerbW: P(-145.6, 20, 6, ['kerb', 'curb', 'west', 'western'], 'a quiet kerb on the outer western road', 'the far kerb of the western ring road, beyond Westgate', outer),
};

export const WINDOWS = {
  day: { from: 480, to: 1020, words: ['sun', 'daylight', 'day'], text: 'in daylight', plain: 'between 08:00 and 17:00' },
  dusk: { from: 1020, to: 1320, words: ['sunset', 'dusk', 'evening'], text: 'around sunset', plain: 'between 17:00 and 22:00' },
  night: { from: 1260, to: 300, words: ['night', 'dark', 'moon', 'midnight'], text: 'at night', plain: 'between 21:00 and 05:00' },
};

export const ACT = {
  stand: { words: ['still', 'stop', 'wait', 'pause'], does: 'stand still for a moment' },
  photo: { words: ['photo', 'picture', 'camera', 'lens'], does: 'take a photo of the place' },
  jump: { words: ['jump', 'hop', 'bounce', 'leap'], does: 'jump several times on the spot' },
  chain: { words: ['walk', 'run', 'hurry', 'then'], does: 'go on foot from the first place to the second without delay' },
  use: { words: ['touch', 'press', 'button', 'knock'], does: 'press the button on the odd machine that stands there' },
  spin: { words: ['circle', 'circles', 'spin', 'round'], does: 'drive in tight circles' },
  speed: { words: ['fast', 'faster', 'speed', 'flat'], does: 'drive through very fast' },
  park: { words: ['park', 'parked', 'leave', 'car'], does: 'park a car there and walk away from it' },
  tune: { words: ['radio', 'dial', 'station', 'signal'], does: 'tune the radio tuner in your phone to a hidden signal' },
  dial: { words: ['phone', 'call', 'ring', 'number'], does: 'call a number that is not in any phone book' },
  say: { words: ['say', 'words', 'whisper', 'tell'], does: 'say an old password to the right person' },
};

// fx groups secrets that feel alike: one set never holds two of the same. No effect is drawn yet,
// so a line must not promise a sight.
const T = (id, kind, at, fx, who, name, clues, line, more = {}) => ({ id, kind, at, fx, who, name, clues, line, when: 'any', ...more });
export const TEMPLATES = [
  // starters: on foot, any hour, within 45 m of the spawn
  T('tiny-disco', 'stand', 'center', 'disco', 'a tired courier', 'The Smallest Club', ['Stop in the middle of the towers. The pavement has been waiting for an audience.', 'They say the heart of the city has a beat. Stand still and you may hear it.'], 'Four minutes of rent, and this is what I spend it on.', { starter: true }),
  T('talking-machine', 'use', 'center', 'vending', 'a lonely vending machine', 'Exact Change', ['There is a machine in the middle of the towers. Press the button and be polite.', 'A machine hums in the centre with nobody around. It has one button and many opinions.'], 'You pressed me. Nobody presses me. Would you like to hear about my day?', { starter: true, prop: 'vending' }),
  T('coin-rain', 'jump', 'bank', 'confetti', 'a bored bank guard', 'Loose Change', ['The floor by the vault is hollow. Hop around and see what falls.', 'Bounce beside the bank. The ceiling owes somebody a favour.'], 'That has never happened on my shift before.', { starter: true }),
  T('bass-drop', 'jump', 'club', 'disco', 'a doorman off duty', 'Bass Drop', ['The bass is so loud by the club that the ground answers if you jump.', 'No room on the dance floor? Hop outside it. The wall will join in.'], 'You are not on the list. The pavement says you are fine.', { starter: true }),
  T('steam-cat', 'photo', 'kettle', 'cat', 'a barista on a break', 'House Cat', ['Point a camera at the coffee steam. Something in it likes being looked at.', 'I took a picture by the coffee door. There is a tail in it. We have no pets.'], 'That is not our cat. That is nobody\'s cat.', { starter: true }),
  T('warm-delivery', 'chain', 'kettle', 'lanterns', 'a courier with cold hands', 'While It Is Hot', ['Start at the coffee, then hurry to the middle of the towers before it goes cold.', 'From the steam to the centre, hurry, on foot, no stopping. The old couriers still time it.'], 'Still warm. You would have been one of us.', { starter: true, to: 'center', within: 40 }),
  // phone: no travel, works anywhere
  T('ghost-signal', 'tune', null, 'drones', 'a voice under the static', 'Dead Air', ['Turn the dial slowly. One station plays only to people who are looking for it.', 'There is a signal between the stations. It has been saying hello for years.'], 'Oh. Somebody is there. Stay on the line, please.'),
  T('sleepy-signal', 'tune', null, 'snow', 'a weather reader who never went home', 'Tomorrow\'s Weather', ['One radio station reads the weather for a city that is not this one.', 'Turn the dial past the music. A tired voice forecasts something we never get here.'], 'And now, against all advice, snow.'),
  T('wrong-number', 'dial', null, 'ghostcar', 'a driver who hung up years ago', 'Wrong Number', ['An old taxi card still has a number on it. The phone gets answered.', 'Ring the number on the back of the card. A car always comes. Nobody drives it.'], 'Your car is outside. Do not get in.'),
  T('time-line', 'dial', null, 'lanterns', 'the speaking clock', 'At The Tone', ['Before clocks were free you had to call one. It still picks up the phone.', 'One number rings the oldest voice in the city. She only knows one thing.'], 'At the tone, it will be later than you think.'),
  T('toy-line', 'dial', null, 'cards', 'a very small voice', 'Magic Shop', ['The magic shop closed. Its phone did not. Call and pick a card.', 'Someone wrote a number on a playing card and left it on a bench. It rings.'], 'Is this your card? What about this one? And this one?'),
  T('old-password', 'say', null, 'drones', 'Dex Holloway', 'Old Friends', ['Dex keeps an old password for old friends. Say it and he remembers you.', 'There are words Dex has not heard in years. Whisper them and watch his face.'], 'Nobody has said that to me in eleven years. You are all right.', { npc: 'Dex Holloway' }),
  T('painters-password', 'say', null, 'bubbles', 'Luna Reyes', 'The Night Crew', ['Luna will smile if you say the words the painters used at night.', 'The mural crew had a password. Tell it to Luna when nobody is painting.'], 'You knew the crew! They still owe me a ladder.', { npc: 'Luna Reyes' }),
  T('workshop-joke', 'say', null, 'confetti', 'Patch', 'Workshop Joke', ['Apprentices were sent to Patch with a joke. Say it and he may forgive you.', 'Tell Patch the oldest joke in the workshop. The words must be exact.'], 'Forty years. Forty years and it still gets me.', { npc: 'Patch' }),
  // on foot, further out in the old city
  T('fireflies', 'stand', 'mural', 'fireflies', 'a night painter', 'Wet Paint', ['Wait by the fresh paint at night. Some of the colour is not dry, and some is not paint.', 'After dark the mural lane glows if you stand still long enough.'], 'I never painted those. I never even bought that colour.', { when: 'night' }),
  T('mansion-lanterns', 'stand', 'heights', 'lanterns', 'a gardener on the hill', 'Garden Party', ['Pause behind the mansions at sunset. The party you hear is not in any of them.', 'Up on the hill, wait for evening. Someone still lights the garden.'], 'They always leave one lamp for whoever comes late.', { when: 'dusk' }),
  T('salt-bubbles', 'stand', 'harbor', 'bubbles', 'an old diver', 'Low Tide', ['Stop near the docks and breathe. The water remembers this passage.', 'The air tastes of salt here because this used to be under it. Wait and see.'], 'Hold your breath. It only takes a moment.'),
  T('empty-chairs', 'stand', 'empty', 'ghostcar', 'someone you cannot see', 'Room For One', ['Nobody goes to the forgotten corner. Wait there and someone gives you a lift.', 'In the dark corner beyond the mansions, stand still and listen for tyres.'], 'We were just leaving. We are always just leaving.'),
  T('mural-photo', 'photo', 'mural', 'bubbles', 'a muralist', 'It Blinked', ['Take a picture of the mural lane. Then look at it again, slowly.', 'The paint by the houses is shy. It only moves for a camera.'], 'You got it to move? It never moves for me.'),
  T('precinct-photo', 'photo', 'precinct', 'cards', 'a retired detective', 'Evidence', ['Take a photo beside the police station. The best evidence is always outside.', 'There was a card game behind the station wall. A camera would prove it.'], 'So that is where the deck went.'),
  T('orion-photo', 'photo', 'orion', 'drones', 'a night technician', 'Uptime', ['The servers dream when nobody looks. Point a camera at them.', 'Take a picture beside the building full of screens. It knows how to pose.'], 'It has been practising that for weeks.'),
  T('market-photo', 'photo', 'market', 'cat', 'a noodle cook', 'Table For Two', ['A regular visits the noodle passage every day. She only shows up in a picture.', 'Bring a camera to the market passage. The cook swears she pays.'], 'She has a tab, you know.'),
  T('pay-phone', 'use', 'market', 'phone', 'a payphone', 'Collect Call', ['A payphone by the noodle stalls rings when no one is close. Touch it.', 'The market got rid of every payphone except one. Press the lit button.'], 'I have been on hold since the nineties. Do not hang up.', { prop: 'payphone' }),
  T('dock-walk', 'chain', 'harbor', 'fireflies', 'a night watchman', 'The Long Round', ['Start where the air tastes of salt, then walk to the noodle passage before the lamp goes out.', 'Run from the docks to the market the way the watchman did. His lamp still does.'], 'Round complete. All quiet. Mostly.', { to: 'market', within: 45 }),
  // on foot, in the ring round the old city
  T('giant-duck', 'use', 'westgate', 'bubbles', 'a large rubber duck', 'Bath Time', ['Someone left a duck where the curtains twitch. Press it. Of course you will.', 'Among the quiet homes past the old streets sits something yellow with one button.'], 'Quack is a strong word. I prefer hello.', { prop: 'duck' }),
  T('snow-globe', 'stand', 'eastgate', 'snow', 'a child with a broken toy', 'Snow Globe', ['Find the last shops with their shutters down and stand still. Somebody is shaking us.', 'Stop by the shutters where the old streets end. The city is smaller than it looks.'], 'I only shook it a little.'),
  T('spark-hop', 'jump', 'foundry', 'confetti', 'a welder on nights', 'Hot Work', ['Jump where the welding sparks land. The night shift counts every one.', 'The pavement by the workshops is springy. Hop on it and ask no questions.'], 'Do that again and they will put you on the payroll.'),
  T('long-view', 'stand', 'lookout', 'drones', 'a sign painter', 'Far Sighted', ['Stand still at the telescope. Something over the roofs waves back.', 'Wait by the view long enough and the city shows you the other side of a sign.'], 'I painted that one upside down on purpose. Nobody looked until now.'),
  T('night-owl', 'photo', 'noodles', 'cat', 'a noodle seller', 'Night Shift', ['The owl on the noodle cart blinks for a camera. Only for a camera.', 'Take a picture of the noodle cart. Count the cooks afterwards.'], 'There is only one of me. Usually.'),
  T('static-shack', 'stand', 'scanner', 'snow', 'a man with three radios', 'Open Channel', ['At night, wait by the scanner shack. One band is not police at all.', 'After dark, stop where the static crackles. Somebody is reading your fortune.'], 'Ten four, whoever you are. We have been expecting you.', { when: 'night' }),
  T('spare-parts', 'photo', 'repairs', 'confetti', 'a mechanic at the roadside', 'Good As New', ['The repair stand keeps a part that fits no car. A picture proves it.', 'Point a camera where the dents get knocked out. Something there is grinning.'], 'It came with the stand. I do not ask.'),
  // by car, out on the ring
  T('donut-shop', 'spin', 'bendSE', 'confetti', 'a baker who loves tyres', 'Donut Shop', ['The far bend smells of sugar. Drive in circles until it opens.', 'Go round and round at the bend far from the towers. The baker counts.'], 'Fresh ones! Fresh ones! Mind the glaze.'),
  T('record-player', 'spin', 'bendNW', 'disco', 'a DJ without a club', 'Long Player', ['The bend beyond the glass towers is a record. Your car is the needle, so spin.', 'Drive circles at the far corner past the old houses. The road plays the other side.'], 'Side two was always better.'),
  T('time-slip', 'speed', 'longS', 'ghostcar', 'a driver from last week', 'Slipstream', ['Go fast down the southern straight and someone will race you.', 'The long road past the workshops keeps a copy of every fast car.'], 'You are late. I was you, and I was faster.'),
  T('paper-storm', 'speed', 'longN', 'cards', 'a postman', 'Air Mail', ['Drive the northern straight at full speed. The post was never collected.', 'Something on the long road past the towers only lifts when you go fast.'], 'Finally. That was all second class.'),
  T('valet', 'park', 'kerbS', 'cat', 'a very small valet', 'Valet Parking', ['Leave your car at the quiet southern kerb and walk away. It will be looked after.', 'There is a valet on the outer south kerb. Park, and do not look back too quickly.'], 'He does not have a licence. He does not have thumbs.'),
  T('drive-in', 'park', 'kerbE', 'drones', 'a projectionist', 'Drive-In', ['At sunset, park at the far eastern kerb and step outside. The film starts without a ticket.', 'The drive-in on the east kerb closed. Leave a car there in the evening and it opens.'], 'Everybody quiet, please. It is starting.', { when: 'dusk' }),
  T('moon-taxi', 'park', 'kerbW', 'lanterns', 'a taxi driver on a break', 'Fare To The Moon', ['Park on the far western kerb at night and get out. The next fare is not from here.', 'At night, leave a car on the west road. The meter starts by itself.'], 'Longest ride I ever had. Terrible tip.', { when: 'night' }),
];
export const PHRASES = ['paper moon', 'blue umbrella', 'slow elevator', 'velvet biscuit', 'second breakfast', 'polite thunder', 'borrowed ladder', 'midnight pancakes'];
export const KIND_CAR = new Set(['spin', 'speed', 'park']);

// Where the chalk marks lie: two by the start, two out in the ring.
export const CHALK = [{ x: 0, z: 14 }, { x: 36, z: 16 }, { x: 132.5, z: 4 }, { x: -46, z: 134 }];
