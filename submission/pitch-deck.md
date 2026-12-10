# BenX RoadPatch pitch deck

## 1. A budgeted road safety decision

BenX RoadPatch · Fix the road before it costs a life.

Given a fixed budget, select a package and deployment locations with an explicit model of trade-offs. Show the interaction-aware and held-out assessment workflow.

## 2. Where safer speeds become difficult

Infrastructure decisions on rural roads must handle short sight lines, narrow alignments, mixed vehicles, downhills and wet surfaces. Illustrate with the synthetic Valparai curve. The diagram represents a modelled corridor.

## 3. Existing tools address parts of the decision

Road assessment programmes rate infrastructure. Geometric methods characterise curves. Surrogate-safety tools count modelled conflicts. Dynamic advisories and roadside sensing respond to local conditions. Project selection can optimise cost limits. [Prior art](prior-art.md)

## 4. Compile, intervene and replay

The same road becomes a diagnostic record, a vehicle simulation and a digital twin. Compare markings, warnings, operational speed guidance or visibility improvements.

## 5. Technical architecture

React and Three.js consume a FastAPI trace. Python prepares metric geometry, fixed-step dynamics and delayed cooperative observations. SciPy MILP proposes packages and a separate experiment layer measures them.

## 6. RoadPatch Replay

Open Valparai, seed 17. Rewind to the contact. Apply markings and reflective markers. One baseline contact becomes zero in the matched trial. Other serious conflicts remain visible.

## 7. Optimise under caps and uncertain conditions

Simulate matched seeds for individual and compatible paired treatments. Estimate interaction terms, solve under installation and maintenance caps, measure a cost–safety frontier, and test the selected package on disjoint seeds.

## 8. Actual held-out and batch results

The selected package cost ₹163,000 plus ₹15,800 annually in illustrative costs. In a separate 100-seed batch (500 executions), contacts averaged 2.38 for baseline and 1.08 for the plan. Serious conflicts averaged 1.17 and 2.01. Explore metrics jointly and report the paired interval. [Evaluation](evaluation.md)

## 9. Deployment feasibility

The demo requires a laptop and no API key. Field use would require surveyed geometry, measured friction, observed driver speeds, qualified review and validation. Treatments require compliant siting and maintenance. Cooperative warnings also require communications and fault monitoring.

## 10. Contribution and next evidence

A transparent pilot-screening tool with reproducible experimental inputs, trade-off explanations and replayable trajectories. Next compare simulated predictions and observations at representative rural sites before ordering treatments.
