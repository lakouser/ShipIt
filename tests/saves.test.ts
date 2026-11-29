import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SaveStore } from '../src/platform/saves';
import type { CloudDoc, KeyValueStore } from '../src/platform/types';

const KEY = 'shipit.save';
const save = (savedAt: number, lifetime: number, release = 1) => JSON.stringify({ v: 2, savedAt, lifetime: String(lifetime), release });

function fakeLocal(initial: Record<string, string> = {}, works = true) {
  const map = new Map(Object.entries(initial));
  const store: KeyValueStore & { map: Map<string, string> } = {
    map,
    get: async (k) => map.get(k) ?? null,
    set: async (k, v) => void map.set(k, v),
    remove: async (k) => void map.delete(k),
    probe: async () => works,
  };
  return store;
}

function fakeCloud(initial: Record<string, unknown> | null = null, delayMs = 50) {
  const listeners: ((d: Record<string, unknown> | null) => void)[] = [];
  const cloud = {
    data: initial,
    sets: [] as Record<string, unknown>[],
    fail: null as null | { code: string },
    /** Another tab or device writes the document (last writer wins). */
    otherCopyWrites(d: Record<string, unknown>) {
      cloud.data = d;
      for (const l of listeners) l(d);
    },
    doc: {
      get: () => new Promise<Record<string, unknown> | null>((r) => setTimeout(() => r(cloud.data), delayMs)),
      set: (d: Record<string, unknown>) =>
        new Promise<void>((resolve, reject) =>
          setTimeout(() => {
            if (cloud.fail) return reject(cloud.fail);
            cloud.data = d;
            cloud.sets.push(d);
            for (const l of listeners) l(d); // the store echoes this game's own write
            resolve();
          }, 10),
        ),
      watch: (l: (d: Record<string, unknown> | null) => void) => void listeners.push(l),
    } satisfies CloudDoc,
  };
  return cloud;
}

let visible = true;
const make = (local: KeyValueStore, cloud: ReturnType<typeof fakeCloud> | null) =>
  new SaveStore(local, async () => cloud?.doc ?? null, { key: KEY, waitMs: 3000, cloudEveryMs: 60_000, visible: () => visible });

async function flush(store: SaveStore) {
  const p = store.flush();
  await vi.advanceTimersByTimeAsync(20);
  await p;
}

async function load(store: SaveStore) {
  const p = store.load();
  await vi.advanceTimersByTimeAsync(100);
  return p;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  visible = true;
});
afterEach(() => vi.useRealTimers());

describe('loading', () => {
  it('restores from the cloud when this device lost its save (the phone case)', async () => {
    const cloud = fakeCloud({ save: save(900_000, 5e9, 4), savedAt: 900_000, lifetime: 5e9, release: 4 });
    const list = await load(make(fakeLocal(), cloud));
    expect(list.map((c) => c.source)).toEqual(['cloud']);
    expect(list[0]!.meta.release).toBe(4);
  });

  it('starts from the save with the most progress, not the newest', async () => {
    const more = save(800_000, 100);
    const less = save(900_000, 50);
    let list = await load(make(fakeLocal({ [KEY]: less }), fakeCloud({ save: more })));
    expect(list.map((c) => c.source)).toEqual(['cloud', 'device']);
    list = await load(make(fakeLocal({ [KEY]: more }), fakeCloud({ save: less })));
    expect(list.map((c) => c.source)).toEqual(['device', 'cloud']);
  });

  it('never lets a new game saved while the account was out of reach outrank the account save (the update case)', async () => {
    // A new game started on this device after an update, saved a minute ago; the real save is older.
    const fresh = save(990_000, 230);
    const real = save(900_000, 5e9, 4);
    const local = fakeLocal({ [KEY]: fresh });
    const cloud = fakeCloud({ save: real, savedAt: 900_000, lifetime: 5e9, release: 4 });
    const store = make(local, cloud);
    const list = await load(store);
    expect(list[0]!.text).toBe(real);
    store.started(real);
    store.save(save(1_001_000, 5e9 + 10, 4));
    await flush(store);
    expect(cloud.data!.lifetime).toBe(5e9 + 10);
  });

  it('works with no cloud at all (other hosts)', async () => {
    const store = make(fakeLocal({ [KEY]: save(1, 10) }), null);
    const list = await load(store);
    expect(list.map((c) => c.source)).toEqual(['device']);
    expect(store.status()).toMatchObject({ device: true, cloud: 'off' });
  });

  it('reports a device that keeps nothing', async () => {
    const store = make(fakeLocal({}, false), null);
    await load(store);
    expect(store.status()).toMatchObject({ device: false, cloud: 'off' });
  });
});

