# Finance Tracker

[English](README.md)

수입과 지출을 기록하고, 카테고리별로 정리하고, 기간별로 필터링하고, 차트로 지출 흐름을 확인할 수 있는 개인 가계부 웹 앱입니다.

![CI](https://github.com/Genius2029/finance-tracker/actions/workflows/ci.yml/badge.svg)

<p>
  <img src="docs/dashboard.png" width="68%" alt="데스크톱 대시보드">
  <img src="docs/mobile.png" width="28%" alt="모바일 대시보드">
</p>

## 주요 기능

- 회원가입과 로그인, 사용자는 본인 데이터만 조회 가능
- 수입·지출 거래 기록과 사용자 지정 카테고리
- 거래 추가, 수정, 삭제
- 기간별 거래 필터링
- 카테고리별 지출 요약
- 날짜 필터에 따라 바뀌는 지출 막대 차트
- 반응형 레이아웃: 모바일에서는 세로로, 데스크톱에서는 좌우 패널로 표시

## 설계 방식

- **소유권 검사는 서버에서.** 모든 거래 API는 로그인한 사용자 기준으로 동작합니다. 목록에는 본인 거래만 나오고, 다른 사람의 거래를 수정하거나 삭제하면 `403`을 반환합니다.
- **합계는 데이터베이스에서 계산.** 카테고리 요약과 차트 데이터는 Python 반복문이 아니라 `GROUP BY`와 `SUM`으로 집계합니다.
- **입력 검증.** 금액은 0보다 커야 하고, 유형은 `income` 또는 `expense`만 허용됩니다. 잘못된 입력은 DB에 도달하기 전에 `422`로 거부됩니다.
- **인증 처리.** 비밀번호는 bcrypt로 해시하고, 토큰은 JWT를 사용하며, 로그인 정보는 URL이 아닌 요청 본문으로 전송합니다. 로그인에 실패했을 때 이메일이 존재하는지 알 수 없게 같은 응답을 주고, 하나의 이메일로는 한 번만 가입할 수 있습니다.
- **사용자 입력은 실행되지 않습니다.** 설명과 카테고리 이름은 `textContent`로 화면에 넣기 때문에 HTML이 주입되지 않습니다.
- **카테고리는 별도 테이블**로 두고 id로 참조하므로, 이름을 바꿔도 거래 데이터는 건드리지 않습니다.
- **프레임워크 없는 프론트엔드.** 순수 HTML·CSS·JavaScript와 Chart.js를 사용하고, 미디어 쿼리 하나로 레이아웃이 바뀝니다.

데이터 모델 다이어그램과 API 목록은 [영문 README](README.md)를 참고해 주세요.

## 기술 스택

Python, FastAPI(비동기), SQLModel + asyncpg, PostgreSQL, JWT와 bcrypt, 순수 JavaScript와 Chart.js, Docker Compose, pytest, GitHub Actions

## 실행 방법

```bash
cp .env.example .env          # 값을 채워 넣습니다
docker compose up --build -d
```

http://localhost:8000/login 에서 가입하고 첫 거래를 추가해 보세요.

```bash
docker compose logs -f app    # 로그 보기
docker compose down           # 종료
```

## 테스트

```bash
pip install -r requirements-dev.txt
pytest        # 별도의 *_test 데이터베이스가 필요합니다 (.env.example 참고)
```

푸시할 때마다 GitHub Actions가 실제 PostgreSQL로 테스트를 실행하고 Docker 이미지를 빌드합니다.
