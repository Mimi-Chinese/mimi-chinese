"""Trial of a more natural voice: CosyVoice2-0.5B (Apache-2.0, FunAudioLLM) on CPU.
Makes audio-trial/s/<story>-<line>.mp3 for a few stories so the new voice can be compared with the
current Kokoro audio in the app (Aa > Voice > New voice). Runs in .github/workflows/voice-trial.yml.
Usage: python tools/voice_trial.py <repo root> <CosyVoice checkout> <model dir> <story ids, comma separated>"""
import json, os, subprocess, sys, time
root, cv, model, ids = sys.argv[1], sys.argv[2], sys.argv[3], [int(x) for x in sys.argv[4].split(',')]
sys.path[:0] = [cv, os.path.join(cv, 'third_party/Matcha-TTS')]
import soundfile as sf
from cosyvoice.cli.cosyvoice import CosyVoice2
S = {s['id']: s for s in json.loads(open(os.path.join(root, 'stories.js'), encoding='utf8').read().strip()[len('window.STORIES='):-1])}
tts = CosyVoice2(model, load_jit=False, load_trt=False, fp16=False)
prompt = os.path.join(cv, 'asset/zero_shot_prompt.wav')  # current CosyVoice takes the prompt as a file path
out = os.path.join(root, 'audio-trial', 's'); os.makedirs(out, exist_ok=True)
done = []
for sid in ids:
    for i, x in enumerate(S[sid]['s']):
        path = f'{out}/{sid}-{i}.mp3'; done.append(f'{sid}-{i}')
        if os.path.exists(path): continue
        text = ''.join(t[0] for t in x['t']); t0 = time.time()
        for j in tts.inference_zero_shot(text, '希望你以后能够做的比我还好呦。', prompt, stream=False):
            sf.write('/tmp/x.wav', j['tts_speech'].squeeze(0).numpy(), tts.sample_rate)  # torchaudio.save crashes on the CPU runner
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', '/tmp/x.wav', '-ac', '1', '-b:a', '48k', path], check=True)
        print(sid, i, text, f'{time.time() - t0:.1f}s', flush=True)
json.dump({'s': done}, open(os.path.join(root, 'audio-trial', 'index.json'), 'w'))
