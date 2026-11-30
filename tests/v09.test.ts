import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../src/core/achievements';
import { CHALLENGE, CHALLENGES, CORP, FOUNDER, FOUNDER_TREE, FOUNDER_VALUES, FUNDING, MASTERY, OSS, REP, RIVALS, TEAM, TERMS } from '../src/core/content';
import { acquirePrice, corpMultiplier, quarterSeconds } from '../src/core/corp';
import { roundMultiplier, teamSlots } from '../src/core/economy';
import {
  exitValue,
  findNode,
  founderUnlocked,
  heatOf,
  industriesOpen,
  libraryLevelFor,
  libraryStars,
  maxHeat,
  nodeCost,
  nodeStatus,
  repAvailable,
  starsForLevel,
  termsOpen,
} from '../src/core/founder';
import { challengeOpen } from '../src/core/major';
import { reviewScore } from '../src/core/market';
import { levelFor, masteryLabel, masteryNext, releasesForLevel } from '../src/core/mastery';
import { challengeReward, mods } from '../src/core/mods';
import { buildSeconds } from '../src/core/ship';
import { deserialize, serialize } from '../src/core/save';
import { newFounder, type GameState } from '../src/core/state';
import { tabState } from '../src/ui/nav';
import { testGame } from './helpers';

/** A company that owns the chart: the true ending, ready to sell. */
function atMonopoly(s: GameState, now = 1_000_000): void {
  s.round = FUNDING.maxRounds;
  s.market.startedAt = now;
  s.market.users = 1e9;
  s.corp.ipoAt = now;
  s.corp.quarter = 1;
  s.market.acquired = RIVALS.map((r) => r.id);
  s.corp.monopolyAt = now;
}

describe('term sheets', () => {
  it('add up to the heat of a company, and only the tougher ones need the tree', () => {
    const t = testGame((s) => atMonopoly(s));
    const s = t.state;
    expect(heatOf(['strict', 'down'])).toBe(3);
    expect(termsOpen(s).every((x) => !x.tough)).toBe(true);
    expect(maxHeat(s)).toBe(TERMS.filter((x) => !x.tough).reduce((n, x) => n + x.heat, 0));
    // A tough term can't be signed before the node is bought.
    expect(t.game.foundStartup('hacker', 'devtools', { terms: ['nodot'] })).toBe(false);
    s.founder.tree.terms = 1;
    expect(termsOpen(s).length).toBe(TERMS.length);
    expect(t.game.foundStartup('hacker', 'devtools', { terms: ['nodot', 'strict', 'strict'] })).toBe(true);
    expect(t.state.founder.terms).toEqual(['nodot', 'strict']);
    expect(mods(t.state).dotfiles).toBe(false);
  });

  it('make the company harder, each in its own way', () => {
    const plain = testGame((s) => atMonopoly(s));
    const hot = testGame((s) => {
      atMonopoly(s);
      s.founder.terms = ['strict', 'activist', 'bidding', 'down', 'critics', 'skeleton', 'lockup'];
      s.corp.beats = 4;
      s.company.headcount = 3;
    });
    const p = plain.state;
    const h = hot.state;
    p.corp.beats = 4;
    p.company.headcount = 3;
    expect(buildSeconds(h)).toBeCloseTo(buildSeconds(p) * 2);
    expect(roundMultiplier(h)).toBeCloseTo(2 ** FUNDING.maxRounds);
    expect(roundMultiplier(p)).toBeCloseTo(FUNDING.outputPerRound ** FUNDING.maxRounds);
    expect(teamSlots(h)).toBe(2);
    expect(teamSlots(p)).toBe(TEAM.baseSlots + 3);
    // The lock-up: the four quarters beaten add nothing (the rivals bought still count).
    expect(corpMultiplier(p) - corpMultiplier(h)).toBeCloseTo(CORP.beatBonus * 4);
    expect(reviewScore(h, 0.5)).toBeCloseTo(reviewScore(p, 0.5) - 0.5);
    p.market.acquired = [];
    h.market.acquired = [];
    expect(acquirePrice(h, RIVALS[0], plain.now)).toBeCloseTo(acquirePrice(p, RIVALS[0], plain.now) * 1.5);
    expect(mods(h).guidanceMul).toBeCloseTo(1.25);
  });
});

