import * as THREE from '../vendor/three.module.js';
import { getAvatarPreset, getAvatarOutfitColor } from './avatar-presets.js';
export { AVATAR_PRESETS, AVATAR_PRESET_IDS, getAvatarPreset, AVATAR_OUTFIT_COLORS, AVATAR_OUTFIT_IDS, getAvatarOutfitColor } from './avatar-presets.js';

export const AVATAR_COLORS = Object.freeze({ mint: '#85b7a5', cream: '#efd9a5', coral: '#e49781', sky: '#95bcd3', violet: '#b5a6d2', charcoal: '#697d83' });
export const AVATAR_DEFAULT = Object.freeze({ color: 'mint', hair: 'short', accessory: 'none' });
export const ACTION_DURATIONS = Object.freeze({ wave: 3200, jump: 3200, nod: 3200, clap: 3200, dance: 6000, coffee: 4500 });
export const AVATAR_ACTIONS = Object.freeze(['idle', 'sit', ...Object.keys(ACTION_DURATIONS)]);
export function normalizeAvatar(value = {}) {
  value = value && typeof value === 'object' ? value : {};
  const preset = getAvatarPreset(value.preset);
  if (preset) {
    const outfit = getAvatarOutfitColor(value.outfit);
    return outfit ? { preset: preset.id, outfit: outfit.id } : { preset: preset.id };
  }
  return { color: Object.hasOwn(AVATAR_COLORS, value.color) ? value.color : 'mint', hair: ['short','bob','curly'].includes(value.hair) ? value.hair : 'short', accessory: ['none','cap','beanie','headphones'].includes(value.accessory) ? value.accessory : 'none' };
}
const BASE_RIG = Object.freeze({ hip:.78, shoulder:.27, shoulderY:.49, headY:.86, torsoY:.28, torso:[.278,.32,.215], head:[.335,.35,.302], stance:.125, thigh:.112, calf:.097, arm:.103, forearm:.079, hand:.08, shoe:[.123,.086,.177], crown:.49 });
const RIGS = Object.freeze({
  'bold-city': {hip:.82,shoulder:.31,shoulderY:.5,headY:.87,torsoY:.29,torso:[.315,.335,.225],head:[.31,.34,.292],stance:.142,thigh:.128,calf:.105,arm:.115,forearm:.09,hand:.087,shoe:[.137,.086,.19],crown:.46},
  'twin-beat': {hip:.76,shoulder:.29,shoulderY:.46,headY:.82,torsoY:.26,torso:[.302,.3,.215],head:[.31,.325,.278],stance:.143,thigh:.121,calf:.106,arm:.108,forearm:.089,hand:.072,shoe:[.145,.086,.192],crown:.5},
  'school-day': {hip:.73,shoulder:.235,shoulderY:.43,headY:.78,torsoY:.23,torso:[.24,.27,.192],head:[.30,.319,.275],stance:.115,thigh:.087,calf:.08,arm:.086,forearm:.072,hand:.068,shoe:[.108,.086,.157],crown:.46},
  'power-fit': {hip:.82,shoulder:.36,shoulderY:.55,headY:.94,torsoY:.31,torso:[.355,.36,.245],head:[.292,.324,.278],stance:.153,thigh:.137,calf:.113,arm:.147,forearm:.113,hand:.097,shoe:[.145,.086,.198],crown:.48},
  'tech-worker': {hip:.81,shoulder:.242,shoulderY:.5,headY:.87,torsoY:.285,torso:[.258,.335,.196],head:[.296,.342,.278],stance:.116,thigh:.1,calf:.086,arm:.091,forearm:.076,hand:.076,shoe:[.116,.086,.175],crown:.51},
  'campus-professor': {hip:.76,shoulder:.278,shoulderY:.48,headY:.84,torsoY:.265,torso:[.31,.325,.236],head:[.322,.332,.294],stance:.126,thigh:.109,calf:.094,arm:.105,forearm:.084,hand:.077,shoe:[.119,.086,.17],crown:.57},
  'classic-gentleman': {hip:.83,shoulder:.305,shoulderY:.52,headY:.9,torsoY:.29,torso:[.323,.35,.238],head:[.319,.353,.296],stance:.133,thigh:.118,calf:.095,arm:.108,forearm:.086,hand:.083,shoe:[.12,.086,.193],crown:.49},
});
for(const rig of Object.values(RIGS)){Object.values(rig).filter(Array.isArray).forEach(Object.freeze);Object.freeze(rig);}
export function getAvatarRig(avatar = {}) { return RIGS[getAvatarPreset(avatar?.preset)?.id] || BASE_RIG; }
const SKIN = '#f5cdb0', HAIR = '#4d3d35', INK = '#44372f', PANTS = '#526979';
const clamp = (x,a=0,b=1) => Math.max(a,Math.min(b,x));
const mix = (a,b,t) => a+(b-a)*t;
const blendPoint = (a,b,t) => a.map((v,i)=>mix(v,b[i],t));
export const motionEase = (value, target, dt, rate=12) => mix(value,target,1-Math.exp(-rate*Math.max(0,Math.min(dt,.1))));
const smooth = x => { x=clamp(x);return x*x*(3-2*x); };

