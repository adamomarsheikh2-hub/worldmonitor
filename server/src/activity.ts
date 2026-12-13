// Background-job scheduling helpers.
//
// The app runs always-on (Railway sleep mode is off), so background jobs —
// news, threat sweep, Telegram, markets, map layers, AI briefs — run on their
// schedules whether or not anyone is on the site. These helpers used to pause
// jobs after 8 idle minutes so Railway could sleep the app; that gate has been
// removed. The API is kept so callers stay unchanged.

/** Never idle: jobs always run. */
export const idle = (): boolean => false;

/** setInterval for a background job. */
export function whileActive(fn: () => unknown, ms: number): ReturnType<typeof setInterval> {
  return setInterval(fn, ms);
}

/** Formerly ran when a visitor arrived after an idle spell; jobs never pause now. */
export function onWake(_fn: () => void): void {
  /* no-op */
}
