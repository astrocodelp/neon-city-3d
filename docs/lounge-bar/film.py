"""Cut the narrated walkthrough: camera moves over the 4K still, mixed with the generated audio.
  python film.py hero.png audio_dir out.mp4      (audio_dir holds singer, dj, crowd and host .mp3)
"""
import subprocess, sys
from PIL import Image

still, audio, out = sys.argv[1:4]
FPS, DUR, FADE = 30, 34.0, .6
# start time, then (centre x, centre y, width) at the start and end of the move, timed to the host's words
SHOTS = [
    (0.0, (1920, 1080, 3840), (1920, 1060, 3400)),
    (7.3, (1000, 1000, 1750), (880, 980, 1500)),     # "To your left, the stage"
    (12.2, (1430, 900, 1500), (1430, 480, 1500)),    # "Behind the bar, light climbs"
    (16.1, (2350, 560, 1400), (2560, 560, 1400)),    # "Upstairs, four tables"
    (21.9, (2750, 1180, 1500), (2690, 1180, 1300)),  # "the DJ takes over"
    (26.2, (1920, 1060, 2900), (1920, 1080, 3840)),
]
im = Image.open(still).convert('RGB')
W, H = 1920, 1080

def frame(k, t):
    t0, a, b = SHOTS[k]
    t1 = SHOTS[k + 1][0] + FADE if k + 1 < len(SHOTS) else DUR
    u = min(1, max(0, (t - t0) / (t1 - t0))); u = u * u * (3 - 2 * u) * .5 + u * .5
    x, y, w = (p + (q - p) * u for p, q in zip(a, b)); h = w * 9 / 16
    x = min(max(x, w / 2), 3840 - w / 2); y = min(max(y, h / 2), 2160 - h / 2)
    return im.resize((W, H), Image.BICUBIC, box=(x - w / 2, y - h / 2, x + w / 2, y + h / 2))

mix = (
    "[1]atrim=0:24,afade=t=in:d=1,afade=t=out:st=20.8:d=2.6,volume=1.0[s];"
    "[2]atrim=16:32,asetpts=PTS-STARTPTS,afade=t=in:d=1.6,afade=t=out:st=9.6:d=2.6,adelay=21700:all=1,volume=0.95[d];"
    f"[3]aloop=-1:size=2000000,atrim=0:{DUR},afade=t=in:d=0.5,afade=t=out:st={DUR-2.5}:d=2.5,volume=4.5[c];"
    "[4]adelay=3000:all=1,volume=1.7,asplit[v][k];"
    "[s][d]amix=inputs=2:normalize=0:duration=longest[m];[m][k]sidechaincompress=threshold=0.03:ratio=5:attack=40:release=500[md];"
    f"[md][c][v]amix=inputs=3:normalize=0:duration=longest,apad,atrim=0:{DUR},loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[a]")
cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-']
for n in ('singer', 'dj', 'crowd', 'host'): cmd += ['-i', f'{audio}/{n}.mp3']
cmd += ['-filter_complex', mix + f";[0]fade=t=in:d=1,fade=t=out:st={DUR-1.6}:d=1.6,format=yuv420p[v0]", '-map', '[v0]', '-map', '[a]',
        '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', str(DUR), out]
p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
for i in range(int(DUR * FPS)):
    t = i / FPS
    k = max(j for j, s in enumerate(SHOTS) if s[0] <= t)
    f = frame(k, t)
    if k and t - SHOTS[k][0] < FADE: f = Image.blend(frame(k - 1, t), f, (t - SHOTS[k][0]) / FADE)
    p.stdin.write(f.tobytes())
p.stdin.close()
sys.exit(p.wait())
