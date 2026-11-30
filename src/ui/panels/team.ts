import { DEV_LEVELS, PAYROLL, ROLE_IDS, ROLES, TEAM, TRAITS, type RoleId } from '../../core/content';
import { teamSlots, traitMultiplier } from '../../core/economy';
import type { Game } from '../../core/game';
import { fmtDuration, fmtMoney } from '../../core/num';
import { payrollPerMinute, revenuePerMinute, runwayMinutes, salary, unpaid } from '../../core/payroll';
import type { Developer, GameState } from '../../core/state';
import { devLevel, devTitle, hireCost, promotionProgress, teamFull } from '../../core/team';
import { esc, setText } from '../dom';
import { hl, tint } from '../hl';

/** ASCII portraits, three lines each. */
export const FACES: readonly string[][] = [
  [String.raw` .---. `, String.raw`( o.o )`, String.raw` '-^-' `],
  [String.raw` /^^^\ `, String.raw`( -_- )`, String.raw` \_~_/ `],
  [String.raw` _____ `, String.raw`[ o_o ]`, String.raw` |_=_| `],
  [String.raw` .-"-. `, String.raw`( ^.^ )`, String.raw` '-u-' `],
  [String.raw` ,___, `, String.raw`( O,O )`, String.raw` /)_)\ `],
  [String.raw` |\_/| `, String.raw`( o.o )`, String.raw`  >^<  `],
  [String.raw` .===. `, String.raw`( >_< )`, String.raw` '-o-' `],
  [String.raw` /"""\ `, String.raw`( o_O )`, String.raw` \_-_/ `],
];

export const face = (d: Developer): string => FACES[d.face % FACES.length].join('\n');
const pct = (x: number): string => `${Math.round(x * 100)}%`;

/** What a developer does in a role, with their trait. */
function roleEffect(d: Developer, role: RoleId = d.role): string {
  const m = traitMultiplier(d, role);
  switch (role) {
    case 'features':
      return `+${pct(TEAM.featuresAuto * m)} automation`;
    case 'sprints':
      return `+${pct(TEAM.sprintReward * m)} sprint rewards`;
    case 'oncall':
      return `${pct(TEAM.oncallTaps * m)} fewer taps in outages and boss fights`;
    case 'bugs':
      return `squashes ${pct(TEAM.bugAuto * m)} of bugs, +${pct(TEAM.bugReward * m)} bug rewards`;
    case 'refactor':
      return `-${(TEAM.refactorPerMinute * m).toFixed(1)} tech debt per minute`;
  }
}

/** A teammate: what they do, and a dropdown for their role (letting them go is in it too, with a confirm). */
function devRow(s: GameState, d: Developer, letGoArmed: boolean): string {
  const trait = TRAITS[d.trait];
  if (letGoArmed)
    return `<div class="mem arm">
      <div><span class="nm">${esc(d.name)}</span> · let ${esc(d.name)} go?<small>${hl('they leave the team for good')}</small></div>
      <div class="memb"><button class="act danger" data-letgo="${d.id}">let go</button><button class="act" data-keep>keep</button></div>
    </div>`;
  return `<div class="mem">
    <div><span class="nm">${esc(d.name)}</span> · ${devTitle(d)} · ${trait.label.toLowerCase()}<small>${hl(roleEffect(d))}</small><small class="cm">${d.cofounder ? 'co-founder: works for equity' : `${fmtMoney(salary(s, d))} a minute`} · <span data-dev-grow="${d.id}"></span></small></div>
    <label class="sel"><span class="vh">Role for ${esc(d.name)}</span><select data-role-of="${d.id}">
      ${ROLE_IDS.map((r) => `<option value="${r}"${d.role === r ? ' selected' : ''}>${ROLES[r].label}</option>`).join('')}
      <option value="letgo">let go…</option>
    </select></label>
  </div>`;
}