describe('a slow cloud', () => {
  it('never lets the stand-in game overwrite the cloud, and switches to the newer cloud save', async () => {
    const cloud = fakeCloud({ save: save(900_000, 5e9, 4) }, 8000);
    const store = make(fakeLocal(), cloud);
    const late = vi.fn();
    store.onLateSave(late);
    const p = store.load();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await p).toEqual([]); // started a new game
    store.save(save(1_003_000, 10));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(late).toHaveBeenCalledWith(save(900_000, 5e9, 4), 'progress');
    store.save(save(1_013_000, 20));
    await flush(store);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(cloud.sets).toEqual([]);
  });

  it('uploads this device once the cloud turns out to be older', async () => {
    const cloud = fakeCloud({ save: save(500_000, 10) }, 8000);
    const store = make(fakeLocal({ [KEY]: save(900_000, 99) }), cloud);
    const late = vi.fn();
    store.onLateSave(late);
    const p = store.load();
    await vi.advanceTimersByTimeAsync(3000);
    await p;
    store.save(save(1_003_000, 120));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(late).not.toHaveBeenCalled();
    expect(cloud.sets.map((d) => d.lifetime)).toEqual([120]);
  });
});

describe('writing', () => {
  it('writes to this device every time but to the cloud at most once a minute, and flushes on demand', async () => {
    const local = fakeLocal();
    const cloud = fakeCloud(null);
    const store = make(local, cloud);
    await load(store);
    for (let i = 1; i <= 6; i++) {
      store.save(save(1_000_000 + i * 5000, i));
      await vi.advanceTimersByTimeAsync(5000);
    }
    expect(local.map.get(KEY)).toBe(save(1_030_000, 6));
    expect(cloud.sets.length).toBe(1);
    store.save(save(1_040_000, 7));
    await flush(store);
    expect(cloud.sets.at(-1)!.lifetime).toBe(7);
    await flush(store); // unchanged: no write
    expect(cloud.sets.length).toBe(2);
  });

  it('skips routine cloud writes while hidden', async () => {
    const cloud = fakeCloud(null);
    const store = make(fakeLocal(), cloud);
    await load(store);
    visible = false;
    store.save(save(1_001_000, 1));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(cloud.sets.length).toBe(0);
  });

  it('stops using the cloud after a refusal and says so', async () => {
    const cloud = fakeCloud(null);
    const store = make(fakeLocal(), cloud);
    await load(store);
    cloud.fail = { code: 'revoked' };
    store.save(save(1_001_000, 1));
    await flush(store);
    expect(store.status().cloud).toBe('error');
    cloud.fail = null;
    store.save(save(1_002_000, 2));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(cloud.sets.length).toBe(0);
  });
});

