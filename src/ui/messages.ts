import { BOSSES, CHALLENGE, CORP, DEBT, EFFECTS, FOUNDER, MARKET, MASTERY, MILESTONE, ROADMAP, ROLES, STACKS, TEAM, TRAITS, packageName, type EffectId, type ForkDef, type LanguageId, type UpgradeKind } from '../core/content';
import { starBonus } from '../core/economy';
import type { GameEvent } from '../core/game';
import { mailDef } from '../core/mail';
import { findChallenge } from '../core/major';
import { masteryLabel } from '../core/mastery';
import { clock, fmt, fmtDuration, fmtMul, fmtMoney } from '../core/num';
import { questText } from '../core/quests';
import { actionLabel, triggerLabel } from '../core/rules';
import type { ShipResult } from '../core/ship';
import type { QuestReward, SprintResult } from '../core/state';
import { unlockPath } from './nav';

export { packageName };

/** How a log line is tagged in the editor: [ ok ], [warn], [fail], [info] or a $ prompt. */
export type LogKind = 'ok' | 'warn' | 'err' | 'info' | 'cmd';
export interface LogLine {
  kind: LogKind;
  text: string;
}

export const LOG_TAGS: Record<LogKind, string> = { ok: '[ ok ]', warn: '[warn]', err: '[fail]', info: '[info]', cmd: '$' };

export const scriptFile = (id: EffectId): string => EFFECTS[id].file ?? id;


export function rewardText(r: QuestReward): string {
  if (r.kind === 'script') return `+1 ${scriptFile(r.script)}`;
  const pct = Math.round(r.amount * 100);
  return { tap: `+${pct}% per tap`, auto: `+${pct}% automation`, bug: `+${pct}% bug rewards`, sprint: `+${pct}% sprint rewards` }[r.kind];
}

export const stackName = (id: LanguageId): string => STACKS.find((x) => x.id === id)?.name ?? id;

function challengeLines(c: ShipResult['challenge']): LogLine[] {
  if (!c) return [];
  const def = findChallenge(c.id);
  if (!c.done) return [{ kind: 'info', text: `${def.name} shipped short of its goal: no reward this time` }];
  const lines: LogLine[] = [
    c.first
      ? { kind: 'ok', text: `challenge complete: ${def.name}. ${def.reward}` }
      : { kind: 'ok', text: `${def.name} cleared again (${c.level}/${CHALLENGE.maxLevel}): its reward grows` },
  ];
  if (c.record && !c.first) lines.push({ kind: 'ok', text: `new fastest clear of challenge/${def.branch}` });
  return lines;
}

