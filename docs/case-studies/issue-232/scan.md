# Calibrated iPhone depth and voice recordings

A recording of a voice alone cannot uniquely determine a person's head. To collect paired observations, the native iOS example samples the visible surface and the active microphone on one capture clock. A participant can keep the recording private, discard it or send it to a recipient of their choice. No donation service is configured. The browser panel explains the hardware requirement and points to **Microphone calibration** for audio only.

## Record a take

Build the app on macOS with Xcode and a signed physical device. From the repository root, run the following for a fresh project.

```sh
cd examples/universal-app
npm ci
npm run build
npm run mobile:ios:add
npm run mobile:ios:run
```

For an unsigned compilation check on macOS, run `bash native/check-ios.sh` after `npm run build` in a fresh checkout without an `ios` folder. The script runs the portable Swift timing tests and builds the Capacitor app with the iOS Simulator SDK. This check cannot exercise camera capture.

For a previously generated project or after editing the Swift source, run `node native/install.mjs` in place of the add command. The installer updates a marked block in the compiled AppDelegate source, changes the storyboard bridge and adds missing purpose strings. Preserve those markers. [Capacitor's native code guide](https://capacitorjs.com/docs/v7/ios/custom-code) explains the bridge registration.

1. Open **Head scan with voice**. Select front TrueDepth for self-recording or rear LiDAR with an assistant. The picker only lists cameras discovered on the device. Rear LiDAR capture requires iOS 15.4 or newer.
2. Center the participant's face about 40 cm away. The scan covers the camera field, so keep other people and objects clear. The app has no live framing preview or automatic face isolation. Obtain everyone's consent before checking the box. Close other capture sessions.
3. Tap **Scan for 5 seconds**, authorize camera and microphone access and wait for **Recording**. Speak a short phrase with visible lip closures. Keep the phone still. Closing the panel during capture or backgrounding the app cancels that take.
4. Review the two counts. **Discard** releases the in-memory take. **Save or share JSON…** writes a protected temporary file and opens the system activity sheet. The app requests deletion of that file when the sheet finishes. A crash could leave a temporary file. Copies saved elsewhere persist. The recording contains identifiable geometry and speech. Only give it to a trusted recipient with an agreed purpose, retention period and terms of use. Do not attach scans to public issues.

## Measurement and file format

[Apple's LiDAR sample](https://developer.apple.com/documentation/avfoundation/capturing-depth-using-the-lidar-camera) and [TrueDepth sample](https://developer.apple.com/documentation/avfoundation/streaming-depth-data-from-the-truedepth-camera) show selection of compatible depth formats and calibration. This implementation uses AVFoundation's depth and audio delegates. There is no RGB output. Separate callbacks preserve each PCM buffer even if a depth frame drops. [The capture session clock](https://developer.apple.com/documentation/avfoundation/avcapturesession/synchronizationclock) provides a shared timebase. The exporter subtracts the earlier first timestamp and requires the first-to-last timestamp ranges to overlap by at least half a second. Gaps remain visible. This check alone cannot certify continuity or eliminate hardware latency.

The JSON schema identifier is `voice-simulator/head-scan/1`. Its `sensor` is `trueDepth` or `lidar`. Each packet in both arrays has a relative `seconds` value.

- `depth` contains unfiltered frames, spaced by at least 65 ms. `width` and `height` are the original depth dimensions. Sample every `step` pixels along both axes starting at zero. Decode `millimetersLE` as base64, then row-major unsigned little-endian 16-bit millimetres. Zero denotes a missing measurement or a depth outside 0.1–1.2 metres. Quantization to millimetres does not imply millimetre precision. Check `absolute` and `highQuality` before using measurements.
- Each depth packet includes `fx`, `fy`, `cx`, `cy` in pixels of the `referenceWidth` by `referenceHeight` image. [Depth maps follow lens distortion](https://developer.apple.com/documentation/avfoundation/avdepthdata). The decoder applies the available [radial correction table](https://developer.apple.com/documentation/avfoundation/avcameracalibrationdata/lensdistortionlookuptable) from `lensDistortion` (base64 float32 LE) around `distortionCenter`. Without that table, projection is a pinhole approximation.
- `audio` contains base64 linear `pcm` packets with `sampleRate`, `channels`, `frames`, `bits`, `bytesPerFrame` and Core Audio stream format `flags`. This is the active input route. The web multi-input recorder is a separate experiment with a different clock. Neither feature can guarantee isolation of every microphone element in the phone.

To inspect frame 12 locally from the example directory, run the following. Standard output is an ASCII PLY point cloud in metres. Standard error gives the corresponding zero-based packet and sample indices, or null in an audio gap.

```sh
node native/points.mjs /private/path/take.json 12 > frame.ply
```

Coordinates follow the depth raster with positive Z away from the camera. No world tracking, camera pose, surface fusion or internal airway measurement is present. A moving head produces different coordinate frames. Register surfaces and check calibration against a known target before estimating dimensions. These scans do not automatically change the synthesizer.

## Export synchronized audio locally

From the example directory, choose a new private output folder.

```sh
node native/export-audio.mjs /private/path/take.json /private/path/channels
```

Each recorded route channel becomes a mono `channel-N.wav` beginning at scan time zero. The exporter rounds timestamps to the nearest sample and fills leading and internal gaps with silence. In `timing.json`, each gap has a zero-based `start` and length in `frames`. A gap can indicate a delayed start or dropped audio. Its cause and any missing tail after the final packet are unknown.

The helper accepts a fixed interleaved signed integer or floating-point PCM format. It rejects malformed, overlapping or unsupported packets before writing. Limits are 32 MiB of JSON, 8192 packets of up to one second each, 8–192 kHz, eight channels, ten seconds and three million samples across channels. For programmatic use, `scanAudio(scan)` in `native/scan-audio.mjs` returns `{ timing, wavs }`.

## Verification

Run `node --test tests/head-scan.test.js tests/head-scan-audio.test.js` from the repository root to test template integration, sample alignment, channel separation, missing pixels and projection. Run the portable timing test from the example directory with Swift installed.

```sh
swiftc native/ScanData.swift native/ScanDataTest.swift -o /tmp/scan-test
/tmp/scan-test
```

The portable tests and Swift syntax checks on generated CocoaPods and Swift Package Manager templates do not exercise Apple's frameworks. On each supported physical camera, check permission denial and recovery, cancellation and backgrounding, a successful recording and export, and share-sheet cancellation. Measure a fixed target at two distances and compare a visible clap against the PCM transient. Report the timing residual and missing frames. Test an unsupported device for the audio-only hint. The [macOS 15 runner](https://github.com/konard/voice-simulator/actions/runs/53198429394/job/164740046002) passed the timing tests and built the unsigned iOS Simulator target with CocoaPods at `9086b8b2`. Device measurements and distribution remain unverified.
