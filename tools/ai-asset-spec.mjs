// What tools/gen-ai-assets.mjs asks ElevenLabs and fal.ai to make.
// Editing a prompt here changes its request hash, so only that asset is regenerated.

// Voice cast. voiceId values are ElevenLabs premade library voices (listed by GET /v1/voices on
// 16 Dec 2026). One voice per named character so every line from a person sounds the same.
export const CAST = {
  mara: { name: 'Mara Chen', role: 'Club owner, Neon Strip', voice: 'Lily', voiceId: 'pFZP5JQG7iQjIQuC4Bku', why: 'velvety, controlled, a power broker who never raises her voice' },
  patch: { name: 'Patch', role: 'Harbor mechanic', voice: 'Callum', voiceId: 'N2lVS1w4EtoT3dr4eOWO', why: 'husky and practical, sounds like engine grease' },
  dex: { name: 'Dex Holloway', role: 'Pirate broadcaster', voice: 'Roger', voiceId: 'CwhRBWXzGAHq8TQ4Fs17', why: 'laid-back resonant radio voice' },
  victor: { name: 'Victor Sato', role: 'Executive fixer, The Heights', voice: 'Brian', voiceId: 'nPczCjzI2devNBz1zQrb', why: 'deep, classy and cold' },
  luna: { name: 'Luna Reyes', role: 'Community organizer, Eastside', voice: 'Jessica', voiceId: 'cgSgspJ2msm6clMCkdW9', why: 'bright and warm, the heart of the neighborhood' },
  rook: { name: 'Rook', role: 'Street mechanic, Old Town', voice: 'Chris', voiceId: 'iP95p4xoKVk53GoZ742B', why: 'down-to-earth tutor voice' },
  narrator: { name: 'Narrator', role: 'Case file and briefs', voice: 'George', voiceId: 'JBFqnCBsd6RMkjVDRZzb', why: 'warm noir storyteller' },
  anchor: { name: 'Ada Quill', role: 'Neon City Wire news anchor', voice: 'Alice', voiceId: 'Xb7hH8MSUJpSbSDYk0k2', why: 'clear broadcast diction' },
  dj: { name: 'Vesper', role: 'NEON 88.7 night DJ', voice: 'Laura', voiceId: 'FGY2WhTYpPnrIDTdsKH5', why: 'quirky late-night attitude' },
  announcer: { name: 'Ad announcer', role: 'Radio commercials', voice: 'Eric', voiceId: 'cjVigY5qzO86Huf0OWal', why: 'smooth commercial read' },
  dispatch: { name: 'Central Dispatch', role: 'Police radio', voice: 'Bella', voiceId: 'hpp4J3VqNfWAUOO0d1Us', why: 'crisp, professional, unflappable' },
  ped1: { name: 'Pedestrian 1', role: 'Street voice', voice: 'Will', voiceId: 'bIHbv24MWmeRgasZH58o', why: 'young, relaxed' },
  ped2: { name: 'Pedestrian 2', role: 'Street voice', voice: 'Sarah', voiceId: 'EXAVITQu4vr4xnSDxMaL', why: 'young woman, confident' },
  ped3: { name: 'Pedestrian 3', role: 'Street voice', voice: 'Bill', voiceId: 'pqHfZKP75CvOlQylNhV4', why: 'older man' },
  ped4: { name: 'Pedestrian 4', role: 'Street voice', voice: 'Harry', voiceId: 'SOYHLrjzK2X1ezoPC6cr', why: 'rough, loud' },
  ped5: { name: 'Pedestrian 5', role: 'Street voice', voice: 'Matilda', voiceId: 'XrExE9yKIg1WjnnlVkGX', why: 'middle-aged woman' },
  ped6: { name: 'Pedestrian 6', role: 'Street voice', voice: 'Charlie', voiceId: 'IKne3meq5aSn9XLyUdCD', why: 'energetic, Australian' },
};

export const TTS = { model: 'eleven_v4', format: 'mp3_44100_64' };
export const SFX_MODEL = 'eleven_text_to_sound_v2';

