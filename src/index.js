/**
 * voice-simulator: physical 3D voice simulation.
 *
 * text -> IPA (g2p) -> articulator trajectories (articulation) -> vocal
 * tract shape of a parametric head -> acoustic wave solver (1D waveguide or
 * 3D FDTD through the voxelised head) -> audio.
 */

export {
  synthesize,
  synthesizeAsync,
  synthesizeStream,
  prepareUtterance,
  getAudioTier,
} from './synthesize.js';
export {
  textToIpa,
  detectLanguage,
  scriptLanguage,
  LANGUAGES,
} from './g2p/index.js';
export {
  addLexicon,
  clearLexicons,
  lexiconFor,
  lexiconWords,
  openLexicon,
  pronunciations,
  spellingsOf,
} from './g2p/lexicon.js';
export { englishDictionarySize } from './g2p/english.js';
export { ipaToText } from './recognition/ipa-to-text.js';
export { identifyLanguage, languageShares } from './recognition/language-id.js';
export { parseIpa, formatIpa } from './ipa/parse.js';
export {
  getPhoneme,
  listSymbols,
  VOWELS,
  CONSONANTS,
} from './ipa/inventory.js';
export {
  planUtterance,
  channelTargets,
  CONTROL_RATE,
  CHANNELS,
  ARTICULATORS,
  ROUNDING_LEAD,
  VELUM_LEAD,
} from './articulation/plan.js';
export { modeAt } from './articulation/modes.js';
// Paralinguistic sounds: breaths, laughter, sighs, fillers (issue 56)
export {
  SOUNDS,
  FILLERS,
  BREATHS,
  isSound,
  soundCalls,
  soundSeconds,
  soundSegments,
} from './articulation/sounds.js';
// Vocal effort, level convention and loudness (issue 52)
export {
  EFFORT_PITCH_LIMITS,
  EFFORT_RAMP_LIMIT,
  EFFORT_RULES,
  FOLD_PITCH_RISE,
  decibelsToEffort,
  effortChanges,
  effortToDecibels,
  effortToSpl,
  fastEffortRamps,
  foldPitchFactor,
  maxModeLevel,
  splToEffort,
} from './articulation/effort.js';
export {
  alphaRatio,
  centreOfGravity,
  cpp,
  energyRatio,
  frameAperiodicities,
  glottalPeriods,
  jitterPercent,
  levelDb,
  PHONATION_ANALYSIS,
  pulseF0,
  pulseH1H2,
  SIGNAL_SHARE,
  voicedShare,
  VOICED_SHARE_APERIODICITY,
  VOICED_SHARE_SIGNAL,
} from './analysis/mode-features.js';
export {
  BREATHY_RELEASE,
  FINAL_CREAK,
  finalCreakAmount,
  PHONATION,
  PHONATION_CHANNELS,
  phonationChannels,
  SEGMENT_DEGREE,
  voiceRd,
} from './articulation/phonation.js';
export {
  integratedLoudness,
  kWeighting,
  normalizeLoudness,
} from './analysis/loudness.js';
// Speech markup: SSML subset, inline tags and modes (docs/markup.md)
export {
  EMOTIONS,
  MARKUP_LIMITS,
  MARKUP_NAMESPACE,
  MODE_DEFAULTS,
  MarkupError,
  SOUND_DURATION,
  SOUND_NAMES,
  TUNE_LABELS,
  composeMode,
  createMode,
  isSsml,
  parseMarkup,
} from './markup/index.js';
// Emotions and attitudes (issue 55)
export {
  EMOTIONS as EMOTION_PRESETS,
  GLIDE_LIMIT,
  PRECISION,
  SMILE,
  emotionChanges,
  isNeutralEmotion,
} from './articulation/emotion.js';
export { RISE_TIME, realiseEmotion } from './articulation/emotion-plan.js';
export { approachTargets, DYNAMICS_ORDER } from './articulation/dynamics.js';
export {
  approachTargets as approachToneTargets,
  NEUTRAL_LEVELS,
  TONE_RATES,
  neutralLevel,
  toneCurve,
  toneIntervals,
} from './articulation/tone-model.js';
export {
  DURATION_RULES,
  DURATION_TABLES,
  NEUTRAL_DURATION,
  RATE_MINIMUM,
  RATE_PAUSE,
  RATE_STRETCH,
  applyingRules,
  durationFeatures,
  durationFormula,
  durationTable,
  minimumDuration,
  phonemeDurations,
  scalePause,
  segmentDuration,
  segmentParts,
} from './articulation/durations.js';
export { COARTICULATION_RESISTANCE } from './articulation/phones.js';
export {
  sampleState,
  tractShape,
  noseShape,
  stretchSections,
  LIP_PROTRUSION,
  TRACT_SECTIONS,
} from './articulation/tract-shape.js';
export {
  HEAD_GROUPS,
  HEAD_PARAMETERS,
  DEFAULT_HEAD,
  normalizeHeadConfig,
  randomHeadConfig,
  encodeHeadConfig,
  decodeHeadConfig,
  getHeadParameter,
} from './head-config.js';
export { createRandom, createSeed, hashSeed } from './random.js';
export {
  DEFAULT_INTERACTION,
  DEFAULT_SOURCE,
  VoiceRenderer,
  renderPlan,
  renderPlanAsync,
  registerSolver,
  FRICATION_GAIN,
  STROUHAL,
  TRANSIENT_GAIN,
  WALL_SOURCE,
  strouhalFrequency,
} from './acoustics/voice.js';
// The waveguide renderer on the Rust engine (issue 22)
export {
  loadEngineModule,
  loadEngineModuleSync,
  ENGINE_ABI_VERSION,
  AUTO_THREADS_MAX,
  requestedThreads,
} from './engine/wasm-loader.js';
// The engine choice: Rust by default, JavaScript as the fallback (issue 25)
export {
  ENGINE_FEATURES,
  JS_ONLY,
  createEngine,
  getEngine,
  Engine,
  ENGINE_NAMES,
} from './engine/index.js';
export {
  RustVoiceRenderer,
  renderPlanRust,
  renderJob,
  withTeam,
} from './engine/rust-renderer.js';
// The 3D solver on several threads in WebAssembly (issue 24)
export { createThreadPool } from './engine/thread-pool.js';
export { THREAD_MEMORY, SOURCE_STATE } from './engine/layout.js';
// The audio tier of a running utterance (issue 29)
export { AdaptiveStream, switchGrid } from './engine/adaptive-stream.js';
// Air flow and turbulence noise sources (issue 35)
export {
  ASPIRATION_REFERENCE,
  Aerodynamics,
  FRICATION_REFERENCE,
  GLOTTIS_BREATHY,
  GLOTTIS_OPEN,
  GLOTTIS_VOICED,
  ORAL_COMPLIANCE,
  RE_CRITICAL,
  REFERENCE_CONSTRICTION,
  REFERENCE_GLOTTIS,
  REFERENCE_LUNG_PRESSURE,
  VISCOSITY,
  glottalArea,
  lagFactor,
  openTractStrength,
  reynolds,
  sourceStrength,
  steadyFlow,
} from './acoustics/aerodynamics.js';
export { Waveguide } from './acoustics/waveguide.js';
export { Fdtd3d } from './acoustics/fdtd3d.js';
export { COURANT_2D, Fdtd2d } from './acoustics/fdtd2d.js';
export { SHEET_DX, buildSheet } from './acoustics/sheet-model.js';
export {
  FdtdGpu,
  describeGpuDevice,
  requestGpuDevice,
} from './acoustics/fdtd-gpu.js';
export {
  MAX_ENCLOSURE_CELLS,
  MAX_RADIATION_RADIUS,
  buildVoxelModel,
  enclosureBounds,
  resolveEnclosure,
  voxelModelOptions,
} from './acoustics/voxel-model.js';
export {
  MICROPHONE_REFERENCE,
  createListener,
  microphoneDirection,
  microphonePosition,
  resolveMicrophone,
} from './acoustics/microphone.js';
export {
  ROOM_PRESETS,
  Room,
  resolveRoom,
  reverberationTime,
  roomImpulseResponse,
} from './acoustics/room.js';
export {
  BREATH_EXPONENT,
  BREATH_GAIN,
  CHINK_NOISE,
  Glottis,
  MIN_F0,
  noiseBreathiness,
  PHONATION_SOURCE,
  phonationF0,
} from './acoustics/glottis.js';
export {
  ADDUCTION_TABLE,
  FOLDS_FLOW_SCALE,
  FOLD_RATE,
  GLOTTAL_PRESSURE_COEFFICIENT,
  IncidentPressure,
  MEAN_AREA_STAGES,
  MEAN_AREA_TIME,
  MAX_FOLD_TENSION,
  MIN_FOLD_TENSION,
  PRESSURE_CORNER,
  VocalFolds,
  flowPitch,
  foldPitch,
  interactiveFlow,
  restArea,
  tensionForPitch,
} from './acoustics/folds.js';
export {
  BRONCHI_AREA,
  BRONCHI_LENGTH,
  SUBGLOTTAL_DECIMATION,
  SUBGLOTTAL_LOSS,
  Subglottal,
  TRACHEA_AREA,
  TRACHEA_LENGTH,
  subglottalShape,
} from './acoustics/subglottal.js';
export { tubeFormants, tubeSpectrum } from './acoustics/transfer.js';
export {
  LOSS_SHAPE,
  LOSS_STAGES,
  publishedBandwidth,
  viscothermalLoss,
} from './acoustics/losses.js';
export { RADIATION_BAFFLE } from './acoustics/radiation.js';
export {
  estimateFormants,
  estimatePitch,
  SUBHARMONIC_TOLERANCE,
  impulseSpectrum,
  resonances,
  rms,
  spectralPeaks,
} from './acoustics/analysis.js';
// Recognition front end (issue 58): analysis frames of a stream.
export { createFft } from './recognition/fft.js';
export {
  lpcAutocorrelation,
  lpcBurg,
  lpcCovariance,
  lpcLevel,
  predictorFromReflection,
} from './recognition/lpc.js';
export {
  FRONTEND_DEFAULTS,
  analyzeFrames,
  createFrameAnalyzer,
  workingRate,
} from './recognition/frontend.js';
// Pitch and voicing tracker (issue 59).
export {
  PITCH_DEFAULTS,
  createPitchTracker,
  jitterToHead,
  trackPitch,
} from './recognition/pitch.js';
// Formant tracker (issue 60).
export {
  FORMANT_DEFAULTS,
  NASAL_BAND_DROP,
  NASAL_HIGH_DROP,
  NASAL_RATIO,
  createFormantTracker,
  tractLengthFromFormants,
  trackFormants,
} from './recognition/formants.js';
export { encodeWav, decodeWav, wavHeader } from './audio/wav.js';
export {
  headLandmarks,
  tractCenterline,
  nasalCenterline,
} from './geometry/centerline.js';
export {
  MESH_LODS,
  headMesh,
  NOSE_ASPECT,
  noseAxes,
  sectionAxes,
  tractAxes,
  tubeMesh,
  updateTubeMesh,
  deformJaw,
  meshesToObj,
} from './geometry/mesh.js';
export { LIP_LODS, lipOpening, lipsMesh } from './geometry/lips.js';
export { headModel, headModelGlb, headModelObj } from './geometry/model.js';
export {
  PART_MATERIALS,
  meshesToGlb,
  parseGlb,
  vertexNormals,
} from './geometry/gltf.js';
export {
  AUDIO_TIERS,
  BASE_AUDIO_LEVEL,
  DEFAULT_AUDIO_TIER,
  VISUAL_TIERS,
  audioTierIndex,
  LodGovernor,
  OverloadDetector,
  StreamGovernor,
  chooseTier,
  chooseTierAsync,
  chooseTierWithGpu,
  chooseGpuTier,
  fallbackLevel,
} from './perf/lod.js';
export {
  BENCHMARK_IPA,
  benchmarkRenderer,
  measureAudioTier,
  measureAudioTierAsync,
  benchmarkAudioTiers,
  benchmarkAudioTiersAsync,
} from './perf/benchmark.js';
// Silent device benchmark (issue 28)
export {
  BENCHMARK_VERSION,
  batteryLevelCap,
  benchmarkDevice,
  chooseLevel,
  startLevel,
} from './perf/device-benchmark.js';

