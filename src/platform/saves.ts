import type { CloudDoc, KeyValueStore } from './types';

/**
 * Where saves live. Every save goes to this device straight away and, where the host offers one
 * (the Claude artifact database today), to a copy in the player's account about once a minute and
 * whenever the game is hidden. Browser storage alone is not enough: some views drop it (the Claude
 * phone app lost a player's save this way).
 *
 * Rules that keep a save from being lost:
 * - The cloud copy is read, as the store confirms it (never a cached copy), before anything is
 *   written to it, so a stand-in new game started while the cloud was out of reach can never
 *   overwrite it. If the cloud answers late with a better save, the game is told (onLateSave) and
 *   switches to it. However long the answer takes: there is no point after which the cloud is
 *   given up on for the session.
 * - The game may be open in several tabs or on several devices at once, all writing the same cloud
 *   document (last writer wins). The cloud is followed live: when another copy saves more progress,
 *   or replaces the save on purpose, this one switches to it instead of writing over it.
 * - The game starts from the save with the most progress, this device's or the cloud's, not the
 *   newest: a new game started while the real save was out of reach is newer but must not win.
 * - The one exception is a deliberate replacement (reset, import, restoring a backup). It starts a
 *   new generation (resetAt), recorded on this device and in the cloud with every save written
 *   after it; saves from an older generation no longer count. Generations don't depend on device
 *   clocks agreeing.
 * - A save with more progress than the one the game starts from or replaces it with (a reset, an
 *   import, another device) is kept as a backup, on this device and in the cloud, which the player
 *   can restore. So is the save a deliberate replacement replaced, whatever its progress (a second
 *   slot): after founding a new company the one sold has more progress, and restoring it must not
 *   leave the new company stored nowhere.
 * - The game may also be open in two tabs on one device, which share its storage: before writing
 *   there, a tab checks it. A save from a newer generation, or with more progress, written by another
 *   tab wins: this tab switches to it.
 * - A save that fails to load is kept aside instead of being overwritten, and a save this version
 *   can't read is not written over at all (hold).
 *
 * This file knows only the few fields it compares saves by (savedAt, lifetime, release), not the
 * rest of the format.
 */

export interface SaveMeta {
  savedAt: number;
  /** Lines written in all, as a number (at most Number.MAX_VALUE: the save's own string can go far past it). */
  lifetime: number;
  release: number;
  /** log10 of lifetime, read from the save's string, so saves past 1e308 still compare (-Infinity for none). */
  mag: number;
}

export interface Candidate {
  text: string;
  source: 'device' | 'cloud';
  meta: SaveMeta;
  /** The generation (deliberate replacement) this save belongs to; see resetAt. */
  gen: number;
}

export type CloudState = 'off' | 'connecting' | 'synced' | 'saving' | 'error';

export interface SaveStatus {
  /** This device's storage works. */
  device: boolean;
  cloud: CloudState;
  /** When the cloud last confirmed a save (ms), if this session wrote or read one. */
  cloudSavedAt: number | null;
  /** Nothing is being saved: this version could not read the player's save (see hold). */
  held: boolean;
}

export interface Backup {
  text: string;
  meta: SaveMeta;
}

/** Which backup: the one with the most progress, or the save a deliberate replacement replaced last. */
export type BackupKind = 'best' | 'recent';

export interface SaveStoreOptions {
  key: string;
  /** How long to wait for the cloud before starting from this device's save. */
  waitMs: number;
  /** Minimum time between routine cloud writes. */
  cloudEveryMs: number;
  /** Routine cloud writes only happen while the game is on screen. */
  visible: () => boolean;
  /**
   * How long to wait for the cloud before starting when this device keeps nothing: the cloud is then the
   * only save there is, and starting a stand-in game would mean reloading into the real one later.
   */
  noStorageWaitMs?: number;
  /** How long a reset, import or restore waits for the cloud's first answer before going ahead. */
  replaceWaitMs?: number;
  /** True for a save written by a newer version than this one: it is never written over (see hold). */
  isNewer?: (text: string) => boolean;
}

