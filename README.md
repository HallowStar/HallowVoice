# HallowVoice

HallowVoice is a local speech studio for Apple silicon Macs. Paste a script, choose a voice and listen in English, Indonesian or both. The studio joins the sentences into one 24 kHz mono WAV, with an AI speech label in the file metadata.

The Mac app runs a Swift window with a bundled WebKit interface. A Python process loads the speech model on the first take and exits with the app. They communicate through private pipes. No browser, local web server, API key or subscription is needed.

## Install on a new Mac

Use macOS 14 or later on Apple silicon, Xcode Command Line Tools, Python 3.13 and FFmpeg. The initial setup needs internet access and several GB of free space. With Homebrew installed, the following commands install the dependencies and build the app. Run `xcode-select --install` first if you need the developer tools.

```sh
brew install python@3.13 ffmpeg
git clone https://github.com/HallowStar/HallowVoice.git
cd HallowVoice
./Install.command
```

Open **HallowVoice** in Applications or search Spotlight. The installer uses your personal Applications folder if the system folder is unavailable. The build is locally signed and has no Apple notarization. On a repeat install, the script keeps an existing app and prints the location of the new build.

Setup installs the speech engine, its dependencies and the verified model under `~/Library/Application Support/HallowVoice/`. Keep this folder and Python 3.13 and FFmpeg installed. The repository can be moved after installation. To rebuild the window and bundled code without downloading dependencies, run `./scripts/build.sh` and open `build/HallowVoice.app`.

## Make a take

1. On a fresh installation, click **+ Add voice**. Choose a clear, authorized recording of one speaker lasting 3–15 seconds. Enter a character name and the words spoken in the sample. Use only voices you have permission to synthesize.
2. Paste up to 50,000 characters. **Auto** detects the language of each sentence. You can also select one language or use `[en]` and `[id]` to override it within a line.
3. Choose a speed from 0.8× to 1.2×. Press **⌘ Return** to generate. The first phrase can take longer while the model loads. **Pause after part** finishes the current phrase. **Resume** continues the unchanged script in this window.
4. Listen and press **⌘ S** to save the latest take. Save before closing. In-progress takes, script edits and voices added in the window last for the session.

With two speakers named Ava and Rani, try this dialogue.

```text
[Ava] Good morning. [pause 0.5] Are you ready?
[Rani] Aku sudah siap. [en] Let's go!
```

Blank lines give longer breaks. Explicit pauses of 0.1–10 seconds keep their duration at every speed. The output is synthetic and can vary in pronunciation, timing and resemblance to the reference. Disclose that it is AI-generated when sharing it.

## Private voice library

The repository contains no voice recordings, personal transcripts, saved takes or model weights. Generation works offline after setup. The app reads any saved voice library from `~/Library/Application Support/HallowVoice/voices/`. Keep this folder private. Compare and Practice appear when optional local comparison audio and phrases are configured.

For a reusable voice, put a short authorized WAV in that folder. Create or extend the JSON array in `profiles.json` there. Each name must be unique. The text must match the actual recording. Restart the app after editing.

```json
[
  {
    "name": "Narrator",
    "file": "narrator.wav",
    "text": "I recorded this sample for my own narration."
  }
]
```

## Development and dependencies

- `Mac/` contains the Swift app, file dialogs and worker bridge.
- `Web/` contains the script editor, language detection, segmentation and WAV assembly.
- `Engine/` handles generation, timing and signal processing.
- Run `node tests/planner.cjs` with Node 20 or newer to test script handling, speaker selection, timing and WAV assembly. Node is optional for building and running the app.

The installer fetches [OmniVoice-MLX](https://github.com/ailuntx/OmniVoice-MLX/tree/21de4138cc8fc0ef88fad2d8e755973ee1982b97) and [OmniVoice-8bit](https://huggingface.co/mlx-community/OmniVoice-8bit/tree/b222e4d82e7bc20323be736ef05fcfc50defb71b), an MLX conversion of [OmniVoice](https://github.com/k2-fsa/OmniVoice). See the upstream runtime license, model card and audio tokenizer license for their respective terms. Model checksums are in `scripts/model.json`. Setup derives English and Indonesian language scores from the installed langdetect profiles. FFmpeg handles tempo adjustment.
