import { AUTOMATION, BUILD, CHALLENGE, CHALLENGES, COMPANY_PERKS, CORP, FOUNDER_TRAITS, FUNDING, INDUSTRIES, MAJOR, PERKS, PLANS, REP, REPUTATION, ROADMAP, ROUNDS, RULE_ACTIONS, RULE_TRIGGERS, RULES, SEGMENTS, SHIP, STACKS, WORKFLOWS, type FounderTraitId, type FundingOfferId, type IndustryId, type LanguageId, type PerkBranch, type PlanId, type ProjectDef, type ProjectId, type TermId } from '../../core/content';
import { corpMultiplier, quarterLeft, quarterProjection, quarterSeconds, planCost, quarterRunRate } from '../../core/corp';
import { coverage } from '../../core/coverage';
import { companyLevel, projectOf, starBonus } from '../../core/economy';
import { canFound, exitValue, findTerm, heatOf, industriesOpen, industryOf, termsOpen, traitsPerFounding } from '../../core/founder';
import { canRaise, companyPerkCost, companyPerkStatus, companyPerksOpen, findOffer, offerAmount, roundName, starsForNextRound, valuation } from '../../core/funding';
import type { Game } from '../../core/game';
import { findChallenge, majorsUnlocked, starsForNextXp, xpAvailable } from '../../core/major';
import { criticOf, fitsRoadmap, reputationOf } from '../../core/market';
import { clock, fmt, fmtMoney, fmtMul } from '../../core/num';
import { canPlan, findPlan } from '../../core/plans';
import { perkCost, perkLevel, perkStatus, spendableStars } from '../../core/perks';
import { milestoneBonus } from '../../core/quests';
import { ruleSlots, rulesUnlocked } from '../../core/rules';
import { buildLeft, buildSeconds, linesForStars, nextProjects, nextVersion, shipGain, starsAvailable, starsPerMinute } from '../../core/ship';
import type { GameState } from '../../core/state';
import { releasesShipped, workflowOn, workflowUnlocked } from '../../core/workflows';
import { esc, setHtml, setText } from '../dom';
import { hl, tint } from '../hl';
import { fundingVisible, nextStarProgress } from '../nav';
import { stockChart } from '../charts';
import { pickedStack, stackPicker } from './stack';

/** What the release panel remembers between renders: the project picked for the next release, and the armed merge button. */
export interface ShipView {
  project: ProjectId;
  shipArmed: boolean;
  /** Every project chip shown, not just the first three. */
  allProjects: boolean;
}

/** Project chips shown before "+N". */
const PROJECT_CHIPS = 3;

/** Stars per minute: two decimals below 1 ("0.42"), one below 10, then like fmt. */
export const starRate = (perMinute: number): string => (perMinute < 1 ? perMinute.toFixed(2) : perMinute < 10 ? perMinute.toFixed(1) : fmt(perMinute));
const pct = (fraction: number): string => `${fmt(Math.round(fraction * 100))}%`;
/** A bar drawn in CSS; refresh sets the width of its <i>. */
export const cssBar = (attr: string, hue = ''): string => `<div class="cbar${hue ? ` ${hue}` : ''}"><i ${attr}></i></div>`;
export const setBar = (el: HTMLElement | null, fraction: number): void => {
  if (!el) return;
  const w = `${(Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0)) * 100).toFixed(1)}%`;
  if (el.style.width !== w) el.style.width = w;
};

const BRANCHES: { id: PerkBranch; dir: string }[] = [
  { id: 'editor', dir: 'editor/' },
  { id: 'team', dir: 'team/' },
  { id: 'system', dir: 'system/' },
];

/** The "checks" line: whether this release is worth merging yet, by the +50% rule of thumb. */
function readyText(s: GameState, stars: number): string {
  if (stars < 1) return `<span class="cm">○</span> waiting for the first star`;
  const gain = shipGain(s);
  const bonus = milestoneBonus(s, stars);
  const extra = bonus > 0 ? ` · milestone ${tint('star', `+${fmt(bonus)}`)}` : '';
  if (gain === Infinity) return `<span class="ok">✓</span> ready · first stars${extra}`;
  if (gain >= SHIP.readyAt) return `<span class="ok">✓</span> ${tint('star', `+${pct(gain)} ★`)} · ready${extra}`;
  return `${tint('star', `+${pct(gain)} ★`)} now · ready at ${tint('loc', `+${pct(SHIP.readyAt)}`)}${extra}`;
}

/** Who a kind of app is for, who reviews it, and the name the app has with them: "for developers · The Terminal Tribune · respected 4.1★ +15% users". */
export function pressLine(s: GameState, p: ProjectDef): string {
  const critic = criticOf(p.id);
  const rep = reputationOf(s, p.id);
  const audience = SEGMENTS.find((x) => x.id === p.audience)?.name ?? 'everyone';
  const bonus = REPUTATION.users[rep.tier];
  const name =
    rep.n === 0 ? 'no reviews yet'
    : rep.tier === 'unknown' ? `${rep.score.toFixed(1)}★ · ${REPUTATION.minReviews - rep.n} more to make a name`
    : `${rep.tier} ${rep.score.toFixed(1)}★${bonus !== 1 ? ` · ${bonus > 1 ? '+' : ''}${Math.round((bonus - 1) * 100)}% users` : ''}`;
  const fit = fitsRoadmap(s, p.id) ? ` · fits the roadmap: +${Math.round((ROADMAP.fitUsers - 1) * 100)}% users` : '';
  return `for ${audience} · ${critic.outlet}: ${name}${fit}`;
}