/** Deterministic joint poses for animation, CPU export, and tests. Coordinates face +Z.
 * Shoulders → elbows → hands and hips → knees → ankles are shared by every LOD.
 * Runtime supplies smoothly blended weights; an offline sample defaults to a full pose. */
export function sampleAvatarPose(participant={}, elapsed=0, reducedMotion=false) {
  const rig=getAvatarRig(participant.avatar);
  const action=AVATAR_ACTIONS.includes(participant.action)?participant.action:'idle';
  const weight=name=>participant.actionWeights?clamp(participant.actionWeights[name]||0):Number(action===name);
  const t=Number.isFinite(elapsed)?elapsed:0,seed=Number.isFinite(participant.seed)?participant.seed:0;
  const walk=reducedMotion?0:clamp(participant.walkAmount??Number(Boolean(participant.moving)));
  const phase=Number.isFinite(participant.gaitPhase)?participant.gaitPhase:t*8.6+seed*.13;
  const sit=Math.max(weight('sit'),participant.seated?1:0),wave=weight('wave'),nod=weight('nod'),clap=weight('clap'),dance=weight('dance'),coffee=weight('coffee'),jump=weight('jump');
  const localTime=Math.max(0,participant.actionTime??t),timeFor=name=>Math.max(0,participant.actionTimes?.[name]??localTime),cycle=reducedMotion?0:timeFor('dance');
  const sway=reducedMotion?0:Math.sin(cycle*4.2)*dance*(rig===BASE_RIG?.07:.05);
  const breath=reducedMotion?0:Math.sin(t*2.1+seed)*.007;
  const bounce=reducedMotion?0:(1-Math.cos(phase*2))*(rig===BASE_RIG?.012:.009)*walk+Math.sin(cycle*4.2)**2*(rig===BASE_RIG?.035:.028)*dance;
  const jumpClock=timeFor('jump'),crouch=reducedMotion?0:jump*(jumpClock<.26?.035*Math.sin(jumpClock/.26*Math.PI):jumpClock>1.06&&jumpClock<1.32?.025*Math.sin((jumpClock-1.06)/.26*Math.PI):0);
  const hip=mix(rig.hip,.65,sit)-crouch,bodyY=hip+rig.torsoY+breath+bounce;
  const head=[0,hip+rig.headY+breath+bounce,0],shoulders=[[-rig.shoulder,hip+rig.shoulderY+breath+bounce,0],[rig.shoulder,hip+rig.shoulderY+breath+bounce,0]];
  const stride=Math.sin(phase)*.23*walk*(1-sit),feet=[[-rig.stance,.115+Math.max(0,Math.sin(phase))*.075*walk,stride],[rig.stance,.115+Math.max(0,-Math.sin(phase))*.075*walk,-stride]];
  const hips=[[-rig.stance*.96,hip,0],[rig.stance*.96,hip,0]],knees=[[-rig.stance,rig.hip*.545-crouch*.5,.04+crouch*2+stride*.45],[rig.stance,rig.hip*.545-crouch*.5,.04+crouch*2-stride*.45]];
  for(let i=0;i<2;i++){feet[i]=blendPoint(feet[i],[i?rig.stance:-rig.stance,.12,.38],sit);knees[i]=blendPoint(knees[i],[i?rig.stance:-rig.stance,.57,.31],sit);}
  const refined=rig!==BASE_RIG,handOut=refined?.055:.09,elbowOut=refined?.04:.07;
  let hands=[[-rig.shoulder-handOut,hip+.055+bounce,-stride*(refined?.62:.65)+(refined?.055:.025)],[rig.shoulder+handOut,hip+.055+bounce,stride*(refined?.62:.65)+(refined?.055:.025)]];
  let elbows=[[-rig.shoulder-elbowOut,hip+(refined?.285:.27)+bounce,-stride*(refined?.25:.3)+(refined?.075:.025)],[rig.shoulder+elbowOut,hip+(refined?.285:.27)+bounce,stride*(refined?.25:.3)+(refined?.075:.025)]];
  for(let i=0;i<2;i++){hands[i]=blendPoint(hands[i],[i?.2:-.2,.76,.26],sit);elbows[i]=blendPoint(elbows[i],[i?rig.shoulder+.07:-rig.shoulder-.07,.97,.12],sit);}
  hands[1]=blendPoint(hands[1],[.5+(reducedMotion?0:Math.sin(timeFor('wave')*7)*.07),hip+1.02,.055],wave);
  elbows[1]=blendPoint(elbows[1],[.47,hip+.68,.015],wave);
  const clapGap=reducedMotion?.055:.045+(1-Math.cos(timeFor('clap')*8))*.075;
  for(let i=0;i<2;i++){hands[i]=blendPoint(hands[i],[(i?1:-1)*clapGap,hip+.42,.39],clap);elbows[i]=blendPoint(elbows[i],[i?.36:-.36,hip+.3,.17],clap);}
  for(let i=0;i<2;i++){const sign=i?1:-1;hands[i]=blendPoint(hands[i],[sign*.49,hip+.44+(reducedMotion?0:Math.sin(cycle*4.2+sign)*.11),.1],dance);elbows[i]=blendPoint(elbows[i],[sign*.4,hip+.36,.02],dance);}
  const coffeeTime=timeFor('coffee'),sip=reducedMotion?0:smooth((coffeeTime-.7)/.65)*(1-smooth((coffeeTime-2.7)/.7));
  hands[1]=blendPoint(hands[1],[mix(.34,.21,sip),mix(hip+.4,head[1]-.17,sip),mix(.32,.4,sip)],coffee);
  elbows[1]=blendPoint(elbows[1],[.37,hip+.28+sinSafe(sip)*.1,.17],coffee);
  for(let i=0;i<2;i++){const sign=i?1:-1;hands[i]=blendPoint(hands[i],[sign*.46,hip+.19,.035],jump);elbows[i]=blendPoint(elbows[i],[sign*.38,hip+.36,0],jump);}
  const jumpTime=clamp((jumpClock-.26)/.8),jumpOffset=reducedMotion||jumpClock<.26||jumpClock>=1.06?0:Math.max(0,jump*Math.sin(jumpTime*Math.PI)*.48);
  const blinkPhase=((t+seed*.17)%4.6+4.6)%4.6;
  const blink=reducedMotion?1:blinkPhase>4.37?Math.max(.08,Math.abs(blinkPhase-4.485)/.115):1;
  const headPitch=reducedMotion?nod*.07:nod*(1-Math.cos(Math.min(timeFor('nod'),Math.PI*4/6.8)*6.8))*.12;
  return { sit,jumpOffset,bodyY,head,headPitch,headRoll:reducedMotion?0:Math.sin(t*1.5+seed)*.018*(1-walk)+sway*.25,bodyRoll:sway,hips,knees,feet,shoulders,elbows,hands,blink,breath,bounce,coffee,smile:1+clap*.12+wave*.08,cup:[hands[1][0]-.105,hands[1][1]+.045,hands[1][2]],cupTilt:-sip*.14 };
}
const sinSafe=value=>Math.sin(value*Math.PI/2);

