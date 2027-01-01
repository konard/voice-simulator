import { useEffect, useRef, useState } from 'react';
import {
  AUDIO_TIERS,
  LodGovernor,
  VISUAL_TIERS,
} from '../../../../src/index.js';
import { paintHighlight } from '../components/highlight.js';
import { HeadViewer } from '../viewer/head-viewer.js';
import { VoiceEngine } from './voice-engine.js';

const FRAME_BUDGET = 1 / 60;
const HUD_INTERVAL = 400;
// Frames after a mesh rebuild include shader compilation and uploads; they
// say nothing about the steady-state cost of a tier.
const WARMUP_FRAMES = 12;

function currentSymbol(plan, time) {
  const segment = plan?.segments.find(
    (entry) => entry.start <= time && time < entry.end
  );
  return segment?.token?.symbol ?? '';
}

function writeProgress(refs, frame) {
  if (refs.phoneme.current) {
    refs.phoneme.current.textContent = frame.speaking
      ? currentSymbol(frame.plan, frame.time)
      : '';
  }
  if (refs.progress.current) {
    const share = frame.plan ? frame.time / frame.plan.duration : 0;
    refs.progress.current.style.transform = `scaleX(${share})`;
  }
  paintHighlight(refs.spoken.current, frame);
}

/** User input that ends a task of the app's own (VoiceEngine.ownTask). */
const INPUT_EVENTS = ['pointerdown', 'pointerup', 'pointermove', 'keydown'];

/**
 * Main-thread tasks over 50 ms between the benchmark request and its answer
 * (issue 28: the benchmark must not block the page); the HUD shows them with
 * `?debug`. Tasks during an utterance or that handled user input are the
 * app's own (VoiceEngine.ownTask): the benchmark is paused while speaking,
 * and a click's handling is the same with or without a benchmark. The count
 * reaches React only after the answer (`to`): a re-render of the app inside
 * the window would be a long task of its own.
 */
function useBenchmarkLongTasks(engineRef, answeredAt) {
  const [longTasks, setLongTasks] = useState(0);
  const countRef = useRef(0);
  useEffect(() => {
    const Observer = globalThis.PerformanceObserver;
    if (!Observer?.supportedEntryTypes?.includes('longtask')) {
      return undefined;
    }
    const observer = new Observer((list) => {
      const engine = engineRef.current;
      const span = engine?.status.benchmark;
      if (span?.from === null || span?.from === undefined) {
        return;
      }
      countRef.current += list.getEntries().filter((entry) => {
        const end = entry.startTime + entry.duration;
        return (
          end >= span.from &&
          (span.to === null || entry.startTime <= span.to) &&
          !engine.ownTask(entry.startTime, end)
        );
      }).length;
      if (span.to !== null) {
        setLongTasks(countRef.current);
      }
    });
    observer.observe({ type: 'longtask', buffered: true });
    const input = () => engineRef.current?.noteInput();
    const options = { capture: true, passive: true };
    for (const type of INPUT_EVENTS) {
      globalThis.addEventListener(type, input, options);
    }
    return () => {
      observer.disconnect();
      for (const type of INPUT_EVENTS) {
        globalThis.removeEventListener(type, input, options);
      }
    };
  }, [engineRef]);
  useEffect(() => {
    if (answeredAt !== null && answeredAt !== undefined) {
      setLongTasks(countRef.current);
    }
  }, [answeredAt]);
  return longTasks;
}

function useHeadViewer(containerRef) {
  const viewerRef = useRef(null);
  const [webglError, setWebglError] = useState(false);
  useEffect(() => {
    let viewer = null;
    try {
      viewer = new HeadViewer(containerRef.current);
    } catch {
      setWebglError(true);
      return undefined;
    }
    viewerRef.current = viewer;
    return () => {
      viewer.dispose();
      viewerRef.current = null;
    };
  }, [containerRef]);

  return { viewerRef, webglError };
}

/**
 * Owns the voice engine, the 3D viewer and the animation loop. Settings are
 * read through a ref so the loop never restarts while the user edits them.
 */
