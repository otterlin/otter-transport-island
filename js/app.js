import { attachPapercraftMode } from './papercraft-3d.js?v=20261228-3';
let THREE, OrbitControls;

const $=s=>document.querySelector(s), root=document.documentElement;
let data, scene, camera, renderer, controls, islandObjects=[], otterObjects=[], boatObjects=[],
    examView={tag:'全部',index:0}, examGame={open:false,index:0,correct:0,questions:[],answered:false},
    examTimer=null, photoOutfit='郵差', encounterIsland='island-01';
let anim={
  water:null, foamRings:[], clouds:[], birds:[], glowMats:[], lights:{},
  beaconBeam:null, nervePulses:[], reflexTrains:[], senseOrbs:[], hormoneCaps:[],
  balanceBeam:null, balancePans:[], bridgePulses:[], hoveredId:null
};

const KEY='otter-transport-progress',
      COMMENTS_KEY='otter-transport-comments-v1',
      PROFILE_KEY='otter-transport-visitor-v1',
      ALBUM_KEY='otter-transport-album-v1';
const visitor=JSON.parse(localStorage.getItem(PROFILE_KEY)||'{"gender":"不指定","hair":"蓬鬆短毛","clothes":"旅行背心","accessories":[]}');
const state=JSON.parse(localStorage.getItem(KEY)||'{"seen":[],"stars":0,"scores":{},"works":{},"theme":"sky","night":false,"reduce":false}');
const save=()=>localStorage.setItem(KEY,JSON.stringify(state));
const toast=t=>{let x=$('#toast');x.textContent=t;x.classList.add('show');setTimeout(()=>x.classList.remove('show'),1800)};

fetch('data/content.json?v=20261228-1')
  .then(r=>r.json())
  .then(d=>{data=d;init();})
  .catch(()=>{$('#scene').hidden=true;$('#fallback').hidden=false;$('#fallback').textContent='教材載入失敗，請用本機伺服器開啟 site 資料夾。'});

async function init(){
  root.dataset.theme=state.theme||'sky';
  $('#photoModal').hidden=true;
  $('#certificateModal').hidden=true;
  syncThemeButtons();
  syncDayButton();
  prepareDailyKey();
  buildList();
  updateProgress();
  initExam();
  initComments();
  renderCollection();
  renderAlbum();
  bind();
  try{
    let threeModule=await import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js');
    let controlsModule=await import('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js');
    THREE=threeModule;
    OrbitControls=controlsModule.OrbitControls;
    init3D();
  }catch(e){
    console.warn('WebGL init failed',e);
    $('#scene').hidden=true;
    $('#fallback').hidden=false;
    $('#fallback').textContent='目前瀏覽器未啟用 WebGL，請使用下方地點清單探索運輸作用島。';
  }
  applyCertificateGate();
}

function syncThemeButtons(){
  document.querySelectorAll('[data-theme-choice]').forEach(b=>b.classList.toggle('active',b.dataset.themeChoice===state.theme));
}
function syncDayButton(){
  const btn=$('#dayBtn');
  if(btn) btn.textContent=state.night?'🌙 夜晚':'☀️ 白天';
  const sc=$('#scene');
  if(sc) sc.dataset.sky=state.night?'night':'day';
}

function buildList(){
  let q=($('#search')?.value||'').trim().toLowerCase();
  $('#islandList').innerHTML=data.islands
    .filter(x=>(x.name+x.intro+x.points.join('')).toLowerCase().includes(q))
    .map(x=>`<button class="list-item" data-island="${x.id}"><small>第 ${x.order} 課｜${x.group}</small><strong>${x.name}</strong><span>${x.intro}</span><div class="mini-progress"><i style="width:${state.seen.includes(x.id)?'100':'0'}%"></i></div></button>`)
    .join('');
  document.querySelectorAll('[data-island]').forEach(b=>b.onclick=()=>openIsland(b.dataset.island));
}

function updateProgress(){
  let total=data?.islands.length||6;
  let n=state.seen.length, s=Math.min(5,state.stars||0), badges=state.examBadges||[];
  $('#progressText').textContent=`${n} / ${total}`;
  $('#progressBar').style.width=`${Math.min(100,n/total*100)}%`;
  $('#starTotal').textContent='★'.repeat(s)+'☆'.repeat(5-s);
  if($('#badgeTotal'))$('#badgeTotal').textContent=`🏅 會考勳章 ${badges.length} / 3 ${badges.length?'｜'+badges.map(b=>b.icon).join(''):''}`;
}

function taskStatus(){
  let finished=data.islands.filter(x=>{
    let work=state.works[x.id];
    return state.seen.includes(x.id)&&Array.isArray(work)&&work.length===x.worksheet.length&&work.every(v=>String(v).trim())&&state.scores[x.id]===x.quiz.length;
  }).length;
  return {finished,total:data.islands.length,complete:finished===data.islands.length};
}
function allTasksComplete(){return taskStatus().complete}

function applyCertificateGate(){
  let button=$('#certificateBtn'), print=$('#printCertificate'), status=$('#certificateStatus');
  if(!button||!print)return;
  let refresh=()=>{
    let s=taskStatus();
    print.disabled=!s.complete;
    print.textContent=s.complete?'列印證書':'完成任務後可列印';
    button.setAttribute('aria-label',s.complete?'證書（已完成，可列印）':`證書（已完成 ${s.finished} / ${s.total} 課）`);
    button.title=s.complete?'已完成全部課程任務，可列印證書':`完成 ${s.finished} / ${s.total} 課任務後才能列印`;
    if(status)status.textContent=s.complete?'所有課程任務已完成':`完成進度：${s.finished} / ${s.total} 課（每課需完成教材探索、學習單與測驗）`;
  };
  button.onclick=()=>{
    let s=taskStatus(); refresh();
    if(!s.complete){
      $('#certificateModal').hidden=true;
      toast(`還有 ${s.total-s.finished} 課任務未完成，完成教材、學習單與測驗後才能列印`);
      return;
    }
    $('#photoModal').hidden=true;
    $('#certificateDate').textContent=new Date().toLocaleDateString('zh-TW');
    $('#certificateModal').hidden=false;
  };
  print.onclick=()=>{
    if(!allTasksComplete()){
      $('#certificateModal').hidden=true; refresh();
      toast('請先完成所有課程任務後再列印證書');
      return;
    }
    window.print();
  };
  refresh();
}

function initExam(){
  let tags=['全部',...new Set(data.exam.map(q=>q.tag))];
  $('#examFilters').innerHTML=tags.map(t=>`<button data-exam-filter="${t}">${t}</button>`).join('');
  document.querySelectorAll('[data-exam-filter]').forEach(b=>b.onclick=()=>{examView={tag:b.dataset.examFilter,index:0};renderExam()});
  $('#teacherOpenGame').onclick=()=>{examGame.open=true;$('#examStartGame').disabled=false;$('#examGameState').textContent='老師已開啟遊戲，準備十題快答！';toast('老師已開啟會考快答遊戲')};
  $('#examStartGame').onclick=()=>{if(!examGame.open){toast('請先由老師開啟遊戲');return}examGame={open:true,index:0,correct:0,questions:data.exam.slice(0,10),answered:false};renderExamGame()};
  renderExam();
}

function renderExam(){
  let pool=examView.tag==='全部'?data.exam:data.exam.filter(q=>q.tag===examView.tag);
  let q=pool[examView.index%pool.length];
  $('#examGame').hidden=true; $('#examBody').hidden=false; $('#examFilters').hidden=false;
  document.querySelectorAll('[data-exam-filter]').forEach(b=>b.classList.toggle('active',b.dataset.examFilter===examView.tag));
  $('#examBody').innerHTML=`<div class="exam-card"><div class="exam-progress">題目 ${examView.index%pool.length+1} / ${pool.length}｜${q.tag}</div><h3>${q.q}</h3>${q.a.map((a,i)=>`<label class="exam-option"><input type="radio" name="exam-answer" value="${i}"> ${a}</label>`).join('')}<div class="exam-actions"><button id="examCheck">檢查答案</button><button id="examNext" hidden>下一題</button><span id="examResult" class="exam-result"></span></div><p id="examWhy" class="exam-source" hidden></p><p class="exam-source">${q.source}｜題目已改寫，非原題公開。</p></div>`;
  $('#examCheck').onclick=()=>{
    let pick=$('input[name=exam-answer]:checked'), result=$('#examResult'), why=$('#examWhy');
    if(!pick){result.textContent='請先選擇答案';return}
    if(+pick.value===q.ans){
      result.textContent='答對！獲得 1 顆星 ⭐';
      state.examStars=(state.examStars||0)+1; state.stars++; save(); updateProgress();
      toast('會考練習答對，星星 +1！');
    }else result.textContent='再想想看';
    why.textContent='解析：'+q.why; why.hidden=false; $('#examNext').hidden=false;
  };
  $('#examNext').onclick=()=>{examView.index++;renderExam()};
}

