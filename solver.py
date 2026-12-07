"""PyVRP model for the published Lecture 4 Rochester exercise."""

from itertools import combinations
from math import asin, cos, radians, sin, sqrt

from pydantic import BaseModel, Field
from pyvrp import Model
from pyvrp.stop import MaxRuntime


class Location(BaseModel):
    name: str = Field(min_length=1, max_length=512)
    address: str = Field(default="", max_length=1024)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class Settings(BaseModel):
    start: int = Field(ge=0, le=1439)
    limit: int = Field(ge=1, le=168 * 60 + 59)
    speed: float = Field(ge=1, le=200)
    service: int = Field(ge=0, le=1440)
    vehicles: int = Field(ge=1, le=500)
    capacity: int = Field(ge=1, le=500)
    runtime: int = Field(ge=1, le=300)


class SolveRequest(BaseModel):
    locations: list[Location] = Field(min_length=2, max_length=501)
    settings: Settings


def leg_miles(first: tuple[float, float], second: tuple[float, float]) -> float:
    """Great-circle distance using the course model's 3,956-mile radius."""
    lat_a, lon_a = first
    lat_b, lon_b = second
    arc = sin((lat_b - lat_a) / 2) ** 2 + cos(lat_a) * cos(lat_b) * sin((lon_b - lon_a) / 2) ** 2
    return 2 * asin(sqrt(min(1.0, arc))) * 3_956


def solve(request: SolveRequest) -> dict | None:
    locations, settings = request.locations, request.settings
    end = settings.start + settings.limit
    model = Model()
    depot, *customers = locations
    nodes = [model.add_depot(
        x=int(depot.longitude * 100_000), y=int(depot.latitude * 100_000),
        tw_early=settings.start, tw_late=end,
    )]
    nodes.extend(
        model.add_client(
            x=int(stop.longitude * 100_000), y=int(stop.latitude * 100_000),
            delivery=1, service_duration=settings.service, name=stop.name,
            tw_early=settings.start, tw_late=end,
        )
        for stop in customers
    )
    model.add_vehicle_type(num_available=settings.vehicles, capacity=settings.capacity, name="Vehicle")
    coordinates = [(radians(stop.latitude), radians(stop.longitude)) for stop in locations]
    distances = [[0.0] * len(nodes) for _ in nodes]
    driving_times = [[0] * len(nodes) for _ in nodes]

    for a, b in combinations(range(len(nodes)), 2):
        miles = leg_miles(coordinates[a], coordinates[b])
        minutes = int(miles / settings.speed * 60)
        distances[a][b] = distances[b][a] = miles
        driving_times[a][b] = driving_times[b][a] = minutes
        for source, destination in ((a, b), (b, a)):
            model.add_edge(nodes[source], nodes[destination], distance=int(miles * 100), duration=minutes)

    result = model.solve(stop=MaxRuntime(settings.runtime), display=False)
    if not result.is_feasible():
        return None

    # Preserve solver route order and use the lecture's displayed distance and time.
    routes = []
    for vehicle_route in result.best.routes():
        stops = list(vehicle_route.visits())
        if not stops:
            continue
        trip = [0, *stops, 0]
        legs = list(zip(trip, trip[1:]))
        schedule = []
        driving = 0
        for order, (a, b) in enumerate(legs[:-1]):
            driving += driving_times[a][b]
            arrival = driving + order * settings.service
            schedule.append({"arrival": arrival, "departure": arrival + settings.service})
        driving += driving_times[stops[-1]][0]
        service = len(stops) * settings.service
        routes.append({
            "stops": stops,
            "miles": sum(distances[a][b] for a, b in legs),
            "driving": driving,
            "service": service,
            "duration": driving + service,
            "schedule": schedule,
        })

    return {
        "routes": routes, "cost": int(result.cost()),
        "miles": sum(route["miles"] for route in routes),
        "minutes": sum(route["duration"] for route in routes),
        "stops": len(customers),
    }
