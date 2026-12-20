/**
 * Turbo Rumble sound engine — every sound is synthesised with WebAudio, no audio files.
 *
 * Layers:
 *   engine    two detuned saws + a sine sub through a resonant lowpass, amplitude-modulated at the
 *             firing rate, with a 5-speed gear model (pitch climbs then drops on the shift) and a
 *             noise "exhaust" layer that opens up with the throttle.
 *   road      low-passed noise that rises with speed (the sense of going fast).
 *   skid      two resonant bandpass formants on noise, wobbling — rubber squeal rather than hiss.
 *   nitro     gated noise with a sweeping filter plus a whistle, only while nitro is held.
 *   rival     a second engine voice for the nearest other car, panned and levelled by distance.
 *   events    padded chimes with a little delay for laps/finishes, thuds + metallic ring for hits.
 *
 * Everything runs through a compressor so stacked layers never clip.
 */

export interface RivalParams {
  speedRatio: number;
  throttle: number;
  /** -1 (left) .. 1 (right) */
  pan: number;
  /** 0..1, distance based */
  level: number;
}

export interface EngineParams {
  speedRatio: number;
  throttle: number;
  brake: number;
  drift: number;
  nitroOn: boolean;
  boost: boolean;
  active: boolean;
  rival: RivalParams | null;
}

import { ENGINE_LOOPS } from "./samples";

