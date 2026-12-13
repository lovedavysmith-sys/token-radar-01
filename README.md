# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/lovedavysmith-sys/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/lovedavysmith-sys/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it ranks the 193 protocols in the sealed snapshot that
record no token yet by implied launch value — TVL × a category multiple
calibrated on the 128 protocols whose token already trades, × momentum ×
maturity — and gives each a concrete farm plan with amounts, cadence and
costs. The dashboard is sortable and filterable with a detail view per
protocol; protocols whose token already trades appear only in its
calibration table, never on the board.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

Node 22.18 or later, standard library only. It writes `out/board.json`,
`out/dashboard/` (open `index.html`), `out/screenshots/` and
`out/dossier.json`. Without `--input` it reads `/input/snapshot.json` and
writes `/output`, as the grader runs it.

---

<sub>Entered on [make.fun](https://make.fun/?ref=cbeettqz&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
