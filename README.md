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
The planner starts in New Delhi and uses Leaflet, Esri imagery and reference
tiles, submitted Nominatim searches and live PVGIS. No GIS API keys are required.
Esri imagery is a hosted service with its own terms. Built-in city and PIN
centres provide approximate results when address lookup is unavailable.
It loads the built-in dealer
directory when PostGIS is unavailable. With network access unavailable, the
planner uses a labelled illustrative sunlight profile.

Use **Use My Current Location** on localhost or HTTPS to set the site pin and
see the browser's reported accuracy. You can drag the pin and edit drawn
vertices at rooftop zoom. If geolocation fails, the planner returns to New Delhi.
**Click roof** uses mapped OpenStreetMap buildings via Overpass. Missing
footprints can be traced by hand. A footprint measures the plan view of the
building and cannot reveal tilt, shading, obstructions or structural suitability.
The planner uses GeographicLib's WGS84 ellipsoid after clipping obstacle
overlaps. Public GIS services may be unavailable or rate limited.

### Enable optional providers

Copy `.env.example` to `.env` in the monorepo root and restart `pnpm dev`
after changing settings.

- Configure `NOMINATIM_URL` and `NOMINATIM_USER_AGENT` for your deployment.
  Set `NOMINATIM_REVERSE_URL` if reverse lookup is at a different base path.
  Public OSM lookup is intended for light use and runs on form submission
  with caching, app identification, attribution and a per-process rate limit.
  Use a managed or self-hosted endpoint for a production deployment.
- Set `OVERPASS_URL` to use another compatible Overpass instance.
- Set `SOLAR_PROVIDER_MODE=mock` for an illustrative regional sunlight profile
  without PVGIS. Live PVGIS yield is cached by 0.05° grid cell and mounting type.

### Utility and incentive data

The `utility_regions` table and bundled fallback cover indicative zones for
NDMC, BRPL, BYPL, TPDDL and PVVNL. These are **planning polygons**, and adjacent
connections may use a different utility. Confirm the provider on the bill.
Authoritative regional MultiPolygons can be loaded in PostGIS with country,
currency, tariff, and subsidy metadata. Indian pricing remains the planner default.
The Delhi estimate applies the September 2026 capital subsidy rules when enabled.
Use legacy GBI only for an existing eligible installation. Verify eligibility at
[Delhi Solar Portal](https://solar.delhi.gov.in/) or the
[PM Surya Ghar portal](https://pmsuryaghar.gov.in/).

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
configured, the API uses the built-in directory and utility polygons.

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

### Solar store

Open the store directly or use the planner cart button to carry the site details into a proposed cart. Run `pnpm db:setup` to apply the store migration and load sample catalog offers. Without a database, the catalog and checkout preview work from the bundled data.

Seed offers are illustrative. Production offers need actual stock, verified seller records, and model-level ALMM evidence. Checkout saves an order request and a locked milestone schedule. Payment collection, escrow releases, and supplier dispatch require external integrations.

### Buyer enquiries and vendor records

Apply the latest migration before enabling enquiries. Configure `PARTNER_LEAD_WEBHOOK_URL` only for a trusted recipient of consented quote and site visit requests. Loan enquiries and checkout leads are stored for follow-up.

To import a deactivated list downloaded from PM Surya Ghar, provide a CSV with a `name` column and its official HTTPS source URL:

```powershell
./scripts/sync-deactivated-vendors.ps1 -CsvPath ./vendors.csv -SourceUrl https://pmsuryaghar.gov.in/
```

The import adds or updates listed names. Omission from a later file does not reinstate a vendor. Sponsorship is opt-in on the product or dealer record. The public event endpoint writes impression and click events to application logs.

Set `WHATSAPP_SUPPORT_NUMBER` to the verified international support number. The optional `DELHI_BUILDING_FOOTPRINTS_JSON` accepts an attributed OSM building snapshot represented as closed rings of latitude and longitude points. Keep the snapshot current and distributed with its OSM attribution.

### Site identity and contact

The web app uses the production origin in `apps/web/src/app/seo.ts` for canonicals, social previews, and the sitemap. The sitemap includes the public locality and catalog pages. The manifest and branded icons are served by the web app.

Contact requests require a configured `DATABASE_URL` and write consented messages to `qualified_leads` with kind `contact`. Ensure this queue is monitored before launch. Set `WHATSAPP_SUPPORT_NUMBER` on the web service to show the verified support number on Contact and in the footer.

### Solar AI Studio

Open `/ai` for the bill scanner, quote auditor, solar advisor and official policy library. Samples, supported text patterns and the versioned policy excerpts work without Groq. For live inference set `GROQ_API_KEY` on the API service only, plus the optional model overrides in `.env.example`. Use the Groq console to confirm the selected models are available on your account.

Remove personal identifiers from bills and quotes before submission. The app does not save Studio uploads or conversations. When live inference is configured, document input goes to Groq. The Studio rate limiter runs per API instance. Update `packages/shared/data/policy-kb.json` when official guidance changes. Quote price bands use the existing calculator's indicative installation estimate rather than a live market price feed.