// Audio formats (issue 5)
export { encodeAiff, decodeAiff } from './audio/aiff.js';
export { encodeAu, decodeAu, auHeader } from './audio/au.js';
export { encodeFlac, decodeFlac } from './audio/flac.js';
export {
  AUDIO_FORMATS,
  AUDIO_FORMAT_NAMES,
  audioFormat,
  audioEncoding,
  audioStreamEncoder,
  detectAudioFormat,
  decodeAudio,
  encodeAudio,
  encodeRaw,
  decodeRaw,
  formatFromFileName,
} from './audio/formats.js';
export {
  createResampler,
  createStreamResampler,
  resample,
} from './audio/resample.js';
export { addNoise, createNoise, NOISE_TYPES } from './audio/noise.js';

// Anatomy (issue 5): teeth, tongue, hard and soft palate, piriform fossae.
export {
  INCISOR_THICKNESS,
  REST_GAP,
  SIBILANT_GAP,
  incisorDepth,
  teethWidth,
  teethGap,
  dentition,
  carveTeeth,
} from './articulation/teeth.js';
export { arcPoint } from './geometry/centerline.js';
export {
  ANATOMY_LODS,
  jawAngle,
  jawOpenness,
  incisorEdges,
  upperTeethMesh,
  lowerTeethMesh,
  tongueMesh,
  palateMesh,
  velumMesh,
  anatomyMeshes,
  jawPose,
} from './geometry/anatomy.js';
// Anatomy from other 3D sources, switched part by part, and reference
// atlases cut like MRI slices
export {
  ANATOMY_PARTS,
  DENTAL_KEY_POINTS,
  PROCEDURAL,
  SOURCE_LOD_CELLS,
  anatomySelection,
  anatomySource,
  anatomySourceFromGlb,
  anatomySourceNames,
  anatomySourceParts,
  composeAnatomy,
  fitAnatomySource,
  registerAnatomySource,
  similarityFit,
  sourceHead,
  unregisterAnatomySource,
} from './geometry/anatomy-sources.js';
export { clusterVertices } from './geometry/decimate.js';
export { HRA, fetchHra, hraSource } from './geometry/hra.js';

