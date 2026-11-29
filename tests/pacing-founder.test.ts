import { describe, expect, it } from 'vitest';
import { FOUNDER_TREE } from '../src/core/content';
import { simulate } from './sim';

/**
 * Pacing for the long game, after the true ending. The engaged bot sells each company it takes to a monopoly and founds
 * the next under term sheets worth more heat each time (FOUNDER_HEAT_STEP more), in an industry it hasn't sold yet,
 * buying the founder tree's cheapest node whenever reputation allows. The long game must keep something new coming (a
 * node, a term, an industry, a record, a library level) without companies collapsing into minutes or stretching into
 * an afternoon, and the tree must last. `npm run simulate:long` prints this run.
 */
declare const process: { env: Record<string, string | undefined> };

const verbose = !!process.env.SIM_LONG;

describe('pacing: the long game', () => {
  it('keeps something new coming after the true ending, with companies that neither collapse nor stall', () => {
    const r = simulate({ minutes: 900, tapsPerSecond: 4, engaged: true, found: true, until: (s) => s.founder.exits >= 3 });
    if (verbose) console.log(JSON.stringify({ companies: r.companies, longestWaitLate: r.longestWaitLate, tree: r.tree, rep: r.rep, news: r.news.filter((n) => n.minute >= (r.companies[0].monopoly ?? Infinity)) }, null, 2));
    const [first, ...later] = r.companies;
    // The first company is the campaign, unchanged.
    expect(first.monopoly).toBeGreaterThan(150);
    expect(first.monopoly).toBeLessThan(300);
    // Three companies sold, each later one at more heat, and each taking a real while without dragging on.
    const done = later.filter((c) => c.monopoly !== null);
    expect(done.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < later.length; i++) expect(later[i].heat).toBeGreaterThan(later[i - 1].heat);
    for (const c of done) {
      expect(c.monopoly! - c.start).toBeGreaterThan(60);
      expect(c.monopoly! - c.start).toBeLessThan(240);
    }
    // Something new at least every hour and a half in the long game (a node, a term, an industry, a record, a library
    // level). Before v0.9 nothing new came at all after the first true ending.
    expect(r.longestWaitLate.minutes).toBeLessThan(100);
    // A hotter company pays more for its sale.
    const sold = r.companies.filter((c) => c.rep !== null);
    expect(sold[sold.length - 1].rep!).toBeGreaterThan(sold[1].rep!);
    // The tree is well begun and far from done.
    const capped = FOUNDER_TREE.filter((n) => Number.isFinite(n.maxLevel));
    const bought = Object.keys(r.tree).length;
    expect(bought).toBeGreaterThanOrEqual(4);
    expect(capped.filter((n) => (r.tree[n.id] ?? 0) >= n.maxLevel).length).toBeLessThan(capped.length / 2);
  }, 900_000);
});
