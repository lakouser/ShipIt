import type { CloudDoc } from './types';

/**
 * The Claude artifact runtime, present only when the game is served as a Claude artifact.
 * Its `db` capability gives each signed-in player a private folder (data/users/<id>/) that
 * survives cleared browser storage and follows them across devices. The artifact must declare
 * `capabilities: { db: {}, user: {} }`.
 */
interface ClaudeRuntime {
  use(name: string): Promise<unknown>;
}
interface Snapshot {
  exists: boolean;
  data(): Record<string, unknown> | undefined;
  /** fromCache: a copy kept on this device, not yet confirmed by the store (may be empty or old). */
  metadata?: { fromCache?: boolean };
}
interface DocRef {
  get(): Promise<Snapshot>;
  set(data: Record<string, unknown>): Promise<void>;
  onSnapshot?(next: (snap: Snapshot) => void, error?: (e: unknown) => void): () => void;
}
interface Db {
  doc(path: string): DocRef;
}
interface User {
  id(): Promise<string | null>;
}

/** While get() only answers from this device's cache, ask it again at these times (ms), alongside the listener. */
const GET_RETRIES = [2000, 5000, 10_000, 20_000];
/** After the live listener ends with an error, subscribe again after these waits (ms; the last repeats). */
const RESUBSCRIBE = [2000, 10_000, 30_000, 60_000];
/** Where there is no live listener, ask for the document this often (ms) once it has answered, to see other copies' saves. */
const POLL_MS = 30_000;

const bodyOf = (snap: Snapshot) => (snap.exists ? (snap.data() ?? null) : null);
const confirmed = (snap: Snapshot) => snap.metadata?.fromCache !== true;

/**
 * The document as the store holds it, followed live. A copy from this device's cache is never taken as
 * the player's save: it can be empty or old (on the first visit after an update it was empty, and the game
 * started a new one over the real save). The first read waits for the store's own answer, with no
 * deadline: where live updates aren't available the answer comes with the store's periodic refresh (about
 * 30 s), and giving up sooner left whole sessions, and the imports made in them, never reaching the
 * account. A read that fails can be asked again (get() starts over). Later answers go to watch(): this game's
 * own writes, and other open copies'. The listener is subscribed again whenever it ends with an error (the
 * store stops answering, the connection drops), and where there is none the document is asked for every
 * POLL_MS, so another copy's save is never missed for long.
 */
function liveDoc(ref: DocRef): CloudDoc {
  const watchers: ((data: Record<string, unknown> | null) => void)[] = [];
  let first: Promise<Record<string, unknown> | null> | null = null;
  let answered = false;
  let subscribed = false;
  let unsubscribe: (() => void) | null = null;
  let failures = 0;
  const deliverLater = (snap: Snapshot) => {
    if (!confirmed(snap)) return;
    failures = 0;
    const body = bodyOf(snap);
    for (const w of watchers) w(body);
  };
  const ask = (deliver: (snap: Snapshot) => void) => ref.get().then(deliver, () => {});
  /** Follows the document live; an error ends the listener, so it is subscribed again (and the document read meanwhile). */
  const follow = (deliver: (snap: Snapshot) => void, onError: (e: unknown) => void) => {
    unsubscribe?.();
    unsubscribe = ref.onSnapshot!(deliver, (e) => {
      unsubscribe = null;
      onError(e);
      if (!answered) return;
      const wait = RESUBSCRIBE[Math.min(failures++, RESUBSCRIBE.length - 1)]!;
      setTimeout(() => {
        void ask(deliverLater);
        follow(deliverLater, () => {});
      }, wait);
    });
  };
  const read = () =>
    (first ??= new Promise<Record<string, unknown> | null>((resolve, reject) => {
      const timers: ReturnType<typeof setTimeout>[] = [];
      let settled = false;
      const settle = (done: () => void) => {
        settled = true;
        timers.forEach(clearTimeout);
        done();
      };
      const deliver = (snap: Snapshot) => {
        if (!confirmed(snap)) return;
        if (settled) return deliverLater(snap);
        answered = true;
        const body = bodyOf(snap);
        settle(() => resolve(body));
        // No live updates in this runtime: get() is asked again every POLL_MS from now on.
        if (typeof ref.onSnapshot !== 'function') setInterval(() => void ask(deliverLater), POLL_MS);
      };
      const fail = (e: unknown) => {
        // A failed first read can be asked again: the next get() starts over.
        first = null;
        settle(() => reject(e));
      };
      void ask(deliver);
      if (typeof ref.onSnapshot === 'function') {
        // Subscribed for the whole session (again after an error). A terminal error before any answer fails the read.
        if (!subscribed) {
          subscribed = true;
          follow(deliver, (e) => {
            if (!settled) {
              subscribed = false;
              fail(e);
            }
          });
        }
        for (const ms of GET_RETRIES) timers.push(setTimeout(() => void (settled || ask(deliver)), ms));
      } else {
        // No live updates in this runtime: get() is all there is.
        GET_RETRIES.forEach((ms, i) =>
          timers.push(setTimeout(() => {
            if (settled) return;
            if (i < GET_RETRIES.length - 1) void ask(deliver);
            else fail({ code: 'unavailable', message: 'only a cached copy was available' });
          }, ms)),
        );
      }
    }));
  return {
    get: read,
    set: (data) => ref.set(data),
    watch: (listener) => void watchers.push(listener),
  };
}

/** The player's private save document, or null where the runtime, db or a signed-in player is missing. */
export async function connectClaudeDb(name: string): Promise<CloudDoc | null> {
  const runtime = (globalThis as { claude?: ClaudeRuntime }).claude;
  if (!runtime || typeof runtime.use !== 'function') return null;
  try {
    const [db, user] = (await Promise.all([runtime.use('db'), runtime.use('user')])) as [Db | null, User | null];
    if (!db || !user) return null;
    const id = await user.id();
    if (!id) return null;
    return liveDoc(db.doc(`data/users/${id}/${name}`));
  } catch {
    return null;
  }
}