function finishExamGame(){
  clearInterval(examTimer);
  let score=examGame.correct, total=examGame.questions.length, pct=score/total,
      tier=pct>=.9?3:pct>=.8?2:pct>=.7?1:0, badges=state.examBadges||[], earned=0;
  for(let i=1;i<=tier;i++) if(!badges.some(b=>b.level===i)){badges.push({level:i,icon:i===3?'🥇':i===2?'🥈':'🥉',score:`${score}/${total}`,time:new Date().toISOString()});earned++}
  state.examBadges=badges; state.stars+=earned; save(); updateProgress();
  $('#examGame').innerHTML=`<div class="exam-game-finished"><h3>十題快答完成！</h3><p>答對 <strong>${score} / ${total}</strong> 題（${Math.round(pct*100)}%）</p><div class="exam-medals">${tier?'🏅'.repeat(tier):'☆'}</div><p>${earned?`獲得 ${earned} 枚新勳章！`:(tier?'本次達標，但勳章已領取。':'未達到 70%，再挑戰一次就能取得勳章。')}</p><button id="examReplay">再玩一次</button></div>`;
  $('#examReplay').onclick=()=>{examGame={open:true,index:0,correct:0,questions:data.exam.slice(0,10),answered:false};renderExamGame()};
  $('#examGameState').textContent=`本局完成：${score}/${total} 題，勳章門檻已結算`;
}

function renderExamGame(){
  clearInterval(examTimer);
  $('#examGame').hidden=false; $('#examBody').hidden=true; $('#examFilters').hidden=true;
  if(examGame.index>=examGame.questions.length){finishExamGame();return}
  let q=examGame.questions[examGame.index], seconds=12;
  $('#examGame').innerHTML=`<div class="exam-game-card"><div class="exam-game-top"><span>老師快答｜第 ${examGame.index+1} / ${examGame.questions.length} 題</span><span class="exam-timer">⏱ <b id="examTimer">${seconds}</b> 秒</span></div><div class="progress-bar"><i style="width:${examGame.index/examGame.questions.length*100}%"></i></div><h3>${q.q}</h3><div>${q.a.map((a,i)=>`<button class="exam-game-option" data-game-answer="${i}">${a}</button>`).join('')}</div><div id="examGameResult" class="exam-game-result"></div></div>`;
  let finishChoice=(choice)=>{
    if(examGame.answered)return; examGame.answered=true; clearInterval(examTimer);
    let correct=choice===q.ans; if(correct)examGame.correct++;
    document.querySelectorAll('[data-game-answer]').forEach(b=>{
      b.disabled=true;
      if(+b.dataset.gameAnswer===q.ans)b.classList.add('correct');
      else if(+b.dataset.gameAnswer===choice)b.classList.add('wrong');
    });
    $('#examGameResult').textContent=correct?'答對！':'答錯，再接再厲！';
    setTimeout(()=>{examGame.index++;examGame.answered=false;renderExamGame()},700);
  };
  document.querySelectorAll('[data-game-answer]').forEach(b=>b.onclick=()=>finishChoice(+b.dataset.gameAnswer));
  examTimer=setInterval(()=>{seconds--;$('#examTimer').textContent=seconds;if(seconds<=0)finishChoice(-1)},1000);
}

function prepareDailyKey(){let today=new Date().toISOString().slice(0,10);if(state.dailyKeyDate!==today){state.dailyKeyDate=today;state.dailyKeys=3;save()}if($('#keyBtn'))$('#keyBtn').textContent=`🗝️ 今日鑰匙 ${state.dailyKeys??3}`}
function renderCollection(){if(!data)return;$('#collectionList').innerHTML=data.islands.map(x=>`<div class="collection-card ${state.seen.includes(x.id)?'done':''}"><strong>${state.seen.includes(x.id)?'⭐':'🔒'} 第 ${x.order} 課｜${x.name}</strong><span>${state.seen.includes(x.id)?x.landmark:'探索島嶼後解鎖圖鑑'}</span></div>`).join('')}
function renderAlbum(){let list=JSON.parse(localStorage.getItem(ALBUM_KEY)||'[]');$('#albumList').innerHTML=list.length?list.map(p=>`<article class="album-item"><img src="${p.image}" alt="阿特與訪客水獺合照"><time>${new Date(p.time).toLocaleString('zh-TW')}</time></article>`).join(''):'<p>還沒有合照。先在群島中巧遇正在巡遊的水獺吧！</p>'}
function loadVisitor(){[['visitorGender','gender'],['visitorHair','hair'],['visitorClothes','clothes']].forEach(([id,k])=>{$('#'+id).value=visitor[k]});document.querySelectorAll('[data-visitor-accessory]').forEach(c=>c.checked=visitor.accessories.includes(c.value))}
function saveVisitor(){visitor.gender=$('#visitorGender').value;visitor.hair=$('#visitorHair').value;visitor.clothes=$('#visitorClothes').value;visitor.accessories=[...document.querySelectorAll('[data-visitor-accessory]:checked')].map(c=>c.value);localStorage.setItem(PROFILE_KEY,JSON.stringify(visitor));toast('訪客水獺造型已保存！')}

