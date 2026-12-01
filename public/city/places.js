import {safeURL,kakaoDestination,matchCafe,clusterPoints,photoCropStyle,cafeSurfaceAnchor,cafePinLayout} from './cafe-utils.js';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};const $=s=>document.querySelector(s);
export class PlaceGuide {
 constructor(){this.records=[];this.catalogState='loading';this.catalogRetrying=false;this.catalogFocusGeneration=0;this.surfaceMetadata=null;this.buildingSurfacesVisible=true;this.surfaceAnchors=new Map();this.selected=null;this.focusedKey=null;this.isOpen=false;this.ready=false;this.failed=false;this.focus=null;this.trigger=null;this.nodes=new Map();this.pinPool=[];this.pinNodes=new Map();this.pinGesture=null;this.pinReleaseTimer=null;this.visibleKeys=new Set();this.clusterKeys=null;this.tab='samples';this.layout='feed'}
 load(){return this.pending??=this.start()}
 async start(){
  this.cityTab=$('#cityTab');this.sampleTab=$('#sampleTab');this.list=$('#sampleList');this.panel=$('#placeDetail');this.cityTab.onclick=()=>this.setTab('city');this.sampleTab.onclick=()=>this.setTab('samples');
  for(const tab of [this.cityTab,this.sampleTab])tab.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const target=e.key==='Home'?this.sampleTab:e.key==='End'?this.cityTab:tab===this.cityTab?this.sampleTab:this.cityTab;if(!target.disabled){target.click();target.focus()}}});
  $('#cafeFeed').onclick=()=>this.setLayout('feed');$('#cafeCompact').onclick=()=>this.setLayout('compact');this.setLayout('feed');$('#closePlace').onclick=()=>this.close();$('#focusPlace').onclick=()=>{const success=this.navigate();this.onFocusPlace?.(success);};const search=$('#placeSearch'),applySearch=()=>{this.clusterKeys=null;this.filter();};
  let compositionStart=null,compositionResult=null;
  search.addEventListener('compositionstart',()=>{compositionStart=search.value;compositionResult=null;});
  search.addEventListener('compositionend',()=>{
   if(compositionStart===null)return;
   const startingValue=compositionStart;compositionStart=null;compositionResult=search.value;
   if(search.value!==startingValue)applySearch();
  });
  search.addEventListener('input',event=>{
   if(event.isComposing||compositionStart!==null)return;
   // The final input may arrive after compositionend, including on cancellation.
   const alreadyHandled=compositionResult===search.value;compositionResult=null;
   if(!alreadyHandled)applySearch();
  });
  search.addEventListener('keydown',event=>{
   if(event.key!=='ArrowDown'||event.defaultPrevented||event.repeat||event.isComposing||event.keyCode===229||
    compositionStart!==null||event.shiftKey||event.altKey||event.ctrlKey||event.metaKey||
    this.tab!=='samples'||this.catalogState!=='ready'||!search.value.trim())return;
   // Skip auxiliary filters, but still require deliberate activation of the exact result.
   for(const key of this.visibleKeys){
    const target=this.nodes.get(key);
    if(target?.isConnected&&!target.hidden&&!target.disabled&&target.getClientRects().length){
     event.preventDefault();target.focus();break;
    }
   }
  });
  for(const id of ['cafeArea','cafeBrand'])$('#'+id).onchange=()=>{this.clusterKeys=null;this.filter()};
  const clear=$('#clearCafeCluster');clear.onclick=()=>{
   if(this.tab!=='samples'||this.catalogState!=='ready'||clear.classList.contains('hidden'))return;
   const hadFocus=document.activeElement===clear;
   if(this.clusterKeys)this.clusterKeys=null;
   else{
    // With surviving results this is a filter reset, not a new search.
    if(!this.visibleKeys.size)$('#placeSearch').value='';
    for(const id of ['cafeArea','cafeBrand'])$('#'+id).value='';
    this.list.scrollTop=0;
   }
   this.filter();
   if(hadFocus&&clear.classList.contains('hidden'))$('#sampleStatus').focus({preventScroll:true});
  };
  addEventListener('keydown',e=>{
   if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.keyCode===229||!this.isOpen||$('dialog[open]'))return;
   this.close();e.preventDefault();
  });addEventListener('pagehide',()=>{this.cancelPinGesture()});addEventListener('blur',()=>this.cancelPinGesture());
  $('#retryCafeCatalog').onclick=()=>this.retryCatalog();
  for(const event of ['pangyo-auth-changed','pangyo-account-changed','pangyo-cafe-viewer-change','pangyo-auth-required','pagehide'])
   addEventListener(event,()=>{this.catalogFocusGeneration++;});
  this.setTab('samples');
  return this.fetchCatalog();
 }
 // Retry only before a catalog was populated; don't render partial data twice.
 canRetryCatalog(){return this.catalogState==='failed'&&!this.records.length&&!this.nodes.size;}
 retryCatalog({fromInbox=false}={}){
  if(this.catalogRetrying)return this.pending;
  if(!this.canRetryCatalog()||(!fromInbox&&this.tab!=='samples'))return;
  this.catalogRetrying=true;this.catalogState='loading';this.filter();
  return this.pending=this.fetchCatalog(this.catalogFocusGeneration);
 }
 async fetchCatalog(retryGeneration=null){
  try{const response=await fetch('cafes/cafes.json',{signal:AbortSignal.timeout(12000),...(retryGeneration===null?{}:{cache:'reload'})});if(!response.ok)throw new Error('카페 목록을 불러오지 못했어요.');const data=await response.json();if(!Array.isArray(data?.cafes))throw new Error('카페 목록 응답을 확인하지 못했어요.');const photoOrder=['semas-MA010120220801038315','verified-cafelalo-unjung','semas-MA010120220802873549','semas-MA0101202406A0042145','semas-MA010120220805243878'];this.records=data.cafes.sort((a,b)=>(({real:0,logo:1,generic:2}[a.image.kind]??3)-({real:0,logo:1,generic:2}[b.image.kind]??3))||(a.image.kind==='real'?photoOrder.indexOf(a.key)-photoOrder.indexOf(b.key):0));this.meta=data.meta||{};this.checkedAt=this.meta.checkedAt||'확인일 미상';
   for(const p of this.records){const b=el('button','sample-card');b.dataset.key=p.key;b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-controls','placeDetail');const image=el('img','cafe-list-image');image.src=p.image.src;image.classList.toggle('logo',p.image.kind==='logo');image.classList.toggle('real',p.image.kind==='real');image.style.backgroundColor=/^#[0-9a-f]{6}$/i.test(p.image.background||'')?p.image.background:'';image.alt=p.image.kind==='generic'?'':p.image.alt;image.loading='lazy';let media=image;const crop=photoCropStyle(p.image);if(crop){const outer=el('span','cafe-photo-thumb'),window=el('span','photo-crop-window');window.style.aspectRatio=crop.aspectRatio;window.style.width=crop.thumbnailWidth;for(const k of ['width','height','left','top'])image.style[k]=crop[k];image.classList.add('cropped-source');window.append(image);outer.append(window);media=outer;}if(p.image.kind==='logo'){const wrapper=el('span','logo-media');const credit=el('span','logo-credit-overlay','로고 · 매장 사진 아님 | '+(p.image.caption.split(' · ').at(-1)||p.brand)+' · '+(p.image.license.startsWith('Public domain')?'PD':p.image.license));wrapper.append(image,credit);media=wrapper;}const text=el('span','sample-card-copy');text.append(el('small','sample-category',p.area),el('strong','',p.name),el('span','sample-area',''),el('span','sample-image-status',''));const visual=el('span','feed-caption');visual.append(el('span','feed-image-kind',p.image.badge),el('span','feed-credit',p.image.kind==='generic'?'':p.image.caption+' · '+p.image.license),el('span','feed-address',p.address),el('span','feed-scene',''),el('span','feed-open','↗'));const avatar=el('span','feed-avatar',p.name.slice(0,1));avatar.setAttribute('aria-hidden','true');text.append(avatar);b.dataset.imageKind=p.image.kind;b.append(media,text,el('span','sample-arrow','↗'),visual);image.onerror=()=>{image.onerror=null;image.classList.remove('logo','real','cropped-source');for(const k of ['width','height','left','top'])image.style[k]='';image.style.backgroundColor='';image.src='cafes/cafe-generic.svg';image.alt='이미지 로드 실패 · 공통 카페 아이콘';b.dataset.imageKind='generic';visual.children[0].textContent='공통 아이콘 · 이미지 로드 실패';visual.children[1].textContent='';visual.children[3].textContent='매장 이미지를 불러오지 못했어요.';text.children[3].textContent='이미지 대신 공통 아이콘';if(crop||p.image.kind==='logo'){media.replaceChildren(image);media.classList.add('media-fallback');image.style.width='100%';image.style.height='100%';}};b.onclick=()=>this.open(p.key,b);this.list.append(b);this.nodes.set(p.key,b)}
   for(const [id,values]of [['cafeArea',[...new Set(this.records.map(p=>p.area).filter(Boolean))]],['cafeBrand',[...new Set(this.records.map(p=>p.brand).filter(Boolean))]]])for(const value of values.sort((a,b)=>a.localeCompare(b,'ko'))){const o=el('option','',value);o.value=value;$('#'+id).append(o)}
   $('#cafeCoverageText').textContent='공개 자료 기반 · 전수 목록·실시간 영업 정보 아님';$('#cafeDatasetLink').href='cafes/cafes.json';this.requireBakedAnchors=true;this.refreshSurfaceAnchors();this.catalogState='ready';
  }catch(error){this.catalogState='failed';console.error(error);}
  const ready=this.catalogState==='ready',retry=$('#retryCafeCatalog');
  const restoreFocus=ready&&retryGeneration!==null&&retryGeneration===this.catalogFocusGeneration&&
   this.tab==='samples'&&document.activeElement===retry&&retry.getClientRects().length;
  this.catalogRetrying=false;this.filter();
  if(ready&&retryGeneration!==null)dispatchEvent(new Event('pangyo-cafe-catalog-recovered'));
  if(restoreFocus&&(document.activeElement===retry||document.activeElement===document.body))$('#placeSearch').focus({preventScroll:true});
  return ready?this.records:[];
 }
 setLayout(layout){this.layout=layout==='compact'?'compact':'feed';this.list.classList.toggle('visual-feed',this.layout==='feed');$('#cafeFeed').setAttribute('aria-pressed',this.layout==='feed');$('#cafeCompact').setAttribute('aria-pressed',this.layout==='compact');this.onLayout?.()}
 setTab(tab,{freshCafeSearch=false}={}){
  if(this.tab!==tab)this.catalogFocusGeneration++;
  this.tab=tab;const cafes=tab==='samples';
  if(cafes)$('#placeSearch').setAttribute('aria-keyshortcuts','ArrowDown');else $('#placeSearch').removeAttribute('aria-keyshortcuts');
  if(cafes&&freshCafeSearch){this.clusterKeys=null;for(const id of ['placeSearch','cafeArea','cafeBrand'])$('#'+id).value='';}
  this.cityTab.setAttribute('aria-selected',!cafes);this.sampleTab.setAttribute('aria-selected',cafes);this.cityTab.tabIndex=cafes?-1:0;this.sampleTab.tabIndex=cafes?0:-1;$('#places').classList.toggle('show-samples',cafes);$('.place-list').classList.toggle('hidden',cafes);this.list.classList.toggle('hidden',!cafes);for(const id of ['sampleStatus','cafeFilters','cafeCoverage','cafeDisplay'])$('#'+id).classList.toggle('hidden',!cafes);$('#placeSearch').placeholder=cafes?'카페·동네·브랜드':'랜드마크 검색';if(!cafes)this.close(false);this.filter();
  // Long phone lists can scroll independently of the outer phone viewport.
  if(cafes&&freshCafeSearch)this.list.scrollTop=0;
 }
 filter(){
  const retry=$('#retryCafeCatalog');
  const canRetry=!this.records.length&&!this.nodes.size&&(this.catalogState==='failed'||this.catalogRetrying);
  retry.hidden=this.tab!=='samples'||!canRetry;
  retry.setAttribute('aria-busy',String(this.catalogRetrying));
  if(this.catalogState!=='ready'){
   this.visibleKeys.clear();
   for(const node of this.nodes.values())node.hidden=true;
   $('#sampleEmpty').classList.add('hidden');$('#clearCafeCluster').classList.add('hidden');
   $('#sampleStatus').textContent=this.catalogState==='failed'?(canRetry?'카페 목록을 불러오지 못했어요.':'카페 목록을 불러오지 못했어요. 페이지를 새로고침해 주세요.'):'카페 목록을 불러오는 중…';
   return;
  }
  const query=$('#placeSearch').value,area=$('#cafeArea').value,brand=$('#cafeBrand').value;this.visibleKeys.clear();for(const p of this.records){const show=matchCafe(p,query,area,brand)&&(!this.clusterKeys||this.clusterKeys.has(p.key));this.nodes.get(p.key).hidden=!show;if(show)this.visibleKeys.add(p.key)}$('#sampleEmpty').classList.toggle('hidden',this.visibleKeys.size>0);$('#sampleStatus').textContent=this.visibleKeys.size+' / '+this.records.length+'곳';
  const clear=$('#clearCafeCluster'),emptyReset=!this.visibleKeys.size&&!!(query.trim()||area||brand);
  const label=this.clusterKeys?'주변 필터 해제 ×':emptyReset?'검색·필터 초기화':area||brand?'지역·브랜드 필터 해제':'';
  clear.classList.toggle('hidden',this.tab!=='samples'||!label);
  if(clear.textContent!==label)clear.textContent=label;
 }
 openCluster(keys){this.setLayout('compact');this.clusterKeys=new Set(keys);for(const id of ['placeSearch','cafeArea','cafeBrand'])$('#'+id).value='';this.setTab('samples');$('#places').classList.remove('collapsed');$('#collapse').textContent='−';$('#collapse').setAttribute('aria-expanded','true');$('#collapse').setAttribute('aria-label','장소 목록 접기');this.filter();this.close(false);this.focusCluster?.(this.records.filter(p=>this.clusterKeys.has(p.key)));this.onList?.();$('#clearCafeCluster').focus({preventScroll:true})}
 open(key,trigger){const p=this.records.find(x=>x.key===key);if(!p)return;this.selected=p;this.isOpen=true;this.onOpen?.();this.trigger=trigger;this.setTab('samples');this.panel.classList.remove('hidden');document.body.classList.add('sample-detail-open');for(const[k,b]of this.nodes)b.classList.toggle('active',k===key);
  $('#detailCategory').textContent=(p.brand==='로컬·브랜드 미확인'?'카페':(p.brand||'카페'))+' · '+p.area;$('#detailName').textContent=p.name;$('#detailAddress').textContent=p.address||'주소 미확인';const positionNote=$('#detailPositionNote');positionNote.textContent=p.coordinateStatus==='conflict'?(p.positionNote||'주소 자료가 달라 위치를 확인 중이에요.') : '';positionNote.hidden=!positionNote.textContent;
  const photo=$('#detailPhoto');photo.src=p.image.src;photo.alt=p.image.alt;photo.classList.toggle('real',p.image.kind==='real');photo.classList.toggle('generic',p.image.kind==='generic');photo.classList.toggle('logo',p.image.kind==='logo');const frame=$('#detailPhotoFrame'),crop=photoCropStyle(p.image);frame.classList.toggle('cropped',!!crop);frame.classList.toggle('uncropped',p.image.kind==='real'&&!crop);frame.style.aspectRatio=crop?.aspectRatio||'';for(const k of ['width','height','left','top'])photo.style[k]=crop?.[k]||'';photo.style.backgroundColor=/^#[0-9a-f]{6}$/i.test(p.image.background||'')?p.image.background:'';photo.onerror=()=>{photo.onerror=null;frame.classList.remove('cropped','uncropped','logo-frame');const logoCredit=$('#detailLogoCredit');if(logoCredit)logoCredit.hidden=true;frame.style.aspectRatio='';for(const k of ['width','height','left','top'])photo.style[k]='';photo.classList.remove('logo','real');photo.classList.add('generic');photo.style.backgroundColor='';photo.src='cafes/cafe-generic.svg';photo.alt='이미지를 불러오지 못해 공통 카페 아이콘 표시';$('#detailImageBadge').textContent='공통 아이콘 · 실사진 아님';$('#detailPhotoCaption').textContent='이미지 로드 실패 · 공통 아이콘'};$('#detailImageBadge').textContent=p.image.badge;$('#detailPhotoCaption').textContent=p.image.caption;$('#detailPhotoCaption').hidden=p.image.kind==='generic';this.link($('#detailPhotoSource'),p.image.sourceURL,'이미지 출처·이용 조건 ↗');const original=$('#detailPhotoOriginal');original.classList.toggle('hidden',p.image.kind!=='real');if(p.image.kind==='real'){original.href=p.image.src;original.textContent='원본 사진 보기 ↗';original.target='_blank';original.rel='noopener noreferrer'}else original.removeAttribute('href');$('#detailHistorical').textContent=p.image.historicalNotice||'';$('#detailHistorical').hidden=!p.image.historicalNotice;$('#detailUsage').textContent=p.image.usageRestrictionKo||'';$('#detailUsage').hidden=!p.image.usageRestrictionKo;const attribution=$('#detailAttribution');if(attribution){attribution.textContent=p.image.attribution||'';attribution.hidden=!p.image.attribution;}const creditLink=$('#detailPhotoLicense');if(creditLink)this.link(creditLink,p.image.licenseURL,'라이선스 ↗');const caveat=$('#detailTrademark');if(caveat){caveat.textContent=p.image.trademarkCaveat||'';caveat.hidden=!p.image.trademarkCaveat;}
  $('#detailFreshness').textContent='확인 '+(p.checkedAt||this.checkedAt)+' · 영업 여부 재확인';const route=kakaoDestination(p);this.link($('#kakaoDirections'),route||'https://map.kakao.com/link/search/'+encodeURIComponent(p.name+' '+(p.address||'판교')),route?'카카오맵 길찾기 ↗':'카카오맵 주소 검색 ↗');$('#focusPlace').disabled=!this.ready||!p.marker;
  this.panel.scrollTop=0;this.onShown?.(p);this.navigate();if(this.focusDetail)this.focusDetail();else $('#closePlace').focus({preventScroll:true})
 }
 link(node,url,label){const safe=safeURL(url);node.classList.toggle('hidden',!safe);if(safe){node.href=safe;node.textContent=label;node.target='_blank';node.rel='noopener noreferrer'}else node.removeAttribute('href')}
 navigate(){if(!this.selected)return false;const success=Boolean(this.ready&&this.selected.marker&&this.focus?.(this.selected.key));this.focusedKey=success?this.selected.key:null;$('#placeNavigationStatus').textContent=!this.selected.marker?'좌표가 확인되지 않아 목록에만 표시해요. 외부 지도에서 매장을 확인하세요.':success?'핀은 지도상 카페 대표 위치예요. 실제 간판·출입구 모습은 재현하지 않았어요.':this.failed?'현재는 카페 정보·외부 길찾기를 사용할 수 있어요.':'3D 준비 중이에요. 카페 정보부터 살펴보세요.';return success;}
 setReady(){this.ready=true;$('#focusPlace').disabled=!this.selected?.marker;if(this.isOpen&&this.selected)this.navigate()}
 setFailed(){this.failed=true;this.ready=false;$('#focusPlace').disabled=true;if(this.isOpen&&this.selected)this.navigate()}
 setMapPinStatus(status){
  if(!this.isOpen||!this.selected?.marker)return;
  const text=status==='unavailable'?'핀 위치 확인에 실패했어요. 새로고침하거나 외부 지도에서 확인하세요.':status==='occluded'?'건물 뒤에 가려졌어요. ‘3D 위치로 이동’으로 다시 보세요.':status==='pending'?'건물에 가려지는지 확인하고 있어요.':'선택한 카페의 주소 대표점이에요. 실제 층·입구 위치는 외부 지도에서 확인하세요.';
  const node=$('#placeNavigationStatus');if(node.textContent!==text)node.textContent=text;
 }
 // Reuse the metadata already loaded for building picking. Cache once, not per frame.
 // This also works when the city metadata arrives before the cafe list.
 setSurfaceMetadata(metadata){this.surfaceMetadata=metadata;this.refreshSurfaceAnchors()}
 setBuildingSurfacesVisible(visible){this.buildingSurfacesVisible=!!visible;this.refreshSurfaceAnchors()}
 refreshSurfaceAnchors(){const metadata=this.buildingSurfacesVisible?this.surfaceMetadata:null;const modelSHA=this.surfaceMetadata?.sourceSHA256,dataSHA=this.meta?.surfaceAnchorModelSHA256;const mismatch=modelSHA&&dataSHA&&modelSHA!==dataSHA;const uncertified=this.requireBakedAnchors&&(!modelSHA||!dataSHA||mismatch);this.surfaceAnchors=new Map(this.records.map(p=>[p.key,uncertified||mismatch||(this.requireBakedAnchors&&!p.modelAnchor?.renderedSurface)?null:cafeSurfaceAnchor(p,metadata)]))}
 syncView(id,{preserveCafePanel=false}={}){this.focusedKey=id.startsWith('sample-')?id.slice(7):null;if(!preserveCafePanel&&!id.startsWith('sample-')&&!id.startsWith('cafe-cluster')&&this.selected)this.close(false)}
 close(restore=true){if(!this.panel)return;this.isOpen=false;this.panel.classList.add('hidden');document.body.classList.remove('sample-detail-open');this.onClosed?.();if(restore){const target=[this.trigger,this.nodes.get(this.selected?.key),this.sampleTab,$('#collapse')].find(n=>n?.isConnected&&n.getClientRects().length&&!n.hidden&&getComputedStyle(n).visibility!=='hidden');target?.focus({preventScroll:true})}}
 cancelPinGesture(){clearTimeout(this.pinReleaseTimer);if(this.pinGesture)this.pinGesture.cancelled=true;this.pinGesture=null}
 createPin(keys){
  const pin=el('button','poi-pin cafe');pin.type='button';pin.cafeKeys=keys;pin.style.touchAction='none';const ignoredPointers=new Set();
  pin.onpointerdown=e=>{if(e.button!==undefined&&e.button!==0)return;if(e.isPrimary===false||this.pinGesture){ignoredPointers.add(e.pointerId);e.preventDefault();return}ignoredPointers.clear();clearTimeout(this.pinReleaseTimer);const g={pin,keys:[...pin.cafeKeys],pointerId:e.pointerId,x:e.clientX,y:e.clientY,moved:false,released:false,cancelled:false};pin.pointerGesture=g;this.pinGesture=g;try{pin.setPointerCapture?.(e.pointerId)}catch{}e.stopPropagation?.()};
  pin.onpointermove=e=>{const g=this.pinGesture;if(g?.pin===pin&&g.pointerId===e.pointerId&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>12)g.moved=true};
  pin.onpointerup=e=>{const g=this.pinGesture;if(g?.pin!==pin||g.pointerId!==e.pointerId)return;if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>12)g.moved=true;g.released=true;this.pinReleaseTimer=setTimeout(()=>{if(this.pinGesture===g)this.pinGesture=null},0)};
  pin.onpointercancel=e=>{const g=this.pinGesture;if(g?.pin===pin&&g.pointerId===e.pointerId)this.cancelPinGesture()};
  pin.onlostpointercapture=e=>{const g=this.pinGesture;if(g?.pin===pin&&g.pointerId===e.pointerId&&!g.released)this.cancelPinGesture()};
  pin.onclick=e=>{e.stopPropagation?.();if(ignoredPointers.delete(e.pointerId))return;const g=e.detail===0?null:pin.pointerGesture;if(g&&e.pointerId!==undefined&&e.pointerId!==g.pointerId)return;const chosen=g?g.keys:pin.cafeKeys;if(this.pinGesture?.pin===pin){clearTimeout(this.pinReleaseTimer);this.pinGesture=null}pin.pointerGesture=null;if(g&&(g.moved||g.cancelled))return;chosen.length>1?this.openCluster(chosen):this.open(chosen[0],pin)};
  $('#poiPins').append(pin);return pin;
 }
 update(project,visible,isSurfaceVisible=()=>true,prepareVisibility=()=>{}){
  // Keep the actual hit target, its position and members fixed from press through click.
  // Camera inertia and responsive panel layout can otherwise swallow or retarget a tap.
  if(this.pinGesture){prepareVisibility([]);return;}
  if(!visible||this.tab!=='samples'){prepareVisibility([]);for(const pin of this.pinPool)pin.style.display='none';return;}
  const panels=[...document.querySelectorAll('#places,.view-tools,.right-tools,.location-chip,#placeDetail,.memo-launcher,#coffeePhone,#phoneDock')].filter(n=>getComputedStyle(n).display!=='none'&&getComputedStyle(n).visibility!=='hidden').map(n=>n.getBoundingClientRect());const candidates=this.records.filter(p=>p.marker&&this.visibleKeys.has(p.key)&&this.surfaceAnchors.get(p.key)).map(p=>({p,q:project(this.surfaceAnchors.get(p.key))})).filter(({q})=>q.z>-1&&q.z<1&&q.x>24&&q.x<innerWidth-24&&q.y>88&&q.y<innerHeight-70);
  // Resolve bounded exact-camera results before filtering or writing DOM pins.
  prepareVisibility(candidates.map(({p})=>this.surfaceAnchors.get(p.key)));
  const items=candidates.filter(({p})=>isSurfaceVisible(this.surfaceAnchors.get(p.key)));// A focused café is a geographic anchor, not a member of an aggregate centroid.
  // Keep it selected after the phone closes; a different map view clears focusedKey.
  const focusKey=this.focusedKey||(this.isOpen?this.selected?.key:null),focused=items.find(({p})=>p.key===focusKey);
  const groups=clusterPoints(items.filter(item=>item!==focused),innerWidth<740?56:54),active=new Set();
  const focusLayout=focused?cafePinLayout(focused.q):null;
  if(focused)groups.push({x:focused.q.x,y:focused.q.y,items:[focused],focused:true});
  for(const group of groups){
   const keys=group.items.map(({p})=>p.key).sort(),id=JSON.stringify(keys);active.add(id);let pin=this.pinNodes.get(id);if(!pin){pin=this.createPin(keys);this.pinNodes.set(id,pin)}
   const layout=cafePinLayout(group);
   // Stack an overlapping *other* target above the focused café. Extend its tether
   // back to its unchanged centroid, so both locations and both hit targets survive.
   const stacked=!group.focused&&focusLayout&&layout.right>focusLayout.left-8&&layout.left<focusLayout.right+8&&layout.bottom>focusLayout.top-8&&layout.top<focusLayout.bottom+8;
   if(stacked){const shift=Math.max(0,layout.bottom-(focusLayout.top-8));layout.y-=shift;layout.top-=shift;layout.bottom-=shift;layout.gap+=shift;}
   const {x,y}=layout,show=visible&&this.tab==='samples'&&!panels.some(r=>layout.right>r.left-5&&layout.left<r.right+5&&layout.anchorY+3>r.top-5&&layout.top<r.bottom+5);
   pin.style.display=show?'grid':'none';if(!show)continue;
   pin.style.setProperty?.('--poi-surface-gap',layout.gap+'px');pin.style.zIndex=group.focused?'2':'1';
   const label=keys.length>1||stacked?String(keys.length):'☕';if(pin.textContent!==label)pin.textContent=label;
   pin.classList.toggle('cluster',keys.length>1||!!stacked);pin.classList.toggle('stacked',!!stacked);pin.classList.toggle('active',!!group.focused);
   pin.style.left=x+'px';pin.style.top=y+'px';
   const title=group.focused?group.items[0].p.name+' · 선택한 카페':stacked?'주변 다른 카페 '+keys.length+'곳':keys.length>1?'주변 '+keys.length+'곳 · 묶음 중심':group.items[0].p.name;
   pin.setAttribute('aria-label',title+(keys.length>1?' · 목록 보기':' 정보 보기'));pin.title=title;
  }
  for(const[id,pin]of this.pinNodes)if(!active.has(id)){pin.remove();this.pinNodes.delete(id)}this.pinPool=[...this.pinNodes.values()];
  const rects=this.pinPool.filter(n=>n.style.display!=='none').map(n=>n.getBoundingClientRect());for(const label of document.querySelectorAll('.map-label')){if(label.style.display==='none')continue;const r=label.getBoundingClientRect();if(rects.some(p=>r.left<p.right+5&&r.right>p.left-5&&r.top<p.bottom+5&&r.bottom>p.top-5))label.style.display='none'}
 }
}
export const placeGuide=new PlaceGuide();placeGuide.load();
