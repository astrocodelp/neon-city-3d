# Two-story lounge bar

![Lounge bar, main view](lounge-4k.jpg)

A concept visualization, separate from the game. The venue is modelled to scale in metres (20 x 16.2, 8.2 high)
and path-traced in Blender Cycles. `lounge.py` checks the table count (6 ground, 4 mezzanine) on every run.

| File | What it is |
|---|---|
| `lounge-4k.jpg` | Main view, 3840 x 2160 |
| `view-plan.jpg`, `view-stage.jpg`, `view-dj.jpg`, `view-mezz.jpg` | Floor plan (the 2 booths under the mezzanine are hidden from above) and close views |
| `lounge-film.mp4` | 34-second narrated walkthrough |
| `pulse-film.mp4` | PULSE film, 18 seconds: four AI-generated clips with music and host |
| `pulse/` | The four clips (ElevenLabs, Seedance 2.5) and the Blender frames they start from |
| `audio/` | Singer, DJ, crowd and host tracks (ElevenLabs) |

```
pip install bpy pillow scipy
python lounge.py --view hero --width 3840 --samples 72 --out hero.png
python grade.py hero.png hero-graded.png
python film.py hero-graded.png audio lounge-film.mp4
python pulse_film.py pulse audio pulse-film.mp4
```
