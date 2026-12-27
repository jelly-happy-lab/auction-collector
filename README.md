# 경매장 시세 수집기

게임 경매장 시세를 [NEXON Open API](https://openapi.nexon.com)로 받아 정리하는 코드입니다.

- `tools/collect.mjs` 매물을 분류별로 받아 아이템마다 최저가와 매물 수로 정리
- `tools/trades.mjs` 최근 1시간의 거래를 받아, 거래 번호로 겹친 것을 빼고 하루씩 정리
- `tools/bags.mjs` 상점 주머니의 색을 서버와 채널마다 받음 (36분마다)
- `tools/bag-alert.mjs` 저장한 색의 주머니가 나오면 디스코드로 보냄
- `tools/alert.mjs` 알림을 켠 사람의 조건에 새 매물이 있으면 디스코드로 보냄
- `tools/sold-site.mjs` 정리한 거래를 최근 7일 요약으로 줄임

API 키와 저장할 곳은 저장소의 Secrets 에서만 읽습니다. 받은 자료는 이 저장소에 두지 않습니다.

Data based on NEXON Open API