function drawPhotoOtter(ctx,cx,cy,scale,outfit='阿特',accessories=[]){
  let palette={阿特:{cloth:'#d16c3c',trim:'#f2b33d',border:'#513421'},郵差:{cloth:'#c95b3f',trim:'#f2b33d',border:'#873d32'},探險家:{cloth:'#2f765c',trim:'#e4b34d',border:'#245644'},科學家:{cloth:'#dce8f5',trim:'#7ba5d8',border:'#4b79bc'},夜行者:{cloth:'#1e2d54',trim:'#b8d8ff',border:'#15213f'}}[outfit]||{cloth:'#d16c3c',trim:'#f2b33d',border:'#513421'};
  ctx.save();ctx.translate(cx,cy);ctx.scale(scale,scale);ctx.lineJoin='round';
  ctx.fillStyle='#8f5a3d';ctx.beginPath();ctx.ellipse(57,18,30,13,-.45,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=palette.cloth;ctx.strokeStyle=palette.border;ctx.lineWidth=4;ctx.beginPath();ctx.roundRect(-39,-35,78,72,25);ctx.fill();ctx.stroke();
  ctx.fillStyle=palette.trim;ctx.fillRect(-37,18,74,12);
  ctx.fillStyle='#8f5a3d';ctx.beginPath();ctx.arc(-2,-51,38,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(-30,-82,11,0,Math.PI*2);ctx.arc(26,-82,11,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#d9a56b';ctx.beginPath();ctx.ellipse(-2,-40,17,12,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#172c42';ctx.beginPath();ctx.arc(-15,-57,3,0,Math.PI*2);ctx.arc(11,-57,3,0,Math.PI*2);ctx.arc(-2,-42,3,0,Math.PI*2);ctx.fill();
  if(outfit==='郵差'){ctx.fillStyle='#e77855';ctx.fillRect(-31,-92,58,10);ctx.fillRect(13,-101,14,19)}
  if(outfit==='探險家'){ctx.fillStyle='#d59a42';ctx.beginPath();ctx.arc(-2,-88,34,Math.PI,Math.PI*2);ctx.fill();ctx.fillRect(-38,-88,72,7)}
  if(outfit==='科學家'){ctx.strokeStyle=palette.border;ctx.lineWidth=4;ctx.beginPath();ctx.arc(-15,-57,10,0,Math.PI*2);ctx.arc(11,-57,10,0,Math.PI*2);ctx.moveTo(-5,-57);ctx.lineTo(1,-57);ctx.stroke()}
  if(outfit==='夜行者'){ctx.fillStyle='#b8d8ff';ctx.beginPath();ctx.arc(22,-78,4,0,Math.PI*2);ctx.fill()}
  ctx.font='25px sans-serif';ctx.textAlign='center';if(accessories.length)ctx.fillText(accessories[0],47,-2);
  ctx.restore();
}
function makePhotoCardLegacy(){let c=document.createElement('canvas');c.width=1000;c.height=600;let x=c.getContext('2d'),g=x.createLinearGradient(0,0,1000,600);g.addColorStop(0,'#75c4d9');g.addColorStop(1,'#f4d58b');x.fillStyle=g;x.fillRect(0,0,c.width,c.height);x.fillStyle='#16324b';x.textAlign='center';x.font='bold 32px sans-serif';x.fillText('阿特師的運輸作用島',500,70);drawPhotoOtter(x,330,335,1.12,'阿特');drawPhotoOtter(x,670,335,1.12,photoOutfit,visitor.accessories);x.font='28px sans-serif';x.fillText('阿特',330,465);x.fillText(`${visitor.gender}｜${visitor.hair}｜${visitor.clothes}`,670,465);x.font='38px sans-serif';x.fillText(visitor.accessories.join(' '),670,520);return c.toDataURL('image/png')}
async function makePhotoCard(){
  if(!window.html2canvas)return makePhotoCardLegacy();
  let shell=document.createElement('div');shell.className='photo-export';
  let title=document.createElement('h2');title.textContent='阿特師的運輸作用島';shell.append(title);
  let stage=$('#photoStage').cloneNode(true);stage.removeAttribute('id');shell.append(stage);
  let labels=document.createElement('div');labels.className='photo-labels';labels.innerHTML='<span>阿特</span><span>訪客水獺</span>';shell.append(labels);
  let details=document.createElement('div');details.className='photo-details';details.textContent=`${visitor.gender}｜${visitor.hair}｜${visitor.clothes}`;shell.append(details);
  let accessories=document.createElement('div');accessories.className='photo-accessories';accessories.textContent=visitor.accessories.join(' ');shell.append(accessories);
  document.body.append(shell);
  try{await new Promise(requestAnimationFrame);let canvas=await window.html2canvas(shell,{backgroundColor:null,scale:1,logging:false});return canvas.toDataURL('image/png')}
  finally{shell.remove()}
}

/* ==========================================================================
   3D DIORAMA ARCHIPELAGO — BIOLOGICAL COORDINATION REALISM EDITION
   ========================================================================== */
function seededRand(seed){let s=seed%2147483647;if(s<=0)s+=2147483646;return()=>{s=(s*16807)%2147483647;return(s-1)/2147483646}}
function stdMat(col,opts={}){return new THREE.MeshStandardMaterial({color:col,roughness:opts.roughness??.82,metalness:opts.metalness??.06,...opts})}
function meshOf(geo,mat,cast=true,recv=true){const m=new THREE.Mesh(geo,mat);m.castShadow=cast;m.receiveShadow=recv;return m}
function glowMat(col,emissive,intensity=.45){
  const m=new THREE.MeshStandardMaterial({color:col,emissive:emissive??col,emissiveIntensity:intensity,roughness:.22,metalness:.1});
  anim.glowMats.push({mat:m,dayInt:intensity,nightInt:Math.max(1.25,intensity*2.3)});
  return m;
}

function addPine(g,x,z,scale=1,seed=1){
  const r=seededRand(seed), tg=new THREE.Group(); tg.position.set(x,.72,z); tg.scale.setScalar(scale);
  const tr=meshOf(new THREE.CylinderGeometry(.08,.12,.7,6),stdMat(0x6d4a35)); tr.position.y=.35; tg.add(tr);
  [0x286b52,0x338262,0x439c74].forEach((c,k)=>{
    const cn=meshOf(new THREE.ConeGeometry(.52-k*.12,.76-k*.1,7),stdMat(c,{roughness:.9,flatShading:true}));
    cn.position.y=.78+k*.42; cn.rotation.y=r()*Math.PI; tg.add(cn);
  });
  g.add(tg);
}

function addLeafTree(g,x,z,scale=1,hue=0x4ca36a,seed=1){
  const r=seededRand(seed), tg=new THREE.Group(); tg.position.set(x,.72,z); tg.scale.setScalar(scale);
  const tr=meshOf(new THREE.CylinderGeometry(.09,.14,.78,6),stdMat(0x754f38)); tr.position.y=.38; tg.add(tr);
  [[0,1.02,0,.5],[.28,.88,.14,.36],[-.28,.9,-.12,.38],[.08,1.2,-.2,.33]].forEach(([ox,oy,oz,rad],k)=>{
    const pf=meshOf(new THREE.DodecahedronGeometry(rad,1),stdMat(k%2?hue:0x63b87a,{roughness:.92,flatShading:true}));
    pf.position.set(ox,oy,oz); tg.add(pf);
  });
  g.add(tg);
}

function addBoulder(g,x,y,z,s=.32,col=0x7f8c91,seed=1){
  const r=seededRand(seed);
  const m=meshOf(new THREE.DodecahedronGeometry(s,0),stdMat(col,{roughness:.95,flatShading:true}));
  m.position.set(x,y,z); m.scale.set(1+r()*.5,.65+r()*.35,1+r()*.45); m.rotation.set(r()*3,r()*3,r()*3);
  g.add(m);
}

function addFlowers(g,x,z,n=5,seed=1){
  const r=seededRand(seed), cols=[0xfde047,0xf9a8d4,0x93c5fd,0xfdba74,0xffffff];
  for(let k=0;k<n;k++){
    const f=meshOf(new THREE.SphereGeometry(.075,6,5),stdMat(cols[k%cols.length],{roughness:.7}),false,false);
    f.position.set(x+(r()-.5)*.75,.82,z+(r()-.5)*.75); g.add(f);
  }
}

function buildSculptedIslandBase(g,rad,pal,seed){
  const r=seededRand(seed*131+7);
  // 1. Shallow coral/sand shoal
  const shoal=meshOf(new THREE.CylinderGeometry(rad*1.25,rad*1.42,.22,26),new THREE.MeshStandardMaterial({color:0x67d8d0,transparent:true,opacity:.36,roughness:.35}),false,true);
  shoal.position.y=-.75; g.add(shoal);

  // 2. Animated seafoam ring
  const fMat=new THREE.MeshBasicMaterial({color:0xf0ffff,transparent:true,opacity:.55,side:THREE.DoubleSide});
  const foam=new THREE.Mesh(new THREE.RingGeometry(rad*1.04,rad*1.16,36),fMat);
  foam.rotation.x=-Math.PI/2; foam.position.y=-.58; g.add(foam);
  anim.foamRings.push({mesh:foam,mat:fMat,phase:seed*1.2});

  // 3. Organic faceted rocky cliff
  const cGeo=new THREE.CylinderGeometry(rad*.98,rad*.74,1.25,15,2);
  const cp=cGeo.attributes.position;
  for(let k=0;k<cp.count;k++){
    const vx=cp.getX(k), vy=cp.getY(k), vz=cp.getZ(k);
    if(Math.hypot(vx,vz)>.3){const j=1+(r()-.5)*.16*(vy<0?1.15:.75); cp.setX(k,vx*j); cp.setZ(k,vz*j);}
  }
  cGeo.computeVertexNormals();
  const cliff=meshOf(cGeo,stdMat(pal.cliff,{roughness:.94,flatShading:true}));
  cliff.position.y=-.25; g.add(cliff);

  // 4. Warm sandy beach collar
  const sGeo=new THREE.CylinderGeometry(rad*1.01,rad*1.05,.26,18);
  const sp=sGeo.attributes.position;
  for(let k=0;k<sp.count;k++){
    const vx=sp.getX(k), vz=sp.getZ(k);
    if(Math.hypot(vx,vz)>.3){const j=1+(r()-.5)*.08; sp.setX(k,vx*j); sp.setZ(k,vz*j);}
  }
  sGeo.computeVertexNormals();
  const sand=meshOf(sGeo,stdMat(pal.sand,{roughness:.92,flatShading:true}));
  sand.position.y=.42; g.add(sand);

  // 5. Lush gently domed grassy plateau
  const gGeo=new THREE.CylinderGeometry(rad*.92,rad*.97,.32,18,2);
  const gp=gGeo.attributes.position;
  for(let k=0;k<gp.count;k++){
    const vx=gp.getX(k), vy=gp.getY(k), vz=gp.getZ(k), dist=Math.hypot(vx,vz);
    if(vy>0.05){
      const dome=Math.max(0,(1-(dist/(rad*.95))**2))*.22;
      gp.setY(k,vy+dome+(r()-.5)*.04);
    }
    if(dist>.3){const j=1+(r()-.5)*.07; gp.setX(k,vx*j); gp.setZ(k,vz*j);}
  }
  gGeo.computeVertexNormals();
  const grass=meshOf(gGeo,stdMat(pal.grass,{roughness:.88,flatShading:true}));
  grass.position.y=.62; g.add(grass);

  // 6. Scattered coastal boulders
  for(let k=0;k<5;k++){
    const a=k*(Math.PI*2/5)+r()*.7;
    addBoulder(g,Math.cos(a)*rad*.92,.22,Math.sin(a)*rad*.92,.24+r()*.16,k%2?0x7c8a91:0x96897a,seed*10+k);
  }
}

function makeIslandLabel(order,text){
  let c=document.createElement('canvas'); c.width=820; c.height=164;
  let ctx=c.getContext('2d'); ctx.clearRect(0,0,c.width,c.height);
  // Frosted pill background
  ctx.fillStyle='rgba(15, 36, 58, 0.86)';
  ctx.strokeStyle='rgba(255, 255, 255, 0.72)';
  ctx.lineWidth=6;
  ctx.beginPath(); ctx.roundRect(40,26,740,112,56); ctx.fill(); ctx.stroke();
  // Golden lesson badge circle
  ctx.fillStyle='#f59e0b';
  ctx.beginPath(); ctx.arc(106,82,36,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#10243a';
  ctx.font='900 36px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(`0${order}`,106,84);
  // Island title
  ctx.fillStyle='#ffffff';
  ctx.font='800 46px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign='left';
  ctx.fillText(text,166,84);
  let tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace;
  let sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));
  sprite.scale.set(5.4,1.08,1);
  return sprite;
}

/* ---------- 6 True-to-Biology Landmarks for Coordination Archipelago ---------- */
function makeLandmark(i){
  let g=new THREE.Group();
  const winM=glowMat(0xfff1b8,0xffb74d,.35);

  if(i===0){
    // 01 植物的維管束：透明巨型莖塔＋上升藍色木質部水流＋雙向金色韌皮部養分流＋形成層環
    const glassStem=meshOf(new THREE.CylinderGeometry(1.18,1.3,3.2,16),new THREE.MeshStandardMaterial({color:0xbcf5d8,transparent:true,opacity:.36,roughness:.18,metalness:.1}),false,true);
    glassStem.position.y=1.6; g.add(glassStem);
    const cambium=meshOf(new THREE.TorusGeometry(.78,.06,8,24),glowMat(0x34d399,0x059669,.65),false,false);
    cambium.rotation.x=Math.PI/2; cambium.position.y=1.6; g.add(cambium);
    for(let k=0;k<4;k++){
      const a=k*Math.PI/2;
      const xy=meshOf(new THREE.CylinderGeometry(.14,.14,3.1,8),glowMat(0x38bdf8,0x0284c7,.45));
      xy.position.set(Math.cos(a)*.45,1.55,Math.sin(a)*.45); g.add(xy);
      const ph=meshOf(new THREE.CylinderGeometry(.13,.13,3.1,8),glowMat(0xfbbf24,0xd97706,.45));
      ph.position.set(Math.cos(a+.45)*.92,1.55,Math.sin(a+.45)*.92); g.add(ph);
    }
    // Animated rising water pearl & oscillating sugar orb
    const wp=meshOf(new THREE.SphereGeometry(.2,10,8),glowMat(0x7dd3fc,0x38bdf8,1.1),false,false);
    g.add(wp); anim.nervePulses.push({mesh:wp,axis:'y',start:.2,end:3.1,x:.45,z:0,speed:.65});
    const sp=meshOf(new THREE.SphereGeometry(.2,10,8),glowMat(0xfde047,0xf59e0b,1.1),false,false);
    g.add(sp); anim.nervePulses.push({mesh:sp,axis:'y_pingpong',start:.3,end:3.0,x:-.92,z:0,speed:.85});
    const capLeaf=meshOf(new THREE.ConeGeometry(1.45,.75,7),stdMat(0x2d8a5e,{roughness:.8,flatShading:true}));
    capLeaf.position.y=3.5; g.add(capLeaf);
    return g;
  }

  if(i===1){
    // 02 水分的運輸：根毛水車站＋噴霧高塔＋上升水滴流向頂端葉片
    const base=meshOf(new THREE.CylinderGeometry(1.05,1.2,.6,12),stdMat(0x8d6346)); base.position.y=.3; g.add(base);
    for(let r=0;r<6;r++){
      const a=r*Math.PI/3;
      const hair=meshOf(new THREE.CylinderGeometry(.04,.1,1.0,6),stdMat(0xd4b08c));
      hair.rotation.z=Math.PI/2.4; hair.rotation.y=a; hair.position.set(Math.cos(a)*1.3,.22,Math.sin(a)*1.3); g.add(hair);
    }
    const tower=meshOf(new THREE.CylinderGeometry(.42,.58,2.6,12),glowMat(0x38bdf8,0x0284c7,.42)); tower.position.y=1.8; g.add(tower);
    const leaf=meshOf(new THREE.SphereGeometry(1.05,12,8),stdMat(0x3aa362,{roughness:.82})); leaf.scale.set(1.3,.28,.85); leaf.position.set(0,3.25,0); g.add(leaf);
    // Sparkling rising mist droplets
    for(let k=0;k<3;k++){
      const drop=meshOf(new THREE.SphereGeometry(.17,8,6),glowMat(0xbae6fd,0x38bdf8,1.0),false,false);
      g.add(drop); anim.nervePulses.push({mesh:drop,axis:'y',start:.6,end:3.4,x:Math.cos(k*2.1)*.52,z:Math.sin(k*2.1)*.52,speed:.55+k*.12});
    }
    return g;
  }

  if(i===2){
    // 03 養分的運輸：分岔糖果快遞拱橋＋雙向奔馳金色養分包裹
    const p1=meshOf(new THREE.BoxGeometry(.48,2.5,.48),stdMat(0xd99b38)); p1.position.set(-.85,1.25,0); g.add(p1);
    const p2=meshOf(new THREE.BoxGeometry(.48,2.5,.48),stdMat(0xd99b38)); p2.position.set(.85,1.25,0); g.add(p2);
    const arch=meshOf(new THREE.TorusGeometry(.95,.18,8,20,Math.PI),stdMat(0xf5b942,{roughness:.5})); arch.position.set(0,2.2,0); g.add(arch);
    const track=meshOf(new THREE.TorusGeometry(1.3,.07,8,28),glowMat(0xfde047,0xd97706,.5),false,false); track.rotation.x=Math.PI/2; track.position.y=.28; g.add(track);
    for(let k=0;k<2;k++){
      const pkg=meshOf(new THREE.BoxGeometry(.32,.26,.32),glowMat(0xfef08a,0xf59e0b,.95),false,false);
      g.add(pkg); anim.reflexTrains.push({mesh:pkg,rad:1.3,speed:1.4,dir:k?1:-1,y:.42});
    }
    return g;
  }

  if(i===3){
    // 04 木材與環狀剝皮：年輪鐘塔（淺春材＋深秋材同心環）＋環狀剝皮實證樹
    const trunk=meshOf(new THREE.CylinderGeometry(.92,1.08,2.7,14),stdMat(0x7c5234,{roughness:.9})); trunk.position.y=1.35; g.add(trunk);
    // Cutaway peeled bark band revealing golden wood inside
    const peel=meshOf(new THREE.CylinderGeometry(.82,.82,.42,14),stdMat(0xf3d49b,{roughness:.75})); peel.position.y=1.2; g.add(peel);
    // Top concentric annual rings (springwood light + autumnwood dark)
    [.84,.66,.48,.3].forEach((r,k)=>{
      const ring=meshOf(new THREE.TorusGeometry(r,.06,8,24),stdMat(k%2?0x5c3a21:0xe6be82));
      ring.rotation.x=Math.PI/2; ring.position.y=2.72; g.add(ring);
    });
    // Rotating clock hand symbolizing annual seasons
    const hand=meshOf(new THREE.BoxGeometry(.68,.06,.06),glowMat(0xfef08a,0xf59e0b,.8),false,false);
    hand.position.set(.24,2.82,0);
    const dial=new THREE.Group(); dial.position.y=2.82; dial.add(hand); g.add(dial);
    anim.beaconBeam=dial;
    return g;
  }

  if(i===4){
    // 05 心血管系統的組成：四腔脈動心臟車站（左紅充氧＋右藍缺氧＋動態跳動！）
    const heartGrp=new THREE.Group(); heartGrp.position.y=1.75;
    const leftH=meshOf(new THREE.SphereGeometry(.82,16,12),glowMat(0xe11d48,0xbe123c,.45)); leftH.position.set(-.45,.32,0); heartGrp.add(leftH);
    const rightH=meshOf(new THREE.SphereGeometry(.82,16,12),glowMat(0x2563eb,0x1d4ed8,.45)); rightH.position.set(.45,.32,0); heartGrp.add(rightH);
    const tip=meshOf(new THREE.ConeGeometry(1.12,1.55,12),glowMat(0xe11d48,0xbe123c,.35)); tip.rotation.z=Math.PI; tip.position.y=-.58; heartGrp.add(tip);
    const aorta=meshOf(new THREE.TorusGeometry(.5,.14,8,16,Math.PI),stdMat(0xf43f5e)); aorta.position.set(-.15,1.05,0); heartGrp.add(aorta);
    g.add(heartGrp);
    anim.balanceBeam=heartGrp; // Gently pulse scale in animate()
    const baseSt=meshOf(new THREE.BoxGeometry(1.6,.45,1.1),stdMat(0xf8efe0)); baseSt.position.y=.22; g.add(baseSt);
    return g;
  }

  if(i===5){
    // 06 心血管系統的循環：紅藍雙環循環摩天輪（外圈體循環＋內圈肺循環＋奔流紅血球！）
    const post=meshOf(new THREE.CylinderGeometry(.18,.28,2.2,8),stdMat(0x475569,{metalness:.4})); post.position.y=1.1; g.add(post);
    const sysLoop=meshOf(new THREE.TorusGeometry(1.45,.11,10,32),glowMat(0xf43f5e,0xe11d48,.5),false,false);
    sysLoop.position.y=2.1; g.add(sysLoop);
    const pulLoop=meshOf(new THREE.TorusGeometry(.85,.1,10,28),glowMat(0x38bdf8,0x0284c7,.5),false,false);
    pulLoop.position.y=2.1; g.add(pulLoop);
    const rbc1=meshOf(new THREE.SphereGeometry(.2,10,8),glowMat(0xfda4af,0xf43f5e,1.1),false,false);
    const rbc2=meshOf(new THREE.SphereGeometry(.18,10,8),glowMat(0x7dd3fc,0x38bdf8,1.1),false,false);
    g.add(rbc1,rbc2);
    anim.senseOrbs.push({mesh:rbc1,mode:'vertical',rad:1.45,cy:2.1,speed:1.3,ang:0},{mesh:rbc2,mode:'vertical',rad:.85,cy:2.1,speed:-1.9,ang:1.5});
    return g;
  }

  // 07 淋巴系統：發光淋巴結守望塔＋三道免疫防線旋轉護盾
  const tower=meshOf(new THREE.CylinderGeometry(.62,.85,2.5,10),stdMat(0xe2f5ee,{roughness:.65})); tower.position.y=1.25; g.add(tower);
  const node=meshOf(new THREE.SphereGeometry(.62,14,10),glowMat(0x34d399,0x059669,.65)); node.position.y=2.8; g.add(node);
  [0x38bdf8,0xfbbf24,0xc084fc].forEach((sc,k)=>{
    const shield=meshOf(new THREE.OctahedronGeometry(.26,0),glowMat(sc,sc,.8),false,false);
    g.add(shield);
    anim.hormoneCaps.push({mesh:shield,ang:k*(Math.PI*2/3),rad:1.45,y:2.1+k*.25});
  });
  return g;
}

function applyDayNightLighting(){
  syncDayButton();
  if(!scene||!anim.lights.sun)return;
  const {hemi,sun,rim}=anim.lights;
  if(state.night){
    hemi.color.setHex(0x365588); hemi.groundColor.setHex(0x0d1b2a); hemi.intensity=.9;
    sun.color.setHex(0x93c5fd); sun.intensity=1.15; sun.position.set(8,18,-10);
    rim.color.setHex(0x38bdf8); rim.intensity=.7;
    if(scene.fog) scene.fog.color.setHex(0x0e2038);
    if(anim.water) anim.water.mesh.material.color.setHex(0x12344f);
    anim.glowMats.forEach(o=>{o.mat.emissiveIntensity=o.nightInt});
  }else{
    hemi.color.setHex(0xeef9ff); hemi.groundColor.setHex(0x2f687a); hemi.intensity=1.4;
    sun.color.setHex(0xfff6e0); sun.intensity=2.3; sun.position.set(-11,22,13);
    rim.color.setHex(0x7dd3fc); rim.intensity=.55;
    if(scene.fog) scene.fog.color.setHex(0x9cd8eb);
    if(anim.water) anim.water.mesh.material.color.setHex(0x2d8fa8);
    anim.glowMats.forEach(o=>{o.mat.emissiveIntensity=o.dayInt});
  }
}

function init3D(){
  scene=new THREE.Scene();
  scene.fog=new THREE.FogExp2(0x9cd8eb,0.013);
  const host=$('#scene');
  camera=new THREE.PerspectiveCamera(40,host.clientWidth/host.clientHeight,.1,150);
  camera.position.set(0,19.5,25.5);

  renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.setSize(host.clientWidth,host.clientHeight);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);

  controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true; controls.dampingFactor=.06;
  controls.minDistance=12; controls.maxDistance=42;
  controls.maxPolarAngle=Math.PI/2.15;

  const hemi=new THREE.HemisphereLight(0xeef9ff,0x2f687a,1.4); scene.add(hemi);
  const sun=new THREE.DirectionalLight(0xfff6e0,2.3); sun.position.set(-11,22,13);
  sun.castShadow=true; sun.shadow.mapSize.set(2048,2048);
  const sd=18; sun.shadow.camera.left=-sd; sun.shadow.camera.right=sd; sun.shadow.camera.top=sd; sun.shadow.camera.bottom=-sd;
  sun.shadow.bias=-0.0005; scene.add(sun);
  const rim=new THREE.DirectionalLight(0x7dd3fc,.55); rim.position.set(14,8,-12); scene.add(rim);
  anim.lights={hemi,sun,rim};

  // Animated shimmering ocean disc + deep seabed
  const oGeo=new THREE.CircleGeometry(34,64); oGeo.rotateX(-Math.PI/2);
  const baseY=[]; const op=oGeo.attributes.position;
  for(let k=0;k<op.count;k++) baseY.push(op.getY(k));
  const ocean=new THREE.Mesh(oGeo,new THREE.MeshStandardMaterial({color:0x2d8fa8,roughness:.2,metalness:.18,flatShading:true}));
  ocean.position.y=-.75; ocean.receiveShadow=true; scene.add(ocean);
  anim.water={mesh:ocean,baseY};
  const deep=new THREE.Mesh(new THREE.CircleGeometry(35,48),new THREE.MeshBasicMaterial({color:0x123e54}));
  deep.rotation.x=-Math.PI/2; deep.position.y=-1.2; scene.add(deep);

  // Floating sculpted clouds
  const cMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.95,transparent:true,opacity:.88});
  for(let c=0;c<7;c++){
    const cg=new THREE.Group(), ang=c*(Math.PI*2/7)+.3, rad=16+(c%3)*2.5, h=7.2+(c%2)*1.5;
    [[0,0,0,1.05],[.9,-.1,.2,.78],[-.85,-.08,-.15,.82],[.2,.38,-.15,.65]].forEach(([x,y,z,s])=>{
      const p=new THREE.Mesh(new THREE.DodecahedronGeometry(s,1),cMat); p.position.set(x,y,z); p.scale.set(1.25,.75,1); cg.add(p);
    });
    cg.position.set(Math.cos(ang)*rad,h,Math.sin(ang)*rad); scene.add(cg);
    anim.clouds.push({group:cg,ang,rad,h,speed:0.012+(c%3)*0.004});
  }

  // Soaring seabirds
  for(let b=0;b<4;b++){
    const bg=new THREE.Group();
    const lw=meshOf(new THREE.BoxGeometry(.42,.04,.14),stdMat(0xffffff),false,false); lw.position.x=-.21;
    const rw=meshOf(new THREE.BoxGeometry(.42,.04,.14),stdMat(0xffffff),false,false); rw.position.x=.21;
    bg.add(lw,rw); scene.add(bg);
    anim.birds.push({group:bg,lw,rw,ang:b*1.6,rad:8.5+(b%2)*3.5,h:6.2+b*.45,speed:.22+b*.04});
  }

  data.islands.forEach((x,i)=>addIsland(x,i));
  addNeuralBridges();
  addOtterAndBoat();
  applyDayNightLighting();

  host.addEventListener('pointerdown',scenePointer);
  host.addEventListener('pointermove',sceneHover);
  window.addEventListener('resize',resize);
  attachPapercraftMode({THREE,scene,renderer,islandGroups:islandObjects,waterMesh:anim.water,lights:anim.lights,sceneWrapSelector:'.scene-wrap',toolbarSelector:'.toolbar',insertBeforeSelector:'#resetBtn',buttonClass:'',onToast:toast});
  animate();
}

