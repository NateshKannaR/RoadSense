# Research methodology for submission

## Question and hypotheses

Under matched simulated road encounters, which feasible treatment package improves the chosen contact/conflict/speed/time objective at acceptable maintenance cost? A helpful plan should reduce modelled loss on disjoint seeds. Changes in contact count, serious conflicts and passage time should be examined individually.

## Procedure

1. Compile the synthetic Valparai centreline and retain provenance, missing data and model assumptions.
2. Screen the focus with curvature, sight-distance, braking and mixed-traffic diagnostics.
3. Run matched-seed training samples for the baseline, singleton treatments and compatible affordable pairs.
4. Solve the robust installation and maintenance constrained MILP, re-evaluate shortlisted packages and compare against greedy selection.
5. Measure the recommendation on disjoint seeds. Execute the independent 100-seed batch for baseline, static signage, dynamic advisory, GhostRoad and the selected package.
6. Report metrics, paired differences, uncertainty, failure cases and sensitivity by weather. Archive the actual samples and reproduce them using the documented command.

Test and result details are in the [evaluation](evaluation.md). Equations, objective weights, measurements and methodological limits are in the [technical methodology](../docs/methodology.md).
