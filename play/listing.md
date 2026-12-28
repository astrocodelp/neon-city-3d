# Google Play listing — Neon City

## Release artifact

- Package name: `com.astrocodelp.neoncity`
- App name: **Neon City**
- Version: `1.2.1` (versionCode `6`)
- Release build: EAS production `1.2.1` (versionCode `6`, AAB, `stellarfirm.ai`), built 28 Dec 2026 from
  commit `2cff4cd`. Not yet uploaded to Play or tested on a device.
  - Build page: <https://expo.dev/accounts/stellarfirm.ai/projects/neon-city-3d/builds/fd29ce78-da2d-477f-ad6e-546a37c4bb40>
  - AAB: <https://expo.dev/artifacts/eas/olcBdS2YA0oejycXMEC1GKzNErDQPyTl6608lqtxFX4.aab>
  - SHA-256: `81c058cd0d50c784aefd58ae3aa98f3764b03bd97967196ea10dc38d29f5c997`
- The builds below are older and lack the current app shell, so do not submit them.
- Older EAS production build `1.1.1` (versionCode `3`, AAB, `stellarfirm.ai`):
  - Build page: <https://expo.dev/accounts/stellarfirm.ai/projects/neon-city-3d/builds/80fadc6b-af9b-4bf1-aff7-451794917c8c>
  - AAB: <https://expo.dev/artifacts/eas/K5d2Sw7DE3shZfEcrYyq1Vt3rLqL85Ze89F3Aql7FFs.aab>
  - Earlier `1.1.0` (versionCode `2`, already consumed on Play): build `d0a4942b-d6fc-4683-b186-4e99d19ad494`
- Expo preview APK builds (testing only, not Play upload):
  - `stellarfirm.ai`: build `fcd54953-6901-4ff3-a035-c1d91a55df18`
  - `stellarfirm-ai`: build `82194519-e762-49e6-a55b-c330fddb42be`

## Store listing copy

**App name** (30 chars max): `Neon City`

**Short description** (80 chars max):
`Open-world neon city: drive, take heists, build a life, find secrets.`

**Full description**:
```text
Neon City is an open-world neon-noir game in your pocket. Seven districts, five fixers, five story heists, street jobs, driving, apartments, a casino and hidden secrets — all in one compact 3D city.

You arrive with $500, a basic car and a small apartment. Someone bought your debt, and five people know where the money went. Take contracts from Mara Chen and the other fixers, work street jobs to pay the bills, upgrade your cars, buy a better home, and decide who you trust.

WHAT'S INSIDE
• Seven neon districts to explore on foot or behind the wheel
• Five story contracts with planning, entry, getaway and handover stages
• Free-roam driving, traffic, police heat and wanted stars
• Street jobs: courier runs, car theft, holdouts, tailing and getaways
• Apartments, furniture placement, TVs and property upgrades
• Phone with GPS, property listings, progress, perks and achievements
• Casino games, Pixel Arena arcade, photo mode and hidden easter eggs
• Touch controls on phone and tablet; no account and no ads

PLAY YOUR WAY
The game saves progress on your device. It works without an account, without purchases and without ads. The story director uses scripted content on phones. The city loads from the web the first time; after the first full online visit it also starts offline, with the streets and rooms you have already visited.

Neon City is a fictional game. All characters, brands and locations are invented. No real people are depicted. Contains non-graphic action violence, crime themes and simulated gambling with in-game money only.
```

**Category**: Games → Action (or Adventure)

**Tags**: open world, crime, driving, story, single player, pixel

**Contact email**: `hey@stellarfirm.ai`

**Privacy policy URL** (live; Vercel clean URL):
`https://neon-city-3d-khaki.vercel.app/privacy`

## Graphics in this folder

| Asset | File | Play requirement |
|---|---|---|
| App icon | `play/icon-512.png` | 512×512 PNG |
| Feature graphic | `play/feature-graphic.png` | 1024×500 PNG |
| Phone screenshots (landscape) | `play/screenshots/01-start-landscape.png`, `02-gameplay-landscape.png` | 1280×720 PNG |
| Phone screenshots (portrait) | `play/screenshots/03-start-portrait.png`, `04-gameplay-portrait.png` | 720×1280 PNG |

## Play Console declarations (suggested answers — verify in Console)

- **App access**: All functionality is available without special access; no login required.
- **Ads**: No ads.
- **In-app purchases**: None.
- **Data safety**: No personal data collected or shared by the game. Saves stay on-device. Network
  requests to the static hosting provider (Vercel) carry standard technical request data; confirm the
  final Data safety wording in Play Console against the current policy definitions.
- **Content rating**: Complete the IARC questionnaire honestly. Expected flags: non-graphic violence,
  crime themes, weapons, simulated gambling with virtual money only (no real-money gambling), no user
  communication, no location sharing, no personal information sharing.
- **Target audience**: 13+ / general audience; not primarily child-directed.
- **Government apps / financial features / health**: No.
- **News**: No.
- **COVID-19 / sensitive permissions**: No.

## Release steps

1. Deploy the latest `main` branch to Vercel so the PWA, mobile fixes and `privacy.html` are live, and
   confirm the privacy policy URL returns 200.
2. In Play Console, create the app for package `com.astrocodelp.neoncity` (if it does not exist),
   complete the store listing, graphics, content rating, data safety and privacy policy sections.
3. Upload the `1.2.1` production AAB (linked above) to **Internal testing** first and test the installed build: launch with no network, retry, Back,
   photo sharing, and launch offline after one full online visit.
4. Promote the tested release to production and submit for review.

EAS Submit can automate upload once a Play Console service account with **Release to testing tracks**
access is created and its JSON key is placed outside git:

```bash
cd mobile-expo
EXPO_ACCOUNT=stellarfirm.ai npx eas-cli submit -p android \
  --id fd29ce78-da2d-477f-ad6e-546a37c4bb40 \
  --profile production --non-interactive
```
