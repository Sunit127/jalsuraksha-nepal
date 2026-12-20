"use client";

/**
 * Alarm siren for citizen alerts. The sound is synthesised once into a WAV
 * file and played by a looping <audio> element: media playback is not muted
 * by the iPhone silent switch (Web Audio is), keeps playing in a background
 * tab, and is driven into soft clipping for maximum loudness.
 *
 * Browsers only allow sound after the person has tapped the page, so
 * unlockAlarmSound() must run inside a tap/key handler. Once unlocked, the
 * siren can start on its own later, including in a background tab and (on
 * Android) with the screen locked.
 */
const RATE = 22_050;
const LOOP_S = 1.5;

type Kind = "urgent" | "normal";
let audio: HTMLAudioElement | null = null;
let ringing: Kind | null = null;
let unlocked = false;

/** One loop: rising yelps (urgent) or sharp beeps (normal), loud and harsh. */
function synth(kind: Kind): Float32Array {
  const out = new Float32Array(Math.round(RATE * LOOP_S));
  const steps =
    kind === "urgent"
      ? [0, 0.5, 1.0].map((at) => ({ at, len: 0.46, from: 650, to: 1700 }))
      : [0, 0.25, 0.5, 0.75].map((at) => ({ at, len: 0.18, from: 1250, to: 1250 }));
  for (const { at, len, from, to } of steps) {
    const start = Math.round(at * RATE);
    const n = Math.round(len * RATE);
    let phase = 0;
    for (let i = 0; i < n && start + i < out.length; i++) {
      const t = i / n;
      const freq = from * Math.pow(to / from, t);
      phase = (phase + freq / RATE) % 1;
      const saw = 2 * phase - 1;
      const square = phase < 0.5 ? 1 : -1;
      // 5 ms fade in/out avoids clicks; everything else is full level.
      const edge = Math.min(1, i / (0.005 * RATE), (n - i) / (0.005 * RATE));
      out[start + i] = 0.5 * saw + 0.5 * square;
      out[start + i] *= edge;
    }
  }
  // Drive into soft clipping, then normalise with headroom for resampling.
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.tanh(3 * out[i]);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] = (out[i] / peak) * 0.85;
  return out;
}

function wavUrl(samples: Float32Array): string {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

const sources: Partial<Record<Kind | "silent", string>> = {};

function source(kind: Kind | "silent"): string {
  // 0.25 s of silence: used to unlock playback without an audible blip
  // (iOS ignores `muted` and `volume` on media elements).
  return (sources[kind] ??= wavUrl(kind === "silent" ? new Float32Array(Math.round(RATE / 4)) : synth(kind)));
}

/**
 * One shared <audio> element. iOS unlocks each media element separately, so
 * the element unlocked by a tap is the one that must later play the siren;
 * switching its source keeps that permission.
 */
function element(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!audio) {
    audio = new Audio();
    audio.preload = "auto";
    audio.setAttribute("playsinline", "");
    audio.setAttribute("x-webkit-airplay", "deny");
  }
  return audio;
}

/** Media session, so iOS treats the siren as playback (ignores silent switch). */
function preferPlayback() {
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
  } catch {
    // Not supported: the <audio> element is already media playback.
  }
}

export type AlarmInfo = {
  title: string;
  body?: string;
  /** The person silenced the siren from the lock screen / notification shade. */
  onSilenced?: () => void;
};

/**
 * Shows the alert on the lock screen's media controls (Android, iOS, desktop)
 * while the siren plays, with a pause button that silences it.
 */
function showOnLockScreen(info: AlarmInfo | undefined) {
  const ms = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;
  if (!ms) return;
  try {
    if (info && typeof MediaMetadata !== "undefined") {
      ms.metadata = new MediaMetadata({
        title: info.title,
        artist: "JalSuraksha flood alert",
        album: info.body?.slice(0, 120) ?? "",
        artwork: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      });
    }
    const silence = () => {
      const cb = info?.onSilenced;
      stopAlarm();
      cb?.();
    };
    ms.setActionHandler("pause", silence);
    ms.setActionHandler("stop", silence);
    ms.playbackState = "playing";
  } catch {
    // Media Session is best-effort.
  }
}

function clearLockScreen() {
  const ms = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;
  if (!ms) return;
  try {
    ms.metadata = null;
    ms.setActionHandler("pause", null);
    ms.setActionHandler("stop", null);
    ms.playbackState = "none";
  } catch {
    // Best-effort.
  }
}

/**
 * Call inside a tap/key handler. Plays a moment of silence so the browser
 * lets the siren start later (e.g. when an alert arrives) without a tap.
 */
export function unlockAlarmSound(): Promise<boolean> {
  if (unlocked) return Promise.resolve(true);
  if (ringing) return Promise.resolve(false);
  const a = element();
  if (!a) return Promise.resolve(false);
  preferPlayback();
  a.loop = false;
  a.src = source("silent");
  return a.play().then(
    () => {
      unlocked = true;
      if (!ringing) a.pause();
      return true;
    },
    // Blocked (no gesture yet) or replaced by the siren: try on the next tap.
    () => false,
  );
}

/**
 * Checks without a tap whether this browser already allows sound (installed
 * apps on Android, sites the person often plays media on, desktop browsers
 * with autoplay allowed). If so the siren needs no confirmation at all.
 */
export function probeAlarmSound(): Promise<boolean> {
  return unlockAlarmSound();
}

export function alarmSoundUnlocked(): boolean {
  return unlocked;
}

/** True while the siren is actually audible (not blocked or paused by the system). */
export function alarmPlaying(): boolean {
  return ringing !== null && audio !== null && !audio.paused;
}

/**
 * Starts (or resumes) the looping siren. Safe to call repeatedly: it is a
 * no-op while already playing. Resolves false when the browser blocked it.
 */
export function startAlarm(urgent: boolean, info?: AlarmInfo): Promise<boolean> {
  const kind: Kind = urgent ? "urgent" : "normal";
  const a = element();
  if (!a) return Promise.resolve(false);
  preferPlayback();
  const url = source(kind);
  if (ringing === kind && a.src === url && !a.paused) return Promise.resolve(true);
  ringing = kind;
  if (a.src !== url) a.src = url;
  a.loop = true;
  a.muted = false;
  a.volume = 1;
  showOnLockScreen(info);
  return a.play().then(
    () => {
      unlocked = true;
      // Stopped while play() was pending.
      if (ringing !== kind) a.pause();
      return ringing === kind;
    },
    () => false,
  );
}

export function stopAlarm() {
  ringing = null;
  if (audio) {
    audio.pause();
    audio.loop = false;
    try {
      audio.currentTime = 0;
    } catch {
      // Not seekable yet.
    }
  }
  clearLockScreen();
}
