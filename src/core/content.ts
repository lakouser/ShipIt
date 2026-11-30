/**
 * Game content and tuning. Balance changes should only need edits here.
 */

export type UpgradeKind = 'tap' | 'auto';

export interface UpgradeDef {
  id: string;
  kind: UpgradeKind;
  name: string;
  blurb: string;
  /** Price of the first copy, in lines. */
  baseCost: number;
  /** Lines per tap ('tap') or per second ('auto') for one copy, before multipliers. */
  output: number;
  /** Only offered from this funding round on (see FUNDING). */
  minRound?: number;
}

/** Upgrade names as package names: "Rubber duck" → "rubber-duck". */
export const packageName = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const UPGRADES: readonly UpgradeDef[] = [
  { id: 'kb', kind: 'tap', name: 'Mechanical keyboard', blurb: 'Satisfying thock, measurable output.', baseCost: 50, output: 1 },
  { id: 'vim', kind: 'tap', name: 'Vim motions', blurb: 'You can finally exit.', baseCost: 800, output: 5 },
  { id: 'mon', kind: 'tap', name: 'Second monitor', blurb: 'More screen, more scroll.', baseCost: 15_000, output: 28 },
  { id: 'snip', kind: 'tap', name: 'Snippet library', blurb: 'Copy, paste, ship.', baseCost: 300_000, output: 160 },
  { id: 'macro', kind: 'tap', name: 'Keyboard macros', blurb: 'One key, forty keystrokes.', baseCost: 7_000_000, output: 900 },
  { id: 'llm', kind: 'tap', name: 'Autocomplete model', blurb: 'Finishes your sentences. And functions.', baseCost: 180_000_000, output: 5_000 },
  { id: 'neural', kind: 'tap', name: 'Neural interface', blurb: 'Think it, ship it.', baseCost: 5_000_000_000, output: 28_000 },
  { id: 'dilation', kind: 'tap', name: 'Time dilation desk', blurb: 'One hour of work every minute.', baseCost: 140_000_000_000, output: 160_000, minRound: 1 },
  { id: 'precog', kind: 'tap', name: 'Precognitive keyboard', blurb: 'Types what you were about to type.', baseCost: 4_000_000_000_000, output: 900_000, minRound: 1 },
  { id: 'hivemind', kind: 'tap', name: 'Hive mind', blurb: 'Every engineer who ever lived, on one branch.', baseCost: 110_000_000_000_000, output: 5_000_000, minRound: 2 },
  { id: 'duck', kind: 'auto', name: 'Rubber duck', blurb: 'Listens. Somehow helps.', baseCost: 25, output: 1 },
  { id: 'intern', kind: 'auto', name: 'Summer intern', blurb: 'Eager. Mostly writes tests.', baseCost: 400, output: 6 },
  { id: 'lint', kind: 'auto', name: 'Linter bot', blurb: 'Fixes semicolons at 3 a.m.', baseCost: 7_500, output: 35 },
  { id: 'ci', kind: 'auto', name: 'CI pipeline', blurb: 'Builds while you sleep.', baseCost: 150_000, output: 200 },
  { id: 'pair', kind: 'auto', name: 'Pair programmer', blurb: 'Two keyboards, one brain.', baseCost: 3_500_000, output: 1_200 },
  { id: 'gen', kind: 'auto', name: 'Code generator', blurb: 'Writes code that writes code.', baseCost: 85_000_000, output: 7_000 },
  { id: 'k8s', kind: 'auto', name: 'Container cluster', blurb: 'Nobody knows how it works. It works.', baseCost: 2_200_000_000, output: 40_000 },
  { id: 'agents', kind: 'auto', name: 'Agent swarm', blurb: 'A thousand tiny coworkers.', baseCost: 60_000_000_000, output: 230_000 },
  { id: 'quantum', kind: 'auto', name: 'Quantum compiler', blurb: 'Compiles every branch at once.', baseCost: 1_800_000_000_000, output: 1_300_000 },
  { id: 'dyson', kind: 'auto', name: 'Dyson build farm', blurb: 'A star, entirely for CI minutes.', baseCost: 54_000_000_000_000, output: 7_500_000, minRound: 1 },
  { id: 'simverse', kind: 'auto', name: 'Simulated universe', blurb: 'Its inhabitants also write code for you.', baseCost: 1_600_000_000_000_000, output: 43_000_000, minRound: 1 },
  { id: 'entropy', kind: 'auto', name: 'Entropy reverser', blurb: 'Unwrites bugs before they happen.', baseCost: 48_000_000_000_000_000, output: 250_000_000, minRound: 2 },
];

/** Lines per tap with no upgrades. */
export const BASE_TAP = 1;
/** Each copy of an upgrade costs this much more than the previous one. */
export const COST_GROWTH = 1.15;
/** Every this-many copies of one upgrade earn a fork (see FORKS). */
export const FORK_STEP = 25;
/** Each achievement adds this fraction to all output. */
export const ACHIEVEMENT_BONUS = 0.01;

/* ---------- flow state and critical taps ---------- */

export const FLOW = {
  /** Flow (0–1) gained per tap. */
  gainPerTap: 0.06,
  /** Flow only drains after this long without a tap. */
  idleS: 0.4,
  decayPerS: 0.5,
  /** At full flow, taps write 1 + maxBonus times as much (before perks). */
  maxBonus: 1,
};
export const CRIT = { multiplier: 5 };

/* ---------- scripts and timed effects ---------- */

export type EffectId = 'turbo' | 'nightly' | 'autotype' | 'sudo' | 'coffee';

export interface EffectDef {
  id: EffectId;
  /** Shown as ~/bin/<file> when the effect comes from a script you can run. */
  file?: string;
  description: string;
  durationS: number;
  tapMul?: number;
  autoMul?: number;
  allMul?: number;
  critChance?: number;
  autoTapsPerSecond?: number;
}

export const EFFECTS: Record<EffectId, EffectDef> = {
  turbo: { id: 'turbo', file: 'turbo.sh', description: 'x2 lines per tap', durationS: 60, tapMul: 2 },
  nightly: { id: 'nightly', file: 'nightly.sh', description: 'x2 automation', durationS: 120, autoMul: 2 },
  autotype: { id: 'autotype', file: 'autotype.sh', description: 'types 4 taps a second for you', durationS: 45, autoTapsPerSecond: 4 },
  sudo: { id: 'sudo', file: 'sudo.sh', description: '+15% critical tap chance', durationS: 45, critChance: 0.15 },
  coffee: { id: 'coffee', description: 'x3 everything', durationS: 20, allMul: 3 },
};
export const SCRIPT_IDS: readonly EffectId[] = ['turbo', 'nightly', 'autotype', 'sudo'];

/* ---------- dotfiles: permanent perks bought with stars ---------- */

export type PerkBranch = 'editor' | 'team' | 'system';

export interface PerkDef {
  id: string;
  branch: PerkBranch;
  file: string;
  summary: string;
  /** Infinity for a perk with no cap. */
  maxLevel: number;
  /** Stars for level n+1 = baseCost + costStep * n, or baseCost * costGrowth^n when costGrowth is set. */
  baseCost: number;
  costStep: number;
  costGrowth?: number;
  requires?: { id: string; level: number };
}

export const PERKS: readonly PerkDef[] = [
  { id: 'vimrc', branch: 'editor', file: '.vimrc', summary: '+25% lines per tap per level', maxLevel: 10, baseCost: 1, costStep: 1 },
  { id: 'keybindings', branch: 'editor', file: 'keybindings.json', summary: '+3% critical tap chance per level (crits write x5)', maxLevel: 5, baseCost: 2, costStep: 1, requires: { id: 'vimrc', level: 1 } },
  { id: 'flow', branch: 'editor', file: 'flow.conf', summary: 'full flow state writes +25% more per level', maxLevel: 4, baseCost: 3, costStep: 2, requires: { id: 'vimrc', level: 2 } },
  { id: 'team', branch: 'team', file: 'team.yml', summary: '+25% automation per level', maxLevel: 10, baseCost: 1, costStep: 1 },
  { id: 'oncall', branch: 'team', file: 'oncall.yml', summary: '10% chance per level that a bug squashes itself (full reward)', maxLevel: 5, baseCost: 2, costStep: 1, requires: { id: 'team', level: 1 } },
  { id: 'retro', branch: 'team', file: 'retro.md', summary: '+20% sprint rewards per level', maxLevel: 5, baseCost: 2, costStep: 2, requires: { id: 'team', level: 2 } },
  { id: 'cache', branch: 'system', file: 'cache.conf', summary: 'packages cost 2% less per level', maxLevel: 15, baseCost: 1, costStep: 1 },
  { id: 'cron', branch: 'system', file: 'crontab', summary: '+10% offline rate and +1h offline cap per level', maxLevel: 5, baseCost: 2, costStep: 2, requires: { id: 'cache', level: 1 } },
  { id: 'timeouts', branch: 'system', file: 'timeouts.conf', summary: 'sprints get 10% more time per level', maxLevel: 5, baseCost: 2, costStep: 1, requires: { id: 'cache', level: 1 } },
  { id: 'bootstrap', branch: 'system', file: 'bootstrap.sh', summary: 'start each release with 5 keyboards and 5 ducks per level', maxLevel: 5, baseCost: 3, costStep: 3, requires: { id: 'cache', level: 3 } },
  { id: 'zshrc', branch: 'system', file: '.zshrc', summary: 'x1.1 all output per level, no cap (each level costs twice the last)', maxLevel: Infinity, baseCost: 10, costStep: 0, costGrowth: 2, requires: { id: 'cache', level: 5 } },
];

export const PERK_VALUES = {
  vimrcTap: 0.25,
  critPerLevel: 0.03,
  flowPerLevel: 0.25,
  teamAuto: 0.25,
  oncallChance: 0.1,
  retroReward: 0.2,
  cacheDiscount: 0.02,
  cronRate: 0.1,
  cronHours: 1,
  timeoutsBonus: 0.1,
  bootstrapCopies: 5,
  zshrcMul: 1.1,
};

/* ---------- sprints ---------- */

export interface SprintTier {
  durationS: number;
  /** Target as a multiple of what the player would write at ASSUMED_TAPS_PER_SECOND. */
  difficulty: number;
  /** Reward as a multiple of the target. */
  rewardMultiplier: number;
  /** Chance a merged sprint also drops a script. */
  scriptChance: number;
  /** After a sprint ends, its slot waits this long for the next standup before a fresh ticket appears. */
  cooldownS: number;
}

/** The backlog always holds one ticket per tier: quick, standard, and a long one that always drops a script. */
export const SPRINT_TIERS: readonly SprintTier[] = [
  { durationS: 20, difficulty: 0.7, rewardMultiplier: 1, scriptChance: 0.25, cooldownS: 60 },
  { durationS: 40, difficulty: 1.1, rewardMultiplier: 1.4, scriptChance: 0.5, cooldownS: 150 },
  { durationS: 75, difficulty: 1.5, rewardMultiplier: 1.9, scriptChance: 1, cooldownS: 420 },
];
export const ASSUMED_TAPS_PER_SECOND = 4;
/** Required taps per second at or below which a ticket counts as relaxed, and above which it counts as crunch. */
export const DIFFICULTY_BANDS = { relaxed: 3.5, tight: 6 };

