# HTTP and WebSocket API

The local server provides live [OpenAPI](http://localhost:3000/openapi.json) and [Swagger UI](http://localhost:3000/docs). Endpoints accept JSON and return validated responses. Browser requests stay same-origin in production. Example requests use the default port.

| Method | Route | Request and result |
| --- | --- | --- |
| GET | `/api/roads`, `/api/roads/{id}` | List roads or retrieve metric geometry and provenance |
| GET | `/api/roads/{id}/analysis?weather=rain` | Return focus diagnostics and engineering measures |
| POST | `/api/roads/import` | Supply `format`, `name`, text `content`, optional numeric `width` |
| POST | `/api/roads/manual` | Supply `name`, local `points`, optional `width`, `speed_limit`, `crossing` and `occluders` |
| POST / GET | `/api/scenarios`, `/api/scenarios/{id}` | Store or retrieve validated scenario |
| GET | `/api/interventions` | Treatment library, costs, effects and constraints |
| POST / GET | `/api/simulations`, `/api/simulations/{id}` | Execute or retrieve saved trace, events and metrics |
| WS | `/api/simulations/{id}/stream` | Saved trace as ordered metadata, frame and complete messages |
| POST / GET | `/api/optimisations`, `/api/optimisations/{id}` | Submit and poll a MILP and simulation job |
| POST / GET | `/api/experiments`, `/api/experiments/{id}` | Submit and poll a 10, 25, 100, 500 or 1,000-seed experiment |
| GET | `/api/experiments/{id}/csv` | Download all completed samples |
| POST | `/api/reports` | Scenario body and optional `optimisation_id` and `experiment_id` query parameters produce Markdown |

Simulation, optimisation and experiment requests use a `scenario` and `plan` array. The empty plan is baseline. Each plan entry has an `id` such as `markings`; optional overrides include `at` (chainage), `cost`, `maintenance`, `speed_effect`, `uncertainty` and `clearance_gain`. The optimisation request also accepts `budget`, `maintenance`, `robustness`, and `use_library_defaults`. Use `use_library_defaults: false` to optimise the supplied candidate list. An empty baseline plan is always available, even when no treatment is feasible.

```bash
curl -s http://127.0.0.1:3000/api/simulations \
  -H 'Content-Type: application/json' \
  -d '{"scenario":{"road_id":"valparai","seed":17,"weather":"day"},"plan":[{"id":"markings"},{"id":"markers"}]}'

curl -s http://127.0.0.1:3000/api/optimisations \
  -H 'Content-Type: application/json' \
  -d '{"scenario":{"road_id":"valparai","seed":17},"budget":175000,"maintenance":28000}'
```

Jobs return a queued identifier. Poll the matching route until it reports `complete` or `failed`. Their workers run in the server process, so queued work is temporary if the process stops. Finished runs and imported roads persist in SQLite. Use the returned simulation ID for replay streaming. That WebSocket emits a completed trace for clients to play at their chosen speed.

## Road data files

- GeoJSON accepts one LineString or a MultiLineString whose ordered parts share endpoints. Coordinates are longitude, latitude and optional elevation in metres.
- GPX accepts one track segment or one route. Longitude, latitude and optional point elevations are extracted.
- CSV accepts `lon,lat[,elevation]` or local metres `x,z[,elevation]`.
- OpenStreetMap accepts Overpass JSON with a single way, inline geometry or all its referenced nodes, and OSM XML with one way and its referenced nodes. Supply original attribution for any redistributed road data.
- Manual geometry uses local points `[x, z]` or `[x, z, elevation]`. Optional obstacles are triples of local x, z and radius in metres.
