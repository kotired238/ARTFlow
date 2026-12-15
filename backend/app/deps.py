from typing import Annotated

from fastapi import Depends, Path, Query
from sqlmodel import Session

from app.db import get_session
from app.schemas import MAX_ID

SessionDep = Annotated[Session, Depends(get_session)]

# IDs in paths and query strings share the body schemas' bounds, so values
# outside SQLite's integer range are a 422 instead of a driver overflow.
PathId = Annotated[int, Path(ge=1, le=MAX_ID)]
QueryId = Annotated[int | None, Query(ge=1, le=MAX_ID)]