describe('backups', () => {
  it('keeps the save with more progress when a smaller one replaces it, until it is overtaken', async () => {
    const big = save(900_000, 5e9, 4);
    const local = fakeLocal({ [KEY]: save(800_000, 4e9, 3) });
    const cloud = fakeCloud({ save: big });
    const store = make(local, cloud);
    await load(store);
    store.started(big);
    // the game started from the bigger cloud save; then the player imports a small one
    store.save(save(1_001_000, 100));
    await flush(store);
    expect(cloud.data!.prev).toBe(big);
    expect(local.map.get(`${KEY}.prev`)).toBe(big);
    expect(store.backup()!.meta.lifetime).toBe(5e9);
    // prev travels with later writes while it still has more progress
    store.save(save(1_070_000, 200));
    await flush(store);
    expect(cloud.data!.prev).toBe(big);
    // and is dropped once the current save overtakes it
    store.save(save(1_140_000, 6e9, 5));
    await flush(store);
    expect(cloud.data!.prev).toBeUndefined();
  });

  it('reset clears this device and the cloud but keeps the old save restorable', async () => {
    const local = fakeLocal({ [KEY]: save(900_000, 5e9, 4) });
    const cloud = fakeCloud({ save: save(900_000, 5e9, 4) });
    const store = make(local, cloud);
    await load(store);
    const p = store.clear();
    await vi.advanceTimersByTimeAsync(20);
    await p;
    expect(local.map.has(KEY)).toBe(false);
    expect(local.map.get(`${KEY}.prev`)).toBe(save(900_000, 5e9, 4));
    expect(cloud.data).toMatchObject({ save: '', prev: save(900_000, 5e9, 4) });
    // next load: nothing to start from, but the backup is offered
    const next = make(local, cloud);
    expect(await load(next)).toEqual([]);
    expect(next.backup()!.meta.release).toBe(4);
  });

  it('keeps a save that failed to load', async () => {
    const local = fakeLocal();
    const store = make(local, null);
    await store.keepUnreadable('{"v":99}');
    expect([...local.map.values()]).toContain('{"v":99}');
  });
});

describe('deliberate replacements (reset, import, restore)', () => {
  it('an import made on another device wins over this device\'s older save, which is kept as a backup', async () => {
    const big = save(800_000, 5e9, 4);
    const imported = save(900_000, 100);
    const local = fakeLocal({ [KEY]: big });
    const store = make(local, fakeCloud({ save: imported, resetAt: 900_000 }));
    const list = await load(store);
    expect(list.map((c) => c.text)).toEqual([imported]);
    store.started(imported);
    expect(store.backup()!.meta.lifetime).toBe(5e9);
  });

  it('replace starts a new generation on this device and in the cloud, keeping the old save as a backup', async () => {
    const big = save(900_000, 5e9, 4);
    const local = fakeLocal({ [KEY]: big });
    const cloud = fakeCloud({ save: big });
    const store = make(local, cloud);
    await load(store);
    store.started(big);
    const small = save(1_000_000, 100);
    const p = store.replace(small);
    await vi.advanceTimersByTimeAsync(20);
    await p;
    expect(cloud.data).toMatchObject({ save: small, prev: big });
    expect(cloud.data!.resetAt).toBeGreaterThan(0);
    expect(local.map.get(`${KEY}.resetAt`)).toBe(String(cloud.data!.resetAt));
    // another device still holding the big save now starts from the import
    const list = await load(make(fakeLocal({ [KEY]: big }), cloud));
    expect(list.map((c) => c.text)).toEqual([small]);
  });

  it('a reset on another device: this device\'s save no longer counts, but stays restorable', async () => {
    const big = save(800_000, 5e9, 4);
    const store = make(fakeLocal({ [KEY]: big }), fakeCloud({ save: '', resetAt: 900_000, prev: big }));
    expect(await load(store)).toEqual([]);
    store.started(null);
    expect(store.backup()!.meta.lifetime).toBe(5e9);
  });

  it('a device whose clock is behind keeps its own saves after a replacement', async () => {
    const imported = save(2_000_000, 100);
    const local = fakeLocal();
    const cloud = fakeCloud({ save: imported, resetAt: 2_000_000 });
    const store = make(local, cloud);
    await load(store); // this device's clock says 1,000,000: "before" the import
    store.started(imported);
    store.save(save(1_001_000, 500));
    await flush(store);
    expect(cloud.data!.resetAt).toBe(2_000_000);
    const list = await load(make(local, cloud));
    expect(list.map((c) => c.meta.lifetime)).toEqual([500, 500]);
  });

  it('a late answer saying the save was reset elsewhere starts over', async () => {
    const big = save(800_000, 5e9, 4);
    const local = fakeLocal({ [KEY]: big });
    const store = make(local, fakeCloud({ save: '', resetAt: 900_000, prev: big }, 8000));
    const late = vi.fn();
    store.onLateSave(late);
    const p = store.load();
    await vi.advanceTimersByTimeAsync(3000);
    store.started((await p)[0]!.text);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(late).toHaveBeenCalledWith(null, 'replaced');
    await store.adopt(null);
    expect(local.map.has(KEY)).toBe(false);
    expect(local.map.get(`${KEY}.prev`)).toBe(big);
  });
});