/** Turns game events into log lines printed in the editor. */
export function describe(e: GameEvent): LogLine[] {
  switch (e.type) {
    case 'achievement':
      return [{ kind: 'ok', text: `achievement unlocked: ${e.achievement.name} (+1% output)` }];
    case 'purchase': {
      const { upgrade, count, upgradeAt } = e.purchase;
      const lines: LogLine[] = [{ kind: 'cmd', text: `npm i ${packageName(upgrade.name)}${count > 1 ? ` --count ${count}` : ''}` }];
      if (upgradeAt) lines.push({ kind: 'info', text: `${packageName(upgrade.name)} reached ${upgradeAt} installed: pick its upgrade in pkgs` });
      return lines;
    }
    case 'perk':
      return [{ kind: 'cmd', text: `git commit ~/dotfiles/${e.perk.file} -m "level ${e.level}"` }];
    case 'script':
      return [{ kind: 'cmd', text: `./${e.effect.file} (${e.effect.description}, ${e.effect.durationS}s)` }];
    case 'effectEnded':
      return [{ kind: 'info', text: `${EFFECTS[e.id].file ?? e.id} finished` }];
    case 'sprintStarted':
      return [{ kind: 'info', text: `sprint started: ${e.sprint.id} "${e.sprint.title}", ${fmt(e.sprint.target)} lines in ${clock(e.sprint.durationS)}` }];
    case 'sprintEnded':
      return [
        e.result.ok
          ? { kind: 'ok', text: `${e.result.ticketId} merged, +${fmt(e.result.reward)} lines${e.result.script ? `, found ${scriptFile(e.result.script)}` : ''}` }
          : { kind: 'err', text: `${e.result.ticketId} missed its deadline, lines kept` },
      ];
    case 'bugSquashed':
      return [{ kind: 'ok', text: `${e.auto ? 'on-call squashed' : 'squashed'} bug #${e.total}, +${fmt(e.reward)} lines` }];
    case 'bugEscaped':
      return [{ kind: 'warn', text: 'a bug slipped into production' }];
    case 'bugCaught':
      return [{ kind: 'ok', text: 'the test suite caught a bug before it reached production' }];
    case 'incidentSpawned':
      if (e.incident.kind === 'coffee') return [{ kind: 'info', text: 'someone brewed coffee. grab it before it goes cold' }];
      if (e.incident.kind === 'outage') return [{ kind: 'warn', text: `prod is down! tap the key ${e.incident.needed} times to hotfix` }];
      return [{ kind: 'warn', text: 'merge conflict in main.ts: pick the side that compiles' }];
    case 'incidentEnded':
      if (e.outcome === 'caught') return [{ kind: 'ok', text: `coffee: x${EFFECTS.coffee.allMul} everything for ${EFFECTS.coffee.durationS}s` }];
      if (e.outcome === 'fixed') return [{ kind: 'ok', text: `hotfix deployed, +${fmt(e.reward ?? 0)} lines` }];
      if (e.outcome === 'resolved') return [{ kind: 'ok', text: `conflict resolved, +${fmt(e.reward ?? 0)} lines` }];
      if (e.outcome === 'wrong') return [{ kind: 'err', text: 'that side did not compile. conflict reverted' }];
      return [{ kind: 'info', text: e.kind === 'coffee' ? 'the coffee went cold' : e.kind === 'outage' ? 'prod recovered on its own' : 'someone else resolved the conflict' }];
    case 'questDone':
      return [{ kind: 'ok', text: `TODO done: ${questText(e.quest)} (${rewardText(e.quest.reward)})` }];
    case 'milestoneDone':
      return [{ kind: 'ok', text: `release milestone done: this release ships with +${Math.round(MILESTONE.shipBonus * 100)}% stars (at least ${e.milestone.stars})` }];
    case 'unlocked':
      return [{ kind: 'info', text: `unlocked: ${unlockPath(e.tab)}` }];
    case 'checkIn':
      return [{ kind: 'ok', text: `day ${e.checkIn.count} streak: +${fmt(e.checkIn.lines)} lines${e.checkIn.script ? ` and ${scriptFile(e.checkIn.script)}` : ''}` }];
    case 'shipped': {
      const cov = e.result.coverage !== null ? ` at ${Math.round(e.result.coverage * 100)}% coverage` : '';
      const lines: LogLine[] = [...challengeLines(e.result.challenge), { kind: 'ok', text: `${e.auto ? 'release.yml ' : ''}shipped v${e.result.version}${e.result.seconds !== null ? ` after ${fmtDuration(e.result.seconds)}` : ''}${cov}, +${fmt(e.result.stars)} star${e.result.stars > 1 ? 's' : ''}, output x${fmtMul(starBonus(e.totalStars))}` }];
      if (e.result.next.id !== 'webapp' || e.result.shipped.id !== 'webapp') lines.push({ kind: 'cmd', text: `git init ~/${e.result.next.dir} (${e.result.next.rules.join(', ')})` });
      return lines;
    }
    case 'forkChosen':
      return [{ kind: 'cmd', text: `npm update ${packageName(e.upgrade.name)} --${e.fork.id} (${forkSummary(e.fork, e.upgrade.kind)})` }];
    case 'refactored':
      return [{ kind: 'ok', text: `refactored: ${Math.round(e.refactor.cleared)}% tech debt cleared for ${fmt(e.refactor.cost)} lines` }];
    case 'debtHigh':
      return [{ kind: 'warn', text: `tech debt passed ${DEBT.warnAt}%: automation is slowing down. refactor from pkgs` }];
    case 'applicant':
      return [{ kind: 'info', text: `${e.dev.name} (${TRAITS[e.dev.trait].label}) applied to join the team: see co/team` }];
    case 'hired':
      return [{ kind: 'ok', text: `${e.dev.name} joined the team: ${fmtMoney(e.cost)} signing bonus` }];
    case 'assigned':
      return [{ kind: 'cmd', text: `assign ${e.dev.name} --to ${ROLES[e.dev.role].label} (${ROLES[e.dev.role].summary})` }];
    case 'letGo':
      return [{ kind: 'info', text: `${e.dev.name} left the team` }];
    case 'bossIncoming':
      return [{ kind: 'err', text: `${BOSSES[e.boss.kind].name}: ${BOSSES[e.boss.kind].intro}. engage, or sit it out` }];
    case 'bossIgnored':
      return [{ kind: 'info', text: `${BOSSES[e.kind].name.toLowerCase()}: someone else dealt with it` }];
    case 'bossEngaged':
      return [{ kind: 'warn', text: `war room open: ${BOSSES[e.boss.kind].stages.length} stages` }];
    case 'bossStage':
      return [{ kind: 'ok', text: `stage ${e.stage + 1} cleared: ${BOSSES[e.kind].stages[e.stage].label}, +${fmt(e.reward)} lines` }];
    case 'bossWon':
      return [{ kind: 'ok', text: `${BOSSES[e.kind].name.toLowerCase()} resolved: +${fmt(e.reward)} lines, ${e.scripts.map(scriptFile).join(' and ')}, ${DEBT.bossBeaten} tech debt` }];
    case 'bossFailed':
      return [{ kind: 'err', text: `${BOSSES[e.kind].name.toLowerCase()} got away at stage ${e.stage + 1}: +${DEBT.bossFailed} tech debt` }];
    case 'autoInstalled':
      // Packages are re-installed after every release, so automatic installs stay out of the log.
      return [];
    case 'promoted':
      return [{ kind: 'ok', text: `promoted to ${e.title}` }];
    case 'workflowUnlocked':
      return [{ kind: 'ok', text: `new workflow: .github/workflows/${e.workflow.file} (${e.workflow.summary}). switch it off in ship/auto` }];
    case 'majorCut':
      return [
        { kind: 'ok', text: `cut v${e.result.version}: ${fmt(e.result.starsBanked)} stars banked for +${fmt(e.result.xp)} xp` },
        { kind: 'cmd', text: `git init --lang ${stackName(e.result.stack).toLowerCase()} (v${e.result.version} is written in ${stackName(e.result.stack)})` },
      ];
    case 'skill':
      return [{ kind: 'cmd', text: `echo "${e.skill.name} (level ${e.level})" >> ~/resume.md` }];
    case 'challengeStarted':
      return [{ kind: 'cmd', text: `git switch -c challenge/${e.challenge.branch}` }, { kind: 'warn', text: `${e.challenge.name}: ${e.challenge.restriction}. ship with the goal met for ${e.challenge.reward}` }];
    case 'challengeAbandoned':
      return [{ kind: 'info', text: `challenge/${findChallenge(e.id).branch} abandoned` }];
    case 'reviewed': {
      const n = e.news;
      const back = n.regained >= 1 ? `, ${fmt(n.regained)} came back` : n.lost >= 1 ? `, ${fmt(n.lost)} went to rivals` : '';
      const lines: LogLine[] = [{ kind: 'ok', text: `reviews are in: ${n.review.toFixed(1)}★, +${fmt(n.newUsers)} users${back}${n.fit ? ` (fits the roadmap: +${Math.round((ROADMAP.fitUsers - 1) * 100)}%)` : ''}` }];
      if (n.award) lines.push({ kind: 'ok', text: `award: ${n.award}. ${n.critic.outlet} now rates this kind of app acclaimed` });
      for (const r of n.overtook) lines.push({ kind: 'ok', text: `overtook ${r.name} in the charts, found ${MARKET.overtakeScripts} scripts` });
      for (const h of n.headlines) lines.push({ kind: 'info', text: `${h.outlet}: ${h.text}` });
      return lines;
    }
    case 'market': {
      const n = e.news;
      if (n.kind === 'launch') return [{ kind: 'warn', text: `${n.rival.name} launches in ${clock(MARKET.launch.warningMs / 1000)}: ship first to steal the headline` }, { kind: 'info', text: `${n.headline.outlet}: ${n.headline.text}` }];
      if (n.kind === 'stale') return [{ kind: 'warn', text: `no update for ${MARKET.graceMinutes} minutes: users are drifting to rivals` }, { kind: 'info', text: `${n.headline.outlet}: ${n.headline.text}` }];
      return [{ kind: n.kind === 'overtaken' ? 'warn' : 'info', text: `${n.headline.outlet}: ${n.headline.text}` }];
    }
    case 'news':
      return [{ kind: 'info', text: `${e.headline.outlet}: ${e.headline.text}` }];
    case 'raised':
      return [
        { kind: 'ok', text: `${e.result.name} round closed (${e.result.offer.name}): ${fmtMoney(e.result.amount)} for ${Math.round(e.result.offer.share * 100)}% of the company, x${e.result.offer.output} output for good. you own ${Math.round(e.result.ownership * 100)}%` },
        { kind: 'cmd', text: `git init --lang ${stackName(e.result.stack).toLowerCase()} (${e.result.ipo ? 'the company is public' : 'the rewrite begins'})` },
      ];
    case 'companyPerk':
      return [{ kind: 'cmd', text: `board approve ${e.perk.name} --level ${e.level}` }];
    case 'mail': {
      const def = mailDef(e.item.id);
      return def ? [{ kind: 'info', text: `new mail from ${def.from}: "${def.subject}" (co/mail)` }] : [];
    }
    case 'mailAnswered':
      return [{ kind: 'cmd', text: `reply "${e.answer.option.label}" (${e.answer.outcome})` }];
    case 'offline':
      return [{ kind: 'info', text: `while you were away your team wrote ${fmt(e.lines)} lines` }];
    case 'issuesFiled':
      return e.kinds.length > 1 ? [{ kind: 'info', text: `users filed ${e.kinds.length} issues: co/issues` }] : [];
    case 'triaged': {
      const t = e.triage;
      const parts = [`+${fmt(t.lines)} lines`];
      if (t.debt) parts.push(`${t.debt} tech debt`);
      if (t.review > 0) parts.push(`+${t.review.toFixed(1)}★ on the next review`);
      if (t.users >= 1) parts.push(`+${fmt(t.users)} users`);
      return [{ kind: e.auto ? 'info' : 'ok', text: `${e.auto ? 'triage.yml ' : ''}closed ${t.closed} issue${t.closed === 1 ? '' : 's'}: ${parts.join(', ')}` }];
    }
    case 'quarter': {
      const r = e.report;
      const surprise = r.guidance > 0 ? Math.round((r.revenue / r.guidance - 1) * 100) : 0;
      return [
        r.beat
          ? { kind: 'ok', text: `Q${r.quarter}: ${fmtMoney(r.revenue)} revenue, beat guidance by ${surprise}%. stock ${fmt(r.stock)}, +${Math.round(CORP.beatBonus * 100)}% output for good` }
          : { kind: 'warn', text: `Q${r.quarter}: ${fmtMoney(r.revenue)} revenue, missed guidance by ${-surprise}%. stock ${fmt(r.stock)}` },
        { kind: 'info', text: `${e.headline.outlet}: ${e.headline.text}` },
      ];
    }
    case 'acquired':
      return [
        { kind: 'ok', text: `acquired ${e.acquisition.rival.name} for ${fmtMoney(e.acquisition.price)}: +${fmt(e.acquisition.users)} users` },
        { kind: 'info', text: `${e.headline.outlet}: ${e.headline.text}` },
      ];
    case 'autoForked':
      return [];
    case 'deployed': {
      const lines: LogLine[] = [{ kind: 'cmd', text: 'docker compose up -d' }];
      for (const p of e.deploy.found) lines.push({ kind: 'ok', text: `pattern built: ${p.name} (${p.rule})` });
      if (!e.deploy.found.length) lines.push({ kind: 'ok', text: `board deployed: ${e.deploy.links.length} link${e.deploy.links.length === 1 ? '' : 's'}, ${e.deploy.patterns.length} pattern${e.deploy.patterns.length === 1 ? '' : 's'}` });
      return lines;
    }
    case 'rfcStarted':
      return [{ kind: 'info', text: `rfc opened for discussion: ${e.rfc.title} (${e.hours}h, playing or away)` }];
    case 'rfcAdopted':
      return [{ kind: 'ok', text: `rfc adopted: ${e.rfc.title}. ${e.rfc.rule}, for good` }];
    case 'pulls':
      return [{ kind: 'info', text: `${e.pulls.options.length} pull requests opened while you were away: merge one in co/mail` }];
    case 'pullMerged':
      return [{ kind: 'cmd', text: `gh pr merge "${e.result.pull.title}"` }, { kind: 'ok', text: `merged @${e.result.pull.author}'s pull request${e.result.scripts.length ? `: found ${e.result.scripts.map(scriptFile).join(', ')}` : ''}` }];
    case 'ruleFired':
      return [{ kind: 'info', text: `rule: ${triggerLabel(e.rule.when)} → ${actionLabel(e.rule.then)}` }];
    case 'hearing':
      return [{ kind: 'warn', text: `the purchase of ${e.rival.name} goes to an antitrust hearing. win it to close the deal` }];
    case 'hearingLost':
      return [{ kind: 'err', text: `the committee blocks the purchase of ${e.rival.name}, for now: the deal can be heard again in ${FOUNDER.hearingRetryMs / 60_000} minutes` }];
    case 'monopoly':
      return [{ kind: 'ok', text: 'every rival is yours. the chart is a list of one' }];
    case 'founded':
      return [{ kind: 'ok', text: `a new company, founded as ${e.result.trait.name}: ${e.result.trait.rule}. the last one sold for ${e.result.exit.rep} reputation` }];
    case 'devPromoted':
      return [{ kind: 'ok', text: `${e.promotion.dev.name} was promoted to ${e.promotion.title}${e.away ? ' while you were away' : ''}: +${Math.round(TEAM.levelBonus * 100)}% in every role` }];
    case 'mastery': {
      const name = stackName(e.stack);
      const lines: LogLine[] = [{ kind: 'ok', text: `${name} mastery ${masteryLabel(e.level)}: +${Math.round(MASTERY.bonusPerLevel * 100)}% all output, for good` }];
      if (e.perk) lines.push({ kind: 'info', text: `${name} taught you ${e.perk.name}: ${e.perk.rule} whenever you write in it` });
      return lines;
    }
    case 'planPicked':
      return [{ kind: 'cmd', text: `board approve --plan "${e.plan.name}" (${e.plan.rule})` }];
    case 'founderNode':
      return [{ kind: 'ok', text: `~/.founder/${e.node.branch}/${e.node.file}${Number.isFinite(e.node.maxLevel) && e.node.maxLevel > 1 ? ` level ${e.level}` : e.node.maxLevel === Infinity ? ` level ${e.level}` : ''}: ${e.node.summary}` }];
    case 'rep':
      return [{ kind: 'info', text: `+${fmt(Math.round(e.amount * 100) / 100)} reputation: ${e.reason === 'round' ? 'a round raised' : e.reason === 'ipo' ? 'the ipo' : e.reason === 'rival' ? 'a rival bought' : 'a quarter beaten'}` }];
    case 'payday':
      return e.payday.owed > 0
        ? [{ kind: 'warn', text: `payday for ${e.version}: paid ${fmtMoney(e.payday.paid)}, ${fmtMoney(e.payday.owed)} still owed. the team works at half speed until it's paid` }]
        : [{ kind: 'info', text: `payday for ${e.version}: ${fmtMoney(e.payday.paid)} in salaries` }];
    case 'backPaid':
      return [{ kind: 'ok', text: 'back pay cleared: the team is back to full speed' }];
    case 'libraryLevel':
      return [{ kind: 'ok', text: `github.com/you/${e.level.library.name} reached level ${e.level.level}: +${e.level.rep} reputation, and more of what it was good at, for good` }];
    default:
      return [];
  }
}