export const TICKET_TITLES: readonly string[] = [
  'Fix the login race condition', 'Add a dark mode toggle', 'Migrate to the v3 API', 'Write the missing unit tests',
  'Refactor legacy billing', 'Hunt down a flaky test', 'Hotfix the checkout outage', 'Make the logo bigger',
  'Upgrade every dependency', 'Add retry logic to uploads', 'Speed up the image loader', 'Rename all the things',
];

/* ---------- bugs and incidents ---------- */

export const BUGS = {
  firstDelayMs: 15_000,
  minGapMs: 28_000,
  extraGapMs: 22_000,
  lifetimeMs: 9_400,
  /** Reward = this many seconds of automation + rewardTaps taps, at least minReward. */
  rewardAutoSeconds: 15,
  rewardTaps: 10,
  minReward: 25,
};

export type IncidentKind = 'coffee' | 'outage' | 'conflict';

/** Rarer events than bugs. None of them can cost the player anything: missing one only misses the reward. */
export const INCIDENTS = {
  firstDelayMs: 90_000,
  minGapMs: 70_000,
  extraGapMs: 80_000,
  weights: { coffee: 0.45, outage: 0.3, conflict: 0.25 } as Record<IncidentKind, number>,
  coffee: { lifetimeMs: 8_000 },
  /** Tap the key `taps` times before the timer runs out. */
  outage: { lifetimeMs: 10_000, taps: 30, rewardSeconds: 60 },
  /** Pick the side of the conflict that compiles. */
  conflict: { lifetimeMs: 9_000, rewardSeconds: 30 },
};

/* ---------- prestige, offline, quests, streak, unlocks ---------- */

export const SHIP = {
  /**
   * Stars come from every line shipped this run (since the last funding round or major version), not just this release:
   * stars from shipping = floor(starScale · cbrt(lines shipped this run / linesPerStar)), so 2 at 2M, 4 at 16M, 20 at 2B in total.
   * A release pays the difference it makes to that total (times the project and brand bonuses), so shipping the same size
   * of release again pays less, and many tiny releases pay far less than one big one.
   */
  linesPerStar: 2_000_000,
  starScale: 2,
  /** A release needs at least this many lines before it can ship. */
  minRelease: 2_000_000,
  /** Each star earned (spent or not) adds this fraction to all output. */
  bonusPerStar: 0.1,
  /** The ship panel calls a release ready once it would grow stars by this fraction (or it's the first release). */
  readyAt: 0.5,
  /** Releases kept in the release log. */
  logSize: 10,
};

/**
 * The build: a release can't merge until its build has passed, a fixed time after the release began (time away counts).
 * A bigger codebase takes longer to build, so every major version cut adds to it. Without it, late releases shrink to
 * a few seconds each and everything that happens during a release (sprints, tests, the milestone, a rival's launch)
 * stops mattering.
 */
export const BUILD = {
  baseS: 40,
  perMajorS: 5,
  maxS: 75,
};

export const MILESTONE = {
  /** A finished milestone makes the next ship pay this much more (at least the milestone's flat stars). */
  shipBonus: 0.25,
  /** The lines task asks for this multiple of the last release's lines this run. */
  beatLast: 1.5,
};

export const OFFLINE = {
  /** Gaps longer than this (app closed, tab asleep) count as time away. */
  thresholdS: 60,
  maxSeconds: 7 * 60 * 60,
  /** Share of automation output earned while away (raised by the crontab perk). */
  rate: 0.25,
};

export const QUESTS = {
  active: 3,
  /** Permanent bonuses a finished task can grant. */
  rewards: { tap: 0.02, auto: 0.02, bug: 0.05, sprint: 0.05 },
  scriptRewardChance: 0.15,
  /** A finished task's slot refills after this long. */
  refillDelayS: 45,
};

export const STREAK = {
  /** Days kept for the contribution grid. */
  daysKept: 35,
  /** Daily bonus = this many seconds of automation, at least minLines. */
  dailyAutoSeconds: 600,
  minLines: 200,
};

/* ---------- forks: chosen every FORK_STEP copies of a package ---------- */

export type ForkId = 'major' | 'plugin' | 'lts';

export interface ForkDef {
  id: ForkId;
  name: string;
  /** Multiplies that package's output. */
  outputMul: number;
  /** Also adds this fraction to every package of the same kind. */
  kindBonus?: number;
  /** Multiplies that package's price. */
  costMul?: number;
}

export const FORKS: Record<ForkId, ForkDef> = {
  major: { id: 'major', name: 'major rewrite', outputMul: 2 },
  plugin: { id: 'plugin', name: 'plugin ecosystem', outputMul: 1.4, kindBonus: 0.08 },
  lts: { id: 'lts', name: 'LTS build', outputMul: 1.5, costMul: 0.5 },
};

/** The two forks offered at a package's nth fork. */
export const forkChoices = (n: number): ForkId[] => (n % 2 === 0 ? ['major', 'plugin'] : ['major', 'lts']);

/* ---------- tech debt ---------- */

export const DEBT = {
  /** Debt only starts building once this many lines have been written in all. */
  startsAtLifetime: 25_000,
  max: 100,
  perMinute: 3,
  /** Extra debt per minute for each timed effect running. */
  perMinutePerEffect: 3,
  bugEscaped: 4,
  bugSquashed: -1,
  sprintMerged: -2,
  bossFailed: 10,
  bossBeaten: -20,
  /** Debt up to this costs nothing. */
  grace: 10,
  /** Output lost at full debt. */
  maxPenalty: 0.5,
  /** A refactor costs this many seconds of automation per point of debt, at least minRefactorCost. */
  refactorSecondsPerPoint: 1,
  minRefactorCost: 100,
  warnAt: 60,
};

/* ---------- projects: what the next release is ---------- */

export type ProjectId = 'webapp' | 'cli' | 'enterprise' | 'game' | 'startup' | 'os';

export interface ProjectDef {
  id: ProjectId;
  name: string;
  /** The folder the editor shows: ~/<dir>/src. */
  dir: string;
  blurb: string;
  rules: string[];
  /** Offered from this release on. */
  minRelease: number;
  tapMul?: number;
  autoMul?: number;
  starMul?: number;
  costMul?: number;
  sprintRewardMul?: number;
  sprintTimeMul?: number;
  debtMul?: number;
  incidentGapMul?: number;
  bugGapMul?: number;
  bugRewardMul?: number;
  /** Who this kind of app is for: the roadmap segment it suits (see FIT). */
  audience: SegmentId;
}

export const PROJECTS: readonly ProjectDef[] = [
  { id: 'webapp', name: 'Web app', dir: 'web-app', blurb: 'The usual.', rules: ['no special rules'], minRelease: 1, audience: 'fun' },
  { id: 'cli', name: 'CLI tool', dir: 'cli-tool', blurb: 'One developer, one terminal.', rules: ['no automation', 'x2 per tap', '+25% stars'], minRelease: 2, audience: 'dev', autoMul: 0, tapMul: 2, starMul: 1.25 },
  { id: 'enterprise', name: 'Enterprise suite', dir: 'enterprise-suite', blurb: 'Meetings about meetings.', rules: ['x3 automation', 'x0.6 per tap', 'packages cost 20% more'], minRelease: 2, audience: 'biz', autoMul: 3, tapMul: 0.6, costMul: 1.2 },
  { id: 'game', name: 'Game engine', dir: 'game-engine', blurb: 'Crunch is a lifestyle.', rules: ['x3 sprint rewards', 'sprints are 25% shorter', '+25% stars'], minRelease: 3, audience: 'fun', sprintRewardMul: 3, sprintTimeMul: 0.75, starMul: 1.25 },
  { id: 'startup', name: 'Startup MVP', dir: 'startup-mvp', blurb: 'Move fast, break things.', rules: ['x1.5 everything', 'tech debt builds three times as fast', 'incidents twice as often'], minRelease: 3, audience: 'biz', tapMul: 1.5, autoMul: 1.5, debtMul: 3, incidentGapMul: 0.5 },
  { id: 'os', name: 'Operating system', dir: 'kernel', blurb: 'Everything is a file. Every file has bugs.', rules: ['bugs twice as often', 'x3 bug rewards', 'tech debt builds twice as fast', '+25% stars'], minRelease: 4, audience: 'dev', bugGapMul: 1 / 2, bugRewardMul: 3, debtMul: 2, starMul: 1.25 },
];

/* ---------- the team ---------- */

export type RoleId = 'features' | 'sprints' | 'oncall' | 'bugs' | 'refactor';

export const ROLES: Record<RoleId, { label: string; summary: string }> = {
  features: { label: 'features', summary: '+7% automation' },
  sprints: { label: 'sprints', summary: '+14% sprint rewards' },
  oncall: { label: 'on-call', summary: 'outages and boss fights need 10% fewer taps' },
  bugs: { label: 'bug duty', summary: 'squashes 14% of bugs for you, +10% bug rewards' },
  refactor: { label: 'refactoring', summary: '-1 tech debt per minute' },
};
export const ROLE_IDS = Object.keys(ROLES) as RoleId[];

export type TraitId = 'senior' | 'tenx' | 'tester' | 'sre' | 'scrum' | 'tidy' | 'generalist';

export interface TraitDef {
  label: string;
  blurb: string;
  /** Multiplies the developer's effect in any role. */
  all: number;
  /** Replaces `all` in these roles. */
  roles?: Partial<Record<RoleId, number>>;
  debtPerMinute?: number;
}

export const TRAITS: Record<TraitId, TraitDef> = {
  senior: { label: 'veteran', blurb: 'x1.5 in any role', all: 1.5 },
  tenx: { label: '10x', blurb: 'x2 in any role, +1 tech debt per minute', all: 2, debtPerMinute: 1 },
  tester: { label: 'tester', blurb: 'x2.5 on bug duty', all: 1, roles: { bugs: 2.5 } },
  sre: { label: 'sre', blurb: 'x2.5 on-call', all: 1, roles: { oncall: 2.5 } },
  scrum: { label: 'scrum lead', blurb: 'x2.5 on sprints', all: 1, roles: { sprints: 2.5 } },
  tidy: { label: 'tidy', blurb: 'x2.5 when refactoring', all: 1, roles: { refactor: 2.5 } },
  generalist: { label: 'generalist', blurb: 'x1.25 in any role', all: 1.25 },
};
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

export const DEV_NAMES: readonly string[] = 'ada.bjorn.chidi.dara.emre.farah.goran.hana.ines.jun.kavya.lena.mika.noor.olu.priya.quinn.rosa.sven.tomas.uma.vik.wei.xan.yara.zed'.split('.');

export const TEAM = {
  unlockAtLifetime: 100_000,
  baseSlots: 3,
  /** After a hire or a pass, the next applicant comes this many seconds later. */
  applicantGapS: 240,
  /** Effect of one new hire (times their trait) in each role; promotions raise it (see levelBonus). */
  featuresAuto: 0.07,
  sprintReward: 0.14,
  oncallTaps: 0.1,
  oncallCap: 0.6,
  bugAuto: 0.14,
  bugReward: 0.1,
  refactorPerMinute: 1,
  /**
   * Developers grow with time on the team: minutes of tenure for each promotion. Time away counts at awayRate
   * (up to the offline cap), so the team is a little more senior every time you come back.
   */
  levelMinutes: [15, 45, 120, 300] as readonly number[],
  /** Each promotion adds this to what a developer does in any role (a principal does twice a junior's work). */
  levelBonus: 0.25,
  awayRate: 0.5,
};