/** The applicant (if any) and the team with their roles. `letGoArmed`: the developer waiting for a confirm to leave. */
export function renderTeam(game: Game, letGoArmed: number | null): string {
  const s = game.state;
  let html = `<div class="cmd"><span><span class="ps">$</span> who</span><span class="aside">${tint('num', s.team.length)} of ${tint('num', teamSlots(s))} desks</span></div>`;
  const a = s.applicant;
  if (a) {
    const trait = TRAITS[a.trait];
    html += `<article class="appl">
      <div class="tag-a">applicant</div>
      <div><span class="nm">${esc(a.name)}</span> · ${trait.label.toLowerCase()}</div>
      <small>${hl(trait.blurb)}</small>
      <div class="memb"><button class="go hire" data-hire><span>hire</span><b data-hire-cost></b></button><button class="act" data-pass>pass</button></div>
      <small class="dim" data-hire-note></small>
    </article>`;
  } else html += '<div class="ck dim" data-next-applicant></div>';
  if (s.team.length === 0) html += '<div class="ck dim">nobody yet. hire the first applicant, then give them a role.</div>';
  if (s.team.length) html += `<div class="mkt pay"><span class="k">payroll</span><span data-payroll></span><span class="k">runway</span><span data-runway></span></div><small class="bad" data-unpaid hidden></small>`;
  for (const d of s.team) html += devRow(s, d, letGoArmed === d.id);
  return html;
}

/** What the `?` in team explains. */
export const teamHelp = (): string =>
  `<ul class="ach roles2">${ROLE_IDS.map((r) => `<li><span class="h h-name">${ROLES[r].label}</span> <small>· ${hl(ROLES[r].summary)} per new hire</small></li>`).join('')}</ul><p>${hl(`the team stays through every release, round and major version. traits multiply what a developer does in their role, and so does seniority: everyone starts ${DEV_LEVELS[0]} and is promoted after ${TEAM.levelMinutes.join(', ')} minutes on the team (time away counts at ${Math.round(TEAM.awayRate * 100)}%), each promotion adding ${Math.round(TEAM.levelBonus * 100)}% to their work. hiring costs a signing bonus in cash, and everyone draws a salary for every minute you play, set by their level and the company's round (each promotion adds ${Math.round(PAYROLL.levelStep * 100)}% to it). salaries build up and are paid on release day: every ship and major version. time away pays nobody. if a payday can't be covered the rest is owed as back pay, paid as soon as cash comes in, and until then the team works at ${Math.round(PAYROLL.unpaidStrength * 100)}%.`)}</p>`;

export function refreshTeam(game: Game, root: HTMLElement): void {
  const s = game.state;
  const now = game.now();
  const hire = root.querySelector<HTMLButtonElement>('[data-hire]');
  if (hire) {
    const cost = hireCost(s);
    const full = teamFull(s);
    const ok = !full && s.cash >= cost;
    hire.disabled = !ok;
    hire.classList.toggle('ok', ok);
    setText(hire.querySelector('[data-hire-cost]'), fmtMoney(cost));
    const pay = s.applicant ? salary(s, s.applicant) : 0;
    setText(root.querySelector('[data-hire-note]'), full ? 'every seat is taken: let someone go first' : `then ${fmtMoney(pay)} a minute in salary · ${fmtMoney(s.cash)} in the bank`);
  }
  const perMinute = payrollPerMinute(s);
  const income = revenuePerMinute(s);
  setText(root.querySelector('[data-payroll]'), `${fmtMoney(perMinute)}/min · revenue ${fmtMoney(income)}/min`);
  const runway = runwayMinutes(s);
  setText(root.querySelector('[data-runway]'), runway === Infinity ? 'revenue covers it' : `${fmtDuration(runway * 60)} of play`);
  const owed = root.querySelector<HTMLElement>('[data-unpaid]');
  if (owed) {
    owed.hidden = !unpaid(s);
    setText(owed, unpaid(s) ? `${fmtMoney(s.payroll.arrears)} owed in back pay: the team works at half speed until it's paid` : '');
  }
  for (const d of s.team) {
    const el = root.querySelector(`[data-dev-grow="${d.id}"]`);
    if (!el) continue;
    const p = promotionProgress(d);
    setText(el, p ? `${p.next} in ${fmtDuration(p.left)}` : 'as senior as it gets');
  }
  const next = root.querySelector('[data-next-applicant]');
  if (next) {
    const secs = Math.max(0, Math.ceil((s.nextApplicantAt - now) / 1000));
    setText(next, secs > 0 ? `next applicant in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : 'an applicant is on the way');
  }
}

/** Changes when the panel needs re-rendering. */
export const teamKey = (game: Game): string => {
  const s = game.state;
  return `${s.applicant?.id ?? '-'}|${s.team.map((d) => `${d.id}${d.role}${devLevel(d)}`).join(',')}|${teamSlots(s)}`;
};
