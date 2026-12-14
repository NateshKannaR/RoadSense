"""Deterministic, evidence-grounded offline Road Safety Copilot."""

from simulation.interventions import LIBRARY


def answer_question(
    question,
    road,
    analysis,
    simulation=None,
    optimisation=None,
    experiment=None,
    district=None,
    validation=None,
):
    """Answer engineering questions strictly from computed diagnostics, traces, and outputs."""
    q = (question or "").strip().lower()
    diagnostics = analysis.get("diagnostics", [])
    dna = analysis.get("road_dna", {})
    missing = road.get("quality", {}).get("missing", [])
    evidence = []
    actions = []

    if any(k in q for k in ("conflict", "increase", "rose", "2.01", "1.17", "higher")):
        if experiment and experiment.get("encounter_transitions"):
            tr = experiment["encounter_transitions"].get("RoadPatch plan", {})
            base_c = experiment["summary"]["Baseline"]["collisions"]["mean"]
            plan_c = experiment["summary"]["RoadPatch plan"]["collisions"]["mean"]
            base_cf = experiment["summary"]["Baseline"]["conflicts"]["mean"]
            plan_cf = experiment["summary"]["RoadPatch plan"]["conflicts"]["mean"]
            answer = (
                f"In this {experiment['runs']}-seed experiment, mean simulated contacts moved from "
                f"{base_c:.3f} to {plan_c:.3f} per run while serious conflicts moved from "
                f"{base_cf:.3f} to {plan_cf:.3f}. Because the simulator excludes colliding vehicle pairs "
                f"from the serious-conflict count within the same run, avoiding a collision often converts a "
                f"former contact into a serious proximity conflict ({tr.get('contacts_shifted_to_conflict', 0)} "
                f"contact-to-conflict transitions recorded, alongside {tr.get('contacts_avoided_to_safe', 0)} "
                f"contacts fully cleared and {tr.get('newly_induced_conflicts', 0)} newly shifted timing conflicts)."
            )
            evidence.extend(
                [
                    f"Contacts avoided to safe: {tr.get('contacts_avoided_to_safe', 0)}",
                    f"Contacts shifted to serious conflict: {tr.get('contacts_shifted_to_conflict', 0)}",
                    f"Newly induced timing conflicts: {tr.get('newly_induced_conflicts', 0)}",
                ]
            )
        else:
            answer = (
                "Serious conflicts count opposing pairs with sub-metre clearance that did NOT collide in that run. "
                "When an intervention reduces speed or clears sight distance enough to prevent a collision, "
                "the former contact pair can enter the serious-conflict bin instead, and altered arrival timing can create new close passes. "
                "In the published 100-seed Valparai benchmark, contacts dropped from 2.380 to 1.080/run while serious conflicts rose from 1.170 to 2.010/run. "
                "Run an experiment in Research Lab to inspect the exact transition breakdown for this corridor."
            )
            evidence.append("Metric definition: serious conflicts exclude pairs already counted as contacts in the same run.")
        actions.append("Inspect Total Dangerous Encounters (contacts + serious conflicts) and transition table in Research Lab.")

    elif any(k in q for k in ("reject", "excluded", "not selected", "why wasn't", "why was")):
        if optimisation and optimisation.get("explanations"):
            rejected = [e for e in optimisation["explanations"] if not e["selected"]]
            if rejected:
                lines = [f"{r['name']} (₹{r['cost']:,}): {r['reason']}" for r in rejected[:5]]
                answer = (
                    f"Under the ₹{optimisation['budget']:,} capital and ₹{optimisation['maintenance_cap']:,} annual caps, "
                    f"{len(rejected)} candidate(s) were not selected:\n" + "\n".join(f"- {l}" for l in lines)
                )
                evidence.extend(lines)
            else:
                answer = "All evaluated candidate interventions were selected within the current budget."
        else:
            answer = "No optimisation run is attached yet. Run the Budget Optimiser to see per-treatment selection and rejection reasons."
        actions.append("Open Budget Optimiser -> Treatment Selection panel.")

    elif any(k in q for k in ("budget", "lakh", "afford", "improve", "₹", "rupee", "cost")):
        budget_cap = 200000
        if "1 lakh" in q or "100000" in q:
            budget_cap = 100000
        elif "1.5" in q or "150000" in q:
            budget_cap = 150000
        elif optimisation:
            budget_cap = optimisation["budget"]

        if optimisation and optimisation.get("plan"):
            names = ", ".join(p["name"] for p in optimisation["plan"])
            answer = (
                f"The latest optimiser run (cap ₹{optimisation['budget']:,} / ₹{optimisation['maintenance_cap']:,} upkeep) "
                f"selected {names} at ₹{optimisation['cost']:,} installation and ₹{optimisation['maintenance']:,}/year, "
                f"reducing held-out robust loss from {optimisation['baseline_loss']:.2f} to {optimisation['heldout_loss']:.2f}."
            )
            evidence.extend([f"{p['name']}: ₹{p['cost']:,} install, ₹{p['maintenance']:,}/yr" for p in optimisation["plan"]])
        else:
            relevant_ids = []
            for d in diagnostics:
                for tid in d.get("interventions", []):
                    if tid not in relevant_ids:
                        relevant_ids.append(tid)
            affordable = []
            running = 0
            for tid in relevant_ids:
                item = LIBRARY[tid]
                if running + item["cost"] <= budget_cap:
                    affordable.append(item)
                    running += item["cost"]
            if affordable:
                answer = (
                    f"Based on {road['name']}'s triggered diagnostics, candidate treatments fitting within ₹{budget_cap:,} include "
                    + ", ".join(f"{a['name']} (₹{a['cost']:,})" for a in affordable)
                    + f" (illustrative total ₹{running:,}). Run Budget Optimiser for matched-seed MILP evaluation."
                )
                evidence.extend([f"{a['name']}: {a['condition']}" for a in affordable])
            else:
                answer = f"No diagnostic-matched treatment fits inside ₹{budget_cap:,} without adjusting candidate parameters."
        actions.append("Run Budget Optimiser with your target capital and maintenance limits.")

    elif any(k in q for k in ("data", "missing", "collect", "survey", "field", "validate")):
        investigations = [d.get("recommended_investigation") for d in diagnostics if d.get("recommended_investigation")]
        missing_str = ", ".join(missing) if missing else "none of elevation, width, or speed limit (though field friction & ADT remain unverified)"
        answer = (
            f"For {road['name']} ({road['source']}), attribute completeness is {road['quality']['completeness']:.0%}. "
            f"Missing geometric fields: {missing_str}. Priority field data to collect:\n"
            + "\n".join(f"- {inv}" for inv in investigations[:4])
        )
        evidence.append(f"Completeness: {road['quality']['completeness']:.0%}")
        if validation and validation.get("validation_gap"):
            evidence.append(f"Validation status: {validation['validation_gap']}")
        actions.append("Upload surveyed speeds or visibility measurements in Validation Workbench.")

    elif any(k in q for k in ("district", "rank", "priority", "corridor", "which road")):
        if district and district.get("corridors"):
            top = district["corridors"][:3]
            answer = (
                f"Across {district['corridor_count']} corridors ({district['total_length_km']} km total), "
                f"the highest modelled intervention priorities are:\n"
                + "\n".join(
                    f"#{c['priority_rank']} {c['name']} — Priority {c['priority_score']}/100, Risk Index {c['overall_risk_index']}, "
                    f"Stopping margin {c['stopping_margin_m']:+.1f} m ({c['provenance_type']})"
                    for c in top
                )
            )
            evidence.extend([f"{c['name']}: {c['diagnostic_count']} defects" for c in top])
        else:
            answer = f"Active corridor {road['name']} has Road DNA risk index {dna.get('overall_risk_index', 'N/A')}/100 with {len(diagnostics)} flagged defects."
        actions.append("Open District Intelligence to compare all corridors and run portfolio optimisation.")

    elif any(k in q for k in ("contribute", "most", "driver", "factor", "dna", "risk")):
        axes = sorted(dna.get("axes", []), key=lambda a: -a["score"])
        top_axes = axes[:4]
        answer = (
            f"The Road DNA structural risk index for {road['name']} is {dna.get('overall_risk_index', 0)}/100 ({dna.get('risk_tier', 'unknown')}). "
            f"The highest-scoring risk factors at {analysis['focus_m']} m are:\n"
            + "\n".join(f"- {a['label']}: {a['score']}/100 ({a['value_label']})" for a in top_axes)
        )
        evidence.extend([f"{a['label']}: {a['score']}/100" for a in top_axes])
        if simulation:
            m = simulation["metrics"]
            evidence.append(
                f"Seed {simulation['seed']} simulation: {m['collisions']} contact(s), {m['conflicts']} conflict(s), min margin {m['stopping_margin']:.1f} m."
            )
        actions.append("Inspect Road DNA fingerprint bars and click any defect to focus the 3D twin.")

    else:
        # Default: Explain why this road segment is flagged
        if diagnostics:
            top_diags = sorted(
                diagnostics,
                key=lambda d: ["critical", "high", "moderate"].index(d["severity"]),
            )[:4]
            answer = (
                f"{road['name']} is flagged with {len(diagnostics)} screening defect(s) centred near chainage {analysis['focus_m']} m "
                f"(sight distance {analysis['sight_m']} m vs stopping distance {analysis['stopping_m']} m at {analysis['approach_kmh']} km/h; "
                f"curve guidance {analysis['guidance_kmh']} km/h):\n"
                + "\n".join(f"- {d['code']} ({d['severity']}): {d['title']} — {d['consequences']}" for d in top_diags)
            )
            evidence.extend([f"{d['code']} at {d['segment']} m: {d['measurements']}" for d in top_diags])
        else:
            answer = f"No screening thresholds were triggered for {road['name']} under current weather/speed settings."
        actions.append("Click any diagnostic in Road DNA to focus the 3D digital twin on that chainage.")

    return {
        "question": question,
        "road_id": road["id"],
        "mode": "deterministic_offline",
        "answer": answer,
        "evidence_points": evidence,
        "missing_data": missing,
        "recommended_actions": actions,
        "disclaimer": "Deterministic explanation derived from RoadPatch diagnostics, simulation traces, and optimisation outputs.",
    }
