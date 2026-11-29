import { BOSSES, FOUNDER_TRAITS, MILESTONE, RULES, TERMS, TRAITS, type FounderTraitId, type IndustryId } from '../core/content';
import { language } from '../core/economy';
import { effectActive } from '../core/effects';
import { standing } from '../core/market';
import type { Game, GameEvent } from '../core/game';
import { mailDef } from '../core/mail';
import { clock, D, fmt, fmtMoney, fmtRate, setNotation, type Decimal } from '../core/num';
import { companyHeat, foundStartup, industryOf, type FoundPlan } from '../core/founder';
import { deserialize, exportSave, importSave, serialize } from '../core/save';
import { currentVersion } from '../core/ship';
import { rfcDone } from '../core/rfcs';
import { masteryLabel } from '../core/mastery';
import type { Platform } from '../platform';
import type { BackupKind, SaveMeta, SaveStore } from '../platform/saves';
import type { BackupRow } from './panels/settings';
import { BossView } from './boss';
import { BugView } from './bug';
import { $, prefersReducedMotion } from './dom';
import { Editor } from './editor';
import { EventLine } from './events';
import { Fx } from './fx';
import { Header } from './header';
import { IncidentView } from './incidents';
import { Keycap } from './keycap';
import { playEndingSplash, playMajorSplash, playMergeSplash, playMonopolySplash, playRoundSplash } from './merge';
import { describe, scriptFile, stackName, type LogKind } from './messages';
import { groupOf, unlockPath } from './nav';
import { Office } from './office';
import { Panels } from './panels';
import { pullsHtml } from './panels/pulls';
import { Screensaver } from './screensaver';
import { ScriptsRow } from './scripts';
import { createKeySounds } from './sound';
import { playWelcome, type WelcomeSummary } from './welcome';
import { Workspace } from './workspace';

declare const __APP_VERSION__: string;

/** Where this device remembers that the panel has the editor's room. */
const PANE_MAX_KEY = 'shipit.panemax';
const TICK_MS = 200;
const SAVE_MS = 5000;
const TYPING_MS = 700;
/** The line count bounces no closer together than this. */
const BUMP_GAP_MS = 90;
const BUMP: Keyframe[] = [{ transform: 'scale(1)' }, { transform: 'scale(1.035)' }, { transform: 'scale(1)' }];
/** Shorter absences (a reload, a quick app switch) are credited without the welcome-back screen. */
const WELCOME_MIN_S = 120;
/** Idle time before the screensaver starts. */
const SCREENSAVER_MS = 60_000;
/** Characters per second each teammate types in the editor. */
const GHOST_CHARS_PER_SECOND = 9;
const SKIN_THEME_COLOR: Record<string, string> = { pine: '#070f0c', phosphor: '#020803', amber: '#0b0700', paper: '#f3f0e8' };

const BOOT_LOG: [LogKind, string][] = [
  ['ok', 'booting ship-it'],
  ['ok', 'mounting /dev/coffee'],
  ['ok', 'loading rubber-duck drivers'],
  ['warn', 'no tests found (that is fine)'],
  ['info', 'ready: tap the key or type anything to write code'],
];

/** Characters typed per tap grow slowly with tap power, so the editor feels faster as you upgrade. */
const charsPerTap = (lines: Decimal): number => 6 + Math.min(12, Math.floor(lines.add(1).log10() * 3));
/** Automation types on its own, faster as output grows, capped so it stays readable. */
const autoCharsPerSecond = (perSecond: Decimal): number => (perSecond.gt(0) ? Math.min(30, 3 + perSecond.add(1).log10() * 9) : 0);

