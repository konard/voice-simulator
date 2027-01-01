# Recording and broadcasting the simulator

## Publish a clip

1. Open **Recording & live video**. Choose **Sound + 3D** in the simulator to include both the head and the voice. In sound-only mode, select **Waveform** or **Spectrum**. Select 9:16 for a vertical clip, 16:9 for landscape or 1:1 for square. Choose a frame rate appropriate for the device.
2. Keep zero, one or two camera slots. Empty slots can take an external camera source in OBS. To include a camera directly, select front or rear and grant permission. The browser can then offer individual cameras. Some devices support only one open camera. Check the preview and get permission from everyone in view. Leave the panel open and tab visible.
3. Select **Record video**, wait for **Stop recording** to appear and play the voice. Stop when finished. Check the preview, then download the MP4 or WebM or share the file through the system share sheet where available. Discard the clip before recording another. Keep clips short as the recording stays in memory.
4. Collapse the panel to release cameras, end recording and close the output window. A finished clip remains available when you reopen the panel during this session. Save it before leaving the app or switching to a copied voice without export consent.

## Stream live

Select **Open clean window**. Allow the pop-up, leave the simulator visible and add the output to [OBS Window Capture](https://obsproject.com/kb/window-capture-sources). Fit the source to the stream frame, cropping any black bars or window decorations. Capture the simulator's application audio once and check the OBS meter during playback. The clean window displays video only to prevent an echo. If desired, add narration as a separate OBS source. Connect OBS to your chosen service and start streaming there. This workflow leaves credentials, encoding and publication with the streaming client.

## Capture path and limits

- [Camera access](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) needs a secure context such as HTTPS or localhost. The video slots request no microphone. Closing or removing a slot releases its stream, even if permission arrives late.
- The head viewer copies its actual rendered frame and enabled anatomical overlay before WebGL discards the buffer. The composition uses canvas drawing and [captureStream](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream). Frame rate is a target constrained by display refresh and rendering cost. A hidden tab may suspend frame production.
- The worklet and fallback buffer sources feed a shared unity-gain node. It drives speakers, live plots and a [MediaStream destination](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/createMediaStreamDestination) during recording. This includes cached playback, pauses and underruns. A closed audio context ends the clip and signals a partial recording.
- [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder) encodes the video and playback tracks together. Format and [file sharing](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share) depend on the browser. There is no automatic upload or built-in streaming service login.

## Verification

Run `node --test tests/universal-app-{broadcast,audio,worklet-player}.test.js` in Bash. The broadcast tests use browser API doubles to cover stage geometry, crop and fit, both playback routes, final chunk assembly, encoder errors and interrupted audio. They do not measure real camera latency, browser codec availability or OBS output. For a device check, compare a saved clip with the live preview, confirm the head and plots move with the audible voice, try denying camera permission and verify that closing the panel turns off the camera indicator and closes the OBS window.