describe('a save this version cannot read', () => {
  it('hold stops every write', async () => {
    const newer = JSON.stringify({ v: 99, savedAt: 900_000, lifetime: '5e9', release: 4 });
    const local = fakeLocal({ [KEY]: newer });
    const cloud = fakeCloud({ save: newer });
    const store = make(local, cloud);
    await load(store);
    store.hold();
    store.started(null);
    store.save(save(1_001_000, 10));
    await flush(store);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(local.map.get(KEY)).toBe(newer);
    expect(cloud.sets).toEqual([]);
    expect(store.status().held).toBe(true);
  });
});

describe('the game open in several places at once', () => {
  it('switches to another copy that saved more progress instead of writing over it', async () => {
    const cloud = fakeCloud({ save: save(900_000, 100) });
    const store = make(fakeLocal(), cloud);
    const late = vi.fn();
    store.onLateSave(late);
    const list = await load(store);
    store.started(list[0]!.text);
    store.save(save(1_001_000, 120));
    await flush(store);
    expect(late).not.toHaveBeenCalled(); // its own write coming back is not another copy's
    const ahead = save(1_002_000, 1e7, 2);
    cloud.otherCopyWrites({ save: ahead, savedAt: 1_002_000, lifetime: 1e7, release: 2 });
    expect(late).toHaveBeenCalledWith(ahead, 'progress');
    store.save(save(1_003_000, 130));
    await flush(store);
    expect(cloud.data).toMatchObject({ save: ahead }); // never overwritten
  });

  it('writes over a copy that is behind, at the next save', async () => {
    const cloud = fakeCloud({ save: save(900_000, 100) });
    const store = make(fakeLocal(), cloud);
    const late = vi.fn();
    store.onLateSave(late);
    const list = await load(store);
    store.started(list[0]!.text);
    store.save(save(1_001_000, 5000));
    await flush(store);
    cloud.otherCopyWrites({ save: save(1_002_000, 300), savedAt: 1_002_000, lifetime: 300, release: 1 });
    expect(late).not.toHaveBeenCalled();
    store.save(save(1_003_000, 5100));
    await flush(store);
    expect(cloud.data).toMatchObject({ lifetime: 5100 });
  });

  it('follows a save replaced on purpose in another copy, and never writes its older generation over it', async () => {
    const cloud = fakeCloud({ save: save(900_000, 100) });
    const store = make(fakeLocal(), cloud);
    const late = vi.fn();
    store.onLateSave(late);
    const list = await load(store);
    store.started(list[0]!.text);
    const imported = save(1_002_000, 50, 1);
    cloud.otherCopyWrites({ save: imported, savedAt: 1_002_000, lifetime: 50, release: 1, resetAt: 1_002_000 });
    expect(late).toHaveBeenCalledWith(imported, 'replaced');
    store.save(save(1_003_000, 5000));
    await flush(store);
    expect(cloud.data).toMatchObject({ save: imported });
  });
});