/** The ladder a developer climbs, one title per level. */
export const DEV_LEVELS: readonly string[] = ['junior', 'mid-level', 'senior', 'staff', 'principal'];

/* ---------- boss fights ---------- */

export type BossKind = 'deploy' | 'ddos' | 'audit' | 'migration' | 'antitrust';

/** A question at the hearing: the answer a lawyer would approve, and two that end the fight. */
export interface BossQuestion {
  q: string;
  right: string;
  wrong: [string, string];
}

export type BossStage =
  | { type: 'mash'; label: string; taps: number; seconds: number }
  /** Pick the broken line of code, or (with `ask`) the right answer to a question. */
  | { type: 'pick'; label: string; options: number; seconds: number; ask?: readonly BossQuestion[] };

export interface BossDef {
  kind: BossKind;
  name: string;
  intro: string;
  stages: BossStage[];
}

const HEARING_QUESTIONS: readonly BossQuestion[] = [
  { q: 'Is it true you now own every other app on the chart?', right: 'We compete with pen and paper every day, Senator.', wrong: ['Yes, and it was cheaper than it looks.', "Define 'own'. Define 'every'."] },
  { q: 'If the app is free, how do you make money?', right: 'Senator, we sell subscriptions.', wrong: ['We sell the bugs back to the users.', 'I was hoping you could tell me.'] },
  { q: "Did you write 'crush them' in an email to your team?", right: 'I was talking about the bugs, Senator.', wrong: ["It was a typo for 'cherish them'.", 'Which email? There are so many.'] },
  { q: 'Why did you buy a company whose product is older than you are?', right: 'For its engineers and its customers, Senator.', wrong: ['So nobody else could.', 'I thought it was a museum.'] },
  { q: 'Can a user leave your app and take their data with them?', right: 'Yes: export is one click, Senator.', wrong: ['They can leave. The data likes it here.', 'Nobody has ever asked. We checked.'] },
  { q: 'What would you say to the startups you bought?', right: 'Their teams still ship, with more users than before.', wrong: ['Thanks for the logo.', 'I would say it through counsel.'] },
];

export const BOSSES: Record<BossKind, BossDef> = {
  deploy: {
    kind: 'deploy', name: 'FRIDAY DEPLOY', intro: 'someone merged to main at 16:59',
    stages: [
      { type: 'mash', label: 'roll back the deploy', taps: 30, seconds: 12 },
      { type: 'pick', label: 'find the line that broke prod', options: 3, seconds: 14 },
      { type: 'mash', label: 'ship the hotfix', taps: 40, seconds: 14 },
    ],
  },
  ddos: {
    kind: 'ddos', name: 'DDOS ATTACK', intro: 'traffic is up 40,000% and none of it is customers',
    stages: [
      { type: 'mash', label: 'scale up the load balancers', taps: 25, seconds: 10 },
      { type: 'mash', label: 'block the botnet', taps: 35, seconds: 12 },
      { type: 'mash', label: 'bring the cache back', taps: 45, seconds: 14 },
    ],
  },
  audit: {
    kind: 'audit', name: 'SECURITY AUDIT', intro: 'the auditors are in the lobby',
    stages: [
      { type: 'pick', label: 'find the leaked secret', options: 3, seconds: 14 },
      { type: 'mash', label: 'rotate every key', taps: 35, seconds: 12 },
      { type: 'pick', label: 'find the injection', options: 3, seconds: 14 },
    ],
  },
  migration: {
    kind: 'migration', name: 'DATABASE MIGRATION', intro: 'the migration is half applied',
    stages: [
      { type: 'pick', label: 'find the bad migration', options: 3, seconds: 14 },
      { type: 'mash', label: 'restore from backup', taps: 35, seconds: 13 },
      { type: 'pick', label: 'find the query that locks the table', options: 3, seconds: 14 },
      { type: 'mash', label: 'replay the write-ahead log', taps: 30, seconds: 12 },
    ],
  },
  antitrust: {
    kind: 'antitrust', name: 'ANTITRUST HEARING', intro: 'the committee would like a word about the chart',
    stages: [
      { type: 'mash', label: 'take the oath', taps: 30, seconds: 12 },
      { type: 'pick', label: 'answer the senator', options: 3, seconds: 20, ask: HEARING_QUESTIONS },
      { type: 'mash', label: 'produce 40 million documents', taps: 45, seconds: 14 },
      { type: 'pick', label: 'answer the other senator', options: 3, seconds: 20, ask: HEARING_QUESTIONS },
      { type: 'mash', label: 'deliver the closing statement', taps: 50, seconds: 15 },
    ],
  },
};
/** The bosses that turn up on their own. The antitrust hearing only comes with the last acquisition. */
export const BOSS_KINDS = (Object.keys(BOSSES) as BossKind[]).filter((k) => k !== 'antitrust');

export const BOSS = {
  firstAtLifetime: 1_000_000,
  firstDelayMs: 240_000,
  minGapMs: 420_000,
  extraGapMs: 300_000,
  /** Warning before a boss arrives. */
  incomingMs: 20_000,
  /** Each stage cleared pays this many seconds of typical output; beating the boss pays rewardSeconds and scripts. */
  stageRewardSeconds: 30,
  rewardSeconds: 240,
  scripts: 2,
};

/* ---------- funding rounds and the company ---------- */

export const ROUNDS: readonly string[] = ['Bootstrapped', 'Seed', 'Series A', 'Series B', 'Series C', 'IPO'];

/** The language a run is written in: the stack, picked at every funding round and major version. */
export type LanguageId = 'ts' | 'rs' | 'go' | 'py' | 'hs' | 'cob';

export interface StackDef {
  id: LanguageId;
  name: string;
  blurb: string;
  rules: string[];
  mods: Partial<Mods>;
  /** How a locked stack unlocks, shown while it's locked. */
  hint?: string;
}

/**
 * Stacks: each run (from one funding round or major version to the next) is written in one, with its own trade-off.
 * The first run is TypeScript; the new CTO lets you pick at every round, and every major version is a rewrite too.
 */
export const STACKS: readonly StackDef[] = [
  { id: 'ts', name: 'TypeScript', blurb: 'The safe choice.', rules: ['no special rules'], mods: {} },
  { id: 'py', name: 'Python', blurb: 'Batteries included. Debt included.', rules: ['x1.4 per tap', 'packages cost 15% less', 'tech debt builds 50% faster'], mods: { tapMul: 1.4, costMul: 0.85, debtMul: 1.5 } },
  { id: 'go', name: 'Go', blurb: 'Boring, on purpose.', rules: ['x1.75 automation', 'x0.75 per tap', 'tech debt builds 25% slower'], mods: { autoMul: 1.75, tapMul: 0.75, debtMul: 0.75 } },
  { id: 'rs', name: 'Rust', blurb: 'Fearless, eventually.', rules: ['+10% critical tap chance', 'tech debt builds half as fast', 'packages cost 25% more'], mods: { critAdd: 0.1, debtMul: 0.5, costMul: 1.25 } },
  { id: 'hs', name: 'Haskell', blurb: 'If it compiles, it works.', rules: ['test coverage counts double', '+25% stars from shipping', 'x0.6 per tap'], mods: { coverageMul: 2, starGain: 1.25, tapMul: 0.6 }, hint: 'cut your first major version' },
  { id: 'cob', name: 'COBOL', blurb: 'Runs the banks. Runs forever.', rules: ['x3 automation', 'users drift half as fast', 'x0.25 per tap'], mods: { autoMul: 3, churnMul: 0.5, tapMul: 0.25 }, hint: 'acquire Legacy Systems Inc' },
];

/** The editor's languages in the order the old rotation used (round 1 Rust, 2 Go, 3 Python), for saves from before stacks. */
export const LANGUAGES: readonly LanguageId[] = ['ts', 'rs', 'go', 'py'];

export type FundingOfferId = 'lean' | 'standard' | 'big';

export interface FundingOffer {
  id: FundingOfferId;
  name: string;
  /** The share of the company sold. */
  share: number;
  /** What the round multiplies all output by, for good. */
  output: number;
}

export const FUNDING = {
  /** Stars needed to raise each round. */
  starsPerRound: [200, 3_500, 120_000, 4_000_000, 70_000_000],
  /** A standard round multiplies all output by this (saves from before the offers raised every round at it). */
  outputPerRound: 3,
  maxRounds: ROUNDS.length - 1,
  /**
   * Each round is a choice of term sheet from the investors: a smaller cheque for less of the company, or a bigger one
   * for more. A bigger cheque grows the company faster (more output for good); a smaller one leaves the founder more
   * of it when it is sold.
   */
  offers: [
    { id: 'lean', name: 'lean', share: 0.1, output: 2.5 },
    { id: 'standard', name: 'standard', share: 0.2, output: 3 },
    { id: 'big', name: 'big cheque', share: 0.3, output: 3.5 },
  ] as readonly FundingOffer[],
  /** The company is valued at this many quarters of revenue at its current run rate (never less than the round's floor)... */
  valuationQuarters: 8,
  /** ...floors for each round's valuation (Seed, A, B, C, the IPO): a round always raises something worth having. */
  valuationFloor: [5e6, 25e6, 150e6, 1e9, 8e9] as readonly number[],
};

/**
 * Money: the company's bank. Users pay from the first release (MARKET revenue), investors pay at every round, and cash
 * buys company perks, hires and payroll, and after the IPO plans and rivals. Prices grow with the company: MONEY.stage
 * is the dollar scale before Seed and after each round.
 */
export const MONEY = {
  /** What the founder puts in from savings: every company starts with this in the bank. */
  startCash: 20_000,
  stage: [50_000, 1e6, 1e7, 1e8, 1e9, 1e10] as readonly number[],
};

/**
 * Payroll. Each developer earns a salary for every minute of play (time away pays nobody and earns nothing extra), set
 * by their level and the company's round. What has built up is paid on release day: every ship, major version and
 * challenge release settles it. Cash never goes below zero: what can't be paid is owed as back pay, and while any is
 * owed the team works at unpaidStrength until it is cleared (it is paid the moment cash comes in).
 */
export const PAYROLL = {
  /** A junior's salary per minute of play, before Seed and after each round. */
  perMinute: [1_000, 20_000, 150_000, 1.5e6, 15e6, 100e6] as readonly number[],
  /** Each promotion raises a salary by this (less than the 25% it adds to their work). */
  levelStep: 0.2,
  /** A 10x engineer wants more. */
  tenxMul: 1.5,
  /** A hire's signing bonus: this many minutes of their salary. */
  signingMinutes: 5,
  /** What the team does while it is owed back pay. */
  unpaidStrength: 0.5,
};

export interface CompanyPerkDef {
  id: string;
  name: string;
  summary: string;
  maxLevel: number;
  /** Price for level n+1 = (baseCost + costStep * n) × MONEY.stage at the round the company is in. */
  baseCost: number;
  costStep: number;
}

