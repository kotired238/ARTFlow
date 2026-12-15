from contextlib import asynccontextmanager

from fastapi import FastAPI

from app import db
from app.routers import epics, features, organizations, sprints, teams, work_items


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    yield


app = FastAPI(title="ARTFlow API", version="0.1.0", lifespan=lifespan)

for module in (organizations, teams, sprints, epics, features, work_items):
    app.include_router(module.router, prefix="/api")


@app.get("/health", tags=["meta"])
def health() -> dict[str, str]:
    return {"status": "ok"}
