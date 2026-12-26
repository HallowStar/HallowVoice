"""Private stdin/stdout transport. A fresh process is owned by one app instance."""
import base64
import json
import os
import sys

# Keep stdout exclusively for protocol frames, including during native imports.
out = os.fdopen(os.dup(1), 'wb')
os.dup2(2, 1)
from engine import synth, profiles


def render(req):
    text = ' '.join(req['text'].split())
    pace, seed = float(req['pace']), int(req['seed'])
    language, voice = req['language'], req['voice']
    if not 0 < len(text) <= 200 or not any(c.isalnum() for c in text):
        raise ValueError('Invalid sentence')
    if language not in ('en', 'id') or pace not in (.8, .9, 1., 1.1, 1.2) or not 0 < seed < 2**31:
        raise ValueError('Invalid settings')
    custom = None
    if voice == 'custom':
        pcm = base64.b64decode(req['pcm'], validate=True)
        transcript = ' '.join(req['transcript'].split())
        if len(pcm) % 2 or not 144000 <= len(pcm) <= 720000 or not 2 <= len(transcript) <= 500:
            raise ValueError('Invalid character sample')
        custom = pcm, transcript
    elif voice not in {str(i) for i in range(len(profiles))}:
        raise ValueError('Unknown character')
    return synth(text, pace, seed, voice=voice, custom=custom, language=language)


for line in sys.stdin.buffer:
    try:
        if len(line) > 1_200_000:
            raise ValueError('Oversized message')
        result = base64.b64encode(render(json.loads(line)))
    except Exception as error:
        print('Generation failed:', type(error).__name__, file=sys.stderr)
        result = b'ERROR'
    out.write(result + b'\n')
    out.flush()