/** Chips for what the next release builds (only once there is a choice); the picked one's rules below. */
function projectPicker(game: Game, view: ShipView): string {
  const options = nextProjects(game.state);
  if (options.length < 2) return '';
  const picked = options.find((p) => p.id === view.project) ?? options[0];
  // The picked project always shows, even when it's past the first few chips.
  const shown = view.allProjects ? options : options.filter((p, i) => i < PROJECT_CHIPS || p.id === picked.id);
  const more = options.length - shown.length;
  return `<div class="proj" role="radiogroup" aria-label="Project for the next release">
    <div class="cm">next project</div>
    <div class="pjs">${shown
      .map((p) => `<button class="pj" role="radio" data-project="${p.id}" aria-checked="${p.id === picked.id}">${esc(p.name.toLowerCase())}</button>`)
      .join('')}${more > 0 ? `<button class="pj more" data-moreprojects>+${more}</button>` : ''}</div>
    <small>${hl(`${picked.blurb.toLowerCase()} · ${picked.rules.join(' · ')}`)}</small>
    ${game.state.market.startedAt ? `<small class="cm">${hl(pressLine(game.state, picked))}</small>` : ''}
  </div>`;
}

export function renderShip(game: Game, view: ShipView): string {
  const s = game.state;
  const next = nextVersion(s);
  const project = projectOf(s);
  return `<div class="cmd"><span><span class="ps">$</span> gh pr view release/v${next}</span><button class="lnk" data-help>man ship</button></div><!--help-->
    <div class="pr">
      <div class="prh">
        <div class="prt"><h3>Release v${next}</h3><span class="h h-name">${esc(project.dir)}</span></div>
        <div class="chips">main ← <span>release/v${next}</span></div>
        ${project.id === 'webapp' ? '' : `<div class="rules">${hl(project.rules.join(' · '))}</div>`}
        <div class="chk1" data-run-text></div>
        ${cssBar('data-run-bar', 'star')}
        <div class="chk"><span>★ per minute</span><b data-rate></b></div>
        <div class="chk"><span>checks</span><b data-ready></b></div>
        <div class="chk"><span>build</span><b data-build></b></div>
        ${s.unlocked.tests ? `<div class="chk"><span>tests</span><b data-cov></b></div>` : ''}
        ${s.team.length ? `<div class="chk"><span>payday</span><b data-payday></b></div>` : ''}
        ${s.challenge ? `<div class="chk"><span>challenge/${findChallenge(s.challenge.id).branch}</span><b data-chal></b></div>` : ''}
        ${s.market.startedAt ? `<div class="rules" data-press></div>` : ''}
      </div>
      <div class="diff">
        <div class="dl m" data-diff-stars-was></div>
        <div class="dl a" data-diff-stars></div>
        <div class="dl a" data-diff-mul></div>
      </div>
    </div>
    ${projectPicker(game, view)}
    <button class="shipbtn" data-ship><span data-ship-text></span><b data-ship-gain></b></button>
    <button class="sumrow" data-goto="round"><span class="k">round</span><span class="sv" data-sum-round></span></button>
    <button class="sumrow" data-goto="major"><span class="k">major</span><span class="sv" data-sum-major></span></button>`;
}

/** What `man ship` explains. */
export const shipHelp = (): string =>
  hl(
    `stars count every line shipped this run (since the last funding round or major version), so one big release beats several small ones: wait until checks say ready (+${Math.round(SHIP.readyAt * 100)}% stars). a release can't merge before its build passes: ${BUILD.baseS}s from its start, ${BUILD.perMajorS}s more for every major version (up to ${BUILD.maxS}s), and ${CHALLENGE.buildMul} times as long for a challenge release. each kind of project has its own critics: good reviews make a name with them, and a name brings more users. shipping resets lines, packages and tech debt; stars, dotfiles, the team, achievements and TODO bonuses carry over. each star adds ${Math.round(SHIP.bonusPerStar * 100)}% output, even once spent. from the second release you pick the next project, each with its own rules.`,
  );

