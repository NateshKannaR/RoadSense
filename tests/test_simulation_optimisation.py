import random

import pytest

from backend.models import Scenario
from experiments.evaluation import experiment, interval, to_csv
from optimisation.solver import optimise
from simulation.engine import simulate
from simulation.geometry import demo_roads
from simulation.interventions import COMPATIBILITY
from simulation.sensors import RoadsideNetwork


def config(**kwargs):
    return Scenario(**kwargs).model_dump()


def test_packet_delay_range_error_and_staleness():
    rng = random.Random(9)
    network = RoadsideNetwork(100, coverage=55, delay=0.4, packet_loss=0, stale_after=1)
    assert network.tick(
        0, [("outside", 0, 1, 12), ("one", 70, 1, 11), ("two", 130, -1, 11)], rng
    ) == ("CAUTION", [])
    assert network.tick(0.2, [], rng) == ("CAUTION", [])
    status, tracks = network.tick(0.4, [], rng)
    assert status == "CONFLICT"
    assert {item.vehicle_id for item in tracks} == {"one", "two"}
    assert next(item for item in tracks if item.vehicle_id == "one").s != 70
    assert network.tick(1.1, [], rng) == ("CAUTION", [])


@pytest.mark.parametrize("fault", ["sensor_failure", "communication_failure"])
def test_failed_network_preserves_caution(fault):
    run = simulate(
        demo_roads()["valparai"], config(**{fault: True}), ["ghost"], trace=True
    )
    assert all(
        frame["status"] == "CAUTION" and frame["tracks"] == 0 for frame in run["frames"]
    )
    assert not any(event["type"] == "warning" for event in run["events"])


def test_exact_replay_and_near_miss_detection():
    road = demo_roads()["valparai"]
    a = simulate(road, config(seed=17), trace=True)
    b = simulate(road, config(seed=17), trace=True)
    for run in (a, b):
        run["metrics"].pop("latency_ms")
    assert a == b
    assert a["frames"][0]["t"] == 0 and a["frames"][-1]["t"] == 40
    assert a["metrics"]["collisions"] == 1
    assert a["metrics"]["conflicts"] > 0
    assert sorted(a["events"], key=lambda item: item["time"]) == a["events"]
    assert {event["type"] for event in a["events"]}.issuperset(
        {"collision", "conflict"}
    )


def test_counterfactual_preserves_initial_state_and_changes_outcome():
    road = demo_roads()["valparai"]
    before = simulate(road, config(seed=17), [], trace=True)
    after = simulate(road, config(seed=17), ["markings", "markers"], trace=True)
    assert before["frames"][0]["vehicles"] == after["frames"][0]["vehicles"]
    assert after["metrics"]["collisions"] == 0
    assert after["metrics"]["stopping_margin"] > before["metrics"]["stopping_margin"]


def test_budget_maintenance_exclusion_and_heldout_seeds():
    road = demo_roads()["valparai"]
    caps = (175000, 28000)
    result = optimise(road, config(), *caps)
    assert result["feasible"] and result["plan"]
    assert result["cost"] == sum(item["cost"] for item in result["plan"]) <= caps[0]
    assert (
        result["maintenance"]
        == sum(item["maintenance"] for item in result["plan"])
        <= caps[1]
    )
    ids = {item["id"] for item in result["plan"]}
    assert all(not set(pair) <= ids for pair in COMPATIBILITY)
    assert not set(result["training_seeds"]) & set(result["held_out_seeds"])
    assert [i["loss"] for i in result["frontier"]] == sorted(
        (i["loss"] for i in result["frontier"]), reverse=True
    )
    empty = optimise(road, config(), 0, 0, ["dynamic"])
    assert empty["cost"] == 0 and not empty["plan"]


def test_intervals_and_batch_export():
    assert interval([None])["n"] == 0
    assert interval([8, None]) == {"mean": 8, "low": None, "high": None, "n": 1}
    outcome = experiment(
        demo_roads()["valparai"], config(seed=2027), ["markings"], 10, ["day", "rain"]
    )
    assert outcome["sample_count"] == 50
    assert outcome["paired_deltas"]["RoadPatch plan"]["collisions"]["n"] == 10
    assert outcome["sensitivity"]["day"]["Baseline"]["loss"]["n"] == 5
    assert len(to_csv(outcome).splitlines()) == 51


def test_vehicle_dynamics_override_affects_the_trajectory():
    road = demo_roads()["valparai"]
    baseline = simulate(road, config(), trace=True)
    changed = simulate(
        road, config(vehicle_dynamics={"car": {"acceleration": 0.3}}), trace=True
    )
    assert baseline["frames"][0] == changed["frames"][0]
    assert (
        baseline["frames"][5]["vehicles"][2]["v"]
        > changed["frames"][5]["vehicles"][2]["v"]
    )