// Mouths read as MRI is read, from any glTF (character heads, the Human
// Reference Atlas), and compared key point for key point.
export {
  glbJson,
  meshAccessors,
  gltfMeshes,
  readGlbMeshes,
  fetchGlbMeshes,
} from './geometry/gltf-read.js';
export {
  KEY_POINTS,
  HRA_PARTS,
  meshShells,
  classifyTeeth,
  midsagittalPoints,
  sagittalPoints,
  mouthKeyPoints,
  glottisPoint,
  modelKeyPoints,
  compareKeyPoints,
  referenceParts,
  referenceTeeth,
  sortedReferenceTeeth,
  referenceKeyPoints,
  sagittalLean,
  labialLean,
  incisorLean,
  modelIncisorLean,
  keyPointMeasures,
  mirrorX,
} from './geometry/reference-anatomy.js';
export {
  PALATE_BONE_CUT,
  PALATE_SUTURE,
  Z_ANATOMY_ATLAS,
  BODYPARTS3D_ATLAS,
  Z_ANATOMY_PARTS,
  BODYPARTS3D_FILES,
  BODYPARTS3D_PARTS,
  atlasToHeadFrame,
  cutAbove,
  bonyPalateKeyPoints,
  atlasSource,
  zAnatomySource,
  bodyParts3dSource,
  parseObj,
} from './geometry/atlas-sources.js';

