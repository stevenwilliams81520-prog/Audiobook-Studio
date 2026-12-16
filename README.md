# Audiobook Studio (iPhone app, Capacitor)

Home page: **Quick speech** (text → one MP3/M4A/WAV) and **Projects** (chapters → voices → multi-track timeline → M4B/M4A/MP3/WAV).

## Files
- `src/` – source to edit: `app.css`, `mp4.js` (M4A/M4B writer), `audio.js` (storage, mixer, encoders),
  `engine.js` (voice engines), `app.js` (projects, script, voices), `quick.js` (Quick speech), `studio.js` (timeline, export, setup).
- `build.py` – bundles everything into `www/index.html` (the app Capacitor loads). Run it after any change.
- `package.json`, `capacitor.config.json`, `codemagic.yaml` – iOS build via Codemagic (no Mac needed).

## Building for iPhone (TestFlight)
1. Put this folder in a new GitHub repo and connect it to Codemagic.
2. `codemagic.yaml` uses the "Berfau ASC" integration and App Apple ID 6835655115.
3. Register the bundle ID `com.stevenwilliams.audiobookstudio` and create the app record in App Store Connect.
4. Start the "iOS TestFlight" workflow. The first build creates the `ios/` project automatically (Swift Package Manager, minimum iOS 18).
5. Voice cloning needs the **Increased Memory Limit** capability on the App ID: in the Apple Developer site, Identifiers › `com.stevenwilliams.audiobookstudio` › tick *Increased Memory Limit* › Save. Then regenerate the "Audiobook Studio App Store" profile, and in Codemagic delete the old profile and fetch it again. A stale profile gives "doesn't include the Increased Memory Limit capability".

## Voice engines
- **apple** (default in the iPhone app) – Apple's built-in voices via the local plugin in `plugins/apple-tts` (Swift, AVSpeechSynthesizer.write). Fast, offline. Enhanced/Premium voices: Settings › Accessibility › Spoken Content › Voices.
- **web** – kokoro-js inside the app (works now; downloads ~90 MB once; slower).
- **native** – Capacitor plugin `KokoroTTS` (next phase, sherpa-onnx). Used automatically when present.
  Contract: `load() -> {sampleRate, voices}`, `synthesize({text, voice, speed}) -> {sampleRate, pcm16 (base64 Int16 LE mono)}`.
- **mock** – test tones (add `?engine=mock` when opening `www/index.html` in a desktop browser).

## My Voice (cloned voices, from Voice Cloner)
- Home page › **My Voice**: read a ~10 s statement (grouped by language family; full statement or "<language> + English" recorded part by part), or import a clip. Voices are named `Name (Language)` and never overwritten.
- **Speaker clips**: 5–15 s of a native speaker plus their exact words, for languages you don't speak (Accent: Native speaker = OmniVoice with their clip, then Chatterbox turns it into your voice).
- Each voice has its own settings (model, language, accent, quality). Cloned voices appear first in every voice list (Quick speech and project characters), as `clone:<id>`.
- Models: **OmniVoice** (k2-fsa, Apache 2.0; 646 languages incl. Welsh, Irish, Breton, Cornish, Manx, Frisian) and **Chatterbox** (Resemble AI, MIT). On iPhone they run on-device via `plugins/voice-clone` (speech-swift, pinned commit) and need an 8 GB iPhone (15 Pro or newer). Statements are in `data/statements.json` (non-Welsh wording not yet checked by native speakers).
- **Clip editor** (`src/clipedit.js`): before a recording, imported audio/video or speaker clip becomes a voice it can be edited: select on the waveform, Delete (closes the gap) or Silence a cough/click/wrong word, Keep only, Cut/Copy/Paste, stitch in more files or recordings at the playhead, Quieten background (noise gate), Remove rumble (80 Hz high-pass), Level volume, Undo/Redo, zoom. A saved voice's ••• › Edit recording saves the edit as a new voice (the original is never overwritten).
- **Moving voices between iPhone and PC**: My Voice › Download all as .abvoice (or a voice's ••• › Download .abvoice file) writes `.abvoice` files (JSON: recording as base64 16-bit PCM, transcript, language, label, settings). Upload .abvoice files… (or Import audio or video… with an .abvoice file) on the other device adds them (never replacing existing ones).
- Windows: optional install (My Voice › Install voice cloning) sets up Python 3.11 environments for the workers in `desktop/voiceclone/`. Voices are kept in `Documents\Audiobook Studio\Voices`.

## Two languages in one text
- `src/langs.js` finds the language of each sentence (English, Welsh, Irish, Breton, Cornish, Manx and the main European languages).
- Quick speech: when the text (typed, PDF or .txt) has two languages, a voice row appears for the second one; each sentence is read by its language's voice.
- Projects: Script › **Two languages** (offered automatically after a PDF or .txt import) gives each language its own character and voice and tags the script line by line. Cloned voices speak the language of their lines.

## Export notes
- MP3: ID3 tags, cover art and chapter markers.
- M4B/M4A: AAC (needs iOS 26+), chapter track, iTunes tags, cover, audiobook media type.
- Files go to the iOS share sheet (Save to Files, AirDrop, etc.).

## Windows app (`desktop/`)
- Electron wrapper around the same app (`desktop/app` is filled by `build.py`). Fast voices = Windows' built-in voices (System.Speech via PowerShell); saving uses normal Windows Save dialogs.
- **Automatic builds:** `.github/workflows/windows-app.yml` builds `Audiobook-Studio-Setup-x.y.z.exe` on GitHub whenever the app changes and posts it on the repo's **Releases** page (also under the run's Artifacts).
- Local build on Windows: `python build.py`, then in `desktop/`: `npm install` and `npm run dist`.

## Icon
- `resources/icon.svg` is the source. `resources/ios-icon-1024.png` (no transparency) is copied into the iPhone app by `codemagic.yaml`; `resources/icon.ico` is the Windows icon.

## PDFs
- PDF.js (`vendor/pdfjs`, Apache-2.0) reads text PDFs directly; picture-only (scanned) pages are read with the page scanner.
