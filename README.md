# 판교 커피챗 ☕

**동판교·서판교 가상 광장에서 아바타로 둘러보고 커피챗할 장소를 찾는 웹 프로젝트.**

판교 9.7 × 6.5 km의 기존 지형·건물 3D, 동·서판교 메타 광장, 두 스터디 카페 내부를 한 프로젝트에 담았습니다. 공공데이터 카페 273곳을 찾을 수 있습니다. 외부 사진과 브랜드 로고는 배포본에서 제외했습니다.

## 판교 전체 3D 지도

![판교 전체 지도 브라우저 화면](docs/screenshots/26-live-3d.jpg)

브라우저에서 세부 모델까지 불러온 뒤의 실제 화면입니다. 아래는 UI를 빼고 같은 지도 형상을 별도로 렌더링한 이미지입니다.

| 동·서판교 사선 전경 | 전체 평면 |
|---|---|
| ![판교 3D 사선 전경](docs/screenshots/01-pangyo-overview.jpg) | ![판교 지도 전체](docs/screenshots/02-pangyo-top.jpg) |
| ![동판교](docs/screenshots/03-east-pangyo.jpg) | ![서판교](docs/screenshots/04-west-pangyo.jpg) |

기존 Web 3D 지오메트리를 별도로 렌더링한 이미지이며 실제 사진이나 측량 결과가 아닙니다. 지도 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. 지형: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

<details><summary>판교역·현대백화점·아브뉴프랑·알파리움·테크노밸리·화랑공원</summary>

| 판교역 일대 | 아브뉴프랑 |
|---|---|
| ![현대백화점 판교점](docs/screenshots/05-hyundai.jpg) | ![아브뉴프랑](docs/screenshots/06-avenue-france.jpg) |
| ![알파리움](docs/screenshots/07-alpharium.jpg) | ![테크노밸리](docs/screenshots/08-tech-valley.jpg) |
| ![화랑공원](docs/screenshots/09-hwarang-park.jpg) | |

</details>

## 동판교·서판교 메타 광장

| 동판교 · 역세권 도시형 광장 | 서판교 · 정원형 광장 |
|---|---|
| ![동판교 광장 전체](docs/screenshots/plaza-east-overview.jpg) | ![서판교 광장 전체](docs/screenshots/plaza-west-overview.jpg) |
| ![동판교 브라우저 플레이](docs/screenshots/20-east-live.jpg) | ![서판교 브라우저 플레이](docs/screenshots/21-west-live.jpg) |
| ![동판교 중앙 산책길](docs/screenshots/plaza-east-walkway.jpg) | ![서판교 중앙 산책길](docs/screenshots/plaza-west-walkway.jpg) |

광장 전경과 산책길은 실제 앱 지오메트리의 별도 렌더입니다. 브라우저 플레이 행은 게스트 상태의 실제 화면으로, NPC와 아바타를 볼 수 있습니다. 두 광장에는 각각 오픈 카페 4곳이 있으며 모두 같은 광장 안에 있습니다.

## 스터디 카페 내부

| 동판교 · 마감대피소 | 서판교 · 숲속집중소 |
|---|---|
| ![동판교 스터디 카페 실제 화면](docs/screenshots/22-east-study.jpg) | ![서판교 스터디 카페 실제 화면](docs/screenshots/23-west-study.jpg) |

각 광장의 스터디 버튼으로 입장하고 ‘광장으로’로 돌아옵니다. 이 실내는 실제 점포의 복제가 아니라 카운터·창가·라운지 좌석을 갖춘 창작 공간입니다.

## 모바일과 아바타

| 모바일 서판교 광장 | 휴대폰형 커피챗 제안함 |
|---|---|
| <img src="docs/screenshots/24-mobile-room.jpg" alt="모바일 광장" width="260"> | <img src="docs/screenshots/25-mobile-inbox.jpg" alt="모바일 제안함" width="260"> |

모바일 크기의 브라우저로 확인한 게스트 화면입니다. 실제 계정, 대화, 개인 위치는 넣지 않았습니다.

<details><summary>아바타 7종과 이전 휴대폰 데모</summary>

![아바타 모델 렌더](docs/screenshots/14-avatar-models.png)

| 커피챗 메뉴 | 게스트 로그인 안내 | 휴대폰 홈 |
|---|---|---|
| ![커피챗 메뉴](docs/screenshots/11-coffee-chat-menu.png) | ![로그인 안내](docs/screenshots/12-login-guide.png) | ![휴대폰 홈](docs/screenshots/13-mobile-home.png) |

</details>

## 몇 시간 만에 만든 첫 버전

2026년 11월 4일, 요청부터 공유까지 **첫 Blender 모델 약 55분**, **첫 웹 3D 지도 미리보기 약 1시간 21분**, **카페 검색·길찾기 시제품 약 5시간 44분**이 걸렸습니다. 당시 원래 판교 지도 시제품에 관한 기록입니다. 광장·아바타·제안함과 모바일 기능은 이후에 별도로 발전시켰습니다.

## 기술 스택과 구성

| 영역 | 기술 |
|---|---|
| 가상 광장·아바타 | JavaScript ES Modules, Three.js 0.180.0, WebGL 2, HTML/CSS |
| 웹과 API | TypeScript, React 19, Vinext/Vite |
| 서버 | Cloudflare Workers, D1(SQLite), Drizzle 스키마·마이그레이션 |
| 테스트 | Node.js 내장 테스트, SQLite 기반 API 픽스처 |
| 도시 3D 지도 | Blender, Python, OpenStreetMap, Copernicus DEM, Three.js |

- `public/city/interior/`: 동·서판교 광장, 창작 카페·스터디 공간, 아바타.
- `public/city/`: 카페 검색, 외부 길찾기, 제안함 UI. 카페 사진 대신 자체 공통 아이콘을 표시합니다.
- `app/api/`, `lib/`, `db/`, `drizzle/`: 공유 기능의 서버 코드와 빈 데이터베이스용 스키마. 운영 데이터는 없습니다.

## 로컬 실행

Node.js 22.13 이상과 WebGL 2를 지원하는 브라우저가 필요합니다.

```bash
npm run install:ci
npm run build
npm run test:public
npm start
```

터미널에 표시된 로컬 주소를 여세요. 루트는 동판교 광장으로 연결됩니다.

- 동판교: `/city/interior/?region=pangyo-east`
- 서판교: `/city/interior/?entry=map&region=pangyo-west`
- 판교 전체 지도와 카페 목록: `/city/`
- 제안함 UI: `/city/?phone=proposals`

공개 검토본용 테스트는 `npm run test:public`으로 실행합니다. 원형 지도 파일과 라이선스 자료, 창작 광장 및 카페 데이터 구성을 함께 검사합니다.

로컬 프리뷰는 테스트용입니다. 실제 사용자 간 인사·제안·공유를 운영하려면 별도로 신뢰할 수 있는 인증과 데이터베이스를 구성해야 합니다. 기존 비공개 프로젝트 ID, 운영 데이터, 비밀키는 포함하지 않습니다.

## 출처와 사용 조건

[지도 데이터 다운로드 안내](public/city/map-data/README.md)에 OSM 원자료·파생 데이터·최종 3D 객체 형상과 파일별 검증 정보를 제공했습니다. 지도에서 바로 내려받을 수 있습니다. [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 다른 자료의 출처와 조건을 구분했습니다. 카페와 지역 이름은 독립적인 장소 안내용이며 제휴를 뜻하지 않습니다. 사이트나 저장소를 공개하는 것과 자체 코드에 재배포 라이선스를 부여하는 것은 별개입니다.
