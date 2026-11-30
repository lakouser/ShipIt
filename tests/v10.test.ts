import { describe, expect, it } from 'vitest';
import { COMPANY_PERKS, CORP, FUNDING, MONEY, PAYROLL, REP, TEAM } from '../src/core/content';
import { roleStrength, roundMultiplier } from '../src/core/economy';
import { exitValue } from '../src/core/founder';
import { companyPerkCost, companyPerkStatus, offerAmount, valuation } from '../src/core/funding';
import { answerMail } from '../src/core/mail';
import { payrollPerMinute, runwayMinutes, salary, signingBonus } from '../src/core/payroll';
import { deserialize, serialize } from '../src/core/save';
import type { Developer, GameState } from '../src/core/state';
import { hireCost } from '../src/core/team';
import { testGame } from './helpers';

const dev = (over: Partial<Developer> = {}): Developer => ({ id: 1, name: 'ada', trait: 'senior', role: 'features', face: 0, xp: 0, ...over });

/** A company with users, so it has revenue and a valuation. */
function withUsers(s: GameState, users = 1e6): void {
  s.market.startedAt = 1;
  s.market.users = users;
}

describe('money', () => {
  it('starts with the founder savings, and users pay from the first release on the play clock', () => {
    const t = testGame((s) => withUsers(s, 100_000));
    const s = t.state;
    expect(s.cash).toBe(MONEY.startCash);
    t.advance(60_000);
    t.game.tick();
    // A minute of play: users × $3 a quarter, over a quarter's minutes.
    expect(s.cash - MONEY.startCash).toBeCloseTo((100_000 * CORP.revenuePerUser) / CORP.quarterMinutes, -1);
  });

  it('comes in while away at the offline rate, before the IPO too', () => {
    const t = testGame((s) => withUsers(s, 100_000));
    const before = t.state.cash;
    t.game.creditTimeAway(3600);
    expect(t.state.cash).toBeGreaterThan(before);
  });

  it('buys company perks from the Seed round on, at prices that grow with each round', () => {
    const t = testGame((s) => {
      s.cash = 1e12;
    });
    const s = t.state;
    const brand = COMPANY_PERKS.find((p) => p.id === 'brand')!;
    expect(companyPerkStatus(s, brand)).toBe('locked');
    expect(t.game.buyCompanyPerk('brand')).toBe(false);
    s.round = 1;
    expect(companyPerkCost(s, brand, 0)).toBe(brand.baseCost * MONEY.stage[1]);
    expect(t.game.buyCompanyPerk('brand')).toBe(true);
    expect(s.cash).toBe(1e12 - brand.baseCost * MONEY.stage[1]);
    s.round = 3;
    expect(companyPerkCost(s, brand, 1)).toBe((brand.baseCost + brand.costStep) * MONEY.stage[3]);
  });

  it('pays the sponsor in the mail in cash, never below zero', () => {
    const t = testGame((s) => {
      s.cash = 1000;
      s.mail = [{ key: 'm1', id: 'sponsor', at: 1, read: false, choice: null }];
    });
    expect(answerMail(t.state, 'm1', 0, t.now)).not.toBeNull();
    expect(t.state.cash).toBe(0);
  });
});

describe('funding rounds', () => {
  it('value the company at quarters of revenue, never below the round floor', () => {
    const t = testGame((s) => withUsers(s, 0));
    const s = t.state;
    expect(valuation(s)).toBe(FUNDING.valuationFloor[0]);
    s.market.users = 1e9;
    expect(valuation(s)).toBeCloseTo(1e9 * CORP.revenuePerUser * FUNDING.valuationQuarters);
    expect(offerAmount(s, 'big')).toBeCloseTo(valuation(s) * 0.3);
  });

  it('raise on the term sheet picked: its cheque, its share of the company and its output', () => {
    const t = testGame((s) => {
      withUsers(s, 1e7);
      s.stars = FUNDING.starsPerRound[0];
      s.cash = 0;
    });
    const s = t.state;
    const cheque = offerAmount(s, 'big');
    const r = t.game.raise(undefined, 'big')!;
    expect(r.offer.id).toBe('big');
    expect(s.cash).toBeCloseTo(cheque);
    expect(s.ownership).toBeCloseTo(0.7);
    expect(s.raises).toEqual(['big']);
    expect(roundMultiplier(s)).toBeCloseTo(3.5);
    s.stars = FUNDING.starsPerRound[1];
    t.game.raise(undefined, 'lean');
    expect(s.ownership).toBeCloseTo(0.7 * 0.9);
    expect(roundMultiplier(s)).toBeCloseTo(3.5 * 2.5);
  });

  it('leave the founder a share that pays at the sale', () => {
    const t = testGame((s) => {
      s.ownership = 1;
    });
    const all = exitValue(t.state).rep;
    t.state.ownership = 0.2;
    expect(exitValue(t.state).rep).toBe(Math.round((all * (REP.ownershipBase + 0.2)) / (REP.ownershipBase + 1)));
  });
});