export const COMPANY_PERKS: readonly CompanyPerkDef[] = [
  { id: 'headcount', name: 'headcount', summary: '+1 team slot per level', maxLevel: 3, baseCost: 2, costStep: 1 },
  { id: 'brand', name: 'brand', summary: '+25% stars from shipping per level', maxLevel: 4, baseCost: 1, costStep: 1 },
  { id: 'runway', name: 'runway', summary: '+10% offline rate and +2h offline cap per level', maxLevel: 3, baseCost: 1, costStep: 1 },
  { id: 'platform', name: 'platform team', summary: 'tech debt builds 20% slower per level', maxLevel: 3, baseCost: 1, costStep: 1 },
  { id: 'devrel', name: 'devrel', summary: '+50% bug, incident and boss rewards per level', maxLevel: 3, baseCost: 1, costStep: 1 },
];

export const COMPANY_VALUES = { brandStars: 0.25, runwayRate: 0.1, runwayHours: 2, platformDebt: 0.2, devrelReward: 0.5 };

/* ---------- mail ---------- */

export const MAIL = {
  unlockAtLifetime: 5_000,
  firstDelayMs: 120_000,
  minGapMs: 300_000,
  extraGapMs: 240_000,
  /** Gap between the parts of a story. */
  storyGapMs: 45_000,
  maxPending: 3,
  /** Mail kept in the inbox. */
  kept: 30,
};

/** When the other tabs appear, so new players aren't shown everything at once. */
export const UNLOCKS = {
  sprintsAtLifetime: 750,
  todoAtLifetime: 2_000,
  shipAtRelease: 200_000,
  mailAtLifetime: MAIL.unlockAtLifetime,
  teamAtLifetime: TEAM.unlockAtLifetime,
  /** Mail and the team wait for the first release to ship, so the first minutes are packages, sprints and TODO.md. */
  mailAfterShips: 1,
  teamAfterShips: 1,
};

/* ---------- workflows: automation earned by shipping ---------- */

export type WorkflowId = 'deps' | 'devdeps' | 'scripts' | 'release' | 'forks' | 'standup' | 'dotfiles' | 'pager' | 'triage';

export interface WorkflowDef {
  id: WorkflowId;
  /** Shown as .github/workflows/<file>. */
  file: string;
  summary: string;
  /** Releases shipped in total before it unlocks. Unlocked workflows start switched on. */
  releases?: number;
  /** Or: unlocked by clearing this challenge release once. */
  challenge?: ChallengeId;
}

/**
 * The first four are earned by shipping; the rest are the rewards for clearing each challenge release once, automating
 * what you've shown you can do by hand. Bugs and coffee are left to the team (on-call and bug duty roles).
 */
export const WORKFLOWS: readonly WorkflowDef[] = [
  { id: 'deps', file: 'deps.yml', summary: 'installs automation packages for you, best value first', releases: 2 },
  { id: 'devdeps', file: 'dev-deps.yml', summary: 'installs typing packages for you, best value first', releases: 4 },
  { id: 'scripts', file: 'scripts.yml', summary: 'runs each ~/bin script as soon as the last one ends', releases: 6 },
  { id: 'release', file: 'release.yml', summary: 'ships for you, as the project you last picked, once a release would grow stars by the amount you pick', releases: 15 },
  { id: 'forks', file: 'forks.yml', summary: 'picks package upgrades for you, by the policy you set', challenge: 'legacy' },
  { id: 'standup', file: 'standup.yml', summary: 'starts the biggest sprint you can finish whenever none is running', challenge: 'solo' },
  { id: 'dotfiles', file: 'dotfiles.yml', summary: 'buys the cheapest dotfile you can afford', challenge: 'clean' },
  { id: 'pager', file: 'pager.yml', summary: 'fixes outages and resolves merge conflicts for you', challenge: 'keyboard' },
  { id: 'triage', file: 'triage.yml', summary: 'closes user issues for you as they come in', challenge: 'cidown' },
];

/** forks.yml: always the major rewrite, or always the other option (the plugin ecosystem or the LTS build). */
export type ForkPolicy = 'major' | 'alt';

export const AUTOMATION = {
  /** At most this many packages auto-installed per tick. */
  installsPerTick: 25,
  /** Choices for release.yml: ship once a release would grow stars by this fraction. */
  shipAtOptions: [0.5, 0.75, 1, 2] as readonly number[],
  shipAtDefault: 0.75,
  /**
   * deps.yml and dev-deps.yml can leave this many seconds of typical output in the bank (0: spend everything), so there
   * are lines for what is paid in lines: a hire, a refactor, an answer in the mail.
   */
  reserveOptions: [0, 120, 300, 600] as readonly number[],
};

/* ---------- career: titles by stars earned over the whole game ---------- */

export const CAREER: readonly { title: string; stars: number }[] = [
  { title: 'intern', stars: 0 },
  { title: 'junior dev', stars: 2 },
  { title: 'developer', stars: 25 },
  { title: 'senior dev', stars: 250 },
  { title: 'staff engineer', stars: 2_500 },
  { title: 'principal engineer', stars: 25_000 },
  { title: 'distinguished engineer', stars: 250_000 },
  { title: 'fellow', stars: 2_500_000 },
  { title: 'cto', stars: 25_000_000 },
];

/* ---------- major versions: the endless reset, from the Series B round on ---------- */

export const MAJOR = {
  /** Major versions open at this funding round (Series B), where runs start to stall. They never reset funding. */
  unlockRound: 3,
  /** XP earned in total = floor(cbrt(stars banked across major versions / starsPerXp)). */
  starsPerXp: 200_000,
  /** Each XP earned multiplies stars from shipping by 1 + this (spent or not). */
  starGainPerXp: 0.5,
};

/** What a modifier can change. Multipliers default to 1; costGrowth replaces COST_GROWTH. */
export interface Mods {
  tapMul: number;
  autoMul: number;
  allMul: number;
  /** Price growth per copy (1.15 normally). */
  costGrowth: number;
  costMul: number;
  critAdd: number;
  sprintReward: number;
  bugReward: number;
  /** Multiplies stars from shipping. */
  starGain: number;
  /** Only this many packages of each kind can be installed. */
  maxTier: number;
  /** False while dotfiles have no effect. */
  dotfiles: boolean;
  /** Multiplies how fast tech debt builds. */
  debtMul: number;
  /** Multiplies test coverage. */
  coverageMul: number;
  /** Multiplies how fast users drift to rivals. */
  churnMul: number;
  /** Multiplies the new users a release brings. */
  usersMul: number;
  /** Multiplies revenue per user once the company is public. */
  revenueMul: number;
  /** Multiplies what each funding round does to output (x3 normally): 2/3 makes it x2. */
  roundMul: number;
  /** Multiplies the board's guidance. */
  guidanceMul: number;
  /** Multiplies what rivals cost to buy. */
  acquireMul: number;
  /** Multiplies how long a release's build takes. */
  buildMul: number;
  /** Developers the team can hold at most, whatever the headcount. */
  teamCap: number;
  /** Added to every release's review (in stars). */
  reviewAdd: number;
  /** Multiplies how far the stock moves on a quarter's results. */
  stockMul: number;
  /** Multiplies the output each quarter beaten adds. */
  beatMul: number;
  /** Multiplies how long a quarter lasts. */
  quarterMul: number;
}

export interface SkillDef {
  id: string;
  /** Shown as a line of ~/resume.md. */
  name: string;
  summary: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  costGrowth?: number;
}

/** Skills are bought with XP and kept forever. */
export const SKILLS: readonly SkillDef[] = [
  { id: 'tenx', name: '10x engineering', summary: 'x2 all output per level, no cap (each level costs twice the last)', maxLevel: Infinity, baseCost: 1, costStep: 0, costGrowth: 2 },
  { id: 'pairing', name: 'pair programming', summary: '+25% stars from shipping per level', maxLevel: 4, baseCost: 1, costStep: 1 },
  { id: 'headstart', name: 'head start', summary: 'start each major version with 25 stars per level', maxLevel: 4, baseCost: 1, costStep: 1 },
  { id: 'muscle', name: 'muscle memory', summary: 'keep your dotfiles when you cut a major version', maxLevel: 1, baseCost: 3, costStep: 0 },
  { id: 'shell', name: 'shell scripting', summary: '+1 rule in ~/bin/rules per level', maxLevel: 3, baseCost: 2, costStep: 2 },
];

export const SKILL_VALUES = { tenxMul: 2, pairingGain: 0.25, headstartStars: 25 };

export type ChallengeId = 'legacy' | 'cidown' | 'keyboard' | 'solo' | 'clean';

export interface ChallengeDef {
  id: ChallengeId;
  name: string;
  /** Shown as the branch: challenge/<branch>. */
  branch: string;
  restriction: string;
  reward: string;
  mods: Partial<Mods>;
  rewardMods: Partial<Mods>;
}

/**
 * Challenge releases: restart the current release under a restriction. Ship it with at least the goal
 * (a release that grows this run's star curve by CHALLENGE.goalGain) for a permanent reward. Unlocked by the first major version.
 */
export const CHALLENGES: readonly ChallengeDef[] = [
  { id: 'legacy', name: 'Legacy codebase', branch: 'legacy', restriction: 'package prices grow 30% per copy', reward: 'packages cost 10% less, forever', mods: { costGrowth: 1.3 }, rewardMods: { costMul: 0.9 } },
  { id: 'cidown', name: 'CI is down', branch: 'ci-down', restriction: 'automation x0.1', reward: 'automation x1.5, forever', mods: { autoMul: 0.1 }, rewardMods: { autoMul: 1.5 } },
  { id: 'keyboard', name: 'Broken keyboard', branch: 'broken-keyboard', restriction: 'per tap x0.1', reward: 'per tap x1.5, forever', mods: { tapMul: 0.1 }, rewardMods: { tapMul: 1.5 } },
  { id: 'solo', name: 'Solo dev', branch: 'solo-dev', restriction: 'only the first 4 packages of each kind', reward: 'sprints and bugs pay x2, forever', mods: { maxTier: 4 }, rewardMods: { sprintReward: 2, bugReward: 2 } },
  { id: 'clean', name: 'Clean install', branch: 'clean-install', restriction: 'dotfiles do nothing', reward: '+25% stars from shipping, forever', mods: { dotfiles: false }, rewardMods: { starGain: 1.25 } },
];

export const CHALLENGE = {
  /** The goal: a release that grows this run's star curve by this fraction, about twice the lines shipped so far this run. */
  goalGain: 0.25,
  /** Each clear of a challenge raises its next goal by this much more. */
  goalStep: 0.1,
  /** Challenges can start once this run's star curve (before bonuses) reaches this, so they can't be done on an empty codebase. */
  minCurve: 20,
  /** A challenge release's build takes this many times as long: the restriction has to be lived with for a few minutes, however strong the player is. */
  buildMul: 3,
  /** A challenge can be cleared this many times. The first clear pays its reward and a workflow... */
  maxLevel: 5,
  /** ...and each clear after that adds this share of the reward again (level 5: twice the first clear's reward). */
  repeatStrength: 0.25,
  /** Once the founder has sold a company, a challenge can be cleared up to this many times... */
  founderMaxLevel: 99,
  /** ...and each clear past maxLevel adds this share of the reward again. */
  beyondStrength: 0.1,
};

/* ---------- the market: reviews, users and rival companies ---------- */