describe('replacing when nothing can keep the save', () => {
  it('reports it, replaces nothing and goes on saving as before', async () => {
    const cloud = fakeCloud({ save: save(900_000, 100) }, 600_000); // never answers in time
    const local = fakeLocal({}, false);
    local.get = async () => null; // keeps nothing
    const store = new SaveStore(local, async () => cloud.doc, { key: KEY, waitMs: 3000, noStorageWaitMs: 3000, replaceWaitMs: 5000, cloudEveryMs: 60_000, visible: () => true });
    const p = store.load();
    await vi.advanceTimersByTimeAsync(3000);
    await p;
    store.started(null);
    let kept: boolean | null = null;
    void store.replace(save(1_004_000, 1e7, 2)).then((k) => (kept = k));
    await vi.advanceTimersByTimeAsync(6000);
    expect(kept).toBe(false);
    expect(cloud.sets).toEqual([]);
    // the session saves as before: once the cloud answers (with less progress), this game's is uploaded
    store.save(save(1_010_000, 200));
    await vi.advanceTimersByTimeAsync(600_000);
    await flush(store);
    expect(cloud.data).toMatchObject({ lifetime: 200 });
    expect(cloud.data).not.toHaveProperty('resetAt');
  });
});


describe('the save a deliberate replacement replaced (the second backup)', () => {
  it('restoring a sold company keeps the new one restorable, on this device and in the cloud (v0.8.1)', async () => {
    const sold = save(800_000, 1e30, 40);
    const company2 = save(900_000, 1e12, 6);
    // founding left the sold company as the backup with the most progress
    const local = fakeLocal({ [KEY]: company2, [`${KEY}.prev`]: sold });
    const cloud = fakeCloud({ save: company2, prev: sold, resetAt: 850_000 });
    const store = make(local, cloud);
    await load(store);
    store.started(company2);
    expect(store.backup()!.text).toBe(sold);
    expect(store.backupOf('recent')).toBeNull();
    const restored = save(1_000_000, 1e30, 40);
    const p = store.replace(restored);
    await vi.advanceTimersByTimeAsync(50);
    expect(await p).toBe(true);
    expect(local.map.get(`${KEY}.recent`)).toBe(company2);
    expect(cloud.data).toMatchObject({ save: restored, recent: company2 });
    // the next load offers it back
    const next = make(local, cloud);
    await load(next);
    expect(next.backupOf('recent')!.text).toBe(company2);
  });

  it('an import or a reset keeps the save it replaced even when an older backup has more progress', async () => {
    const sold = save(800_000, 1e30, 40);
    const company2 = save(900_000, 1e12, 6);
    const local = fakeLocal({ [KEY]: company2, [`${KEY}.prev`]: sold });
    const cloud = fakeCloud({ save: company2, prev: sold });
    const store = make(local, cloud);
    await load(store);
    store.started(company2);
    const p = store.clear();
    await vi.advanceTimersByTimeAsync(50);
    await p;
    expect(cloud.data).toMatchObject({ save: '', prev: sold, recent: company2 });
    expect(local.map.get(`${KEY}.prev`)).toBe(sold);
    expect(local.map.get(`${KEY}.recent`)).toBe(company2);
  });

  it('later routine writes carry it along', async () => {
    const recent = save(800_000, 300);
    const cloud = fakeCloud({ save: save(900_000, 100), recent, resetAt: 850_000 });
    const store = make(fakeLocal(), cloud);
    const list = await load(store);
    store.started(list[0]!.text);
    store.save(save(1_001_000, 200));
    await flush(store);
    expect(cloud.data).toMatchObject({ lifetime: 200, recent });
  });

  it('a replacement made elsewhere keeps the save in play here, and takes on its generation', async () => {
    const mine = save(900_000, 1e9, 5);
    const local = fakeLocal({ [KEY]: mine });
    const cloud = fakeCloud({ save: mine });
    const store = make(local, cloud);
    const late = vi.fn();
    store.onLateSave(late);
    await load(store);
    store.started(mine);
    const imported = save(1_002_000, 50);
    cloud.otherCopyWrites({ save: imported, savedAt: 1_002_000, lifetime: 50, release: 1, resetAt: 1_002_000 });
    expect(late).toHaveBeenCalledWith(imported, 'replaced');
    await store.adopt(imported);
    expect(local.map.get(KEY)).toBe(imported);
    expect(local.map.get(`${KEY}.resetAt`)).toBe('1002000');
    expect(local.map.get(`${KEY}.recent`)).toBe(mine);
  });
});