/** Why the game must switch saves (see onLateSave). 'tab': another tab on this device saved more progress. */
export type SwitchReason = 'progress' | 'replaced' | 'tab';

/** The cloud document: the save as a string (so its shape and depth never matter to the store). */
interface CloudBody {
  save: string;
  savedAt: number;
  lifetime: number;
  release: number;
  prev?: string;
  /** The save a deliberate replacement replaced last, when it isn't `prev`. */
  recent?: string;
  /** The generation `save` belongs to: when the player last deliberately replaced their save. */
  resetAt?: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** log10 of a number written as a string ("123", "1.5e+309"), past what a JS number holds. -Infinity for 0 or junk. */
export function magnitude(raw: unknown): number {
  const m = /^\s*(\d+(?:\.\d*)?|\.\d+)(?:e([+-]?\d+))?\s*$/i.exec(String(raw ?? ''));
  if (!m) return -Infinity;
  const mantissa = parseFloat(m[1]!);
  return mantissa > 0 ? Math.log10(mantissa) + (m[2] ? parseInt(m[2], 10) : 0) : -Infinity;
}

/** Reads the fields saves are compared by. Null for anything that isn't a save. */
export function metaOf(text: string | null | undefined): SaveMeta | null {
  if (!text) return null;
  try {
    const d = JSON.parse(text) as Record<string, unknown> | null;
    if (!d || typeof d !== 'object') return null;
    const lifetime = Math.min(Number.MAX_VALUE, parseFloat(String(d.lifetime)) || 0);
    return { savedAt: Number(d.savedAt) || 0, lifetime, release: Number(d.release) || 1, mag: magnitude(d.lifetime) };
  } catch {
    return null;
  }
}

/** Above 0 when a has more progress than b, below 0 when less, 0 when the same. Exact below 1e308, by magnitude past it. */
export function compareProgress(a: SaveMeta, b: SaveMeta): number {
  if (a.lifetime < Number.MAX_VALUE || b.lifetime < Number.MAX_VALUE) return a.lifetime - b.lifetime;
  return a.mag === b.mag ? 0 : a.mag > b.mag ? 1 : -1;
}

/** a has more progress than b (b missing counts as none). */
const ahead = (a: SaveMeta, b: SaveMeta | null | undefined): boolean => (b ? compareProgress(a, b) > 0 : a.lifetime > 0 || a.mag > -Infinity);

function asBody(data: Record<string, unknown> | null): CloudBody | null {
  if (!data || typeof data.save !== 'string') return null;
  return {
    save: data.save,
    savedAt: Number(data.savedAt) || 0,
    lifetime: Number(data.lifetime) || 0,
    release: Number(data.release) || 1,
    ...(typeof data.prev === 'string' && data.prev ? { prev: data.prev } : {}),
    ...(typeof data.recent === 'string' && data.recent ? { recent: data.recent } : {}),
    ...(Number(data.resetAt) > 0 ? { resetAt: Number(data.resetAt) } : {}),
  };
}

/**
 * Saves best first: the most progress wins (lifetime only ever grows in play), then the newest.
 * Saves from before the latest deliberate replacement (gen below resetAt) are left out.
 */
export function rank<T extends { meta: SaveMeta; gen: number }>(list: T[], resetAt: number): T[] {
  return list
    .filter((c) => c.gen >= resetAt)
    .sort((a, b) => compareProgress(b.meta, a.meta) || b.meta.savedAt - a.meta.savedAt);
}

/** Errors after which this session stops trying the cloud. */
const FATAL = new Set(['invalid_argument', 'revoked', 'not_granted', 'capability_disabled', 'capability_removed', 'quota_exceeded']);
const isFatal = (e: unknown) => typeof e === 'object' && e !== null && FATAL.has(String((e as { code?: unknown }).code));

export class SaveStore {
  private cloud: CloudDoc | null = null;
  private cloudState: CloudState = 'off';
  /** The cloud document as last read or written. */
  private remote: CloudBody | null = null;
  /** The cloud has been read this session, so writing to it is allowed. */
  private cloudReady = false;
  private reading: Promise<CloudBody | null> | null = null;
  private pending: string | null = null;
  private written: string | null = null;
  private writing = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastCloudWrite = 0;
  private cloudSavedAt: number | null = null;
  private device = true;
  private lastLocal: { text: string; meta: SaveMeta } | null = null;
  /** The latest generation known to this device or the cloud (0: never replaced on purpose). */
  private resetAt = 0;
  /** The generation of the save on this device. */
  private localGen = 0;
  /** Every save load() found, so one with more progress than the one started from is kept as a backup. */
  private found: string[] = [];
  /** The cloud had not answered when the game started: no cloud writes until its answer is weighed. */
  private deciding = false;
  /** The cloud's late answer, once the game must switch to it (see onLateSave). */
  private late: { text: string | null; reason: SwitchReason } | null = null;
  private lateListener: ((text: string | null, reason: SwitchReason) => void) | null = null;
  /** The save being written to the cloud right now (its echo from the store is not another copy's). */
  private inFlight: string | null = null;
  /** Set once the game is switching saves: nothing more is written. */
  private stopped = false;
  /** Set when this version could not read the player's save (see hold). */
  private held = false;
  private best: Backup | null = null;
  /** The save a deliberate replacement replaced last (see the second slot in the rules above). */
  private recent: Backup | null = null;
  /** This device's save as this session last read or wrote it: anything else found there was written by another tab. */
  private deviceText: string | null = null;
  /** Writes to this device, one at a time, so each one's check sees the last one's result. */
  private deviceChain: Promise<void> = Promise.resolve();

