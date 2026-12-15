export type SoundCue =
  | 'ui.tap'
  | 'ui.toggle'
  | 'ui.open'
  | 'ui.close'
  | 'action.success'
  | 'action.error'
  | 'action.warning'
  | 'booking.confirmed'
  | 'scanner.valid'
  | 'scanner.invalid'
  | 'notification.new'
  | 'checkout.open'
  | 'payment.success'
  | 'payment.failed'
  | 'clock.tick';

interface SoundPrefs {
  enabled: boolean;
  volume: number; // 0..1
}

const PREFS_KEY = 'kinetiq_sound_prefs_v2';
const DEFAULT_VOLUME = 0.85;

class KinetiqSoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private prefs: SoundPrefs;
  private lastPlayedAt = new Map<SoundCue, number>();

  constructor() {
    this.prefs = this.loadPrefs();
  }

  private loadPrefs(): SoundPrefs {
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(PREFS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<SoundPrefs>;
          return {
            enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
            volume:
              typeof parsed.volume === 'number'
                ? Math.max(0, Math.min(1, parsed.volume))
                : DEFAULT_VOLUME,
          };
        }
      } catch {
        // Fallback to high-clarity default
      }
    }
    return { enabled: true, volume: DEFAULT_VOLUME };
  }

  private savePrefs() {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
      } catch {
        // Ignore storage errors
      }
    }
  }

  getPrefs(): SoundPrefs {
    return { ...this.prefs };
  }

  setEnabled(enabled: boolean) {
    this.prefs.enabled = enabled;
    this.savePrefs();
  }

  setVolume(volume: number) {
    this.prefs.volume = Math.max(0, Math.min(1, volume));
    this.savePrefs();
  }

  private ensureGraph(): { ctx: AudioContext; destination: AudioNode } | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(12, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.15, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(1.15, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    return {
      ctx: this.ctx,
      destination: this.compressor ?? this.ctx.destination,
    };
  }

  private tone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'triangle',
    delaySec = 0,
    gainScale = 1,
    endFreq?: number,
  ) {
    const graph = this.ensureGraph();
    if (!graph) return;
    const { ctx, destination } = graph;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    // High-clarity boosted amplitude curve routed through DynamicsCompressor
    const peak = Math.max(0.02, Math.min(0.95, this.prefs.volume * 0.72 * gainScale));

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.01);
    gain.gain.setValueAtTime(peak * 0.85, now + Math.max(0.015, durationSec * 0.45));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.03);
  }

  playTestSequence() {
    this.play('booking.confirmed');
  }

  play(cue: SoundCue) {
    if (!this.prefs.enabled || this.prefs.volume <= 0) return;

    const nowMs = Date.now();
    const prev = this.lastPlayedAt.get(cue) ?? 0;
    if (nowMs - prev < 75) return;
    this.lastPlayedAt.set(cue, nowMs);

    switch (cue) {
      case 'ui.tap':
        this.tone(680, 0.055, 'triangle', 0, 0.65, 520);
        break;
      case 'ui.toggle':
        this.tone(760, 0.065, 'triangle', 0, 0.7, 880);
        break;
      case 'ui.open':
        this.tone(480, 0.08, 'triangle', 0, 0.65);
        this.tone(660, 0.1, 'triangle', 0.045, 0.7);
        break;
      case 'ui.close':
        this.tone(620, 0.07, 'triangle', 0, 0.6);
        this.tone(420, 0.085, 'triangle', 0.04, 0.55);
        break;
      case 'action.success':
        this.tone(523.25, 0.09, 'triangle', 0, 0.85);
        this.tone(659.25, 0.11, 'triangle', 0.075, 0.9);
        this.tone(783.99, 0.16, 'sine', 0.15, 0.95);
        break;
      case 'booking.confirmed':
        this.tone(523.25, 0.09, 'triangle', 0, 0.85);
        this.tone(659.25, 0.1, 'triangle', 0.065, 0.9);
        this.tone(783.99, 0.12, 'triangle', 0.13, 0.95);
        this.tone(1046.5, 0.2, 'sine', 0.2, 1.0);
        break;
      case 'checkout.open':
        this.tone(440, 0.08, 'triangle', 0, 0.75);
        this.tone(554.37, 0.09, 'triangle', 0.06, 0.8);
        this.tone(659.25, 0.14, 'sine', 0.12, 0.85);
        break;
      case 'payment.success':
        this.tone(587.33, 0.08, 'triangle', 0, 0.9);
        this.tone(783.99, 0.09, 'triangle', 0.07, 0.95);
        this.tone(987.77, 0.11, 'triangle', 0.14, 0.95);
        this.tone(1174.66, 0.24, 'sine', 0.21, 1.0);
        break;
      case 'payment.failed':
        this.tone(260, 0.14, 'sawtooth', 0, 0.65, 220);
        this.tone(195, 0.22, 'sawtooth', 0.12, 0.7, 155);
        break;
      case 'action.warning':
        this.tone(493.88, 0.11, 'triangle', 0, 0.85);
        this.tone(440, 0.14, 'triangle', 0.1, 0.8);
        break;
      case 'action.error':
        this.tone(270, 0.13, 'sawtooth', 0, 0.65, 230);
        this.tone(195, 0.19, 'sawtooth', 0.11, 0.7, 165);
        break;
      case 'scanner.valid':
        this.tone(932.33, 0.09, 'triangle', 0, 0.9);
        this.tone(1318.51, 0.16, 'sine', 0.07, 1.0);
        break;
      case 'scanner.invalid':
        this.tone(240, 0.15, 'sawtooth', 0, 0.7);
        this.tone(175, 0.22, 'sawtooth', 0.12, 0.75);
        break;
      case 'notification.new':
        this.tone(783.99, 0.09, 'triangle', 0, 0.8);
        this.tone(1046.5, 0.13, 'sine', 0.08, 0.85);
        break;
      case 'clock.tick':
        this.tone(880, 0.045, 'triangle', 0, 0.65);
        this.tone(1108.73, 0.075, 'sine', 0.04, 0.7);
        break;
    }
  }
}

export const soundEngine = new KinetiqSoundEngine();
