"""Serve the route planner and its PyVRP API from the same origin."""

from importlib.metadata import version
from pathlib import Path
from threading import BoundedSemaphore

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from solver import SolveRequest, solve

app = FastAPI(title="Rochester Route Lab")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://rochester-route-lab.hwang161.chatgpt.site"],
    allow_methods=["POST"],
    allow_headers=["Content-Type"],
)
worker_slot = BoundedSemaphore(1)
engine = {"name": "PyVRP", "version": version("pyvrp")}


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "engine": engine}


@app.post("/api/solve")
def solve_routes(request: SolveRequest) -> dict:
    if not worker_slot.acquire(blocking=False):
        raise HTTPException(status_code=429, detail="Another solve is running. Try again when it finishes.")
    try:
        result = solve(request)
        if result is None:
            raise HTTPException(
                status_code=422,
                detail="PyVRP found no feasible route within the search limit. Try more vehicles, more time, or fewer stops.",
            )
        return {"engine": engine, "result": result}
    finally:
        worker_slot.release()


app.mount("/", StaticFiles(directory=Path(__file__).with_name("public"), html=True), name="site")