function addIsland(x,i){
  // Symmetrical 1 Center + 5 Outer Pentagon!
  const outerCount=Math.max(1,data.islands.length-1);
  const a=(i-1)/outerCount*Math.PI*2 - Math.PI/2;
  const radius=i===0?0:10.2;
  const pos=new THREE.Vector3(i===0?0:Math.cos(a)*radius, 0, i===0?0:Math.sin(a)*radius);
  const g=new THREE.Group(); g.position.copy(pos);

  const palettes=[
    {grass:0x60b074,sand:0xf1d69c,cliff:0x8a725e}, // 01 Stimulus Port
    {grass:0x58a997,sand:0xe8d4a0,cliff:0x667c8c}, // 02 Neuron Station
    {grass:0x7ab46a,sand:0xecd196,cliff:0x8e725c}, // 03 Reflex Express
    {grass:0x699e9b,sand:0xead6a6,cliff:0x767488}, // 04 5-Senses Tower
    {grass:0x82b36b,sand:0xf0d29c,cliff:0x946b68}, // 05 Hormone City
    {grass:0x4db08c,sand:0xebd6a2,cliff:0x617d85}  // 06 Homeostasis Bay
  ];
  const rad=i===0?3.5:2.95;
  buildSculptedIslandBase(g,rad,palettes[i%palettes.length],i+1);

  const lm=makeLandmark(i); lm.position.y=.78; g.add(lm);
  // Natural trees & flower tufts around perimeter
  addLeafTree(g,-rad*.62,rad*.48,.85,0x4ea36b,i*11+1);
  addPine(g,rad*.64,-rad*.46,.82,i*11+2);
  addFlowers(g,-rad*.35,-rad*.62,5,i*11+3);

  const label=makeIslandLabel(x.order,x.name);
  label.position.y=i===0?5.5:4.75;
  g.add(label);
  g.userData.id=x.id;
  g.traverse(o=>{if(!o.userData.kind)o.userData.id=x.id});
  scene.add(g);
  islandObjects.push(g);
}