export function refreshShip(game: Game, root: HTMLElement, view: ShipView): void {
  const s = game.state;
  const now = game.now();
  const stars = starsAvailable(s);
  const target = linesForStars(s, stars + 1);
  setHtml(root.querySelector('[data-run-text]'), `${tint('loc', fmt(s.thisRelease))} lines · next ${tint('star', '★')} at ${tint('loc', fmt(target))}`);
  setBar(root.querySelector('[data-run-bar]'), nextStarProgress(s));

  const rate = starsPerMinute(s, now);
  const timed = s.releaseStartedAt >= 0;
  setHtml(root.querySelector('[data-rate]'), stars >= 1 && timed ? `${tint('star', starRate(rate))} now · best ${tint('star', starRate(Math.max(rate, s.releasePeak)))}` : `<span class="cm">${timed ? '—' : '— from your next release'}</span>`);
  setHtml(root.querySelector('[data-ready]'), readyText(s, stars));
  const building = buildLeft(s, now);
  setHtml(root.querySelector('[data-build]'), building > 0 ? `${tint('time', clock(building))} left <span class="cm">· takes ${buildSeconds(s)}s</span>` : `<span class="ok">✓</span> passed`);
  const press = root.querySelector('[data-press]');
  if (press) setHtml(press, hl(pressLine(s, projectOf(s))));
  const pay = root.querySelector('[data-payday]');
  if (pay) {
    const due = s.payroll.accrued + s.payroll.arrears;
    setHtml(pay, `${tint('star', fmtMoney(due))} on merge${due > s.cash ? ' <span class="bad">· the bank is short</span>' : ''}`);
  }
  if (s.unlocked.tests) {
    const cov = coverage(s);
    setHtml(root.querySelector('[data-cov]'), cov > 0 ? `${tint('loc', `${Math.round(cov * 100)}% coverage`)} · ${tint('star', `+${cov.toFixed(2)}★`)} review` : `<span class="cm">no tests · set a budget in work/tests</span>`);
  }
  if (s.challenge) {
    const met = s.thisRelease.gte(s.challenge.goal);
    setHtml(root.querySelector('[data-chal]'), met ? `<span class="ok">✓</span> goal met: ship for ${hl(findChallenge(s.challenge.id).reward)}` : `goal ${tint('loc', fmt(s.challenge.goal))} lines (${Math.floor(s.thisRelease.div(s.challenge.goal).toNumber() * 100)}%)`);
  }

  const payout = stars + milestoneBonus(s, stars);
  const preview = s.stars + Math.max(1, payout);
  setText(root.querySelector('[data-diff-stars-was]'), `- stars = ${fmt(s.stars)}`);
  setText(root.querySelector('[data-diff-stars]'), `+ stars = ${fmt(preview)}`);
  setText(root.querySelector('[data-diff-mul]'), `+ output = x${fmtMul(starBonus(preview))} (was x${fmtMul(starBonus(s.stars))})`);

  const round = root.querySelector('[data-sum-round]');
  if (round) {
    const needed = starsForNextRound(s);
    setHtml(
      round,
      s.round >= FUNDING.maxRounds
        ? `<span>Q${s.corp.quarter} · ${tint('time', clock(quarterLeft(s)))} left · ${quarterProjection(s) >= s.corp.guidance ? '<span class="ok">on pace</span>' : '<span class="cm">behind</span>'}</span>`
        : `${cssBar('', 'star')}<span>${canRaise(s) ? `<span class="ok">✓</span> ${roundName(s.round + 1).toLowerCase()} ready` : `${roundName(s.round + 1).toLowerCase()} at ${fmt(needed)}★ · ${fmt(s.stars)}`}</span>`,
    );
    if (s.round < FUNDING.maxRounds) setBar(round.querySelector('.cbar i'), s.stars / needed);
  }
  const major = root.querySelector('[data-sum-major]');
  if (major) {
    const xp = majorsUnlocked(s) ? xpAvailable(s) : 0;
    setHtml(
      major,
      !majorsUnlocked(s) ? `<span class="cm">locked · opens at ${ROUNDS[MAJOR.unlockRound]}</span>` : xp >= 1 ? `<span class="ok">✓</span> ${tint('star', `+${fmt(xp)} xp`)} ready` : `next xp at ${tint('star', fmt(starsForNextXp(s)))} stars banked`,
    );
  }

  const btn = root.querySelector<HTMLButtonElement>('[data-ship]');
  if (!btn) return;
  const mergeable = stars >= 1 && building <= 0;
  btn.disabled = !mergeable;
  btn.classList.toggle('arm', view.shipArmed && mergeable);
  btn.classList.toggle('ready', !view.shipArmed && mergeable && shipGain(s) >= SHIP.readyAt);
  setText(
    btn.querySelector('[data-ship-text]'),
    stars < 1 ? `needs ${fmt(linesForStars(s, 1).sub(s.thisRelease))} more lines` : building > 0 ? `build running · ${clock(building)}` : view.shipArmed ? 'confirm: merge and reset lines?' : `merge release/v${nextVersion(s)}`,
  );
  setText(btn.querySelector('[data-ship-gain]'), stars < 1 ? '' : `+${fmt(payout)} ★`);
}

/** Changes when the release panel's layout (not just its numbers) needs rebuilding. */
export const shipKey = (game: Game): string =>
  `${nextProjects(game.state).length}|${game.state.team.length > 0}|${game.state.round}|${game.state.release}|${game.state.major}|${!!game.state.challenge}|${game.state.project}|${game.state.unlocked.tests}|${!!game.state.market.startedAt}|${game.state.roadmap.focus}`;

/* ---------- dotfiles ---------- */

export function renderDotfiles(game: Game): string {
  const s = game.state;
  let html = `<div class="cmd"><span><span class="ps">$</span> tree ~/dotfiles</span><span class="aside"><b class="st" data-spend>${fmt(spendableStars(s))}</b> stars to spend</span></div><div class="tree"><div class="root">~/dotfiles</div>`;
  BRANCHES.forEach((b, bi) => {
    const lastBranch = bi === BRANCHES.length - 1;
    html += `<div class="dir"><span class="tr">${lastBranch ? '└──' : '├──'}</span> ${b.dir}</div>`;
    const perks = PERKS.filter((p) => p.branch === b.id);
    perks.forEach((p, pi) => {
      const last = pi === perks.length - 1;
      const pre = `${lastBranch ? '&nbsp;&nbsp;&nbsp;&nbsp;' : '│&nbsp;&nbsp;&nbsp;'}${last ? '└──' : '├──'}`;
      html += `<div class="perk" data-perk="${p.id}">
        <div><span class="tr">${pre}</span> <span class="nm"></span> <span class="lv"></span><small class="ps2"></small></div>
        <button class="buy star perkbuy" data-buyperk="${p.id}"><span class="bq"></span><span class="bc"></span></button>
      </div>`;
    });
  });
  return html + '</div>';
}

