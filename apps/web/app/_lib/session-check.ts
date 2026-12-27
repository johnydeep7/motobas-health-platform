/**
 * The session check every staff door runs before it draws anything, and the deadline it runs under.
 *
 * The doors show «لحظة، بنشوف لو إنت داخل بالفعل...» while they ask the API whether this browser already holds a
 * session. That question is one request, and a request can hang: a proxy that swallows it, a phone that lost its
 * network without closing the socket, a page restored from the back/forward cache with its fetch dead. Waiting for it
 * with no limit leaves a person on «لحظة…» for ever, with no way in — the door has to open anyway.
 *
 * So the deadline is not a timeout in the sense of giving up on the session: it only ends the *waiting*. Eight seconds
 * is longer than the answer ever takes (measured at 0.5–1.7s against the free host) and short enough that nobody
 * refreshes first. A late answer still counts — a slow session is a session — and it lands on the screen it belongs on.
 */
export const SESSION_CHECK_MS = 8_000;

export type SessionCheckOptions<T> = {
  /** The API answered, or the request failed. A late answer still arrives after the deadline. */
  onAnswer?: (value: T) => void;
  /** The deadline passed with no answer: open the door and let the person in by hand. */
  onDeadline?: () => void;
  /** Nothing more is owed to this check. Runs once per path and is safe to call more than once. */
  onSettled?: () => void;
  ms?: number;
};

/**
 * Run one session check under the deadline. Returns a cancel function for the effect's cleanup, which also stops a
 * deadline from firing after the page has gone.
 */
export function checkSession<T>(
  work: Promise<T>,
  { onAnswer, onDeadline, onSettled, ms = SESSION_CHECK_MS }: SessionCheckOptions<T>,
): () => void {
  let cancelled = false;
  let answered = false;
  // The timer is read inside `settle`, which only ever runs after this line: `work` settles in a microtask, and the
  // deadline itself is this timer. Declaring it first would mean writing it twice for no reason.
  const settle = (value: T | null, failed: boolean) => {
    if (cancelled || answered) return;
    answered = true;
    clearTimeout(timer);
    // A handler that throws must not leave `checking` true for ever: it is inside this try for the same reason the
    // deadline exists.
    try {
      if (!failed && value !== null) onAnswer?.(value);
    } finally {
      onSettled?.();
    }
  };
  const timer = setTimeout(() => {
    if (cancelled) return;
    onDeadline?.();
    onSettled?.();
  }, ms);
  work.then(
    (value) => settle(value, false),
    () => settle(null, true),
  );
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}