// Sound effects. loop: ask for a seamless loop. dur: seconds.
export const SFX = [
  { id: 'siren', dur: 6, loop: true, prompt: 'Police car siren wailing, two-tone electronic, steady, seamless loop, no engine' },
  { id: 'engine-idle', dur: 4, loop: true, prompt: 'Compact car engine idling, low steady rumble, seamless loop, close mic' },
  { id: 'engine-rev', dur: 4, loop: true, prompt: 'Car engine at high steady revs while driving fast, seamless loop, no gear changes' },
  { id: 'tyre-screech', dur: 1.6, prompt: 'Car tyres screeching on wet asphalt during a hard turn, short' },
  { id: 'crash', dur: 1.5, prompt: 'Car crashing into a metal barrier, crunch of metal and glass, short and punchy' },
  { id: 'pulse-shot', dur: 0.6, prompt: 'Single futuristic energy pistol shot, punchy electric zap with a short tail, non-realistic' },
  { id: 'reload', dur: 1.2, prompt: 'Sci-fi energy weapon recharge, rising electronic whine ending in a click' },
  { id: 'impact', dur: 0.5, prompt: 'Short electric stun impact hit on a body, crackle, non-gory' },
  { id: 'door', dur: 1.2, prompt: 'Heavy glass and metal shop door opening with a small bell' },
  { id: 'car-door', dur: 1, prompt: 'Car door opening and closing with a solid thunk' },
  { id: 'ui-click', dur: 0.5, prompt: 'Soft futuristic user interface click, short clean blip' },
  { id: 'ui-confirm', dur: 0.8, prompt: 'Positive futuristic interface confirm chime, two rising tones' },
  { id: 'ui-error', dur: 0.6, prompt: 'Low futuristic interface error buzz, short' },
  { id: 'cash', dur: 1.2, prompt: 'Cash register ka-ching with coins, bright and satisfying' },
  { id: 'hurt', dur: 0.6, prompt: 'Short low electric shock thud, player taking damage, non-gory' },
  { id: 'phone', dur: 2, prompt: 'Futuristic phone vibrating and ringing twice, short' },
  { id: 'radio-static', dur: 1, prompt: 'Police radio squelch and static burst, short' },
  { id: 'radio-tune', dur: 1.5, prompt: 'Analog car radio tuning between stations, static sweep with fragments' },
  { id: 'rain-city', dur: 20, loop: true, prompt: 'Steady rain on a city street at night, distant traffic hum, soft neon buzz, seamless ambient loop' },
  { id: 'heist-sting', dur: 3, prompt: 'Dark synthwave stinger, deep bass hit with a neon arpeggio rising, for a heist completing' },
];

// Music for the title and the in-game radio. ElevenLabs Music, instrumental only.
export const MUSIC = [
  { id: 'title', title: 'Fourth Signature', lengthMs: 75000, prompt: 'Cinematic dark synthwave title theme, slow 84 bpm, deep analog bass, wide pads, distant rain texture, a lonely lead melody, noir and hopeful, instrumental' },
  { id: 'radio-1', title: 'Wet Asphalt', lengthMs: 90000, prompt: 'Driving retro synthwave, 110 bpm, gated drums, pulsing bass arpeggio, bright neon lead, night drive through a rainy city, instrumental' },
  { id: 'radio-2', title: 'Harbor Lights', lengthMs: 90000, prompt: 'Chill darkwave, 96 bpm, warm Juno pads, soft drum machine, melancholic chorus guitar, late night harbor, instrumental' },
  { id: 'radio-3', title: 'Heat Index', lengthMs: 90000, prompt: 'Aggressive outrun synthwave, 124 bpm, punchy drums, distorted bass, racing arpeggios, police chase energy, instrumental' },
];

// Art direction shared by every image and video prompt.
export const STYLE = 'original neo-noir cyberpunk city, rain-soaked streets, magenta and cyan neon reflections on wet asphalt, volumetric fog, cinematic lighting, 35mm film still, highly detailed, no text, no letters, no logos, no brand names, no watermark';

export const IMAGE_MODEL = 'fal-ai/flux/dev';
export const VIDEO_MODEL = 'fal-ai/kling-video/v2.5-turbo/pro/image-to-video';
export const BUDGET = { images: 30, videos: 12 };

