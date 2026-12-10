# Research methodology

## Geometry and traceability

Demo scenarios are original synthetic control points inspired by regional road forms. They contain no mapped or observed Valparai, Ooty or Tamil Nadu road measurements. Geographic imports use an azimuthal equidistant projection anchored at the first point (WGS 84). Local axes are east and south. A natural cubic spline is sampled along cumulative horizontal distance. Numerical derivatives estimate curvature and grade, and radius is the inverse of absolute curvature. Native elevations are retained through a datum offset when every input point carries a height.

Reported data completeness covers width, elevation and numerical speed limit. An absent attribute remains missing. The simulation assumes a 6.2 m road width if unspecified, a 50 km/h imported approach default and zero grade if no elevations are available. These defaults stay outside the observed geometry fields. A 25 km limit controls smoothing and viewport cost. Sharp bends in sparse, irregular or noisy traces should be reviewed against survey geometry.

## Vehicle, driver and conflict model

- Dynamics use SI units and fixed 0.2 s time steps. Replay samples every 0.4 s. Each tracked vehicle has length, width, default acceleration and braking-efficiency parameters. Scenario inputs can override acceleration and braking efficiency by vehicle class.
- A grade-angle adjustment gives effective braking acceleration `g(μ η cos θ + sin θ)`, with a positive numerical floor. For speed `v`, driver delay `tᵣ` and braking acceleration `a`, stopping distance is `v tᵣ + v²/(2a)`. Lateral guidance uses `sqrt(a_lat / |κ|)` with a nominal lateral acceleration of 2.45 m/s². Positive grade is in the direction of movement.
- Weather sets visibility caps, nominal friction and a reaction multiplier. Driver delays are sampled from a lower-bounded normal distribution, and compliance uses a uniform driver draw. A deterministic seeded substream supplies sensor delays/errors and per-treatment effect variation. Fixed seeds match the initial positions and driver variables between alternatives.
- The focus sight-distance calculation uses the circular-curve middle ordinate approximation `2R acos(1−c/R)` with nominal clearance `c`, capped by weather. Configured circular obstructions additionally block straight line-of-sight segments during driver updates. Both are horizontal proxies.
- Opposing vehicles can encroach laterally as lateral acceleration increases. Markings alter this response. Simplified rectangular envelopes in chainage/lane coordinates flag contact. Serious proximity conflicts use a sub-metre opposing clearance and minimum encounter speed, excluding pairs with contact. Minimum separation, conditional TTC and focus-station passage-time differences use the discrete simulated state. Frame-level 3D markers display where a simulation event was recorded.
- Travel time is mean time from initial positions to the focus station, capped at the simulation horizon. Road vehicles follow an approximate short-range headway controller. Crossing users are preconfigured model entities with seeded onset. There is no path planning, tyre-level dynamics, validated driver model or crash severity predictor.

## Cooperative perception

Two virtual units cover the approach chainage around the focus or configured deployment location. Every detection carries its observed time and noisy position/speed. Packets may drop or arrive late. Observations expire after 1.2 seconds. The predictor extrapolates time to focus using fresh observations alone. Ground-truth contacts and conflicts are used for evaluation after scoring.

A positive conflict advisory needs two opposing tracks with nearby predicted arrival times. Otherwise the system displays caution. Even when both units fail, the model applies a bounded caution response for complying drivers. False alarms and lead time use a 12-second association with subsequent ground-truth encounters. A successful warning can alter or remove an encounter, so these are event-association metrics and should not be treated as field detection rates.

## Optimiser and validation

The score per run is `30 × contacts + 7 × serious conflicts + 1.6 × mean excess speed + 0.13 × max(0, −minimum stopping margin) + 0.35 × time to focus`. Its weights express a demonstration preference, not monetised injury values. The optimiser keeps the configured environment and includes rain and night in training. It blends mean and worst-stratum loss using the configured robustness weight.

For candidate binary variables `xᵢ` and pair variables `zᵢⱼ`, standard linear constraints enforce `zᵢⱼ = xᵢxⱼ`. The predicted score in each weather stratum is its baseline plus measured singleton effects and pair residuals. Caps apply separately to installation and annual maintenance; mutually exclusive measures cannot co-deploy. The solve uses SciPy MILP with varying cap and cost weights, plus a benefit-per-rupee greedy alternative. All eligible singletons and shortlisted packages are re-evaluated under the full simulator, because effects beyond pairs can differ from the surrogate. The final plan minimises a cost-regularised robust score in that measured shortlist. The measured Pareto frontier spans evaluated points and is not a certificate of global simulation optimality.

The held-out check uses 103, 117, 139 and 163 across each training stratum. The separate 100-seed evaluation uses seeds 2027–2126. Reported 95% Student t intervals describe random variation in model runs or paired differences. Effective sample sizes are smaller for conditional metrics such as minimum TTC. Weather is cycled deterministically in the submitted batch, so the interval reflects the chosen balanced design. Both uncertainty in the distributions and limitations in the simulator remain material.

## Evidence and assumptions

Treatment design categories have prior engineering evidence. In this prototype, costs, treatment effect sizes, compatibility choices, simulated traffic and site geometry are explicit illustrative inputs that should be replaced by local bids, surveys and validated behaviour distributions. Exact work quantities depend on field access, signs, geometry, friction, telecommunications and jurisdictional approvals. The prototype includes no claimed real-world accident reduction or field validation.

## References

- AASHTO-based reaction and braking distance concepts are described in FHWA design guidance. RoadPatch uses a configurable driver distribution and a friction/grade model with its own illustrative parameters. [FHWA Speed Concepts](https://highways.dot.gov/safety/speed-management/speed-concepts-informational-guide)
- SSAM informs use of trajectory-based conflict surrogates such as TTC and PET. The RoadPatch time-at-focus proxy uses a simpler road geometry model. [FHWA SSAM](https://highways.dot.gov/research/safety/ssam)
- FHWA categories inform the treatment library. Evidence from that programme is separate from RoadPatch model parameters. [FHWA Proven Safety Countermeasures](https://highways.dot.gov/safety/proven-safety-countermeasures)
- WGS 84 imports use PROJ and pyproj. GeoJSON follows RFC 7946 and users may supply their own GPX or OpenStreetMap export. [PROJ](https://proj.org/) · [pyproj](https://pyproj4.github.io/pyproj/) · [GeoJSON](https://datatracker.ietf.org/doc/html/rfc7946) · [GPX](https://www.topografix.com/gpx.asp) · [OpenStreetMap](https://www.openstreetmap.org/copyright)
- Backend libraries provide arrays, interpolation, t quantiles, MILP, API validation and SQLite persistence. Their exact versions are in the requirements file. [NumPy](https://numpy.org/) · [Shapely](https://shapely.readthedocs.io/) · [SciPy MILP](https://docs.scipy.org/doc/scipy/reference/generated/scipy.optimize.milp.html) · [FastAPI](https://fastapi.tiangolo.com/) · [Pydantic](https://docs.pydantic.dev/) · [SQLAlchemy](https://www.sqlalchemy.org/) · [SQLite](https://sqlite.org/)
- Frontend library and asset credits are listed in [asset provenance](../assets/README.md).
