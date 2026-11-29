import { describe, expect, it } from 'vitest';
import { CORP, MARKET, PLAN, RIVALS, UPGRADES } from '../src/core/content';
import { acquire, planCost, quarterRunRate } from '../src/core/corp';
import { owned } from '../src/core/economy';
import { addQuietTime, churnShare, usersNow } from '../src/core/market';
import { D } from '../src/core/num';
import type { GameState } from '../src/core/state';
import { autoInstall } from '../src/core/workflows';
import { testGame } from './helpers';

/** A public company with a billion users, just after an update. */
function publicCompany(s: GameState, now = 1_000_000): void {
  s.round = 5;
  s.market.startedAt = now;
  s.market.lastUpdateAt = now;
  s.market.users = 1e9;
}

const ownedOf = (s: GameState, kind: 'tap' | 'auto') => UPGRADES.filter((u) => u.kind === kind).reduce((n, u) => n + owned(s, u.id), 0);

describe('deps.yml and dev-deps.yml', () => {
  it('install nothing that writes nothing: a CLI tool gets no automation', () => {
    const t = testGame((s) => {
      s.stats.ships = 4; // both installers unlocked
      s.project = 'cli';
      s.lines = D(5000);
    });
    autoInstall(t.state, t.now);
    expect(ownedOf(t.state, 'auto')).toBe(0);
    expect(ownedOf(t.state, 'tap')).toBeGreaterThan(0);
  });

  it('with only deps.yml on, a CLI tool spends nothing', () => {
    const t = testGame((s) => {
      s.stats.ships = 4;
      s.workflows.devdeps = false;
      s.project = 'cli';
      s.lines = D(5000);
    });
    expect(autoInstall(t.state, t.now).count).toBe(0);
    expect(t.state.lines.toNumber()).toBe(5000);
  });

  it('weigh packages by what they really write: COBOL buys automation, not typing', () => {
    const t = testGame((s) => {
      s.stats.ships = 4;
      s.stack = 'cob'; // x3 automation, x0.25 per tap
      s.lines = D(5000);
    });
    autoInstall(t.state, t.now);
    expect(ownedOf(t.state, 'auto')).toBeGreaterThan(ownedOf(t.state, 'tap'));
  });
});

describe('churn', () => {
  it('a night away costs at most a quarter of the users, however fast they drift (a game studio)', () => {
    const t = testGame((s) => {
      publicCompany(s);
      s.founder.industry = 'games'; // users drift three times as fast
    });
    addQuietTime(t.state, 8 * 3600, true);
    expect(churnShare(t.state)).toBeCloseTo(MARKET.awayMaxChurn);
  });

  it('a price rise speeds up drift from when it is picked, not back to the last update, and keeps what it took', () => {
    const t = testGame(publicCompany);
    addQuietTime(t.state, 60 * 60, false);
    const before = usersNow(t.state);
    expect(t.game.pickPlan('pricing')).toBe(true);
    expect(usersNow(t.state)).toBeCloseTo(before); // nothing lost on picking it
    addQuietTime(t.state, 10 * 60, false);
    const after = usersNow(t.state);
    expect(after).toBeCloseTo(before * 0.99 ** (10 * PLAN.pricingChurn));
    // The quarter closes (the plan ends): the users who drifted stay gone.
    t.state.corp.elapsed = CORP.quarterMinutes * 60 - 1;
    t.advance(2000);
    t.game.tick();
    expect(t.state.corp.plan).toBeNull();
    expect(usersNow(t.state)).toBeLessThanOrEqual(after);
  });

  it("users who come with a rival join in full, whatever this quiet spell has already taken, and aren't handed to rivals", () => {
    const t = testGame(publicCompany);
    t.game.creditTimeAway(10 * 3600); // a night away: a quarter drifted
    expect(churnShare(t.state)).toBeCloseTo(MARKET.awayMaxChurn);
    const rival = RIVALS[0]!;
    t.state.corp.cash = 1e30;
    const before = usersNow(t.state);
    const result = acquire(t.state, rival.id, t.now);
    expect(result).not.toBeNull();
    expect(usersNow(t.state) - before).toBeCloseTo(result!.users, -1);
    // At the next release only the users who really drifted go to a rival.
    const lostBefore = 1e9 * MARKET.awayMaxChurn;
    t.state.thisRelease = D(16e6);
    t.game.ship();
    const absorbed = Object.values(t.state.market.absorbed).reduce((a, b) => a + b, 0);
    expect(absorbed).toBeLessThanOrEqual(lostBefore + 1);
  });
});

