![avax-l1-fuel](./assets/logo-wordmark.png)

**Live:** [avax-l1-fuel.vercel.app](https://avax-l1-fuel.vercel.app) · **Docs:** [README](#api)

**ACP-77 Avalanche L1 validator balance watchdog** — weighted quorum collapse simulator (75% AlphaConfidence/K), Prometheus exporter, alert bot, and encrypted `platform-cli` top-up planner. Zero runtime dependencies (Node.js 18+).

![avax-l1-fuel Web Console — Live Mainnet Henesys L1](docs/img/1-console-mainnet.png)

*Live Web Console on mainnet: real P-Chain balances, runway countdowns, quorum survival curve, ready-to-run top-up commands.*

## Screenshots

**KPI dashboard** — consensus stall countdown, active weighted stake, fee rate, refill floor:

![KPI dashboard](docs/img/2-kpis-mainnet.png)

**1x–10x fee surge stress-test** — runways compress in real time (at 8x: stall drops from 98.3d to **12.3d**, whole fleet into WARNING):

![Fee stress test at 8x on live mainnet](docs/img/3-fee-stress-8x.png)

**Validator table** — status, balance, runway bar, 30-day refill, CSV / JSON export:

![Validator P-Chain balance table](docs/img/4-validator-table.png)

## Features

- **Weighted quorum survival engine** — countdowns to 80% / 75% (AlphaConfidence/K) / 67% BFT collapse + survival curve
- **1x–10x fee surge stress-test** — simulate dynamic ACP-77 fee spikes, watch runway compression live
- **Prometheus exporter** (`/metrics`) + Grafana dashboard + alert rules
- **Multi-channel alerts** — Telegram / Discord / Webhook, deduplicated with cooldown
- **Safe top-up planner** — budget-capped `platform-cli l1 increase-validator-balance` commands, no private keys anywhere
- **Hardened server** — CSP / `nosniff` / `DENY`, rate limiting, CB58 validation, SSRF-safe RPC allowlist, multi-RPC failover
- **Pure-DOM Web Console** — no framework, no CDN; **zero runtime dependencies**

## Quick Start

```bash
npm test                                # Unit & security tests (5/5)
node src/cli.mjs watch                  # Inspect live Mainnet Henesys L1
node src/cli.mjs plan --max-avax 20     # Budget-capped platform-cli top-up plan
npm start                               # Web Console (http://127.0.0.1:8787) + /metrics
docker compose up --build               # App + Prometheus + Grafana
```

## API

| Endpoint | Description |
|---|---|
| `GET /api/inspect?network=mainnet\|fuji&subnetId=<CB58>` | Fleet report: balances, runway, quorum countdowns, survival curve |
| `GET /api/plan?subnetId=...&targetDays=30&triggerBelowDays=14&maxBudgetAvax=20` | Budget-capped top-up plan |
| `GET /api/health` | Health, version, monitored subnets |
| `GET /metrics` | Prometheus exposition (`avax_l1_*`) |

## Prometheus Metrics

`avax_l1_validator_balance_avax` · `avax_l1_validator_runway_seconds` · `avax_l1_validator_active` · `avax_l1_fleet_active_weight_ratio` · `avax_l1_fleet_topup_30d_avax` · `avax_l1_fleet_quorum_halt_seconds{threshold="0.80\|0.75\|0.67"}` · `avax_l1_fee_price_navax_per_second` · `avax_l1_scrape_success`

## Configuration

Copy `.env.example` to `.env`:

```bash
AVAX_NETWORK=mainnet
SUBNET_IDS=jmLmezoViv3F72XLzpdmSNk3qLEGb72g5EYkp3ij4wHXPF2KN
AVAX_P_CHAIN_RPCS=https://api.avax.network/ext/bc/P   # optional failover pool
PORT=8787
HOST=127.0.0.1
POLL_INTERVAL_SECONDS=60
RATE_LIMIT_PER_MIN=60
WARNING_DAYS=30
CRITICAL_DAYS=7
ALERT_COOLDOWN_MINUTES=60
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
DISCORD_WEBHOOK_URL=
GENERIC_WEBHOOK_URL=
```

## Security

No private keys in browser or server — top-ups run locally via `platform-cli` with an encrypted keystore (Argon2id + AES-256-GCM). Security headers, rate limiting, CB58 validation, RPC allowlist (no SSRF), multi-RPC failover.

## License

MIT — see [LICENSE](LICENSE).