export const MARKET = {
  /** The app's name until the player renames it. */
  defaultName: 'my-app',
  /** New users from a release = usersPerCubeRootLine × cbrt(release lines) × (review / 3)². */
  usersPerCubeRootLine: 10,
  /** Users start drifting to rivals after this many quiet minutes since the last update (ship or major version)... */
  graceMinutes: 45,
  /** ...losing this share of them each quiet minute after that... */
  churnPerMinute: 0.01,
  /** Time away (game closed or asleep) counts as this share of quiet minutes, so being away costs less than idling in the game. */
  awayChurnRate: 0.175,
  /** ...but one quiet spell never costs more than this share of the users at the last update... */
  maxChurn: 0.5,
  /** ...and time away alone never takes it past this share. */
  awayMaxChurn: 0.25,
  /** A release reviewed at least winBackAt wins back this share of the users lost since the last update. */
  winBackAt: 4,
  winBack: 0.5,
  /** Each rival you are ahead of in the chart adds this to all output. */
  rankBonus: 0.05,
  /** Rival launches: announced with a warning; ship first to multiply that release's new users. */
  launch: { firstDelayMs: 10 * 60_000, minGapMs: 12 * 60_000, extraGapMs: 13 * 60_000, warningMs: 5 * 60_000, stealMul: 1.5, rivalGain: 0.05 },
  /** Scripts a first overtake drops. */
  overtakeScripts: 2,
  reviewsKept: 5,
  pressKept: 12,
};

export interface RivalDef {
  id: string;
  name: string;
  app: string;
  /** Users when the player first ships... */
  users: number;
  /** ...growing by this share of that each day. */
  growthPerDay: number;
}

/** Fictional competitors, smallest first. */
export const RIVALS: readonly RivalDef[] = [
  { id: 'hello', name: 'Hello World Inc', app: 'hello-app', users: 5_000, growthPerDay: 0.5 },
  { id: 'foo', name: 'Foo Corp', app: 'foo.io', users: 30_000, growthPerDay: 0.5 },
  { id: 'bar', name: 'BarSoft', app: 'bar', users: 200_000, growthPerDay: 0.5 },
  { id: 'legacy', name: 'Legacy Systems Inc', app: 'LegacyERP', users: 1_200_000, growthPerDay: 0.25 },
  { id: 'movefast', name: 'MoveFast Labs', app: 'movefast', users: 8_000_000, growthPerDay: 1 },
  { id: 'waterfall', name: 'Waterfall Ltd', app: 'GanttPro', users: 50_000_000, growthPerDay: 0.25 },
  { id: 'yak', name: 'Yak Shaving Co', app: 'yakr', users: 300_000_000, growthPerDay: 0.5 },
  { id: 'monolith', name: 'Monolith Global', app: 'Monolith', users: 2e9, growthPerDay: 0.5 },
  { id: 'synergy', name: 'Synergy Dynamics', app: 'Synergize', users: 12e9, growthPerDay: 0.5 },
  { id: 'cloudnine', name: 'Cloud Nine Systems', app: 'nimbus', users: 80e9, growthPerDay: 0.5 },
  { id: 'hype', name: 'Hype Cycle Inc', app: 'hypr', users: 500e9, growthPerDay: 1 },
  { id: 'unicorn', name: 'Unicorn Ventures', app: 'unicornify', users: 3e12, growthPerDay: 0.5 },
  { id: 'galaxy', name: 'Galaxy Brain AI', app: 'galaxybrain', users: 20e12, growthPerDay: 0.5 },
  { id: 'recursion', name: 'Recursion Corp', app: 'recurse', users: 150e12, growthPerDay: 0.5 },
  { id: 'bigtech', name: 'Big Tech Holdings', app: 'everything', users: 1e15, growthPerDay: 0.5 },
];

/** Made-up outlets for the press feed. */
export const OUTLETS: readonly string[] = ['The Daily Diff', 'Hacker Feed', 'Stack Trace Times', '/dev/news', 'Byte Beat', 'Ship Report', 'The Merge Request'];

/* ---------- the test suite: release quality ---------- */

export const TESTS = {
  /** The panel opens once this many releases have shipped in all. */
  unlockShips: 3,
  /** The share of written code that can go to tests instead (lines for tests don't count toward stars or spending). */
  budgets: [0, 0.1, 0.2, 0.3] as readonly number[],
  /** Coverage = the share of this release's code written as tests × leverage (a line of tests covers three of code). */
  leverage: 3,
  /** A release's review gains up to this at full coverage. */
  reviewBonus: 1,
  /** Tech debt builds up to this much slower at full coverage. */
  debtCut: 0.5,
};

/* ---------- user issues: a queue that fills over an hour ---------- */

export type IssueKind = 'bug' | 'feature' | 'support';

export const ISSUES = {
  /** The queue opens once the app has had this many users. */
  unlockUsers: 250_000,
  /** Users file an issue every this many minutes, playing or away... */
  everyMinutes: 5,
  /** ...until this many are open: then nobody waits for an answer, and nothing more is filed. */
  max: 12,
  /** Closing each pays this many seconds of typical output... */
  seconds: { bug: 45, feature: 20, support: 20 } as Record<IssueKind, number>,
  /** ...a bug report also pays off tech debt... */
  bugDebt: -2,
  /** ...a feature request adds to the next release's review (up to featureCap in all)... */
  featureReview: 0.1,
  featureCap: 0.5,
  /** ...and a support ticket keeps this share of the users. */
  supportUsers: 0.005,
};

/* ---------- after the IPO: quarters and acquisitions ---------- */

export const CORP = {
  /** A quarter lasts this many minutes of play. Time away doesn't run the clock (its revenue still comes in, at the offline rate). */
  quarterMinutes: 20,
  /** Revenue per user per quarter ($1 a month). */
  revenuePerUser: 3,
  /** The board's guidance for the first quarter: this share of what the users at the IPO would bring in. */
  firstGuidance: 0.9,
  /**
   * The board's guidance for the next quarter: the quarter just reported (or what the users at its end would bring in,
   * if that's more) × growth, plus streakStep for every quarter beaten in a row, up to streakCap. A miss resets the streak.
   */
  growth: 1.15,
  streakStep: 0.1,
  streakCap: 0.6,
  /** Each quarter beaten adds this to all output, for good (analyst upgrades). */
  beatBonus: 0.05,
  /** The stock moves by the surprise (revenue against guidance), within these limits. It starts at 100. */
  stockFloor: -0.3,
  stockCap: 0.5,
  /** A rival costs this much per user, times acquireGrowth for each rival bought before, paid partly in stock: cheaper as it rises. */
  pricePerUser: 30,
  acquireGrowth: 2.2,
  /** Users of an acquired rival who stay. */
  keepUsers: 0.5,
  /** Each rival acquired adds this to all output, for good, and still counts as behind you in the chart. */
  acquireBonus: 0.25,
  /** Quarterly reports kept. */
  reportsKept: 8,
  /**
   * The board also reads the trend: it expects this share of last quarter's growth to carry on through the next one
   * (when that comes to more than the usual target), so a company that is still exploding isn't handed a number it
   * beats a hundred times over, and one whose growth has just stalled is.
   */
  trendWeight: 0.7,
  /** ...but never more than this many times the run rate it closed on, however wild the last quarter was. */
  trendCap: 4,
  /** A rival is never priced as if it were smaller than this share of your own users: small ones cost real money too. */
  minTargetShare: 0.03,
};

/** The plan for the quarter: one per quarter, picked any time before it closes, and not taken back. */
export type PlanId = 'pricing' | 'marketing' | 'buyback';

export interface PlanDef {
  id: PlanId;
  name: string;
  blurb: string;
  rule: string;
}

export const PLANS: readonly PlanDef[] = [
  { id: 'pricing', name: 'raise prices', blurb: 'Make the quarter.', rule: 'x1.3 revenue for the rest of the quarter · users drift twice as fast · -20% new users from releases' },
  { id: 'marketing', name: 'marketing push', blurb: 'Buy growth.', rule: "costs 30% of your cash (at least 30% of a quarter's revenue) · +60% new users from releases this quarter" },
  { id: 'buyback', name: 'share buyback', blurb: 'Prop up the stock.', rule: "costs 30% of your cash (at least 30% of a quarter's revenue) · the stock rises 15% now, so every rival gets cheaper" },
];

export const PLAN = {
  pricingRevenue: 1.3,
  pricingChurn: 2,
  pricingUsers: 0.8,
  marketingCash: 0.3,
  marketingUsers: 1.6,
  buybackCash: 0.3,
  buybackStock: 1.15,
};

/* ---------- the architecture board: docker-compose.yml ---------- */

export type ServiceId = 'api' | 'worker' | 'db' | 'cache' | 'queue' | 'cdn' | 'lb' | 'monitor' | 'search';

export interface ServiceDef {
  id: ServiceId;
  /** The compose service name and its image. */
  name: string;
  image: string;
  rule: string;
  mods: Partial<Mods>;
}

/**
 * Services for the board. There are more services than slots, so the board is a build: each service has its own effect,
 * services placed side by side form links, and three linked services of the right kinds make a named pattern.
 */
export const SERVICES: readonly ServiceDef[] = [
  { id: 'api', name: 'api', image: 'node:22', rule: 'x1.15 per tap', mods: { tapMul: 1.15 } },
  { id: 'worker', name: 'worker', image: 'worker:latest', rule: 'x1.15 automation', mods: { autoMul: 1.15 } },
  { id: 'db', name: 'db', image: 'postgres:17', rule: '+8% stars from shipping', mods: { starGain: 1.08 } },
  { id: 'cache', name: 'cache', image: 'redis:8', rule: 'packages cost 6% less', mods: { costMul: 0.94 } },
  { id: 'queue', name: 'queue', image: 'rabbitmq:4', rule: '+30% sprint rewards', mods: { sprintReward: 1.3 } },
  { id: 'cdn', name: 'cdn', image: 'varnish:7', rule: '+20% new users from a release', mods: { usersMul: 1.2 } },
  { id: 'lb', name: 'lb', image: 'haproxy:3', rule: 'users drift 25% slower', mods: { churnMul: 0.75 } },
  { id: 'search', name: 'search', image: 'opensearch:2', rule: '+4% critical tap chance', mods: { critAdd: 0.04 } },
  { id: 'monitor', name: 'monitor', image: 'grafana:11', rule: 'tech debt builds 15% slower; services next to it work 50% harder', mods: { debtMul: 0.85 } },
];

export interface LinkDef {
  pair: [ServiceId, ServiceId];
  name: string;
  rule: string;
  mods: Partial<Mods>;
}

/** Links: two services in neighbouring slots (up, down, left or right) that work together. */
export const LINKS: readonly LinkDef[] = [
  { pair: ['api', 'cache'], name: 'cache-aside', rule: 'x1.1 per tap', mods: { tapMul: 1.1 } },
  { pair: ['api', 'lb'], name: 'replicas', rule: 'x1.08 per tap', mods: { tapMul: 1.08 } },
  { pair: ['api', 'search'], name: 'autocomplete', rule: 'x1.06 per tap', mods: { tapMul: 1.06 } },
  { pair: ['api', 'queue'], name: 'webhooks', rule: '+15% sprint rewards', mods: { sprintReward: 1.15 } },
  { pair: ['worker', 'queue'], name: 'job queue', rule: 'x1.12 automation', mods: { autoMul: 1.12 } },
  { pair: ['worker', 'db'], name: 'batch jobs', rule: 'x1.08 automation', mods: { autoMul: 1.08 } },
  { pair: ['db', 'cache'], name: 'query cache', rule: 'packages cost 4% less', mods: { costMul: 0.96 } },
  { pair: ['db', 'search'], name: 'indexing', rule: '+3% critical tap chance', mods: { critAdd: 0.03 } },
  { pair: ['cdn', 'lb'], name: 'edge network', rule: '+15% new users from a release', mods: { usersMul: 1.15 } },
  { pair: ['cdn', 'cache'], name: 'static assets', rule: '+10% new users from a release', mods: { usersMul: 1.1 } },
];

