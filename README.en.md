# Nian (小念)

[简体中文](README.md) · **English**

> Catches the ideas that flash through your mind, keeps them warm, and wakes you up when the time is right.

Live product: <https://nian.eccxai.com>

## What it is

Nian is a **decision-driven personal agent** for individual creators. It watches your information sources, merges each day's signals and reasons about them against a living profile of you, and hands you **at most three decision cards a day**. If a card excites you, keep pushing it forward inside the card; if the timing isn't right yet, Nian keeps it waiting for you, wakes you up when the conditions are met, and checks back with you regularly.

The product UI and most of the documentation are in Chinese.

> Screenshot placeholders: `docs/screenshots/today.png` (Today), `docs/screenshots/follow.png` (Follow-up), `docs/screenshots/signals.png` (Signals), `docs/screenshots/me.png` (Me). To be added.

## Features

- **Four spaces**: Today (decision cards), Follow-up (weekly calendar and things you're waiting on), Signals (a morning-paper style funnel of the day's signals), Me (your profile and "you, as Nian sees you").
- **Public signals and private reasoning are separated**: the platform fetches, de-duplicates and merges public signals once a day for everyone; private reasoning uses only your own profile and the model you connect.
- **Many sources**: RSS / OPML import, RSSHub routes, an X (Twitter) account bridge, a WeChat official-account catalog, and "drop it to Nian" — paste a link and Nian reads it.
- **Bring your own model**: paste your API key under Settings → Model connections and the provider is detected automatically; different jobs (writing cards, merging signals, …) can use models from different providers. The platform pays only for the shared public sift, plus one sponsored "today's cards" run for each new account.
- **Daily schedule**: public signals are processed once a day and reused site-wide; everyone gets their cards at the writing time they choose.
- **Multi-user with isolation**: account authentication, public/private data separation, optional self-hosted anti-automation proof.
- **Zero-build front end**: `web/` is native ES modules plus a few vendored libraries; there is no bundling step.

## Self-hosting quick start

Requires Node.js 24 or later.

```sh
git clone https://github.com/1Ecc/nian.git
cd nian
npm ci
npm start
```

Open <http://127.0.0.1:4180>. A fresh instance lets you register an account directly. To create an administrator, run on the machine that runs Nian:

```sh
node server/cli.js admin:create <username>
```

Common commands (all from `package.json`):

```sh
npm test                  # automated tests (no network)
npm run daily             # run today's daily batch once by hand
npm run status            # fetch, sift and token statistics
npm run check:docs        # validate doc links, size budgets and the index
npm run catalog:sync      # sync the model catalog
npm run eval:readers      # evaluate the link readers
```

Isolated run (leaves your everyday data alone, uses port 4181, scheduler and models off):

```sh
NIAN_DATA_DIR="$(mktemp -d)" NIAN_PORT=4181 \
NIAN_PUBLIC_URL=http://localhost:4181 \
NIAN_LLM=none NIAN_SCHEDULER=off npm start
```

### Docker Compose

`deploy/` contains a `Dockerfile` and `compose.yml` (non-root, read-only filesystem, separate data and secrets volumes, port published on the host loopback only by default):

```sh
docker compose -f deploy/compose.yml build
docker compose -f deploy/compose.yml run --rm nian node server/cli.js admin:create <username>
docker compose -f deploy/compose.yml up -d
```

To serve over HTTPS, see `deploy/Caddyfile.example`: reverse-proxy Caddy to local port `4180` and set `NIAN_PUBLIC_URL`. More deployment notes (Chinese): [docs/global/delivery/部署方案.md](docs/global/delivery/部署方案.md).

### Always-on service on macOS

```sh
scripts/service.sh install    # install as a LaunchAgent for the current user
scripts/service.sh status
scripts/service.sh restart    # after changing code or .env
scripts/service.sh logs
scripts/service.sh uninstall
```

## Configuration

Settings are read from process environment variables first, then `.secrets/*.env`, then `.env` in the repository root. Copy `.env.example` to `.env` and adjust. **Do not put secrets in `.env`; keep them under `.secrets/`. Neither is committed to Git.**