export const dotfilesKey = (game: Game): string => `${game.state.round}|${game.state.major}`;

export const dotfilesHelp = (): string =>
  hl(`stars from shipping buy dotfiles perks, kept through every release. each star still adds ${Math.round(SHIP.bonusPerStar * 100)}% output after you spend it. a funding round or a major version resets dotfiles. .zshrc has no cap: x1.1 all output per level, each level twice the price.`);

/** A star-priced button: filled as stars come in, like the line-priced ones. */
export function starButton(btn: HTMLButtonElement, status: string, have: number, cost: number, label: string, price: string): void {
  btn.disabled = status !== 'affordable';
  btn.classList.toggle('ok', status === 'affordable');
  btn.style.setProperty('--p', `${status === 'affordable' || status === 'maxed' ? 0 : Math.min(100, (have / Math.max(1, cost)) * 100).toFixed(1)}%`);
  setText(btn.firstElementChild, status === 'maxed' ? 'done' : label);
  setText(btn.lastElementChild, status === 'maxed' ? '—' : price);
}

export function refreshDotfiles(game: Game, root: HTMLElement): void {
  const s = game.state;
  setText(root.querySelector('[data-spend]'), fmt(spendableStars(s)));
  for (const p of PERKS) {
    const row = root.querySelector<HTMLElement>(`[data-perk="${p.id}"]`);
    if (!row) continue;
    const level = perkLevel(s, p.id);
    const status = perkStatus(s, p);
    row.classList.toggle('locked', status === 'locked');
    setText(row.querySelector('.nm'), p.file);
    setText(row.querySelector('.lv'), Number.isFinite(p.maxLevel) ? `${level}/${p.maxLevel}` : `lvl ${level}`);
    setHtml(row.querySelector('.ps2'), hl(status === 'locked' && p.requires ? `needs ${PERKS.find((x) => x.id === p.requires!.id)?.file} level ${p.requires.level}` : p.summary));
    starButton(row.querySelector<HTMLButtonElement>('button')!, status, spendableStars(s), perkCost(p, level), `lvl ${level + 1}`, `${fmt(perkCost(p, level))}★`);
  }
}

/* ---------- auto: .github/workflows ---------- */

export function renderAuto(game: Game): string {
  const s = game.state;
  const shipped = releasesShipped(s);
  const on = WORKFLOWS.filter((w) => workflowOn(s, w.id)).length;
  const rows = WORKFLOWS.map((w) => {
    const open = workflowUnlocked(s, w.id);
    const active = workflowOn(s, w.id);
    let trigger = '';
    if (w.id === 'release' && open)
      trigger = `<div class="row2 wfopt"><span class="lbl">ship at stars</span>${AUTOMATION.shipAtOptions
        .map((f) => `<button class="chip2" data-autoship="${f}" aria-pressed="${s.autoShipAt === f}">${s.autoShipAt === f ? '(•)' : '( )'} +${Math.round(f * 100)}%</button>`)
        .join('')}</div>`;
    if (w.id === 'forks' && open)
      trigger = `<div class="row2 wfopt"><span class="lbl">pick</span>${(
        [
          ['alt', 'plugin or lts'],
          ['major', 'major rewrite'],
        ] as const
      )
        .map(([p, label]) => `<button class="chip2" data-forkpolicy="${p}" aria-pressed="${s.forkPolicy === p}">${s.forkPolicy === p ? '(•)' : '( )'} ${label}</button>`)
        .join('')}</div>`;
    // The reserve sits under whichever of the two installers comes last among those unlocked: it holds for both.
    if (open && (w.id === 'devdeps' || (w.id === 'deps' && !workflowUnlocked(s, 'devdeps'))))
      trigger = `<div class="row2 wfopt"><span class="lbl">keep banked</span>${AUTOMATION.reserveOptions
        .map((sec) => `<button class="chip2" data-reserve="${sec}" aria-pressed="${s.reserveS === sec}">${s.reserveS === sec ? '(•)' : '( )'} ${sec === 0 ? 'nothing' : `${sec / 60}m`}</button>`)
        .join('')}</div><small class="wfnote">${hl('minutes of output the installers leave in the bank, for a hire or a refactor')}</small>`;
    const challenge = w.challenge ? CHALLENGES.find((c) => c.id === w.challenge) : undefined;
    const locked = challenge ? `unlocks when you clear challenge/${challenge.branch}` : `unlocks after ${w.releases} releases (${shipped} so far)`;
    return `<button class="opt" data-workflow="${w.id}" aria-pressed="${active}"${open ? '' : ' disabled'}><span class="box">[${active ? 'x' : ' '}]</span> <span class="h h-name">${w.file}</span> <small>${open ? hl(w.summary) : locked}</small></button>${trigger}`;
  });
  return `<div class="cmd"><span><span class="ps">$</span> ls .github/workflows</span><span class="aside">${on} of ${WORKFLOWS.length} on</span></div><div class="opts wfs">${rows.join('')}</div>${rulesHtml(game)}`;
}