  constructor(
    private readonly local: KeyValueStore,
    private readonly connect: () => Promise<CloudDoc | null>,
    private readonly opts: SaveStoreOptions,
  ) {}

  private get prevKey(): string {
    return `${this.opts.key}.prev`;
  }

  private get genKey(): string {
    return `${this.opts.key}.resetAt`;
  }

  private get recentKey(): string {
    return `${this.opts.key}.recent`;
  }

  private newer(text: string | null | undefined): boolean {
    return !!text && !!this.opts.isNewer?.(text);
  }

  /** The saves to start from, best first (see rank). Waits up to waitMs for the cloud. */
  async load(): Promise<Candidate[]> {
    this.device = await this.local.probe();
    const localText = await this.local.get(this.opts.key);
    const localMeta = metaOf(localText);
    this.deviceText = localText;
    if (localText && localMeta) this.lastLocal = { text: localText, meta: localMeta };
    this.localGen = Number(await this.local.get(this.genKey)) || 0;
    this.resetAt = this.localGen;

    this.cloudState = 'connecting';
    this.reading = this.readCloud();
    const wait = this.device ? this.opts.waitMs : Math.max(this.opts.waitMs, this.opts.noStorageWaitMs ?? 40_000);
    const first = await Promise.race([this.reading, sleep(wait).then(() => 'timeout' as const)]);

    const list: Candidate[] = [];
    if (localText && localMeta) list.push({ text: localText, source: 'device', meta: localMeta, gen: this.localGen });
    if (first === 'timeout') {
      this.deciding = true;
      void this.reading.then(() => this.afterLateRead());
    } else if (first?.save) {
      const meta = metaOf(first.save) ?? { savedAt: first.savedAt, lifetime: first.lifetime, release: first.release, mag: magnitude(first.lifetime) };
      list.push({ text: first.save, source: 'cloud', meta, gen: first.resetAt ?? 0 });
    }
    this.found = list.map((c) => c.text);
    await this.refreshBackup();
    const ranked = rank(list, this.resetAt);
    // A device save that isn't even JSON goes last, so the game still keeps it aside.
    if (localText && !localMeta) ranked.push({ text: localText, source: 'device', meta: { savedAt: 0, lifetime: 0, release: 1, mag: -Infinity }, gen: this.localGen });
    return ranked;
  }

