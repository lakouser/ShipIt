import { describe, expect, it } from 'vitest';
import { AUTOMATION, BUILD, CHALLENGE, CORP, CRITICS, DEV_LEVELS, INDUSTRY, MASTERY, PLAN, REPUTATION, RFC, RIVALS, ROADMAP, TEAM, UNLOCKS } from '../src/core/content';
import { acquirePrice, planCost, quarterRunRate, trendRevenue } from '../src/core/corp';
import { roleStrength } from '../src/core/economy';
import { challengeGoal } from '../src/core/major';
import { addQuietTime, fitsRoadmap, reputationOf, reviewScore, usersNow } from '../src/core/market';
import { levelFor, masteryLevel, masteryTotal } from '../src/core/mastery';
import { mods } from '../src/core/mods';
import { D } from '../src/core/num';
import { canPlan } from '../src/core/plans';
import { rfcHours } from '../src/core/rfcs';
import { deserialize, serialize, SAVE_VERSION } from '../src/core/save';
import { buildLeft, buildSeconds, canShip, linesForStars, shippedForStars, starsAvailable } from '../src/core/ship';
import type { GameState } from '../src/core/state';
import { devLevel, devTitle, promotionProgress } from '../src/core/team';
import { reserveLines } from '../src/core/workflows';
import { fixedRng, testGame } from './helpers';

/** A release big enough to ship for a couple of stars. */
const releaseReady = (s: GameState): void => void (s.thisRelease = linesForStars(s, 2));

/** A company that went public at `now`, with users and no rivals bought. */
function publicCompany(s: GameState, now = 1_000_000): void {
  s.round = 5;
  s.market.startedAt = now;
  s.market.lastUpdateAt = now;
  s.market.users = 1e9;
}

describe('the build', () => {
  it('holds a release back until it has passed, and time away counts', () => {
    const t = testGame(releaseReady, undefined, { builds: true });
    expect(buildSeconds(t.state)).toBe(BUILD.baseS);
    expect(starsAvailable(t.state)).toBeGreaterThan(0);
    expect(canShip(t.state, t.now)).toBe(false);
    expect(t.game.ship()).toBeNull();
    t.advance((BUILD.baseS - 1) * 1000);
    expect(buildLeft(t.state, t.now)).toBeCloseTo(1);
    expect(t.game.ship()).toBeNull();
    t.advance(1000);
    expect(canShip(t.state, t.now)).toBe(true);
    expect(t.game.ship()).not.toBeNull();
    // The next release starts its own build.
    expect(buildLeft(t.state, t.now)).toBe(BUILD.baseS);
  });

  it('takes longer with every major version, up to a cap, and three times as long for a challenge', () => {
    const t = testGame(undefined, undefined, { builds: true });
    t.state.major = 2;
    expect(buildSeconds(t.state)).toBe(BUILD.baseS + 2 * BUILD.perMajorS);
    t.state.major = 99;
    expect(buildSeconds(t.state)).toBe(BUILD.maxS);
    t.state.challenge = { id: 'solo', goal: D(1) };
    expect(buildSeconds(t.state)).toBe(BUILD.maxS * CHALLENGE.buildMul);
  });

  it('makes release.yml wait too', () => {
    const t = testGame(
      (s) => {
        s.stats.ships = 20;
        s.stars = 2;
        s.shipped = shippedForStars(2);
        s.thisRelease = linesForStars(s, 10);
      },
      undefined,
      { builds: true },
    );
    t.advance(1000);
    t.game.tick();
    expect(t.state.stats.autoShips).toBe(0);
    t.advance(BUILD.baseS * 1000);
    t.game.tick();
    expect(t.state.stats.autoShips).toBe(1);
  });

  it('is passed already for a release that began before releases were timed', () => {
    const t = testGame(
      (s) => {
        releaseReady(s);
        s.releaseStartedAt = -1;
      },
      undefined,
      { builds: true },
    );
    expect(canShip(t.state, t.now)).toBe(true);
  });
});

