"""Real-world validation workbench comparing observations against model outputs."""

import math
import numpy as np

from simulation.diagnostics import analyze
from simulation.engine import simulate


def compare_observations(road, payload, weather="day"):
    """Compare imported field speeds, visibility, composition, and crashes to model outputs."""
    analysis = analyze(road, weather)
    sim = simulate(
        road,
        {
            "road_id": road["id"],
            "seed": 17,
            "weather": weather,
            "traffic": "mixed",
            "speed": None,
            "compliance": 0.79,
            "reaction_mean": 1.25,
            "reaction_sd": 0.30,
        },
        [],
        trace=True,
    )

    observed_speeds = payload.get("observed_speeds_kmh") or []
    sim_speeds = [
        v["v"] * 3.6
        for frame in sim["frames"]
        for v in frame["vehicles"]
        if not v["exited"]
    ]
    sim_mean_speed = float(np.mean(sim_speeds)) if sim_speeds else analysis["approach_kmh"]
    sim_p85_speed = float(np.percentile(sim_speeds, 85)) if sim_speeds else analysis["approach_kmh"]

    speed_comparison = None
    if observed_speeds:
        obs_arr = np.asarray(observed_speeds, dtype=float)
        obs_mean = float(obs_arr.mean())
        obs_p85 = float(np.percentile(obs_arr, 85))
        mae_vs_sim = float(np.mean(np.abs(obs_arr - sim_mean_speed)))
        rmse_vs_sim = float(math.sqrt(np.mean((obs_arr - sim_mean_speed) ** 2)))
        speed_comparison = {
            "sample_count": len(observed_speeds),
            "observed_mean_kmh": round(obs_mean, 2),
            "observed_p85_kmh": round(obs_p85, 2),
            "model_mean_kmh": round(sim_mean_speed, 2),
            "model_p85_kmh": round(sim_p85_speed, 2),
            "guidance_kmh": analysis["guidance_kmh"],
            "mean_bias_kmh": round(sim_mean_speed - obs_mean, 2),
            "mae_kmh": round(mae_vs_sim, 2),
            "rmse_kmh": round(rmse_vs_sim, 2),
        }

    measured_sight = payload.get("measured_sight_m")
    sight_comparison = None
    if measured_sight is not None:
        model_sight = analysis["sight_m"]
        diff = model_sight - float(measured_sight)
        sight_comparison = {
            "measured_sight_m": round(float(measured_sight), 2),
            "model_sight_m": model_sight,
            "difference_m": round(diff, 2),
            "relative_error_pct": round(abs(diff) / max(1.0, float(measured_sight)) * 100, 1),
        }

    measured_width = payload.get("surveyed_width_m")
    width_comparison = None
    if measured_width is not None:
        assumed_w = road["width"] if road["width"] is not None else 6.2
        width_comparison = {
            "surveyed_width_m": round(float(measured_width), 2),
            "model_width_m": round(assumed_w, 2),
            "was_assumed": road["width"] is None,
            "difference_m": round(assumed_w - float(measured_width), 2),
        }

    heavy_pct = payload.get("observed_heavy_share_pct")
    two_wheeler_pct = payload.get("observed_two_wheeler_share_pct")
    composition_comparison = None
    if heavy_pct is not None or two_wheeler_pct is not None:
        # Default 'mixed' traffic spawns 4 vehicles: motorcycle, truck, car, bus (50% heavy, 25% 2W)
        composition_comparison = {
            "observed_heavy_pct": heavy_pct,
            "model_default_mixed_heavy_pct": 50.0,
            "observed_two_wheeler_pct": two_wheeler_pct,
            "model_default_mixed_two_wheeler_pct": 25.0,
            "note": "Default mixed simulation spawns 1 motorcycle, 1 truck, 1 car, 1 bus; adjust traffic mix or dynamics overrides for calibration.",
        }

    annual_crashes = payload.get("published_annual_crashes")
    crash_comparison = None
    if annual_crashes is not None:
        crash_comparison = {
            "published_annual_crashes": annual_crashes,
            "observation_years": payload.get("observation_years"),
            "simulated_contacts_per_40s_run": sim["metrics"]["collisions"],
            "simulated_conflicts_per_40s_run": sim["metrics"]["conflicts"],
            "calibration_note": (
                "40-second stressed encounter runs are NOT annual crash frequency predictions. "
                "Compare relative risk indicators rather than equating simulated contacts with historical annual crashes."
            ),
        }

    has_real_data = any(
        x is not None
        for x in (
            speed_comparison,
            sight_comparison,
            width_comparison,
            composition_comparison,
            crash_comparison,
        )
    )
    is_synthetic_road = "Synthetic" in road.get("source", "")
    if not has_real_data:
        gap = "No field observations uploaded yet; synthetic baseline remains uncalibrated against site measurements."
    elif is_synthetic_road:
        gap = (
            "Observations compared against synthetic demonstration geometry. "
            "Import surveyed road centreline before claiming site calibration."
        )
    else:
        gap = "Partial site comparison recorded. Full validation requires multi-week speed, sight-line, friction, and conflict telemetry."

    return {
        "road_id": road["id"],
        "road_name": road["name"],
        "weather": weather,
        "provenance": {
            "source_name": payload.get("source_name") or "User-supplied validation record",
            "collection_date": payload.get("collection_date") or "Unspecified",
            "license": payload.get("license") or "Unspecified",
            "notes": payload.get("notes") or "",
        },
        "speed_comparison": speed_comparison,
        "sight_comparison": sight_comparison,
        "width_comparison": width_comparison,
        "composition_comparison": composition_comparison,
        "crash_comparison": crash_comparison,
        "validation_gap": gap,
        "model_baseline": {
            "approach_kmh": analysis["approach_kmh"],
            "guidance_kmh": analysis["guidance_kmh"],
            "sight_m": analysis["sight_m"],
            "stopping_m": analysis["stopping_m"],
            "sim_mean_speed_kmh": round(sim_mean_speed, 2),
        },
    }