/* ---------- Arched Wooden Bridges with Animated Signal Pulses ---------- */
function addNeuralBridges(){
  const plankM=stdMat(0xc8925b,{roughness:.88});
  const postM=stdMat(0x784d30,{roughness:.9});
  const lampM=glowMat(0xffe082,0xf59e0b,.55);
  const pulseColors=[0x38bdf8,0xfb7185,0xfde047,0xe879f9,0x34d399];

  for(let i=1;i<islandObjects.length;i++){
    const target=islandObjects[i].position;
    const dist=Math.hypot(target.x,target.z), ang=Math.atan2(target.x,target.z);
    const bg=new THREE.Group(); bg.rotation.y=ang;
    const start=3.25, end=dist-2.75, span=end-start, steps=9;
    for(let s=0;s<=steps;s++){
      const u=s/steps, pz=start+u*span, archY=.25+Math.sin(u*Math.PI)*.42;
      const plank=meshOf(new THREE.BoxGeometry(.82,.1,.32),plankM);
      plank.position.set(0,archY,pz); plank.rotation.x=-Math.cos(u*Math.PI)*.18; bg.add(plank);
      if(s===0||s===steps||s===Math.floor(steps/2)){
        [-.38,.38].forEach(rx=>{
          const post=meshOf(new THREE.CylinderGeometry(.045,.055,.6,6),postM);
          post.position.set(rx,archY+.28,pz); bg.add(post);
          if(s===0||s===steps){
            const bulb=meshOf(new THREE.SphereGeometry(.09,7,6),lampM,false,false);
            bulb.position.set(rx,archY+.62,pz); bg.add(bulb);
          }
        });
      }
    }
    const pOrb=meshOf(new THREE.SphereGeometry(.15,8,6),glowMat(pulseColors[(i-1)%pulseColors.length],pulseColors[(i-1)%pulseColors.length],1.0),false,false);
    bg.add(pOrb);
    anim.bridgePulses.push({mesh:pOrb,start,span,phase:i*.7});
    scene.add(bg);
  }
}