export function useSimulator(settings) {
  const containerRef = useRef(null);
  const phonemeRef = useRef(null);
  const progressRef = useRef(null);
  const spokenRef = useRef(null);
  const engineRef = useRef(null);
  // Latest animation frame, for views with their own loop (CharacterPanel).
  const frameRef = useRef(null);
  const settingsRef = useRef(settings);
  const warmupRef = useRef(WARMUP_FRAMES);
  settingsRef.current = settings;
  const [status, setStatus] = useState({ phase: 'idle', loads: [] });
  const [visual, setVisual] = useState({ level: 2, load: 0 });
  const { viewerRef, webglError } = useHeadViewer(containerRef);

  useEffect(() => {
    const engine = new VoiceEngine({ onChange: setStatus });
    engineRef.current = engine;
    engine.setTier(settingsRef.current.tier);
    // Browsers suspend the audio of background tabs: resume it on return.
    const unwatch = engine.player.watch();
    return () => {
      unwatch();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const longTasks = useBenchmarkLongTasks(engineRef, status.benchmark?.to);

  useEffect(() => {
    engineRef.current?.setTier(settings.tier);
  }, [settings.tier]);

  // Measure the tiers on the backends and the engine the acoustics
  // settings allow.
  const allowGpu = settings.listening?.gpu !== false;
  const engineName = settings.listening?.engine ?? 'auto';
  useEffect(() => {
    engineRef.current?.benchmark(settingsRef.current.head, {
      gpu: allowGpu,
      engine: engineName,
    });
  }, [allowGpu, engineName]);

  // The editor may change while the worker is still speaking an older head.
  const activeHead =
    status.phase === 'speaking'
      ? (engineRef.current?.job?.head ?? settings.head)
      : settings.head;
  const meshLod = VISUAL_TIERS[visual.level].meshLod;
  useEffect(() => {
    const viewer = viewerRef.current;
    return viewer?.setHead(activeHead, meshLod, () => {
      warmupRef.current = WARMUP_FRAMES;
      const frame = frameRef.current;
      viewer.update({
        state: frame?.state ?? {},
        field: frame?.field,
        plan: frame?.plan,
        tier: AUDIO_TIERS[engineRef.current?.status.audioLevel],
        animateMouth: settingsRef.current.animateMouth,
        showCells: settingsRef.current.showField,
      });
    });
  }, [activeHead, meshLod, webglError]);

  useEffect(() => {
    viewerRef.current?.setListening(settings.listening);
  }, [settings.listening, webglError]);

  useEffect(() => {
    const governor = new LodGovernor({
      tiers: VISUAL_TIERS,
      level: 2,
      target: 0.8,
      dwell: 90,
    });
    const refs = {
      phoneme: phonemeRef,
      progress: progressRef,
      spoken: spokenRef,
    };
    let handle = 0;
    let last = performance.now();
    let hudAt = 0;
    let wasSpeaking = false;
    const loop = (now) => {
      handle = requestAnimationFrame(loop);
      const interval = Math.min(0.25, (now - last) / 1000);
      last = now;
      const engine = engineRef.current;
      const viewer = viewerRef.current;
      if (!engine) {
        return;
      }
      const frame = engine.frame();
      frameRef.current = frame;
      writeProgress(refs, frame);
      const current = settingsRef.current;
      if (!viewer || current.mode === 'sound') {
        return;
      }
      // Two successive 3D grids can have the same solver and different
      // voxel coordinates. Switch the grid with its first pressure frame.
      const cells = engine.cells ?? null;
      if (viewer.cells !== cells) {
        viewer.setCells(cells);
      }
      const began = performance.now();
      if (frame.speaking || wasSpeaking) {
        const tier = VISUAL_TIERS[governor.level];
        viewer.update({
          state: frame.state,
          plan: frame.plan,
          tier: AUDIO_TIERS[engine.status.audioLevel],
          field: frame.field,
          animateMouth: current.animateMouth,
          showCells: tier.field && current.showField,
        });
      }
      wasSpeaking = frame.speaking;
      if (!viewer.render()) {
        return;
      }
      if (warmupRef.current > 0) {
        warmupRef.current--;
        return;
      }
      const busy = (performance.now() - began) / 1000;
      const dropped = Math.max(0, interval - FRAME_BUDGET * 1.5);
      governor.record(Math.max(busy, dropped), FRAME_BUDGET);
      if (now - hudAt > HUD_INTERVAL) {
        hudAt = now;
        setVisual({ level: governor.level, load: governor.load });
      }
    };
    handle = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(handle);
  }, []);

  return {
    viewerRef,
    containerRef,
    phonemeRef,
    progressRef,
    spokenRef,
    engineRef,
    frameRef,
    status: { ...status, longTasks },
    debug: Boolean(settings.debug),
    visual,
    webglError,
  };
}
