import { FOUNDER_BRANCHES, FOUNDER_TREE, INDUSTRIES, OSS, REP } from '../../core/content';
import {
  companyHeat,
  exitValue,
  heatMultiplier,
  findIndustry,
  findTerm,
  industryOf,
  libraryLevelFor,
  libraryRate,
  libraryStars,
  nodeCost,
  nodeStatus,
  repAvailable,
  starsForLevel,
  treeLevel,
} from '../../core/founder';
import type { Game } from '../../core/game';
import { fmt } from '../../core/num';
import type { GameState } from '../../core/state';
import { esc, setHtml, setText } from '../dom';
import { hl } from '../hl';
import { cssBar, setBar, starButton } from './ship';

/*
 * more/founder: what the founder is, across every company. Reputation and the founder tree (~/.founder), the libraries
 * every company sold became (they gather GitHub stars on the real clock), and the best each industry has done.
 */

const minutesText = (m: number): string => (m >= 60 ? `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m` : `${Math.round(m)}m`);

/** The terms this company was founded under, as a phrase. */
export const termsText = (s: GameState): string => (s.founder.terms.length ? s.founder.terms.map((id) => findTerm(id)?.name ?? id).join(', ') : 'no term sheets');

export function renderFounder(game: Game): string {
  const s = game.state;
  const f = s.founder;
  const exit = exitValue(s);
  const industry = industryOf(s);
  let html = `<div class="cmd"><span><span class="ps">$</span> cat ~/.founder/README.md</span><span class="aside">company ${f.exits + 1}</span></div><!--help-->
    <div class="pr fund"><div class="prh">
      <div class="prt"><h3>the founder</h3><span class="h h-star" data-rep-left></span></div>
      <div class="chk"><span>reputation earned</span><b data-rep-earned></b></div>
      <div class="chk"><span>companies sold</span><b>${fmt(f.exits)}</b></div>
      <div class="chk"><span>this company</span><b>${esc(industry.name.toLowerCase())} · heat ${companyHeat(s)}</b></div>
      <small class="cm">${hl(`signed: ${termsText(s)}`)}</small>
      <div class="chk"><span>sells for</span><b>${exit.rep} reputation</b></div>
      <small class="cm">${hl(`you own ${Math.round(exit.ownership * 100)}% of it: the sale pays x${fmt(Math.round((REP.ownershipBase + exit.ownership) * 100) / 100)} for that`)}</small>
      ${exit.first ? `<small class="cm">${hl(`the first company sold in its industry: x${REP.firstIndustry}`)}</small>` : ''}
      <div class="rules">${hl(`each point of reputation adds ${Math.round(REP.outputPer * 100)}% to all output for good, spent or not. a sale pays ${REP.base}; from the second company on every round pays ${REP.perRound}, the ipo ${REP.ipo}, the nth rival bought n/${1 / REP.perRival} and every quarter beaten ${REP.perBeat}, as they happen. all of it is worth x${fmt(heatMultiplier(s))} at this company's heat.`)}</div>
    </div></div>`;

  html += `<div class="cmd gap"><span><span class="ps">$</span> tree ~/.founder</span><span class="aside"><b class="st" data-rep-spend></b> reputation to spend</span></div><div class="tree"><div class="root">~/.founder</div>`;
  FOUNDER_BRANCHES.forEach((b, bi) => {
    const lastBranch = bi === FOUNDER_BRANCHES.length - 1;
    html += `<div class="dir"><span class="tr">${lastBranch ? '└──' : '├──'}</span> ${b.id}/ <span class="cm"># ${esc(b.label)}</span></div>`;
    const nodes = FOUNDER_TREE.filter((n) => n.branch === b.id);
    nodes.forEach((n, ni) => {
      const pre = `${lastBranch ? '&nbsp;&nbsp;&nbsp;&nbsp;' : '│&nbsp;&nbsp;&nbsp;'}${ni === nodes.length - 1 ? '└──' : '├──'}`;
      html += `<div class="perk" data-node="${n.id}">
        <div><span class="tr">${pre}</span> <span class="nm">${esc(n.file)}</span> <span class="lv"></span><small class="ps2">${hl(`${n.name}: ${n.summary}`)}</small></div>
        <button class="buy star perkbuy" data-buynode="${n.id}"><span class="bq"></span><span class="bc"></span></button>
      </div>`;
    });
  });
  html += '</div>';

  html += `<div class="cmd gap"><span><span class="ps">$</span> gh repo list --source</span><span class="aside">${f.libraries.length} librar${f.libraries.length === 1 ? 'y' : 'ies'}</span></div>`;
  if (!f.libraries.length) html += `<p class="caveat">${hl('# every company you sell is open-sourced here. its library gathers stars on the real clock, time away included, and each level it reaches adds what its industry was good at, for good, and pays reputation.')}</p>`;
  [...f.libraries].reverse().forEach((lib, ri) => {
    const i = f.libraries.length - 1 - ri;
    const ind = findIndustry(lib.industry);
    html += `<div class="pr lib" data-lib="${i}"><div class="prh">
      <div class="prt"><h3>${esc(lib.name)}</h3><span class="h h-star" data-lib-level></span></div>
      <div class="chk"><span>${esc(ind.name.toLowerCase())} · heat ${lib.heat}</span><b data-lib-stars></b></div>
      ${cssBar('data-lib-bar', 'star')}
      <div class="chk"><span>per level</span><b>${hl(ind.oss.rule)}</b></div>
      <small class="cm" data-lib-rate></small>
    </div></div>`;
  });

  const sold = INDUSTRIES.filter((i) => f.records[i.id]);
  if (sold.length) {
    html += `<div class="cmd gap"><span><span class="ps">$</span> cat ~/.founder/records</span><span class="aside">${sold.length}/${INDUSTRIES.length} industries</span></div>`;
    for (const i of sold) {
      const r = f.records[i.id]!;
      html += `<div class="chk"><span>${esc(i.name.toLowerCase())}</span><b>heat ${r.heat} · fastest ${minutesText(r.minutes)}</b></div>`;
    }
  }
  return html;
}