// Voice presets and matching (issue 5)
export {
  HEAD_PRESETS,
  HEAD_PRESET_NAMES,
  presetHeadConfig,
} from './head-config.js';
// Voice files (issue 41)
export {
  RENAMED_KEYS,
  VOICE_FORMAT,
  VOICE_VERSION,
  loadVoice,
  saveVoice,
  voiceSchema,
} from './voice-file.js';
export {
  embedWavHead,
  readWavHead,
  estimateHead,
} from './analysis/head-recovery.js';
export { analyzeVoice } from './analysis/voice-features.js';
export {
  MATCH_TEXT,
  featureDistance,
  matchVoice,
  matchVoiceSteps,
} from './analysis/voice-match.js';
// Objective speech metrics and recording comparison (issue 18)
export {
  DYNAMIC_RANGE_DB,
  EPSILON,
  METRIC_DEFAULTS,
  compareRecordings,
  constantCepstrumDistortion,
  dtw,
  editDistance,
  errorRate,
  f0Errors,
  fft,
  formantErrors,
  formantTrack,
  logSpectralDistance,
  melCepstralDistortion,
  melFilterbank,
  mfcc,
  pitchTrack,
  powerFloor,
  powerFrames,
  tokenize,
} from './metrics/index.js';
// Linguistics: text normalisation, accents, prosody, syllables, timeline
export { normalizeText, VERBALIZERS } from './g2p/normalize.js';
export {
  ACCENTS,
  resolveAccent,
  adaptEnglishWord,
  isNonRhotic,
} from './g2p/accents.js';
export {
  ACCENT_FORMAT,
  ACCENT_VERSION,
  MAX_ACCENT_RULES,
  accentSettings,
  applyAccent,
  explainAccent,
  foreignAccent,
  getAccent,
  loadAccent,
} from './accent/index.js';
export { PROFILES as ACCENT_PROFILES } from './accent/foreign.js';
export {
  BOUNDARIES,
  CONTOURS,
  boundaryOf,
  pauseDuration,
  intonationPhrases,
} from './articulation/prosody.js';
export {
  FOCUS,
  INTONATION_RATE,
  TUNES,
  TUNE_NAMES,
  analyzeIntonation,
  intonationLanguage,
  phraseTuneName,
} from './articulation/intonation.js';
export {
  ALTERNATIVE_CONJUNCTIONS,
  ENGLISH_AUXILIARIES,
  MAX_PHRASE_SYLLABLES,
  MIN_PHRASE_SYLLABLES,
  PHRASE_CONJUNCTIONS,
  englishAuxiliary,
  markPhrasing,
} from './g2p/phrasing.js';
export { ZH_WH_WORDS } from './g2p/verbalize-zh.js';
export {
  sonority,
  syllabifyIpa,
  syllabifyTokens,
  syllableIpa,
} from './ipa/syllables.js';
export { syllableSpans, hindiAksharas } from './g2p/orthography.js';
export { WEAK_FORMS } from './g2p/weak-forms.js';
export {
  findRussianStress,
  guessRussianStress,
  RUSSIAN_ENDINGS,
} from './g2p/russian.js';
export {
  GENITIVE_BEFORE,
  PLURAL_BEFORE,
  RUSSIAN_HOMOGRAPHS,
  isRussianHomograph,
  russianHomograph,
} from './g2p/russian-homographs.js';
export { utteranceTimeline, timelineAt } from './articulation/timeline.js';
// Face animation: ARKit blendshapes, VRM expressions and Oculus visemes
export {
  ARKIT_BLENDSHAPES,
  MAX_OPENING,
  OVR_VISEMES,
  VISEME_FORMATS,
  VRM_VISEMES,
  arkitBlendshapes,
  faceRig,
  ovrVisemes,
  rigFrames,
  rigWeights,
  visemeTrack,
  vowelShapes,
  vrmExpressions,
} from './animation/visemes.js';
export {
  bindRig,
  characterTrack,
  rigFrame,
  vrmVowelBinds,
} from './animation/rig-bridge.js';

