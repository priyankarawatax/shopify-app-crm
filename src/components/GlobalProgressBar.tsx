import { useEffect, useRef, useState } from 'react';
import { subscribeToApiActivity } from '../lib/api';

export function GlobalProgressBar() {
  const [activeRequests, setActiveRequests] = useState(0);
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => subscribeToApiActivity(setActiveRequests), []);

  useEffect(() => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }

    if (activeRequests > 0) {
      setVisible(true);
      setProgress((current) => (current > 0 && current < 90 ? current : 12));
      const timer = window.setInterval(() => {
        setProgress((current) => Math.min(90, current + Math.max(1, (90 - current) * 0.12)));
      }, 220);
      return () => window.clearInterval(timer);
    }

    if (visible) {
      setProgress(100);
      hideTimer.current = window.setTimeout(() => {
        setVisible(false);
        setProgress(0);
        hideTimer.current = null;
      }, 250);
    }

    return undefined;
  }, [activeRequests, visible]);

  useEffect(() => () => {
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
  }, []);

  if (!visible) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-1 bg-indigo-100/70" role="progressbar" aria-label="Loading page data" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
      <div className="h-full bg-gradient-to-r from-brand-500 via-indigo-400 to-emerald-400 shadow-[0_0_10px_rgba(99,102,241,0.7)] transition-[width] duration-200 ease-out" style={{ width: `${progress}%` }} />
    </div>
  );
}
