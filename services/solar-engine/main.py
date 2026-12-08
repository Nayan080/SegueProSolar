from datetime import datetime
from os import getenv
from typing import Annotated

import httpx
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from geographiclib.geodesic import Geodesic
from pydantic import BaseModel, Field
from pvlib.solarposition import get_solarposition
from shapely import make_valid
from shapely.geometry import Polygon
from shapely.ops import unary_union

app = FastAPI(title="SegueProSolar Solar Engine", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "solar-engine"}


class Point(BaseModel):
    lat: Annotated[float, Field(ge=6, le=38)]
    lng: Annotated[float, Field(ge=67, le=99)]


Ring = Annotated[list[Point], Field(max_length=200)]


class Geometry(BaseModel):
    polygon: Ring
    obstacles: Annotated[list[Ring], Field(max_length=30)] = Field(default_factory=list)


@app.post("/geometry")
def geometry(request: Geometry) -> dict[str, float]:
    if len(request.polygon) < 3:
        return {"areaSqm": 0, "usableSqm": 0, "excludedSqm": 0}
    def coordinates(ring: list[Point]):
        return make_valid(Polygon([(point.lng, point.lat) for point in ring]))

    def ring_area(ring) -> float:
        model = Geodesic.WGS84.Polygon()
        for lng, lat in ring.coords:
            model.AddPoint(lat, lng)
        return abs(model.Compute()[2])

    def area(shape) -> float:
        if isinstance(shape, Polygon):
            if shape.is_empty:
                return 0
            return ring_area(shape.exterior) - sum(ring_area(hole) for hole in shape.interiors)
        return sum(area(part) for part in getattr(shape, "geoms", ()))

    site = coordinates(request.polygon)
    excluded = unary_union([coordinates(ring) for ring in request.obstacles if len(ring) >= 3])
    usable = site.difference(excluded)
    site_area = area(site)
    usable_area = max(0, min(site_area, area(usable)))
    return {"areaSqm": site_area, "usableSqm": usable_area, "excludedSqm": site_area - usable_area}


MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


@app.get("/yield")
async def solar_yield(
    lat: Annotated[float, Query(ge=6, le=38)],
    lon: Annotated[float, Query(ge=67, le=99)],
    mountingplace: Annotated[str, Query(pattern="^(free|building)$")] = "building",
    angle: Annotated[float | None, Query(ge=0, le=90)] = None,
    aspect: Annotated[float, Query(ge=-180, le=180)] = 0,
):
    params = {"lat": lat, "lon": lon, "peakpower": 1, "loss": 14,
              "mountingplace": mountingplace, "outputformat": "json"}
    if angle is None:
        params["optimalinclination"] = 1
    else:
        params.update(angle=angle, aspect=aspect)
    base = getenv("PVGIS_BASE_URL", "https://re.jrc.ec.europa.eu/api/v5_3/").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=5.5) as client:
            response = await client.get(f"{base}/PVcalc", params=params)
            response.raise_for_status()
            rows = response.json()["outputs"]["monthly"]["fixed"]
        if len(rows) != 12 or any(row["month"] != i + 1 for i, row in enumerate(rows)):
            raise ValueError("Unexpected month series")
        monthly = [{"month": MONTHS[i], "kwhPerKw": float(row["E_m"]),
                    "irradiation": float(row["H(i)_m"])} for i, row in enumerate(rows)]
    except (httpx.HTTPError, KeyError, ValueError, TypeError) as error:
        raise HTTPException(status_code=502, detail="PVGIS did not provide a usable month series") from error

    # Independent solar-position reference for midday shading review.
    samples = pd.DatetimeIndex([datetime(2026, month, 15, 12) for month in range(1, 13)], tz="Asia/Kolkata")
    position = get_solarposition(samples, lat, lon)
    return {"source": "PVGIS", "monthly": monthly,
            "midMonthNoonElevation": position["apparent_elevation"].round(1).tolist()}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(getenv("PORT", "8000")))