  /**
   * The first read of the cloud. A refusal ends it for the session; anything else (the store not answering, a
   * dropped connection) is tried again, more slowly each time, for as long as the session lasts.
   */
  private async readCloud(): Promise<CloudBody | null> {
    try {
      this.cloud = await this.connect();
      if (!this.cloud) {
        this.cloudState = 'off';
        return null;
      }
      let data: Record<string, unknown> | null = null;
      for (let attempt = 0; ; attempt++) {
        try {
          data = await this.cloud.get();
          break;
        } catch (e) {
          if (isFatal(e)) throw e;
          // Unreachable for now: this device saves meanwhile (a late answer is weighed by afterLateRead).
          if (attempt > 0) this.cloudState = 'error';
          await sleep(Math.min(30_000, 400 * 2 ** attempt) + Math.random() * 600);
        }
      }
      this.remote = asBody(data);
      this.resetAt = Math.max(this.resetAt, this.remote?.resetAt ?? 0);
      this.cloudReady = true;
      this.cloudState = 'synced';
      this.cloudSavedAt = this.remote?.savedAt || null;
      this.cloud.watch?.((d) => this.onRemote(asBody(d)));
      return this.remote;
    } catch {
      this.cloudState = 'error';
      return null;
    }
  }

  /**
   * The cloud answered after the game had started without it (from this device's save, or a new
   * game). Decided before anything else can run, so the game in progress can't reach the cloud first.
   */
  private async afterLateRead(): Promise<void> {
    if (!this.cloudReady || this.stopped) {
      this.deciding = false;
      return void (await this.refreshBackup());
    }
    const cloudText = this.remote?.save || null;
    if (this.newer(cloudText)) {
      // The account holds a save from a newer version: never write over it (the game says to reload).
      this.deciding = false;
      this.hold();
      return;
    }
    const cloudMeta = metaOf(cloudText);
    const here: Candidate[] = this.lastLocal ? [{ ...this.lastLocal, source: 'device', gen: this.localGen }] : [];
    const there: Candidate[] = cloudText && cloudMeta ? [{ text: cloudText, meta: cloudMeta, source: 'cloud', gen: this.remote?.resetAt ?? 0 }] : [];
    const best = rank([...here, ...there], this.resetAt)[0];
    let switchTo: string | null | undefined;
    if (best?.source === 'cloud') {
      if (cloudText !== this.lastLocal?.text) switchTo = cloudText; // the cloud's save is better
    } else if (!best && here.length > 0) switchTo = null; // the save in play was reset on another device
    if (switchTo !== undefined) {
      this.deciding = false;
      this.switchTo(switchTo, switchTo === null ? 'replaced' : 'progress');
      return;
    }
    this.deciding = false;
    await this.refreshBackup();
    this.schedule();
  }

  /**
   * The save the game started from, so a later save with less progress is caught and backed up.
   * Any other save load() found with more progress (one replaced on purpose elsewhere, or one this
   * version could not read) is kept as a backup.
   */
  started(text: string | null): void {
    const meta = metaOf(text);
    this.lastLocal = text && meta ? { text, meta } : null;
    for (const other of this.found) {
      const m = metaOf(other);
      if (other !== text && m && ahead(m, meta)) this.keepBackup(other);
    }
  }

  /** Stops all saving for this session: this version can't read the player's save and must not overwrite it. */
  hold(): void {
    this.stopped = true;
    this.held = true;
    this.pending = null;
  }

  /**
   * Called when the game must switch to the cloud's save: it answered late with a better one, another open
   * copy saved more progress ('progress'), or the save was replaced on purpose elsewhere ('replaced'; null
   * when it was reset: start a new game).
   */
  onLateSave(listener: (text: string | null, reason: SwitchReason) => void): void {
    this.lateListener = listener;
    if (this.late) listener(this.late.text, this.late.reason);
  }

  /** Stops saving and tells the game to switch to `text`. */
  private switchTo(text: string | null, reason: SwitchReason): void {
    if (this.late) return;
    this.stopped = true; // the game in progress must never reach the cloud
    this.pending = null;
    this.late = { text, reason };
    this.lateListener?.(text, reason);
  }

