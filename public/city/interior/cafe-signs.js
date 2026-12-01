/** Original canvas artwork. Four active regional directory maps, no new texture slots. */
export const CAFE_SIGN_DESIGNS = Object.freeze({
  modern: Object.freeze({ name: '모던이라떼', tagline: '샷 추가, 폼 추가!', ink: '#151a17', paper: '#d9ff48' }),
  simple: Object.freeze({ name: '쉼플', tagline: '할 일? 일단 쉼.', ink: '#373b35', paper: '#fff6de' }),
  dabang: Object.freeze({ name: '그때그다방', tagline: '라떼는 말이야~', ink: '#702d39', paper: '#ffedba' }),
  study: Object.freeze({ name: '벼락치기', tagline: '번쩍! 집중 충전', ink: '#193449', paper: '#fff5d9' }),
});
const FONT = '"Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
function path(ctx, points, fill, stroke, width = 8) {
  ctx.beginPath(); points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y)); ctx.closePath();
  if(fill){ctx.fillStyle=fill;ctx.fill();} if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
}
function line(ctx, points, color, width=8) {
  ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function circle(ctx,x,y,r,fill,stroke,width=8){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}}
function cup(ctx, ink, paper) {
  ctx.strokeStyle=ink;ctx.lineWidth=13;ctx.beginPath();ctx.arc(207,188,29,-Math.PI/2,Math.PI/2);ctx.stroke();
  path(ctx,[[94,153],[205,153],[194,236],[114,236]],paper,ink,12);
  line(ctx,[[91,253],[212,253]],ink,12);
  // A tiny pair of eyes and an extravagantly smug espresso smile.
  circle(ctx,130,187,5,ink);circle(ctx,170,187,5,ink);
  ctx.beginPath();ctx.arc(150,193,18,0,Math.PI);ctx.strokeStyle=ink;ctx.lineWidth=7;ctx.stroke();
}
function title(ctx,text,x,y,size,color,maxWidth,shadow){
  ctx.font=`900 ${size}px ${FONT}`;ctx.textAlign='center';ctx.textBaseline='middle';
  // Measure to fit rather than browser-dependent horizontal text distortion.
  const width=ctx.measureText(text).width;if(width>maxWidth)ctx.font=`900 ${Math.floor(size*maxWidth/width)}px ${FONT}`;
  if(shadow){ctx.fillStyle=shadow;ctx.fillText(text,x+5,y+7);}
  ctx.fillStyle=color;ctx.fillText(text,x,y);
}
/** Draw one 1024×384 sign; theme is a key, or a concept with .theme/.id/.key. */
export function drawCafeSign(canvas, theme) {
  const key=typeof theme==='string'?theme:theme?.theme||theme?.id||theme?.key;
  const d=typeof theme==='object'&&theme?.name?theme:CAFE_SIGN_DESIGNS[key];if(!d)throw new RangeError(`Unknown cafe sign theme: ${key}`);
  canvas.width=1024;canvas.height=384;const ctx=canvas.getContext('2d');if(!ctx)return canvas;
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';ctx.fillStyle=d.paper;ctx.fillRect(0,0,1024,384);
  ctx.strokeStyle=d.ink;ctx.lineWidth=12;ctx.strokeRect(14,14,996,356);
  if(key==='modern'){
    // Offset black panel, lime type, angular speech bubble, espresso with attitude.
    ctx.fillStyle=d.ink;ctx.fillRect(279,38,707,222);
    path(ctx,[[284,260],[312,260],[284,289]],d.ink);
    circle(ctx,155,184,107,d.paper,d.ink,9);cup(ctx,d.ink,d.paper);
    path(ctx,[[119,109],[142,62],[154,99],[178,69],[165,121]],d.ink);
    title(ctx,d.name,633,149,137,d.paper,666);
    title(ctx,d.tagline,627,312,48,d.ink,650);
  }else if(key==='simple'){
    // Plenty of breathing room, one coral cushion, and a sleepy cup.
    circle(ctx,158,191,106,'#f1987f');cup(ctx,d.ink,d.paper);
    line(ctx,[[125,181],[135,181]],d.ink,8);line(ctx,[[165,181],[175,181]],d.ink,8);
    title(ctx,d.name,617,149,190,d.ink,625);
    line(ctx,[[366,257],[866,257]],'#ed987e',8);
    title(ctx,d.tagline,617,311,48,d.ink,650);
    line(ctx,[[859,83],[870,57]],'#ed987e',8);line(ctx,[[890,102],[917,94]],'#ed987e',8);
  }else if(key==='dabang'){
    // Original scalloped sun medallion and a classic diner-style cream plaque.
    const rays=[];for(let i=0;i<40;i++){const a=i*Math.PI/20;const r=i%2?99:114;rays.push([154+Math.cos(a)*r,188+Math.sin(a)*r]);}path(ctx,rays,d.ink);
    circle(ctx,154,188,86,d.paper);cup(ctx,d.ink,d.paper);
    line(ctx,[[120,118],[115,100],[126,86]],d.ink,7);line(ctx,[[161,117],[155,99],[166,85]],d.ink,7);
    ctx.strokeStyle=d.ink;ctx.lineWidth=3;ctx.strokeRect(26,26,972,332);
    title(ctx,d.name,631,147,136,d.ink,666,'#e6b579');
    ctx.fillStyle=d.ink;ctx.fillRect(312,249,642,84);
    title(ctx,d.tagline,633,291,47,d.paper,610);
  }else{
    // Notebook rules, an open book, and an unmistakable comic lightning bolt.
    for(let y=64;y<350;y+=47)line(ctx,[[34,y],[990,y]],'#d9ddd2',3);
    line(ctx,[[280,28],[280,355]],'#d18a68',5);
    path(ctx,[[65,175],[151,188],[237,175],[237,268],[151,283],[65,268]],d.paper,d.ink,10);
    line(ctx,[[151,190],[151,280]],d.ink,8);
    path(ctx,[[162,54],[105,174],[150,167],[128,230],[210,127],[165,137],[192,54]],'#efb72c',d.ink,8);
    title(ctx,d.name,636,148,158,d.ink,666,'#efb72c');
    ctx.fillStyle='#efb72c';ctx.fillRect(340,264,588,70);
    title(ctx,d.tagline,635,301,46,d.ink,570);
  }
  ctx.restore();return canvas;
}


