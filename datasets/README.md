# Data Provenance & Attribution

1. **Real OpenStreetMap + Copernicus DEM Corridors (`scenarios/real_corridors.json`):**
   - Generated via `scripts/fetch_real_corridors.py` using live OpenStreetMap road alignments (OSRM) and Copernicus 30 m Digital Elevation Model heights (Open-Meteo Elevation API) across four Tamil Nadu corridors (`valparai-sh78-real`, `kolli-hills-real`, `ooty-kalhatti-real`, `thoppur-nh44-real`).
   - Attributed under OpenStreetMap Open Database License ([ODbL](https://www.openstreetmap.org/copyright)) and Copernicus DEM terms.
   - Treated cleanly as `public_map_or_user_import` (`surveyed: false` until verified by site engineering survey).

2. **Published National Crash Context:**
   - Tamil Nadu road crash context displayed in Validation Workbench cites published Government of India statistics from **Ministry of Road Transport and Highways (MoRTH), "Road Accidents in India - 2022"** (64,105 total accidents, 17,884 fatalities, 18,972 NH accidents).

3. **Calibrated Simulation Benchmarks (`scenarios/roads.json`):**
   - Retains the four original synthetic regression geometries (`valparai`, `ooty`, `village`, `rural`) strictly for deterministic 100-seed paired counterfactual testing and backwards-compatible unit verification. These remain explicitly labelled `synthetic` in the UI and reports.
