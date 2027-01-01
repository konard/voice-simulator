# Voice Simulator Web App

The demo web app for `voice-simulator`. It imports the library from
`src/index.js` and uses the same build output for GitHub Pages, Electron
desktop packages, and Capacitor mobile projects.

## Workspace

Use the top bar to focus any of the ten tools without stopping a running
simulation. On small screens swipe the bar to reach **Layout**. Pick Studio,
Performance, Broadcast or Analysis. Move panels up or down, reduce spacing,
choose a palette and change the width and side of the 3D view on large
screens. **Reset layout** restores the default. The layout record in local
storage contains these presentation settings. Its order drives
the React panels and a Links Notation navigation document rendered by
[`@link-foundation/ui`](https://github.com/link-foundation/ui).
The app installs version 1.0.0 via npm and uses its React adapter. The
Chromium check in `scripts/check-app-copy.mjs` opens each panel, changes
both layout options, moves Portrait to the front and reloads the page.
It checks the saved layout at 1366, 768 and 320 CSS pixels before
restoring the defaults.

In **Portrait**, start with a front-facing photograph or a self-contained
3D model. **Fit an airway scan** accepts a local binary STL or the
included MRI example. Review the area plot and apply the four proposed
settings to the moving tract. [Portrait and airway controls](../../docs/PORTRAIT.md) describes
marker correction, HTTPS downloads and the CPU preview. Search the **Head**
editor for any parameter, including advanced fields such as
[oral moisture](../../docs/SURFACE-LOSSES.md). Leave the edited-head
option checked when fitting recorded speech to preserve proportions
outside the fit.

## Controls

- Type text in English, Russian, Hindi or Mandarin, use one of the seven
  [compact language packs](../../docs/language-packs.md) or enter raw IPA.
  Press **Speak**. The app plans the transcription on the main thread. The acoustic
  simulation runs in a Web Worker (`src/engine/synth-worker.js`) and audio is
  streamed to Web Audio in chunks.
- English text can be spoken with a General American, British,
  Australian or Indian accent (the accent selector appears for English).
- While it speaks, the text and its IPA (split into syllables) light up the
  current word and syllable (`src/components/SpokenText.js`,
  `src/components/highlight.js`), on the same clock as the audio and the
  3D view.
- The three.js view (`src/viewer/head-viewer.js`) shows the low-poly head
  with its teeth, tongue and palate, animates the jaw, lips and tongue,
  colours the tract by the simulated pressure and marks the microphone.
- **Talking character** (`src/components/CharacterPanel.js`,
  `src/viewer/character-viewer.js`): the same articulation animates a
  head-only character. The procedural demo face (`src/viewer/demo-face.js`)
  has ARKit-named morph targets; a loaded `.vrm`, `.glb` or `.gltf` model
  is bound through `bindRig` (ARKit, Oculus, VRM, VRoid, MMD names) or the
  vowel expressions of its VRM data. The file never leaves the device.
- Modes: sound and 3D, sound only, or 3D only.
- The editor opens on California Male. Pick any of the four California
  voices, an artistic style or an older preset. Use `?preset=californiaGirl&seed=1`
  to reproduce a particular voice. A seed alone retains the earlier unrestricted range.
- **Motion and pulse** defaults to continuous motion and balanced airflow.
  Select **Classic simulation** to use the library's default model.
- In **Speak**, open **English narration** and choose **Read with the narrator**
  to hear a fixed experimental reader with either physics setting. This uses
  the [LJ Speech profile](../../docs/case-studies/issue-232/listen.md) for
  that take. It provides audio and articulation without pressure fields.
- **Replay last take** plays the completed recording even after editing the text.
  **Speak** reuses cached audio and pressure fields. With ordinary speech,
  editing a pause-delimited phrase preserves other phrases in the cache.
  Continuous gestures, listener effects and breathing keep the whole take together.
- **Monitor** lets you scrub through the recorded score, airway and audio.
  **Instrument** plays an editable sequence of notes, vocal percussion and IPA.
  **Capture** records the viewer with optional camera slots or opens a clean
  window for OBS. See the [studio guide](../../docs/case-studies/issue-232/README.md)
  for channel recording, synchronized depth capture and WAV head recovery.
- **Copy a voice** (`src/components/VoiceMatch.js`): upload a recording or
  record yourself with the speaker's permission. **Use last generated audio**
  uses the samples, language and text from playback. Choose a rendering tier
  and a limit of 1 to 120 candidates. The default fast fit uses a waveguide.
  High through reference simulate in 3D and can take much longer. A worker
  reports each render and **Cancel** stops it. A search can finish early.
  **Use this voice** applies the estimated head. Several geometries may sound
  similar. The result estimates voice parameters.
- **Recognise speech**: start the microphone, or choose or drop an audio file.
  The on-device worker shows provisional text and IPA as it processes the
  audio, highlights recognised syllables, and labels language changes and
  detected speech modes. **Speak back** puts the final text and its first
  language into the synthesis controls and reads it aloud.
- **Copy a voice** (after **Recognise speech**): start the microphone or
  choose an audio file. The local session shows the current pass, the recognised
  text and syllables, fitted parameters, and the stability of the fit.
  **Speak main text with this voice** applies the fitted voice to the app and
  reads the main text. **Repeat what was said** synthesises the last finished
  utterance. **Reset copied voice** restores the head shown before the session.
  Saving the voice or exporting its audio requires checking the speaker
  permission box. The app keeps that choice for the current speaker on this
  page only.
- **Acoustics** (`src/components/AcousticsSettings.js`): microphone
  distance and angle, room preset, or a simulated box of air around the
  head on the 3D tiers.
- **Download** (`src/components/ExportControls.js`): the last utterance as
  WAV, FLAC, AIFF or AU, with a choice of bit depth and float samples.
- The Pages deployment serves the current build. Check out a historical commit to compare an earlier release.
- Audio and visual quality tiers are chosen automatically from a benchmark
  and a runtime governor that keeps the load under 80%; the HUD shows both
  loads. A fixed tier can be selected too.
- Audio plays through one `AudioWorkletNode` (`src/engine/worklet-player.js`
  with the processor of `voice-simulator/playback`): a `SharedArrayBuffer`
  ring when the page is cross-origin isolated (`worklet-shared`), the
  node's message port otherwise (`worklet-port`), and one buffer source per
  chunk where `AudioWorklet` is missing (`buffer`). The HUD shows the mode
  and the underruns of the utterance; an underrun fades out and in.

![Voice simulator web app preview](../../docs/screenshots/example-app/example-app.png)

> The preview image above is regenerated automatically on every push to `main`
> by the `preview-regen` job in `.github/workflows/example-app.yml`. Run it
> locally with `npm run example:web:preview-images`.

## Local Setup

```bash
npm install --prefix examples/universal-app
```

To check microphone copying with a synthetic 20-second recording at normal
speed and 6× CPU throttling, run from the repository root:

```bash
npm ci
npx playwright install chromium
node scripts/check-app-copy.mjs
```

The check measures the longest main-thread task and counts requests during
capture. It saves the panel to `docs/screenshots/copy-voice.png`.

## Web

```bash
npm run example:web:dev
npm run example:web:build
npm run example:web:preview
```

`VITE_CROSS_ORIGIN_ISOLATION=1` makes the dev and preview servers send
`Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp`, so the page is cross-origin
isolated and the player uses the shared ring:

```bash
VITE_CROSS_ORIGIN_ISOLATION=1 npm run example:web:dev
```

The same variable makes the built page load `public/coi-serviceworker.js`
([coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker) 0.1.7,
MIT), a service worker that adds the two headers on hosts that cannot send
them, such as GitHub Pages, at the price of one reload on the first visit
(see `cross-origin-isolation.js`). Without the variable no page loads it, so
the published app stays on one thread; see "Threads in the browser" in
[docs/RUST-ENGINE.md](../../docs/RUST-ENGINE.md).

A full pronunciation lexicon, too large to ship, can be put next to the
page as `lexicons/<lang>-full.json` (`en`, `ru`, `hi` or `zh`), made with
`node scripts/build-lexicon.mjs build <lang> --from <dir> --full --out
lexicons/<lang>-full.json`. The app adds it with `addLexicon` before it reads
the first text of that language; without the file it uses the shipped
lexicon.

The Vite config uses `./` as the default asset base so the bundle also works
when loaded by Electron or copied into Capacitor. In GitHub Pages CI,
`GITHUB_PAGES=true` switches the base path to `/<repository>/`.

## Desktop

```bash
npm run example:desktop:package
npm run example:desktop:make
```

`desktop:package` creates a local Electron package under
`examples/universal-app/out`. `desktop:make` creates distributable artifacts
for the current platform. The GitHub Pages UI links to the latest GitHub
release so users can download desktop packages once release artifacts are
published.

## Mobile

Capacitor native projects are generated by downstream applications when they
are ready to customize app identifiers, icons, signing, and store metadata.

Android:

```bash
npm --prefix examples/universal-app run mobile:android:add
npm run example:mobile:sync
npm --prefix examples/universal-app run mobile:android:run
```

iOS:

```bash
npm --prefix examples/universal-app run mobile:ios:add
npm run example:mobile:sync
npm --prefix examples/universal-app run mobile:ios:run
```

You can test locally without an Apple Developer Program account by running the
iOS app in an Xcode simulator. Physical iOS devices and App Store/TestFlight
submission require Apple signing credentials. Android emulator or physical
device testing does not require a Google Play Console account, while Play Store
submission requires the normal Google Play signing and service account setup.

The workflow includes gated Android and iOS build jobs. Set
`EXAMPLE_APP_ENABLE_ANDROID_BUILD=true` or `EXAMPLE_APP_ENABLE_IOS_BUILD=true`
as repository variables before enabling those native CI paths.