describe('challenge goals', () => {
  it('are the same lines as before: the longer build is what makes them last', () => {
    const t = testGame((s) => {
      s.major = 1;
      s.shipped = shippedForStars(40);
    });
    expect(challengeGoal(t.state, 'solo').gt(0)).toBe(true);
    expect(t.game.startChallenge('solo')).toBe(true);
    expect(buildSeconds(t.state)).toBe(Math.min(BUILD.maxS, BUILD.baseS + BUILD.perMajorS) * CHALLENGE.buildMul);
  });
});

describe('the reserve', () => {
  it('keeps deps.yml from spending the last minutes of output', () => {
    const setup = (s: GameState): void => {
      s.stats.ships = 5;
      s.owned = { duck: 10, kb: 10 };
      s.lines = D(5_000);
      s.thisRelease = D(5_000);
    };
    const spender = testGame(setup);
    spender.advance(200);
    spender.game.tick();
    expect(spender.state.lines.lt(100)).toBe(true);

    const saver = testGame((s) => {
      setup(s);
      s.reserveS = 120;
    });
    const before = saver.state.owned.duck;
    saver.advance(200);
    saver.game.tick();
    const floor = reserveLines(saver.state, saver.now);
    expect(floor.gt(0)).toBe(true);
    // It bought what it could above the reserve and stopped there (or bought nothing, if the reserve was the whole bank).
    expect(saver.state.lines.gte(floor) || saver.state.owned.duck === before).toBe(true);
    expect(saver.state.lines.gt(spender.state.lines)).toBe(true);
  });

  it('only takes the settings on offer', () => {
    const t = testGame();
    expect(t.game.setReserve(AUTOMATION.reserveOptions[1])).toBe(true);
    expect(t.state.reserveS).toBe(AUTOMATION.reserveOptions[1]);
    expect(t.game.setReserve(7)).toBe(false);
    expect(t.state.reserveS).toBe(AUTOMATION.reserveOptions[1]);
  });
});

describe('the first minutes', () => {
  it('keep mail and the team back until the first release has shipped', () => {
    const t = testGame((s) => (s.lifetime = D(UNLOCKS.teamAtLifetime * 10)));
    t.game.tick();
    expect(t.state.unlocked.sprints).toBe(true);
    expect(t.state.unlocked.mail).toBe(false);
    expect(t.state.unlocked.team).toBe(false);
    t.state.stats.ships = 1;
    t.game.tick();
    expect(t.state.unlocked.mail).toBe(true);
    expect(t.state.unlocked.team).toBe(true);
  });

  it('leave a save that already had them alone', () => {
    const t = testGame((s) => {
      s.unlocked.mail = true;
      s.unlocked.team = true;
    });
    const back = deserialize(serialize(t.state, t.now), t.now)!;
    expect(back.unlocked.mail).toBe(true);
    expect(back.unlocked.team).toBe(true);
  });
});

describe('rfcs', () => {
  it('start with two that fit in a sitting', () => {
    const t = testGame();
    expect(rfcHours(t.state)).toBe(0.25);
    t.state.rfc.done = ['canary'];
    expect(rfcHours(t.state)).toBe(0.5);
    t.state.rfc.done = ['canary', 'standups', 'monorepo', 'types', 'backlog', 'runbooks', 'flags'];
    expect(rfcHours(t.state)).toBe(RFC.hours[RFC.hours.length - 1]);
  });
});

