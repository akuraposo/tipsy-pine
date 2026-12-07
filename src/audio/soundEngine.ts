/**
 * 100% Procedural Web Audio API sound engine for Tipsy Pine.
 * Zero external audio files. Safe lazy unlock on first user gesture.
 */

class TipsySoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;
  private lastCreakAt = 0;

  private getNowMs(): number {
    return typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
  }

  private ensureContext(fromGesture = false): { ctx: AudioContext; dest: AudioNode } | null {
    if (this.muted) return null;
    if (typeof window === "undefined") return null;

    try {
      if (this.ctx && this.ctx.state === "closed") {
        this.ctx = null;
        this.masterGain = null;
      }

      const userActivation =
        typeof navigator !== "undefined" ? navigator.userActivation : undefined;
      const hasUserActivation = !userActivation || userActivation.hasBeenActive;

      if (!this.ctx) {
        if (!fromGesture && !this.unlocked && !hasUserActivation) {
          return null;
        }
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }

      const state = this.ctx.state as string;
      if (state === "suspended" || state === "interrupted") {
        if (fromGesture || this.unlocked || hasUserActivation) {
          void this.ctx.resume().catch(() => {});
        }
        // Avoid queueing delayed bursts while context is still suspended before user gesture
        if (!fromGesture && userActivation && !hasUserActivation) {
          return null;
        }
      }

      if (!this.masterGain) {
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }

      return { ctx: this.ctx, dest: this.masterGain };
    } catch {
      return null;
    }
  }

  private withAudio(
    fn: (ctx: AudioContext, dest: AudioNode, now: number) => void
  ): void {
    if (this.muted) return;
    const ready = this.ensureContext(false);
    if (!ready) return;
    try {
      const { ctx, dest } = ready;
      if (ctx.state !== "running") return;
      fn(ctx, dest, ctx.currentTime);
    } catch {
      // Never throw on headless or restricted Web Audio implementations
    }
  }

  private attachCleanup(
    source: AudioScheduledSourceNode,
    ...nodes: AudioNode[]
  ): void {
    source.onended = () => {
      try {
        source.disconnect();
        for (const node of nodes) {
          node.disconnect();
        }
      } catch {
        // Ignore already-disconnected nodes
      }
    };
  }

  public unlock(): void {
    this.unlocked = true;
    this.ensureContext(true);
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    try {
      if (!this.ctx || this.ctx.state === "closed") return;
      if (this.masterGain) {
        this.masterGain.gain.setValueAtTime(next ? 0 : 1, this.ctx.currentTime);
      }
      if (next) {
        if (this.ctx.state === "running") {
          void this.ctx.suspend().catch(() => {});
        }
      } else if (
        this.ctx.state === "suspended" ||
        (this.ctx.state as string) === "interrupted"
      ) {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore Web Audio state errors on mute toggle
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Crisp metallic/glass placement clink, brighter during 2x Solstice Rush */
  public playPlace(isSolstice2x: boolean, weightGrams: number): void {
    this.withAudio((ctx, dest, now) => {
      const safeWeight = Number.isFinite(weightGrams) ? weightGrams : 35;
      const baseFreq = safeWeight >= 100 ? 240 : safeWeight >= 50 ? 440 : 620;
      const boost = isSolstice2x ? 1.25 : 1.0;

      // Warm primary tone
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = safeWeight >= 100 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(baseFreq * boost, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * boost * 1.35, now + 0.08);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);

      osc.connect(gain);
      gain.connect(dest);
      this.attachCleanup(osc, gain);
      osc.start(now);
      osc.stop(now + 0.26);

      // Subtle brass harmonic overtone
      const overtone = ctx.createOscillator();
      const overGain = ctx.createGain();
      overtone.type = "sine";
      overtone.frequency.setValueAtTime(baseFreq * boost * 2.5, now);
      overGain.gain.setValueAtTime(0.001, now);
      overGain.gain.linearRampToValueAtTime(isSolstice2x ? 0.08 : 0.045, now + 0.008);
      overGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.18);

      overtone.connect(overGain);
      overGain.connect(dest);
      this.attachCleanup(overtone, overGain);
      overtone.start(now);
      overtone.stop(now + 0.2);
    });
  }

  /** Soft wooden knock when a slot is rejected (taken / cooldown / locked) */
  public playReject(): void {
    this.withAudio((ctx, dest, now) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      osc.connect(gain);
      gain.connect(dest);
      this.attachCleanup(osc, gain);
      osc.start(now);
      osc.stop(now + 0.12);
    });
  }

  /** Subtle wooden creak pitched to |angleDeg| when tree leans steeply */
  public playWoodCreak(absAngleDeg: number): void {
    if (this.muted || !Number.isFinite(absAngleDeg) || absAngleDeg < 15) return;
    const nowMs = this.getNowMs();
    if (nowMs - this.lastCreakAt < 950) return;
    this.lastCreakAt = nowMs;

    this.withAudio((ctx, dest, now) => {
      const intensity = Math.min(1, Math.max(0, (absAngleDeg - 14) / 14));
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "sawtooth";
      const startFreq = 75 + intensity * 65;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.linearRampToValueAtTime(startFreq * 0.72, now + 0.22);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(320 + intensity * 260, now);
      filter.Q.setValueAtTime(4.5, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.035 + intensity * 0.04, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      this.attachCleanup(osc, filter, gain);
      osc.start(now);
      osc.stop(now + 0.25);
    });
  }

  /** Glass shatter sparkle when fragile blown-glass baubles break in ±22° danger zone */
  public playShatter(): void {
    this.withAudio((ctx, dest, now) => {
      // 4 rapid high-frequency crystalline chimes
      const freqs = [2450, 3120, 3890, 4420];
      freqs.forEach((f, idx) => {
        const start = now + idx * 0.028;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f + Math.random() * 240, start);
        osc.frequency.exponentialRampToValueAtTime(f * 0.85, start + 0.14);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.075, start + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0006, start + 0.15);

        osc.connect(gain);
        gain.connect(dest);
        this.attachCleanup(osc, gain);
        osc.start(start);
        osc.stop(start + 0.16);
      });

      if (!Number.isFinite(ctx.sampleRate) || ctx.sampleRate <= 0) return;

      // Short crisp noise burst
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * 0.12));
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(2800, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.09, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(dest);
      this.attachCleanup(noise, hp, nGain);
      noise.start(now);
    });
  }

  /** Porch Draft wind whoosh */
  public playPorchDraft(): void {
    this.withAudio((ctx, dest, now) => {
      if (!Number.isFinite(ctx.sampleRate) || ctx.sampleRate <= 0) return;

      const duration = 1.1;
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(260, now);
      filter.frequency.exponentialRampToValueAtTime(760, now + 0.45);
      filter.frequency.exponentialRampToValueAtTime(220, now + duration);
      filter.Q.setValueAtTime(2.6, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      this.attachCleanup(noise, filter, gain);
      noise.start(now);
    });
  }

  /** Barnaby the Cat meow + soft bough thud */
  public playBarnabyCat(): void {
    this.withAudio((ctx, dest, now) => {
      // Playful synth meow glide
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.linearRampToValueAtTime(760, now + 0.11);
      osc.frequency.exponentialRampToValueAtTime(410, now + 0.32);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1100, now);
      filter.Q.setValueAtTime(2.0, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      this.attachCleanup(osc, filter, gain);
      osc.start(now);
      osc.stop(now + 0.36);

      // Soft paw thud
      const thud = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thud.type = "sine";
      thud.frequency.setValueAtTime(135, now + 0.14);
      thud.frequency.exponentialRampToValueAtTime(52, now + 0.28);
      thudGain.gain.setValueAtTime(0.001, now + 0.14);
      thudGain.gain.linearRampToValueAtTime(0.16, now + 0.16);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

      thud.connect(thudGain);
      thudGain.connect(dest);
      this.attachCleanup(thud, thudGain);
      thud.start(now + 0.14);
      thud.stop(now + 0.32);
    });
  }

  /** Solstice Bell Rush 2x brass chime */
  public playSolsticeBell(): void {
    this.withAudio((ctx, dest, now) => {
      const notes = [587.33, 880, 1174.66]; // D5, A5, D6
      notes.forEach((freq, i) => {
        const start = now + i * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.6);

        osc.connect(gain);
        gain.connect(dest);
        this.attachCleanup(osc, gain);
        osc.start(start);
        osc.stop(start + 0.62);
      });
    });
  }

  /** Dramatic cascading timber collapse clatter */
  public playTimber(): void {
    this.withAudio((ctx, dest, now) => {
      // Low trunk crack + crash
      const bass = ctx.createOscillator();
      const bassGain = ctx.createGain();
      bass.type = "sawtooth";
      bass.frequency.setValueAtTime(140, now);
      bass.frequency.exponentialRampToValueAtTime(38, now + 0.55);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(420, now);

      bassGain.gain.setValueAtTime(0.001, now);
      bassGain.gain.linearRampToValueAtTime(0.18, now + 0.02);
      bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

      bass.connect(lp);
      lp.connect(bassGain);
      bassGain.connect(dest);
      this.attachCleanup(bass, lp, bassGain);
      bass.start(now);
      bass.stop(now + 0.62);

      // Cascading ornament tumbles
      const tumbleFreqs = [660, 520, 410, 310, 220];
      tumbleFreqs.forEach((f, idx) => {
        const t = now + 0.12 + idx * 0.07;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.14);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.09, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        o.connect(g);
        g.connect(dest);
        this.attachCleanup(o, g);
        o.start(t);
        o.stop(t + 0.18);
      });
    });
  }

  /** Warm celebratory Nordic brass/chime chord on STILL STANDING! */
  public playStillStanding(): void {
    this.withAudio((ctx, dest, now) => {
      const chord = [392.0, 493.88, 587.33, 783.99, 987.77]; // G major 9 sparkle
      chord.forEach((freq, idx) => {
        const start = now + idx * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx % 2 === 0 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.09, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0007, start + 0.9);
        osc.connect(gain);
        gain.connect(dest);
        this.attachCleanup(osc, gain);
        osc.start(start);
        osc.stop(start + 0.92);
      });
    });
  }

  /** Subtle pop for reaction bubble */
  public playReactionPop(): void {
    this.withAudio((ctx, dest, now) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.065);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.06, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(dest);
      this.attachCleanup(osc, gain);
      osc.start(now);
      osc.stop(now + 0.09);
    });
  }
}

export const soundEngine = new TipsySoundEngine();
