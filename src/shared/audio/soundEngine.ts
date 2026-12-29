export type SoundCue =
  | 'ui.tap'
  | 'ui.toggle'
  | 'ui.select'
  | 'ui.open'
  | 'ui.close'
  | 'action.success'
  | 'action.error'
  | 'action.warning'
  | 'booking.confirmed'
  | 'booking.rescheduled'
  | 'booking.cancelled'
  | 'waitlist.offer'
  | 'scanner.valid'
  | 'scanner.invalid'
  | 'attendance.marked'
  | 'maintenance.warning'
  | 'notification.new'
  | 'checkout.open'
  | 'payment.success'
  | 'payment.failed'
  | 'refund.confirmed'
  | 'clock.tick'
  | 'membership.card.select'
  | 'membership.card.flip'
  | 'membership.card.inspect'
  | 'membership.card.issued'
  | 'membership.tier.upgraded'
  | 'membership.benefit.applied'
  | 'membership.offer.rejected'
  | 'membership.card.suspended';

export interface SoundPrefs {
  enabled: boolean;
  volume: number; // 0..1
  hasInteractedOptIn: boolean;
}

const PREFS_KEY = 'kinetiq_sound_prefs_v3';
const DEFAULT_VOLUME = 0.55;
const MAX_CONCURRENT_TONES = 4;

type CueGroup = 'MICRO' | 'OUTCOME_POS' | 'OUTCOME_NEG' | 'OPERATIONAL';

const CUE_GROUP_PRIORITY: Record<SoundCue, { group: CueGroup; priority: number }> = {
  'ui.tap': { group: 'MICRO', priority: 1 },
  'ui.toggle': { group: 'MICRO', priority: 1 },
  'ui.select': { group: 'MICRO', priority: 1 },
  'ui.open': { group: 'MICRO', priority: 2 },
  'ui.close': { group: 'MICRO', priority: 2 },
  'clock.tick': { group: 'MICRO', priority: 2 },
  'checkout.open': { group: 'OPERATIONAL', priority: 3 },
  'notification.new': { group: 'OPERATIONAL', priority: 3 },
  'attendance.marked': { group: 'OUTCOME_POS', priority: 4 },
  'action.success': { group: 'OUTCOME_POS', priority: 3 },
  'booking.confirmed': { group: 'OUTCOME_POS', priority: 5 },
  'booking.rescheduled': { group: 'OUTCOME_POS', priority: 5 },
  'booking.cancelled': { group: 'OPERATIONAL', priority: 4 },
  'waitlist.offer': { group: 'OPERATIONAL', priority: 5 },
  'scanner.valid': { group: 'OUTCOME_POS', priority: 5 },
  'payment.success': { group: 'OUTCOME_POS', priority: 6 },
  'refund.confirmed': { group: 'OUTCOME_POS', priority: 5 },
  'action.warning': { group: 'OUTCOME_NEG', priority: 4 },
  'maintenance.warning': { group: 'OUTCOME_NEG', priority: 5 },
  'action.error': { group: 'OUTCOME_NEG', priority: 4 },
  'scanner.invalid': { group: 'OUTCOME_NEG', priority: 5 },
  'payment.failed': { group: 'OUTCOME_NEG', priority: 6 },
  'membership.card.select': { group: 'MICRO', priority: 2 },
  'membership.card.flip': { group: 'MICRO', priority: 2 },
  'membership.card.inspect': { group: 'MICRO', priority: 2 },
  'membership.card.issued': { group: 'OUTCOME_POS', priority: 5 },
  'membership.tier.upgraded': { group: 'OUTCOME_POS', priority: 6 },
  'membership.benefit.applied': { group: 'OUTCOME_POS', priority: 4 },
  'membership.offer.rejected': { group: 'OUTCOME_NEG', priority: 4 },
  'membership.card.suspended': { group: 'OUTCOME_NEG', priority: 5 },
};

class KinetiqSoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private prefs: SoundPrefs;
  private lastPlayedAt = new Map<SoundCue, number>();
  private lastOutcomePosAt = { time: 0, priority: 0 };
  private lastOutcomeNegAt = { time: 0, priority: 0 };
  private activeNodes = new Set<{ osc: OscillatorNode; gain: GainNode }>();
  private listeners = new Set<(prefs: SoundPrefs) => void>();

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
            enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : false,
            volume:
              typeof parsed.volume === 'number'
                ? Math.max(0, Math.min(1, parsed.volume))
                : DEFAULT_VOLUME,
            hasInteractedOptIn: Boolean(parsed.hasInteractedOptIn),
          };
        }
      } catch {
        // Fallback to refined opt-in default
      }
    }
    return { enabled: false, volume: DEFAULT_VOLUME, hasInteractedOptIn: false };
  }

  private savePrefs() {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
      } catch {
        // Ignore storage errors
      }
    }
    for (const l of this.listeners) l(this.getPrefs());
  }

  subscribe(listener: (prefs: SoundPrefs) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getPrefs(): SoundPrefs {
    return { ...this.prefs };
  }

  setEnabled(enabled: boolean) {
    this.prefs.enabled = enabled;
    this.prefs.hasInteractedOptIn = true;
    if (!enabled) {
      this.stopPendingAudio();
    }
    this.savePrefs();
  }

  setVolume(volume: number) {
    this.prefs.volume = Math.max(0, Math.min(1, volume));
    this.prefs.hasInteractedOptIn = true;
    this.savePrefs();
  }

  stopPendingAudio() {
    for (const entry of Array.from(this.activeNodes)) {
      try {
        entry.osc.stop();
        entry.osc.disconnect();
        entry.gain.disconnect();
      } catch {
        // Already stopped
      }
      this.activeNodes.delete(entry);
    }
  }

  private ensureGraph(): { ctx: AudioContext; destination: AudioNode } | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.setValueAtTime(-18, this.ctx.currentTime);
        this.compressor.knee.setValueAtTime(14, this.ctx.currentTime);
        this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
        this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
        this.compressor.release.setValueAtTime(0.16, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(1.0, this.ctx.currentTime);

        this.compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      return null;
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
    if (this.prefs.volume <= 0 || this.activeNodes.size >= MAX_CONCURRENT_TONES) return;
    const graph = this.ensureGraph();
    if (!graph) return;
    const { ctx, destination } = graph;
    const now = ctx.currentTime + 0.008 + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    let filter: BiquadFilterNode | null = null;

    const peak = Math.max(0.005, Math.min(0.65, this.prefs.volume * 0.55 * gainScale));

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    gain.gain.setValueAtTime(peak * 0.78, now + Math.max(0.02, durationSec * 0.5));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    if (type === 'sawtooth') {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.Q.setValueAtTime(0.8, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(destination);

    const nodeRef = { osc, gain };
    this.activeNodes.add(nodeRef);
    osc.onended = () => {
      try {
        osc.disconnect();
        filter?.disconnect();
        gain.disconnect();
      } catch {
        // Safe cleanup
      }
      this.activeNodes.delete(nodeRef);
    };

    try {
      osc.start(now);
      osc.stop(now + durationSec + 0.025);
    } catch {
      this.activeNodes.delete(nodeRef);
    }
  }

  playTestSequence() {
    this.play('booking.confirmed', { force: true });
  }

  /**
   * Plays a semantic UI or domain sound cue with priority suppression,
   * duplicate event cooldown, and concurrency caps (AUD-28, AUD-29).
   */
  play(cue: SoundCue, options?: { force?: boolean }): boolean {
    if (!this.prefs.enabled || this.prefs.volume <= 0) return false;

    const nowMs = Date.now();
    const prevCueMs = this.lastPlayedAt.get(cue) ?? 0;
    if (!options?.force && nowMs - prevCueMs < 95) {
      return false;
    }

    const meta = CUE_GROUP_PRIORITY[cue];
    if (!options?.force) {
      if (
        meta.group === 'OUTCOME_POS' &&
        nowMs - this.lastOutcomePosAt.time < 260 &&
        this.lastOutcomePosAt.priority >= meta.priority
      ) {
        return false;
      }
      if (
        meta.group === 'OUTCOME_NEG' &&
        nowMs - this.lastOutcomeNegAt.time < 260 &&
        this.lastOutcomeNegAt.priority >= meta.priority
      ) {
        return false;
      }
    }

    this.lastPlayedAt.set(cue, nowMs);
    if (meta.group === 'OUTCOME_POS') {
      this.lastOutcomePosAt = { time: nowMs, priority: meta.priority };
    } else if (meta.group === 'OUTCOME_NEG') {
      this.lastOutcomeNegAt = { time: nowMs, priority: meta.priority };
    }

    switch (cue) {
      case 'ui.tap':
        this.tone(720, 0.045, 'triangle', 0, 0.35, 560);
        break;
      case 'ui.toggle':
        this.tone(740, 0.055, 'triangle', 0, 0.4, 880);
        break;
      case 'ui.select':
        this.tone(660, 0.055, 'sine', 0, 0.45, 790);
        break;
      case 'ui.open':
        this.tone(480, 0.07, 'triangle', 0, 0.45);
        this.tone(660, 0.09, 'sine', 0.045, 0.5);
        break;
      case 'ui.close':
        this.tone(600, 0.06, 'triangle', 0, 0.4);
        this.tone(410, 0.075, 'sine', 0.04, 0.35);
        break;
      case 'action.success':
      case 'attendance.marked':
        this.tone(523.25, 0.08, 'triangle', 0, 0.65);
        this.tone(659.25, 0.1, 'triangle', 0.07, 0.7);
        this.tone(783.99, 0.14, 'sine', 0.14, 0.75);
        break;
      case 'booking.confirmed':
      case 'booking.rescheduled':
        this.tone(523.25, 0.085, 'triangle', 0, 0.7);
        this.tone(659.25, 0.095, 'triangle', 0.065, 0.75);
        this.tone(783.99, 0.11, 'triangle', 0.13, 0.8);
        this.tone(1046.5, 0.18, 'sine', 0.2, 0.85);
        break;
      case 'booking.cancelled':
        this.tone(587.33, 0.08, 'triangle', 0, 0.55);
        this.tone(440, 0.12, 'sine', 0.075, 0.5);
        break;
      case 'waitlist.offer':
        this.tone(659.25, 0.09, 'triangle', 0, 0.65);
        this.tone(987.77, 0.15, 'sine', 0.08, 0.75);
        break;
      case 'checkout.open':
        this.tone(440, 0.075, 'triangle', 0, 0.55);
        this.tone(554.37, 0.085, 'triangle', 0.055, 0.6);
        this.tone(659.25, 0.12, 'sine', 0.11, 0.65);
        break;
      case 'payment.success':
      case 'refund.confirmed':
        this.tone(587.33, 0.08, 'triangle', 0, 0.72);
        this.tone(783.99, 0.09, 'triangle', 0.07, 0.76);
        this.tone(987.77, 0.11, 'triangle', 0.14, 0.8);
        this.tone(1174.66, 0.22, 'sine', 0.21, 0.85);
        break;
      case 'payment.failed':
        this.tone(250, 0.13, 'triangle', 0, 0.7, 200);
        this.tone(185, 0.2, 'sawtooth', 0.11, 0.5, 145);
        break;
      case 'action.warning':
      case 'maintenance.warning':
        this.tone(493.88, 0.1, 'triangle', 0, 0.65);
        this.tone(440, 0.13, 'sine', 0.09, 0.6);
        break;
      case 'action.error':
        this.tone(260, 0.12, 'triangle', 0, 0.65, 210);
        this.tone(190, 0.18, 'sawtooth', 0.1, 0.48, 160);
        break;
      case 'scanner.valid':
        this.tone(932.33, 0.08, 'triangle', 0, 0.72);
        this.tone(1318.51, 0.15, 'sine', 0.065, 0.82);
        break;
      case 'scanner.invalid':
        this.tone(240, 0.14, 'triangle', 0, 0.7);
        this.tone(175, 0.2, 'sawtooth', 0.11, 0.52);
        break;
      case 'notification.new':
        this.tone(783.99, 0.08, 'triangle', 0, 0.6);
        this.tone(1046.5, 0.12, 'sine', 0.075, 0.65);
        break;
      case 'clock.tick':
        this.tone(880, 0.045, 'triangle', 0, 0.5);
        this.tone(1108.73, 0.07, 'sine', 0.04, 0.55);
        break;
      case 'membership.card.select':
        this.tone(820, 0.042, 'sine', 0, 0.36, 980);
        break;
      case 'membership.card.flip':
        this.tone(540, 0.055, 'triangle', 0, 0.38, 760);
        this.tone(920, 0.065, 'sine', 0.04, 0.32);
        break;
      case 'membership.card.inspect':
        this.tone(740, 0.055, 'sine', 0, 0.34);
        this.tone(1108.73, 0.085, 'sine', 0.045, 0.38);
        this.tone(2217.46, 0.09, 'sine', 0.055, 0.14);
        break;
      case 'membership.card.issued':
        this.tone(587.33, 0.08, 'triangle', 0, 0.62);
        this.tone(880, 0.11, 'sine', 0.07, 0.68);
        this.tone(1174.66, 0.16, 'sine', 0.14, 0.72);
        break;
      case 'membership.tier.upgraded':
        this.tone(523.25, 0.08, 'triangle', 0, 0.65);
        this.tone(783.99, 0.1, 'triangle', 0.07, 0.7);
        this.tone(1046.5, 0.12, 'sine', 0.14, 0.76);
        this.tone(1318.51, 0.2, 'sine', 0.21, 0.8);
        break;
      case 'membership.benefit.applied':
        this.tone(659.25, 0.07, 'triangle', 0, 0.55);
        this.tone(987.77, 0.12, 'sine', 0.06, 0.62);
        break;
      case 'membership.offer.rejected':
      case 'membership.card.suspended':
        this.tone(330, 0.1, 'triangle', 0, 0.58, 260);
        this.tone(246.94, 0.15, 'sine', 0.085, 0.52);
        break;
    }
    return true;
  }
}

export const soundEngine = new KinetiqSoundEngine();
