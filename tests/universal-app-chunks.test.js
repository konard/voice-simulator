import { describe, it, expect } from 'test-anywhere';
import { readFileSync } from 'node:fs';
import {
  CHUNK_SIZE_LIMIT_KB,
  checkChunkWarning,
  chunkSizeGuard,
  vendorChunk,
} from '../examples/universal-app/build-chunks.js';

const viteConfig = readFileSync(
  'examples/universal-app/vite.config.js',
  'utf8'
);

function runGuard(bundle) {
  const errors = [];
  chunkSizeGuard().generateBundle.call(
    {
      error(message) {
        errors.push(message);
        throw new Error(message);
      },
    },
    {},
    bundle
  );
  return errors;
}

describe('universal app chunking', () => {
  it('splits three.js and React into their own chunks on any OS', () => {
    for (const sep of ['/', '\\']) {
      const modules = ['app', 'node_modules'].join(sep);
      expect(
        vendorChunk([modules, 'three', 'build', 'three.core.js'].join(sep))
      ).toBe('three-core');
      expect(
        vendorChunk([modules, 'three', 'build', 'three.module.js'].join(sep))
      ).toBe('three');
      expect(
        vendorChunk(
          [modules, 'three', 'examples', 'jsm', 'OrbitControls.js'].join(sep)
        )
      ).toBe('three-addons');
      expect(vendorChunk([modules, 'react-dom', 'index.js'].join(sep))).toBe(
        'react'
      );
      expect(vendorChunk([modules, 'scheduler', 'index.js'].join(sep))).toBe(
        'react'
      );
      expect(
        vendorChunk(['repo', 'src', 'g2p', 'english-dict.js'].join(sep))
      ).toBe('g2p-dict');
      expect(
        vendorChunk(['repo', 'src', 'g2p', 'lexicon', 'en.js'].join(sep))
      ).toBe('g2p-dict');
      expect(vendorChunk(['repo', 'src', 'g2p', 'lexicon.js'].join(sep))).toBe(
        undefined
      );
      expect(vendorChunk(['repo', 'src', 'g2p', 'english.js'].join(sep))).toBe(
        undefined
      );
      for (const [folder, file, chunk] of [
        ['ipa', 'parse', 'pronunciation'],
        ['g2p', 'language-packs', 'pronunciation'],
        ['g2p', 'pack-rules', 'pronunciation'],
        ['recognition', 'formants', 'recognition-dsp'],
        ['recognition', 'phonotactics', 'recognition-dsp'],
      ]) {
        expect(
          vendorChunk(['repo', 'src', folder, `${file}.js`].join(sep))
        ).toBe(chunk);
      }
      for (const rate of [8000, 16000]) {
        for (const voice of ['male', 'female']) {
          const file = `tract-${voice}${rate}.js`;
          expect(
            vendorChunk(['repo', 'src', 'recognition', 'data', file].join(sep))
          ).toBe(`recognition-tract-${rate}`);
        }
      }
      for (const table of [
        'phone-durations',
        'hi',
        'hi-bigrams',
        'en-spoken',
        'en-homophone-context-0',
        'en-homophone-context-1',
      ]) {
        expect(
          vendorChunk(
            ['repo', 'src', 'recognition', 'data', `${table}.js`].join(sep)
          )
        ).toBe(`recognition-${table}`);
      }
      expect(
        vendorChunk(['repo', 'src', 'recognition', 'frontend.js'].join(sep))
      ).toBe('recognition');
      expect(
        vendorChunk(['repo', 'src', 'recognition', 'pitch.js'].join(sep))
      ).toBe('recognition-dsp');
      for (const module of ['archive', 'frame', 'frontier']) {
        expect(
          vendorChunk(
            ['repo', 'src', 'recognition', `hmm-${module}.js`].join(sep)
          )
        ).toBe('recognition-hmm-kernels');
      }
      expect(
        vendorChunk(
          ['repo', 'src', 'recognition', 'data', 'simulated-phones.js'].join(
            sep
          )
        )
      ).toBe('recognition-phones');
      expect(
        vendorChunk(
          ['repo', 'src', 'recognition', 'data', 'hmm-model.js'].join(sep)
        )
      ).toBe('recognition-hmm-metadata');
      expect(
        vendorChunk(
          ['repo', 'src', 'recognition', 'data', 'hmm-tone.js'].join(sep)
        )
      ).toBe('recognition-hmm-tone');
      for (const part of [0, 3]) {
        expect(
          vendorChunk(
            ['repo', 'src', 'recognition', 'data', `hmm-model-${part}.js`].join(
              sep
            )
          )
        ).toBe(`recognition-hmm-${part}`);
      }
      expect(
        vendorChunk(['repo', 'src', 'acoustics', 'waveguide.js'].join(sep))
      ).toBe('acoustics');
    }
    expect(vendorChunk('/repo/src/index.js')).toBe(undefined);
    expect(vendorChunk('/repo/node_modules/threejs-extra/index.js')).toBe(
      undefined
    );
  });
});

