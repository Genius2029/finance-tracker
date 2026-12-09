async def register(api, email="a@test.com", password="secret123"):
    return await api.post(
        "/register", json={"email": email, "full_name": "A", "password": password}
    )


async def test_register_does_not_return_password(api):
    response = await register(api)

    assert response.status_code in (200, 201)
    body = response.json()
    assert body["email"] == "a@test.com"
    assert "password" not in body
    assert "hashed_password" not in body


async def test_register_rejects_duplicate_email(api):
    await register(api)

    response = await register(api)

    assert response.status_code == 409


async def test_login_returns_token(api):
    await register(api)

    response = await api.post("/login", json={"email": "a@test.com", "password": "secret123"})

    assert response.status_code == 200
    assert "access_token" in response.json()


async def test_login_with_wrong_password_is_rejected(api):
    await register(api)

    response = await api.post("/login", json={"email": "a@test.com", "password": "wrong-password"})

    assert response.status_code == 401


async def test_login_does_not_reveal_whether_email_exists(api):
    await register(api)

    wrong_password = await api.post("/login", json={"email": "a@test.com", "password": "nope"})
    unknown_email = await api.post("/login", json={"email": "ghost@test.com", "password": "nope"})

    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json()