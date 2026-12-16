# AI asset pipeline: ElevenLabs and fal.ai

Neon City ships pre-generated AI media, so every player hears and sees it with no keys, no
downloads and no setup. One script makes all of it, logs every paid request, and checks the
voice clips with speech-to-text. The game runs unchanged if `assets/ai/` is missing.

**Built with ElevenLabs:** 195 voiced lines in 17 voices, 20 sound effects and 4 music tracks.
**fal.ai:** 7 key-art and briefing images, and 6 image-to-video cinematics.

## What was generated (16 Dec 2026)

| Stage | Tool / model | Output | Count | Size |
|---|---|---|---|---|
| Voices | ElevenLabs TTS `eleven_v4`, mp3 44.1 kHz 64 kbps | `assets/ai/voice/<kind>/<id>.mp3` | 195 clips, 16,927 characters | 9.5 MB |
| Voice QA | ElevenLabs speech-to-text `scribe_v1` | `assets/ai/qa.json` | 195 transcripts, mean match 0.998, 0 below 0.85 | — |
| Sound effects | ElevenLabs `/v1/sound-generation`, `eleven_text_to_sound_v2` (4 seamless loops) | `assets/ai/sfx/*.mp3` | 20 | 0.65 MB |
| Music | ElevenLabs Music `/v1/music`, instrumental | `assets/ai/music/*.mp3` | title theme (75 s) and 3 radio tracks (90 s each) | 4.1 MB |
| Images | fal.ai `fal-ai/flux/dev`, 1280×720, 28 steps, fixed seeds | `assets/ai/art/*.webp` | key art, title, 5 heist cards | 0.6 MB |
| Cinematics | fal.ai `fal-ai/kling-video/v2.5-turbo/pro/image-to-video`, 5 s, from the images above | `assets/ai/video/*.mp4` and a `.webp` poster each | intro and 5 heist briefing clips | 4.6 MB |

**Total: 232 assets, about 20 MB.** Voices are fetched one clip at a time, only when they play.
At boot the game fetches only `manifest.json` (about 60 KB). Videos are H.264 High, 1280×720,
30 fps, `+faststart`, no audio track. Each is 0.55–1.1 MB, under the 4 MB cap.

### Voice content

| Kind | Lines | Source of the text |
|---|---|---|
| dialogue | 41 | Every opening and node in `js/conversation-system.js`, plus the "contract complete" line for each fixer |
| stage | 25 | The fixer calls out each heist objective (`js/heists.js` stage titles) |
| brief | 5 | `HEISTS[].brief`, read by the narrator |
| voicemail | 5 | New. Fixer voicemails played on the briefing card when a contract is accepted |
| lead | 6 | `LEADS` and `FINAL_LEAD` in `js/case-file.js` |
| film | 4 | The prologue captions (`FILM_LINES`) |
| news | 6 | `FALLBACK_NEWS` in `js/director.js`, read by the anchor |
| dispatch | 41 | New. Police radio calls tagged by crime, heat band, district and heist |
| radio | 30 | New. NEON 88.7 "Night Current": 10 DJ links, 10 news items, 6 fictional ads, 4 traffic reports |
| bark | 30 | New. Pedestrian reactions: idle, flee, car, theft, weapon, rain |
| intro | 2 | New. Narration for the title cinematic |

The new content lives in `js/ai-content.js`. Every name, station, district and product in it is
invented for this game (no GTA names, places or brands). The game's own text is read from its
modules by `js/voice-script.js`, so the audio and the on-screen text come from one source.

### Cast (`assets/ai/cast.json`)

Each named character has one ElevenLabs premade voice for every line they speak (a test checks this):
Mara Chen = Lily, Patch = Callum, Dex Holloway = Roger, Victor Sato = Brian, Luna Reyes = Jessica,
Rook = Chris, Narrator = George, news anchor Ada Quill = Alice, DJ Vesper = Laura,
ad announcer = Eric, Central Dispatch = Bella. Six more voices (Will, Sarah, Bill, Harry, Matilda,
Charlie) share the pedestrian barks.

## Cost and budget

| Service | Use | Cost |
|---|---|---|
| ElevenLabs | 16,927 TTS characters, 20 SFX, 4 music tracks (5.6 min), 2 × 195 STT transcriptions | Account quota (grant tier, 33M characters/year). The TTS used about 0.05% of it |
| fal.ai flux/dev | 13 images at $0.025/megapixel (0.92 MP each) | about $0.30 |
| fal.ai flux/schnell | 1 connectivity probe | under $0.01 |
| fal.ai Kling 2.5 Turbo Pro | 6 videos × 5 s at $0.35 | $2.10 |

Budget caps in `tools/ai-asset-spec.mjs`: 30 images and 8 videos. The script refuses to go past
them, and it counts from `assets/ai/provenance.json`. Used so far: **15 images** (1 probe, 7 kept,
1 lost to a local file-write error, 3 from a prompt experiment that was dropped, and 3 identical
regenerations) and **6 videos**.

The prompt experiment: on the first pass, flux/dev painted small pseudo-lettering on some neon signs.
A second pass described signs as "abstract glowing shapes with no characters". That made the
lettering worse. The script went back to the first-pass prompts. Seeds come from the request hash,
so those prompts reproduced the first images exactly.

## Provenance and QA files

- `assets/ai/manifest.json`: the runtime index. Each entry is `id → {type, file, bytes, dur, hash, …}`.
  Voice entries also carry `kind`, `speaker` and the spoken `text`.
