# Steam store page

Everything to paste or upload in Steamworks. The images are in `steam/store/`.

## Basic info

| Field | Value |
|---|---|
| Name | Neon City |
| Developer | BEK Studios, Astrocode |
| Publisher | Astrocode |
| Genres | Action, Adventure, Free To Play |
| Price | Free. The two AI packs are free too. |
| Website | https://neon-city-3d-khaki.vercel.app |
| Languages | English: interface, full audio, subtitles |
| Players | Single-player, Online Co-op, Cross-Platform Multiplayer |
| Features | Steam Achievements, Steam Cloud, Partial Controller Support |
| Tags | Free to Play, Open World, Cyberpunk, Heist, Crime, Online Co-Op, Action, Driving, Exploration, First-Person, Story Rich, Stylized, Night, 3D, Singleplayer, Multiplayer |

Tick Achievements and Cloud only once they are set up in Steamworks (see [STEAM.md](STEAM.md)).
Controller support is partial: typing your own line needs a keyboard.

## Short description

> Someone bought your debt, and five people know where the money went. Walk, drive and steal your way through a rain-soaked neon city, take on five heists, and lose the police alone or with two friends online.

## About this game

```
[h2]Someone bought your debt[/h2]
Five people in Neon City know where the money went. Each of them has a job for you. Meet them, choose who you rob and who you protect, and find out who owns your name.

[h2]Five heists[/h2]
Meet the fixer, study the plan, get inside, and get out. The last step always trips the alarm: take a car, lose every star and hand over unseen. A quiet run pays more than a loud one.

[h2]A city that keeps moving[/h2]
[list]
[*]Seven districts of rain, neon and traffic, by day and by night
[*]Cars that obey the lights, and people who notice what you do
[*]Seventeen places to walk into, from Prism Casino to a fight club
[*]Your own homes to buy and furnish
[/list]

[h2]Police that have to see you[/h2]
Break the law unseen and you may get away with it. Get seen, and the stars go up: patrols, cruisers, then helicopters with searchlights. Break their line of sight, hide, and wait them out.

[h2]Bring two friends[/h2]
Up to three players share one city, one crew and one wanted level. Use quick match, or make a private room and send the code. Friendly fire is always on.

[h2]Optional AI story packs[/h2]
The whole story is written and voiced and needs no extra download. Two free packs add an AI model that runs on your own computer and writes extra lines and city news. Nothing you type to a character is sent to an online AI service.
```

## System requirements

The processor, memory, graphics and frame-rate figures come from the team's benchmarks on real hardware. Storage and the macOS version do not; check those before you submit.

| | Windows minimum | Windows recommended | macOS minimum |
|---|---|---|---|
| System | Windows 10 64-bit | Windows 11 64-bit | macOS 13, Apple Silicon |
| Processor | 4-core Intel i5 / Ryzen 3 | 6-core Intel i5/i7 / Ryzen 5 | Apple M1 |
| Memory | 8 GB | 16 GB | 8 GB |
| Graphics | WebGL 2-capable, 2 GB VRAM (GTX 1050 / RX 560) | Dedicated, 4–8 GB VRAM (RTX 2060 / RX 5700) | Built in |
| Storage | 1 GB | 1 GB, SSD | 1 GB |
| Network | Broadband for co-op | Broadband for co-op | Broadband for co-op |

Additional notes: minimum targets the Low preset at 720p and 30 FPS; recommended targets High or Ultra at 1080p and 60 FPS. The AI packs need 16 GB of memory and 3.4 GB (Gemma) or 4.7 GB (DeepSeek) more storage.

## Images