/* ---------- Cute Detailed 3D Otter Captain Sailing in Wooden Exploration Boat ---------- */
function addOtterAndBoat(){
  const path=islandObjects.slice(1).map(o=>{
    const v=o.position.clone().normalize().multiplyScalar(6.5);
    return new THREE.Vector3(v.x,-.3,v.z);
  });
  const vessel=new THREE.Group();
  // Wooden sailboat hull + prow + mast + billowing sail
  const hull=meshOf(new THREE.BoxGeometry(1.15,.32,1.95),stdMat(0x8e5332,{roughness:.85})); hull.position.y=.1; vessel.add(hull);
  const bow=meshOf(new THREE.ConeGeometry(.62,.75,4),stdMat(0x8e5332)); bow.rotation.x=Math.PI/2; bow.position.set(0,.12,1.3); vessel.add(bow);
  const mast=meshOf(new THREE.CylinderGeometry(.04,.05,1.8,6),stdMat(0x5c3824)); mast.position.set(0,.98,-.2); vessel.add(mast);
  const sail=meshOf(new THREE.ConeGeometry(.75,1.35,3),stdMat(0xfffbeb,{roughness:.8})); sail.position.set(.05,1.12,.15); sail.scale.set(.16,1,1); vessel.add(sail);
  const pennant=meshOf(new THREE.BoxGeometry(.05,.18,.38),stdMat(0xe46a5e)); pennant.position.set(0,1.82,-.38); vessel.add(pennant);

  // Cute 3D Otter Captain standing on bow!
  const otter=new THREE.Group();
  const fur=stdMat(0x8f5a3d), belly=stdMat(0xd9a56b);
  const body=meshOf(new THREE.SphereGeometry(.38,12,10),fur); body.scale.set(1.05,.95,.85); body.position.y=.48; otter.add(body);
  const head=meshOf(new THREE.SphereGeometry(.32,12,10),fur); head.position.y=.94; otter.add(head);
  const tummy=meshOf(new THREE.SphereGeometry(.22,10,8),belly); tummy.position.set(0,.5,.26); tummy.scale.set(1,.9,.4); otter.add(tummy);
  [-.2,.2].forEach(ex=>{const ear=meshOf(new THREE.SphereGeometry(.09,8,6),fur); ear.position.set(ex,1.16,0); otter.add(ear);});
  otter.position.set(0,.12,.45);
  vessel.add(otter);

  vessel.userData={kind:'otter',islandId:data.islands[0].id,tour:true,path};
  vessel.traverse(o=>{o.userData.kind='otter'});
  scene.add(vessel);
  otterObjects.push(vessel);
  boatObjects.push(vessel);
}