  /**
   * A confirmed change to the cloud document while the game runs: this game's own write coming back, or
   * another open copy's. A copy further ahead, or a deliberate replacement made elsewhere, wins: this game
   * switches to it rather than write over it. A copy behind is left to be overwritten by the next save.
   */
  private onRemote(body: CloudBody | null): void {
    if (this.deciding) return; // the first answer is still being weighed (afterLateRead)
    this.remote = body;
    if (body?.savedAt) this.cloudSavedAt = body.savedAt;
    if (this.stopped || this.held) return;
    const text = body?.save || null;
    if (text !== null && (text === this.written || text === this.inFlight)) return;
    if (this.newer(text)) return this.hold(); // another copy runs a newer version: its save must not be written over
    const gen = body?.resetAt ?? 0;
    if (gen > this.resetAt) {
      // Taken on as this device's generation too (adopt records it), so the next load doesn't switch again.
      this.resetAt = gen;
      return this.switchTo(text, 'replaced');
    }
    const meta = metaOf(text);
    if (gen === this.resetAt && text && meta && ahead(meta, this.lastLocal?.meta)) this.switchTo(text, 'progress');
  }

  /** Saves to this device now and queues the cloud copy. */
  save(text: string): void {
    if (this.stopped) return;
    const meta = metaOf(text);
    if (!meta) return;
    if (this.lastLocal && compareProgress(meta, this.lastLocal.meta) < 0) this.keepBackup(this.lastLocal.text);
    this.lastLocal = { text, meta };
    this.pending = text;
    this.deviceChain = this.deviceChain.then(() => this.writeDevice(text, meta)).catch(() => {});
    this.schedule();
  }

  /**
   * Writes a routine save to this device, unless another tab open on it has written something that wins there: a
   * deliberate replacement (a newer generation), more progress, or a newer version's save. This tab then switches
   * to it (or holds) instead of writing over it.
   */
  private async writeDevice(text: string, meta: SaveMeta): Promise<void> {
    if (this.stopped) return;
    if (this.device) {
      const [genText, stored] = await Promise.all([this.local.get(this.genKey), this.local.get(this.opts.key)]);
      if (this.stopped) return;
      const gen = Number(genText) || 0;
      if (gen > this.resetAt) {
        this.resetAt = gen;
        return this.switchTo(stored, 'replaced');
      }
      if (stored && stored !== this.deviceText && stored !== text) {
        if (this.newer(stored)) return this.hold();
        const storedMeta = metaOf(stored);
        if (storedMeta && gen === this.resetAt && compareProgress(storedMeta, meta) > 0) return this.switchTo(stored, 'tab');
      }
    }
    await this.local.set(this.opts.key, text);
    this.deviceText = text;
    if (this.localGen !== this.resetAt) this.setLocalGen(this.resetAt);
  }

  /** Writes the latest save to the cloud now (the game was hidden, or something big happened). */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.push();
  }

  /**
   * The player replaces their save on purpose (import, restoring a backup): it becomes the save
   * everywhere, even with less progress, and saves from before it stop counting. Call before reloading.
   */
  async replace(text: string): Promise<boolean> {
    const meta = metaOf(text);
    if (!meta) return false;
    const before = { resetAt: this.resetAt, localGen: this.localGen, stopped: this.stopped, recent: this.recent };
    this.stopped = true;
    await this.deviceChain;
    await this.whenReadable(this.opts.replaceWaitMs ?? 45_000);
    if (this.lastLocal && compareProgress(meta, this.lastLocal.meta) < 0) this.keepBackup(this.lastLocal.text);
    // Whatever its progress, the save being replaced stays restorable (a founder's new company, say).
    if (this.lastLocal && this.lastLocal.text !== text) await this.keepReplaced(this.lastLocal.text);
    this.newGeneration();
    await this.local.set(this.opts.key, text);
    const onDevice = this.device && (await this.local.get(this.opts.key)) === text;
    const inCloud = await this.writeCloud(text);
    if (onDevice || inCloud) return true;
    // Kept nowhere: nothing is replaced, and this session goes on saving as before.
    this.resetAt = before.resetAt;
    this.setLocalGen(before.localGen);
    this.stopped = before.stopped;
    this.recent = before.recent;
    return false;
  }