describe('payroll', () => {
  it('pays by level and round, a little less per promotion than a promotion adds', () => {
    const t = testGame();
    const s = t.state;
    expect(salary(s, dev())).toBe(PAYROLL.perMinute[0]);
    expect(salary(s, dev({ xp: TEAM.levelMinutes[1] * 60 }))).toBeCloseTo(PAYROLL.perMinute[0] * (1 + 2 * PAYROLL.levelStep));
    expect(PAYROLL.levelStep).toBeLessThan(TEAM.levelBonus);
    expect(salary(s, dev({ trait: 'tenx' }))).toBeCloseTo(PAYROLL.perMinute[0] * PAYROLL.tenxMul);
    expect(salary(s, dev({ cofounder: true }))).toBe(0);
    s.round = 2;
    expect(salary(s, dev())).toBe(PAYROLL.perMinute[2]);
  });

  it('costs a signing bonus in cash to hire', () => {
    const t = testGame((s) => {
      s.unlocked.team = true;
      s.applicant = dev({ id: 7 });
      s.cash = 100;
    });
    const s = t.state;
    expect(hireCost(s)).toBe(signingBonus(s, s.applicant!));
    expect(hireCost(s)).toBe(PAYROLL.perMinute[0] * PAYROLL.signingMinutes);
    expect(t.game.hire()).toBe(false);
    s.cash = 1e6;
    expect(t.game.hire()).toBe(true);
    expect(s.cash).toBe(1e6 - PAYROLL.perMinute[0] * PAYROLL.signingMinutes);
  });

  it('builds up on play time and is paid on release day, not while away', () => {
    const t = testGame((s) => {
      s.team = [dev()];
      s.cash = 1e6;
      s.thisRelease = s.thisRelease.add(1e9);
    });
    const s = t.state;
    for (let i = 0; i < 60; i++) {
      t.advance(1000);
      t.game.tick();
    }
    expect(s.payroll.accrued).toBeCloseTo(PAYROLL.perMinute[0], -1);
    // An hour away pays nobody.
    t.game.creditTimeAway(3600);
    expect(s.payroll.accrued).toBeCloseTo(PAYROLL.perMinute[0], -1);
    const days: number[] = [];
    t.game.on((e) => {
      if (e.type === 'payday') days.push(e.payday.paid);
    });
    expect(t.game.ship()).not.toBeNull();
    expect(days.length).toBe(1);
    expect(days[0]).toBeCloseTo(PAYROLL.perMinute[0], -1);
    expect(s.payroll.accrued).toBe(0);
  });

  it('owes what it cannot pay, halves the team until then, and pays it the moment cash comes in', () => {
    const t = testGame((s) => {
      s.team = [dev()];
      s.cash = 100;
      s.payroll.accrued = 500;
      s.thisRelease = s.thisRelease.add(1e9);
    });
    const s = t.state;
    const full = roleStrength({ ...s, payroll: { accrued: 0, arrears: 0 } }, 'features');
    t.game.ship();
    expect(s.cash).toBe(0);
    expect(s.payroll.arrears).toBe(400);
    expect(roleStrength(s, 'features')).toBeCloseTo(full * PAYROLL.unpaidStrength);
    let cleared = false;
    t.game.on((e) => {
      if (e.type === 'backPaid') cleared = true;
    });
    s.cash = 1000;
    t.advance(200);
    t.game.tick();
    expect(cleared).toBe(true);
    expect(s.payroll.arrears).toBe(0);
    expect(roleStrength(s, 'features')).toBeCloseTo(full);
  });

  it('reports runway: how long the cash lasts if revenue falls short', () => {
    const t = testGame((s) => {
      s.team = [dev(), dev({ id: 2 })];
      s.cash = 20_000;
    });
    expect(payrollPerMinute(t.state)).toBe(2 * PAYROLL.perMinute[0]);
    expect(runwayMinutes(t.state)).toBeCloseTo(20_000 / (2 * PAYROLL.perMinute[0]));
    withUsers(t.state, 1e9);
    expect(runwayMinutes(t.state)).toBe(Infinity);
  });
});

describe('saves', () => {
  it('keep the money through a round trip', () => {
    const t = testGame((s) => {
      s.cash = 12345.5;
      s.ownership = 0.42;
      s.round = 2;
      s.raises = ['lean', 'big'];
      s.payroll = { accrued: 10, arrears: 3 };
      s.team = [dev({ cofounder: true })];
    });
    const back = deserialize(serialize(t.state, t.now), t.now)!;
    expect([back.cash, back.ownership, back.raises, back.payroll]).toEqual([12345.5, 0.42, ['lean', 'big'], { accrued: 10, arrears: 3 }]);
    expect(back.team[0].cofounder).toBe(true);
  });

  it('turn equity from before money into cash, keeping perks and counting rounds as standard', () => {
    const t = testGame((s) => {
      s.round = 3;
      s.company = { brand: 2 };
    });
    const old = JSON.parse(serialize(t.state, t.now)) as Record<string, unknown>;
    old.v = 8;
    old.equity = 20;
    old.equitySpent = 14;
    (old.corp as Record<string, unknown>).cash = 500;
    for (const key of ['cash', 'ownership', 'raises', 'payroll']) delete old[key];
    const back = deserialize(JSON.stringify(old), t.now)!;
    expect(back.cash).toBe(500 + 6 * MONEY.stage[3]);
    expect(back.company.brand).toBe(2);
    expect(back.raises).toEqual(['standard', 'standard', 'standard']);
    expect(back.ownership).toBeCloseTo(0.8 ** 3);
    expect(back.payroll).toEqual({ accrued: 0, arrears: 0 });
    expect('equity' in back).toBe(false);
  });
});