describe('plans for the quarter', () => {
  it('raise prices: more revenue now, users drift faster, releases bring fewer', () => {
    const t = testGame(publicCompany);
    const before = quarterRunRate(t.state);
    expect(canPlan(t.state)).toBe(true);
    expect(t.game.pickPlan('pricing')).toBe(true);
    expect(quarterRunRate(t.state)).toBeCloseTo(before * PLAN.pricingRevenue);
    // One plan a quarter.
    expect(t.game.pickPlan('marketing')).toBe(false);
    // Past the grace period, twice as many drift.
    const calm = testGame(publicCompany);
    for (const g of [t, calm]) addQuietTime(g.state, 60 * 60, false);
    const lost = (s: GameState) => 1 - usersNow(s) / s.market.users;
    expect(lost(t.state)).toBeGreaterThan(lost(calm.state) * 1.8);
  });

  it('marketing and buybacks cost cash; a buyback lifts the stock and makes rivals cheaper', () => {
    const t = testGame(publicCompany);
    // The company's books open with the game (the IPO is recorded on load), so the cash goes in after: ten quarters' worth.
    const cash = 10 * quarterRunRate(t.state);
    t.state.corp.cash = cash;
    expect(planCost(t.state, 'marketing')).toBeCloseTo(cash * PLAN.marketingCash);
    const rival = RIVALS[RIVALS.length - 1];
    const price = acquirePrice(t.state, rival, t.now);
    expect(t.game.pickPlan('buyback')).toBe(true);
    expect(t.state.corp.cash).toBeCloseTo(cash * (1 - PLAN.buybackCash));
    expect(t.state.corp.stock).toBeCloseTo(100 * PLAN.buybackStock);
    expect(acquirePrice(t.state, rival, t.now)).toBeCloseTo(price / PLAN.buybackStock);
    expect(t.state.stats.plans).toBe(1);
  });

  it('end with the quarter, and the board does not count a price rise as growth', () => {
    const t = testGame(publicCompany);
    t.game.pickPlan('pricing');
    t.state.corp.elapsed = CORP.quarterMinutes * 60 - 0.05;
    t.advance(200);
    t.game.tick();
    expect(t.state.corp.quarter).toBe(2);
    expect(t.state.corp.plan).toBeNull();
    expect(t.state.corp.startRate).toBeCloseTo(quarterRunRate(t.state));
    expect(canPlan(t.state)).toBe(true);
  });

  it('are not offered before the IPO', () => {
    const t = testGame();
    expect(t.game.pickPlan('pricing')).toBe(false);
  });
});

describe('guidance', () => {
  it('expects part of last quarter’s growth to carry on, within a cap', () => {
    expect(trendRevenue(1)).toBe(1);
    // Doubling: 70% of that growth carried on steadily over a quarter.
    const g = 1 + CORP.trendWeight;
    expect(trendRevenue(2)).toBeCloseTo((g - 1) / Math.log(g));
    expect(trendRevenue(1e9)).toBe(CORP.trendCap);
  });

  it('prices a tiny rival as if it were a real company', () => {
    const t = testGame(publicCompany);
    const tiny = RIVALS[0];
    expect(acquirePrice(t.state, tiny, t.now)).toBeCloseTo(1e9 * CORP.minTargetShare * CORP.pricePerUser);
    // A big one still costs what its users are worth.
    const big = RIVALS[RIVALS.length - 1];
    expect(acquirePrice(t.state, big, t.now)).toBeCloseTo(big.users * CORP.pricePerUser);
  });
});

describe('stack mastery', () => {
  it('counts releases in the stack they were written in, and pays for every level in any stack', () => {
    const t = testGame();
    expect(levelFor(MASTERY.levels[0] - 1)).toBe(0);
    expect(levelFor(MASTERY.levels[0])).toBe(1);
    const events: string[] = [];
    t.game.on((e) => {
      if (e.type === 'mastery') events.push(`${e.stack}${e.level}:${e.perk?.name ?? '-'}`);
    });
    for (let i = 0; i < MASTERY.levels[0]; i++) {
      releaseReady(t.state);
      t.game.ship();
    }
    expect(t.state.mastery.ts).toBe(MASTERY.levels[0]);
    expect(masteryLevel(t.state, 'ts')).toBe(1);
    expect(events).toEqual(['ts1:strict mode']);
    // TypeScript's first lesson (x1.1) and the bonus for one level.
    expect(mods(t.state).allMul).toBeCloseTo(1.1 * (1 + MASTERY.bonusPerLevel));
  });

  it('keeps what a stack taught for runs in that stack only; the level bonus goes everywhere', () => {
    const t = testGame((s) => {
      s.mastery = { ts: MASTERY.levels[0], rs: MASTERY.levels[2] };
      s.stack = 'go';
    });
    expect(masteryTotal(t.state)).toBe(4);
    const bonus = 1 + MASTERY.bonusPerLevel * 4;
    expect(mods(t.state).allMul).toBeCloseTo(bonus);
    t.state.stack = 'rs';
    // Rust at level 3: clippy (+5% crits) and cargo (the 25% premium on packages is gone).
    expect(mods(t.state).critAdd).toBeCloseTo(0.1 + 0.05);
    expect(mods(t.state).costMul).toBeCloseTo(1.25 * 0.8);
  });

  it('goes with the founder to the next company', () => {
    const t = testGame((s) => {
      s.mastery = { py: 30 };
      s.corp.monopolyAt = 1;
    });
    expect(t.game.foundStartup('hacker', 'games')).toBe(true);
    expect(t.state.mastery).toEqual({ py: 30 });
  });
});

