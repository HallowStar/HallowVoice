"""Fetch only the pinned model files, and verify them before installation."""
from pathlib import Path
import hashlib
import json
import subprocess
import tempfile

revision = 'b222e4d82e7bc20323be736ef05fcfc50defb71b'
base = f'https://huggingface.co/mlx-community/OmniVoice-8bit/resolve/{revision}/'


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


for name, expected in json.loads(Path(__file__).with_suffix('.json').read_text()).items():
    path = Path('model') / name
    if path.exists() and digest(path) == expected:
        continue
    path.parent.mkdir(parents=True, exist_ok=True)
    print(f'Downloading {name}', flush=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as temp:
        partial = Path(temp) / 'download'
        subprocess.run(['/usr/bin/curl', '--proto', '=https', '-fL', '--retry', '3',
                        '--connect-timeout', '30', '--output', str(partial), base + name], check=True)
        if digest(partial) != expected:
            raise RuntimeError(f'Checksum mismatch for {name}')
        partial.replace(path)
print('Model checksums verified')