/** North enclosed study building, deliberately separate from open 벼락치기.
 * 1536×160 artwork maps to a 12×1.25 fascia without stretching the lettering.
 * Flat vector paths only; one existing CanvasTexture, no network/image assets.
 */
export function drawStudyCafeSign(canvas, concept = null) {
  canvas.width=1536;canvas.height=160;const ctx=canvas.getContext('2d');if(!ctx)return canvas;
  const ink=concept?.ink||'#173f3b',paper=concept?.paper||'#fff4d7',gold='#edbb56';
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  ctx.fillStyle=ink;ctx.fillRect(0,0,1536,160);
  ctx.strokeStyle=gold;ctx.lineWidth=3;ctx.strokeRect(9,9,1518,142);
  // A hand-drawn open-book badge, with a small star for the moment of insight.
  circle(ctx,91,80,59,paper);
  path(ctx,[[46,62],[68,57],[91,66],[114,57],[136,62],[136,108],[114,103],[91,112],[68,103],[46,108]],paper,ink,5);
  line(ctx,[[91,68],[91,110]],ink,4);
  line(ctx,[[57,73],[76,73]],ink,3);line(ctx,[[57,85],[76,85]],ink,3);
  line(ctx,[[106,73],[125,73]],ink,3);line(ctx,[[106,85],[125,85]],ink,3);
  path(ctx,[[91,22],[96,33],[108,38],[96,43],[91,54],[86,43],[74,38],[86,33]],gold,ink,2);
  title(ctx,concept?.name||'STUDY CAFE',663,83,114,paper,960);
  line(ctx,[[1170,34],[1170,126]],gold,3);
  title(ctx,concept?.subtitle||'스터디 카페',1344,64,47,paper,300);
  title(ctx,concept?.tagline||'조용히, 함께 집중',1344,112,26,gold,300);
  ctx.restore();return canvas;
}
