import os

import pytest
from dotenv import load_dotenv
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool
from sqlmodel import SQLModel

from app.core.security import create_access_token, hash_password
from app.database import get_session
from app.main import app
from app.models.category import Category
from app.models.transaction import Transaction  # need for create_all to work
from app.models.user import User

load_dotenv()

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
# Safety warning: the `drop_all` call below deletes ALL tables, so the database must be a test database.
assert TEST_DATABASE_URL and TEST_DATABASE_URL.endswith("_test"), (
    "TEST_DATABASE_URL must point to a database whose name ends with _test"
)


@pytest.fixture
async def engine():
    test_engine = create_async_engine(TEST_DATABASE_URL, poolclass=NullPool)
    async with test_engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.drop_all)
        await conn.run_sync(SQLModel.metadata.create_all)
    yield test_engine
    await test_engine.dispose()


@pytest.fixture
async def api(engine):
    async def override_get_session():
        async with AsyncSession(engine) as session:
            yield session

    app.dependency_overrides[get_session] = override_get_session
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
    app.dependency_overrides.clear()


async def _create_user(engine, email: str) -> int:
    async with AsyncSession(engine) as session:
        user = User(
            email=email,
            full_name="Test User",
            hashed_password=hash_password("secret123"),
            created_at="2026-01-01T00:00:00",
        )
        session.add(user)
        await session.flush()
        user_id = user.id
        await session.commit()
    return user_id


def _headers(user_id: int) -> dict:
    return {"Authorization": f"Bearer {create_access_token(user_id)}"}


@pytest.fixture
async def user_headers(engine):
    return _headers(await _create_user(engine, "user@test.com"))


@pytest.fixture
async def other_headers(engine):
    return _headers(await _create_user(engine, "other@test.com"))


@pytest.fixture
async def categories(engine):
    async with AsyncSession(engine) as session:
        items = [Category(name="Food"), Category(name="Transport")]
        session.add_all(items)
        await session.flush()
        ids = [c.id for c in items]
        await session.commit()
    return ids