// Note: a second pass that described signs as "abstract glowing shapes with no characters" made
// flux/dev paint MORE pseudo-lettering, so these are the first-pass prompts (seeded, reproducible).
export const ART = [
  { id: 'keyart', prompt: 'Wide establishing shot of a vast neon city at night seen from a rooftop, a lone figure in a long coat in silhouette looking over glowing avenues, rain, ' },
  { id: 'title', prompt: 'Low angle street view of a rain-soaked boulevard at night lined with towering buildings covered in glowing magenta and cyan neon signs without readable text, a sports car with light trails, empty left third of the frame for a title, ' },
  { id: 'card-after-hours-ledger', prompt: 'Interior of an upscale nightclub private office at night, a leather ledger on a desk under a magenta lamp, dancers blurred behind smoked glass, security camera on the wall, ' },
  { id: 'card-harbor-ghost', prompt: 'Container port at night in heavy rain, one unmarked shipping container with its door ajar and cyan light spilling out, cranes and fog, ' },
  { id: 'card-dead-drop-frequency', prompt: 'Rooftop pirate radio transmitter mast at night, cables and blinking lights, rain, a glowing transmitter core inside an open hatch, city skyline behind, ' },
  { id: 'card-heights-ransom', prompt: 'Hilltop modern mansion at night behind security gates, glass walls, a private power substation glowing purple, rain and fog, city lights below, ' },
  { id: 'card-eastside-dawn', prompt: 'Working class night market street at the edge of dawn, food stalls with lanterns, a half-painted community mural on a brick wall, paint cans, puddles reflecting neon, ' },
  // Ads for the city billboards and the casino wall. raw: the prompt is complete (no STYLE); seed is fixed.
  // The shipped ad-car picture also had a small scribbled badge painted out by hand (ffmpeg delogo).
  { id: 'ad-soda', seed: 41101, raw: true, prompt: 'Glossy commercial product shot of a plain unlabelled chrome and magenta soda can bursting out of cyan liquid splash, ice cubes flying, glowing neon rim light, dark background, high-end advertising photography, vivid saturated colour, single centred subject, no text, no letters, no logos, no watermark' },
  { id: 'ad-noodles', seed: 41102, raw: true, prompt: 'Glossy food commercial close-up of a steaming bowl of ramen noodles lifted by chopsticks, golden broth, soft egg, green onion, warm orange light with magenta neon bokeh behind, steam curling, high-end advertising photography, vivid saturated colour, plain bowl, no text, no letters, no logos, no watermark' },
  { id: 'ad-car', seed: 41103, raw: true, prompt: 'Glossy car commercial, an original futuristic low electric sports coupe with no badge in pearl violet, thin cyan light bar across the front, parked on wet black glass floor with perfect reflections, magenta light tunnel behind, three quarter front view, high-end advertising photography, no licence plate, no text, no letters, no logos, no watermark' },
  { id: 'ad-headphones', seed: 41104, raw: true, prompt: 'Glossy commercial product shot of sleek plain black over-ear headphones floating in the air, glowing cyan and magenta sound waves rippling out as rings of light, dark background, high-end advertising photography, vivid saturated colour, single centred subject, no text, no letters, no logos, no watermark' },
  { id: 'casino-chips', seed: 41105, raw: true, prompt: 'Luxury casino commercial, plain gold and ruby casino chips tumbling through the air above dark polished table, gold dust sparkling, warm chandelier bokeh, deep red and gold with violet rim light, macro advertising photography, shallow depth of field, chips have simple striped edges and blank faces, no text, no numbers, no letters, no logos, no watermark' },
  { id: 'casino-diamond', seed: 41106, raw: true, prompt: 'Luxury casino commercial, a huge cut diamond prism spinning above a dark velvet stage, splitting a white beam into magenta, cyan and gold light rays, gold coins with blank faces falling around it, glittering particles, opulent art deco casino hall in soft focus behind, advertising photography, no text, no letters, no logos, no watermark' },
];

export const VIDEO = [
  { id: 'intro', from: 'keyart', prompt: 'Slow cinematic push-in over the rainy neon city at night, rain falling, neon signs flicker, the lone figure stands still, light traffic trails move below, atmospheric, no text' },
  ...['after-hours-ledger', 'harbor-ghost', 'dead-drop-frequency', 'heights-ransom', 'eastside-dawn'].map(h => ({
    id: 'brief-' + h, from: 'card-' + h,
    prompt: 'Slow cinematic dolly forward, rain and fog drifting, neon lights flicker gently, subtle camera parallax, moody heist briefing shot, no people moving fast, no text',
  })),
  { id: 'ad-soda', from: 'ad-soda', prompt: 'Slow motion commercial, the cyan liquid splash rises and swirls around the soda can, ice cubes tumble through the air, droplets sparkle, the can slowly rotates, camera slowly orbits, no text' },
  { id: 'ad-noodles', from: 'ad-noodles', prompt: 'Slow motion food commercial, chopsticks lift the noodles higher, broth drips, thick steam curls upward, gentle camera push-in, warm glow, no text' },
  { id: 'ad-car', from: 'ad-car', prompt: 'Luxury car commercial, slow camera glide around the parked car, light sweeps along the bodywork, the cyan light bar pulses, magenta glow shimmers in the wet floor reflections, no text, no badge' },
  { id: 'ad-headphones', from: 'ad-headphones', prompt: 'Product commercial, the headphones float and slowly rotate, magenta and cyan rings of light pulse outward like sound waves in rhythm, light glints across the surface, smooth camera, no text' },
  { id: 'casino-chips', from: 'casino-chips', prompt: 'Slow motion luxury casino commercial, casino chips tumble and spin down through the air and bounce on the table, gold dust drifts and sparkles, chandelier bokeh shimmers, slow camera slide, no text' },
  { id: 'casino-diamond', from: 'casino-diamond', prompt: 'Luxury casino commercial, the huge diamond slowly spins, beams of light sweep and split into magenta, cyan and gold rays, glittering particles float, gold coins gleam, slow camera push-in, no text' },
];
