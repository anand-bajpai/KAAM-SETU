import { useEffect, useRef, useState } from "react";
import { FiZap, FiCheck, FiX, FiMapPin } from "react-icons/fi";
import {
  QUICK_RING_SECONDS,
  QUICK_VIBRATE_PATTERN,
  QUICK_VIBRATE_REPEAT_MS,
  categoryLabel,
  ringSecondsLeft,
} from "./quickJob";

/**
 * Full-screen ring for an incoming quick job. It rings and vibrates for one
 * minute. Accept or Decline acts on the job, and when the minute runs out the
 * alert closes but the job stays open in the Quick jobs list until its deadline.
 *
 * Sound and vibration depend on the device and browser. Some browsers block
 * audio until the page has been tapped, and iOS Safari does not vibrate at all.
 * The visual alert always shows.
 */
function QuickJobAlert({ job, onAccept, onDecline, onDismiss }) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dismissRef = useRef(onDismiss);
  const timedOutRef = useRef(false);

  const left = ringSecondsLeft(job.receivedAt, now);

  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  // Clock for the countdown.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  // Close once the ring window ends.
  useEffect(() => {
    if (left === 0 && !timedOutRef.current) {
      timedOutRef.current = true;
      dismissRef.current?.();
    }
  }, [left]);

  // Vibration and a repeating two-tone chime, both stopped when the alert closes.
  useEffect(() => {
    const buzz = () => {
      try {
        navigator.vibrate?.(QUICK_VIBRATE_PATTERN);
      } catch {
        /* vibration not supported */
      }
    };
    buzz();
    const buzzId = setInterval(buzz, QUICK_VIBRATE_REPEAT_MS);

    let ctx = null;
    let chimeId = null;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
        const chime = () => {
          if (ctx.state === "suspended") ctx.resume?.();
          [0, 0.35].forEach((offset, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.value = i === 0 ? 880 : 1100;
            osc.connect(gain);
            gain.connect(ctx.destination);
            const start = ctx.currentTime + offset;
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
            osc.start(start);
            osc.stop(start + 0.3);
          });
        };
        chime();
        chimeId = setInterval(chime, 1500);
      }
    } catch {
      /* audio blocked or unavailable: the visual alert still shows */
    }

    return () => {
      clearInterval(buzzId);
      if (chimeId) clearInterval(chimeId);
      try {
        navigator.vibrate?.(0);
      } catch {
        /* ignore */
      }
      ctx?.close?.()?.catch?.(() => {});
    };
  }, []);

  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action(job.bookingId);
    } catch (err) {
      setError(err?.response?.data?.message || "Something went wrong. Please try again.");
      setBusy(false);
    }
  };

  const progress = left / QUICK_RING_SECONDS;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="quick-job-title"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-between bg-navy-900/95 px-6 py-10 text-white backdrop-blur-sm"
    >
      <div className="text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-300">Quick job</p>
        <h2 id="quick-job-title" className="mt-2 font-display text-2xl font-extrabold">
          {categoryLabel(job.category)} in {job.city}
        </h2>
        {job.description && <p className="mx-auto mt-3 max-w-xs text-sm text-navy-100">“{job.description}”</p>}
        <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-navy-200">
          <FiMapPin aria-hidden="true" /> Full address is shared after you accept
        </p>
      </div>

      <div className="relative flex h-44 w-44 items-center justify-center" aria-live="polite">
        <span className="absolute inset-0 animate-ping rounded-full bg-orange-500/30" aria-hidden="true" />
        <span className="absolute inset-4 animate-pulse rounded-full bg-orange-500/20" aria-hidden="true" />
        <div className="relative flex h-32 w-32 flex-col items-center justify-center rounded-full bg-orange-500 shadow-glow">
          <FiZap className="h-8 w-8" aria-hidden="true" />
          <span className="mt-1 font-display text-2xl font-extrabold tabular-nums">{left}s</span>
        </div>
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="48" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="2" />
          <circle
            cx="50"
            cy="50"
            r="48"
            fill="none"
            stroke="#34d399"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={`${Math.max(0, progress) * 301.6} 301.6`}
          />
        </svg>
      </div>

      <div className="w-full max-w-sm">
        {error && (
          <p role="alert" className="mb-3 rounded-xl bg-red-500/20 p-3 text-center text-sm text-red-100">
            {error}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => run(onDecline)}
            className="flex items-center justify-center gap-2 rounded-2xl border border-red-300/60 py-4 font-display font-semibold text-red-100 disabled:opacity-50"
          >
            <FiX aria-hidden="true" /> Decline
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(onAccept)}
            autoFocus
            className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-4 font-display font-semibold text-white shadow-lg disabled:opacity-50"
          >
            <FiCheck aria-hidden="true" /> Accept
          </button>
        </div>
        <p className="mt-4 text-center text-xs text-navy-200">
          If you don&apos;t respond, it stays in Quick jobs until the customer&apos;s deadline.
        </p>
      </div>
    </div>
  );
}

export default QuickJobAlert;
