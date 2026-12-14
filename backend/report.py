def report(road, analysis, scenario, result=None, evaluation=None):
    dna = analysis.get("road_dna", {})
    diagnostics = (
        "\n".join(
            f"- **{d['code']} {d['title']}** · {d['severity']}, chainage {d['segment']} m. {d['methodology']} Investigation: {d.get('recommended_investigation', d['limitations'])}"
            for d in analysis["diagnostics"]
        )
        or "- No screening thresholds triggered in this configuration."
    )
    plan = result["plan"] if result else []
    treatments = (
        "\n".join(
            f"- {item['name']} near chainage {item['at']:.1f} m · ₹{item['cost']:,} installation · ₹{item['maintenance']:,}/year. {item['constraint']}"
            for item in plan
        )
        or "- No optimisation plan attached."
    )
    findings = []
    if result and result.get("heldout_loss") is not None:
        findings.append(
            f"- Held-out robust loss {result['baseline_loss']:.2f} → {result['heldout_loss']:.2f}, using seeds {result['held_out_seeds']}. Lower is preferred."
        )
    if evaluation:
        mean = evaluation["summary"]["RoadPatch plan"]["collisions"]
        span = (
            f"{mean['low']:.3f} to {mean['high']:.3f}"
            if mean["low"] is not None
            else "unavailable"
        )
        findings.append(
            f"- In {evaluation['runs']} paired seeds, the plan averaged {mean['mean']:.3f} simulated contacts per run (95% interval {span})."
        )
        transitions = evaluation.get("encounter_transitions", {}).get("RoadPatch plan")
        if transitions:
            findings.append(
                f"- Encounter transitions vs baseline: {transitions.get('contacts_avoided_to_safe', 0)} cleared to safe, "
                f"{transitions.get('contacts_shifted_to_conflict', 0)} shifted from contact to serious proximity conflict."
            )
    if not findings:
        findings.append("- No experiment attached.")
    return f"""# BenX RoadPatch engineering report

## Problem definition
Screen speed-related hazards and compare low-cost treatments for **{road["name"]}**.

## Road data, Road DNA and assumptions
- Source: {road["source"]}. Metric centreline length: {road["length"]:.1f} m.
- Road DNA structural risk index: {dna.get("overall_risk_index", "N/A")}/100 ({dna.get("risk_tier", "modelled")}).
- Attribute completeness: {road["quality"]["completeness"]:.0%}. Missing: {", ".join(road["quality"]["missing"]) or "none of width, speed and elevation"}.
- Configuration: {scenario["weather"]} weather, {scenario["traffic"]} traffic, seed {scenario["seed"]}.
- Installation and annual upkeep are illustrative Indian rupee estimates.

## Identified hazards
{diagnostics}

## Intervention plan
{treatments}

## Simulation methodology
Fixed 0.2-second steps, SI units, grade-adjusted friction braking, sampled reaction delays and configured visibility. The mixed-integer model estimates interaction terms from matched seeds, applies budget and maintenance caps, and evaluates shortlisted packages with the simulator.

## Measured simulation results and uncertainty
{chr(10).join(findings)}

## Limitations and deployment requirements
The centreline model uses simplified vehicle envelopes, assumes illustrative driver behaviour, and lacks site validation. Survey sight distance and pavement friction, obtain qualified road authority review, and validate telemetry and human factors before any installation.

## References
- FHWA Proven Safety Countermeasures — https://highways.dot.gov/safety/proven-safety-countermeasures
- FHWA Surrogate Safety Assessment Model — https://highways.dot.gov/research/safety/ssam
- OpenStreetMap attribution and ODbL — https://www.openstreetmap.org/copyright
"""