/** Two shared sphere batches plus four small prop batches, independent of guest count.
 * 200 hard cap, 32 detailed guests, shared geometry, no per-avatar meshes/textures. */
export function createAvatarSystem(scene, { capacity = 200, detailedLimit = 32 } = {}) {
  capacity=Math.max(1,Math.min(200,Math.floor(Number(capacity)||200)));
  detailedLimit=Math.max(0,Math.min(32,capacity,Math.floor(Number(detailedLimit)||0)));
  const group=new THREE.Group();group.name='Original human cafe neighbors';scene.add(group);
  const sphere=new THREE.SphereGeometry(1,14,10),lowSphere=new THREE.SphereGeometry(1,6,5),ring=new THREE.TorusGeometry(1,.12,6,18),smile=new THREE.TorusGeometry(.047,.008,5,14,Math.PI),cup=new THREE.CylinderGeometry(.087,.07,.17,12),rim=new THREE.TorusGeometry(.08,.011,5,14);
  const geometries=[sphere,lowSphere,ring,smile,cup,rim],material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.83});
  const pools={},counts={};
  function define(name,geometry,max,shadow=true){const mesh=new THREE.InstancedMesh(geometry,material,max);mesh.name=name;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.count=0;mesh.castShadow=shadow;mesh.receiveShadow=false;mesh.frustumCulled=false;group.add(mesh);pools[name]=mesh;return mesh;}
  define('high avatar rounded anatomy',sphere,detailedLimit*64);define('low avatar human silhouette',lowSphere,capacity*40,false);
  define('avatar smile',smile,detailedLimit,false);define('avatar accessory bands and cup handles',ring,detailedLimit*4);define('avatar coffee cup',cup,detailedLimit);define('avatar coffee rim',rim,detailedLimit,false);
  const dummy=new THREE.Object3D(),root=new THREE.Object3D(),headFrame=new THREE.Object3D(),matrix=new THREE.Matrix4(),color=new THREE.Color(),up=new THREE.Vector3(0,1,0),direction=new THREE.Vector3();
  const states=new Map();let currentVisible=0,currentDetailed=0,lastElapsed=null,disposed=false,poolOverflows=0;
  function write(name,position,scale,tint,rotation=[0,0,0],parent=root.matrix){const mesh=pools[name],index=counts[name]||0;if(index>=mesh.instanceMatrix.count){poolOverflows++;return;}dummy.position.set(...position);dummy.scale.set(...scale);dummy.rotation.set(...rotation);dummy.updateMatrix();matrix.multiplyMatrices(parent,dummy.matrix);mesh.setMatrixAt(index,matrix);mesh.setColorAt(index,color.set(tint));counts[name]=index+1;}
  function segment(name,a,b,radius,tint,overlap=.42){dummy.position.set(...blendPoint(a,b,.5));direction.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);dummy.quaternion.setFromUnitVectors(up,direction.clone().normalize());dummy.scale.set(radius,direction.length()/2+radius*overlap,radius);dummy.updateMatrix();matrix.multiplyMatrices(root.matrix,dummy.matrix);const mesh=pools[name],index=counts[name]||0;if(index>=mesh.instanceMatrix.count){poolOverflows++;return;}mesh.setMatrixAt(index,matrix);mesh.setColorAt(index,color.set(tint));counts[name]=index+1;}
  function drawPreset(id,pose,high,name,outfit){
    const preset=getAvatarPreset(id),r=RIGS[id],skin=preset.skin,hair=preset.hairColor,coat=getAvatarOutfitColor(outfit)?.hex||preset.color,accent=preset.accent;
    const hip=pose.hips[0][1],y=pose.bodyY,ink='#302e35',cream='#f3e9d8',dark='#29303e';
    const isFit=id==='power-fit',isSchool=id==='school-day',isProfessor=id==='campus-professor',isGent=id==='classic-gentleman';
    const body=(p,s,c,rot)=>write(name,p,s,c,rot),link=(a,b,radius,c)=>segment(name,a,b,radius,c,.7);
    body([0,y,0],r.torso,coat,[0,0,pose.bodyRoll]);
    body([0,hip+.022,0],[r.torso[0]*.84,.122,r.torso[2]*.84],isSchool?dark:isFit?'#354149':dark);
    body([0,pose.head[1]-r.head[1]-.025,0],[r.head[0]*.3,.11,.09],skin);
    for(let i=0;i<2;i++){
      link(pose.hips[i],pose.knees[i],r.thigh,dark);link(pose.knees[i],pose.feet[i],r.calf,isSchool?'#424652':dark);
      body([pose.feet[i][0],pose.feet[i][1]-.025,pose.feet[i][2]+.065],r.shoe,isGent?'#342c2b':isSchool?'#593c36':cream);
      link(pose.shoulders[i],pose.elbows[i],r.arm,isFit?skin:coat);link(pose.elbows[i],pose.hands[i],r.forearm,isFit?skin:coat);
      body(pose.hands[i],[r.hand,r.hand*1.06,r.hand*.91],skin);
      if(isFit){body(blendPoint(pose.elbows[i],pose.hands[i],.76),[.114,.035,.111],accent);}
      else if(high)body(blendPoint(pose.elbows[i],pose.hands[i],.8),[r.forearm*1.06,.036,r.forearm*1.06],id==='twin-beat'?accent:cream);
    }
    if(id==='bold-city'){
      body([0,y-.245,.01],[.296,.055,.215],'#172534');body([0,y+.265,.035],[.18,.06,.12],'#172534');
      body([0,y,.222],[.015,.262,.014],accent);
      for(let i=0;i<2;i++){const sign=i?1:-1,foot=pose.feet[i];body([sign*.18,y-.105,.186],[.08,.035,.02],'#172534',[0,0,sign*.18]);body([foot[0],foot[1]+.045,foot[2]+.012],[.125,.07,.12],coat);if(high)body([foot[0],foot[1]-.01,foot[2]+.224],[.089,.025,.018],accent);}
    }else if(id==='twin-beat'){
      body([0,y+.24,.072],[.15,.055,.12],accent);body([0,y-.24,0],[.305,.06,.214],'#4f305e');
      for(let i=0;i<2;i++)body(blendPoint(pose.shoulders[i],pose.elbows[i],.5),[r.arm*1.06,.035,r.arm*1.06],accent);
      body([-.13,y+.07,.201],[.06,.045,.022],accent,[0,0,-.2]);
    }else if(isSchool){
      // Knee-length uniform skirt, opaque tights and loose cardigan. No sexual anatomy.
      const seated=pose.sit||0;
      body([0,hip-.105+seated*.09,seated*.13],[.277,.25-seated*.11,.206+seated*.125],dark);
      if(high)for(const x of [-.17,0,.17])body([x,hip-.12+seated*.08,.193+seated*.12],[.012,.17-seated*.07,.012],'#404958');
      body([0,y+.19,.166],[.143,.08,.07],cream);
      for(const sign of [-1,1])body([sign*.046,y+.17,.22],[.048,.031,.018],accent,[0,0,sign*.4]);
      body([0,y+.055,.199],[.012,.105,.012],'#c8af85');
      body([0,y-.015,-.22],[.208,.25,.123],accent);
      for(const sign of [-1,1])body([sign*.16,y+.06,.14],[.024,.235,.035],accent,[0,0,sign*-.12]);
    }else if(isFit){
      body([0,y+.24,.163],[.113,.09,.056],skin);
      for(const sign of [-1,1]){body([sign*.143,y+.09,.15],[.145,.17,.085],coat);body([sign*r.stance,hip-.08,.01],[.15,.145,.16],'#354149');}
      body([0,hip+.02,.15],[.2,.027,.03],accent);
      if(high)for(const foot of pose.feet)body([foot[0],foot[1]-.03,foot[2]+.23],[.1,.03,.018],accent);
    }else if(id==='tech-worker'){
      body([0,y+.25,-.08],[.235,.15,.16],'#334c65');body([0,y+.21,.11],[.14,.07,.11],'#d8ddd6');
      body([0,y,.198],[.011,.25,.013],accent);
      body([.32,hip-.03,.08],[.17,.22,.105],'#283f4e');body([.32,hip+.12,.185],[.12,.043,.018],accent);
      link([-.19,y+.23,.175],[.29,hip+.06,.19],.025,'#293840');
      if(high){body([-.12,y+.05,.19],[.045,.06,.018],accent);for(const sign of [-1,1])body([sign*.07,y+.17,.186],[.009,.09,.008],cream);}
    }else if(isProfessor){
      for(const sign of [-1,1])body([sign*.18,hip+.005,.004],[.15,.3,.207],coat,[0,0,sign*.06]);
      body([0,y+.12,.196],[.14,.22,.047],cream);
      for(const sign of [-1,1])body([sign*.095,y+.09,.225],[.056,.235,.034],accent,[0,0,sign*-.09]);
      body([.125,hip-.025,.22],[.052,.18,.035],accent,[0,0,.13]);
      body([-.38,hip-.06,-.015],[.138,.225,.115],'#554339');
      link([-.3,y+.18,-.03],[-.4,hip+.1,-.03],.022,'#554339');
    }else if(isGent){
      body([0,y+.12,.215],[.14,.235,.042],cream);
      for(const sign of [-1,1])body([sign*.117,y+.1,.212],[.072,.22,.044],coat,[0,0,sign*-.25]);
      body([0,y+.055,.267],[.033,.17,.018],accent);body([0,y+.22,.261],[.041,.043,.022],accent);
      body([.175,y+.14,.225],[.057,.052,.016],cream,[0,0,-.25]);
      if(high){for(const x of [-.086,.086])for(const yy of [-.065,-.155])body([x,y+yy,.229],[.016,.016,.009],accent);body([-.29,hip+.17,.02],[.012,.035,.06],accent);}
    }
    // Scale the whole face/hair assembly together so features stay on the surface.
    headFrame.position.set(...pose.head);headFrame.scale.set(.92,.94,.94);headFrame.rotation.set(pose.headPitch,0,pose.headRoll);headFrame.updateMatrix();
    const headMatrix=new THREE.Matrix4().multiplyMatrices(root.matrix,headFrame.matrix);
    const face=(p,s,c,rot)=>write(name,p,s,c,rot,headMatrix),hx=r.head[0],hy=r.head[1],hz=r.head[2];
    face([0,0,0],r.head,skin);
    // The same understated facial design for every complexion; no racial caricatures.
    for(const sign of [-1,1]){
      if(high)face([sign*hx*.96,-.025,-.005],[.039,.064,.043],skin);
      face([sign*hx*.40,.025,hz*.925],[.024,.031*pose.blink,.017],ink);
      if(high){face([sign*hx*.40,.096,hz*.885],[.041,.009,.01],hair,[0,0,sign*-.08]);face([sign*hx*.385,.035,hz*.969],[.005,.006*pose.blink,.005],cream);}
    }
    if(high){face([0,-.032,hz],[.026,.038,.031],skin);write('avatar smile',[0,-.08,hz*.96],[.9*pose.smile,.58*pose.smile,1],ink,[0,0,Math.PI],headMatrix);}
    else face([0,-.087,hz*.97],[.034,.01,.009],ink);
    const hairCap=(scale=[hx*1.025,hy*.61,hz*.94])=>face([0,hy*.45,-.066],scale,hair);
    if(id==='twin-beat'){
      hairCap();face([-.11,.205,.14],[.17,.09,.14],hair,[0,0,-.26]);
      for(const sign of [-1,1]){
        face([sign*.35,.055,-.08],[.105,.115,.115],accent);
        face([sign*.385,-.075,-.11],[.111,.26,.12],hair,[0,0,sign*-.22]);
        face([sign*.414,-.29,-.13],[.089,.135,.094],hair,[0,0,sign*.25]);
        face([sign*.31,.015,.01],[.065,.091,.085],accent);
      }
      if(high)write('avatar accessory bands and cup handles',[0,.09,-.014],[.315,.275,.23],accent,undefined,headMatrix);
    }else if(isSchool){
      hairCap();face([0,-.018,-.15],[.301,.292,.16],hair);
      for(const sign of [-1,1]){face([sign*.266,-.035,-.025],[.066,.23,.157],hair);face([sign*.165,.248,.073],[.093,.035,.105],accent,[0,0,sign*.25]);}
      face([-.08,.193,.172],[.19,.095,.107],hair,[0,0,-.12]);face([0,.299,.015],[.12,.027,.11],accent);
    }else if(isFit){
      face([0,.255,-.045],[.282,.105,.251],hair);face([-.08,.277,.12],[.17,.066,.112],hair);
    }else if(id==='tech-worker'){
      hairCap();face([-.12,.22,.125],[.182,.09,.133],hair,[0,0,-.35]);face([.12,.285,.04],[.115,.093,.145],hair,[0,0,.35]);
      face([-.235,.14,-.02],[.067,.17,.18],hair);
    }else if(isProfessor){
      hairCap([.33,.21,.278]);face([0,.282,-.237],[.147,.139,.145],hair);
      for(const sign of [-1,1])face([sign*.275,.05,-.06],[.064,.197,.18],hair);
      face([-.13,.21,.13],[.17,.067,.12],'#b1aaa0',[0,0,-.2]);
    }else if(isGent){
      hairCap([.326,.206,.28]);face([-.105,.24,.125],[.19,.07,.135],hair,[0,0,-.17]);
      for(const sign of [-1,1])face([sign*.285,.06,-.025],[.055,.16,.18],'#a29a8f');
    }
    if(id==='tech-worker'||isProfessor||isGent){
      const glasses=isGent?accent:isProfessor?'#65504a':'#263c48';
      for(const sign of [-1,1]){
        if(high)write('avatar accessory bands and cup handles',[sign*hx*.40,.026,hz+.008],[.085,isProfessor?.063:.057,.043],glasses,undefined,headMatrix);
        else {face([sign*hx*.40,.075,hz+.01],[.089,.014,.014],glasses);face([sign*hx*.40,-.026,hz+.01],[.089,.012,.014],glasses);}
      }
      face([0,.034,hz+.021],[.045,.01,.01],glasses);
    }
    if(pose.coffee>.01&&high){
      const scale=pose.coffee;write('avatar coffee cup',pose.cup,[scale,scale,scale],cream,[pose.cupTilt,0,0]);
      write('avatar coffee rim',[pose.cup[0],pose.cup[1]+Math.cos(pose.cupTilt)*.087*scale,pose.cup[2]+Math.sin(pose.cupTilt)*.087*scale],[scale,scale,scale],'#77513d',[Math.PI/2+pose.cupTilt,0,0]);
      write('avatar accessory bands and cup handles',[pose.cup[0]+.097*scale,pose.cup[1],pose.cup[2]],[.047*scale,.055*scale,.047*scale],cream);
    }
  }

  function update(participants,camera,elapsed,reducedMotion=false,quality='high'){
    if(disposed)return [];
    const time=Number.isFinite(elapsed)?elapsed:0,dt=lastElapsed===null?0:Math.max(0,Math.min(.1,time-lastElapsed));lastElapsed=time;
    const supplied=(Array.isArray(participants)?participants:[]).filter(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)).slice(0,capacity);
    const keep=new Set(supplied.map(p=>String(p.id)));for(const id of states.keys())if(!keep.has(id))states.delete(id);
    const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const visible=supplied.filter(p=>{const rig=getAvatarRig(p.avatar),halfHeight=(rig.hip+rig.headY+rig.crown+.48)/2;return frustum.intersectsSphere(new THREE.Sphere(new THREE.Vector3(p.x,halfHeight,p.z),Math.hypot(halfHeight,.68)));}).sort((a,b)=>Number(Boolean(b.isSelf))-Number(Boolean(a.isSelf))||(a.x-camera.position.x)**2+(a.z-camera.position.z)**2-(b.x-camera.position.x)**2-(b.z-camera.position.z)**2);
    poolOverflows=0;Object.keys(pools).forEach(name=>counts[name]=0);let detailed=0;const rendered=[];
    const detailCap=Math.min(detailedLimit,quality==='low'?8:quality==='medium'?20:detailedLimit);
    for(const p of visible){
      const high=detailed<detailCap,name=high?'high avatar rounded anatomy':'low avatar human silhouette';if(high)detailed++;
      const a=normalizeAvatar(p.avatar),shirt=AVATAR_COLORS[a.color],id=String(p.id),action=AVATAR_ACTIONS.includes(p.action)?p.action:'idle';
      let state=states.get(id);if(!state){state={walk:0,phase:Number(p.seed)||0,action,started:time,actionStarts:{[action]:time},weights:Object.fromEntries(AVATAR_ACTIONS.map(k=>[k,Number(k===action)]))};states.set(id,state);}
      if(state.action!==action){state.action=action;state.started=time;state.actionStarts[action]=time;}
      state.walk=reducedMotion?0:motionEase(state.walk,p.moving?1:0,dt,10);state.phase+=dt*8.6*(.3+.7*state.walk);
      for(const key of AVATAR_ACTIONS)state.weights[key]=reducedMotion?Number(key===action):motionEase(state.weights[key],Number(key===action),dt,13);
      const pose=sampleAvatarPose({...p,walkAmount:state.walk,gaitPhase:state.phase,actionTime:time-state.started,actionTimes:Object.fromEntries(Object.entries(state.actionStarts).map(([key,start])=>[key,time-start])),actionWeights:state.weights},time,reducedMotion);
      const rig=getAvatarRig(a);rendered.push({...p,labelHeight:pose.jumpOffset+pose.head[1]+(a.preset?rig.crown:.5)});
      root.position.set(p.x,pose.jumpOffset,p.z);root.rotation.set(0,Number.isFinite(p.rotation)?p.rotation:0,0);root.updateMatrix();
      if(a.preset){drawPreset(a.preset,pose,high,name,a.outfit);continue;}
      const body=(position,scale,tint,rotation)=>write(name,position,scale,tint,rotation);
      body([0,pose.bodyY,0],[.278,.32,.215],shirt,[0,0,pose.bodyRoll]);body([0,pose.hips[0][1]+.025,0],[.242,.135,.19],PANTS);
      body([0,pose.head[1]-.31,0],[.105,.115,.1],SKIN);
      for(let i=0;i<2;i++){
        segment(name,pose.hips[i],pose.knees[i],.112,PANTS);segment(name,pose.knees[i],pose.feet[i],.097,PANTS);
        body([pose.feet[i][0],pose.feet[i][1]-.025,pose.feet[i][2]+.065],[.123,.086,.177],'#f8f0de');
        segment(name,pose.shoulders[i],pose.elbows[i],.103,shirt);segment(name,pose.elbows[i],pose.hands[i],.079,shirt);
        body(pose.hands[i],[.08,.085,.073],SKIN);
      }
      headFrame.position.set(...pose.head);headFrame.scale.set(1,1,1);headFrame.rotation.set(pose.headPitch,0,pose.headRoll);headFrame.updateMatrix();const headMatrix=new THREE.Matrix4().multiplyMatrices(root.matrix,headFrame.matrix);
      const face=(position,scale,tint,rotation)=>write(name,position,scale,tint,rotation,headMatrix);
      face([0,0,0],[.335,.35,.302],SKIN);face([0,a.accessory==='cap'?.1:.125,-.07],[.345,a.accessory==='cap'?.205:.265,.273],HAIR);
      if(!high){
        for(const sign of [-1,1])face([sign*.112,.025,.282],[.03,.038,.019],INK);
        face([0,-.09,.292],[.039,.012,.012],INK);
        if(a.hair!=='short')for(const sign of [-1,1])face([sign*.285,a.hair==='bob'?-.026:.12,-.03],[.105,a.hair==='bob'?.265:.17,.2],HAIR);
        if(a.accessory==='cap'||a.accessory==='beanie'){face([0,.28,-.03],[.36,.14,.305],'#91a9b1');if(a.accessory==='cap')face([0,.218,.255],[.29,.028,.15],'#66818c');}
        if(a.accessory==='headphones')for(const sign of [-1,1])face([sign*.343,.007,0],[.075,.112,.108],'#52636a');
        continue;
      }
      body([0,pose.bodyY+.265,.025],[.145,.044,.135],'#f9efdd');body([.135,pose.bodyY+.08,.204],[.029,.032,.012],'#f9efdd');
      for(let i=0;i<2;i++){const sign=i?1:-1;body(blendPoint(pose.elbows[i],pose.hands[i],.79),[.083,.04,.082],'#f5e5cc');face([sign*.326,-.025,-.005],[.058,.085,.055],SKIN);face([sign*.338,-.025,.037],[.026,.047,.014],'#eab79d');
        face([sign*.112,.025,.282],[.029,.039*pose.blink,.019],INK);face([sign*.105,.037,.299],[.008,.009*pose.blink,.006],'#fff8ed');face([sign*.112,.107,.272],[.046,.012,.012],HAIR,[0,0,sign*-.1]);face([sign*.195,-.063,.248],[.055,.027,.012],'#eaa796');}
      face([0,-.032,.303],[.031,.034,.033],'#edbb9c');
      write('avatar smile',[0,-.075,.291],[pose.smile,pose.smile*.72,1],INK,[0,0,Math.PI],headMatrix);
      if(a.accessory==='cap'){face([-.1,.15,.16],[.15,.055,.135],HAIR,[0,0,-.15]);}else{face([-.108,.225,.145],[.19,.105,.151],HAIR,[0,0,-.26]);face([.135,.228,.13],[.115,.105,.153],HAIR,[0,0,.3]);}
      for(const sign of [-1,1]){const bob=a.hair==='bob',curly=a.hair==='curly';face([sign*.285,bob?-.026:.096,-.03],[bob?.105:curly?.11:.055,bob?.265:curly?.16:.135,.201],HAIR);if(curly)for(const y of(a.accessory==='cap'?[.1]:[.12,.27]))face([sign*.22,y,.09],[.13,.12,.135],HAIR);}
      const cap=a.accessory==='cap',beanie=a.accessory==='beanie',headphones=a.accessory==='headphones';
      if(cap||beanie){face([0,beanie?.255:.28,-.03],[.36,beanie?.17:.14,.305],beanie?'#e3bc85':'#91a9b1');if(cap)face([0,.218,.255],[.29,.028,.15],'#66818c');else face([0,.422,-.03],[.065,.065,.065],'#f5e7c9');}
      if(headphones){write('avatar accessory bands and cup handles',[0,.11,-.015],[.359,.295,.26],'#52636a',undefined,headMatrix);for(const sign of [-1,1])face([sign*.343,.007,0],[.075,.112,.108],'#52636a');}
      if(pose.coffee>.01){
        const scale=pose.coffee;write('avatar coffee cup',pose.cup,[scale,scale,scale],'#fff4df',[pose.cupTilt,0,0]);
        write('avatar coffee rim',[pose.cup[0],pose.cup[1]+Math.cos(pose.cupTilt)*.087*scale,pose.cup[2]+Math.sin(pose.cupTilt)*.087*scale],[scale,scale,scale],'#77513d',[Math.PI/2+pose.cupTilt,0,0]);
        write('avatar accessory bands and cup handles',[pose.cup[0]+.097*scale,pose.cup[1],pose.cup[2]],[.047*scale,.055*scale,.047*scale],'#fff4df');
      }
    }
    for(const [name,mesh]of Object.entries(pools)){mesh.count=counts[name]||0;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
    currentVisible=visible.length;currentDetailed=detailed;return rendered;
  }
  return {group,update,stats:()=>({capacity,detailedLimit,visible:currentVisible,detailed:currentDetailed,drawCalls:group.children.length,motionStates:states.size,poolOverflows,instances:Object.fromEntries(Object.entries(pools).map(([name,mesh])=>[name,mesh.count]))}),dispose(){if(disposed)return;disposed=true;scene.remove(group);states.clear();geometries.forEach(g=>g.dispose());material.dispose();for(const mesh of Object.values(pools))mesh.dispose();},setShadows(enabled){for(const [name,mesh]of Object.entries(pools))mesh.castShadow=Boolean(enabled)&&!name.startsWith('low')&&!name.includes('smile')&&!name.includes('rim');}};
}