export type PatternId = 'threetier' | 'events' | 'edge' | 'observability';

export interface PatternDef {
  id: PatternId;
  name: string;
  needs: [ServiceId, ServiceId, ServiceId];
  rule: string;
  mods: Partial<Mods>;
}

/** Patterns: three named services all on the board and joined up (each next to at least one of the others). */
export const PATTERNS: readonly PatternDef[] = [
  { id: 'threetier', name: 'three-tier app', needs: ['api', 'db', 'cache'], rule: 'x1.1 all output', mods: { allMul: 1.1 } },
  { id: 'events', name: 'event-driven', needs: ['queue', 'worker', 'db'], rule: '+10% stars from shipping', mods: { starGain: 1.1 } },
  { id: 'edge', name: 'edge stack', needs: ['cdn', 'lb', 'cache'], rule: '+25% new users, users drift 25% slower', mods: { usersMul: 1.25, churnMul: 0.75 } },
  { id: 'observability', name: 'observability', needs: ['monitor', 'search', 'api'], rule: 'x1.5 bug rewards, tech debt builds 25% slower', mods: { bugReward: 1.5, debtMul: 0.75 } },
];

export const INFRA = {
  /** The board opens with the first funding round. */
  unlockRound: 1,
  /** Slots: this many at the Seed round, one more each round, up to a full board. */
  baseSlots: 3,
  maxSlots: 6,
  /** The board is this many slots wide. */
  columns: 3,
  /** A service next to the monitor has its own effect raised by this much. */
  monitorBoost: 0.5,
};

/* ---------- the roadmap: headline features and who the app is for ---------- */

export type SegmentId = 'dev' | 'biz' | 'fun';

export interface SegmentDef {
  id: SegmentId;
  name: string;
  blurb: string;
  rule: string;
  /** Features this segment asks for, in the order they come up. */
  features: readonly string[];
}

/** Who uses the app. Each headline feature brings its release's new users to one segment, and each segment pays its own way. */
export const SEGMENTS: readonly SegmentDef[] = [
  { id: 'dev', name: 'developers', blurb: 'They send pull requests.', rule: 'automation', features: ['a CLI', 'a public API', 'plugins', 'dark mode', 'vim keybindings', 'self-hosting'] },
  { id: 'biz', name: 'companies', blurb: 'They sign contracts.', rule: 'stars from shipping', features: ['single sign-on', 'audit logs', 'an admin console', 'an SLA', 'invoicing', 'SOC 2 compliance'] },
  { id: 'fun', name: 'everyone else', blurb: 'They tell their friends.', rule: 'lines per tap and new users', features: ['a mobile app', 'stickers', 'multiplayer', 'an AI assistant', 'themes', 'achievements'] },
];
export const SEGMENT_IDS = SEGMENTS.map((x) => x.id);

export const ROADMAP = {
  /** The roadmap opens once this many releases have shipped in all. */
  unlockShips: 4,
  /** A release with a headline feature brings this many times the new users. */
  headlineUsers: 1.2,
  /** What a segment pays when every user belongs to it; a share of the users pays that share of it. */
  devAuto: 0.5,
  bizStars: 0.3,
  /** Companies also pay more per user once the company is public. */
  bizRevenue: 1,
  funTap: 0.5,
  funUsers: 1,
  /** Product-market fit: a release whose project suits the segment the roadmap points at brings this many times the new users. */
  fitUsers: 1.25,
};

/* ---------- RFCs: long research on a real clock ---------- */

export type RfcId = 'monorepo' | 'canary' | 'runbooks' | 'flags' | 'remote' | 'standups' | 'backlog' | 'types' | 'fourday' | 'postmortems' | 'oss' | 'zerodowntime';

export interface RfcDef {
  id: RfcId;
  title: string;
  blurb: string;
  rule: string;
}

/** Each RFC is adopted once and kept for good, across rounds, major versions and new companies. One is discussed at a time. */
export const RFCS: readonly RfcDef[] = [
  { id: 'canary', title: 'Canary deploys', blurb: 'Ship to 10% first.', rule: 'keep 10% of every package when you ship' },
  { id: 'standups', title: 'Async standups', blurb: 'This meeting is now an email.', rule: 'sprint slots come back twice as fast' },
  { id: 'monorepo', title: 'One big repo', blurb: 'Every package in one place.', rule: 'package prices grow 14.5% per copy, not 15%' },
  { id: 'types', title: 'Strict types everywhere', blurb: 'any is banned. No exceptions.', rule: 'critical taps write x8, not x5' },
  { id: 'backlog', title: 'A groomed backlog', blurb: 'Someone finally sorted TODO.md.', rule: 'a fourth task in TODO.md' },
  { id: 'runbooks', title: 'Incident runbooks', blurb: 'Step 1: do not panic.', rule: 'outages and boss stages give 50% more time' },
  { id: 'flags', title: 'Feature flags', blurb: 'Broken code, switched off.', rule: 'escaped bugs add no tech debt' },
  { id: 'remote', title: 'Remote-first', blurb: 'The sun never sets on the repo.', rule: '+15% offline rate and +3h offline cap' },
  { id: 'fourday', title: 'The four-day week', blurb: 'Rested people type faster.', rule: 'flow state drains half as fast' },
  { id: 'postmortems', title: 'Blameless postmortems', blurb: 'What broke, not who.', rule: 'a lost boss fight adds no tech debt; a won one pays double' },
  { id: 'oss', title: 'An open-source core', blurb: 'Strangers fix your bugs for free.', rule: 'one more pull request to pick from after time away' },
  { id: 'zerodowntime', title: 'Zero-downtime deploys', blurb: 'Nobody notices a release. That is the point.', rule: 'users wait twice as long before drifting' },
];

export const RFC = {
  /** RFCs open once this many releases have shipped in all. */
  unlockShips: 5,
  /** Hours of real time (playing or away) the nth RFC takes: the first two fit in a sitting, the later ones are a day's wait. */
  hours: [0.25, 0.5, 1, 2, 4, 6, 8] as readonly number[],
  monorepoGrowth: 1.145,
  canaryKeep: 0.1,
  critMultiplier: 8,
  timeBonus: 1.5,
  offlineRate: 0.15,
  offlineHours: 3,
  flowDecay: 0.5,
  bossWinMul: 2,
  graceMul: 2,
  cooldownMul: 0.5,
};

/* ---------- pull requests from contributors, after time away ---------- */

export type PullId = 'perf' | 'deps' | 'refactor' | 'docs' | 'feat' | 'core';

export interface PullDef {
  id: PullId;
  /** The PR title, as a conventional commit. */
  title: string;
  author: string;
}

export const PULLS_DEFS: readonly PullDef[] = [
  { id: 'perf', title: 'perf: make the hot path fast', author: 'night-owl-42' },
  { id: 'deps', title: 'chore: bump every dependency', author: 'renovate-bot' },
  { id: 'refactor', title: 'refactor: untangle billing', author: 'tidy-first' },
  { id: 'docs', title: 'docs: a README people can follow', author: 'first-timer' },
  { id: 'feat', title: 'feat: the thing users kept asking for', author: 'power-user' },
  { id: 'core', title: 'rewrite the core loop (sorry, got carried away)', author: 'a-stranger' },
];

export const PULLS = {
  /** Contributors open pull requests after this long away, once the app has shipped. */
  minAwayS: 30 * 60,
  /** Longer absences bring better pull requests: tier 2 after this long, tier 3 after the next. */
  tierSeconds: [2 * 3600, 6 * 3600] as readonly number[],
  options: 3,
  /** perf: minutes of automation per tier. */
  perfMinutes: 10,
  /** deps: one script, plus one per tier. refactor: tech debt paid off per tier. */
  refactorDebt: 25,
  /** docs: share of users gained per tier. */
  docsUsers: 0.03,
  /** feat: share of the stars held gained per tier (at least one star). */
  featStars: 0.03,
  /** core: a rare one (from tier 2) adds this to all output for good, up to coreCap in all. */
  coreChance: 0.15,
  coreBonus: 0.02,
  coreCap: 0.5,
};

/* ---------- ~/bin/rules: when X, do Y ---------- */

export type RuleTrigger = 'flow' | 'sprint' | 'coffee' | 'boss' | 'outage' | 'launch' | 'ready' | 'debt' | 'idle' | 'issues' | 'quarter';
export type RuleAction = 'turbo' | 'nightly' | 'autotype' | 'sudo' | 'refactor' | 'ship' | 'triage' | 'standup';

export const RULE_TRIGGERS: readonly { id: RuleTrigger; label: string }[] = [
  { id: 'flow', label: 'flow is full' },
  { id: 'sprint', label: 'a sprint starts' },
  { id: 'coffee', label: 'coffee kicks in' },
  { id: 'boss', label: 'a boss fight starts' },
  { id: 'outage', label: 'prod goes down' },
  { id: 'launch', label: 'a rival announces a launch' },
  { id: 'ready', label: 'the release is ready to merge' },
  { id: 'debt', label: 'tech debt passes 40%' },
  { id: 'issues', label: 'six issues are open' },
  { id: 'quarter', label: 'a quarter has 2 minutes left' },
  { id: 'idle', label: 'no script is running' },
];

export const RULE_ACTIONS: readonly { id: RuleAction; label: string }[] = [
  { id: 'turbo', label: './turbo.sh' },
  { id: 'nightly', label: './nightly.sh' },
  { id: 'autotype', label: './autotype.sh' },
  { id: 'sudo', label: './sudo.sh' },
  { id: 'refactor', label: 'git refactor' },
  { id: 'ship', label: 'gh pr merge' },
  { id: 'triage', label: 'gh issue close --all' },
  { id: 'standup', label: 'start a sprint' },
];

export const RULES = {
  /** Rules open at this funding round (Series C). */
  unlockRound: 4,
  baseSlots: 2,
  debtAt: 40,
  issuesAt: 6,
  quarterLeftS: 120,
};

/* ---------- the true ending and founding again ---------- */

export type FounderTraitId = 'hacker' | 'operator' | 'storyteller' | 'bootstrapper';

export interface FounderTraitDef {
  id: FounderTraitId;
  name: string;
  rule: string;
  mods: Partial<Mods>;
}

/** What a founder brings to the next company: one trait per exit, and they stack. */
export const FOUNDER_TRAITS: readonly FounderTraitDef[] = [
  { id: 'hacker', name: 'the hacker', rule: 'x2 per tap', mods: { tapMul: 2 } },
  { id: 'operator', name: 'the operator', rule: 'x2 automation', mods: { autoMul: 2 } },
  { id: 'storyteller', name: 'the storyteller', rule: '+50% stars from shipping', mods: { starGain: 1.5 } },
  { id: 'bootstrapper', name: 'the bootstrapper', rule: 'packages cost 30% less', mods: { costMul: 0.7 } },
];