function sceneHover(e){
  if(!renderer||!camera)return;
  const rect=renderer.domElement.getBoundingClientRect();
  const mouse=new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);
  const ray=new THREE.Raycaster(); ray.setFromCamera(mouse,camera);
  const oHit=ray.intersectObjects(otterObjects,true)[0];
  const iHit=ray.intersectObjects(islandObjects,true)[0];
  if(oHit){anim.hoveredId=null;renderer.domElement.style.cursor='pointer';return}
  if(iHit){
    let obj=iHit.object; while(obj.parent&&!obj.userData.id)obj=obj.parent;
    anim.hoveredId=obj.userData.id||null;
    renderer.domElement.style.cursor='pointer';
  }else{anim.hoveredId=null;renderer.domElement.style.cursor='grab'}
}

function scenePointer(e){
  if(!renderer||!camera)return;
  let rect=renderer.domElement.getBoundingClientRect(),
      mouse=new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),
      ray=new THREE.Raycaster();
  ray.setFromCamera(mouse,camera);
  let hit=ray.intersectObjects(otterObjects,true)[0];
  if(hit){
    let o=hit.object; while(o.parent&&!o.userData.tour)o=o.parent;
    encounterIsland=o.userData.islandId||data.islands[0].id;
    openPhoto(encounterIsland); return;
  }
  let islandHit=ray.intersectObjects(islandObjects,true)[0];
  if(islandHit){
    let island=islandHit.object; while(island.parent&&!island.userData.id)island=island.parent;
    if(island.userData.id)openIsland(island.userData.id);
  }
}

function openPhoto(id){let x=data.islands.find(y=>y.id===id);$('#photoPlace').textContent=`你在「${x?.name||'運輸作用島'}」巧遇阿特了！設計另一隻水獺一起拍照。`;$('#photoModal').hidden=false;loadVisitor();setOutfit(photoOutfit)}
function setOutfit(name){photoOutfit=name;document.querySelectorAll('[data-outfit]').forEach(b=>b.classList.toggle('active',b.dataset.outfit===name));let partner=$('#photoPartner');partner.dataset.outfit=name;partner.setAttribute('aria-label',`訪客水獺，${name}造型`);$('#characterAccessory').textContent=name==='探險家'?'🧭':name==='科學家'?'🔬':name==='夜行者'?'🌙':'📦'}
function initComments(){renderComments();$('#commentForm').onsubmit=e=>{e.preventDefault();let name=$('#commentName').value.trim(),text=$('#commentText').value.trim();if(!name||!text)return;let list=JSON.parse(localStorage.getItem(COMMENTS_KEY)||'[]');list.unshift({id:Date.now(),name:name.slice(0,20),text:text.slice(0,200),time:new Date().toISOString()});localStorage.setItem(COMMENTS_KEY,JSON.stringify(list));e.target.reset();renderComments();toast('留言已儲存在本機！')}}
function renderComments(){let list=JSON.parse(localStorage.getItem(COMMENTS_KEY)||'[]');$('#commentList').innerHTML=list.length?list.map(c=>`<article class="comment-item"><strong>${escapeHTML(c.name)}</strong><time>${new Date(c.time).toLocaleString('zh-TW')}</time><p>${escapeHTML(c.text)}</p><button data-delete-comment="${c.id}">刪除這則留言</button></article>`).join(''):'<p>目前還沒有留言，來當第一位探險家吧！</p>';document.querySelectorAll('[data-delete-comment]').forEach(b=>b.onclick=()=>{let next=list.filter(c=>String(c.id)!==b.dataset.deleteComment);localStorage.setItem(COMMENTS_KEY,JSON.stringify(next));renderComments()})}
function escapeHTML(s){return s.replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}

function animate(){
  requestAnimationFrame(animate);
  let t=performance.now()*.001;
  if(!state.reduce){
    // Gentle buoyancy + hover highlight
    islandObjects.forEach((o,i)=>{
      const lift=anim.hoveredId===o.userData.id?.32:0;
      const targetY=Math.sin(t*1.1+i*1.2)*.08+lift;
      o.position.y+=(targetY-o.position.y)*.1;
    });
    // Undulating ocean waves
    if(anim.water){
      const {mesh,baseY}=anim.water, pos=mesh.geometry.attributes.position;
      for(let k=0;k<pos.count;k++){
        const x=pos.getX(k), z=pos.getZ(k);
        pos.setY(k,baseY[k]+Math.sin(x*.28+t*1.3)*.06+Math.cos(z*.25+t*1.05)*.05);
      }
      pos.needsUpdate=true;
    }
    // Pulsing shoreline seafoam
    anim.foamRings.forEach(f=>{
      const s=1+Math.sin(t*1.6+f.phase)*.04;
      f.mesh.scale.set(s,s,1); f.mat.opacity=.4+Math.sin(t*1.6+f.phase)*.18;
    });
    // Drifting clouds & soaring birds
    anim.clouds.forEach(c=>{c.ang+=c.speed*.007; c.group.position.set(Math.cos(c.ang)*c.rad,c.h+Math.sin(t*.6+c.ang)*.15,Math.sin(c.ang)*c.rad)});
    anim.birds.forEach(b=>{
      b.ang+=b.speed*.01;
      b.group.position.set(Math.cos(b.ang)*b.rad,b.h+Math.sin(t*1.8+b.ang)*.2,Math.sin(b.ang)*b.rad);
      b.group.rotation.y=-b.ang;
      const fl=Math.sin(t*7+b.ang)*.45; b.lw.rotation.z=fl; b.rw.rotation.z=-fl;
    });
    // 01 Rotating lighthouse beam
    if(anim.beaconBeam) anim.beaconBeam.rotation.y=t*.75;
    // 02 Nerve action-potential impulse zapping along axon
    anim.nervePulses.forEach(p=>{const u=(t*(p.speed||.65))%1; if(p.axis==='y'){p.mesh.position.set(p.x,p.start+u*(p.end-p.start),p.z)}else if(p.axis==='y_pingpong'){p.mesh.position.set(p.x,p.start+(.5+.5*Math.sin(t*2.2))*(p.end-p.start),p.z)}else{p.mesh.position.x=p.startX+u*(p.endX-p.startX)}});
    // 03 Reflex express dual-track trains
    anim.reflexTrains.forEach(rt=>{if(rt.mode==='tilt'){rt.mesh.rotation.z=Math.sin(t*1.2)*.16;return}const a=t*rt.speed*rt.dir; rt.mesh.position.set(Math.cos(a)*rt.rad,rt.y,Math.sin(a)*rt.rad)});
    // 04 Orbiting 5-senses crystals
    anim.senseOrbs.forEach(s=>{const a=s.ang+t*(s.speed||.8); if(s.mode==='vertical'){s.mesh.position.set(Math.cos(a)*s.rad,s.cy+Math.sin(a)*s.rad,0)}else{s.mesh.position.set(Math.cos(a)*s.rad,s.baseY+Math.sin(t*2+s.ang)*.16,Math.sin(a)*s.rad); s.mesh.rotation.y=t*1.4}});
    // 05 Hormone capsules flowing in bloodstream canal
    anim.hormoneCaps.forEach(h=>{const a=h.ang+t*.65; h.mesh.position.set(Math.cos(a)*h.rad,h.y,Math.sin(a)*h.rad); h.mesh.rotation.y=-a});
    // 06 Gently oscillating Homeostasis balance scale!
    if(anim.balanceBeam){const sc=1+Math.sin(t*2.6)*.09; anim.balanceBeam.scale.set(sc,sc,sc);}
    // Bridge neural/hormonal light pulses traveling across bridges
    anim.bridgePulses.forEach(bp=>{
      const u=(t*.45+bp.phase)%1;
      bp.mesh.position.set(0,.42+Math.sin(u*Math.PI)*.42,bp.start+u*bp.span);
    });
    // Otter Captain sailing smoothly around the archipelago!
    const vessel=otterObjects[0];
    if(vessel&&vessel.userData.tour){
      const ba=t*.19, br=6.2;
      const bx=Math.cos(ba)*br, bz=Math.sin(ba)*br;
      vessel.position.set(bx,-.65+Math.sin(t*2.4)*.05,bz);
      vessel.rotation.y=-ba;
      vessel.rotation.z=Math.sin(t*2.1)*.06;
      // Track closest outer island for encounter message
      const idx=1+Math.floor((((ba%(Math.PI*2))+Math.PI*2)%(Math.PI*2))/(Math.PI*2)*(data.islands.length-1));
      vessel.userData.islandId=(data.islands[idx]||data.islands[0]).id;
    }
  }
  controls?.update();
  renderer?.render(scene,camera);
}

