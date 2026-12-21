from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from app import models  # noqa: F401
from app.database import Base, add_missing_columns, engine
from app.routers import ai, auth, live, meetings, messages, notifications, public, rooms, sentence, sign

from app.sign_engine.session import get_engine

Base.metadata.create_all(engine)
add_missing_columns()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await run_in_threadpool(get_engine)     # load the model once, before serving
    yield


app = FastAPI(title="NSL Platform", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(meetings.router)
app.include_router(messages.router)
app.include_router(public.router)
app.include_router(rooms.router)
app.include_router(notifications.router)
app.include_router(ai.router)
app.include_router(live.router)
app.include_router(sign.router)
app.include_router(sentence.router)

@app.get("/health")
def health():
    return {"status": "ok"}