- `assets/ai/provenance.json`: an append-only log of every paid generation. Each entry records the
  tool, endpoint, model, voice name and id, the prompt or text, the parameters (seed, steps,
  duration), the date, the file, bytes, the request hash, the provider request id and, for fal,
  the estimated cost.
- `assets/ai/qa.json`: the speech-to-text transcript and match score for each clip. Each score is
  tied to the clip's hash, so a regenerated clip has to be checked again.
- `assets/ai/cast.json`: the voice cast, with the number of lines each voice speaks.

## Regenerate

```sh
# The keys come from the environment only. The script never prints, logs or stores them.
export ELEVENLABS_API_KEY=...   FAL_KEY=...
node tools/gen-ai-assets.mjs voices          # TTS for new or changed lines only
node tools/gen-ai-assets.mjs verify --retake # transcribe; regenerate clips scoring below 0.85 with a new seed
node tools/gen-ai-assets.mjs sfx | music | art | video
node tools/gen-ai-assets.mjs all             # everything, in order
node tools/gen-ai-assets.mjs voices --only=dispatch.,radio.news- --dry   # preview a subset
node tools/gen-ai-assets.mjs manifest        # rebuild manifest and cast from disk (no network)
```

- **Idempotent.** Each asset stores the sha256 of its request: model, voice, text or prompt,
  settings, source-image hash and take number. A rerun skips any asset whose file exists and whose
  request has not changed. Edit one line in `js/ai-content.js` and only that clip is regenerated.
- **Behind a proxy.** Node's `fetch` ignores `HTTPS_PROXY` unless `NODE_USE_ENV_PROXY=1` is set.
  The script sets it and re-runs itself.
- **Requirements:** Node 22 and no npm dependencies. ffmpeg and ffprobe are used for WebP
  conversion, the H.264 transcode, posters and durations. Without ffmpeg, the script keeps the raw
  model output and says so.
- **Cinematics** use the local key art as a `data:` URI, so they do not depend on expiring fal
  URLs. The transcode starts at CRF 23 and steps up to 32 until the file is 4 MB or less.

## Runtime integration

| Module | Role | Tested in node |
|---|---|---|
| `js/voice-script.js` | Builds the canonical list of voiced lines: game text plus `ai-content.js`, each with a stable id | yes |
| `js/voice-lines.js` | Maps on-screen dialogue and narrative text, heist stages, voicemails, crimes and heat to clip ids | yes |
| `js/audio.js` | Web Audio mixer with master, music, sfx, ambience, voice and radio buses. Volumes persist. Clips load and decode lazily. A voice queue handles priorities and ducks the music. A police-radio FX chain (400–3000 Hz band-pass plus saturation) | queue, volumes, manifest helpers |
| `js/radio.js` | NEON 88.7: music alternates with DJ, news, ad and traffic breaks. Game events unlock reactive segments, such as news of the heist you just pulled. The station keeps time while you are on foot | scheduler |
| `js/ai-media.js` | Browser glue: start-screen key art and looping cinematic, voiced intro with Skip, briefing card with voicemail, subtitles, mixer, dispatch, barks, engine, siren | headless Chromium check: `tests/ai-media-browser.cjs` (`npm run test:e2e -- ai-media-browser`) plays the intro, opens and skips a briefing and runs the radio, with and without `manifest.json`, and fails if the main thread stops answering |
| `js/game-events.js` | Tiny event bus. A listener that throws cannot break gameplay | yes |

**Hook API.** `game.js` creates `gameEvents` and calls `attachAiMedia({ events, sfx, getState })`
once. It emits `game:start`, `heist:accept`, `heist:<result.type>`, `crime`, `weapon:fire`,
`weapon:reload` and `vehicle:collision`. Everything else is observed: the dialogue and narrative
text the game already renders, and a 4 Hz `getState()` poll of `{started, driving, speed, heat,
district}`. In game.js that is a 12-line block plus 10 one-line `emit` calls.

**Behaviour.**
- **Dialogue.** Each scripted turn plays in its character's voice. A composite turn, such as
  "contract complete" followed by the next line, plays as a sequence. If Gemini Nano rewrites a
  line on the device, no clip matches the new text, so the scripted read keeps playing.
- **Briefing.** Accepting a contract shows a card with the fal.ai clip, a phone ring, the narrated
  brief and then the fixer's voicemail. X or Skip dismisses it.
- **Driving.** Getting in a car starts the engine loops, pitched by speed, and NEON 88.7. N
  toggles the radio.
- **Crimes.** Each crime triggers a dispatch call matched to the crime, heat band, district and
  heist, played through the radio FX, plus pedestrian barks. The siren loop fades in from heat 40.
  "Suspect lost" plays when heat drops back to zero.
- **Radio news.** Completed heists and crimes unlock their radio news segments, which play once.
- **Autoplay and accessibility.** The AudioContext is created on the first pointer, key or touch
  gesture. Until then, video cinematics play muted. `prefers-reduced-motion` swaps every video for
  its poster. Voicemail, dispatch, radio and bark lines are subtitled.

**Tests:** `tests/audio.test.mjs` covers:
- every scripted line id has a clip on disk with the right byte count;
- every clip passed speech-to-text QA for its current hash;
- one voice per character;
- dialogue matching for every reachable turn;
- dispatch selection by heat band, district and heist, with no repeats;
- voice-queue priority and ducking;
- volume persistence;
- radio scheduling;
- the asset weight and generation budgets;
- that no key-like strings appear in the generated JSON.