describe('a team that grows', () => {
  const withDev = (s: GameState): void => {
    s.team = [{ id: 1, name: 'ada', trait: 'generalist', role: 'features', face: 0, xp: 0 }];
  };

  it('promotes people with time on the team, and each promotion adds to their work', () => {
    const t = testGame(withDev);
    const dev = t.state.team[0];
    const base = roleStrength(t.state, 'features');
    expect(devTitle(dev)).toBe(DEV_LEVELS[0]);
    const promoted: string[] = [];
    t.game.on((e) => {
      if (e.type === 'devPromoted') promoted.push(`${e.promotion.dev.name}:${e.promotion.title}:${e.away}`);
    });
    // Ticks a second apart, like play.
    for (let i = 0; i < TEAM.levelMinutes[0] * 60 + 1; i++) {
      t.advance(1000);
      t.game.tick({ canSpawn: false });
    }
    expect(devLevel(dev)).toBe(1);
    expect(promoted).toEqual([`ada:${DEV_LEVELS[1]}:false`]);
    expect(roleStrength(t.state, 'features')).toBeCloseTo(base * (1 + TEAM.levelBonus));
    expect(t.state.stats.promotions).toBe(1);
    expect(promotionProgress(dev)?.next).toBe(DEV_LEVELS[2]);
  });

  it('keeps growing while the player is away, at half speed', () => {
    const t = testGame(withDev);
    const promoted: boolean[] = [];
    t.game.on((e) => {
      if (e.type === 'devPromoted') promoted.push(e.away);
    });
    t.game.creditTimeAway(TEAM.levelMinutes[0] * 60);
    expect(t.state.team[0].xp).toBeCloseTo(TEAM.levelMinutes[0] * 60 * TEAM.awayRate);
    expect(devLevel(t.state.team[0])).toBe(0);
    t.game.creditTimeAway(TEAM.levelMinutes[0] * 60);
    expect(devLevel(t.state.team[0])).toBe(1);
    expect(promoted).toEqual([true]);
  });

  it('tops out at principal', () => {
    const t = testGame(withDev);
    t.state.team[0].xp = 1e9;
    expect(devTitle(t.state.team[0])).toBe('principal');
    expect(promotionProgress(t.state.team[0])).toBeNull();
  });
});

describe('industries', () => {
  it('give the next company its own rules', () => {
    const t = testGame((s) => (s.corp.monopolyAt = 1));
    expect(t.game.foundStartup('operator', 'ai')).toBe(true);
    expect(t.state.founder).toMatchObject({ exits: 1, industry: 'ai', played: ['devtools', 'ai'] });
    // The operator (x2 automation) in an AI lab (x4 automation, x0.5 per tap, packages cost three times as much).
    expect(mods(t.state).autoMul).toBeCloseTo(8);
    expect(mods(t.state).tapMul).toBeCloseTo(0.5);
    expect(mods(t.state).costMul).toBeCloseTo(3);
  });

  it('refuse an industry that does not exist', () => {
    const t = testGame((s) => (s.corp.monopolyAt = 1));
    expect(t.game.foundStartup('operator', 'crypto' as never)).toBe(false);
    expect(t.state.founder.exits).toBe(0);
  });

  it('fintech: a release short of coverage loses a star, and revenue doubles', () => {
    const t = testGame((s) => {
      s.unlocked.tests = true;
      s.founder.industry = 'fintech';
    });
    const plain = testGame((s) => (s.unlocked.tests = true));
    expect(reviewScore(t.state, 1)).toBeCloseTo(reviewScore(plain.state, 1) - INDUSTRY.compliancePenalty);
    // Enough tests and compliance is satisfied.
    for (const g of [t, plain]) {
      g.state.tests = D(40);
      g.state.written = D(60);
    }
    expect(reviewScore(t.state, 1)).toBeCloseTo(reviewScore(plain.state, 1));
    publicCompany(t.state);
    publicCompany(plain.state);
    expect(quarterRunRate(t.state)).toBeCloseTo(quarterRunRate(plain.state) * 2);
  });
});

