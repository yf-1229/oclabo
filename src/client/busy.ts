let count = 0;
const listeners = new Set<() => void>();

/** Notify only when the busy flag flips, so overlapping requests cost one update. */
function notify(wasBusy: boolean) {
  if (wasBusy === isBusy()) return;
  for (const listener of listeners) listener();
}

export function subscribeBusy(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isBusy() {
  return count > 0;
}

/** Mark a request as in flight; call the returned function when it settles. */
export function beginBusy() {
  const wasBusy = isBusy();
  count += 1;
  notify(wasBusy);
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    const wasBusy = isBusy();
    count -= 1;
    notify(wasBusy);
  };
}
