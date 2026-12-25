import pytest


async def add_tx(api, headers, category_id, amount=10.0, type="expense", date="2026-01-10", description="test"):
    return await api.post(
        f"/transactions?category_id={category_id}",
        json={"amount": amount, "type": type, "date": date, "description": description},
        headers=headers,
    )


async def test_transactions_require_login(api):
    response = await api.get("/transactions")

    assert response.status_code in (401, 403)


async def test_create_and_list_own_transaction(api, user_headers, categories):
    created = await add_tx(api, user_headers, categories[0], amount=12.5, description="lunch")
    assert created.status_code == 200

    items = (await api.get("/transactions", headers=user_headers)).json()

    assert len(items) == 1
    assert items[0]["description"] == "lunch"
    assert items[0]["amount"] == 12.5


async def test_invalid_type_is_rejected(api, user_headers, categories):
    response = await add_tx(api, user_headers, categories[0], type="gift")

    assert response.status_code == 422


@pytest.mark.parametrize("amount", [0, -5])
async def test_non_positive_amount_is_rejected(api, user_headers, categories, amount):
    response = await add_tx(api, user_headers, categories[0], amount=amount)

    assert response.status_code == 422


async def test_user_sees_only_own_transactions(api, user_headers, other_headers, categories):
    await add_tx(api, user_headers, categories[0], description="mine")
    await add_tx(api, other_headers, categories[0], description="theirs")

    mine = (await api.get("/transactions", headers=user_headers)).json()

    assert [t["description"] for t in mine] == ["mine"]


async def test_cannot_delete_foreign_transaction(api, user_headers, other_headers, categories):
    foreign_id = (await add_tx(api, other_headers, categories[0])).json()["id"]

    response = await api.delete(f"/transactions/{foreign_id}", headers=user_headers)

    assert response.status_code == 403
    # у владельца запись осталась
    assert len((await api.get("/transactions", headers=other_headers)).json()) == 1


async def test_owner_can_delete_transaction(api, user_headers, categories):
    tx_id = (await add_tx(api, user_headers, categories[0])).json()["id"]

    assert (await api.delete(f"/transactions/{tx_id}", headers=user_headers)).status_code == 200
    assert (await api.get("/transactions", headers=user_headers)).json() == []
    assert (await api.delete(f"/transactions/{tx_id}", headers=user_headers)).status_code == 404


async def test_cannot_edit_foreign_transaction(api, user_headers, other_headers, categories):
    foreign_id = (await add_tx(api, other_headers, categories[0], amount=10)).json()["id"]

    response = await api.patch(
        f"/transactions/{foreign_id}?category_id={categories[0]}",
        json={"amount": 999, "type": "expense", "date": "2026-01-10", "description": "hacked"},
        headers=user_headers,
    )

    assert response.status_code == 403
    unchanged = (await api.get("/transactions", headers=other_headers)).json()[0]
    assert unchanged["amount"] == 10


async def test_owner_can_edit_transaction(api, user_headers, categories):
    tx_id = (await add_tx(api, user_headers, categories[0], amount=10)).json()["id"]

    response = await api.patch(
        f"/transactions/{tx_id}?category_id={categories[0]}",
        json={"amount": 25, "type": "expense", "date": "2026-01-10", "description": "edited"},
        headers=user_headers,
    )

    assert response.status_code == 200
    item = (await api.get("/transactions", headers=user_headers)).json()[0]
    assert item["amount"] == 25
    assert item["description"] == "edited"


async def test_date_filter_returns_only_the_range(api, user_headers, categories):
    for day in ("2026-01-05", "2026-01-15", "2026-01-25"):
        await add_tx(api, user_headers, categories[0], date=day)

    response = await api.get(
        "/transactions?start_date=2026-01-10&end_date=2026-01-20", headers=user_headers
    )

    assert [t["date"] for t in response.json()] == ["2026-01-15"]


async def test_summary_groups_by_category_and_type(api, user_headers, categories):
    food, transport = categories
    await add_tx(api, user_headers, food, amount=10.5)
    await add_tx(api, user_headers, food, amount=4.5)
    await add_tx(api, user_headers, food, amount=100, type="income")
    await add_tx(api, user_headers, transport, amount=3)

    rows = (await api.get("/transactions/summary", headers=user_headers)).json()
    totals = {(r["category_id"], r["type"]): r["total"] for r in rows}

    assert len(totals) == 3
    assert totals[(food, "expense")] == pytest.approx(15.0)
    assert totals[(food, "income")] == pytest.approx(100.0)
    assert totals[(transport, "expense")] == pytest.approx(3.0)


async def test_summary_follows_the_date_range(api, user_headers, categories):
    await add_tx(api, user_headers, categories[0], amount=5, date="2026-01-31")
    await add_tx(api, user_headers, categories[0], amount=7, date="2026-02-01")
    await add_tx(api, user_headers, categories[0], amount=9, date="2026-03-01")

    rows = (
        await api.get(
            "/transactions/summary?start_date=2026-02-01&end_date=2026-02-28", headers=user_headers
        )
    ).json()

    assert [r["total"] for r in rows] == [pytest.approx(7.0)]


async def test_summary_counts_only_own_transactions(api, user_headers, other_headers, categories):
    await add_tx(api, user_headers, categories[0], amount=5)
    await add_tx(api, other_headers, categories[0], amount=500)

    rows = (await api.get("/transactions/summary", headers=user_headers)).json()

    assert len(rows) == 1
    assert rows[0]["total"] == pytest.approx(5.0)


async def test_chart_data_sums_per_date(api, user_headers, categories):
    await add_tx(api, user_headers, categories[0], amount=10, date="2026-01-10")
    await add_tx(api, user_headers, categories[1], amount=5, date="2026-01-10")
    await add_tx(api, user_headers, categories[0], amount=7, date="2026-01-11")

    rows = (await api.get("/transactions/chart-data", headers=user_headers)).json()
    by_date = {r["date"]: r["total"] for r in rows if r["type"] == "expense"}

    assert by_date["2026-01-10"] == pytest.approx(15.0)
    assert by_date["2026-01-11"] == pytest.approx(7.0)