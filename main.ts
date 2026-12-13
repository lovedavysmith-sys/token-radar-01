// Token launch radar entrypoint.
//
// Reads the sealed snapshot, ranks every protocol that records no token by
// implied launch value (lib/model.ts states the model), and writes the
// board, the dashboard with its data, the screenshots and the dossier to
// the output directory. Deterministic: same snapshot in, same bytes out.

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildBoard,
  FARM_TEMPLATES,
  type Snapshot,
} from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));

function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

const inputPath = argValue('--input') ?? '/input/snapshot.json';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const snap = JSON.parse(readFileSync(inputPath, 'utf8')) as Snapshot;
const { rows, calibration } = buildBoard(snap);
const watchCovered = rows.filter((r) => r.watchlist).length;

mkdirSync(outputDir, { recursive: true });

// The board: full rows with farm plans, plus the model stated in meta so a
// reader of board.json alone can see where every number came from.
const board = {
  meta: {
    as_of: snap.as_of,
    source: snap.source,
    floor_usd: snap.floor_usd,
    protocols_in_snapshot: snap.protocols.length,
    watchlist_size: snap.watchlist.length,
    watchlist_covered: watchCovered,
    model:
      'implied_value_usd = tvl_usd x category multiple x momentum x maturity. ' +
      'Category multiple is the median market-cap/TVL of same-category protocols ' +
      'whose token already trades (comps winsorized to [0.005, 3]), blended ' +
      'with the global median in log space with prior weight 8 and capped to ' +
      '[0.03, 0.90]; categories with no traded comp use the global median. ' +
      'Momentum = 1 + 0.6*clamp(change_7d,-25,25)/100. ' +
      'Maturity = 0.85 + 0.30*(1-exp(-age_days/540)). Unreported growth or age ' +
      'is neutral. Rank is implied value alone; readiness is a separate ' +
      '0-100 display score from scale, age, chain spread and momentum.',
    calibration: {
      live_token_protocols: calibration.live_count,
      global_median_multiple: calibration.global_multiple,
      by_category: calibration.by_category,
    },
  },
  rows: rows.map((r) => ({
    rank: r.rank,
    slug: r.slug,
    name: r.name,
    category: r.category,
    chains: r.chains,
    tvl_usd: r.tvl_usd,
    change_7d: r.change_7d,
    age_days: r.age_days,
    multiple: r.multiple,
    momentum: r.momentum,
    maturity: r.maturity,
    implied_value_usd: r.implied_value_usd,
    readiness: r.readiness,
    watchlist: r.watchlist,
    farm_steps: r.farm_steps,
  })),
};
writeFileSync(join(outputDir, 'board.json'), JSON.stringify(board, null, 1) + '\n');

// Dashboard + screenshots, copied as committed.
cpSync(join(repoRoot, 'dashboard'), join(outputDir, 'dashboard'), { recursive: true });
cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });

// Dashboard data, compact arrays with dictionaries. The farm templates ship
// once here and the page expands the same strings board.json carries.
const cats: string[] = [];
const chainNames: string[] = [];
const catIdx = (c: string): number => {
  let i = cats.indexOf(c);
  if (i < 0) i = cats.push(c) - 1;
  return i;
};
const chainIdx = (c: string): number => {
  let i = chainNames.indexOf(c);
  if (i < 0) i = chainNames.push(c) - 1;
  return i;
};
const templateKeys = Object.keys(FARM_TEMPLATES);
const data = {
  meta: {
    as_of: snap.as_of,
    floor: snap.floor_usd,
    protocols: snap.protocols.length,
    watchlist: snap.watchlist.length,
    covered: watchCovered,
    live: calibration.live_count,
    global: calibration.global_multiple,
  },
  cats,
  chains: chainNames,
  templates: FARM_TEMPLATES,
  templateKeys,
  calib: calibration.by_category.map((c) => [c.category, c.n, c.median, c.used]),
  rows: rows.map((r) => [
    r.rank,
    r.slug,
    r.name,
    catIdx(r.category),
    r.chains.map(chainIdx),
    r.tvl_usd,
    r.change_7d,
    r.age_days,
    r.implied_value_usd,
    r.multiple,
    r.momentum,
    r.maturity,
    r.readiness,
    r.watchlist ? 1 : 0,
    r.core_amount,
    r.step_keys.map((k) => templateKeys.indexOf(k)),
  ]),
};
writeFileSync(
  join(outputDir, 'dashboard', 'data.js'),
  'window.RADAR=' + JSON.stringify(data) + ';\n',
);

// The dossier the judge reads, built by the kit's library from the output.
const dossier = buildDossier(outputDir, { text_max_bytes: 65536 });
writeFileSync(join(outputDir, 'dossier.json'), dossier);

const top = rows[0];
console.log(
  `board: ${rows.length} rows, watchlist ${watchCovered}/${snap.watchlist.length}, ` +
    `top ${top.name} $${top.implied_value_usd.toLocaleString('en-US')}, ` +
    `dossier ${dossier.length} bytes`,
);
