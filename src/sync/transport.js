// Limit network reads, including migration checks, without delaying cache hits.
export function waitFor(ms, signal) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener("abort", abort, { once: true });
  });
}
export const temporary = (e) =>
  e.network === true ||
  e.name === "TimeoutError" ||
  [408, 429, 500, 502, 503, 504].includes(e.status);
export function transport(gitee, task) {
  const mode = task.transport || "auto";
  let [limit, gap] =
    mode === "compatible"
      ? [1, 500]
      : mode === "stable"
        ? [1, 300]
        : mode === "fast"
          ? gitee
            ? [3, 80]
            : [6, 0]
          : gitee
            ? [2, 80]
            : [4, 0];
  const ceiling =
    mode === "compatible"
      ? 1
      : mode === "stable"
        ? 2
        : mode === "fast"
          ? gitee
            ? 5
            : 10
          : gitee
            ? 4
            : 8;
  const baseGap = gap;
  let streak = 0,
    next = 0;
  async function pace() {
    task.signal?.throwIfAborted();
    const now = Date.now(),
      start = Math.max(now, next);
    next = start + gap;
    if (start > now) await waitFor(start - now, task.signal);
  }
  async function read(file, primary, alternate) {
    for (let attempt = 0; ; attempt++) {
      task.signal?.throwIfAborted();
      try {
        if (attempt === 2 && alternate) {
          try {
            const blob = await alternate();
            if (blob) {
              if (task.stats) task.stats.blobs = (task.stats.blobs || 0) + 1;
              return blob;
            }
          } catch (e) {
            task.signal?.throwIfAborted();
            if (!temporary(e) && ![404, 405, 422].includes(e.status)) throw e;
            if (temporary(e)) throw e;
          }
        }
        const start = performance.now();
        const result = await primary();
        const elapsed = performance.now() - start;
        if (elapsed > 4000) {
          limit = Math.max(1, limit - 1);
          streak = 0;
        } else if (++streak >= Math.max(4, limit)) {
          limit = Math.min(
            ceiling,
            limit + (!gitee && elapsed < 1000 && limit >= 4 ? 2 : 1),
          );
          gap = Math.max(baseGap, Math.floor(gap / 2));
          streak = 0;
        }
        return result;
      } catch (e) {
        task.signal?.throwIfAborted();
        if (
          (!temporary(e) && !(e.status === 403 && e.retryAfter)) ||
          attempt >= 3 ||
          e.retryAfter > 30000
        )
          throw e;
        streak = 0;
        limit = 1;
        gap = Math.max(gap, gitee ? 400 : 200);
        const delay = Math.max(1000 * 2 ** attempt, e.retryAfter || 0);
        next = Math.max(next, Date.now() + delay);
        if (task.stats) task.stats.retries = (task.stats.retries || 0) + 1;
        task.report?.(
          "已降为单路读取 · " +
            delay / 1000 +
            " 秒后第 " +
            (attempt + 1) +
            "/3 次重试 · " +
            file,
        );
        await waitFor(delay, task.signal);
      }
    }
  }
  return { parallel: () => limit, pace, read };
}

// Stop dispatching on failure and drain active jobs before releasing the sync lock.
export async function pool(items, limit, run, signal, stats) {
  let cursor = 0,
    failure;
  const active = new Set();
  while (cursor < items.length || active.size) {
    while (
      !failure &&
      !signal?.aborted &&
      cursor < items.length &&
      active.size < limit()
    ) {
      const item = items[cursor++];
      const job = Promise.resolve()
        .then(() => run(item))
        .catch((e) => {
          failure ??= e;
        })
        .finally(() => active.delete(job));
      active.add(job);
      if (stats) stats.parallel = Math.max(stats.parallel || 0, active.size);
    }
    if (active.size) await Promise.race(active);
    else break;
  }
  signal?.throwIfAborted();
  if (failure) throw failure;
}

// Bound the live data to the current and next windows, including on cancellation.
export async function pipeline(items, width, prepare, send, signal) {
  const load = (i) =>
    Promise.resolve()
      .then(() => {
        signal?.throwIfAborted();
        return prepare(items.slice(i, i + width));
      })
      .then(
        (value) => ({ value }),
        (error) => ({ error }),
      );
  if (!items.length) return;
  let next = load(0);
  for (let i = 0; i < items.length; i += width) {
    const { value, error } = await next;
    if (error) throw error;
    signal?.throwIfAborted();
    next = i + width < items.length ? load(i + width) : null;
    await send(value);
  }
}