| Variable | Purpose |
| --- | --- |
| `NIAN_HOST`, `NIAN_PORT` | Listen address and port, default `127.0.0.1:4180` |
| `NIAN_ALLOW_REMOTE` | Set to `1` to allow binding a non-loopback address |
| `NIAN_TRUST_PROXY` | Set to `1` when running behind a TLS reverse proxy |
| `NIAN_PUBLIC_URL` | Public URL(s), comma-separated |
| `NIAN_DATA_DIR` | Data directory, default `data/` |
| `NIAN_TZ` | Site time zone, default `Asia/Shanghai` |
| `NIAN_REGISTRATION_OPEN` | Set to `0` to close self-registration |
| `NIAN_AUTH_PROOF` | Set to `1` to require an anti-automation proof on sign-up and sign-in |
| `NIAN_SCHEDULER`, `NIAN_SCHEDULER_CONCURRENCY` | In-process scheduler switch and concurrency; set `off` when using an external scheduler |
| `NIAN_PUBLIC_AT` | Daily time the platform processes public signals, `HH:MM` |
| `NIAN_PUBLIC_LLM_BASE`, `NIAN_PUBLIC_LLM_MODEL`, `NIAN_PUBLIC_LLM_DAILY_TOKENS` | OpenAI-compatible endpoint, model and daily token budget for the public sift |
| `NIAN_PUBLIC_LLM_KEY` | API key for the public sift. `.secrets/public-llm.json` (mode 0600) takes precedence; can also be injected by the deployment environment |
| `NIAN_FIRST_ROUND_TOKENS`, `NIAN_FIRST_ROUND_DAILY` | Per-run token cap and site-wide daily count cap for the one-time sponsored first round for new accounts (ADR-0015) |
| `NIAN_PUSH` | Push notifications switch, default `off` (retired, see ADR-0014) |
| `NIAN_GROUP_QR` | Path to the community-group QR image shown in the feedback dialog, default `data/public/wechat-qr.png`; if missing, only text is shown |
| `NIAN_LLM`, `NIAN_MODEL_SIFT`, `NIAN_MODEL_TRANSLATE`, `NIAN_LLM_FALLBACKS` | Legacy environment-level model entry. Default `none`; connecting your own model in the web UI is recommended |
| `NIAN_SIFT_LIMIT`, `NIAN_SIFT_BATCH_SIZE`, `NIAN_SIFT_BATCH_CHARS`, `NIAN_SIFT_CONCURRENCY`, `NIAN_WEAK_SCORE` | Merge batch sizes and scoring threshold |
| `NIAN_RSSHUB_BASE` | RSSHub instance, defaults to a public instance; self-hosting is recommended |
| `NIAN_X_BRIDGE`, `NIAN_FXTWITTER_BASE` | X bridge: `fxtwitter` (default), `rsshub` or `off` |
| `NIAN_JINA_READER`, `NIAN_JINA_KEY` | Fallback reader (and its key) when "drop it to Nian" can't extract the article body |
| `NIAN_WECHAT_CATALOG_SYNC`, `NIAN_WECHAT_RSS_BASE` | WeChat official-account catalog sync, and the address of a self-hosted we-mp-rss / WeWe RSS |
| `NIAN_AIHOT_SOCKS_PROXY` | Only if AIHOT must be reached through a proxy |

Credentials live only in: `.secrets/*.env` (as environment variables), `.secrets/public-llm.json` (public sift key), and each user's own connections under Settings → Model connections. Never commit real values or paste them into issues.

## Architecture

```text
Browser (web/, native ES modules, no build)
        │  same-origin HTTP / JSON
        ▼
Node.js server (server/index.js)
  ├─ api.js / auth.js        API, accounts and sessions
  ├─ pipeline/ + readers/    fetch → de-duplicate → merge → translate; link readers
  ├─ scheduler.js            daily schedule: public signal processing and per-user card writing
  ├─ llm/                    model connections: user keys, cross-provider routing, public sift
  ├─ me*.js / follow*.js     profile, reasoning, decision cards and follow-up
  └─ db.js                   SQLite (data/)
External: RSS / HN / GitHub / Product Hunt / RSSHub / fxtwitter / Jina Reader / model providers
```

Directories: `server/` back end, `web/` production front end, `prototype/` interactive prototypes, `deploy/` deployment files, `scripts/` operations scripts, `test/` automated tests, `docs/` documentation.

## Documentation (Chinese)

- Docs hub: [docs/README.md](docs/README.md)
- Current specs and decision index: [docs/spec/INDEX.md](docs/spec/INDEX.md)
- Product definition: [docs/global/product/产品定义.md](docs/global/product/产品定义.md)
- System architecture: [docs/global/architecture/系统架构.md](docs/global/architecture/系统架构.md)
- Deployment: [docs/global/delivery/部署方案.md](docs/global/delivery/部署方案.md)

## Contributing

Issues and pull requests are welcome. Run `npm test` and `npm run check:docs` before submitting. Please do not report vulnerabilities in public issues; use "Report a vulnerability" on the repository's Security tab.

## License

[AGPL-3.0](LICENSE). You may use, modify and self-host Nian freely; if you offer a modified version to others as a network service, you must publish its source under AGPL-3.0 as well.

## Links

- Product: <https://nian.eccxai.com>