/** What a fork does, in words: "x2 output", "x1.4 output, +8% to all typing packages", ... */
export function forkSummary(f: ForkDef, kind: UpgradeKind): string {
  const parts = [`x${f.outputMul} output`];
  if (f.kindBonus) parts.push(`+${Math.round(f.kindBonus * 100)}% to all ${kind === 'tap' ? 'typing' : 'automation'} packages`);
  if (f.costMul) parts.push(`costs ${Math.round((1 - f.costMul) * 100)}% less`);
  return parts.join(', ');
}

export function sprintResultText(r: SprintResult): string {
  return r.ok
    ? `${r.ticketId} merged with ${clock(r.secondsLeft)} to spare: +${fmt(r.reward)} lines${r.script ? `, found ${scriptFile(r.script)}` : ''}`
    : `${r.ticketId} missed the deadline (${fmt(r.progress)} of ${fmt(r.target)} lines). no bonus, but every line you wrote still counts`;
}

/** A text progress bar like ██████░░░░ 60%, split so the empty part can be dimmed. */
export function textBar(fraction: number, width = 20): { done: string; rest: string; pct: string } {
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const n = Math.round(f * width);
  return { done: '█'.repeat(n), rest: '░'.repeat(width - n), pct: `${Math.floor(f * 100)}%` };
}

export const barHtml = (fraction: number, width = 20, withPct = true): string => {
  const b = textBar(fraction, width);
  return `${b.done}<span class="rest">${b.rest}</span>${withPct ? ` ${b.pct}` : ''}`;
};
