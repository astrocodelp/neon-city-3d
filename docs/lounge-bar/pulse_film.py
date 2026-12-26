"""Cut the PULSE film: the four generated clips, cross-faded, over the music, crowd and host line.
  python pulse_film.py pulse_dir audio_dir out.mp4
"""
import subprocess, sys
clips, audio, out = sys.argv[1:4]
# clip, first second used: each opens on the empty room and the people fade in, so start once they are there
ORDER, END, FADE = (('bar', 0.9), ('singer', 1.6), ('dj', 0.7), ('room', 1.5)), 6.0, .4
AT = [0]                                        # when each clip starts in the film
for _, t0 in ORDER: AT.append(AT[-1] + END - t0 - FADE)
DUR = round(AT[-1] + FADE, 3)
cmd = ['ffmpeg', '-y', '-loglevel', 'error']
for n, _ in ORDER: cmd += ['-i', f'{clips}/{n}.mp4']
for n in ('singer', 'dj', 'crowd', 'pulse-host'): cmd += ['-i', f'{audio}/{n}.mp3']
f = ''.join(f'[{i}:v]fps=30,scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,'
            f'tpad=stop_mode=clone:stop_duration=1,trim={t0}:{END},setpts=PTS-STARTPTS,settb=1/30,format=yuv420p[c{i}];' for i, (_, t0) in enumerate(ORDER))
last = 'c0'
for i in range(1, len(ORDER)):
    f += f'[{last}][c{i}]xfade=transition=fade:duration={FADE}:offset={AT[i]:.3f}[x{i}];'; last = f'x{i}'
f += f'[{last}]fade=t=in:d=0.8,fade=t=out:st={DUR-1.2}:d=1.2[v];'
dj = AT[2]                                   # the DJ track takes over with the DJ clip
f += (f'[4]atrim=0:{dj+1.5},afade=t=in:d=0.6,afade=t=out:st={dj-.5}:d=2,volume=1.0[s];'
      f'[5]atrim=16:{16+DUR-dj+.5},asetpts=PTS-STARTPTS,afade=t=in:d=1,adelay={int((dj-.5)*1000)}:all=1,volume=0.95[d];'
      f'[6]aloop=-1:size=2000000,atrim=0:{DUR},volume=4[c];'
      '[7]asplit[h1][h2];[h1]atrim=0:6.45,adelay=500:all=1[p];'       # the line opens the film ...
      f'[h2]atrim=6.45,asetpts=PTS-STARTPTS,adelay={int((AT[3]+1.2)*1000)}:all=1[q];'  # ... and names the club over the last clip
      '[p][q]amix=inputs=2:normalize=0:duration=longest,volume=1.7,asplit[h][k];'
      '[s][d]amix=inputs=2:normalize=0:duration=longest[m];[m][k]sidechaincompress=threshold=0.03:ratio=5:attack=40:release=500[md];'
      f'[md][c][h]amix=inputs=3:normalize=0:duration=longest,apad,atrim=0:{DUR},loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000,'
      f'afade=t=out:st={DUR-2}:d=2[a]')
cmd += ['-filter_complex', f, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium',
        '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', str(DUR), out]
sys.exit(subprocess.run(cmd).returncode)
