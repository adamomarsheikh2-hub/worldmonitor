// Makes every fetch() in the server end. On the live server (Node 22) some
// downloads never settled although their abort timer had fired, and whatever was
// waiting (a job's "already running" flag, a cached request, a country page) stood
// still for good. Here the caller's abort signal rejects the call and the body
// read directly, and a fixed cap covers callers without a timer of their own.
// Bodies read as a stream (res.body.getReader()) are not covered.
const CAP_MS = 5 * 60 * 1000;
const READS = ['text', 'json', 'arrayBuffer', 'blob'] as const;

function settle<T>(work: Promise<T>, signal: AbortSignal | null | undefined, capMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      done();
      reject(signal?.reason ?? new Error('fetch aborted'));
    };
    const timer = setTimeout(() => {
      done();
      reject(new Error(`fetch: no result after ${Math.round(capMs / 1000)} s`));
    }, capMs);
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    work.then(
      (v) => {
        done();
        resolve(v);
      },
      (e) => {
        done();
        reject(e);
      },
    );
    if (signal?.aborted) onAbort();
    else signal?.addEventListener('abort', onAbort, { once: true });
  });
}

let installed = false;
/** Call once at startup, before any job runs. */
export function installSafeFetch(capMs = CAP_MS): void {
  if (installed) return;
  installed = true;
  const real = globalThis.fetch;
  globalThis.fetch = async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const signal = init?.signal;
    const res = await settle(real(input, init), signal, capMs);
    for (const m of READS) {
      const read = res[m].bind(res) as () => Promise<unknown>;
      Object.defineProperty(res, m, { configurable: true, value: () => settle(read(), signal, capMs) });
    }
    return res;
  };
}
