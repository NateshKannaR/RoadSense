"""Fetch real OpenStreetMap centerlines (via OSRM) and Copernicus 30m DEM elevation (via Open-Meteo).

Outputs `scenarios/real_corridors.json` with verified public map geometries and elevations.
"""

import json
import subprocess
from pathlib import Path

SPECS = [
    {
        "id": "valparai-sh78-real",
        "name": "SH-78 Valparai Ghat · Real Hairpins (OSM)",
        "region": "Anamalai Hills, Coimbatore, Tamil Nadu",
        "description": "Real OpenStreetMap alignment along State Highway 78 ascending from Aliyar Foothills through Western Ghats hairpin bends.",
        "start": "76.9685,10.4535",
        "end": "76.9825,10.4360",
        "width": 6.5,
        "speed_limit": 30,
        "default_speed": 48,
        "crossing": False,
    },
    {
        "id": "kolli-hills-real",
        "name": "Kolli Hills Ghat · Real Switchbacks (OSM)",
        "region": "Namakkal District, Eastern Ghats, Tamil Nadu",
        "description": "Real OpenStreetMap geometry across steep continuous hairpin bends climbing Kolli Hills.",
        "start": "78.3235,11.2795",
        "end": "78.3385,11.2675",
        "width": 6.0,
        "speed_limit": 30,
        "default_speed": 45,
        "crossing": False,
    },
    {
        "id": "ooty-kalhatti-real",
        "name": "Kalhatti Ghat · Real Ooty Descent (OSM)",
        "region": "Nilgiris District, Tamil Nadu",
        "description": "Real OpenStreetMap alignment on the steep Kalhatti ghat escarpment connecting Ooty and Masinagudi.",
        "start": "76.6880,11.4660",
        "end": "76.6960,11.4480",
        "width": 6.2,
        "speed_limit": 30,
        "default_speed": 50,
        "crossing": False,
    },
    {
        "id": "thoppur-nh44-real",
        "name": "NH-44 Thoppur Ghat · Real Freight Grade (OSM)",
        "region": "Dharmapuri District, Tamil Nadu",
        "description": "Real OpenStreetMap National Highway 44 downhill freight gradient corridor in Thoppur Ghat.",
        "start": "78.0595,11.9610",
        "end": "78.0655,11.9380",
        "width": 7.5,
        "speed_limit": 50,
        "default_speed": 72,
        "crossing": False,
    },
]


def fetch_route(start_lonlat: str, end_lonlat: str) -> tuple[list[list[float]], float]:
    url = f"https://router.project-osrm.org/route/v1/driving/{start_lonlat};{end_lonlat}?geometries=geojson&overview=full"
    raw = subprocess.check_output(["curl", "-4", "-sS", "--max-time", "25", url]).decode()
    data = json.loads(raw)
    route = data["routes"][0]
    coords = route["geometry"]["coordinates"]
    if len(coords) > 120:
        step = max(1, len(coords) // 110)
        sampled = coords[::step]
        if sampled[-1] != coords[-1]:
            sampled.append(coords[-1])
        coords = sampled
    return coords, float(route["distance"])


def fetch_elevations(coords: list[list[float]]) -> list[float]:
    elevs: list[float] = []
    for i in range(0, len(coords), 90):
        chunk = coords[i : i + 90]
        lats = ",".join(f"{c[1]:.6f}" for c in chunk)
        lons = ",".join(f"{c[0]:.6f}" for c in chunk)
        url = f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lons}"
        raw = subprocess.check_output(["curl", "-4", "-sS", "--max-time", "20", url]).decode()
        elevs.extend(float(v) for v in json.loads(raw)["elevation"])
    return elevs


def main():
    root = Path(__file__).resolve().parents[1]
    out = []
    for s in SPECS:
        coords, dist_m = fetch_route(s["start"], s["end"])
        elevs = fetch_elevations(coords)
        pts_3d = [
            [round(c[0], 6), round(c[1], 6), round(e, 1)]
            for c, e in zip(coords, elevs)
        ]
        print(
            f"{s['id']}: {len(pts_3d)} points, {dist_m:.0f} m, elevation {min(elevs):.1f}..{max(elevs):.1f} m"
        )
        out.append(
            {
                "id": s["id"],
                "name": s["name"],
                "region": s["region"],
                "description": s["description"],
                "source": "OpenStreetMap ODbL (OSRM) + Copernicus 30m DEM (Open-Meteo)",
                "width": s["width"],
                "speed_limit": s["speed_limit"],
                "default_speed": s["default_speed"],
                "crossing": s["crossing"],
                "geographic_coords": pts_3d,
                "occluders": [],
            }
        )
    target = root / "scenarios" / "real_corridors.json"
    target.write_text(json.dumps(out, indent=2))
    print(f"Wrote {target}")


if __name__ == "__main__":
    main()
