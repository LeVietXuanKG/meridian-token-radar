# meridian-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Meridian Token Launch Radar prices 198 pre-token DeFi protocols from the sealed DefiLlama snapshot (covering 40/40 watchlist protocols and accounting for all 758 snapshot records) using Huber-robust log-log regression gated by both Leave-One-Out and temporal Walk-Forward cross-validation, conformal P20-P80 ranges, empirical peer launch odds, and chain-costed farming verdicts in net $/hour.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kits/token-radar-01-kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=678h3ekp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
