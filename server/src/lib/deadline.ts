// A hard time limit for background work. fetch() has its own abort timer, but on
// the live server some downloads never settled even so (2026-12-16): each one kept
// a Google News slot or a job's "already running" flag, until news intake and the
// country pages stood still. This settles whatever the wrapped promise does; the
// abandoned work is ignored if it finishes later.
export class DeadlineError extends Error {}

export function withDeadline<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DeadlineError(`${label}: no result after ${Math.round(ms / 1000)} s`)), ms);
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}