describe('worker chunk dependencies', () => {
  it('keeps the shared render envelope independent of both worker entry chunks', () => {
    for (const sep of ['/', '\\']) {
      for (const [folder, file] of [
        ['recognition', 'render-envelope'],
        ['metrics', 'spectrum'],
        ['recognition', 'fft'],
        ['acoustics', 'constants'],
      ]) {
        expect(
          vendorChunk(['repo', 'src', folder, `${file}.js`].join(sep))
        ).toBe('recognition-dsp');
      }
    }
  });

  it('avoids empty chunks for modules removed from this worker', () => {
    const id = '/repo/src/recognition/data/hmm-model-0.js';
    const graph = (isIncluded) => ({ getModuleInfo: () => ({ isIncluded }) });
    expect(vendorChunk(id, graph(false))).toBe(undefined);
    expect(vendorChunk(id, graph(true))).toBe('recognition-hmm-0');
  });

  it('fails on circular chunks and forwards other warnings', () => {
    const seen = [];
    const report = (warning) => seen.push(warning);
    const warning = {
      code: 'CIRCULAR_CHUNK',
      message: 'Circular chunk: a -> b -> a',
    };
    expect(() => checkChunkWarning(warning, report)).toThrow(/a -> b -> a/);
    const other = { code: 'OTHER', message: 'unrelated' };
    checkChunkWarning(other, report);
    expect(seen).toEqual([other]);
  });

  it('wires the chunking and the size guard into the Vite config', () => {
    expect(viteConfig).toContain('manualChunks: vendorChunk');
    expect(viteConfig).toContain('onwarn: checkChunkWarning');
    expect(viteConfig).toContain(
      'offlineWorkerChunk(id) ?? vendorChunk(id, graph)'
    );
    expect(viteConfig).toContain('offlineWorkerChunks()');
    expect(viteConfig).toContain('chunkSizeGuard()');
    expect(viteConfig).toContain('chunkSizeWarningLimit: CHUNK_SIZE_LIMIT_KB');
    expect(CHUNK_SIZE_LIMIT_KB).toBe(500);
  });
});

describe('universal app size guard', () => {
  it('fails the build when a chunk or worker passes the limit', () => {
    const small = 'x'.repeat(CHUNK_SIZE_LIMIT_KB * 1000);
    const large = `${small}x`;
    expect(
      runGuard({
        'index.js': { type: 'chunk', fileName: 'index.js', code: small },
        'index.css': { type: 'asset', fileName: 'index.css', source: large },
      })
    ).toEqual([]);

    let thrown;
    try {
      runGuard({
        'index.js': { type: 'chunk', fileName: 'index.js', code: large },
        'worker.js': {
          type: 'asset',
          fileName: 'worker.js',
          source: new Uint8Array(large.length),
        },
      });
    } catch (error) {
      thrown = error;
    }
    expect(thrown.message).toContain('index.js (500.00 kB)');
    expect(thrown.message).toContain('worker.js (500.00 kB)');
    expect(thrown.message).toContain('Split them in build-chunks.js');
  });

  // Vite measures UTF-8 bytes; 'ɑ' is one UTF-16 code unit but two bytes,
  // so this chunk is 520 kB for Vite while its string length is 260k.
  it('measures chunks in UTF-8 bytes, as Vite does (issue 115)', () => {
    const code = 'ɑ'.repeat(260_000);
    let thrown;
    try {
      runGuard({ 'index.js': { type: 'chunk', fileName: 'index.js', code } });
    } catch (error) {
      thrown = error;
    }
    expect(thrown?.message).toContain('index.js (520.00 kB)');
  });
});

it('bounds the intermediate copy module separately from deployed chunks', () => {
  const worker = readFileSync(
    'examples/universal-app/vite.copy-worker.config.js',
    'utf8'
  );
  expect(worker).toContain('chunkSizeGuard(workerLimitKb)');
  expect(worker).toContain('chunkSizeWarningLimit: workerLimitKb');
  expect(worker).toContain('const workerLimitKb = 7000');
  expect(CHUNK_SIZE_LIMIT_KB).toBe(500);
  expect(viteConfig).toContain('chunkSizeGuard()');
});