  /** Takes the cloud's answer onto this device (see onLateSave; null starts a new game). Call before reloading. */
  async adopt(text: string | null): Promise<void> {
    this.stopped = true;
    await this.deviceChain;
    const meta = metaOf(text);
    if (this.lastLocal && (!meta || compareProgress(meta, this.lastLocal.meta) < 0)) this.keepBackup(this.lastLocal.text);
    // Replaced on purpose elsewhere: the save in play here stays restorable, whatever its progress.
    if (this.late?.reason === 'replaced' && this.lastLocal && this.lastLocal.text !== text) await this.keepReplaced(this.lastLocal.text);
    if (text) await this.local.set(this.opts.key, text);
    else await this.local.remove(this.opts.key);
    this.setLocalGen(this.resetAt);
  }

  /** Erases progress (reset). The erased save stays restorable as a backup. */
  async clear(): Promise<void> {
    this.stopped = true;
    await this.deviceChain;
    const current = this.lastLocal?.text ?? this.remote?.save ?? null;
    if (current) {
      this.keepBackup(current);
      await this.keepReplaced(current);
    }
    await this.whenReadable(this.opts.replaceWaitMs ?? 45_000);
    this.newGeneration();
    await this.local.remove(this.opts.key);
    if (this.cloud && this.cloudReady) {
      await this.idle();
      const prev = this.bestOf(this.bestOf(this.remote?.save ?? null, this.remote?.prev ?? null), current);
      const recent = current && current !== prev ? current : undefined;
      const body: CloudBody = { save: '', savedAt: Date.now(), lifetime: 0, release: 1, resetAt: this.resetAt, ...(prev ? { prev } : {}), ...(recent ? { recent } : {}) };
      try {
        await this.cloud.set(body as unknown as Record<string, unknown>);
        this.remote = body;
      } catch {
        /* the cloud keeps the old save; this device's newer generation still wins here, and is uploaded next time */
      }
    }
  }

  /** Keeps a save that failed to load, instead of letting the new game overwrite it. */
  async keepUnreadable(text: string): Promise<void> {
    await this.local.set(`${this.opts.key}.unreadable.${Date.now()}`, text);
  }

  /** The backup with the most progress, if any. */
  backup(): Backup | null {
    return this.best;
  }

  /** A backup by kind: the one with the most progress, or the save a deliberate replacement replaced last. */
  backupOf(kind: BackupKind): Backup | null {
    return kind === 'best' ? this.best : this.recent;
  }

  status(): SaveStatus {
    return { device: this.device, cloud: this.cloudState, cloudSavedAt: this.cloudSavedAt, held: this.held };
  }

  // ---------- internals ----------

  /** A deliberate replacement: a generation above every one known, whatever this device's clock says. */
  private newGeneration(): void {
    this.resetAt = Math.max(Date.now(), this.resetAt + 1);
    this.setLocalGen(this.resetAt);
  }

  private setLocalGen(gen: number): void {
    this.localGen = gen;
    void this.local.set(this.genKey, String(gen));
  }

  private keepBackup(text: string): void {
    const better = this.bestOf(text, this.best?.text ?? null);
    if (better === text) {
      void this.local.set(this.prevKey, text);
      const meta = metaOf(text);
      if (meta) this.best = { text, meta };
    }
  }

  /** Keeps the save a deliberate replacement is replacing, in the second slot (on this device; the cloud's next write takes it). */
  private async keepReplaced(text: string): Promise<void> {
    const meta = metaOf(text);
    if (!meta) return;
    this.recent = { text, meta };
    await this.local.set(this.recentKey, text);
  }

  /** Of two saves, the one with more progress. */
  private bestOf(a: string | null, b: string | null): string | null {
    const ma = metaOf(a);
    const mb = metaOf(b);
    if (!ma) return mb ? b : null;
    if (!mb) return a;
    return compareProgress(ma, mb) >= 0 ? a : b;
  }