// Syllable nuclei, acoustic landmarks and broad sound classes (issue 62).
export {
  findLandmarks,
  createLandmarkDetector,
  BROAD_CLASSES,
} from './recognition/landmarks.js';

export {
  inverseFilter,
  INVERSE_FILTER_DEFAULTS,
  rdToTenseness,
  lfHarmonics,
} from './recognition/inverse-filter.js';

// Simulator-generated articulatory codebook (issue 64).
export {
  buildCodebook,
  serializeCodebook,
  parseCodebook,
  frameEnvelope,
  CODEBOOK_CHANNELS,
  GRID,
  tractResponse,
} from './recognition/codebook.js';

export {
  fitVoice,
  fitVoiceSteps,
  createVoiceFitter,
} from './analysis/voice-fit.js';
export { recognizeModes, toPlanModes } from './recognition/modes.js';

// Acoustic-to-articulatory inversion (issue 65).
export {
  invertArticulation,
  createArticulationInverter,
  articulationPlan,
} from './recognition/inversion.js';

export { audioToIpa, createIpaDecoder } from './recognition/decode.js';

export { findWhisper, whisperTones } from './recognition/whisper.js';

export { measureProsody, markProsody } from './recognition/prosody.js';
export {
  planReading,
  planRescoring,
  rescoreHypotheses,
  scoreJob,
  warpPlan,
} from './recognition/rescoring.js';

export {
  recognize,
  recognizeAsync,
  createRecognizer,
  RECOGNITION_LEVELS,
  levelForTier,
  RecognitionError,
} from './recognition/recognizer.js';
export { createRecognitionEngine } from './recognition/engine.js';
export { createVoiceSession, copyVoice } from './session/voice-session.js';

export { copyRecording } from './session/copy.js';
export { renderScore, toScore } from './session/score.js';