/** What the next company makes. Each industry plays by its own rules for the whole life of that company. */
export type IndustryId = 'devtools' | 'fintech' | 'games' | 'ai' | 'health' | 'social' | 'crypto' | 'gov';

export interface IndustryDef {
  id: IndustryId;
  name: string;
  blurb: string;
  rules: string[];
  mods: Partial<Mods>;
  /** What a company of this kind, open-sourced, adds for every level its library reaches (see OSS). */
  oss: { rule: string; mods: Partial<Mods> };
  /** Set for an industry the founder tree has to open first. */
  unlock?: FounderNodeId;
}

export const INDUSTRIES: readonly IndustryDef[] = [
  { id: 'devtools', name: 'Developer tools', blurb: 'Tools for people like you.', rules: ['no special rules'], mods: {}, oss: { rule: 'x1.1 automation', mods: { autoMul: 1.1 } } },
  {
    id: 'fintech', name: 'Fintech', blurb: 'Move money. Do not break things.',
    rules: ['compliance: a release under 30% test coverage loses a star in its review', 'x2 revenue once public', '+25% stars from shipping'],
    mods: { revenueMul: 2, starGain: 1.25 },
    oss: { rule: '+10% stars from shipping', mods: { starGain: 1.1 } },
  },
  {
    id: 'games', name: 'Game studio', blurb: 'Hits pay for everything. Nothing else does.',
    rules: ['x3 new users from a release', 'users drift three times as fast', 'x2 sprint rewards', 'tech debt builds 50% faster'],
    mods: { usersMul: 3, churnMul: 3, sprintReward: 2, debtMul: 1.5 },
    oss: { rule: 'x1.15 sprint rewards', mods: { sprintReward: 1.15 } },
  },
  {
    id: 'ai', name: 'AI lab', blurb: 'The model writes the code. The GPUs cost extra.',
    rules: ['x4 automation', 'x0.5 per tap', 'packages cost three times as much'],
    mods: { autoMul: 4, tapMul: 0.5, costMul: 3 },
    oss: { rule: 'packages cost 5% less', mods: { costMul: 0.95 } },
  },
  {
    id: 'health', name: 'Health tech', blurb: 'Nobody switches doctors. Nobody forgives a bug.',
    rules: ['users drift half as fast', 'x3 bug rewards', 'tech debt builds twice as fast'],
    mods: { churnMul: 0.5, bugReward: 3, debtMul: 2 },
    oss: { rule: 'x1.2 bug rewards', mods: { bugReward: 1.2 } },
  },
  {
    id: 'social', name: 'Social network', blurb: 'Everyone is here. Nobody pays.',
    rules: ['x5 new users from a release', 'users drift twice as fast', 'x0.5 revenue once public'],
    mods: { usersMul: 5, churnMul: 2, revenueMul: 0.5 },
    oss: { rule: '+15% new users from a release', mods: { usersMul: 1.15 } },
    unlock: 'social',
  },
  {
    id: 'crypto', name: 'Crypto exchange', blurb: 'Number go up. Mostly.',
    rules: ['x3 revenue once public', 'the stock moves twice as far on every quarter', 'tech debt builds 50% faster'],
    mods: { revenueMul: 3, stockMul: 2, debtMul: 1.5 },
    oss: { rule: '+15% revenue once public', mods: { revenueMul: 1.15 } },
    unlock: 'crypto',
  },
  {
    id: 'gov', name: 'Govtech', blurb: 'Slow to win. Impossible to lose.',
    rules: ['users never drift', 'x0.5 new users from a release', 'release builds take twice as long', '+50% stars from shipping'],
    mods: { churnMul: 0, usersMul: 0.5, buildMul: 2, starGain: 1.5 },
    oss: { rule: 'tech debt builds 10% slower', mods: { debtMul: 0.9 } },
    unlock: 'gov',
  },
];

export const INDUSTRY = {
  /** Fintech: the coverage a release needs to pass compliance, and what its review loses without it. */
  complianceCoverage: 0.3,
  compliancePenalty: 1,
};

export const FOUNDER = {
  /** Before reputation, each company sold doubled all output at the next one; saves from then are given the reputation that matches. */
  exitMul: 2,
  /** After a lost hearing, the regulators take this long to hear the deal again. */
  hearingRetryMs: 5 * 60_000,
};

/* ---------- the long game: term sheets, reputation, the founder tree and open source ---------- */

export type TermId = 'fickle' | 'strict' | 'activist' | 'bidding' | 'legacy' | 'cloud' | 'remote' | 'down' | 'nodot' | 'critics' | 'skeleton' | 'lockup';

export interface TermDef {
  id: TermId;
  name: string;
  rule: string;
  /** How much harder it makes the company: the heat of a company is the sum of its terms', and its sale pays more for it. */
  heat: number;
  mods: Partial<Mods>;
  /** Tougher terms only show once the founder tree's `terms` node is bought. */
  tough?: boolean;
}

/**
 * Term sheets: optional conditions the founder signs to found the next company. Each makes that company harder for its
 * whole life and adds its heat; selling a company pays reputation for the heat it was run at, and each industry keeps
 * the best heat it was sold at. Nothing forces a term: a company with none plays exactly as before.
 */
export const TERMS: readonly TermDef[] = [
  { id: 'fickle', name: 'fickle users', rule: 'users drift twice as fast', heat: 1, mods: { churnMul: 2 } },
  { id: 'strict', name: 'strict ci', rule: 'release builds take twice as long', heat: 1, mods: { buildMul: 2 } },
  { id: 'activist', name: 'activist board', rule: "the board's guidance is 25% higher", heat: 1, mods: { guidanceMul: 1.25 } },
  { id: 'bidding', name: 'bidding war', rule: 'rivals cost 50% more to buy', heat: 1, mods: { acquireMul: 1.5 } },
  { id: 'legacy', name: 'legacy codebase', rule: 'tech debt builds twice as fast', heat: 1, mods: { debtMul: 2 } },
  { id: 'cloud', name: 'cloud bill', rule: 'packages cost twice as much', heat: 1, mods: { costMul: 2 } },
  { id: 'remote', name: 'async only', rule: 'x0.5 per tap', heat: 1, mods: { tapMul: 0.5 } },
  { id: 'down', name: 'down rounds', rule: 'funding rounds multiply output x2, not x3', heat: 2, mods: { roundMul: 2 / 3 } },
  { id: 'nodot', name: 'no perks', rule: 'dotfiles do nothing', heat: 3, mods: { dotfiles: false }, tough: true },
  { id: 'critics', name: 'hostile press', rule: 'every review scores half a star lower', heat: 2, mods: { reviewAdd: -0.5 }, tough: true },
  { id: 'skeleton', name: 'skeleton crew', rule: 'two developers at most', heat: 2, mods: { teamCap: 2 }, tough: true },
  { id: 'lockup', name: 'lock-up', rule: 'quarters beaten add no output', heat: 2, mods: { beatMul: 0 }, tough: true },
];

/**
 * Reputation: what the founder's deals are worth, kept for good across every company after. Selling a company pays it;
 * from the second company on, so do every funding round, the IPO, every rival bought and every quarter beaten, as they
 * happen. All of it × (1 + perHeat × the company's heat).
 */
export const REP = {
  /** A sale pays base (× firstIndustry for the first company sold in an industry)... */
  base: 36,
  firstIndustry: 1.5,
  /** ...× (ownershipBase + the share of the company the founder still owns when it is sold)... */
  ownershipBase: 0.5,
  /**
   * ...each round before the IPO, the IPO and each quarter beaten (up to beatCap a company) pay these as they happen,
   * and the nth rival bought pays perRival × n (the big deals at the end pay most: 30 for all fifteen)...
   */
  perRound: 2,
  ipo: 10,
  perRival: 0.25,
  perBeat: 2,
  beatCap: 20,
  /** ...and everything is worth this much more for every point of heat. */
  perHeat: 0.25,
  /** Each point of reputation earned adds this to all output, for good, spent or not. */
  outputPer: 0.04,
};

export type FounderNodeId = 'network' | 'cofounder' | 'intros' | 'acquirer' | 'ir' | 'analysts' | 'social' | 'crypto' | 'gov' | 'terms' | 'cotrait' | 'maintainer' | 'instinct';
export type FounderBranch = 'start' | 'deals' | 'new' | 'oss' | 'self';

export interface FounderNodeDef {
  id: FounderNodeId;
  branch: FounderBranch;
  /** Shown as a file in ~/.founder/<branch>/. */
  file: string;
  name: string;
  summary: string;
  maxLevel: number;
  /** Reputation for the first level; each level after costs costGrowth times the last. */
  baseCost: number;
  costGrowth: number;
}

export const FOUNDER_BRANCHES: readonly { id: FounderBranch; label: string }[] = [
  { id: 'start', label: 'head start' },
  { id: 'deals', label: 'dealmaking' },
  { id: 'new', label: 'new ground' },
  { id: 'oss', label: 'open source' },
  { id: 'self', label: 'the founder' },
];

/** The founder tree: bought with reputation, kept for good, through every company after. */
export const FOUNDER_TREE: readonly FounderNodeDef[] = [
  { id: 'network', branch: 'start', file: 'network.md', name: 'your network', summary: 'new hires start one promotion up per level (mid-level, senior, staff)', maxLevel: 3, baseCost: 15, costGrowth: 2 },
  { id: 'intros', branch: 'start', file: 'intros.md', name: 'warm intros', summary: 'start each company with 25 stars per level', maxLevel: 3, baseCost: 15, costGrowth: 2 },
  { id: 'cofounder', branch: 'start', file: 'cofounder.md', name: 'a co-founder', summary: 'your most senior developer comes with you to the next company', maxLevel: 1, baseCost: 45, costGrowth: 1 },
  { id: 'acquirer', branch: 'deals', file: 'acquirer.md', name: 'serial acquirer', summary: 'rivals cost 20% less to buy per level', maxLevel: 3, baseCost: 25, costGrowth: 2 },
  { id: 'analysts', branch: 'deals', file: 'analysts.md', name: 'friendly analysts', summary: "the board's guidance is 5% lower per level", maxLevel: 3, baseCost: 25, costGrowth: 2 },
  { id: 'ir', branch: 'deals', file: 'investor-relations.md', name: 'investor relations', summary: 'quarters are 10% shorter per level', maxLevel: 3, baseCost: 30, costGrowth: 2 },
  { id: 'social', branch: 'new', file: 'social.md', name: 'social networks', summary: 'found social networks: x5 new users, users drift twice as fast, half the revenue', maxLevel: 1, baseCost: 60, costGrowth: 1 },
  { id: 'terms', branch: 'new', file: 'term-sheets.md', name: 'tougher terms', summary: 'four more term sheets, worth more heat: no perks, hostile press, skeleton crew, lock-up', maxLevel: 1, baseCost: 75, costGrowth: 1 },
  { id: 'crypto', branch: 'new', file: 'crypto.md', name: 'crypto exchanges', summary: 'found crypto exchanges: x3 revenue, a stock that moves twice as far, debt 50% faster', maxLevel: 1, baseCost: 90, costGrowth: 1 },
  { id: 'gov', branch: 'new', file: 'govtech.md', name: 'govtech', summary: 'found govtech: users never drift, half the new users, slow builds, +50% stars', maxLevel: 1, baseCost: 120, costGrowth: 1 },
  { id: 'cotrait', branch: 'new', file: 'second-trait.md', name: 'two hats', summary: 'pick a second trait each time you found a company', maxLevel: 1, baseCost: 180, costGrowth: 1 },
  { id: 'maintainer', branch: 'oss', file: 'maintainer.md', name: 'maintainer', summary: 'your open-source libraries gain stars 50% faster per level', maxLevel: 4, baseCost: 30, costGrowth: 2 },
  { id: 'instinct', branch: 'self', file: 'instinct.md', name: "founder's instinct", summary: 'x1.25 all output per level, no cap (each level costs twice the last)', maxLevel: Infinity, baseCost: 40, costGrowth: 2 },
];