export const founderKey = (game: Game): string => {
  const f = game.state.founder;
  return `${f.exits}|${f.libraries.length}|${f.terms.join(',')}|${FOUNDER_TREE.map((n) => treeLevel(game.state, n.id)).join(',')}|${Object.keys(f.records).length}|${game.state.corp.beats}|${game.state.corp.monopolyAt > 0}`;
};

export function refreshFounder(game: Game, root: HTMLElement): void {
  const s = game.state;
  const now = game.now();
  const left = repAvailable(s);
  setText(root.querySelector('[data-rep-left]'), `${fmt(Math.floor(left))} to spend`);
  setText(root.querySelector('[data-rep-spend]'), fmt(Math.floor(left)));
  setHtml(root.querySelector('[data-rep-earned]'), `${fmt(Math.floor(s.founder.rep))} <small>(+${fmt(Math.round(REP.outputPer * s.founder.rep * 100))}% output)</small>`);
  for (const n of FOUNDER_TREE) {
    const row = root.querySelector<HTMLElement>(`[data-node="${n.id}"]`);
    if (!row) continue;
    const level = treeLevel(s, n.id);
    const status = nodeStatus(s, n);
    setText(row.querySelector('.lv'), Number.isFinite(n.maxLevel) ? `${level}/${n.maxLevel}` : `lvl ${level}`);
    starButton(row.querySelector<HTMLButtonElement>('button')!, status, left, nodeCost(s, n), n.maxLevel === 1 ? 'buy' : `lvl ${level + 1}`, `${fmt(nodeCost(s, n))} rep`);
  }
  s.founder.libraries.forEach((lib, i) => {
    const row = root.querySelector<HTMLElement>(`[data-lib="${i}"]`);
    if (!row) return;
    const stars = libraryStars(s, lib, now);
    const level = libraryLevelFor(stars);
    const from = starsForLevel(level);
    const to = starsForLevel(level + 1);
    setText(row.querySelector('[data-lib-level]'), `lvl ${level}`);
    setText(row.querySelector('[data-lib-stars]'), `★ ${fmt(Math.floor(stars))} / ${fmt(to)}`);
    setBar(row.querySelector<HTMLElement>('[data-lib-bar]'), (stars - from) / Math.max(1, to - from));
    const rate = libraryRate(s, lib);
    const hours = (to - stars) / rate;
    setText(row.querySelector('[data-lib-rate]'), `+${fmt(Math.round(rate))} stars an hour · level ${level + 1} in ${hours >= 48 ? `${Math.ceil(hours / 24)} days` : hours >= 1 ? `${Math.ceil(hours)}h` : `${Math.max(1, Math.ceil(hours * 60))} min`} · each level pays ${OSS.repPerLevel}× its number in reputation`);
  });
}

export const founderHelp = (): string =>
  hl(
    `the long game, after the true ending. sell a company and you start the next from an empty editor, keeping trophies, rfcs, stack mastery and everything here. before founding you can sign term sheets: each makes that company harder for its whole life and adds its heat. reputation comes from deals: a sale pays ${REP.base} (half again for the first company sold in an industry), and from the second company on every funding round pays ${REP.perRound}, the ipo ${REP.ipo}, the nth rival bought n/${1 / REP.perRival} (the big deals at the end pay most) and every quarter beaten ${REP.perBeat} (up to ${REP.beatCap} a company). all of it is worth ${Math.round(REP.perHeat * 100)}% more per point of heat. every point adds ${Math.round(REP.outputPer * 100)}% to all output, spent or not, and buys the founder tree: head starts, better deals, new industries and tougher terms, and an instinct with no cap. each company sold is also published as a library that gathers stars on the real clock (time away counts), ${OSS.starsPerHour} an hour, more for a hotter sale; level 1 at ${OSS.firstLevel} stars and each level ${OSS.levelStep} times the last, so a library keeps growing for weeks. records keep each industry's best heat and fastest sale.`,
  );