describe('reputation', () => {
  it('pays for a sale by its heat, and half again for a first sale in an industry', () => {
    const t = testGame((s) => {
      atMonopoly(s);
      s.founder.terms = ['strict', 'down'];
    });
    const v = exitValue(t.state);
    expect(v).toMatchObject({ heat: 3, first: true });
    expect(v.rep).toBe(Math.round(REP.base * (1 + REP.perHeat * 3) * REP.firstIndustry * (REP.ownershipBase + 1)));
    t.state.ownership = 0.3;
    expect(exitValue(t.state).rep).toBe(Math.round(REP.base * (1 + REP.perHeat * 3) * REP.firstIndustry * (REP.ownershipBase + 0.3)));
    t.state.founder.records.devtools = { heat: 0, minutes: 100 };
    expect(exitValue(t.state).first).toBe(false);
  });

  it('comes in during a company from the second on: the ipo, rivals bought and quarters beaten', () => {
    const first = testGame((s) => {
      s.round = FUNDING.maxRounds;
      s.market.startedAt = 1;
      s.market.users = 1e6;
      s.corp.ipoAt = 1;
      s.corp.quarter = 1;
      s.cash = 1e40;
    });
    expect(first.game.acquire(RIVALS[0].id)).not.toBeNull();
    expect(first.state.founder.rep).toBe(0);
    const t = testGame((s) => {
      s.round = FUNDING.maxRounds;
      s.market.startedAt = 1;
      s.market.users = 1e6;
      s.corp.ipoAt = 1;
      s.corp.quarter = 1;
      s.cash = 1e40;
      s.founder.exits = 1;
      s.founder.terms = ['down'];
    });
    const got: number[] = [];
    t.game.on((e) => {
      if (e.type === 'rep') got.push(e.amount);
    });
    expect(t.game.acquire(RIVALS[0].id)).not.toBeNull();
    // The first rival bought pays perRival × 1.
    expect(got).toEqual([REP.perRival * 1.5]);
    // A quarter beaten: revenue over guidance when the clock runs out.
    t.state.corp.guidance = 1;
    t.state.corp.elapsed = quarterSeconds(t.state) - 0.1;
    t.advance(200);
    t.game.tick();
    expect(got).toEqual([REP.perRival * 1.5, REP.perBeat * 1.5]);
    expect(t.game.acquire(RIVALS[1].id)).not.toBeNull();
    expect(got[2]).toBeCloseTo(REP.perRival * 2 * 1.5);
  });

  it('adds to all output for good, and replaces the old x2 per company sold', () => {
    const t = testGame((s) => {
      s.founder.rep = 25;
    });
    // 25 reputation is what one exit used to be worth.
    expect(mods(t.state).allMul).toBeCloseTo(FOUNDER.exitMul);
  });

  it('keeps records: the best heat and the fastest sale, per industry', () => {
    const t = testGame((s) => {
      atMonopoly(s);
      s.founder.terms = ['strict'];
      s.founder.records.devtools = { heat: 3, minutes: 50 };
    });
    t.state.createdAt = t.now - 40 * 60_000;
    expect(t.game.foundStartup('operator', 'fintech')).toBe(true);
    // Heat 1 doesn't beat the record of 3; 40 minutes beats 50.
    expect(t.state.founder.records.devtools).toEqual({ heat: 3, minutes: 40 });
  });
});