describe('the critics', () => {
  /** Ships a release of the current project and returns its review news. */
  function shipAndReview(t: ReturnType<typeof testGame>, next: Parameters<typeof t.game.ship>[0] = 'webapp') {
    let news: import('../src/core/market').ShipNews | null = null;
    const off = t.game.on((e) => {
      if (e.type === 'reviewed') news = e.news;
    });
    releaseReady(t.state);
    t.game.ship(next);
    off();
    return news as unknown as import('../src/core/market').ShipNews;
  }

  it('are the ones who cover that kind of project', () => {
    const t = testGame((s) => {
      s.release = 5;
      s.project = 'game';
    }, fixedRng(0));
    const news = shipAndReview(t, 'os');
    expect(news.project).toBe('game');
    expect(news.critic.outlet).toBe(CRITICS.game.outlet);
    expect(t.state.market.press[0].outlet).toBe(CRITICS.game.outlet);
    // The next release is an operating system, and the kernel mailing list will have it.
    expect(shipAndReview(t, 'webapp').critic.outlet).toBe(CRITICS.os.outlet);
  });

  it('give each kind of project its own name, which brings users, and an award once', () => {
    const t = testGame((s) => {
      s.release = 5;
      s.project = 'cli';
      s.market.rep = { cli: { n: REPUTATION.minReviews - 1, score: 4.9 } };
    });
    // A polished release: five stars.
    const polish = (g: typeof t): void => {
      g.state.stats.sprints += 5;
      g.state.stats.bugs += 5;
    };
    polish(t);
    expect(reputationOf(t.state, 'cli').tier).toBe('unknown');
    expect(reputationOf(t.state, 'game').n).toBe(0);
    const news = shipAndReview(t, 'cli');
    expect(news.review).toBe(5);
    expect(news.was).toBe('unknown');
    expect(news.reputation.tier).toBe('acclaimed');
    expect(news.award).toBe(CRITICS.cli.award);
    expect(t.state.market.awards).toEqual(['cli']);
    // The same award is not won twice.
    polish(t);
    expect(shipAndReview(t, 'cli').award).toBeNull();
    // A name counts toward the users a release of that kind brings: the same release, with and without one.
    const fresh = (rep: GameState['market']['rep']) => {
      const g = testGame((s) => {
        s.release = 5;
        s.project = 'cli';
        s.market.rep = rep;
        s.market.awards = ['cli'];
      });
      polish(g);
      return shipAndReview(g, 'cli');
    };
    const named = fresh({ cli: { n: 9, score: 4.9 } });
    const unknown = fresh({});
    expect(named.review).toBe(unknown.review);
    expect(named.newUsers / unknown.newUsers).toBeCloseTo(REPUTATION.users.acclaimed, 1);
  });

  it('reward a release that suits the people the roadmap points at', () => {
    const fit = testGame((s) => {
      s.release = 5;
      s.project = 'cli';
      s.unlocked.roadmap = true;
      s.roadmap.focus = 'dev';
    });
    const miss = testGame((s) => {
      s.release = 5;
      s.project = 'cli';
      s.unlocked.roadmap = true;
      s.roadmap.focus = 'biz';
    });
    expect(fitsRoadmap(fit.state, 'cli')).toBe(true);
    expect(fitsRoadmap(miss.state, 'cli')).toBe(false);
    const a = shipAndReview(fit, 'cli');
    const b = shipAndReview(miss, 'cli');
    expect(a.fit).toBe(true);
    expect(b.fit).toBe(false);
    expect(a.newUsers / b.newUsers).toBeCloseTo(ROADMAP.fitUsers, 1);
    expect(fit.state.stats.fits).toBe(1);
  });
});

