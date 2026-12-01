# 판교 3D 지도 데이터 / Pangyo 3D map data

앱 코드는 이 폴더의 데이터 라이선스에 포함되지 않습니다. 데이터는 아래 조건에 따라 별도 제공하며, 계정이나 결제 없이 받을 수 있습니다.

## OpenStreetMap 데이터

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). 이 지도에 쓰인 OpenStreetMap 원자료 및 파생 데이터는 [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/)에 따라 제공합니다.

- [OSM 원자료](osm-original.json.gz): 2026-11-04 추출, node/way/relation과 태그가 들어 있는 JSON.
- [투영·가공한 지리 피처](osm-projected-base.json.gz): 건물, 도로, 공원, 수계 등 14,630개 피처와 점 3,220개. 흩어진 타일이 아니라 같은 모델 범위 전체입니다.
- [건물 선택용 인덱스](display-buildings.json.gz): 실제 웹 지도에 쓰는 6,818개 건물/부분 건물의 OSM ID, 외곽선, 홀, 높이와 높이 출처. 웹 좌표축은 X 동, Y 상, Z 남입니다.
- 객체별 최종 형상은 [파일 목록](manifest.json)의 objects-*.jsonl.gz입니다. 각 줄은 단일 객체의 좌표, 삼각형 인덱스와 확인된 OSM ID, 추정 높이·도로 폭 정보가 있는 JSON 객체입니다. 좌표는 X 동, Y 북, Z 상, 단위 m. 투영은 EPSG:32652이며 원점은 manifest에 명시했습니다. 비지리 장식과 반복 수목은 객체별로 중복하지 않고, 실제 웹 메시와 인스턴스 데이터로 함께 제공합니다. 원 자료의 OSM ID 접두사 r은 relation을 나타냅니다. OSM ID 없이 만든 보조 표면과 장식도 모델링 데이터로 분리 표기합니다. 도로 폭·높이·외관은 실측이 아니라 일부 모델링 추정입니다.
- 건물·랜드마크 보조 레지스트리와 도로 변경 기록도 파일 목록에 포함했습니다. 도로 기록의 보정은 도로 중심선·접속점 검증과 네 구간 폭·세 진입로 중복면 보정을 포함합니다.
- [웹 표현 매니페스트](../assets-v3/scene.json)는 167개 최종 메시, 재질, 인스턴스, 카메라를 기술합니다. 각 gzip 파일은 little endian float32 정점 8요소(XYZ, normal XYZ, UV), 그 뒤에 uint32 삼각형 인덱스 배열입니다. [파일 목록](manifest.json)은 실제 파일의 SHA-256과 편집 장면의 좌표계를 제공합니다.

재구성한 Blender 편집 장면을 웹 포맷으로 내보내 기존 웹 메시 167개와 비교했습니다. 비교 결과는 web-comparison.json에 있습니다. 이 데이터 내보내기는 원래 작업용 Blender 프로젝트나 타인의 참조 사진을 배포하지 않습니다.

## Copernicus DEM 지형

[copernicus-crop-original.tif](copernicus-crop-original.tif)는 원 고도 자료에서 자른 래스터이며, [copernicus-surface-local.npz](copernicus-surface-local.npz)는 웹 모델에 쓴 보간·평활화 자료입니다. [공식 Copernicus GLO-30 고지 및 제품 설명](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM)을 따릅니다. 지형은 DSM 기반으로 수목·건물 영향이 있을 수 있으며 실측 지면이 아닙니다.

produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved

## 독립 자료

카페 목록은 [별도 공공데이터 고지](../cafes/DATA-LICENSE.txt)를 확인하세요. 창작 광장과 실내, 아바타, 앱 코드는 위 지리 데이터 라이선스에서 별개입니다. 사이트 명칭·건물명·상호 표기는 위치 식별용이며 공식 제휴를 뜻하지 않습니다.