/** "5m", "3h", "2d": how long ago a backup was saved. */
function ageText(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m}m` : m < 48 * 60 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}

/** Wires the game to the screen: input, rendering, timers, dialogs and saving. */
export class App {
  private readonly editor: Editor;
  private readonly header: Header;
  private readonly panels: Panels;
  private readonly keycap: Keycap;
  private readonly bug: BugView;
  private readonly incidents: IncidentView;
  private readonly boss: BossView;
  private readonly fx: Fx;
  private readonly events: EventLine;
  private readonly scripts: ScriptsRow;
  private readonly workspace: Workspace;
  private readonly office: Office;
  private readonly saver: Screensaver;
  private readonly ide = $('.ide');
  private readonly root = $('.app');
  /** The panel has the editor's room (phones only; remembered on this device). */
  private paneMax = false;
  private readonly code = $('#code');
  private readonly keys = createKeySounds();
  private ghostBudget = 0;
  private lastInputAt = performance.now();
  private readonly counter = $('#loc');
  private charBudget = 0;
  private lastFrame = 0;
  private lastTapAt = 0;
  private bumpedAt = -Infinity;
  /** True while a splash (merge, welcome) is showing: pauses typing, bugs and incidents. */
  private dialogOpen = false;
  /** Set before a reload (import/reset) so the autosave can't overwrite the new save. */
  private frozen = false;

  constructor(
    private readonly game: Game,
    private readonly platform: Platform,
    private readonly saves: SaveStore,
  ) {
    const s = game.state;
    this.editor = new Editor({ lines: $('#lines'), live: $('#live'), minimap: $('#mini') }, { get: () => s.editorLine, set: (n) => (s.editorLine = n) });
    this.header = new Header(game);
    this.panels = new Panels(game, $('#panel'), $('#subtabs'), $('.bar'), {
      feedback: () => this.feedback('click'),
      settingsChanged: () => this.applySettings(),
      exportSave: () => {
        game.markExported();
        return exportSave(game.state, game.now());
      },
      importSave: (text) => this.replaceSave(text),
      resetSave: () => this.resetSave(),
      restoreBackup: (kind) => this.restoreBackup(kind),
      saveInfo: () => this.saveInfo(),
      copy: (text) => void navigator.clipboard?.writeText(text).catch(() => {}),
      hapticsSupported: platform.haptics.supported,
      version: `v${__APP_VERSION__}`,
      duck: () => this.workspace.pokeDuck(),
      found: (trait, industry, plan) => this.found(trait, industry, plan),
    });
    this.keycap = new Keycap(
      $<HTMLButtonElement>('#key'),
      $('.keywrap'),
      () => this.tap(),
      () => !this.dialogOpen,
      (key) => game.typed(key),
      () => {
        if (game.state.settings.sound) this.keys.release();
      },
    );
    this.fx = new Fx(this.ide);
    this.events = new EventLine($('#event'), game, document.getElementById('eventSay'));
    this.scripts = new ScriptsRow($('#scripts'), game, () => this.feedback('click'));
    this.bug = new BugView(this.code, () => game.squashBug(), (x, y) => this.fx.burst(this.code, x, y, 12, 'pbug'));
    this.incidents = new IncidentView(this.code, game, (text, kind) => this.editor.log(text, kind), () => s.editorLine);
    this.boss = new BossView(this.ide, game);
    this.workspace = new Workspace(game);
    this.office = new Office($('#office'), game);
    this.saver = new Screensaver($('#saver'), $('#saverTag'));
    // Any input wakes the screen.
    const woke = () => {
      this.lastInputAt = performance.now();
      this.saver.stop();
    };
    window.addEventListener('pointerdown', woke, true);
    window.addEventListener('keydown', woke, true);
    // The bar's ▴ gives the panel the editor's room. Storage can be missing (private mode, sandboxed frames).
    try {
      this.paneMax = localStorage.getItem(PANE_MAX_KEY) === '1';
    } catch {
      this.paneMax = false;
    }
    const toggle = $<HTMLButtonElement>('#paneMax');
    toggle.addEventListener('click', () => {
      this.paneMax = !this.paneMax;
      try {
        localStorage.setItem(PANE_MAX_KEY, this.paneMax ? '1' : '0');
      } catch {
        // Not remembered, then.
      }
      this.syncPaneMax();
    });
    this.syncPaneMax();
  }

  /** Shows the panel at full height, unless something in the editor needs the player: a boss or a merge conflict. */
  private syncPaneMax(): void {
    const s = this.game.state;
    const toggle = $<HTMLButtonElement>('#paneMax');
    toggle.setAttribute('aria-pressed', String(this.paneMax));
    toggle.textContent = this.paneMax ? '▾' : '▴';
    this.root.classList.toggle('panemax', this.paneMax && !s.boss && s.incident?.kind !== 'conflict');
  }

  /** Theme, motion and number format from settings. */
  applySettings(): void {
    const st = this.game.state.settings;
    const html = document.documentElement;
    html.dataset.skin = st.skin;
    html.classList.toggle('rm', st.reduceMotion);
    setNotation(st.notation);
    if (st.sound) this.keys.preload();
    this.applyStack();
  }

  /**
   * The workspace takes the colour of the stack this run is written in (settings can turn it off). COBOL goes further:
   * it runs on a green screen, scanlines and all, whatever theme is picked.
   */
  private applyStack(): void {
    const s = this.game.state;
    const st = s.settings;
    const html = document.documentElement;
    const stack = language(s).id;
    const greenScreen = st.stackTint && stack === 'cob';
    const skin = greenScreen ? 'phosphor' : st.skin;
    html.dataset.skin = skin;
    if (st.stackTint) html.dataset.stack = stack;
    else delete html.dataset.stack;
    html.classList.toggle('crt', st.scanlines || greenScreen);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', SKIN_THEME_COLOR[skin] ?? '#070f0c');
  }

  /** Sells the company and loads the next one (after the true ending). */
  private found(trait: FounderTraitId, industry: IndustryId, plan: FoundPlan): void {
    const g = this.game;
    const now = g.now();
    // The new company is worked out on a copy: the game on screen only changes once its save is kept somewhere.
    const next = deserialize(serialize(g.state, now), now);
    if (!next || !foundStartup(next, trait, now, industry, plan)) return;
    // Its progress starts from nothing, so it has to replace the old save on purpose (like an import), or the save
    // with the most progress would win the next load. The company left behind stays restorable from cfg.
    this.switchTo(serialize(next, now), 'found');
  }

  /** from: where the save came from (null for a new game); a returning player is credited the time away. */
  start(from: 'device' | 'cloud' | null): void {
    const returning = from !== null;
    const g = this.game;
    const s = g.state;
    this.applySettings();
    const summary: WelcomeSummary = {};
    g.on((e) => {
      if (e.type === 'offline' && !summary.away) summary.away = { lines: e.lines, seconds: e.seconds, rate: e.rate };
      if (e.type === 'devPromoted' && e.away) (summary.promotions ??= []).push(`${e.promotion.dev.name} → ${e.promotion.title}`);
      if (e.type === 'checkIn' && !summary.streak) summary.streak = { count: e.checkIn.count, lines: e.checkIn.lines, script: e.checkIn.script ? scriptFile(e.checkIn.script) : null };
    });
    g.on((e) => this.onEvent(e));

    this.editor.setLanguage(language(s).id);
    this.editor.prefill(16);
    if (returning) this.editor.log(from === 'cloud' ? `save loaded from your claude account, v${currentVersion(s)}` : `session restored on v${currentVersion(s)}`, 'ok');
    else for (const [kind, text] of BOOT_LOG) this.editor.log(text, kind);
    // The first load of a company just founded: say what the founder brought.
    if (returning && s.founder.exits > 0 && s.lifetime.lte(0)) {
      const trait = FOUNDER_TRAITS.find((t) => t.id === s.founder.traits[s.founder.traits.length - 1]);
      this.editor.log(`company ${s.founder.exits + 1}. you start as ${trait?.name ?? 'a founder'}${trait ? `: ${trait.rule}` : ''}. trophies, rfcs, stack mastery and workflows came with you`, 'ok');
      const industry = industryOf(s);
      if (industry.id !== 'devtools') this.editor.log(`this one is a ${industry.name.toLowerCase()} company: ${industry.rules.join(', ')}`, 'info');
      const heat = companyHeat(s);
      if (heat > 0) this.editor.log(`founded at heat ${heat}: ${s.founder.terms.map((id) => TERMS.find((t) => t.id === id)?.rule ?? id).join(', ')}`, 'warn');
      const lib = s.founder.libraries[s.founder.libraries.length - 1];
      if (lib) this.editor.log(`the last company is open source now: github.com/you/${lib.name}. reputation ${Math.floor(s.founder.rep)}, more/founder`, 'info');
    }
    this.watchSaves(returning);
    if (returning) g.creditTimeAway((g.now() - s.savedAt) / 1000);
    g.checkIn();

    this.panels.syncTabs();
    this.panels.render();
    g.tick();

    // Only worth a splash for a returning player with something to show.
    const worthShowing = returning && ((summary.away && summary.away.seconds >= WELCOME_MIN_S) || (summary.streak && summary.streak.count > 1));
    if (s.pulls && worthShowing) summary.pulls = { html: pullsHtml(g), merge: (i) => void g.mergePull(i) };
    if (worthShowing && s.settings.welcome) {
      this.dialogOpen = true;
      void playWelcome(summary).then(() => {
        this.dialogOpen = false;
        this.showEnding();
      });
    } else this.showEnding();

    window.setInterval(() => this.tick(), TICK_MS);
    window.setInterval(() => this.save(), SAVE_MS);
    this.platform.onHide(() => {
      this.save();
      void this.saves.flush();
    });
    requestAnimationFrame((t) => this.frame(t));
  }

  /** The true ending, once: when the last rival is bought (after the boss card has cleared). */
  private showMonopoly(): void {
    const g = this.game;
    const s = g.state;
    if (!s.corp.monopolyAt || s.corp.monopolySeen || this.dialogOpen) return;
    g.markMonopolySeen();
    this.save();
    this.dialogOpen = true;
    this.feedback('reward');
    void playMonopolySplash({
      seconds: Math.max(0, (g.now() - s.createdAt) / 1000),
      releases: s.stats.ships,
      stars: s.stats.starsEarned,
      lines: fmt(s.lifetime),
      users: s.market.users,
      rank: 1,
      bosses: s.stats.bossesBeaten,
      achievements: s.achievements.length,
      majors: s.stats.majors,
      app: s.market.appName,
      exits: s.founder.exits,
      quarters: s.corp.beats,
    }).then(() => {
      this.dialogOpen = false;
      this.panels.show('round');
    });
  }

  /** The ending at the IPO, once: right after going public, or on the first load of a save that already had. */
  private showEnding(): void {
    const g = this.game;
    const s = g.state;
    if (s.corp.endingSeen) return this.showMonopoly();
    if (!s.corp.ipoAt || this.dialogOpen) return;
    g.markEndingSeen();
    this.save();
    this.dialogOpen = true;
    this.feedback('reward');
    void playEndingSplash({
      seconds: Math.max(0, (g.now() - s.createdAt) / 1000),
      releases: s.stats.ships,
      stars: s.stats.starsEarned,
      lines: fmt(s.lifetime),
      users: s.market.users,
      rank: s.market.startedAt ? standing(s, g.now()).rank : 0,
      bosses: s.stats.bossesBeaten,
      achievements: s.achievements.length,
      majors: s.stats.majors,
      app: s.market.appName,
    }).then(() => (this.dialogOpen = false));
  }

  /** Bounces the line count, at most every BUMP_GAP_MS. */
  private bump(): void {
    const now = performance.now();
    if (now - this.bumpedAt < BUMP_GAP_MS || prefersReducedMotion() || typeof this.counter.animate !== 'function') return;
    this.bumpedAt = now;
    this.counter.animate(BUMP, { duration: 120, easing: 'ease-out' });
  }

  private tap(): void {
    this.lastTapAt = performance.now();
    this.game.tap();
  }

  /**
   * Key sound and haptic tick, each if enabled. tap: the big key going down (it plays its release
   * when let go); crit: a heavier press; reward: a quick run of keystrokes; click: any other button.
   */
  private feedback(kind: 'tap' | 'crit' | 'reward' | 'click'): void {
    const settings = this.game.state.settings;
    if (settings.sound) {
      if (kind === 'tap' || kind === 'crit') this.keys.press(kind === 'crit');
      else if (kind === 'reward') this.keys.run();
      else this.keys.stroke();
    }
    if (settings.haptics) kind === 'crit' || kind === 'reward' ? this.platform.haptics.success() : this.platform.haptics.tap();
  }

  private onEvent(e: GameEvent): void {
    for (const line of describe(e)) this.editor.log(line.text, line.kind);
    const tab = this.game.state.settings.tab;
    switch (e.type) {
      case 'tap':
        this.editor.type(e.auto ? 4 : charsPerTap(e.lines));
        if (e.auto) break;
        this.keycap.floater(e.lines, e.crit);
        if (e.crit) {
          this.editor.flashLive();
          this.fx.shake();
        }
        this.bump();
        this.feedback(e.crit ? 'crit' : 'tap');
        break;
      case 'sprintStarted':
      case 'backlogRefreshed':
      case 'script':
      case 'effectEnded':
        if (tab === 'sprints') this.panels.render();
        break;
      case 'sprintEnded':
        if (tab === 'sprints') this.panels.render();
        if (e.result.ok) this.feedback('reward');
        break;
      case 'achievement':
      case 'questDone':
      case 'milestoneDone':
        if (tab === 'todo') this.panels.render();
        if (e.type !== 'achievement') this.feedback('reward');
        if (e.type === 'achievement') this.events.push('star', 'achievement', `${e.achievement.name} · +1% output`);
        if (e.type === 'milestoneDone') this.events.push('star', 'milestone', `done · +${Math.round(MILESTONE.shipBonus * 100)}% stars when you ship`);
        break;
      case 'perk':
        if (tab === 'ship') this.panels.render();
        break;
      case 'unlocked': {
        this.panels.syncTabs(e.tab);
        const label = document.querySelector<HTMLElement>(`[data-group="${groupOf(e.tab)}"] .tl`);
        if (label) this.fx.scramble(label, 900);
        this.events.push('ok', 'unlocked', `new: ${unlockPath(e.tab)}`);
        break;
      }
      case 'refactored':
        this.feedback('reward');
        this.events.push('ok', 'refactored', `${Math.round(e.refactor.cleared)}% tech debt cleared`);
        break;
      case 'debtHigh':
        this.fx.shake();
        this.events.push('warn', 'tech debt', `${Math.round(e.debt)}% and climbing · refactor from pkgs`);
        break;
      case 'applicant':
        this.events.push('ok', 'applicant', `${e.dev.name} · ${TRAITS[e.dev.trait].label.toLowerCase()} · waiting in co`);
        break;
      case 'hired':
        this.feedback('reward');
        break;
      case 'mail': {
        const def = mailDef(e.item.id);
        if (def) this.events.push('ok', 'mail', `${def.subject} · ${def.from}`);
        break;
      }
      case 'bossIncoming':
        this.fx.shake();
        this.feedback('reward');
        this.boss.update();
        break;
      case 'bossEngaged':
      case 'bossStage':
        this.feedback('reward');
        this.fx.shake();
        this.boss.update();
        break;
      case 'bossIgnored':
        this.boss.update();
        break;
      case 'bossWon':
        this.boss.update();
        this.feedback('reward');
        this.fx.burst(this.code, this.code.clientWidth / 2, this.code.clientHeight / 2, 24, 'pwin');
        this.events.push('star', 'incident resolved', `${BOSSES[e.kind].name.toLowerCase()} · +${fmt(e.reward)} lines`, 4200);
        break;
      case 'bossFailed':
        this.boss.update();
        this.fx.shake();
        this.events.push('err', 'incident lost', `${BOSSES[e.kind].name.toLowerCase()} · ${e.kind === 'antitrust' ? 'the deal waits 5 minutes' : rfcDone(this.game.state, 'postmortems') ? 'blameless: nothing lost' : 'tech debt went up'}`, 4200);
        break;
      case 'deployed':
        this.feedback('reward');
        this.events.push(e.deploy.found.length ? 'star' : 'ok', e.deploy.found.length ? 'pattern' : 'deployed', e.deploy.found.length ? `${e.deploy.found.map((p) => p.name).join(', ')} · ${e.deploy.found[0].rule}` : `${e.deploy.links.length} links · ${e.deploy.patterns.length} patterns`, 4200);
        break;
      case 'rfcAdopted':
        this.feedback('reward');
        this.events.push('star', 'rfc adopted', `${e.rfc.title} · ${e.rfc.rule}`, 5200);
        if (tab === 'rfcs') this.panels.render();
        break;
      case 'pulls':
        this.events.push('ok', 'pull requests', `${e.pulls.options.length} waiting · merge one in co/mail`, 4200);
        if (tab === 'mail') this.panels.render();
        break;
      case 'pullMerged':
        this.feedback('reward');
        break;
      case 'hearing':
        this.events.push('warn', 'hearing', `${e.rival.name} · win it to close the deal`, 4200);
        break;
      case 'hearingLost':
        this.panels.render();
        break;
      case 'monopoly':
        this.save();
        void this.saves.flush();
        this.panels.render();
        // After the boss card has had its moment.
        window.setTimeout(() => this.showMonopoly(), 1400);
        break;
      case 'majorCut':
        this.save();
        void this.saves.flush();
        this.editor.setLanguage(language(this.game.state).id);
        this.applyStack();
        this.panels.syncTabs();
        this.panels.render();
        this.dialogOpen = true;
        this.feedback('reward');
        void playMajorSplash(e.result, this.game.state.xp).then(() => (this.dialogOpen = false));
        break;
      case 'reviewed':
        if (e.news.overtook.length || e.news.award) this.feedback('reward');
        if (e.news.award) this.events.push('star', 'award', `${e.news.award} · ${e.news.critic.outlet}`, 5200);
        if (tab === 'market') this.panels.render();
        break;
      case 'devPromoted':
        if (!e.away) this.events.push('ok', 'promoted', `${e.promotion.dev.name} is now ${e.promotion.title}`, 4200);
        if (tab === 'team') this.panels.render();
        break;
      case 'mastery':
        this.feedback('reward');
        this.events.push('star', 'mastery', `${stackName(e.stack).toLowerCase()} ${masteryLabel(e.level)}${e.perk ? ` · ${e.perk.name}: ${e.perk.rule}` : ' · more output, for good'}`, 5200);
        break;
      case 'libraryLevel':
        this.feedback('reward');
        this.events.push('star', 'open source', `${e.level.library.name} level ${e.level.level} · +${e.level.rep} reputation`, 5200);
        if (tab === 'founder') this.panels.render();
        break;
      case 'founderNode':
        this.panels.render();
        break;
      case 'planPicked':
        this.feedback('click');
        this.panels.render();
        break;
      case 'skill':
      case 'challengeStarted':
      case 'challengeAbandoned':
        this.panels.render();
        break;
      case 'raised':
        this.save();
        void this.saves.flush();
        this.editor.setLanguage(language(this.game.state).id);
        this.applyStack();
        if (e.result.round === RULES.unlockRound) this.events.push('ok', 'unlocked', 'new: ~/bin/rules in ship/auto', 5200);
        this.panels.syncTabs();
        this.panels.render();
        this.dialogOpen = true;
        this.feedback('reward');
        // The IPO ends the campaign: its round splash leads straight into the ending.
        void playRoundSplash(e.result).then(() => {
          this.dialogOpen = false;
          if (e.result.ipo) this.showEnding();
        });
        break;
      case 'quarter':
        if (e.report.beat) this.feedback('reward');
        this.events.push(e.report.beat ? 'star' : 'warn', `Q${e.report.quarter}`, e.report.beat ? `beat guidance · ${fmtMoney(e.report.revenue)} · stock ${fmt(e.report.stock)}` : `missed guidance · ${fmtMoney(e.report.revenue)} · stock ${fmt(e.report.stock)}`, 4200);
        if (tab === 'round') this.panels.render();
        break;
      case 'acquired':
        this.feedback('reward');
        this.events.push('star', 'acquired', `${e.acquisition.rival.name} · +${fmt(e.acquisition.users)} users`, 4200);
        this.panels.render();
        break;
      case 'triaged':
        if (!e.auto) this.feedback('reward');
        if (tab === 'issues') this.panels.render();
        break;
      case 'bugCaught':
        this.bug.hide();
        break;
      case 'autoForked':
        if (tab === 'upgrades') this.panels.render();
        break;
      case 'bugSpawned':
        this.bug.show(e.expiresAt, this.game.now());
        break;
      case 'bugEscaped':
        this.bug.hide();
        break;
      case 'bugSquashed':
        this.feedback('reward');
        break;
      case 'incidentSpawned':
        this.incidents.show(e.incident);
        break;
      case 'incidentEnded':
        this.incidents.hide();
        if (e.outcome === 'caught' || e.outcome === 'fixed' || e.outcome === 'resolved') this.feedback('reward');
        break;
      case 'shipped':
        this.save();
        void this.saves.flush();
        this.panels.render();
        // release.yml ships quietly: a log line and the star count bouncing, no splash.
        this.office.celebrate();
        if (e.auto) {
          this.header.bounceStars();
          break;
        }
        this.dialogOpen = true;
        void playMergeSplash(e.result, { onStars: () => this.feedback('reward') }).then(() => {
          this.dialogOpen = false;
          this.header.bounceStars();
        });
        break;
    }
  }

  private tick(): void {
    const s = this.game.state;
    const now = performance.now();
    this.game.tick({ canSpawn: this.platform.isVisible() && !this.dialogOpen });
    this.panels.refresh();
    this.header.updateGoal();
    this.scripts.update();
    this.events.update();
    this.incidents.update();
    this.boss.update();
    this.workspace.update(now);
    this.editor.setGhosts(this.workspace.ghosts());
    // The editor stops taking code while a merge conflict or a boss fight has the player's attention.
    this.editor.frozen = this.incidents.showing === 'conflict' || this.boss.fighting;
    this.ide.classList.toggle('alert', s.incident?.kind === 'outage');
    this.syncPaneMax();
    // The room's mood: what the light in the workspace is doing (see main.css).
    const mood = this.boss.fighting ? 'boss' : s.incident?.kind === 'outage' ? 'outage' : effectActive(s, 'coffee', this.game.now()) ? 'coffee' : this.game.flow >= 1 ? 'flow' : '';
    const html = document.documentElement;
    if ((html.dataset.mood ?? '') !== mood) {
      if (mood) html.dataset.mood = mood;
      else delete html.dataset.mood;
    }
    this.ide.classList.toggle('bossmode', this.boss.fighting);
    const sess = $('#sess');
    const name = this.boss.fighting ? 'INCIDENT' : s.incident?.kind === 'outage' ? 'prod-down' : 'ship-it';
    if (sess.textContent !== name) sess.textContent = name;
    sess.classList.toggle('alarm', name !== 'ship-it');
    this.updateScreensaver(now);
    const d = new Date();
    $('#clock').textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  /** Starts after a minute without input (never during a boss, an incident or a dialog); any input stops it. */
  private updateScreensaver(now: number): void {
    const s = this.game.state;
    if (
      s.settings.screensaver &&
      !prefersReducedMotion() &&
      !this.dialogOpen &&
      this.platform.isVisible() &&
      !s.boss &&
      !s.incident &&
      now - this.lastInputAt > SCREENSAVER_MS
    )
      this.saver.start();
    else if (this.saver.active && (s.boss || this.dialogOpen)) this.saver.stop();
    if (this.saver.active) this.saver.setTag(`${fmtRate(this.game.perSecond())} loc/s still running · tap or press a key`);
  }

  private frame(t: number): void {
    const dt = this.lastFrame ? Math.min(0.25, (t - this.lastFrame) / 1000) : 0;
    this.lastFrame = t;
    // Teammates type alongside the player.
    this.ghostBudget += dt * GHOST_CHARS_PER_SECOND * this.workspace.ghosts().length;
    const ghostChars = Math.floor(this.ghostBudget);
    if (ghostChars > 0) {
      this.ghostBudget -= ghostChars;
      this.editor.typeGhosts(ghostChars);
    }
    this.charBudget += dt * autoCharsPerSecond(this.game.perSecond());
    const chars = Math.floor(this.charBudget);
    if (chars > 0) {
      this.charBudget -= chars;
      this.editor.type(chars);
    }
    const s = this.game.state;
    this.office.typing = t - this.lastTapAt < TYPING_MS;
    this.office.update(t);
    this.header.update(+!!s.bug + (s.incident && s.incident.kind !== 'coffee' ? 1 : 0) + +!!s.boss, t - this.lastTapAt < TYPING_MS);
    requestAnimationFrame((next) => this.frame(next));
  }

  private replaceSave(text: string): boolean {
    const imported = importSave(text, this.game.now());
    if (!imported) return false;
    this.switchTo(serialize(imported, this.game.now()), 'import');
    return true;
  }

  private resetSave(): void {
    this.frozen = true;
    void this.saves.clear().then(() => location.reload());
  }

  /**
   * Restores a backup: the one with the most progress (kept when a reset, import or other save replaced it), or the
   * save a deliberate replacement replaced last. The save in play becomes the second of those, so nothing is lost.
   */
  private restoreBackup(kind: BackupKind): void {
    const backup = this.saves.backupOf(kind);
    const state = backup ? deserialize(backup.text, this.game.now()) : null;
    // Re-stamped as saved now: it should win over every other copy, and earns no time-away bonus.
    if (state) this.switchTo(serialize(state, this.game.now()), 'restore');
  }

  /**
   * Makes text the save everywhere and reloads into it, once it is kept somewhere (this device or the
   * account). If it can't be kept yet, nothing is replaced and the player is told.
   */
  private switchTo(text: string, what: 'import' | 'restore' | 'found'): void {
    if (this.frozen) return;
    this.frozen = true;
    const thing = what === 'import' ? 'imported save' : what === 'restore' ? 'backup' : 'new company';
    if (this.saves.status().cloud === 'connecting') this.editor.log(`waiting for your claude account to keep the ${thing}…`, 'info');
    void this.saves.replace(text).then((kept) => {
      if (kept) return location.reload();
      this.frozen = false;
      this.editor.log(`couldn't keep the ${thing}: your claude account isn't answering and this view can't store saves. nothing was replaced; try again in a minute`, 'err');
    });
  }

  private save(): void {
    if (this.frozen) return;
    this.saves.save(serialize(this.game.state, this.game.now()));
  }

  /**
   * Says where the save stands (nothing can keep it, this version can't read it, the account is out
   * of reach, a backup has more progress) and switches to a better cloud save that answers late.
   */
  private watchSaves(returning: boolean): void {
    if (this.saves.status().held) {
      this.editor.log('your save is from a newer version of ship-it: reload to update. nothing is saved until then', 'warn');
      return;
    }
    const warn = () => {
      const st = this.saves.status();
      if (!st.device && st.cloud !== 'synced' && st.cloud !== 'saving' && st.cloud !== 'connecting') {
        this.editor.log("this view can't keep your save: export it from cfg before closing", 'warn');
      } else if (!returning && st.cloud === 'error') {
        this.editor.log("couldn't reach your claude account: a save there is left untouched and loads next time", 'warn');
      }
    };
    warn();
    // The account can take a while to answer (about 30 s where live updates aren't available).
    window.setTimeout(() => {
      const st = this.saves.status();
      if (st.cloud === 'connecting') this.editor.log(st.device ? 'still waiting for your claude account: saving on this device meanwhile' : "your claude account hasn't answered yet, so nothing is saved: export from cfg before closing", 'warn');
      else warn();
    }, 45_000);
    const b = this.saves.backup();
    // (A founder's last company always has more lines than the new one: cfg still offers it, without the reminder.)
    if (b && this.game.state.founder.exits === 0 && linesOf(b.meta).gt(this.game.state.lifetime)) this.editor.log(`a backup with more progress is kept (${fmt(linesOf(b.meta))} lines): cfg → restore backup`, 'info');
    this.saves.onLateSave((text, reason) => {
      this.editor.log(
        !text ? 'this save was reset on another device, starting over'
        : reason === 'replaced' ? 'your save was replaced on another device, loading it'
        : reason === 'tab' ? 'ship-it is open in another tab with more progress, loading it'
        : 'found a save with more progress in your claude account, loading it',
        'info',
      );
      this.frozen = true;
      window.setTimeout(() => void this.saves.adopt(text).then(() => location.reload()), 1200);
    });
  }

  /** What the settings panel says about saving. */
  private saveInfo(): { status: string; ok: boolean; backups: BackupRow[] } {
    const st = this.saves.status();
    const ago = st.cloudSavedAt ? ` · synced ${clock(Math.max(0, (Date.now() - st.cloudSavedAt) / 1000))} ago` : '';
    const status =
      st.held ? 'not saving: your save is from a newer version, reload to update'
      : st.cloud === 'synced' || st.cloud === 'saving' ? `saving to your claude account${st.device ? ' and this device' : ''}${ago}`
      : st.cloud === 'connecting' ? 'connecting to your claude account…'
      : st.device ? (st.cloud === 'error' ? "claude account unreachable: saving on this device only" : 'saving on this device only')
      : "not saving: export your save to keep it";
    const ok = !st.held && (st.device || st.cloud === 'synced' || st.cloud === 'saving');
    const backups: BackupRow[] = [];
    if (!st.held) {
      const detail = (m: SaveMeta) => `${fmt(linesOf(m))} lines · ${m.savedAt ? `saved ${ageText(Date.now() - m.savedAt)} ago` : 'older'}`;
      const best = this.saves.backupOf('best');
      const recent = this.saves.backupOf('recent');
      const bestShown = !!best && linesOf(best.meta).gt(this.game.state.lifetime);
      if (best && bestShown) backups.push({ kind: 'best', label: 'restore backup', detail: `${detail(best.meta)} · most progress` });
      if (recent && !(bestShown && recent.text === best?.text)) backups.push({ kind: 'recent', label: 'restore previous save', detail: `${detail(recent.meta)} · replaced last` });
    }
    return { status, ok, backups };
  }
}

/** A save's lines written in all, also past 1e308 (where its number is capped and its magnitude is exact). */
const linesOf = (m: SaveMeta): Decimal => (m.lifetime < Number.MAX_VALUE ? D(m.lifetime) : D(10).pow(m.mag));
