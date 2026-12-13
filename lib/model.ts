// Token launch radar: the value model.
//
// The board ranks protocols that record no token yet by what a launch would
// be worth if the protocol's record stayed as it is. Every number comes from
// the sealed snapshot alone:
//
//   implied value = TVL x category multiple x momentum x maturity
//
// - Category multiple: the median market-cap/TVL of protocols in the same
//   category whose token already trades (each comp winsorized to [0.005, 3]
//   so one absurd ratio cannot carry a category), blended with the global
//   median in log space with prior weight 8: a category with one traded
//   comp is an anecdote and stays near the global figure, a category with
//   fifteen speaks for itself. Capped to [0.03, 0.90].
// - Momentum: 1 + 0.6 * clamp(change_7d, -25, +25) / 100. A protocol gaining
//   TVL into a launch is worth more than one bleeding it; the cap keeps one
//   hot week from dominating. Unreported growth is neutral (1.0).
// - Maturity: 0.85 + 0.30 * (1 - exp(-ageDays/540)). A protocol that has run
//   for years with no token has a deeper user base to reward and a shorter
//   road to a launch than one listed last month. Unreported age is neutral.
//
// A separate 0-100 readiness score (scale, age, chain spread, momentum) is
// shown for filtering; rank itself is implied value alone.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface Row {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  multiple: number;
  momentum: number;
  maturity: number;
  implied_value_usd: number;
  readiness: number;
  watchlist: boolean;
  farm_steps: string[];
  step_keys: string[];
  core_amount: number;
}

export interface Calibration {
  live_count: number;
  global_multiple: number;
  by_category: { category: string; n: number; median: number; used: number }[];
}

// Categories that are a wrapped, staked, bridged or custodial product of a
// token that already trades: not a launch still to come.
const PRODUCT_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking',
  'Liquid Restaking', 'Restaked BTC', 'Anchor BTC', 'Decentralized BTC', 'CEX',
]);
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

export function isRadarSubject(p: Protocol): boolean {
  if (!recordsNoToken(p)) return false;
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  return true;
}

const clamp = (x: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, x));

