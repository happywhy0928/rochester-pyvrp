# Rochester Route Lab · PyVRP
English classroom routing demo for Lecture 4. Import CSV or Excel, set routing constraints, and use the Python service to solve. The browser displays each workday and exports the solution as JSON or an interactive HTML map.

## Deploy on Render
Connect this repository as a Web Service and select the Docker runtime. Use `/api/health` as the health check path. The Dockerfile starts FastAPI on Render's `PORT`. The service serves both the page and the PyVRP endpoint.

## Run locally
```sh
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app:app
```

The service uses PyVRP 0.12.2 and the course model's Haversine distances, per-leg integer driving times, distance objective, capacity, and time window. The original project allows a range of PyVRP versions. A timed heuristic may give different routes across machines and runs.

[Lecture 4 reference implementation and dataset](https://github.com/yaronshap/VRP/tree/118e08f258cd880cc20353a4a89ff5b2413ba711)
