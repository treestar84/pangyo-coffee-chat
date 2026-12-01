/** Fictional regional interiors. These IDs are presentation-only, never room/seat IDs. */
const concept=(id,name,theme,tagline,description,ink,paper)=>Object.freeze({id,name,theme,tagline,description,ink,paper});
export const REGIONAL_CAFE_CONCEPTS=Object.freeze({
  'pangyo-west':Object.freeze({
    'west-1':concept('forest-shot','숲속샷','modern','숲 한 모금, 샷 한 모금','온실 창살과 식재 바, 긴 타원 테이블과 오크 사다리 의자의 숲속 바','#294b39','#e8edcc'),
    'west-2':concept('latte-forest','라떼는숲','dabang','라떼는 숲에 있었지','아치 바와 테라코타 사각 식탁, 크림 타일 카펫의 정원 다방','#743d32','#f4dfb8'),
    'east-1':concept('leaf-focus','풀잎각','study','풀잎처럼 집중이 쑥','오크 책장과 썰매형 의자, 크림 독서면과 긴 독서등의 읽기 정원','#375740','#f0ebce'),
    'east-2':concept('rest-garden','쉬어가든','simple','쉬어도, 잘 자라요','높이가 다른 돌 바와 돌 받침 의자, 둥근 돌 식탁의 쉼 정원','#656048','#f7efd9'),
  }),
  'pangyo-east':Object.freeze({
    'west-1':concept('commute-shot','출근샷','modern','출근 전, 정신 한 샷','높낮이가 접힌 금속 픽업 바와 플랫폼 줄눈, 금속 의자의 도심 바','#233d4b','#d7edf1'),
    'west-2':concept('afterwork-dabang','퇴근다방','dabang','퇴근은 진하게, 걱정은 연하게','라운드 월넛 바와 레코드 데크, 버건디 암체어의 음악 다방','#592f3a','#f7dfbd'),
    'east-1':concept('deadline-focus','마감각','study','마감은 와도, 커피는 남는다','끝판이 있는 검은 작업대와 흡음 패널, 분리형 독서등의 작업실','#263b50','#e5e8dc'),
    'east-2':concept('pause-station','숨표역','simple','다음 역은, 잠깐 쉼','세 개의 전시대 바와 깊은 갤러리 프레임, 캔틸레버 의자의 쉼 공간','#55463d','#f2e4da'),
  }),
});
export function getRegionalCafeConcept(regionId,areaId){return (REGIONAL_CAFE_CONCEPTS[regionId]||REGIONAL_CAFE_CONCEPTS['pangyo-east'])[areaId]||null;}
export const REGIONAL_STUDY_CONCEPTS=Object.freeze({
 'pangyo-east':Object.freeze({id:'deadline-shelter',name:'마감대피소',subtitle:'동판교 스터디 카페',tagline:'마감 앞에도, 한 칸의 여유',ink:'#253e52',paper:'#e7e9df'}),
 'pangyo-west':Object.freeze({id:'forest-focus-house',name:'숲속집중소',subtitle:'서판교 스터디 카페',tagline:'숲처럼 고요하게, 집중은 깊게',ink:'#31563f',paper:'#f3ebd4'}),
});
export function getRegionalStudyConcept(regionId){return REGIONAL_STUDY_CONCEPTS[regionId]||REGIONAL_STUDY_CONCEPTS['pangyo-east'];}