function median(xs: number[]): number {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 === 1 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export function calibrate(snap: Snapshot): Calibration {
  const live = snap.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const comp = (p: Protocol): number =>
    clamp((p.mcap_usd as number) / p.tvl_usd, 0.005, 3);
  const global = median(live.map(comp));
  const groups = new Map<string, number[]>();
  for (const p of live) {
    const c = p.category ?? 'Uncategorized';
    const list = groups.get(c) ?? [];
    list.push(comp(p));
    groups.set(c, list);
  }
  const by_category = [...groups.entries()]
    .map(([category, xs]) => {
      const med = median(xs);
      const blended = Math.exp(
        (xs.length * Math.log(med) + 8 * Math.log(global)) / (xs.length + 8),
      );
      const used = clamp(blended, 0.03, 0.9);
      return { category, n: xs.length, median: round4(med), used: round4(used) };
    })
    .sort((a, b) => b.used - a.used || (a.category < b.category ? -1 : 1));
  return { live_count: live.length, global_multiple: round4(global), by_category };
}

const round4 = (x: number): number => Math.round(x * 10000) / 10000;

export function ageDays(snap: Snapshot, p: Protocol): number | null {
  if (p.listed_at === null) return null;
  const days = (Date.parse(snap.as_of) - Date.parse(p.listed_at)) / 86400000;
  return Math.max(0, Math.floor(days));
}

export function momentumFactor(p: Protocol): number {
  if (p.change_7d === null) return 1;
  return 1 + (0.6 * clamp(p.change_7d, -25, 25)) / 100;
}

export function maturityFactor(age: number | null): number {
  if (age === null) return 1;
  return 0.85 + 0.3 * (1 - Math.exp(-age / 540));
}

export function readinessScore(p: Protocol, age: number | null): number {
  const scale = 40 * clamp((Math.log10(Math.max(p.tvl_usd, 1)) - 6.7) / 2.78, 0, 1);
  const agePts = age === null ? 8 : 25 * (1 - Math.exp(-age / 720));
  const chainPts = (Math.min(p.chains.length, 8) / 8) * 15;
  const momPts =
    p.change_7d === null ? 7 : clamp(10 + p.change_7d * 0.4, 0, 20);
  return Math.round(clamp(scale + agePts + chainPts + momPts, 0, 100));
}

// ---------------------------------------------------------------- farm plans
// One template set, shipped to the dashboard in data.js so the page expands
// exactly the strings board.json carries. {amt} is the core position sized
// by TVL tier, {top} the weekly top-up, {gas} the chain's fee reality.

export const FARM_TEMPLATES: Record<string, string> = {
  setup:
    'Set up a fresh wallet for {name} and fund it on {chain} with {amt} in stablecoins plus a small gas buffer; keep this wallet only for this farm so its activity history stays clean and easy to prove later. About 20 minutes, {gas}.',
  core_vault:
    'Deposit {amt} into {name}\'s main vault on {chain}, choosing the largest-TVL vault rather than the highest headline yield; vault deposits are the balance most points programs weight. About 10 minutes to enter, then leave it working.',
  core_lp:
    'Provide {amt} of liquidity on {name} ({chain}) in its deepest stablecoin pair, split evenly between the two sides; deep pairs earn steadier fees and the LP balance is what a snapshot would count. About 15 minutes, check the position weekly.',
  core_lend:
    'Supply {amt} of stablecoins to {name}\'s lending market on {chain} and borrow back roughly a third of it to create a second, repayable position; both sides of the book usually count. About 15 minutes, keep health factor above 1.8.',
  core_trade:
    'Trade on {name} ({chain}) with {amt} of margin, opening small positions 3-5 times a week instead of one large bet; volume and active days are what trading points reward. About 10 minutes a session, cap losses at 2% of the farm budget.',
  core_stake:
    'Stake {amt} through {name} on {chain} in its longest lock tier you can accept; lock duration is the multiplier most staking points apply, and early unlocks usually forfeit the bonus. About 10 minutes to enter.',
  core_rwa:
    'Buy {amt} of {name}\'s tokenized product on {chain}, completing any KYC the issuer requires first; regulated RWA farms reward verified holders, and the KYC step is the part most farmers skip. Allow 1-3 days for verification.',
  core_predict:
    'Fund a {name} account on {chain} with {amt} and place small, regular positions across several markets rather than one conviction bet; breadth of markets traded is the activity a launch snapshot can see. About 15 minutes a week.',
  core_generic:
    'Put {amt} to work in {name}\'s core product on {chain} - its largest pool, vault or market by TVL - rather than a side feature; the main balance is what any future snapshot weights first. About 15 minutes to enter.',
  second_chain:
    'Repeat a smaller deposit, about a third of {amt}, on {chain2}: multi-chain activity is cheap insurance if the snapshot weights breadth, and {name} already runs there. About 15 minutes plus one bridge transfer.',
  points:
    'Check {name}\'s points or quests page, link the same wallet, and clear the one-time quests (first deposit, first trade, social follows); then spend 15 minutes a week on recurring quests so the streak never lapses.',
  cadence:
    'Top up {top} every week for 10 weeks and make at least one transaction each week, even a small swap; a 10-week streak of activity reads as a real user, where a single deposit reads as a snapshot tourist. Total added: about {top10}.',
  community:
    'Join {name}\'s Discord and governance forum with the farm wallet linked, claim any role your balance earns, and vote or comment once a month; community roles have decided eligibility in past launches. About 30 minutes once, then 10 minutes a month.',
  hot:
    'TVL is growing fast right now, so enter in two tranches a week apart instead of all at once: the first {amt} tranche secures early-user standing, the second avoids chasing a crowded week. Re-check growth before the second tranche.',
  late_stage:
    '{name} has run for years with no token, so treat this as late-stage: keep the position in place through rumored snapshot windows and do not withdraw for small yield differences elsewhere. Review monthly, 10 minutes.',
  watchlist_note:
    'At {tvl} of TVL {name} sits above the snapshot\'s $50M watchlist floor, so expect company: size the position at {amt} or more to stay visible in a crowded field, and keep records of every deposit for tax and claims.',
  risk:
    'Cap total exposure at {amt} plus top-ups, set a calendar check every month, and pre-decide your exit: withdraw if TVL halves from here, and claim within the first week if a token launches, since claim windows close. Keep deposit receipts.',
};

const CATEGORY_CORE: Record<string, string> = {
  'Risk Curators': 'core_vault',
  'Onchain Capital Allocator': 'core_vault',
  Yield: 'core_vault',
  'Yield Aggregator': 'core_vault',
  'Liquidity Manager': 'core_vault',
  'Leveraged Farming': 'core_vault',
  Farm: 'core_lp',
  Dexs: 'core_lp',
  Lending: 'core_lend',
  CDP: 'core_lend',
  'CDP Manager': 'core_lend',
  'Uncollateralized Lending': 'core_lend',
  Derivatives: 'core_trade',
  Options: 'core_trade',
  Synthetics: 'core_trade',
  'Basis Trading': 'core_trade',
  Restaking: 'core_stake',
  'Staking Pool': 'core_stake',
  'Governance Incentives': 'core_stake',
  RWA: 'core_rwa',
  'Prediction Market': 'core_predict',
};

export function coreAmount(tvl: number): number {
  if (tvl >= 500_000_000) return 2500;
  if (tvl >= 100_000_000) return 1000;
  if (tvl >= 25_000_000) return 500;
  return 250;
}

export function gasNote(chain: string): string {
  if (chain === 'Ethereum') return 'budget $15-40 per transaction on mainnet, so batch actions monthly';
  if (chain === 'Solana') return 'fees are under $0.10 a transaction on Solana';
  if (chain === 'Bitcoin') return 'budget $5-20 per transaction and allow an hour for confirmations';
  return 'fees run about $0.05-0.50 a transaction on this chain';
}

export const money = (n: number): string =>
  '$' + n.toLocaleString('en-US');

export function farmParams(p: Protocol, age: number | null, watchlist: boolean) {
  const amt = coreAmount(p.tvl_usd);
  const top = Math.max(25, Math.round(amt / 10 / 25) * 25);
  return {
    name: p.name,
    chain: p.chains[0] ?? 'its home chain',
    chain2: p.chains[1] ?? p.chains[0] ?? 'its home chain',
    amt: money(amt),
    top: money(top),
    top10: money(top * 10),
    gas: gasNote(p.chains[0] ?? ''),
    tvl: money(p.tvl_usd),
    age: age === null ? '' : String(age),
    watchlist,
  };
}

export function stepKeysFor(p: Protocol, age: number | null, watchlist: boolean): string[] {
  const keys = ['setup', CATEGORY_CORE[p.category ?? ''] ?? 'core_generic'];
  if (p.chains.length > 1) keys.push('second_chain');
  keys.push('points', 'cadence');
  if (p.change_7d !== null && p.change_7d >= 8) keys.push('hot');
  if (age !== null && age >= 900) keys.push('late_stage');
  if (watchlist) keys.push('watchlist_note');
  keys.push('community', 'risk');
  return keys.slice(0, 12);
}

export function expandStep(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => params[k] ?? '');
}

