/**
 * Crisp Royal Notification Sound Engine (Web Audio API)
 * Synthesizes a clear, warm 3-note chime on incoming portal alerts and activation tests
 * without requiring external MP3 downloads or risking 404 failures.
 */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

export async function unlockNotificationAudio(): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => undefined);
  }
}

export async function playRoyalNotificationSound(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => undefined);
    }

    const now = ctx.currentTime + 0.02;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.45, now);
    masterGain.connect(ctx.destination);

    // Three harmonic notes (C5 -> E5 -> G5 -> C6 warm royal chime)
    const notes = [
      { freq: 523.25, start: 0, duration: 0.24 },
      { freq: 659.25, start: 0.14, duration: 0.26 },
      { freq: 783.99, start: 0.28, duration: 0.34 },
      { freq: 1046.5, start: 0.44, duration: 0.55 },
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(n.freq * 2, now + n.start);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.14, now + n.start);

      env.gain.setValueAtTime(0.0001, now + n.start);
      env.gain.exponentialRampToValueAtTime(0.55, now + n.start + 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);

      osc.connect(env);
      overtone.connect(overtoneGain);
      overtoneGain.connect(env);
      env.connect(masterGain);

      osc.start(now + n.start);
      overtone.start(now + n.start);
      osc.stop(now + n.start + n.duration + 0.03);
      overtone.stop(now + n.start + n.duration + 0.03);
    }

    return true;
  } catch {
    return false;
  }
}
