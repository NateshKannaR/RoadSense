# Prior-art comparison

| Approach | Established capability | Relationship to RoadPatch |
| --- | --- | --- |
| iRAP Star Rating and Safer Roads Investment Plans | Systematic road attributes, injury risk ratings and investment plans | RoadPatch focuses on a single synthetic or imported corridor and visualises paired, dynamic encounter simulations. [iRAP methodology](https://irap.org/methodology/) |
| FHWA IHSDM | Highway design consistency and safety/effect evaluation | RoadPatch screens centreline-derived defects with explicit missing-data labels, then tests packages in a seeded traffic model. [FHWA IHSDM](https://highways.dot.gov/research/safety/ihsdm) |
| FHWA SSAM | Identifies traffic conflicts from trajectories using surrogate measures | RoadPatch reports comparable concepts as model-specific proxies, adds budgeted treatment selection, and links recorded encounters to the twin. [FHWA SSAM](https://highways.dot.gov/research/safety/ssam) |
| Dynamic speed feedback and curve guidance | Uses detected speeds or curve conditions to change the advisory presented to drivers | RoadPatch models a compliance-dependent change to approach targets and compares it under identical random draws. [FHWA Enhanced Delineation for Horizontal Curves](https://highways.dot.gov/safety/proven-safety-countermeasures/enhanced-delineation-horizontal-curves) |
| Cooperative perception | Shares observed road users and object information among intelligent transport stations | GhostRoad models time-stamped noisy observations with loss and stale-data caution in a two-approach abstraction. [ETSI TS 103 324](https://www.etsi.org/deliver/etsi_ts/103300_103399/103324/) |
| Budgeted infrastructure selection | Uses crash-reduction or expected benefit and cost information to rank and fund packages | RoadPatch estimates compatible pair interactions from simulated counterfactuals, fits a budgeted robust surrogate, measures the shortlist and reserves held-out seeds. [FHWA Highway Safety Improvement Program](https://highways.dot.gov/safety/hsip) |

The specific contribution is the implemented workflow for measuring treatment interactions, screening weather-sensitive plans under near-term budget and upkeep caps, and connecting the resulting quantitative trade-offs to replayable trajectories. These elements build on established safety assessment, optimisation and sensing practice.