export const FOUNDER_VALUES = {
  introsStars: 25,
  acquirerCut: 0.2,
  analystsCut: 0.05,
  irCut: 0.1,
  maintainerSpeed: 0.5,
  instinctMul: 1.25,
};

/**
 * Open source: every company sold is published as a library, which gathers GitHub stars on the real clock (time away
 * counts). Each level it reaches adds what its industry is good at (IndustryDef.oss) to every company after, and pays
 * reputation. Each level needs levelStep times the stars of the last, so the clock runs for weeks.
 */
export const OSS = {
  /** Stars an hour a library gathers, × (1 + perHeat × the heat its company was sold at), × the maintainer node. */
  starsPerHour: 25,
  perHeat: 0.25,
  /** Stars for the first level, and how many times as many for each level after. */
  firstLevel: 50,
  levelStep: 4,
  /** Reputation paid when a library reaches a level: this × the level. */
  repPerLevel: 2,
  /** Libraries kept (the oldest stop counting past this many). */
  maxLibraries: 40,
};

/* ---------- stack mastery: what a language teaches you ---------- */

export interface MasteryPerk {
  /** The mastery level that teaches it. */
  level: number;
  name: string;
  rule: string;
  mods: Partial<Mods>;
}

export const MASTERY = {
  /** Releases shipped in a stack for each level of mastery in it... */
  levels: [3, 10, 25, 50, 100] as readonly number[],
  /** ...and past the last, a level each time that many releases doubles (200, 400, 800...): no cap, but it slows. */
  beyondStep: 2,
  /** Every level, in any stack, adds this to all output for good: five stacks at level 2 beat one at level 5. */
  bonusPerLevel: 0.05,
};

/** What each stack teaches at levels 1, 3 and 5. These only apply to runs written in that stack. */
export const MASTERY_PERKS: Record<LanguageId, readonly MasteryPerk[]> = {
  ts: [
    { level: 1, name: 'strict mode', rule: 'x1.1 all output', mods: { allMul: 1.1 } },
    { level: 3, name: 'type inference', rule: 'packages cost 10% less', mods: { costMul: 0.9 } },
    { level: 5, name: 'no more any', rule: 'x1.2 all output', mods: { allMul: 1.2 } },
  ],
  py: [
    { level: 1, name: 'virtualenvs', rule: 'tech debt builds 20% slower', mods: { debtMul: 0.8 } },
    { level: 3, name: 'list comprehensions', rule: 'x1.2 per tap', mods: { tapMul: 1.2 } },
    { level: 5, name: 'batteries included', rule: 'packages cost 15% less', mods: { costMul: 0.85 } },
  ],
  go: [
    { level: 1, name: 'goroutines', rule: 'x1.2 automation', mods: { autoMul: 1.2 } },
    { level: 3, name: 'gofmt', rule: 'tech debt builds 25% slower', mods: { debtMul: 0.75 } },
    { level: 5, name: 'one static binary', rule: 'x1.33 per tap (the typing penalty is gone)', mods: { tapMul: 4 / 3 } },
  ],
  rs: [
    { level: 1, name: 'clippy', rule: '+5% critical tap chance', mods: { critAdd: 0.05 } },
    { level: 3, name: 'cargo', rule: 'packages cost 20% less (the premium is gone)', mods: { costMul: 0.8 } },
    { level: 5, name: 'zero-cost abstractions', rule: 'x1.25 all output', mods: { allMul: 1.25 } },
  ],
  hs: [
    { level: 1, name: 'monads, finally', rule: 'x1.33 per tap', mods: { tapMul: 4 / 3 } },
    { level: 3, name: 'property tests', rule: 'test coverage counts x1.5 more', mods: { coverageMul: 1.5 } },
    { level: 5, name: 'if it compiles', rule: '+25% stars from shipping', mods: { starGain: 1.25 } },
  ],
  cob: [
    { level: 1, name: 'copybooks', rule: 'x2 per tap', mods: { tapMul: 2 } },
    { level: 3, name: 'the mainframe', rule: 'x1.5 automation', mods: { autoMul: 1.5 } },
    { level: 5, name: 'too big to fail', rule: 'users drift half as fast again', mods: { churnMul: 0.5 } },
  ],
};

/* ---------- the critics: who reviews each kind of app, and what a name is worth ---------- */

/** How a review reads: a rave (4.5★+), good (3.5+), mixed (2.5+) or a pan. */
export type ReviewBand = 'rave' | 'good' | 'mixed' | 'pan';

export interface CriticDef {
  /** The outlet that covers this kind of app. */
  outlet: string;
  /** What its readers are, for the release panel. */
  readers: string;
  /** Review lines by band; {app} is the app's name, {v} the version. */
  lines: Record<ReviewBand, readonly string[]>;
  /** The prize this kind of app wins, once, when its name with these critics reaches acclaimed. */
  award: string;
}

/** Every kind of project has its own press. A game is not reviewed by the people who review an ERP. */
export const CRITICS: Record<ProjectId, CriticDef> = {
  webapp: {
    outlet: 'Launch Hunt', readers: 'early adopters', award: 'Product of the Day',
    lines: {
      rave: ['{app} {v} is #1 today, and it earned it', '{app} {v}: signed up in ten seconds, stayed all afternoon', 'The {app} {v} landing page does not lie, for once'],
      good: ['{app} {v}: clean, quick, upvoted', '{app} {v} does one thing and the thing works', 'Solid launch for {app} {v}; the comments are kind'],
      mixed: ['{app} {v}: nice gradient, where is the product?', '{app} {v} is fine. So are the other forty today', '{app} {v} asks for an email before showing anything'],
      pan: ['{app} {v}: the cookie banner is the best feature', '{app} {v} 404s on its own pricing page', 'Maker of {app} {v} replies to every comment. It does not help'],
    },
  },
  cli: {
    outlet: 'The Terminal Tribune', readers: 'people with opinions about shells', award: 'Front Page, Three Days Running',
    lines: {
      rave: ['{app} {v}: one binary, no config, instant. Finally', '{app} {v} replaced four scripts and an alias I was ashamed of', 'The {app} {v} man page is a joy. We read all of it'],
      good: ['{app} {v}: sensible flags, fast start', '{app} {v} pipes well and exits 0', '{app} {v} respects NO_COLOR. Respect returned'],
      mixed: ['{app} {v}: good tool, 300 dependencies', '{app} {v} works, but why does it phone home?', '{app} {v} has --help and -h and they disagree'],
      pan: ['{app} {v} segfaults on --version', '{app} {v}: rewritten in what? Why?', '{app} {v} wants sudo to print the date'],
    },
  },
  enterprise: {
    outlet: 'CIO Quarterly', readers: 'procurement', award: 'Leader, Upper-Right Quadrant',
    lines: {
      rave: ['{app} {v} moves into the leaders quadrant', '{app} {v}: the rollout finished early. Nobody knows what to do', 'Analysts call {app} {v} "a platform". They mean it kindly'],
      good: ['{app} {v} passes the security questionnaire on the first try', '{app} {v}: strong roadmap, stronger slide deck', '{app} {v} integrates with everything you regret buying'],
      mixed: ['{app} {v}: capable, once the consultants leave', '{app} {v} requires a steering committee', '{app} {v} is a visionary. Visionaries ship late'],
      pan: ['{app} {v}: the training course has a training course', '{app} {v} slips to a niche player', 'Buyers of {app} {v} form a support group'],
    },
  },
  game: {
    outlet: 'Polygon Count', readers: 'players', award: 'Engine of the Year',
    lines: {
      rave: ['{app} {v}: 10/10, it has a little something for everyone', '{app} {v} holds 60 frames with the whole map on fire', 'Built on {app} {v}: three of this month\'s best games'],
      good: ['{app} {v}: 8/10, the physics finally behave', '{app} {v} loads fast and looks better than it should', '{app} {v} makes a small team look like a big one'],
      mixed: ['{app} {v}: 6/10, wait for the patch', '{app} {v} is ambitious. The frame rate is not', '{app} {v}: great trailer'],
      pan: ['{app} {v}: 3/10, the horse is inside the wall again', '{app} {v} shipped the debug menu and little else', 'Refunds for games on {app} {v} set a record'],
    },
  },
  startup: {
    outlet: 'Disrupt Daily', readers: 'investors', award: 'Startup to Watch',
    lines: {
      rave: ['{app} {v} is growing faster than its own servers', '{app} {v}: the rare demo that is also the product', 'Everyone at the conference had {app} {v} open'],
      good: ['{app} {v} finds its market', '{app} {v}: scrappy, fast, oddly profitable', '{app} {v} ships weekly and it shows'],
      mixed: ['{app} {v} pivots again', '{app} {v}: Uber for something, apparently', '{app} {v} has a waitlist for the waitlist'],
      pan: ['{app} {v}: a solution, still looking', '{app} {v} burns bright, mostly burns', 'Founders of {app} {v} "excited for what is next"'],
    },
  },
  os: {
    outlet: 'the kernel mailing list', readers: 'maintainers', award: 'Merged Without Comment',
    lines: {
      rave: ['Re: {app} {v}: applied, thanks', 'Re: {app} {v}: this is how you write a scheduler', 'Re: {app} {v}: no notes. I checked twice'],
      good: ['Re: {app} {v}: looks sane, queued for next', 'Re: {app} {v}: boots on my laptop and the fan is quiet', 'Re: {app} {v}: fine, but fix your whitespace'],
      mixed: ['Re: {app} {v}: why is this in the kernel?', 'Re: {app} {v}: NAK until someone explains the locking', 'Re: {app} {v}: works, breaks suspend, as is tradition'],
      pan: ['Re: {app} {v}: NAK. NAK. NAK', 'Re: {app} {v}: this broke userspace. We do not break userspace', 'Re: {app} {v}: I have read it and I need a walk'],
    },
  },
};

/** A name for each kind of app, from the reviews its releases have had. */
export type ReputationTier = 'unknown' | 'panned' | 'mixed' | 'respected' | 'acclaimed';

export const REPUTATION = {
  /** Reviews of one kind of app before it has a name at all. */
  minReviews: 3,
  /** The standing score moves this far toward each new review. */
  weight: 0.3,
  respectedAt: 3.5,
  acclaimedAt: 4.5,
  pannedBelow: 2.5,
  /** What a name does to the new users a release of that kind brings. */
  users: { unknown: 1, panned: 0.85, mixed: 1, respected: 1.15, acclaimed: 1.3 } as Record<ReputationTier, number>,
};
