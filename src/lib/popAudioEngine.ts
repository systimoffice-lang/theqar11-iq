import { useCallback, useEffect, useRef, useState } from 'react';
import { loadPublicChantAudioBlobUrl } from './portal-firestore';

export interface PopChantPlayerOptions {
  chantHasStoredAudio: boolean;
  chantAudioUrl: string;
  chantAudioMime: string;
  chantAudioVersion: number;
  chantPopMastering: boolean;
  overrideSourceUrl?: string;
}

export interface PopChantPlayerState {
  isPlaying: boolean;
  isLoading: boolean;
  error: string;
  mode: 'audio' | 'pop_synth';
  currentTime: number;
  duration: number;
  volume: number;
  bars: number[];
  play: () => Promise<void>;
  pause: () => void;
  toggle: () => Promise<void>;
  replay: () => Promise<void>;
  seek: (seconds: number) => void;
  setVolume: (nextVolume: number) => void;
  stop: () => void;
}

const DEFAULT_BARS = new Array<number>(16).fill(0.12);
const SYNTH_LOOP_DURATION = 16.55; // 8 bars @ 116 BPM (~2.069s per bar)

interface MasteringGraph {
  ctx: AudioContext;
  lowShelf: BiquadFilterNode;
  midPresence: BiquadFilterNode;
  highAir: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  masterGain: GainNode;
  analyser: AnalyserNode;
  noiseBuffer: AudioBuffer;
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createMasteringGraph(volume: number, popMastering: boolean): MasteringGraph {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;

  const ctx = new AudioCtx({
    latencyHint: 'interactive',
  });

  const lowShelf = ctx.createBiquadFilter();
  lowShelf.type = 'lowshelf';
  lowShelf.frequency.value = 100;
  lowShelf.gain.value = popMastering ? 3.4 : 0;

  const midPresence = ctx.createBiquadFilter();
  midPresence.type = 'peaking';
  midPresence.frequency.value = 3200;
  midPresence.Q.value = 1.1;
  midPresence.gain.value = popMastering ? 2.6 : 0;

  const highAir = ctx.createBiquadFilter();
  highAir.type = 'highshelf';
  highAir.frequency.value = 10500;
  highAir.gain.value = popMastering ? 2.4 : 0;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = popMastering ? -16 : -8;
  compressor.knee.value = 18;
  compressor.ratio.value = popMastering ? 4 : 2;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.16;

  const masterGain = ctx.createGain();
  masterGain.gain.value = Math.max(0, Math.min(1, volume));

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 64;
  analyser.smoothingTimeConstant = 0.78;

  lowShelf.connect(midPresence);
  midPresence.connect(highAir);
  highAir.connect(compressor);
  compressor.connect(masterGain);
  masterGain.connect(analyser);
  analyser.connect(ctx.destination);

  return {
    ctx,
    lowShelf,
    midPresence,
    highAir,
    compressor,
    masterGain,
    analyser,
    noiseBuffer: createNoiseBuffer(ctx),
  };
}

/**
 * Triggers one 16th-note step of a crisp, energetic 116 BPM studio Pop rhythm & anthem harmony
 */
function triggerPopSynthStep(
  graph: MasteringGraph,
  stepIndex: number,
  when: number,
): void {
  const { ctx, lowShelf, noiseBuffer } = graph;
  const stepInBar = stepIndex % 16;
  const chordBar = Math.floor(stepIndex / 16) % 4;

  // Pop Kick on 1, 6, 9, 11 (modern driving pop groove)
  if (stepInBar === 0 || stepInBar === 6 || stepInBar === 8 || stepInBar === 11) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, when);
    osc.frequency.exponentialRampToValueAtTime(48, when + 0.085);
    osc.frequency.exponentialRampToValueAtTime(36, when + 0.22);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(0.75, when + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.24);
    osc.connect(gain);
    gain.connect(lowShelf);
    osc.start(when);
    osc.stop(when + 0.25);
  }

  // Crisp Pop Handclap / Snare on 4 & 12
  if (stepInBar === 4 || stepInBar === 12) {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(1850, when);
    band.Q.value = 0.85;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(0.42, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.16);
    noise.connect(band);
    band.connect(gain);
    gain.connect(lowShelf);
    noise.start(when);
    noise.stop(when + 0.17);

    // Snare body transient
    const tone = ctx.createOscillator();
    const toneGain = ctx.createGain();
    tone.type = 'triangle';
    tone.frequency.setValueAtTime(210, when);
    tone.frequency.exponentialRampToValueAtTime(115, when + 0.07);
    toneGain.gain.setValueAtTime(0.24, when);
    toneGain.gain.exponentialRampToValueAtTime(0.001, when + 0.08);
    tone.connect(toneGain);
    toneGain.connect(lowShelf);
    tone.start(when);
    tone.stop(when + 0.09);
  }

  // Silky 8th/16th Pop Hi-Hat groove
  if (stepInBar % 2 === 0 || stepInBar === 7 || stepInBar === 15) {
    const hat = ctx.createBufferSource();
    hat.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7600, when);
    const gain = ctx.createGain();
    const accent = stepInBar % 4 === 2 ? 0.15 : 0.075;
    gain.gain.setValueAtTime(accent, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.045);
    hat.connect(hp);
    hp.connect(gain);
    gain.connect(lowShelf);
    hat.start(when);
    hat.stop(when + 0.05);
  }

  // Warm Pop Chord Plucks & Bassline (Progression: Am -> F -> C -> G in F# minor / golden uplift: Dm -> Bb -> F -> C)
  const bassNotes = [146.83, 116.54, 174.61, 130.81];
  const chords = [
    [293.66, 349.23, 440.0], // Dm
    [233.08, 293.66, 349.23], // Bb
    [261.63, 349.23, 440.0], // F
    [261.63, 329.63, 392.0], // C
  ];
  const melody = [
    587.33, 0, 523.25, 440.0, 0, 523.25, 587.33, 0,
    659.25, 0, 587.33, 523.25, 440.0, 0, 523.25, 0,
  ];

  // Pumping sub bass on beat 1, 6, 8, 14
  if (stepInBar === 0 || stepInBar === 6 || stepInBar === 8 || stepInBar === 14) {
    const bassOsc = ctx.createOscillator();
    const bassFilter = ctx.createBiquadFilter();
    const bassGain = ctx.createGain();
    bassOsc.type = 'sawtooth';
    bassOsc.frequency.setValueAtTime(bassNotes[chordBar] * 0.5, when);
    bassFilter.type = 'lowpass';
    bassFilter.frequency.setValueAtTime(420, when);
    bassFilter.frequency.exponentialRampToValueAtTime(160, when + 0.22);
    bassGain.gain.setValueAtTime(0.001, when);
    bassGain.gain.linearRampToValueAtTime(0.24, when + 0.01);
    bassGain.gain.exponentialRampToValueAtTime(0.001, when + 0.26);
    bassOsc.connect(bassFilter);
    bassFilter.connect(bassGain);
    bassGain.connect(lowShelf);
    bassOsc.start(when);
    bassOsc.stop(when + 0.27);
  }

  // Chord stabs on beat 1 and syncopated 6, 12
  if (stepInBar === 0 || stepInBar === 6 || stepInBar === 12) {
    chords[chordBar].forEach((freq) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, when);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2800, when);
      filter.frequency.exponentialRampToValueAtTime(1100, when + 0.28);
      gain.gain.setValueAtTime(0.001, when);
      gain.gain.linearRampToValueAtTime(0.09, when + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, when + 0.3);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(lowShelf);
      osc.start(when);
      osc.stop(when + 0.32);
    });
  }

  // Bright Pop Anthem Lead Bell/Pluck
  const leadFreq = melody[stepInBar];
  if (leadFreq > 0) {
    const lead = ctx.createOscillator();
    const leadGain = ctx.createGain();
    lead.type = 'sine';
    lead.frequency.setValueAtTime(leadFreq, when);
    leadGain.gain.setValueAtTime(0.001, when);
    leadGain.gain.linearRampToValueAtTime(0.11, when + 0.008);
    leadGain.gain.exponentialRampToValueAtTime(0.001, when + 0.22);
    lead.connect(leadGain);
    leadGain.connect(lowShelf);
    lead.start(when);
    lead.stop(when + 0.24);
  }
}