describe('two tabs on one device', () => {
  it('a tab that is behind switches to the save another tab wrote instead of writing over it', async () => {
    const start = save(900_000, 100);
    const local = fakeLocal({ [KEY]: start });
    const store = make(local, null);
    const late = vi.fn();
    store.onLateSave(late);
    await load(store);
    store.started(start);
    const otherTab = save(1_001_000, 9000);
    local.map.set(KEY, otherTab);
    store.save(save(1_002_000, 150));
    await vi.advanceTimersByTimeAsync(10);
    expect(late).toHaveBeenCalledWith(otherTab, 'tab');
    expect(local.map.get(KEY)).toBe(otherTab);
  });

  it('a tab follows a reset or import made in another tab, and never writes its old save as the new generation', async () => {
    const start = save(900_000, 5e9, 4);
    const local = fakeLocal({ [KEY]: start });
    const store = make(local, null);
    const late = vi.fn();
    store.onLateSave(late);
    await load(store);
    store.started(start);
    // another tab imports: a new generation and a new save on this device
    const imported = save(1_001_000, 50);
    local.map.set(`${KEY}.resetAt`, '1001000');
    local.map.set(KEY, imported);
    store.save(save(1_002_000, 5.1e9, 4));
    await vi.advanceTimersByTimeAsync(10);
    expect(late).toHaveBeenCalledWith(imported, 'replaced');
    expect(local.map.get(KEY)).toBe(imported);
  });

  it("writes over its own earlier saves, and over another tab's that is behind", async () => {
    const start = save(900_000, 100);
    const local = fakeLocal({ [KEY]: start });
    const store = make(local, null);
    const late = vi.fn();
    store.onLateSave(late);
    await load(store);
    store.started(start);
    store.save(save(1_001_000, 200));
    await vi.advanceTimersByTimeAsync(10);
    local.map.set(KEY, save(1_001_500, 120)); // another tab, behind
    store.save(save(1_002_000, 300));
    await vi.advanceTimersByTimeAsync(10);
    expect(late).not.toHaveBeenCalled();
    expect(metaLife(local.map.get(KEY))).toBe(300);
  });
});

describe('saves from a newer version', () => {
  const isNewer = (t: string) => (JSON.parse(t) as { v: number }).v > 2;
  it("are never written over in the cloud, even when this device's save has more progress", async () => {
    const newer = JSON.stringify({ v: 9, savedAt: 900_000, lifetime: '4000', release: 2 });
    const local = fakeLocal({ [KEY]: save(800_000, 5000, 2) });
    const cloud = fakeCloud({ save: newer, savedAt: 900_000, lifetime: 4000, release: 2 });
    const store = new SaveStore(local, async () => cloud.doc, { key: KEY, waitMs: 3000, cloudEveryMs: 60_000, visible: () => true, isNewer });
    const list = await load(store);
    store.started(list[0]!.text);
    store.save(save(1_001_000, 5100, 2));
    await flush(store);
    expect(cloud.data).toMatchObject({ save: newer });
    expect(store.status().held).toBe(true);
  });
});

describe('progress past 1e308', () => {
  it('still ranks saves by progress', async () => {
    const big = JSON.stringify({ v: 2, savedAt: 800_000, lifetime: '1e400', release: 9 });
    const less = JSON.stringify({ v: 2, savedAt: 900_000, lifetime: '1e309', release: 9 });
    const cloud = fakeCloud({ save: big, savedAt: 800_000, lifetime: Number.MAX_VALUE, release: 9 });
    const list = await load(make(fakeLocal({ [KEY]: less }), cloud));
    expect(list.map((c) => c.source)).toEqual(['cloud', 'device']);
    expect(list[0]!.meta.mag).toBeCloseTo(400);
    expect(Number.isFinite(list[0]!.meta.lifetime)).toBe(true);
  });
});

function metaLife(text: string | undefined): number {
  return Number((JSON.parse(text!) as { lifetime: string }).lifetime);
}
