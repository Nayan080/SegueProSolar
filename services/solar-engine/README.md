# Solar engine

Run `uv sync` and then `uv run uvicorn main:app --reload --port 8000` from
this directory. Set `SOLAR_ENGINE_URL=http://127.0.0.1:8000` in the monorepo
`.env` to use this service.

The service measures polygon area with Shapely, subtracts the union of
obstacles, and returns PVGIS output with pvlib solar-elevation references.
