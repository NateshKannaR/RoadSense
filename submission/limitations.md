# Documented Limitations & Responsible Engineering Boundaries

1. **Synthetic Scenarios Are Not Real-World Hotspots:**
   - The four built-in corridors (`valparai`, `ooty`, `village`, `rural`) use original synthetic control points inspired by regional road forms. They are NOT surveyed Tamil Nadu alignments and NOT verified accident hotspots.

2. **Simplified Traffic & Vehicle Physics:**
   - The traffic simulator uses a fixed 0.2 s step, 1D chainage + lateral lane offset coordinates, simplified rectangular vehicle envelopes, and a short-range headway controller. It does not model tyre-slip dynamics, 3D vehicle suspension, multi-lane overtaking, or microscopic driver distraction distributions.

3. **Illustrative Costs & Treatment Effect Sizes:**
   - Intervention installation/annual maintenance figures (INR) and speed/clearance effect percentages are illustrative research parameters informed by FHWA categories—not local contractor Schedule of Rates or guaranteed crash modification factors (CMFs).

4. **Contact vs Serious Conflict Metric Coupling:**
   - Within a single run, vehicle pairs that collide are excluded from the serious-conflict count. Consequently, treatments that prevent collisions can increase the serious-conflict metric (`1.17 -> 2.01` in the 100-seed batch) by shifting prevented contacts into proximity conflicts. Both metrics and total dangerous encounters must be inspected jointly.

5. **MILP Surrogate & Frontier Scope:**
   - The solver is globally optimal only for the pairwise additive surrogate over the selected candidate shortlist; the reported Pareto frontier covers evaluated simulator packages rather than an exhaustive certificate over every combinatorial subset.

6. **Virtual Cooperative Sensing (GhostRoad 2.0):**
   - Sensor coverage, Gaussian range error, latency, packet loss, and staleness are simulated. Conservative `CAUTION` defaults apply during outages, and simulated sensing must never be used to indicate that a real road is safe to proceed.

7. **Mandatory Field Validation Before Deployment:**
   - Any civil or electronic intervention requires on-site geometric survey, skid resistance testing, spot-speed measurement, environmental/landowner clearance, shadow-mode sensor validation, and approval from a qualified highway authority.
