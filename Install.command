#!/bin/bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
root=$(cd "$(dirname "$0")" && pwd)
[[ $(uname -m) == arm64 ]] || { echo "Use an Apple silicon Mac in native mode."; exit 1; }
for tool in python3.13 ffmpeg git swiftc; do
    command -v "$tool" >/dev/null || { echo "Missing $tool. See README.md for prerequisites."; exit 1; }
done
"$root/scripts/build.sh"
umask 077
support="$HOME/Library/Application Support/HallowVoice"
mkdir -p "$support"
cd "$support"
mkdir -p assets voices
if [[ ! -x py/bin/python ]]; then python3.13 -m venv py; fi
if ! py/bin/python -m pip --version >/dev/null 2>&1; then py/bin/python -m ensurepip; fi
py/bin/python -m pip install -r "$root/requirements.txt"
revision=21de4138cc8fc0ef88fad2d8e755973ee1982b97
if [[ ! -f runtime/REVISION || $(cat runtime/REVISION) != "$revision" ]]; then
    temp=$(mktemp -d "$support/runtime.XXXXXX")
    trap 'rm -rf "$temp"' EXIT
    git clone -q --no-checkout https://github.com/ailuntx/OmniVoice-MLX.git "$temp/src"
    git -C "$temp/src" checkout -q --detach "$revision"
    mkdir "$temp/new"
    cp -R "$temp/src/omnivoice" "$temp/src/LICENSE" "$temp/new/"
    echo "$revision" > "$temp/new/REVISION"
    if [[ -d runtime ]]; then mv runtime "$temp/old"; fi
    mv "$temp/new" runtime || { mv "$temp/old" runtime; exit 1; }
fi
py/bin/python "$root/scripts/model.py"
py/bin/python "$root/scripts/grams.py"
HALLOW_HOME="$support" py/bin/python -B "$root/Engine/worker.py" </dev/null
umask 022
dest=/Applications/HallowVoice.app
if [[ ! -w /Applications ]]; then
    mkdir -p "$HOME/Applications"
    dest="$HOME/Applications/HallowVoice.app"
fi
if [[ -e "$dest" ]]; then
    echo "Keeping $dest intact. Quit the previous app and replace it with $root/build/HallowVoice.app to update."
else
    ditto --norsrc "$root/build/HallowVoice.app" "$dest"
    codesign --verify --strict "$dest"
    echo "Installed $dest. Open HallowVoice from Applications."
fi