const sampleCache = new Map<string, Promise<AudioBuffer | null>>();
function loadSample(ctx: BaseAudioContext, url: string): Promise<AudioBuffer | null> {
  const key = url.slice(-64) + url.length;
  let p = sampleCache.get(key);
  if (!p) {
    p = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((ab) => ctx.decodeAudioData(ab))
      .catch(() => null);
    sampleCache.set(key, p);
  }
  return p;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

interface EngineVoice {
  stop(): void;
  set(freq: number, throttle: number, level: number, pan: number, now: number): void;
}

export class GameAudio {
  private ctx: AudioContext | OfflineAudioContext | null = null;
  private master: GainNode | null = null;
  private delay: DelayNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private engine: EngineVoice | null = null;
  private rivalVoice: EngineVoice | null = null;
  private road: { gain: GainNode; filt: BiquadFilterNode } | null = null;
  private skid: { gain: GainNode; bp1: BiquadFilterNode; bp2: BiquadFilterNode; lfo: OscillatorNode } | null = null;
  private nitro: { gain: GainNode; filt: BiquadFilterNode; whistle: OscillatorNode; wGain: GainNode } | null = null;
  private lastGear = -1;
  private shiftGain: GainNode | null = null;
  private running = false;
  muted = false;

  constructor(private injected?: AudioContext | OfflineAudioContext) {}

  get context() {
    return this.ctx;
  }

  init() {
    if (this.ctx) {
      if (!this.injected && this.ctx.state === "suspended") void (this.ctx as AudioContext).resume();
      return;
    }
    try {
      let ctx: AudioContext | OfflineAudioContext | null = this.injected ?? null;
      if (!ctx) {
        const AC: typeof AudioContext | undefined =
          window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
      }
      this.ctx = ctx;
      this.build();
      this.running = true;
    } catch {
      this.ctx = null;
    }
  }

  // ------------------------------------------------------------------ graph
  private build() {
    const ctx = this.ctx!;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.85;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    comp.connect(master);
    master.connect(ctx.destination);
    this.master = master;

    // shared echo for chimes / fanfare
    const delay = ctx.createDelay(0.5);
    delay.delayTime.value = 0.16;
    const fb = ctx.createGain();
    fb.gain.value = 0.3;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(comp);
    this.delay = delay;
    void delay;

    // noise buffer
    const len = Math.max(1, Math.floor(ctx.sampleRate * 2));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // shift-dip node shared by both engine voices
    const shift = ctx.createGain();
    shift.gain.value = 1;
    shift.connect(comp);
    this.shiftGain = shift;

    this.engine = this.makeEngine(shift, 0);
    this.rivalVoice = this.makeEngine(shift, 0);

    // ---- road / wind
    const roadSrc = this.noise();
    const roadFilt = ctx.createBiquadFilter();
    roadFilt.type = "lowpass";
    roadFilt.frequency.value = 500;
    const roadGain = ctx.createGain();
    roadGain.gain.value = 0;
    roadSrc.connect(roadFilt);
    roadFilt.connect(roadGain);
    roadGain.connect(comp);
    this.road = { gain: roadGain, filt: roadFilt };

    // ---- tyre squeal: two resonant formants
    const skidSrc = this.noise();
    const bp1 = ctx.createBiquadFilter();
    bp1.type = "bandpass";
    bp1.frequency.value = 950;
    bp1.Q.value = 7;
    const bp2 = ctx.createBiquadFilter();
    bp2.type = "bandpass";
    bp2.frequency.value = 1750;
    bp2.Q.value = 9;
    const skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSrc.connect(bp1);
    skidSrc.connect(bp2);
    bp1.connect(skidGain);
    bp2.connect(skidGain);
    skidGain.connect(comp);
    // slow wobble so the squeal chirps instead of sitting still
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 1.7;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 160;
    lfo.connect(lfoAmt);
    lfoAmt.connect(bp1.frequency);
    lfo.start();
    this.skid = { gain: skidGain, bp1, bp2, lfo };

    // ---- nitro
    const nitroSrc = this.noise();
    const nitroFilt = ctx.createBiquadFilter();
    nitroFilt.type = "lowpass";
    nitroFilt.frequency.value = 900;
    nitroFilt.Q.value = 3;
    const nitroGain = ctx.createGain();
    nitroGain.gain.value = 0;
    nitroSrc.connect(nitroFilt);
    nitroFilt.connect(nitroGain);
    nitroGain.connect(comp);
    const whistle = ctx.createOscillator();
    whistle.type = "sawtooth";
    whistle.frequency.value = 300;
    const wFilt = ctx.createBiquadFilter();
    wFilt.type = "bandpass";
    wFilt.frequency.value = 900;
    wFilt.Q.value = 6;
    const wGain = ctx.createGain();
    wGain.gain.value = 0;
    whistle.connect(wFilt);
    wFilt.connect(wGain);
    wGain.connect(comp);
    whistle.start();
    this.nitro = { gain: nitroGain, filt: nitroFilt, whistle, wGain };
  }

  private noise(): AudioBufferSourceNode {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.start(0);
    return src;
  }

  /**
   * Sample-based engine built from six real recordings of one engine at rising revs.
   * The target firing frequency picks the neighbouring loops (equal-power cross-fade on a log scale)
   * and each loop is resampled by at most about +/-25% so it always stays natural sounding.
   */
  private makeEngine(dest: AudioNode, _detuneCents: number): EngineVoice {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.value = 0;
    const tone = ctx.createBiquadFilter(); // takes the edge off the top end
    tone.type = "lowpass";
    tone.frequency.value = 3800;
    tone.Q.value = 0.5;
    const panner = ctx.createStereoPanner();
    panner.pan.value = 0;
    out.connect(tone);
    tone.connect(panner);
    panner.connect(dest);

    const layers = ENGINE_LOOPS.map(() => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(out);
      return { g, src: null as AudioBufferSourceNode | null };
    });
    let stopped = false;
    let started = 0;
    const startOffset = Math.random();
    ENGINE_LOOPS.forEach((loop, i) => {
      loadSample(ctx, loop.url).then((buf) => {
        if (stopped || !buf) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.playbackRate.value = 1;
        src.connect(layers[i].g);
        src.start(0, startOffset * buf.duration);
        layers[i].src = src;
        started++;
      });
    });

    let lastLevel = -1;
    let lastPan = 99;
    const lo = Math.log(ENGINE_LOOPS[0].f0);
    const hi = Math.log(ENGINE_LOOPS[ENGINE_LOOPS.length - 1].f0 * 1.3);
    return {
      stop() {
        stopped = true;
        for (const l of layers) {
          try {
            l.src?.stop();
          } catch {
            /* already stopped */
          }
        }
      },
      set(freq: number, throttle: number, level: number, pan: number, now: number) {
        if (started < ENGINE_LOOPS.length) return;
        // the game's 45..260 Hz rev range -> the recordings' 43..99 Hz firing range
        const t = clamp((freq - 45) / 215, 0, 1);
        const target = Math.exp(lo + (hi - lo) * t);
        // only the two loops either side of the target play, cross-faded with equal power:
        // summing more detuned copies of the same engine would beat and sound like flanging.
        const gains = ENGINE_LOOPS.map(() => 0);
        let j = 0;
        while (j < ENGINE_LOOPS.length - 2 && target >= ENGINE_LOOPS[j + 1].f0) j++;
        const fa = Math.log(ENGINE_LOOPS[j].f0);
        const fb = Math.log(ENGINE_LOOPS[j + 1].f0);
        const x = clamp((Math.log(target) - fa) / (fb - fa), 0, 1);
        gains[j] = Math.cos((x * Math.PI) / 2);
        gains[j + 1] = Math.sin((x * Math.PI) / 2);
        const norm = 1;
        const load = 0.72 + 0.28 * throttle;
        layers.forEach((l, i) => {
          l.src?.playbackRate.setTargetAtTime(clamp(target / ENGINE_LOOPS[i].f0, 0.7, 1.45), now, 0.05);
          l.g.gain.setTargetAtTime((gains[i] / norm) * load, now, 0.06);
        });
        tone.frequency.setTargetAtTime(1800 + 3200 * throttle, now, 0.1);
        if (Math.abs(level - lastLevel) > 0.005) {
          out.gain.setTargetAtTime(level * 2.2, now, 0.06);
          lastLevel = level;
        }
        if (Math.abs(pan - lastPan) > 0.01) {
          panner.pan.setTargetAtTime(clamp(pan, -1, 1), now, 0.08);
          lastPan = pan;
        }
      },
    };
  }

  // ---------------------------------------------------------------- control
  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.02);
  }

  /**
   * Called every frame with the local car's state (and the nearest rival's).
   * Safe to call before init() — it just does nothing.
   */
  update(p: EngineParams) {
    const ctx = this.ctx;
    if (!ctx || !this.running) return;
    const now = ctx.currentTime;
    const r = clamp(p.speedRatio, 0, 1.6);

    // 5-speed gear model: pitch climbs through the gear and drops on the shift
    const gears = 5;
    const gear = Math.min(gears - 1, Math.floor(r * gears));
    const frac = clamp(r * gears - gear, 0, 1);
    const F_MIN = 52;
    const F_MAX = 245;
    let f = F_MIN * Math.pow(F_MAX / F_MIN, frac);
    if (r < 0.06) f = F_MIN + p.throttle * 95; // revving at a standstill
    f *= 1 + 0.1 * p.throttle;

    if (gear !== this.lastGear && this.lastGear >= 0 && this.shiftGain && p.active) {
      const g = this.shiftGain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(0.62, now);
      g.linearRampToValueAtTime(1, now + 0.09);
    }
    if (p.active) this.lastGear = gear;

    const level = p.active ? 0.16 : 0.055;
    this.engine?.set(f, p.throttle, level, 0, now);

    // nearest rival
    const rv = p.rival;
    if (this.rivalVoice) {
      if (rv && p.active && rv.level > 0.02) {
        const rf = F_MIN * Math.pow(F_MAX / F_MIN, clamp(rv.speedRatio * gears - Math.floor(rv.speedRatio * gears), 0, 1)) || F_MIN;
        this.rivalVoice.set(rf * (1 + 0.1 * rv.throttle), rv.throttle, 0.15 * rv.level, rv.pan, now);
      } else {
        this.rivalVoice.set(60, 0, 0, 0, now);
      }
    }

    // road roar
    if (this.road) {
      const spd = clamp(r, 0, 1.3);
      this.road.gain.gain.setTargetAtTime(p.active ? 0.008 + spd * 0.05 : 0, now, 0.1);
      this.road.filt.frequency.setTargetAtTime(400 + spd * 2200, now, 0.1);
    }

    // tyre squeal
    if (this.skid) {
      const s = clamp(p.drift, 0, 1);
      this.skid.gain.gain.setTargetAtTime(p.active ? s * 0.1 : 0, now, s > 0.3 ? 0.02 : 0.12);
      this.skid.bp2.frequency.setTargetAtTime(1500 + s * 700, now, 0.1);
    }

    // nitro
    if (this.nitro) {
      const on = p.nitroOn || p.boost;
      this.nitro.gain.gain.setTargetAtTime(on && p.active ? 0.06 : 0, now, on ? 0.04 : 0.12);
      this.nitro.filt.frequency.setTargetAtTime(on ? 5200 : 900, now, 0.08);
      this.nitro.whistle.frequency.setTargetAtTime(320 + clamp(r, 0, 1) * 420, now, 0.06);
      this.nitro.wGain.gain.setTargetAtTime(on && p.active ? 0.016 : 0, now, 0.05);
    }
  }

  // ----------------------------------------------------------------- events
  private tone(o: {
    freq: number;
    dur: number;
    type?: OscillatorType;
    vol?: number;
    delay?: number;
    harm?: number;
    slideTo?: number;
    echo?: boolean;
  }) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const vol = o.vol ?? 0.18;
    const mk = (mult: number, v: number) => {
      const osc = ctx.createOscillator();
      osc.type = o.type ?? "sine";
      osc.frequency.setValueAtTime(o.freq * mult, t0);
      if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slideTo * mult), t0 + o.dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
      osc.connect(g);
      const dest = o.echo && this.delay ? this.delay : this.master!;
      g.connect(dest);
      if (o.echo && this.delay) {
        const dry = ctx.createGain();
        dry.gain.value = 0.75;
        g.connect(dry);
        dry.connect(this.master!);
      }
      osc.start(t0);
      osc.stop(t0 + o.dur + 0.05);
    };
    mk(1, vol);
    if (o.harm) mk(o.harm, vol * 0.5);
  }

  private burst(dur: number, vol: number, type: BiquadFilterType, freq: number, q = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  /** Collision: thud + body noise + a metallic ring on big hits. */
  bump(power: number) {
    const p = clamp(power / 400, 0.1, 1);
    this.burst(0.14 + p * 0.1, 0.18 + p * 0.3, "lowpass", 700 + p * 900, 0.8);
    this.tone({ freq: 170 + p * 60, slideTo: 48, dur: 0.16 + p * 0.1, type: "sine", vol: 0.28 + p * 0.3 });
    if (p > 0.35) {
      this.tone({ freq: 1450, dur: 0.22, type: "triangle", vol: 0.05 * p, echo: true, harm: 1.51 });
      this.tone({ freq: 2170, dur: 0.18, type: "triangle", vol: 0.035 * p });
    }
  }

  wall(power: number) {
    this.bump(power);
    this.burst(0.25, clamp(power / 600, 0.05, 0.3), "bandpass", 520, 1.6);
  }

  /** Boost pad pickup. */
  boost() {
    this.tone({ freq: 740, slideTo: 1480, dur: 0.28, type: "sine", vol: 0.16, harm: 2 });
    this.burst(0.3, 0.1, "highpass", 1800, 0.7);
  }

  lap() {
    this.tone({ freq: 659, dur: 0.28, type: "sine", vol: 0.16, harm: 2, echo: true });
    this.tone({ freq: 988, dur: 0.4, type: "sine", vol: 0.14, delay: 0.1, harm: 2, echo: true });
  }

  finish() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      this.tone({ freq: f, dur: 0.34, type: "triangle", vol: 0.17, delay: i * 0.12, harm: 2, echo: true });
      this.tone({ freq: f * 2, dur: 0.3, type: "sine", vol: 0.07, delay: i * 0.12 });
    });
    this.tone({ freq: 1047, dur: 0.7, type: "sine", vol: 0.12, delay: 0.5, harm: 1.5, echo: true });
  }

  /** Start-light beep. Lower for the three reds, higher for GO. */
  beep(go: boolean) {
    this.tone({
      freq: go ? 880 : 523,
      dur: go ? 0.55 : 0.2,
      type: "square",
      vol: go ? 0.14 : 0.1,
      harm: 2,
      slideTo: go ? 1180 : undefined,
    });
  }

  reset() {
    this.tone({ freq: 420, slideTo: 130, dur: 0.22, type: "sine", vol: 0.14 });
    this.burst(0.18, 0.06, "bandpass", 900, 1.2);
  }

  destroy() {
    this.running = false;
    try {
      this.engine?.stop();
      this.rivalVoice?.stop();
      for (const n of [this.skid?.lfo, this.nitro?.whistle]) {
        try {
          n?.stop();
        } catch {
          /* ignore */
        }
      }
      if (!this.injected) void (this.ctx as AudioContext | undefined)?.close();
    } catch {
      /* ignore */
    }
    this.ctx = null;
    this.master = null;
  }
}