function resize(){if(!renderer)return;let el=$('#scene');camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();renderer.setSize(el.clientWidth,el.clientHeight)}

function openIsland(id){
  let x=data.islands.find(y=>y.id===id); if(!x)return;
  state.lessonRead=state.lessonRead||{}; state.lessonRead[id]=100;
  if(!state.seen.includes(id)){state.seen.push(id);save();updateProgress();renderCollection();toast('已記錄探索進度！')}else save();
  $('#drawerContent').innerHTML=`<span class="tag">第 ${x.order} 課｜${x.group}</span><h2>${x.name}</h2><p>${x.intro}</p><div class="reward">${state.seen.includes(id)?'★ 已探索':'☆ 尚未探索'}</div><div class="lesson-progress"><div class="lesson-progress-top"><span>島嶼內容閱讀進度</span><strong>100%</strong></div><div class="lesson-progress-bar"><i style="width:100%"></i></div></div><div class="tabs"><button class="active" data-tab="learn">教材</button><button data-tab="work">學習單</button><button data-tab="quiz">隨堂測驗</button></div><div id="tabBody"></div><div class="source-note">內容依協調作用章節整理；測驗為自編會考型練習題，非正式會考原題。</div>`;
  showTab(x,'learn');
  document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-tab]').forEach(z=>z.classList.remove('active'));b.classList.add('active');showTab(x,b.dataset.tab)});
  $('#drawer').classList.add('open'); $('#drawer').setAttribute('aria-hidden','false');
  applyCertificateGate();
}

function showTab(x,tab){
  let b=$('#tabBody');
  if(tab==='learn') b.innerHTML=`<h3>島嶼意象</h3><p>${x.landmark}</p><h3>學習目標</h3><p>${x.goal}</p><h3>內容重點</h3><ul class="content-list">${x.points.map(p=>`<li>${p}</li>`).join('')}</ul>`;
  if(tab==='work'){
    b.innerHTML=`<div class="worksheet"><h3>學習單（可儲存草稿）</h3>${x.worksheet.map((q,i)=>`<label><strong>${i+1}. ${q}</strong><textarea data-work="${i}" placeholder="寫下你的想法…">${state.works[x.id]?.[i]||''}</textarea></label>`).join('')}<button id="saveWork">儲存學習單</button></div>`;
    $('#saveWork').onclick=()=>{state.works[x.id]=[...document.querySelectorAll('[data-work]')].map(t=>t.value);save();applyCertificateGate();toast('學習單已儲存！');};
  }
  if(tab==='quiz'){
    b.innerHTML=`<div class="quiz"><h3>自編練習題</h3>${x.quiz.map((q,i)=>`<div class="question"><strong>${i+1}. ${q.q}</strong>${q.a.map((a,j)=>`<label><input type="radio" name="q${i}" value="${j}"> ${a}</label>`).join('')}<small class="why" hidden>${q.why}</small></div>`).join('')}<div class="quiz-actions"><button id="checkQuiz">交卷並領星星</button><span class="score" id="score"></span></div></div>`;
    $('#checkQuiz').onclick=()=>{
      let score=0;
      x.quiz.forEach((q,i)=>{let pick=document.querySelector(`input[name=q${i}]:checked`),why=document.querySelectorAll('.why')[i];why.hidden=false;if(pick&&+pick.value===q.ans)score++});
      let old=state.scores[x.id]||0;
      if(score>old){state.stars+=score-old;state.scores[x.id]=score;save();updateProgress();applyCertificateGate();toast(`答對 ${score} 題，獲得 ${score-old} 顆星！`)}
      $('#score').textContent=`本次 ${score} / ${x.quiz.length} 題`;
    };
  }
}

function bind(){
  $('#search').oninput=buildList;
  document.querySelectorAll('[data-theme-choice]').forEach(b=>b.onclick=()=>{state.theme=b.dataset.themeChoice;root.dataset.theme=state.theme;syncThemeButtons();save()});
  $('#listBtn').onclick=()=>{$('#listPanel').hidden=!$('#listPanel').hidden;buildList()};
  $('#examBtn').onclick=()=>{$('#examPanel').hidden=!$('#examPanel').hidden;if(!$('#examPanel').hidden)$('#examPanel').scrollIntoView({behavior:state.reduce?'auto':'smooth',block:'start'})};
  $('#commentBtn').onclick=()=>{$('#commentPanel').hidden=!$('#commentPanel').hidden;if(!$('#commentPanel').hidden)$('#commentPanel').scrollIntoView({behavior:state.reduce?'auto':'smooth',block:'start'})};
  $('#collectionBtn').onclick=()=>{$('#collectionPanel').hidden=!$('#collectionPanel').hidden;renderCollection()};
  $('#albumBtn').onclick=()=>{$('#albumPanel').hidden=!$('#albumPanel').hidden;renderAlbum()};
  $('#keyBtn').onclick=()=>{prepareDailyKey();if(state.dailyKeys>0){state.dailyKeys--;save();toast(`今日鑰匙使用 1 次，剩下 ${state.dailyKeys} 次`)}else toast('今天的鑰匙已用完，明天再來！')};
  $('#certificateClose').onclick=()=>$('#certificateModal').hidden=true;
  document.querySelectorAll('[data-outfit]').forEach(b=>b.onclick=()=>setOutfit(b.dataset.outfit));
  $('#saveVisitor').onclick=saveVisitor;
  $('#photoClose').onclick=()=>$('#photoModal').hidden=true;
  $('#snapBtn').onclick=async()=>{
    let snap=$('#snapBtn'); snap.disabled=true;
    try{
      let image=await makePhotoCard(), list=JSON.parse(localStorage.getItem(ALBUM_KEY)||'[]');
      list.unshift({image,time:new Date().toISOString(),island:encounterIsland});
      localStorage.setItem(ALBUM_KEY,JSON.stringify(list.slice(0,12)));
      let link=$('#photoDownload'); link.href=image; link.download='阿特師雙水獺合照.png'; link.hidden=false; link.textContent='下載合照';
      renderAlbum(); toast('合照已保存到相簿！');
    }catch(e){toast('合照製作失敗，請再試一次')}finally{snap.disabled=false}
  };
  // Fixed selector bug: data-close stores element ID without '#'
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{const el=document.getElementById(b.dataset.close);if(el)el.hidden=true});
  $('#drawerClose').onclick=()=>$('#drawer').classList.remove('open');
  $('#homeBtn').onclick=()=>{camera.position.set(0,19.5,25.5);controls.target.set(0,0,0);controls.update()};
  $('#reduceBtn').onclick=()=>{state.reduce=!state.reduce;save();toast(state.reduce?'已暫停動態':'已恢復動態')};
  $('#resetBtn').onclick=()=>{if(confirm('確定清除探索、星星與學習單嗎？')){localStorage.removeItem(KEY);location.reload()}};
  $('#dayBtn').onclick=()=>{state.night=!state.night;save();applyDayNightLighting();toast(state.night?'已切換星夜光影模式 🌙':'已切換晴空白天模式 ☀️')};
  $('#guideBtn').onclick=()=>{
    let q=prompt('輸入關鍵字，例如「木質部」「蒸散」「心臟」「體循環」「淋巴」');
    if(!q)return;
    let x=data.islands.find(i=>(i.name+i.intro+i.points.join('')).includes(q));
    toast(x?`答案在第 ${x.order} 課「${x.name}」的教材中。`:'找不到相符內容，請換個關鍵字。');
  };
  $('#helpBtn').onclick=()=>toast('拖曳旋轉、滾輪縮放；點選 6 座島嶼學習，點選帆船上的阿特水獺即可合照！');
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('#drawer').classList.remove('open');$('#photoModal').hidden=true;$('#certificateModal').hidden=true}});
}