export function usePopChantPlayer(
  options: PopChantPlayerOptions,
): PopChantPlayerState {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'audio' | 'pop_synth'>('pop_synth');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.92);
  const [bars, setBars] = useState<number[]>(DEFAULT_BARS);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const connectedElRef = useRef<HTMLAudioElement | null>(null);
  const graphRef = useRef<MasteringGraph | null>(null);
  const rafRef = useRef<number | null>(null);
  const synthTimerRef = useRef<number | null>(null);
  const synthStepRef = useRef(0);
  const synthStartRef = useRef(0);
  const activeSourceUrlRef = useRef('');
  const isPlayingRef = useRef(false);

  const ensureGraph = useCallback((): MasteringGraph => {
    if (!graphRef.current) {
      graphRef.current = createMasteringGraph(volume, options.chantPopMastering);
    }
    if (graphRef.current.ctx.state === 'suspended') {
      void graphRef.current.ctx.resume();
    }
    return graphRef.current;
  }, [volume, options.chantPopMastering]);

  // Update live EQ curves when admin/settings toggle Pop Mastering
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    const pop = options.chantPopMastering;
    graph.lowShelf.gain.value = pop ? 3.4 : 0;
    graph.midPresence.gain.value = pop ? 2.6 : 0;
    graph.highAir.gain.value = pop ? 2.4 : 0;
    graph.compressor.threshold.value = pop ? -16 : -8;
    graph.compressor.ratio.value = pop ? 4 : 2;
  }, [options.chantPopMastering]);

  const stopVisualizer = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setBars(DEFAULT_BARS);
  }, []);

  const startVisualizer = useCallback(() => {
    stopVisualizer();
    const bins = new Uint8Array(32);

    const tick = () => {
      if (!isPlayingRef.current) return;
      const graph = graphRef.current;
      if (graph) {
        graph.analyser.getByteFrequencyData(bins);
        const nextBars: number[] = [];
        for (let i = 0; i < 16; i += 1) {
          const raw = bins[i] || 0;
          const level = Math.max(0.1, Math.min(1, raw / 215));
          nextBars.push(level);
        }
        const totalEnergy = nextBars.reduce((acc, v) => acc + v, 0);
        if (totalEnergy < 1.8 && audioElRef.current && !audioElRef.current.paused) {
          // Graceful animated fallback when an external non-CORS stream bypasses AnalyserNode
          const t = performance.now() / 160;
          setBars(
            nextBars.map((_, idx) =>
              Math.max(
                0.15,
                Math.min(0.95, 0.45 + 0.35 * Math.sin(t + idx * 0.65) * Math.cos(t * 0.5 + idx)),
              ),
            ),
          );
        } else {
          setBars(nextBars);
        }
      }
      if (synthTimerRef.current !== null) {
        const elapsed = (performance.now() - synthStartRef.current) / 1000;
        setCurrentTime(elapsed % SYNTH_LOOP_DURATION);
        setDuration(SYNTH_LOOP_DURATION);
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [stopVisualizer]);

  const stopSynthLoop = useCallback(() => {
    if (synthTimerRef.current !== null) {
      window.clearInterval(synthTimerRef.current);
      synthTimerRef.current = null;
    }
  }, []);

  const pause = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    stopSynthLoop();
    stopVisualizer();
    if (audioElRef.current && !audioElRef.current.paused) {
      audioElRef.current.pause();
    }
  }, [stopSynthLoop, stopVisualizer]);

  const stop = useCallback(() => {
    pause();
    setCurrentTime(0);
    if (audioElRef.current) {
      audioElRef.current.currentTime = 0;
    }
  }, [pause]);

  const resolveAudioSourceUrl = useCallback(async (): Promise<{
    url: string;
    isExternalCrossOrigin: boolean;
  } | null> => {
    const override = (options.overrideSourceUrl || '').trim();
    if (override) {
      const isExternal =
        /^https?:\/\//i.test(override) &&
        !override.startsWith(window.location.origin);
      return { url: override, isExternalCrossOrigin: isExternal };
    }

    const directUrl = (options.chantAudioUrl || '').trim();
    if (directUrl) {
      const isExternal =
        /^https?:\/\//i.test(directUrl) &&
        !directUrl.startsWith(window.location.origin);
      return { url: directUrl, isExternalCrossOrigin: isExternal };
    }

    if (options.chantHasStoredAudio) {
      const blobUrl = await loadPublicChantAudioBlobUrl(
        options.chantAudioVersion || 1,
        options.chantAudioMime || 'audio/mpeg',
      );
      return { url: blobUrl, isExternalCrossOrigin: false };
    }

    return null;
  }, [
    options.overrideSourceUrl,
    options.chantAudioUrl,
    options.chantHasStoredAudio,
    options.chantAudioVersion,
    options.chantAudioMime,
  ]);

  const startPopSynthLoop = useCallback(() => {
    stopSynthLoop();
    const graph = ensureGraph();
    setMode('pop_synth');
    setDuration(SYNTH_LOOP_DURATION);
    synthStepRef.current = 0;
    synthStartRef.current = performance.now();

    const stepMs = (60 / 116 / 4) * 1000; // 116 BPM 16th-note (~129.3 ms)
    triggerPopSynthStep(graph, 0, graph.ctx.currentTime + 0.02);
    synthStepRef.current = 1;

    synthTimerRef.current = window.setInterval(() => {
      if (!isPlayingRef.current) return;
      triggerPopSynthStep(graph, synthStepRef.current, graph.ctx.currentTime + 0.03);
      synthStepRef.current += 1;
    }, stepMs);

    isPlayingRef.current = true;
    setIsPlaying(true);
    startVisualizer();
  }, [ensureGraph, startVisualizer, stopSynthLoop]);

  const play = useCallback(async () => {
    setError('');
    setIsLoading(true);
    try {
      const resolved = await resolveAudioSourceUrl();
      if (!resolved) {
        startPopSynthLoop();
        return;
      }

      stopSynthLoop();
      setMode('audio');
      const graph = ensureGraph();

      let el = audioElRef.current;
      const needsNewElement =
        !el || activeSourceUrlRef.current !== resolved.url;

      if (needsNewElement) {
        if (el) {
          el.pause();
          el.src = '';
        }
        if (mediaSourceRef.current) {
          try {
            mediaSourceRef.current.disconnect();
          } catch {
            // ignore disconnect errors
          }
          mediaSourceRef.current = null;
        }
        connectedElRef.current = null;

        el = new Audio();
        el.preload = 'auto';
        if (resolved.isExternalCrossOrigin) {
          el.crossOrigin = 'anonymous';
        }
        el.src = resolved.url;
        el.volume = volume;
        audioElRef.current = el;
        activeSourceUrlRef.current = resolved.url;

        el.onloadedmetadata = () => {
          setDuration(Number.isFinite(el?.duration) ? el?.duration || 0 : 0);
        };
        el.ontimeupdate = () => {
          setCurrentTime(el?.currentTime || 0);
        };
        el.onended = () => {
          isPlayingRef.current = false;
          setIsPlaying(false);
          stopVisualizer();
          setCurrentTime(0);
        };
        el.onerror = () => {
          // If CORS blocked anonymous external URL load, retry natively without crossOrigin attribute
          if (el && el.crossOrigin === 'anonymous') {
            el.crossOrigin = null as unknown as string;
            el.removeAttribute('crossorigin');
            el.src = resolved.url;
            void el.play().catch(() => {
              isPlayingRef.current = false;
              setIsPlaying(false);
              stopVisualizer();
              setError('تعذر تحميل ملف الصوت. تأكد من صلاحية الملف أو الرابط.');
            });
            return;
          }
          isPlayingRef.current = false;
          setIsPlaying(false);
          stopVisualizer();
          setError('تعذر تشغيل المقطع الصوتي. تأكد من صلاحية الملف أو الرابط.');
        };
      }

      // Connect Web Audio Pop Mastering Chain once per element when allowed
      if (el && connectedElRef.current !== el) {
        try {
          if (!resolved.isExternalCrossOrigin || el.crossOrigin === 'anonymous') {
            const srcNode = graph.ctx.createMediaElementSource(el);
            srcNode.connect(graph.lowShelf);
            mediaSourceRef.current = srcNode;
            connectedElRef.current = el;
            // Element volume flows cleanly through masterGain in Web Audio mode
            el.volume = 1;
          }
        } catch {
          // Safe native fallback without Web Audio graph
          if (el) el.volume = volume;
        }
      }

      if (el) {
        await el.play();
        isPlayingRef.current = true;
        setIsPlaying(true);
        startVisualizer();
      }
    } catch {
      isPlayingRef.current = false;
      setIsPlaying(false);
      stopVisualizer();
      setError('تعذر تشغيل الصوت. اضغط مرة أخرى للمحاولة.');
    } finally {
      setIsLoading(false);
    }
  }, [
    ensureGraph,
    resolveAudioSourceUrl,
    startPopSynthLoop,
    startVisualizer,
    stopSynthLoop,
    stopVisualizer,
    volume,
  ]);

  const toggle = useCallback(async () => {
    if (isPlayingRef.current) {
      pause();
    } else {
      await play();
    }
  }, [pause, play]);

  const replay = useCallback(async () => {
    setCurrentTime(0);
    if (audioElRef.current) {
      audioElRef.current.currentTime = 0;
    }
    await play();
  }, [play]);

  const seek = useCallback((seconds: number) => {
    const clean = Math.max(0, seconds);
    setCurrentTime(clean);
    if (audioElRef.current && Number.isFinite(audioElRef.current.duration)) {
      audioElRef.current.currentTime = Math.min(clean, audioElRef.current.duration);
    }
  }, []);

  const setVolume = useCallback((nextVolume: number) => {
    const clamped = Math.max(0, Math.min(1, nextVolume));
    setVolumeState(clamped);
    if (graphRef.current) {
      graphRef.current.masterGain.gain.value = clamped;
    }
    if (audioElRef.current && !mediaSourceRef.current) {
      audioElRef.current.volume = clamped;
    }
  }, []);

  // Reset active source URL cleanly if configuration changed while stopped
  useEffect(() => {
    if (!isPlayingRef.current) {
      activeSourceUrlRef.current = '';
    }
  }, [
    options.overrideSourceUrl,
    options.chantAudioUrl,
    options.chantHasStoredAudio,
    options.chantAudioVersion,
  ]);

  useEffect(() => {
    return () => {
      isPlayingRef.current = false;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (synthTimerRef.current !== null) window.clearInterval(synthTimerRef.current);
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.src = '';
      }
      if (graphRef.current) {
        void graphRef.current.ctx.close().catch(() => undefined);
      }
    };
  }, []);

  return {
    isPlaying,
    isLoading,
    error,
    mode,
    currentTime,
    duration,
    volume,
    bars,
    play,
    pause,
    toggle,
    replay,
    seek,
    setVolume,
    stop,
  };
}