describe('the quarter', () => {
  it('a plan is never free: right after the cash went on a rival it costs a share of a quarter\'s revenue', () => {
    const t = testGame(publicCompany);
    t.state.corp.cash = 0;
    expect(planCost(t.state, 'buyback')).toBeCloseTo(quarterRunRate(t.state) * PLAN.buybackCash);
    expect(t.game.pickPlan('buyback')).toBe(false);
    expect(t.state.corp.stock).toBe(100);
    // A price rise costs nothing.
    expect(t.game.pickPlan('pricing')).toBe(true);
  });

  it('the board sets the same guidance after a price-rise quarter as without one', () => {
    const run = (plan: boolean) => {
      const t = testGame(publicCompany);
      t.state.market.nextLaunchAt = Infinity;
      if (plan) t.game.pickPlan('pricing');
      t.state.corp.elapsed = CORP.quarterMinutes * 60 - 30;
      t.state.corp.revenue = 0;
      t.state.corp.baseRevenue = 0;
      t.advance(30_000);
      t.game.tick();
      return t.state.corp.guidance;
    };
    expect(run(true)).toBeCloseTo(run(false));
  });

  it('a tick that runs past the end of a quarter counts the rest toward the next one', () => {
    const t = testGame(publicCompany);
    t.state.market.nextLaunchAt = Infinity;
    t.state.corp.elapsed = CORP.quarterMinutes * 60 - 1;
    const rate = quarterRunRate(t.state) / (CORP.quarterMinutes * 60);
    t.advance(30_000);
    t.game.tick();
    expect(t.state.corp.quarter).toBe(2);
    expect(t.state.corp.elapsed).toBeCloseTo(29, 0);
    expect(t.state.corp.revenue).toBeCloseTo(rate * 29, -3);
  });
});

describe('exploits closed in v0.8.1', () => {
  it('starting and abandoning a challenge never hands out another deploy of the board', () => {
    const t = testGame((s) => {
      s.round = 1;
      s.unlocked.infra = true;
      s.major = 1;
      s.shipped = D(2e9);
    });
    t.game.placeService(0, 'api');
    expect(t.game.deployInfra()).not.toBeNull();
    expect(t.state.infra.canDeploy).toBe(false);
    expect(t.game.startChallenge('cidown')).toBe(true);
    expect(t.state.infra.canDeploy).toBe(false);
    t.game.abandonChallenge();
    t.game.placeService(1, 'cache');
    expect(t.game.deployInfra()).toBeNull();
  });

  it("a pull request's lines don't count toward the sprint running", () => {
    const t = testGame((s) => {
      s.unlocked.sprints = true;
      s.release = 3;
      s.lifetime = D(1e9);
      s.pulls = { options: ['perf'], tier: 3 };
    });
    t.game.tick();
    expect(t.game.startSprint(2)).not.toBeNull();
    t.game.mergePull(0);
    expect(t.state.sprint!.progress.toNumber()).toBe(0);
  });

  it("the hearing's questions pay nothing, and losing it costs no tech debt", () => {
    const t = testGame((s) => {
      s.round = 5;
      s.market.startedAt = 1_000_000;
      s.market.users = 1e9;
      s.corp.ipoAt = 1_000_000;
      s.corp.quarter = 1;
      s.market.acquired = RIVALS.slice(0, -1).map((r) => r.id);
      s.corp.cash = 1e40;
      s.owned = { duck: 50 };
    }, () => 0);
    const rewards: number[] = [];
    t.game.on((e) => void (e.type === 'bossStage' && rewards.push(e.reward.toNumber())));
    t.game.acquire(RIVALS[RIVALS.length - 1]!.id);
    expect(t.state.boss?.kind).toBe('antitrust');
    // Clear the first stage.
    const first = t.state.boss!.stage;
    for (let guard = 0; guard < 400 && t.state.boss?.stage === first; guard++) {
      if (t.state.boss.needed > 0) t.game.tap();
      else t.game.bossPick(t.state.boss.correct);
    }
    expect(t.state.boss?.stage).toBe(first + 1);
    expect(rewards).toEqual([0]);
    const debt = t.state.debt;
    t.advance(120_000);
    t.game.tick();
    expect(t.state.boss).toBeNull();
    expect(t.state.debt).toBeLessThanOrEqual(debt);
  });
});
