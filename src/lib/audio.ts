export type BeepKind = "countdown" | "transition" | "complete";

class AudioEngine {
  private ctx: AudioContext | null = null;

  unlock(): void {
    if (!this.ctx) {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        this.ctx = new AudioContextClass();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    if (this.ctx) {
      try {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.01);
      } catch {
        // Ignore audio unlock errors on restricted devices
      }
    }
  }

  private playTone(
    freq: number,
    duration: number,
    delay = 0,
    type: OscillatorType = "sine",
    volume = 0.25
  ): void {
    if (!this.ctx) return;
    try {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      const startTime = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    } catch {
      // Ignore playback errors
    }
  }

  playBeep(kind: BeepKind, enabled: boolean): void {
    if (!enabled) return;
    if (kind === "countdown") {
      this.playTone(880, 0.1, 0, "sine", 0.22);
    } else if (kind === "transition") {
      this.playTone(1174.66, 0.14, 0, "triangle", 0.3);
      this.playTone(1567.98, 0.22, 0.14, "triangle", 0.3);
    } else if (kind === "complete") {
      this.playTone(523.25, 0.14, 0, "triangle", 0.28);
      this.playTone(659.25, 0.14, 0.14, "triangle", 0.28);
      this.playTone(783.99, 0.14, 0.28, "triangle", 0.28);
      this.playTone(1046.5, 0.35, 0.42, "triangle", 0.32);
    }
  }
}

export const audioEngine = new AudioEngine();