describe('the founder tree', () => {
  it('costs reputation, doubling where it says so, and stops at its top', () => {
    const t = testGame((s) => {
      s.founder.rep = 1000;
    });
    const s = t.state;
    const network = findNode('network')!;
    expect(nodeCost(s, network)).toBe(network.baseCost);
    expect(t.game.buyFounderNode('network')).toBe(1);
    expect(nodeCost(s, network)).toBe(network.baseCost * 2);
    t.game.buyFounderNode('network');
    t.game.buyFounderNode('network');
    expect(nodeStatus(s, network)).toBe('maxed');
    expect(t.game.buyFounderNode('network')).toBe(0);
    expect(repAvailable(s)).toBe(1000 - network.baseCost * 7);
    // Reputation spent still counts for output.
    expect(mods(s).allMul).toBeCloseTo(1 + REP.outputPer * 1000);
  });

  it('opens new industries, a second trait and better deals', () => {
    const t = testGame((s) => {
      atMonopoly(s);
      s.founder.rep = 10_000;
    });
    const s = t.state;
    expect(industriesOpen(s).map((i) => i.id)).not.toContain('social');
    expect(t.game.foundStartup('hacker', 'social')).toBe(false);
    for (const id of ['social', 'cotrait', 'acquirer', 'analysts', 'ir'] as const) t.game.buyFounderNode(id);
    expect(industriesOpen(s).map((i) => i.id)).toContain('social');
    expect(mods(s).acquireMul).toBeCloseTo(1 - FOUNDER_VALUES.acquirerCut);
    expect(mods(s).guidanceMul).toBeCloseTo(1 - FOUNDER_VALUES.analystsCut);
    expect(quarterSeconds(s)).toBeCloseTo(CORP.quarterMinutes * 60 * (1 - FOUNDER_VALUES.irCut));
    expect(t.game.foundStartup('hacker', 'social', { second: 'operator' })).toBe(true);
    expect(t.state.founder.traits).toEqual(['hacker', 'operator']);
    expect(mods(t.state).usersMul).toBeCloseTo(5);
  });

  it('gives a head start: stars, seasoned hires and a co-founder', () => {
    const t = testGame((s) => {
      atMonopoly(s);
      s.founder.tree = { intros: 2, network: 2, cofounder: 1 };
      s.team = [
        { id: 4, name: 'ada', trait: 'tidy', role: 'refactor', face: 1, xp: 600 },
        { id: 5, name: 'grace', trait: 'sre', role: 'oncall', face: 2, xp: 90_000 },
      ];
    });
    expect(t.game.foundStartup('hacker', 'devtools')).toBe(true);
    const s = t.state;
    expect(s.stars).toBe(FOUNDER_VALUES.introsStars * 2);
    expect(s.team.map((d) => [d.name, d.xp])).toEqual([['grace', 90_000]]);
    s.unlocked.team = true;
    s.nextApplicantAt = 0;
    t.game.tick();
    expect(s.applicant?.xp).toBe(TEAM.levelMinutes[1] * 60);
  });
});

describe('open source', () => {
  it('publishes every company sold, which gathers stars on the real clock and pays each level once', () => {
    const t = testGame((s) => {
      atMonopoly(s);
      s.market.appName = 'quackdb';
      s.founder.terms = ['strict', 'activist'];
    });
    expect(t.game.foundStartup('hacker', 'devtools')).toBe(true);
    const s = t.state;
    const lib = s.founder.libraries[0];
    expect(lib).toMatchObject({ name: 'quackdb', industry: 'devtools', heat: 2, level: 0 });
    const rate = OSS.starsPerHour * (1 + OSS.perHeat * 2);
    const rep = s.founder.rep;
    const levels: number[] = [];
    t.game.on((e) => {
      if (e.type === 'libraryLevel') levels.push(e.level.level);
    });
    // Long enough for level 2, all at once (time away counts the same).
    t.advance(Math.ceil((starsForLevel(2) / rate) * 3_600_000) + 1000);
    t.game.tick();
    expect(levels).toEqual([1, 2]);
    expect(s.founder.rep).toBe(rep + OSS.repPerLevel * (1 + 2));
    expect(mods(s).autoMul).toBeCloseTo(1.1 ** 2);
    t.game.tick();
    expect(levels).toEqual([1, 2]);
  });

  it('levels at x4 the stars each time, and the maintainer node speeds them from then on', () => {
    expect(libraryLevelFor(starsForLevel(1) - 1)).toBe(0);
    expect(libraryLevelFor(starsForLevel(1))).toBe(1);
    expect(starsForLevel(3)).toBe(OSS.firstLevel * OSS.levelStep ** 2);
    const t = testGame((s) => {
      s.founder.rep = 100;
      s.founder.libraries = [{ name: 'a', industry: 'ai', heat: 0, stars: 0, since: 1_000_000, level: 0 }];
    });
    const s = t.state;
    t.advance(3_600_000);
    expect(libraryStars(s, s.founder.libraries[0], t.now)).toBeCloseTo(OSS.starsPerHour);
    t.game.buyFounderNode('maintainer');
    t.advance(3_600_000);
    expect(libraryStars(s, s.founder.libraries[0], t.now)).toBeCloseTo(OSS.starsPerHour * (2 + FOUNDER_VALUES.maintainerSpeed));
  });
});