  /** Of two saves, the one saved last. */
  private newestOf(a: string | null | undefined, b: string | null | undefined): string | null {
    const ma = metaOf(a);
    const mb = metaOf(b);
    if (!ma) return mb ? b! : null;
    if (!mb) return a!;
    return ma.savedAt >= mb.savedAt ? a! : b!;
  }

  private async refreshBackup(): Promise<void> {
    const text = this.bestOf(this.bestOf(await this.local.get(this.prevKey), this.remote?.prev ?? null), this.best?.text ?? null);
    const meta = metaOf(text);
    this.best = text && meta ? { text, meta } : null;
    const recent = this.newestOf(this.newestOf(await this.local.get(this.recentKey), this.remote?.recent), this.recent?.text);
    const recentMeta = metaOf(recent);
    this.recent = recent && recentMeta ? { text: recent, meta: recentMeta } : null;
  }

  /** Waits for the first cloud read (up to ms), so a reset or import reaches the cloud and isn't undone by its copy. */
  private async whenReadable(ms: number): Promise<void> {
    if (this.reading && !this.cloudReady && this.cloudState === 'connecting') await Promise.race([this.reading, sleep(ms)]);
  }

  private async idle(): Promise<void> {
    while (this.writing) await sleep(50);
  }

  private schedule(): void {
    if (!this.cloudReady || this.deciding || this.stopped || this.timer || this.writing) return;
    if (this.pending === null || this.pending === this.written || !this.opts.visible()) return;
    const wait = Math.max(0, this.lastCloudWrite + this.opts.cloudEveryMs - Date.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.push();
    }, wait);
  }

  private async push(): Promise<void> {
    if (this.stopped || this.deciding || this.writing || this.pending === null || this.pending === this.written) return;
    await this.writeCloud(this.pending);
    this.schedule();
  }

  /** Writes `text` as the cloud's save. False if it wasn't written. */
  private async writeCloud(text: string): Promise<boolean> {
    if (!this.cloud || !this.cloudReady) return false;
    await this.idle();
    const meta = metaOf(text);
    if (!meta) return false;
    // Another copy replaced the save on purpose since: its generation wins (onRemote switches to it).
    if ((this.remote?.resetAt ?? 0) > this.resetAt) return false;
    // The account holds a newer version's save (a copy on a newer build wrote it): never write over it.
    if (this.newer(this.remote?.save)) {
      this.hold();
      return false;
    }
    const body: CloudBody = { save: text, savedAt: meta.savedAt, lifetime: meta.lifetime, release: meta.release };
    if (this.resetAt > 0) body.resetAt = this.resetAt;
    // Keep the cloud's best older save while it still has more progress than this one.
    const prev = this.bestOf(this.remote?.save ?? null, this.remote?.prev ?? null);
    const prevMeta = metaOf(prev);
    if (prev && prevMeta && compareProgress(prevMeta, meta) > 0) body.prev = prev;
    // And the save replaced on purpose last, this device's or the cloud's, whichever was saved later.
    const recent = this.newestOf(this.recent?.text, this.remote?.recent);
    if (recent && recent !== text && recent !== body.prev) body.recent = recent;
    this.writing = true;
    this.inFlight = text;
    this.cloudState = 'saving';
    try {
      await this.cloud.set(body as unknown as Record<string, unknown>);
      this.remote = body;
      this.written = text;
      if (body.prev && this.bestOf(body.prev, this.best?.text ?? null) === body.prev) this.best = { text: body.prev, meta: metaOf(body.prev)! };
      if (body.recent && body.recent !== this.recent?.text) this.recent = { text: body.recent, meta: metaOf(body.recent)! };
      this.cloudSavedAt = Date.now();
      this.cloudState = 'synced';
      return true;
    } catch (e) {
      this.cloudState = 'error';
      if (isFatal(e)) this.cloudReady = false;
      return false;
    } finally {
      this.lastCloudWrite = Date.now();
      this.writing = false;
      this.inFlight = null;
    }
  }
}