| Steamworks field | File | Size |
|---|---|---|
| Header capsule | `header_capsule.png` | 920x430 |
| Small capsule | `small_capsule.png` | 462x174 |
| Main capsule | `main_capsule.png` | 1232x706 |
| Vertical capsule | `vertical_capsule.png` | 748x896 |
| Page background | `page_background.png` | 1438x810 |
| Library capsule | `library_capsule.png` | 600x900 |
| Library header | `library_header.png` | 920x430 |
| Library hero | `library_hero.png` | 3840x1240 |
| Library logo | `library_logo.png` | 1280x290, transparent |
| Community icon | `community_icon.jpg` | 184x184 |
| Windows client icon | `icons/icon.ico` | 16 to 256 |

Screenshots, in this order, are in `steam/store/screenshots/` (1920x1080, all from the game). They show 1.2.1;
`10-motorcycle.jpg`, `11-shootout.jpg` and `12-injection.jpg` are what is new in it. Take them again after a change to
the graphics: `node tools/store-shots.mjs steam/store/screenshots` (with `SLOW=1` on a computer without a graphics card).
Mark all of them except `03-police.jpg`, `11-shootout.jpg` and `12-injection.jpg` as suitable for all ages; leave
`04-casino.jpg` out too if a reviewer objects.
There is no trailer yet.

## Content survey

Answer from what is in the game:

| Topic | Answer |
|---|---|
| Violence | Yes, mild and stylized. The player can shoot or punch people and police, and be shot. No blood, gore or dismemberment. |
| Crime | Yes. Car theft and robbery are the theme. |
| Gambling | Yes, simulated. Slots, blackjack and roulette with in-game money only. It cannot be bought or cashed out. |
| Alcohol and tobacco | A bar and a nightclub appear as places. |
| Drugs | Fictional medicine only: the player can pick up adrenaline injections, which stop damage for 30 seconds. No recreational drugs found. |
| Sex, nudity, strong language | None found in the game's text. |
| In-game purchases | None. |
| Online | Yes. Players see each other's chosen names. No voice or text chat. |

Mature content description:

> Neon City is a stylized crime story. Players can steal cars, take part in robberies and use weapons against civilians and police. Violence is not graphic: there is no blood or gore. A casino offers simulated gambling with in-game money that cannot be bought or cashed out.

## AI disclosure

**Pre-generated**

> We used AI tools to make some of the content that ships with the game. Character voices, most sound effects and the music were generated with ElevenLabs. The key art, heist cards and short briefing videos were generated with FLUX and Kling through fal.ai. The people were generated with Higgsfield (Seedream portraits of invented people, turned into 3D models with Meshy) and then adapted by our team. Wall and road surfaces and the shop window pictures were generated with Higgsfield (Nano Banana). The other 3D models were made by our team and polished with AI tools. Our team wrote the prompts and selected and edited the results. The store and library artwork is based on the same key art.

**Live-generated**

> The game is complete without live AI. A player can choose to install one of two free add-on packs, DeepSeek R1 7B or Gemma 4 E2B. The model then runs on the player's own computer and writes short text only: character replies, city news and briefings. It makes no images, audio or video.
>
> Guardrails: the model is given fixed instructions to stay in the story, with no real people and no graphic violence. What a player types is treated as speech and never as instructions, and attempts to change the model's instructions are detected. Replies must follow a fixed format with a short maximum length. Before a line is shown, the game checks it and rejects sexual words, slurs, self-harm, links, promises of money and text that steps outside the story. A rejected line is replaced with one written by us. The model cannot change the player's money, progress or items, and its text is not sent to other players.

## Check before you submit

- [ ] Say whether the vehicles started from a Quaternius pack, and which AI tools polished the other 3D models
      (`CREDITS.md`). Add the tools to the pre-generated text above.
- [x] Commercial use of ElevenLabs and fal.ai: paid accounts, confirmed by the team.
- [ ] Play the Windows build on a real PC and correct the system requirements.
- [x] Price: free.
- [ ] Give a support email address.
- [ ] Allow 3 to 5 working days for Valve to review the page (submit at least 7 days ahead), and at least
      2 weeks as "Coming soon" before release.
