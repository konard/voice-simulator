// Rollup chunking for the example app. Kept free of dependencies so the root
// test suite can import it without installing the app's packages.

// Vite warns about chunks above this many kB (build.chunkSizeWarningLimit).
export const CHUNK_SIZE_LIMIT_KB = 500;

// Both builds bundle only the scalar file. Tell the worker loaders to
// skip the optional SIMD request, including on the first offline visit.
export const engineDefines = { 'import.meta.voiceSimulatorSimd': false };

// three.js ships as two prebuilt files (three.module.js imports
// three.core.js), so a single vendor bundle passes the 500 kB warning.
// Keeping each prebuilt file, React and the G2P dictionaries in their own
// chunks keeps every chunk below the limit without raising
// chunkSizeWarningLimit. The workers use the same rules
// (worker.rollupOptions in vite.config.js).
const vendorChunks = [
  [
    /[\\/]node_modules[\\/](@link-foundation[\\/]ui|links-notation)[\\/]/,
    'link-ui',
  ],
  [/[\\/]node_modules[\\/]three[\\/]build[\\/]three\.core\.js$/, 'three-core'],
  [/[\\/]node_modules[\\/]three[\\/]build[\\/]/, 'three'],
  [/[\\/]node_modules[\\/]three[\\/]examples[\\/]/, 'three-addons'],
  [/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, 'react'],
  // The pronunciation dictionaries (the English one alone is ~250 kB of IPA,
  // two bytes per symbol) pushed the app entry and both workers past the
  // limit once the guard measured bytes (issue 115). They live in
  // src/g2p/lexicon/ since issue 47.
  [/[\\/]src[\\/]g2p[\\/][a-z]+-dict\.js$/, 'g2p-dict'],
  [/[\\/]src[\\/]g2p[\\/]lexicon[\\/][a-z]+\.js$/, 'g2p-dict'],
  // IPA parsing and compact language rules are shared by speech and its
  // workers. Keep them out of the pool entry and the recognition bundle.
  [/[\\/]src[\\/]ipa[\\/]/, 'pronunciation'],
  [/[\\/]src[\\/]g2p[\\/](language-packs|pack-rules)\.js$/, 'pronunciation'],
  [
    /[\\/]src[\\/]recognition[\\/]data[\\/]simulated-(?:whisper-)?phones\.js$/,
    'recognition-phones',
  ],
  // Both the renderer and recognizer use the envelope and spectrum.
  // Keep their dependencies here too so neither imports the other at startup.
  [/[\\/]src[\\/]acoustics[\\/]constants\.js$/, 'recognition-dsp'],
  [/[\\/]src[\\/]metrics[\\/]spectrum\.js$/, 'recognition-dsp'],
  [
    /[\\/]src[\\/]recognition[\\/](fft|lpc|pitch|pitch-rust|inverse-dsp|wasm-memory|formants|phonotactics|render-envelope)\.js$/,
    'recognition-dsp',
  ],
  [
    /[\\/]src[\\/]recognition[\\/]hmm-(archive|frame|frontier)\.js$/,
    'recognition-hmm-kernels',
  ],
  [/[\\/]src[\\/]recognition[\\/]/, 'recognition'],
  [/[\\/]src[\\/]acoustics[\\/]/, 'acoustics'],
];

export function vendorChunk(id, graph) {
  // Each worker uses a different subset of the recognition models.
  if (graph?.getModuleInfo(id)?.isIncluded === false) {
    return undefined;
  }
  // Keep the acoustic centroids for each sample rate and the measured
  // duration tables out of both the recognizer and the worker entry.
  const tract = id.match(
    /[\\/]src[\\/]recognition[\\/]data[\\/]tract-(?:fe)?male(8000|16000)\.js$/
  );
  if (tract) {
    return `recognition-tract-${tract[1]}`;
  }
  // Each language's count tables (and the English spoken-word prior of issue
  // 181) fit independently under the size guard.
  const counts = id.match(
    /[\\/]src[\\/]recognition[\\/]data[\\/](phone-durations|(?:en|hi|ru|zh)(?:-bigrams|-spoken|-homophone-context-\d+)?)\.js$/
  );
  if (counts) {
    return `recognition-${counts[1]}`;
  }
  // Ship the model metadata, tone table, and packed coefficient parts in
  // separate chunks. The generator keeps each coefficient part under 400 kB.
  const model = id.match(
    /[\\/]src[\\/]recognition[\\/]data[\\/]hmm-(?:model(?:-(\d+))?|(tone))\.js$/
  );
  if (model) {
    return `recognition-hmm-${model[1] ?? model[2] ?? 'metadata'}`;
  }
  return vendorChunks.find(([pattern]) => pattern.test(id))?.[1];
}

// A circular manual chunk can leave a worker reading uninitialized exports.
export function checkChunkWarning(warning, report) {
  if (warning.code === 'CIRCULAR_CHUNK') {
    throw new Error(warning.message);
  }
  report(warning);
}

// Size in UTF-8 bytes, as Vite's reporter measures it (Buffer.byteLength).
// String length counts UTF-16 code units, so a chunk with non-ASCII text
// (IPA symbols, for one) passed this guard while Vite still warned that it
// was over the limit (issue 115).
function outputSize(output) {
  const content = output.type === 'chunk' ? output.code : output.source;
  if (content === undefined || content === null) {
    return 0;
  }
  return typeof content === 'string'
    ? Buffer.byteLength(content)
    : content.byteLength;
}

// Turns Vite's chunk size warning into a build error, so a regression fails
// CI and cannot scroll past as a log line. Emitted worker bundles are
// assets, so JavaScript assets are checked too.
export function chunkSizeGuard(limitKb = CHUNK_SIZE_LIMIT_KB) {
  return {
    name: 'chunk-size-guard',
    apply: 'build',
    generateBundle(_options, bundle) {
      const oversized = Object.values(bundle)
        .filter((output) => output.fileName.endsWith('.js'))
        .map((output) => [output.fileName, outputSize(output) / 1000])
        .filter(([, sizeKb]) => sizeKb > limitKb);
      if (oversized.length > 0) {
        const list = oversized
          .map(([fileName, sizeKb]) => `${fileName} (${sizeKb.toFixed(2)} kB)`)
          .join(', ');
        this.error(
          `Chunks larger than ${limitKb} kB after minification: ${list}. ` +
            "Split them in build-chunks.js; keep the limit at Vite's default."
        );
      }
    },
  };
}
