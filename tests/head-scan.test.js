import { Buffer } from 'node:buffer';
import { points, audioAt } from '../examples/universal-app/native/decode.mjs';
import { describe, it, expect } from 'test-anywhere';
import { integrate } from '../examples/universal-app/native/installer.mjs';

const template = {
  delegate: 'import UIKit\nclass AppDelegate {}',
  storyboard:
    '<viewController customClass="CAPBridgeViewController" customModule="Capacitor"/>',
  plist:
    '<plist><dict><key>NSCameraUsageDescription</key><string>Existing</string></dict></plist>',
};

describe('iOS head scan integration', () => {
  it('registers the bridge once and preserves existing permissions and custom code', () => {
    const first = integrate(template, 'old');
    const next = integrate(
      { ...first, delegate: `${first.delegate}// extra` },
      'new'
    );
    expect(next.storyboard).toBe(
      '<viewController customClass="HeadScanViewController"/>'
    );
    expect(next.plist).toContain('<string>Existing</string>');
    expect(next.plist).toContain('<key>NSMicrophoneUsageDescription</key>');
    expect(next.delegate).toContain(template.delegate);
    expect(next.delegate).toContain('new');
    expect(next.delegate).toContain('// extra');
    expect(next.delegate.includes('old')).toBe(false);
    expect(integrate(next, 'new')).toEqual(next);
  });

  it('rejects unfamiliar storyboards', () => {
    expect(() =>
      integrate({ ...template, storyboard: '<view/>' }, '')
    ).toThrow();
  });
});

describe('head scan calibration', () => {
  it('scales sampled pixel centres, skips missing depths and rectifies radial distortion', () => {
    const frame = {
      width: 3,
      height: 1,
      step: 2,
      referenceWidth: 6,
      referenceHeight: 2,
      fx: 4,
      fy: 4,
      cx: 3,
      cy: 1,
      millimetersLE: Buffer.from([0, 0, 232, 3]).toString('base64'),
    };
    expect([...points(frame)]).toEqual([[0.5, 0, 1]]);
    const table = Buffer.alloc(8);
    table.writeFloatLE(0.25, 0);
    table.writeFloatLE(0.25, 4);
    expect([
      ...points({
        ...frame,
        lensDistortion: table.toString('base64'),
        distortionCenter: [3, 1],
      }),
    ]).toEqual([[0.625, 0, 1]]);
    expect(() => [...points({ ...frame, step: 0 })]).toThrow();
  });

  it('aligns audio at sample granularity and preserves capture gaps', () => {
    const audio = [0, 0.5].map((seconds) => ({
      seconds,
      frames: 2000,
      sampleRate: 8000,
    }));
    expect(audioAt(audio, 0.125)).toEqual({ packet: 0, sample: 1000 });
    expect(audioAt(audio, 0.25)).toBe(null);
    expect(audioAt(audio, 0.5)).toEqual({ packet: 1, sample: 0 });
  });
});