describe('saves from before v0.8', () => {
  it('load with the new systems in place and mastery counted from the run in progress', () => {
    const t = testGame((s) => {
      s.stack = 'rs';
      s.release = 8;
      s.round = 5;
      s.corp.ipoAt = 50;
      s.team = [{ id: 1, name: 'ada', trait: 'senior', role: 'sprints', face: 2, xp: 0 }];
    });
    const old = JSON.parse(serialize(t.state, t.now)) as Record<string, unknown>;
    old.v = 6;
    for (const key of ['mastery', 'reserveS']) delete old[key];
    delete (old.team as Record<string, unknown>[])[0].xp;
    for (const key of ['rep', 'awards']) delete (old.market as Record<string, unknown>)[key];
    for (const key of ['plan', 'startRate']) delete (old.corp as Record<string, unknown>)[key];
    for (const key of ['industry', 'played']) delete (old.founder as Record<string, unknown>)[key];
    const back = deserialize(JSON.stringify(old), t.now)!;
    expect(back.mastery).toEqual({ rs: 7 });
    expect(back.reserveS).toBe(0);
    // Someone already on the team is a senior: what they were worth before promotions existed.
    expect(back.team[0].xp).toBe(TEAM.levelMinutes[1] * 60);
    expect(devTitle(back.team[0])).toBe('senior');
    expect(back.market.rep).toEqual({});
    expect(back.market.awards).toEqual([]);
    expect(back.corp.plan).toBeNull();
    expect(back.founder).toEqual({ exits: 0, traits: [], industry: 'devtools', played: ['devtools'] });
    expect(JSON.parse(serialize(back, t.now)).v).toBe(SAVE_VERSION);
  });

  it('keep the new state through a round trip and throw out nonsense', () => {
    const t = testGame((s) => {
      s.round = 5;
      s.corp.ipoAt = 50;
      s.corp.plan = 'marketing';
      s.corp.startRate = 123;
      s.reserveS = 300;
      s.mastery = { ts: 12, hs: 3 };
      s.market.rep = { game: { n: 4, score: 4.25 } };
      s.market.awards = ['game'];
      s.founder = { exits: 1, traits: ['hacker'], industry: 'health', played: ['devtools', 'health'] };
      s.team = [{ id: 1, name: 'ada', trait: 'tidy', role: 'refactor', face: 1, xp: 4321 }];
      s.stats.promotions = 3;
      s.stats.plans = 2;
      s.stats.fits = 9;
    });
    const back = deserialize(serialize(t.state, t.now), t.now)!;
    expect(back.corp.plan).toBe('marketing');
    expect(back.corp.startRate).toBe(123);
    expect(back.reserveS).toBe(300);
    expect(back.mastery).toEqual({ ts: 12, hs: 3 });
    expect(back.market.rep).toEqual({ game: { n: 4, score: 4.25 } });
    expect(back.market.awards).toEqual(['game']);
    expect(back.founder).toEqual(t.state.founder);
    expect(back.team[0].xp).toBe(4321);
    expect(back.stats).toMatchObject({ promotions: 3, plans: 2, fits: 9 });

    const junk = JSON.parse(serialize(t.state, t.now)) as Record<string, unknown>;
    junk.reserveS = 77;
    junk.mastery = { ts: -4, klingon: 9, py: 2.9 };
    (junk.corp as Record<string, unknown>).plan = 'layoffs';
    (junk.market as Record<string, unknown>).rep = { game: { n: 3, score: 99 }, toaster: { n: 5, score: 4 } };
    (junk.market as Record<string, unknown>).awards = ['toaster', 'cli'];
    (junk.founder as Record<string, unknown>).industry = 'crypto';
    const cleaned = deserialize(JSON.stringify(junk), t.now)!;
    expect(cleaned.reserveS).toBe(0);
    expect(cleaned.mastery).toEqual({ py: 2 });
    expect(cleaned.corp.plan).toBeNull();
    expect(cleaned.market.rep).toEqual({ game: { n: 3, score: 5 } });
    expect(cleaned.market.awards).toEqual(['cli']);
    expect(cleaned.founder.industry).toBe('devtools');
  });
});