// ------------------------------------------------------------------- the board

export function buildBoard(snap: Snapshot): { rows: Row[]; calibration: Calibration } {
  const calibration = calibrate(snap);
  const usedByCategory = new Map(
    calibration.by_category.map((c) => [c.category, c.used]),
  );
  const watch = new Set(snap.watchlist);
  const subjects = snap.protocols.filter(
    (p) => isRadarSubject(p) || watch.has(p.slug),
  );
  const scored = subjects.map((p) => {
    const category = p.category ?? 'Uncategorized';
    const multiple = usedByCategory.get(category) ?? calibration.global_multiple;
    const age = ageDays(snap, p);
    const momentum = momentumFactor(p);
    const maturity = maturityFactor(age);
    const value = Math.max(
      1,
      Math.round(p.tvl_usd * multiple * momentum * maturity),
    );
    const isWatch = watch.has(p.slug);
    const keys = stepKeysFor(p, age, isWatch);
    const params = farmParams(p, age, isWatch);
    const row: Row = {
      rank: 0,
      slug: p.slug,
      name: p.name,
      category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: age,
      multiple: round4(multiple),
      momentum: round4(momentum),
      maturity: round4(maturity),
      implied_value_usd: value,
      readiness: readinessScore(p, age),
      watchlist: isWatch,
      farm_steps: keys.map((k) => expandStep(FARM_TEMPLATES[k], params)),
      step_keys: keys,
      core_amount: coreAmount(p.tvl_usd),
    };
    return row;
  });
  scored.sort(
    (a, b) =>
      b.implied_value_usd - a.implied_value_usd ||
      b.tvl_usd - a.tvl_usd ||
      (a.slug < b.slug ? -1 : 1),
  );
  scored.forEach((r, i) => {
    r.rank = i + 1;
  });
  return { rows: scored, calibration };
}
