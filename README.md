# SegueProSolar

Plan a solar installation in India, compare installers and download a proposal.

## Run locally

Use Node.js 26 LTS and pnpm 10.26.0.

```sh
pnpm install
pnpm dev
```

Open <http://localhost:3000>. The Hono API listens at <http://127.0.0.1:4000/health>.
If these ports are in use, set `PORT` or `API_PORT` in your shell before
starting the dev command.
The default setup uses Leaflet, Esri imagery, toggleable CARTO reference
labels, submitted Nominatim searches and live PVGIS. Built-in city and PIN
centres provide approximate results when address lookup is unavailable.
It loads the built-in dealer
directory when PostGIS is unavailable. With network access unavailable, the
planner uses a labelled illustrative sunlight profile.

Use **Use My Current Location** on localhost or HTTPS to set the site pin and
see the browser's reported accuracy. You can drag the pin and edit drawn
vertices at rooftop zoom. Drawing area on either map uses the WGS84
ellipsoid. A suggested DISCOM should be confirmed from the electricity bill.

### Enable optional providers

Copy `.env.example` to `.env` in the monorepo root and restart `pnpm dev`
after changing settings.

- Set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` for top-down Google hybrid maps and
  India-only Places autocomplete. Use a browser key restricted to your
  domain with Maps JavaScript API and Places API (New) enabled.
- Set server-only `GOOGLE_MAPS_API_KEY` for Google Places and Solar, or use
  `GOOGLE_SOLAR_API_KEY` to split the Solar credential. Roof scan coverage varies.
  The map allows manual drawing when a roof scan is unavailable.
- Configure `NOMINATIM_URL` and `NOMINATIM_USER_AGENT` for your deployment.
  Set `NOMINATIM_REVERSE_URL` if reverse lookup is at a different base path.
  Public OSM lookup is intended for light use and runs on form submission
  with caching, app identification, attribution and a per-process rate limit.
  Use a managed or self-hosted endpoint for a production deployment.
- Set `SOLAR_PROVIDER_MODE=mock` for repeatable sunlight estimates without PVGIS
  or Google Solar.

### Use PostGIS

Uncomment the local `DATABASE_URL` in `.env`, then run:

```sh
docker compose up -d --wait
pnpm db:setup
```

The Compose image uses PostgreSQL 19 with PostGIS 3.7. Drizzle manages the
schema and routes dealer queries through `ST_DWithin` when seeded data is
available. The fallback uses Haversine distance.

### Use the Python solar service

Set `SOLAR_ENGINE_URL=http://127.0.0.1:8000` in `.env`. In another terminal,
run the following with Python 3.12 or newer and `uv` installed:

```sh
cd services/solar-engine
uv sync
uv run uvicorn main:app --port 8000
```

FastAPI exposes Shapely geometry and PVGIS generation estimates with pvlib
solar-position diagnostics. The Hono API can do the geometry and PVGIS calls
independently.

## Vercel Services

Import the repository as a single Vercel project, keep the Root Directory at
the repository root, and select the **Services** framework preset. The preset
requires Services beta access. The root [`vercel.json`](vercel.json) defines:

| Service | Public routes | Internal calls |
| --- | --- | --- |
| `web` | `/` and the frontend routes | Browser requests use same-origin `/api/…` |
| `api` | `/api` and `/api/…` | Calls `solar-engine` at runtime through `INTERNAL_SOLAR_ENGINE_URL` |
| `solar-engine` | Internal | Calls the public PVGIS provider |

Vercel injects `INTERNAL_SOLAR_ENGINE_URL`. Leave it out of the project
environment settings and `.env`. If you want PostGIS in the deployment,
configure `DATABASE_URL` for a reachable PostgreSQL database with PostGIS
enabled and run `pnpm db:setup` against that database once. With no database
configured, the API uses the built-in directory. Google API keys remain optional.

Run the local Vercel gateway from the repository root with a current Vercel
CLI and `uv` on your PATH:

```sh
pnpm install
vercel dev --local --listen 3200
```

Open <http://localhost:3200> and check <http://localhost:3200/api/health>.
Solar API requests can reach the private Python service through its binding.

## Data and estimates

- The shared catalog contains 25 real providers across three tiers and 15
  utilities. Dealer distances use city or neighbourhood reference points.
  Vendor source links differentiate a dated or current list from company
  marketing. The app leaves unverified rating, warranty, equipment and
  installation-time fields blank.
- The editable tariff values, capacity ranges, coverage, rates and simplified
  tax treatment are planning assumptions. State rules, connection type, and
  electricity tariffs depend on the site and utility. The national 500 kW
  net-metering reference is conditional and the planner only applies a grid
  cap if entered.
- The central subsidy model uses the
  [PM Surya Ghar residential schedule](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2010133&lang=1&reg=6).
  The optional UP top-up uses the
  [state policy](https://invest.up.gov.in/wp-content/uploads/2025/03/Final-Policy-Highlight_240325.pdf#page=55).
  The comparison assumes compliant equipment only when selected in the planner.
  A listing alone cannot confirm equipment eligibility or a subsidy award.
- Cash flow is undiscounted, caps gross bill savings at current annual spend,
  and includes standard planning assumptions disclosed below its chart.
  Confirm a site survey, line-item quote and utility terms before procurement.

## Verification

```sh
pnpm typecheck
pnpm test
pnpm build
```