/** ~/bin/rules: one line per rule, with dropdowns for the condition and the action. */
function rulesHtml(game: Game): string {
  const s = game.state;
  if (!rulesUnlocked(s)) return s.round >= 1 ? `<div class="cmd gap"><span><span class="ps">$</span> cat ~/bin/rules</span></div><p class="caveat"># rules open with the ${ROUNDS[RULES.unlockRound]} round: "when this happens, do that", written by you.</p>` : '';
  const slots = ruleSlots(s);
  const select = (attr: string, value: string, options: readonly { id: string; label: string }[], label: string) =>
    `<label class="sel"><span class="vh">${label}</span><select ${attr}>${options.map((o) => `<option value="${o.id}"${o.id === value ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`;
  const rows = s.rules
    .map(
      (r, i) => `<div class="rule${r.on ? '' : ' off'}">
        <button class="rbox" data-rule-toggle="${i}" aria-pressed="${r.on}" aria-label="Rule ${i + 1} ${r.on ? 'on' : 'off'}">[${r.on ? 'x' : ' '}]</button>
        <span class="rk">when</span>${select(`data-rule-when="${i}"`, r.when, RULE_TRIGGERS, `Rule ${i + 1}: when`)}
        <span class="rk">do</span>${select(`data-rule-then="${i}"`, r.then, RULE_ACTIONS, `Rule ${i + 1}: do`)}
        <button class="lnk" data-rule-rm="${i}" aria-label="Remove rule ${i + 1}">rm</button>
      </div>`,
    )
    .join('');
  const add = s.rules.length < slots ? `<button class="act" data-rule-add>+ add a rule</button>` : `<small class="dim">every slot is used: the shell scripting skill (ship/major) adds more</small>`;
  const note = workflowOn(s, 'scripts') ? ' scripts.yml runs every script as soon as it can: switch it off to keep scripts for your rules.' : '';
  return `<div class="cmd gap"><span><span class="ps">$</span> cat ~/bin/rules</span><span class="aside">${s.rules.length} of ${slots} rules · fired ${fmt(s.stats.rulesFired)}</span></div>
    <div class="rulelist">${rows}</div><div class="row2">${add}</div>
    <p class="caveat">${hl(`# a rule fires once, at the moment its condition becomes true, and only if its action can run just then.${note}`)}</p>`;
}

export const autoKey = (game: Game): string =>
  `${releasesShipped(game.state)}|${WORKFLOWS.map((w) => `${+workflowUnlocked(game.state, w.id)}${+workflowOn(game.state, w.id)}`).join('')}|${game.state.autoShipAt}|${game.state.reserveS}|${game.state.forkPolicy}|${game.state.round}|${ruleSlots(game.state)}|${game.state.rules.map((r) => `${r.when}${r.then}${+r.on}`).join(',')}`;

export const autoHelp = (): string =>
  hl(`workflows are automation earned by shipping releases, and by clearing each challenge release once (they open with your first major version). each one can be switched off here. bugs and coffee are left to you and the team. from the ${ROUNDS[RULES.unlockRound]} round you can also write your own rules in ~/bin/rules: when something happens, run a script, refactor, ship, close issues or start a sprint.`);

/* ---------- round: funding and the cap table ---------- */

const stackName = (id: LanguageId): string => STACKS.find((x) => x.id === id)?.name ?? id;

/** The plan for the quarter: three chips and a commit button while it is open, the plan in force once picked. */
function planHtml(game: Game, picked: PlanId | null): string {
  const s = game.state;
  const c = s.corp;
  if (!canPlan(s)) {
    const def = c.plan ? findPlan(c.plan) : undefined;
    return def ? `<div class="proj"><div class="cm">plan for q${c.quarter}</div><small><span class="okc">${esc(def.name)}</span> · ${hl(def.rule)}</small></div>` : '';
  }
  const def = picked ? findPlan(picked) : undefined;
  const chips = PLANS.map((p) => `<button class="pj" role="radio" data-plan="${p.id}" aria-checked="${p.id === picked}">${esc(p.name)}</button>`).join('');
  const cost = def ? planCost(s, def.id) : 0;
  return `<div class="proj" role="radiogroup" aria-label="Plan for the quarter">
    <div class="cm">plan for q${c.quarter} · one a quarter, not taken back</div>
    <div class="pjs">${chips}</div>
    <small>${def ? hl(`${def.blurb.toLowerCase()} · ${def.rule}`) : 'pick one, or run the quarter without a plan'}</small>
    ${def ? `<button class="act plango" data-plan-go${cost > s.cash ? ' disabled' : ''}>${cost > s.cash ? `needs ${fmtMoney(cost)} in cash` : `commit: ${esc(def.name)}${cost > 0 ? ` · ${fmtMoney(cost)}` : ''}`}</button>` : ''}
  </div>`;
}

/** After the IPO: the quarter in progress, the stock and the last few reports. */
function earnings(game: Game, plan: PlanId | null): string {
  const s = game.state;
  const c = s.corp;
  const reports = c.reports.length
    ? c.reports
        .slice(0, 4)
        .map((r) => {
          const pctOff = r.guidance > 0 ? Math.round((r.revenue / r.guidance - 1) * 100) : 0;
          return `<div class="chk"><span>Q${r.quarter} ${r.beat ? '<span class="ok">beat</span>' : '<span class="bad">miss</span>'} ${pctOff >= 0 ? '+' : ''}${pctOff}%</span><b>${fmtMoney(r.revenue)} · stock ${fmt(r.stock)}</b></div>`;
        })
        .join('')
    : '<div class="chk"><span class="cm">no quarters reported yet</span></div>';
  return `<div class="cmd"><span><span class="ps">$</span> cat ~/earnings/q${c.quarter}.md</span><span class="aside" data-q-stock></span></div><!--help-->
    <div class="pr fund">
      <div class="prh">
        <div class="prt"><h3>Q${c.quarter}</h3><span class="h h-time" data-q-left></span></div>
        <div class="chk"><span>revenue / guidance</span><b data-q-rev></b></div>
        ${cssBar('data-q-bar', 'star')}
        <div class="chk"><span>on pace for</span><b data-q-pace></b></div>
        <div class="chk"><span>run rate</span><b data-q-rate></b></div>
        <div class="rules">${hl(`beat: the stock rises and +${Math.round(CORP.beatBonus * 100)}% output for good · miss: the stock falls · every beat in a row raises the bar`)}</div>
      </div>
    </div>
    ${planHtml(game, plan)}
    <div class="mkt"><span class="k">cash</span><span data-q-cash></span><span class="k">beats</span><span data-q-beats></span></div>
    ${c.reports.length ? `<div class="grp"># stock</div>${stockChart(c.reports, c.stock)}` : ''}
    <div class="grp"># last quarters</div>${reports}`;
}

/** What the round panel remembers about founding again: the traits, industry and term sheets picked, and whether the button is armed. */
export interface FoundView {
  trait: FounderTraitId | null;
  /** The second trait, with the founder tree's `cotrait` node. */
  second: FounderTraitId | null;
  industry: IndustryId | null;
  terms: TermId[];
  armed: boolean;
}

export const newFoundView = (): FoundView => ({ trait: null, second: null, industry: null, terms: [], armed: false });

/** After the true ending: sell up and found a new company, with a trait (two with the tree), in an industry, under term sheets. */
function foundHtml(game: Game, view: FoundView): string {
  const s = game.state;
  if (!canFound(s)) return '';
  const exit = exitValue(s);
  const picked = FOUNDER_TRAITS.find((t) => t.id === view.trait);
  const second = FOUNDER_TRAITS.find((t) => t.id === view.second);
  const two = traitsPerFounding(s) > 1;
  const open = industriesOpen(s);
  const industry = open.find((i) => i.id === view.industry);
  const industries = INDUSTRIES.map((i) =>
    open.includes(i)
      ? `<button class="pj" role="radio" data-industry="${i.id}" aria-checked="${i.id === view.industry}">${esc(i.name.toLowerCase())}${s.founder.records[i.id] ? ` <small>heat ${s.founder.records[i.id]!.heat}</small>` : s.founder.played.includes(i.id) ? '' : ' <small>new</small>'}</button>`
      : `<button class="pj lk" disabled title="opens in more/founder">${esc(i.name.toLowerCase())} <small>locked</small></button>`,
  ).join('');
  const chips = FOUNDER_TRAITS.map((t) => `<button class="pj" role="radio" data-trait="${t.id}" aria-checked="${t.id === view.trait}">${esc(t.name)}</button>`).join('');
  const seconds = FOUNDER_TRAITS.map((t) => `<button class="pj" role="radio" data-second="${t.id}" aria-checked="${t.id === view.second}"${t.id === view.trait ? ' disabled' : ''}>${esc(t.name)}</button>`).join('');
  const terms = termsOpen(s);
  const heat = heatOf(view.terms);
  const termChips = terms.map((t) => `<button class="pj" role="checkbox" data-term="${t.id}" aria-checked="${view.terms.includes(t.id)}">${esc(t.name)} <small>+${t.heat}</small></button>`).join('');
  const signed = view.terms.map((id) => findTerm(id)).filter((t) => !!t);
  const ready = !!picked && !!industry && (!two || (!!second && second !== picked));
  const what = ready ? `found a ${esc(industry!.name.toLowerCase())} startup${heat ? ` at heat ${heat}` : ''}` : two ? 'pick two traits and an industry first' : 'pick a trait and an industry first';
  return `<div class="cmd gap"><span><span class="ps">$</span> ./found-a-new-startup.sh</span><span class="aside">exit ${s.founder.exits + 1}</span></div>
    <div class="pr fund"><div class="prh">
      <h3>Sell up and start again</h3>
      <div class="chk"><span>this company sells for</span><b class="h h-star">${exit.rep} reputation</b></div>
      <div class="rules">${hl(`the chart is yours: there is nothing left to buy. sell it for reputation (${REP.base}, ${Math.round(REP.perHeat * 100)}% more per point of heat it was founded at${exit.first ? ', and half again as the first sold in its industry' : ''}) and it is open-sourced as a library. from the next one on, every round, the ipo, every rival bought and every quarter beaten pay reputation too. found the next with ${two ? 'two traits' : 'one trait'}. you keep your trophies and the stats behind them, adopted rfcs, stack mastery, the workflows earned by shipping, every trait from before and everything in more/founder. everything the company was starts over, in the industry you pick, by its rules and the term sheets you sign.`)}</div>
    </div>
    <div class="proj" role="radiogroup" aria-label="Founder trait"><div class="cm">you start the next one as</div><div class="pjs">${chips}</div>
      <small>${picked ? hl(picked.rule) : 'pick a trait'}</small></div>
    ${two ? `<div class="proj" role="radiogroup" aria-label="Second trait"><div class="cm">and as</div><div class="pjs">${seconds}</div><small>${second ? hl(second.rule) : 'pick a second trait'}</small></div>` : ''}
    <div class="proj" role="radiogroup" aria-label="Industry"><div class="cm">the next company makes</div><div class="pjs">${industries}</div>
      <small>${industry ? hl(`${industry.blurb.toLowerCase()} · ${industry.rules.join(' · ')}`) : 'pick an industry'}</small></div>
    <div class="proj" role="group" aria-label="Term sheets"><div class="cm">term sheets to sign · heat <b class="h h-star">${heat}</b> · reputation x${fmt(1 + REP.perHeat * heat)}</div><div class="pjs">${termChips}</div>
      <small>${signed.length ? hl(signed.map((t) => `${t!.name}: ${t!.rule}`).join(' · ')) : 'optional: each makes the next company harder for its whole life, and pays for it when it sells'}</small></div>
    <button class="shipbtn${view.armed ? ' arm' : ready ? ' ready' : ''}" data-found${ready ? '' : ' disabled'}>${view.armed ? 'confirm: this company ends here. found the next one?' : what}</button></div>`;
}

/** The term sheets on offer for the next round: a cheque for a share of the company, each with its own output. */
function offerPicker(s: GameState, picked: FundingOfferId): string {
  const chips = FUNDING.offers.map(
    (o) => `<button class="pj" role="radio" data-offer="${o.id}" aria-checked="${o.id === picked}">${esc(o.name)} <small data-offer-amount="${o.id}">${fmtMoney(offerAmount(s, o.id))}</small></button>`,
  );
  const o = findOffer(picked);
  return `<div class="proj" role="radiogroup" aria-label="Term sheet"><div class="cm">the term sheet</div><div class="pjs">${chips.join('')}</div>
    <small>${hl(`sell ${Math.round(o.share * 100)}% of the company · x${o.output} output for good · you'd own ${Math.round(s.ownership * (1 - o.share) * 100)}% after`)}</small></div>`;
}

export function renderRound(game: Game, stack: LanguageId | null = null, found: FoundView = newFoundView(), plan: PlanId | null = null, offer: FundingOfferId = 'standard'): string {
  const s = game.state;
  const public_ = s.round >= FUNDING.maxRounds;
  let html = '';
  html += public_
    ? earnings(game, plan)
    : `<div class="cmd"><span><span class="ps">$</span> cat ~/cap-table.md</span><span class="aside">${roundName(s.round).toLowerCase()} · you own ${Math.round(s.ownership * 100)}%</span></div>
    <div class="pr fund">
      <div class="prh">
        <h3>${roundName(s.round + 1)} round</h3>
        <div class="chk"><span>stars since the last round</span><b data-fund-text></b></div>
        ${cssBar('data-fund-bar', 'star')}
        <div class="chk"><span>valuation</span><b data-fund-value></b></div>
        <div class="rules">${hl(`cash for a share of the company · more output for good · new packages · a rewrite in the stack you pick`)}</div>
      </div>
      ${offerPicker(s, offer)}
      ${stackPicker(s, stack, 'the rewrite is in')}
      <button class="shipbtn" data-raise></button>
    </div>`;
  if (s.round > 0 || fundingVisible(s)) {
    html += `<div class="grp"># company <span class="aside2"><b class="h h-star" data-cash></b> in the bank</span></div>`;
    if (!companyPerksOpen(s)) html += `<p class="caveat">${hl('# company perks open with the seed round, bought with cash.')}</p>`;
    for (const p of COMPANY_PERKS)
      html += `<div class="perk co" data-co="${p.id}">
        <div><span class="nm">${p.name}</span> <span class="lv"></span><small class="ps2">${hl(p.summary)}</small></div>
        <button class="buy star perkbuy" data-buyco="${p.id}"><span class="bq"></span><span class="bc"></span></button>
      </div>`;
  }
  const ind = industryOf(s);
  if (ind.id !== 'devtools') html += `<p class="caveat">${hl(`# ${ind.name.toLowerCase()}: ${ind.rules.join(' · ')}`)}</p>`;
  return html + foundHtml(game, found);
}

export const roundKey = (game: Game): string => `${game.state.round}|${fundingVisible(game.state)}|${game.state.corp.quarter}|${game.state.corp.reports.length}|${game.state.corp.monopolyAt > 0}|${game.state.corp.plan}|${game.state.ownership}`;

export const roundHelp = (game: Game): string =>
  game.state.round >= FUNDING.maxRounds
    ? hl(
        `every ${fmt(Math.round((quarterSeconds(game.state) / 60) * 10) / 10)} minutes of play is a quarter (time away doesn't run the clock, but its revenue still comes in). each user brings in $${CORP.revenuePerUser} a quarter. the board's guidance is the last quarter's revenue (or the run rate, if higher) plus ${Math.round((CORP.growth - 1) * 100)}%, and ${Math.round(CORP.streakStep * 100)}% more for every beat in a row; while users are still multiplying it expects ${Math.round(CORP.trendWeight * 100)}% of last quarter's growth to carry on instead (up to ${CORP.trendCap} times the run rate). once a quarter you can pick a plan: raise prices to make the number, pay for marketing, or buy back shares. a beat raises the stock and adds ${Math.round(CORP.beatBonus * 100)}% to all output for good; a miss only costs the stock. cash buys rivals in co/market, cheaper when the stock is high.`,
      )
    : hl(
        `a round resets stars, dotfiles, releases and packages. you keep the team, cash, achievements, TODO bonuses and scripts. investors value the company at ${FUNDING.valuationQuarters} quarters of its revenue (users × $${CORP.revenuePerUser} a quarter), and each round you pick a term sheet: ${FUNDING.offers.map((o) => `${o.name} sells ${Math.round(o.share * 100)}% for x${o.output} output`).join(', ')}. the cheque goes in the bank, for company perks, hires and payroll; the share you keep pays when you sell the company. you also get new packages and a rewrite in the stack you pick: each has its own rules, for the whole run. rounds go seed, series a, b, c, then the ipo.`,
      );

export function refreshRound(game: Game, root: HTMLElement, armed: boolean, stack: LanguageId | null = null, offer: FundingOfferId = 'standard'): void {
  const s = game.state;
  if (s.round >= FUNDING.maxRounds) return refreshEarnings(game, root);
  const needed = starsForNextRound(s);
  setHtml(root.querySelector('[data-fund-text]'), `${tint('star', fmt(s.stars))} / ${tint('star', fmt(needed))}`);
  setBar(root.querySelector('[data-fund-bar]'), s.stars / needed);
  setHtml(root.querySelector('[data-fund-value]'), tint('star', fmtMoney(valuation(s))));
  for (const o of FUNDING.offers) setText(root.querySelector(`[data-offer-amount="${o.id}"]`), fmtMoney(offerAmount(s, o.id)));
  const raise = root.querySelector<HTMLButtonElement>('[data-raise]');
  if (raise) {
    const ready = canRaise(s);
    raise.disabled = !ready;
    raise.classList.toggle('arm', armed && ready);
    raise.classList.toggle('ready', !armed && ready);
    setText(
      raise,
      ready
        ? armed
          ? `confirm: reset stars, dotfiles and releases for ${stackName(pickedStack(s, stack))}?`
          : `raise the ${roundName(s.round + 1)} round: ${fmtMoney(offerAmount(s, offer))} for ${Math.round(findOffer(offer).share * 100)}%`
        : `needs ${fmt(needed - s.stars)} more stars`,
    );
  }
  refreshCompany(game, root);
}

function refreshEarnings(game: Game, root: HTMLElement): void {
  const s = game.state;
  const c = s.corp;
  const pace = quarterProjection(s);
  const off = c.guidance > 0 ? Math.round((pace / c.guidance - 1) * 100) : 0;
  setHtml(root.querySelector('[data-q-stock]'), `stock ${tint('star', fmt(c.stock))}`);
  setText(root.querySelector('[data-q-left]'), `${clock(quarterLeft(s))} left`);
  setHtml(root.querySelector('[data-q-rev]'), `${tint('star', fmtMoney(c.revenue))} / ${fmtMoney(c.guidance)}`);
  setBar(root.querySelector('[data-q-bar]'), c.guidance > 0 ? c.revenue / c.guidance : 0);
  setHtml(root.querySelector('[data-q-pace]'), `${fmtMoney(pace)} ${off >= 0 ? `<span class="ok">beat by ${off}%</span>` : `<span class="bad">miss by ${-off}%</span>`}`);
  setHtml(root.querySelector('[data-q-rate]'), `${fmtMoney(quarterRunRate(s))} a quarter <span class="cm">· ${fmt(s.market.users)} users × $${CORP.revenuePerUser}</span>`);
  setHtml(root.querySelector('[data-q-cash]'), `${tint('star', fmtMoney(s.cash))} <span class="cm">· buys rivals in co/market</span>`);
  setHtml(root.querySelector('[data-q-beats]'), `${fmt(c.beats)} · ${c.streak} in a row · output x${fmtMul(corpMultiplier(s))} <span class="cm">with acquisitions</span>`);
  refreshCompany(game, root);
}

function refreshCompany(game: Game, root: HTMLElement): void {
  const s = game.state;
  setText(root.querySelector('[data-cash]'), fmtMoney(s.cash));
  for (const p of COMPANY_PERKS) {
    const row = root.querySelector<HTMLElement>(`[data-co="${p.id}"]`);
    if (!row) continue;
    const level = companyLevel(s, p.id);
    const status = companyPerkStatus(s, p);
    const cost = companyPerkCost(s, p, level);
    setText(row.querySelector('.lv'), `${level}/${p.maxLevel}`);
    starButton(row.querySelector<HTMLButtonElement>('button')!, status === 'locked' ? 'expensive' : status, status === 'locked' ? 0 : s.cash, cost, `lvl ${level + 1}`, status === 'locked' ? 'seed' : fmtMoney(cost));
  }
}
