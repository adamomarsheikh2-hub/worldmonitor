// Activity gate for Railway's sleep mode. Railway sleeps a service after 10
// minutes with no outbound traffic, so background jobs (news, Telegram,
// markets, map layers, AI briefs) only run while someone has used the site in
// the last IDLE_MS. The first request after a quiet spell wakes them again.
const IDLE_MS = 8 * 60 * 1000;

let last = Date.now();
const wakers: (() => void)[] = [];

export const idle = (): boolean => Date.now() - last > IDLE_MS;

/** Record a visitor request; fires wake handlers when coming out of idle. */
export function touch(): void {
  const wasIdle = idle();
  last = Date.now();
  if (wasIdle) {
    console.log('[activity] visitor back — resuming background jobs');
    for (const w of wakers) {
      try {
        w();
      } catch (err) {
        console.error('[activity] wake handler failed', err);
      }
    }
  }
}

/** setInterval that skips ticks while the site is idle. */
export function whileActive(fn: () => unknown, ms: number): ReturnType<typeof setInterval> {
  return setInterval(() => {
    if (!idle()) fn();
  }, ms);
}

/** Run when the first visitor arrives after an idle spell. */
export function onWake(fn: () => void): void {
  wakers.push(fn);
}

let announced = false;
setInterval(() => {
  if (idle() && !announced) {
    announced = true;
    console.log('[activity] no visitors for 8 min — background jobs paused (Railway can sleep the app)');
  } else if (!idle()) announced = false;
}, 60 * 1000).unref();