describe('past the top', () => {
  it('mastery keeps going: a level each time the releases double', () => {
    const top = MASTERY.levels.length;
    expect(levelFor(MASTERY.levels[top - 1])).toBe(top);
    expect(releasesForLevel(top + 1)).toBe(MASTERY.levels[top - 1] * 2);
    expect(levelFor(MASTERY.levels[top - 1] * 2)).toBe(top + 1);
    expect(levelFor(MASTERY.levels[top - 1] * 4 - 1)).toBe(top + 1);
    expect(masteryLabel(3)).toBe(`3/${top}`);
    expect(masteryLabel(top + 2)).toBe(`${top + 2}`);
    const t = testGame((s) => {
      s.mastery = { ts: 250 };
    });
    expect(masteryNext(t.state, 'ts')).toEqual({ at: 400, left: 150 });
  });

  it('challenges can be cleared past five once a company has been sold, for a little more each time', () => {
    const t = testGame((s) => {
      s.challengeLevels = { legacy: CHALLENGE.maxLevel };
    });
    expect(challengeOpen(t.state, 'legacy')).toBe(false);
    t.state.founder.exits = 1;
    expect(challengeOpen(t.state, 'legacy')).toBe(true);
    const c = CHALLENGES.find((x) => x.id === 'cidown')!;
    const at5 = challengeReward(c, CHALLENGE.maxLevel).autoMul!;
    const at7 = challengeReward(c, CHALLENGE.maxLevel + 2).autoMul!;
    expect(at7 - at5).toBeCloseTo((c.rewardMods.autoMul! - 1) * CHALLENGE.beyondStrength * 2);
  });
});

describe('saves and the screen', () => {
  it('keep the founder through a round trip, and throw out nonsense', () => {
    const t = testGame((s) => {
      s.founder = {
        ...newFounder(),
        exits: 3,
        traits: ['hacker', 'operator', 'hacker'],
        industry: 'social',
        played: ['devtools', 'ai', 'social'],
        terms: ['strict', 'down'],
        rep: 140.5,
        repSpent: 60,
        tree: { network: 2, social: 1 },
        records: { devtools: { heat: 0, minutes: 220 }, ai: { heat: 2, minutes: 150 } },
        libraries: [{ name: 'quackdb', industry: 'devtools', heat: 0, stars: 12.5, since: 5, level: 1 }],
      };
    });
    const back = deserialize(serialize(t.state, t.now), t.now)!;
    expect(back.founder).toEqual(t.state.founder);
    const junk = JSON.parse(serialize(t.state, t.now)) as Record<string, unknown>;
    const f = junk.founder as Record<string, unknown>;
    f.terms = ['strict', 'yolo'];
    f.tree = { network: 99, moon: 3 };
    f.repSpent = 1e9;
    f.libraries = [{ name: 'x', industry: 'toaster' }, { name: 'y', industry: 'ai', level: -3 }];
    const cleaned = deserialize(JSON.stringify(junk), t.now)!.founder;
    expect(cleaned.terms).toEqual(['strict']);
    expect(cleaned.tree).toEqual({ network: findNode('network')!.maxLevel });
    expect(cleaned.repSpent).toBe(cleaned.rep);
    expect(cleaned.libraries.map((l) => [l.name, l.level])).toEqual([['y', 0]]);
  });

  it('turn the exits of a save from before reputation into the reputation they were worth', () => {
    const t = testGame((s) => {
      s.founder.exits = 2;
    });
    const old = JSON.parse(serialize(t.state, t.now)) as Record<string, unknown>;
    old.v = 7;
    const f = old.founder as Record<string, unknown>;
    for (const key of ['terms', 'rep', 'repSpent', 'tree', 'records', 'libraries']) delete f[key];
    const back = deserialize(JSON.stringify(old), t.now)!;
    expect(back.founder.rep).toBe(75);
    expect(mods(back).allMul).toBeCloseTo(FOUNDER.exitMul ** 2);
  });

  it('show the founder panel from the true ending on', () => {
    const t = testGame();
    expect(founderUnlocked(t.state)).toBe(false);
    expect(tabState(t.state, 'founder')).toBe('hidden');
    t.state.corp.monopolyAt = t.now;
    expect(tabState(t.state, 'founder')).toBe('open');
  });

  it('give trophies for heat, exits, reputation and libraries', () => {
    const t = testGame((s) => {
      s.founder.records = { devtools: { heat: 6, minutes: 100 } };
      s.founder.rep = 120;
      s.founder.libraries = [{ name: 'a', industry: 'ai', heat: 0, stars: 0, since: 0, level: 3 }];
    });
    t.game.tick();
    for (const id of ['termsheet', 'heat5', 'rep100', 'stargazer']) expect(t.state.achievements).toContain(id);
    for (const id of ['heat10', 'rep1000', 'loadbearing', 'vested']) expect(t.state.achievements).not.toContain(id);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    expect(FOUNDER_TREE.filter((n) => Number.isFinite(n.maxLevel)).length).toBeGreaterThan(10);
  });
});
