// One input per device. Every channel in a message covers the same render
// quantum, including when another device has not delivered its first samples.
class CalibrationProcessor extends globalThis.AudioWorkletProcessor {
  process(inputs, outputs) {
    const channels = inputs.map((input) => input.map((pcm) => pcm.slice()));
    this.port.postMessage(
      {
        frame: globalThis.currentFrame,
        length: outputs[0][0].length,
        channels,
      },
      channels.flat().map((pcm) => pcm.buffer)
    );
    // Leave the output silent to prevent acoustic feedback.
    return true;
  }
}

globalThis.registerProcessor('calibration', CalibrationProcessor);
