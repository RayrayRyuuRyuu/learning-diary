/* ══════════════════════════════════════════════════════════════
   래현 다이어리 · core.js
   상수 · 공통 헬퍼 · 상태(state · CLOUD · QST) · 스토리지/캐시 초기화 · 클라우드(Supabase) · 인증 게이트
   ══════════════════════════════════════════════════════════════ */
'use strict';

/* ────────────────────────────── helpers ────────────────────────────── */
var $ = function(id){ return document.getElementById(id); };
var DOW = ['일','월','화','수','목','금','토'];
function pad2(n){ return (n<10?'0':'')+n; }
function ymd(d){ return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate()); }
function parseYmd(s){ var p=String(s).split('-'); return new Date(+p[0], (+p[1])-1, +p[2]); }
function todayStr(){ return ymd(new Date()); }
function addDays(s,n){ var d=parseYmd(s); d.setDate(d.getDate()+n); return ymd(d); }
function fmtMD(s){ var d=parseYmd(s); return (d.getMonth()+1)+'/'+d.getDate(); }
function fmtFull(s){ var d=parseYmd(s); return d.getFullYear()+'년 '+(d.getMonth()+1)+'월 '+d.getDate()+'일 ('+DOW[d.getDay()]+')'; }
function fmtShort(s){ var d=parseYmd(s); return (d.getMonth()+1)+'.'+d.getDate()+'('+DOW[d.getDay()]+')'; }
function uid(pre){ return (pre||'c')+Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function esc(s){
  return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}
function clone(o){ return JSON.parse(JSON.stringify(o)); }
function fmtMin(m){
  m=Math.round(m||0);
  if(m<=0) return '0분';
  if(m<60) return m+'분';
  var h=Math.floor(m/60), r=m%60;
  return h+'시간'+(r?' '+r+'분':'');
}
function fmtCell(m){ m=Math.round(m||0); return m>0 ? m+'m' : '–'; }

/* ────────────────────────────── defaults ────────────────────────────── */
var DEFAULT_CATS = [
  {id:'c_fl',  name:'흘려듣기', timer:true,  group:'english'},
  {id:'c_afl', name:'오디오흘려듣기', timer:true, group:'english'},
  {id:'c_jj',  name:'집중듣기', timer:true,  group:'english'},
  {id:'c_eng', name:'영어책읽기', timer:true, group:'english'},
  {id:'c_kr',  name:'한글책읽기', timer:true, group:'other'},
  {id:'c_st',  name:'학습', timer:true, group:'other'},
  {id:'c_mind',name:'👶 정신건강(산책 놀이 미술 등)', timer:true, group:'other'},
  {id:'c_srch',name:'🧚‍♀️ 써치', timer:true, group:'other'},
  {id:'c_grow',name:'💗 성장일기', timer:true, group:'other'},
  {id:'c_memo',name:'MEMO', timer:false, group:'other'},
  {id:'c_pmemo',name:'비공개MEMO', timer:false, group:'other'}
];
function defaultState(){
  return {
    v:1,
    savedAt:0,
    child:{ name:'', grade:'' },
    categories: clone(DEFAULT_CATS).map(function(c,i){ c.hidden=false; c.order=i; return c; }),
    entries:{},
    drafts:{},
    photoRefs:{},
    bookshelf:[],
    settings:{ calCollapsed:false, tipDismissed:false, lastBackupAt:0,
      shelfTab:'book', shelfSub:{book:'read', video:'read'}, shelfLang:'all', videoGroup:'title', videoFilter:'all', shelfSort:'new',
      shelfGroups:[], shelfRemoved:[], shelfOverrides:{}, shelfExtra:{}, templates:{},
      shelfRatings:{}, wishlist:[], wishAt:0, memos:[], memoAt:0, memoPhotos:{},
      recipes:[], recipeAt:0, recipeFolders:[], recipeSort:'new', recipePhotos:{},
      growthRecords:[], growthAt:0, growthSeed:0,
      expStar:[], expVisit:{}, expPhotos:{}, expAt:0, expCat:'', expRegion:'', expStarOnly:false, expSort:'cat' }
  };
}

var state = defaultState();
var selected = todayStr();
var viewY = 0, viewM = 0;
var current = null;            /* 편집 버퍼 {date, sections, isDraft} */
var activeTab = 'write';
var pendingPhotoCat = null;
var searchQuery = '';
var viewRange = 'day';      /* day | week | 2week | month | lastmonth | custom */
var viewCat = '';           /* '' | 'english' | 카테고리 id */
var viewStarOnly = false;   /* #97 ⭐ 하이라이트한 날만 모아 보기 */
var wkOpen = false;         /* #98·#144 주간 요약 카드는 한 줄로 접어 두고 누르면 펼친다 */
var rangeFrom = '', rangeTo = '';

/* ────────────────────────────── storage ────────────────────────────── */
var DB_NAME='raeni-diary', DB_VER=1;
var LS_STATE='raeniDiaryStateV1', LS_PHOTOS='raeniDiaryPhotosV1';
/* #54 새로고침해도 보던 탭·쓰기/보기·날짜를 그대로 되살린다 */
var LS_UI='ldyUiStateV1';
function uiPersistRead(){
  try{ var o=JSON.parse(localStorage.getItem(LS_UI)||'null'); return (o && typeof o==='object')? o : null; }catch(e){ return null; }
}
function uiPersistNow(){
  if(!appRendered) return;    /* 로그인 게이트 화면에서는 저장하지 않는다 */
  try{
    localStorage.setItem(LS_UI, JSON.stringify({ tab:activeTab, date:selected, mode:recordLast, at:Date.now() }));
  }catch(e){}
}
/* 12시간 안에 보던 화면만 되살린다 (그 뒤에는 오늘·기록부터) */
function uiRestore(){
  var o=uiPersistRead();
  if(!o) return null;
  if(Date.now()-(Number(o.at)||0) > 12*60*60*1000) return null;
  if(!/^(write|read|shelf|food|exp)$/.test(String(o.tab||''))) return null;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(o.date||''))) return null;
  return o;
}
/* #161 새로고침해도 보던 탭 그대로 — 주소 해시(#quest)와 localStorage 둘 다에 남긴다.
   (기존 uiRestore 는 quest 를 몰라 새로고침하면 기록 탭으로 돌아갔다) */
var LS_LAST_TAB='rh_diary_last_tab';
var TABS_OK=/^(write|read|shelf|food|quest|growth|memo|exp)$/;
function lastTabSave(name){
  try{ localStorage.setItem(LS_LAST_TAB, name); }catch(e){}
  try{
    var h='#'+name;
    /* history.state(뒤로가기 기록)는 그대로 두고 주소만 바꿔요 */
    if(String(location.hash||'') !== h) history.replaceState(history.state, '', h);
  }catch(e){}
}
/* #170 래니😚 페이지 안 탭(성장·메모장·체험·책장·음식)까지 주소 #해시·localStorage 에 남긴다 */
function kidNavSave(force){
  /* 뒤로가기 복원 중에는 주소를 건드리지 않는다 — 단, 페이지를 닫을 때(hideKidPage)는 지금 탭으로 맞춘다 */
  if(HIST.restoring && !force) return;
  try{
    var n = kidOpen? kidTab : activeTab;
    localStorage.setItem(LS_LAST_TAB, n);
    var h='#'+n;
    if(String(location.hash||'') !== h) history.replaceState(history.state, '', h);
  }catch(e){}
}
function lastTabGet(){
  try{
    var h=String(location.hash||'').replace(/^#\/?/,'');
    if(TABS_OK.test(h)) return h;
    var t=String(localStorage.getItem(LS_LAST_TAB)||'');
    if(TABS_OK.test(t)) return t;
  }catch(e){}
  return '';
}
var PhotoCache = new Map();     /* id -> {url, blob} */
var idb = null;

function openDB(){
  return new Promise(function(resolve){
    var done=false, finish=function(v){ if(!done){ done=true; resolve(v); } };
    var req;
    try{ req = indexedDB.open(DB_NAME, DB_VER); }catch(e){ return finish(null); }
    req.onupgradeneeded = function(){
      var db = req.result;
      if(!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if(!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
    };
    req.onsuccess = function(){ finish(req.result); };
    req.onerror = function(){ finish(null); };
    req.onblocked = function(){ finish(null); };
    setTimeout(function(){ finish(null); }, 2500);
  });
}
function idbGet(store, key){
  return new Promise(function(res,rej){
    var tx=idb.transaction(store,'readonly');
    var rq=tx.objectStore(store).get(key);
    rq.onsuccess=function(){ res(rq.result); };
    rq.onerror=function(){ rej(rq.error); };
  });
}
function idbGetAll(store){
  return new Promise(function(res,rej){
    var tx=idb.transaction(store,'readonly');
    var rq=tx.objectStore(store).getAll();
    rq.onsuccess=function(){ res(rq.result||[]); };
    rq.onerror=function(){ rej(rq.error); };
  });
}
function idbPut(store, value, key){
  return new Promise(function(res,rej){
    var tx=idb.transaction(store,'readwrite');
    var os=tx.objectStore(store);
    if(key===undefined) os.put(value); else os.put(value,key);
    tx.oncomplete=function(){ res(true); };
    tx.onerror=function(){ rej(tx.error); };
    tx.onabort=function(){ rej(tx.error||new Error('aborted')); };
  });
}
function idbDel(store,key){
  return new Promise(function(res,rej){
    var tx=idb.transaction(store,'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete=function(){ res(true); };
    tx.onerror=function(){ rej(tx.error); };
  });
}
function lsGet(k){ try{ var s=localStorage.getItem(k); return s? JSON.parse(s):null; }catch(e){ return null; } }
function lsSet(k,v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } }
function readLsPhotos(){ var m=lsGet(LS_PHOTOS); return (m&&typeof m==='object')? m : {}; }

function blobToDataURL(blob){
  return new Promise(function(res,rej){
    var fr=new FileReader();
    fr.onload=function(){ res(fr.result); };
    fr.onerror=function(){ rej(fr.error); };
    fr.readAsDataURL(blob);
  });
}
function dataURLToBlob(dataUrl){
  var parts=String(dataUrl).split(',');
  var mime=(parts[0].match(/data:([^;]+)/)||[])[1]||'image/jpeg';
  var bin=atob(parts[1]||'');
  var arr=new Uint8Array(bin.length);
  for(var i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
  return new Blob([arr], {type:mime});
}

var PhotoStore = {
  put: async function(id, blob){
    if(idb){
      await idbPut('photos', {id:id, blob:blob}, id);
      PhotoCache.set(id, {url:URL.createObjectURL(blob), blob:blob});
      return;
    }
    var dataUrl = await blobToDataURL(blob);
    var map = readLsPhotos();
    map[id]=dataUrl;
    var ok = lsSet(LS_PHOTOS, map);
    if(!ok) throw new Error('저장 공간이 가득 찼어요. 사진을 줄이거나 백업 후 정리해 주세요');
    PhotoCache.set(id, {url:dataUrl, blob:blob});
  },
  del: async function(id){
    if(idb){ try{ await idbDel('photos', id); }catch(e){} }
    else {
      var map=readLsPhotos(); delete map[id]; lsSet(LS_PHOTOS, map);
    }
    var rec=PhotoCache.get(id);
    if(rec && rec.url && rec.url.indexOf('blob:')===0){ try{ URL.revokeObjectURL(rec.url); }catch(e){} }
    PhotoCache.delete(id);
  },
  url: function(id){ return photoUrl(id); },
  count: function(){ return PhotoCache.size; }
};

var saveTimer=null, savePending=false, saveWarned=false;
function storageUsable(){
  try{
    localStorage.setItem('__raeniTest','1');
    localStorage.removeItem('__raeniTest');
    return true;
  }catch(e){ return false; }
}

function scheduleSave(){
  savePending=true;
  clearTimeout(saveTimer);
  saveTimer=setTimeout(function(){ saveNow(); }, 450);
}
async function saveNow(){
  clearTimeout(saveTimer);
  savePending=false;
  state.savedAt = Date.now();
  var payload = {kind:'state', data: state};
  try{
    if(idb){ await idbPut('kv', payload, 'state'); }
    lsSet(LS_STATE, state);                      /* 안전용 사본 */
  }catch(err){
    console.warn('save failed', err);
    if(!lsSet(LS_STATE, state) && !saveWarned){
      saveWarned=true;
      toast('저장 공간이 부족해 저장하지 못했어요. 설정에서 백업해 주세요', 4000);
    }
  }
}

async function loadState(){
  idb = await openDB();
  var fromIdb=null;
  if(idb){
    try{
      var row = await idbGet('kv','state');
      if(row && row.data) fromIdb = row.data;
      var photos = await idbGetAll('photos');
      (photos||[]).forEach(function(p){
        if(p && p.id && p.blob){ try{ PhotoCache.set(p.id, {url:URL.createObjectURL(p.blob), blob:p.blob}); }catch(e){} }
      });
    }catch(e){ console.warn('idb load failed', e); }
  }
  var fromLs = lsGet(LS_STATE);
  if(fromLs && !fromLs.entries) fromLs=null;
  /* 어느 쪽이 더 최신인지 비교해 고른다 (저장 실패 대비) */
  var saved=null;
  if(fromIdb && fromLs){
    saved = (Number(fromLs.savedAt)||0) > (Number(fromIdb.savedAt)||0) ? fromLs : fromIdb;
  } else {
    saved = fromIdb || fromLs;
  }
  if(!idb || saved===fromLs){
    var pm = readLsPhotos();
    Object.keys(pm).forEach(function(id){ if(!PhotoCache.has(id)) PhotoCache.set(id, {url:pm[id]}); });
  }
  if(saved) state = normalizeState(saved);
  hotDraftTake();          /* #130 강제 종료 직전에 쓰던 글 되살리기 */
  hydratePhotoRefs();
}

/* ────────────────────────────── model ────────────────────────────── */
/* ── #107 사진 콜라주 배치 ─────────────────────────────────────────────
   영역(sec)의 pla 하나로 배치를 정한다.
     pla 없음 = 예전 기록 → 그대로 2열 (하위 호환)
     'auto'  = 사진마다 저장한 가로세로 비율(photoRefs.ar)을 보고 칸을 나눈다
     '2col'  = 두 장씩 나란히, '1+2' = 첫 장은 크게 + 나머지 두 장씩, 'big' = 한 장씩 크게(1열)
   예전 기록의 pg:'grid'|'big' 는 pla 로 옮겨 읽는다. */
var PHOTO_PLAYS=[
  {id:'auto', t:'자동', h:'사진 비율에 맞춰 알맞게'},
  {id:'2col', t:'2열', h:'두 장씩 나란히'},
  {id:'1+2',  t:'1+2',  h:'첫 장은 크게, 나머지는 두 장씩'},
  {id:'big',  t:'크게', h:'한 장씩 크게(1열)'}
];
function normPhotoAR(v){
  var a=Number(v);
  if(!isFinite(a) || a<=0) return 0;
  a=Math.max(0.2, Math.min(5, a));
  return Math.round(a*100)/100;
}
function normPla(v, pg){
  if(v==='auto'||v==='2col'||v==='1+2'||v==='big') return v;
  if(pg==='big') return 'big';
  return '';
}
function secLayout(sec){ var v=sec && sec.pla; return (v==='auto'||v==='1+2'||v==='big')? v : '2col'; }
function isBigLayout(sec){ return secLayout(sec)==='big'; }
function layoutFromMode(mode){
  if(mode==='auto'||mode==='1+2'||mode==='big') return mode;
  return '2col';            /* 'grid'·'2col'·모르는 값 */
}
function photoLayoutName(v){ for(var i=0;i<PHOTO_PLAYS.length;i++) if(PHOTO_PLAYS[i].id===v) return PHOTO_PLAYS[i].t; return ''; }
/* 이 세션에서 사진을 보고 읽은 비율 — 저장값이 없을 때만 쓴다 */
var PHOTO_AR={}, arNoteTimer=0, arNoteIds={};
function photoSetAR(id, ar){
  var a=normPhotoAR(ar);
  if(!id || !a) return;
  PHOTO_AR[id]=a;
  var r=state.photoRefs? state.photoRefs[id] : null;
  if(r) r.ar=a;
}
function photoAROf(id){
  var r=state.photoRefs? state.photoRefs[id] : null;
  var a=r? normPhotoAR(r.ar) : 0;
  if(a) return a;
  return normPhotoAR(PHOTO_AR[id]);
}
function photoIsLand(id){ var a=photoAROf(id); return a>0 && a>=1.18; }
/* 자동 후보 점수 — 반 칸이 남는 줄(구멍)은 크게, 세로 사진을 한 줄 가득 넣는 것도 조금 벌한다 */
function photoSpanScore(spans, ids){
  var gaps=0, acc=0, cost=0, i;
  for(i=0;i<spans.length;i++){
    var s=spans[i];
    if(s>=6){ if(acc) gaps++; acc=0; continue; }
    acc+=s; if(acc>=6) acc=0;
  }
  if(acc) gaps++;
  cost+=gaps*3.2;
  for(i=0;i<spans.length;i++){
    var a=photoAROf(ids[i]) || 0.86;
    if(spans[i]>=6){ cost+=0.12; if(a<1.18) cost+=Math.min(4, 2.6*(1.2-a)); }
    else if(a>=1.3) cost+=Math.min(2, 0.5*(a-1.15));
  }
  return cost;
}
/* 6칸 그리드에서 사진마다 차지할 칸(3=절반 · 6=한 줄) */
function photoSpans(ids, layout){
  ids=ids||[];
  var lay=layout||'2col', n=ids.length, out=[], i;
  if(!n || lay==='big') return out;
  if(lay==='1+2'){ out.push(6); for(i=1;i<n;i++) out.push(3); return out; }
  if(lay!=='auto'){ for(i=0;i<n;i++) out.push(3); return out; }
  if(n===1) return [6];
  if(n===2) return (photoIsLand(ids[0]) && photoIsLand(ids[1]))? [6,6] : [3,3];
  var flat=[], per=[], all=[];
  for(i=0;i<n;i++){ flat.push(3); per.push(photoIsLand(ids[i])? 6 : 3); all.push(6); }
  var first=flat.slice(); first[0]=6;
  var last=flat.slice(); last[n-1]=6;
  /* 같은 점수면 '마지막 한 장 크게'를 먼저 고른다(읽는 순서가 자연스럽게) */
  var cands=[flat, per, last, first, all], best=null, bestScore=1e9;
  for(i=0;i<cands.length;i++){
    var sc=photoSpanScore(cands[i], ids);
    if(sc<bestScore-0.0001){ bestScore=sc; best=cands[i]; }
  }
  return best || flat;
}
function normalizeSections(raw, dropEmpty){
  var out={};
  if(!raw || typeof raw!=='object') return out;
  Object.keys(raw).forEach(function(cid){
    var s=raw[cid]; if(!s || typeof s!=='object') return;
    var m=Math.max(0, Math.round(Number(s.m)||0));
    var t=typeof s.t==='string'? s.t : '';
    var p=Array.isArray(s.p)? s.p.filter(function(x){ return typeof x==='string'; }) : [];
    if(dropEmpty && !m && !t.trim() && !p.length) return;
    /* #93·#107 사진 배치 — pla 하나로 정한다(없으면 예전처럼 2열), pgp:1 이면 📌 그리드 고정 */
    var pla=normPla(s.pla, s.pg);
    var pgp=(s.pgp===1 || s.pgp===true)? 1 : 0;
    var sec={m:m, t:t, p:p};
    if(pla) sec.pla=pla;
    if(pgp) sec.pgp=1;
    if(s.star) sec.star=1;   /* #143 영역별 ⭐ 하이라이트 */
    out[cid]=sec;
  });
  return out;
}
function normalizeState(s){
  var out=defaultState();
  if(!s) return out;
  if(s.child) out.child={ name:String(s.child.name||''), grade:String(s.child.grade||'') };
  if(Array.isArray(s.categories) && s.categories.length){
    out.categories = s.categories.map(function(c,i){
      return {
        id: String(c.id || ('c'+i+'_'+Math.random().toString(36).slice(2,6))),
        name: String(c.name||'영역'),
        timer: c.timer!==false,
        group: c.group==='english'?'english':'other',
        hidden: !!c.hidden,
        order: i
      };
    });
  }
  if(s.settings && typeof s.settings==='object'){
    var st=s.settings;
    out.settings.expStar=normExpIds(st.expStar);
    out.settings.expVisit=normExpVisit(st.expVisit);
    out.settings.expPhotos=normExpPhotos(st.expPhotos);
    out.settings.expAt=Number(st.expAt)||0;
    if(typeof st.expCat==='string' && st.expCat) out.settings.expCat=st.expCat.slice(0,20);
    if(typeof st.expRegion==='string' && st.expRegion) out.settings.expRegion=st.expRegion.slice(0,20);
    out.settings.expStarOnly=!!st.expStarOnly;
    if(typeof EXPCAT_SORT==='object' && EXPCAT_SORT[st.expSort]) out.settings.expSort=st.expSort;
  }
  var e={};
  if(s.entries && typeof s.entries==='object'){
    Object.keys(s.entries).forEach(function(d){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      var en=s.entries[d]; if(!en) return;
      var secs=normalizeSections(en.sections, true);
      if(Object.keys(secs).length) e[d]={sections:secs, savedAt: Number(en.savedAt)||0, star: en.star? 1:0};
    });
  }
  out.entries=e;
  var dr={};
  if(s.drafts && typeof s.drafts==='object'){
    Object.keys(s.drafts).forEach(function(d){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      var de=s.drafts[d]; if(!de) return;
      dr[d]={sections:normalizeSections(de.sections, false), at: Number(de.at)||0};
    });
  }
  out.drafts=dr;
  var prs={};
  if(s.photoRefs && typeof s.photoRefs==='object'){
    Object.keys(s.photoRefs).forEach(function(id){
      var r=s.photoRefs[id];
      if(!r || typeof r!=='object') return;
      if(typeof r.path==='string' && r.path){
        prs[id]=Object.assign({path:r.path, storage:'supabase'}, refThumbFields(r));
        return;
      }
      /* 외부(HTTPS) 표지처럼 버킷에 올리지 않은 사진 */
      if(typeof r.url==='string' && /^https?:\/\//i.test(r.url)){
        var o={url:r.url, storage:'url'};
        if(typeof r.fallback==='string' && /^https?:\/\//i.test(r.fallback)) o.fallback=r.fallback;
        if(typeof r.title==='string' && r.title) o.title=r.title;
        Object.assign(o, refThumbFields(r));
        prs[id]=o;
        return;
      }
      /* 백업 파일에서 복원한 사진처럼 이 기기(IndexedDB)에만 있는 썸네일 참조 */
      if(r.thumb===true){
        prs[id]=Object.assign({thumb:true, kind:'cover'}, refThumbFields(r));
        return;
      }
      /* #63 크기 비율만 남은 참조(백업에서 가져온 이 기기 사진)도 보존한다 — #107 비율(ar)만 있어도 */
      if(normPhotoW(r.w) || normPhotoAR(r.ar)) prs[id]=Object.assign({local:true}, refThumbFields(r));
    });
  }
  out.photoRefs=prs;
  out.bookshelf=normalizeBookshelf(s.bookshelf);
  out.settings = Object.assign({}, out.settings, s.settings||{});
  if(out.settings && out.settings.bookshelf) delete out.settings.bookshelf;
  /* 책장 표시 설정 — 원문(entries·photos)은 건드리지 않고 여기서만 관리한다 */
  var st=out.settings;
  st.shelfGroups=normShelfGroups(st.shelfGroups);
  /* #69 숨김 기능을 없애고 삭제로 바꿨다 — 예전에 숨겨 둔 항목(shelfHidden)은
     그대로 ‘책장에서 지운 항목’으로 옮겨 두어 갑자기 되살아나지 않게 한다. */
  st.shelfRemoved=strList(st.shelfRemoved, 3000);
  strList(st.shelfHidden, 3000).forEach(function(k){ if(st.shelfRemoved.indexOf(k)<0) st.shelfRemoved.push(k); });
  st.shelfHidden=[];
  st.shelfOverrides=normShelfOverrides(st.shelfOverrides);
  st.shelfExtra=normCountMap(st.shelfExtra);
  st.templates=normTemplates(st.templates);
  /* #141 양식 여러 개 — 없으면 예전 단일 양식에서 옮겨 온다 */
  st.tplList=normTplItems(st.tplList);
  st.tplAt=Number(st.tplAt)||0;
  if(!st.tplList.length){
    var _leg=normTemplates(st.templates), _seed=[], _i=0;
    Object.keys(_leg).forEach(function(cid){
      var _c=null, _k;
      for(_k=0;_k<out.categories.length;_k++){ if(out.categories[_k].id===cid){ _c=out.categories[_k]; break; } }
      var _nm=_c? String(_c.name||'').replace(/^영어\s*[>›]\s*/,'').trim() : '';
      _seed.push({id:'tpL'+(_i++)+'_'+Math.random().toString(36).slice(2,6), cid:cid, name:(_nm||'기본 양식').slice(0,30), t:_leg[cid].t, at:_leg[cid].at||0});
    });
    if(_seed.length) st.tplList=_seed;
  }
  st.shelfLang=/^(all|kr|en)$/.test(String(st.shelfLang||''))? st.shelfLang:'all';
  st.videoGroup=(st.videoGroup==='channel')? 'channel':'title';
  st.shelfTab=(st.shelfTab==='wish')? 'wish' : ((st.shelfTab==='video')? 'video':'book');
  /* 예전엔 위시리스트가 세 번째 탭이었다 — 이제는 책·영상 아래 서브 탭으로 들어간다 */
  var sub=st.shelfSub;
  if(!sub || typeof sub!=='object') sub={};
  if(st.shelfTab==='wish'){ st.shelfTab='book'; sub.book='wish'; }
  sub.book = /^(read|wish)$/.test(sub.book||'')? sub.book : 'read';
  sub.video = /^(read|movie|yt)$/.test(sub.video||'')? sub.video : 'read';
  st.shelfSub=sub;
  st.videoFilter=/^(all|yt|movie|channel)$/.test(String(st.videoFilter||''))? st.videoFilter : ((st.videoGroup==='channel')? 'channel':'all');
  st.videoGroup=(st.videoFilter==='channel')? 'channel':'title';
  st.shelfSort=SHELF_SORTS[String(st.shelfSort||'')]? st.shelfSort:'new';
  st.shelfRatings=normRatings(st.shelfRatings);
  st.wishlist=normWishlist(st.wishlist);
  st.wishAt=Number(st.wishAt)||0;
  st.memos=normMemos(st.memos);
  st.memoAt=Number(st.memoAt)||0;
  /* #96 단골 루틴 — 자주 쓰는 체크리스트 묶음 */
  st.routines=normRoutines(st.routines);
  st.routinesAt=Number(st.routinesAt)||0;
  st.routinesCatV=Number(st.routinesCatV)||0;   /* #163 영역별로 나눈 판 */
  st.recipes=normRecipes(st.recipes);
  st.recipeAt=Number(st.recipeAt)||0;
  st.recipeFolders=strList(st.recipeFolders,50).map(function(f){ return String(f).replace(/\s+/g,' ').trim().slice(0,30); }).filter(Boolean);
  st.recipeSort=/^(new|count|recent|never)$/.test(String(st.recipeSort||''))? st.recipeSort : 'new';
  /* 📏 성장 기록 — 생년월일 기준 개월 수·백분위는 화면에서 계산한다 */
  st.growthRecords=normGrowthRecords(st.growthRecords);
  st.growthAt=Number(st.growthAt)||0;
  st.growthSeed=Number(st.growthSeed)||0;
  /* 레시피 대표 사진 참조 — 다른 기기에서도 서명 URL로 열리게 photoRefs 로 합쳐 둔다 */
  st.recipePhotos=normRefMap(st.recipePhotos);
  Object.keys(st.recipePhotos).forEach(function(id){ if(!out.photoRefs[id]) out.photoRefs[id]=st.recipePhotos[id]; });
  /* 메모 사진 참조 — 다른 기기에서 연 사진도 서명 URL로 열리게 photoRefs 로 합처 둔다 */
  st.memoPhotos=normRefMap(st.memoPhotos);
  Object.keys(st.memoPhotos).forEach(function(id){ if(!out.photoRefs[id]) out.photoRefs[id]=st.memoPhotos[id]; });
  out.savedAt = Number(s.savedAt)||0;
  return out;
}

function visibleCats(){ return state.categories.filter(function(c){ return !c.hidden; }); }
function catById(id){ for(var i=0;i<state.categories.length;i++){ if(state.categories[i].id===id) return state.categories[i]; } return null; }
function isEnglish(c){ return c && c.group==='english'; }
function catLabel(c){ if(!c) return ''; return (isEnglish(c) && !/^영어/.test(c.name)) ? '영어 › '+c.name : c.name; }
function catBase(c){ if(!c) return ''; return c.name.replace(/^영어\s*[>›]\s*/,''); }
function isPrivate(c){ return /비공개/.test((c&&c.name)||''); }

function sectionsOf(date){ var e=state.entries[date]; return (e&&e.sections)||{}; }
function hasContent(sec){ return !!sec && ((Number(sec.m)||0)>0 || !!(sec.t&&sec.t.trim()) || !!(sec.p&&sec.p.length)); }
function dayHasRecord(date){
  var s=sectionsOf(date);
  return Object.keys(s).some(function(k){ return hasContent(s[k]); });
}
function dayPhotoCount(date){
  var s=sectionsOf(date), n=0;
  Object.keys(s).forEach(function(k){ n += (s[k].p||[]).length; });
  return n;
}
function calcTotals(sections){
  var en=0, other=0;
  var cats=visibleCats();
  for(var i=0;i<cats.length;i++){
    var run=sections[cats[i].id];
    var m=run? (Number(run.m)||0) : 0;
    if(m<=0) continue;
    if(isEnglish(cats[i])) en+=m; else other+=m;
  }
  return {en:en, other:other, all:en+other};
}
function weekStartOf(ds){
  var d=parseYmd(ds);
  var diff=(d.getDay()+6)%7;   /* 월요일 시작 */
  d.setDate(d.getDate()-diff);
  return ymd(d);
}
/* #97 ⭐ 하이라이트 — 그날 기록에 붙는 별표(기록과 함께 저장·동기화) */
function dayStarred(ds){
  var en=state.entries[ds];
  if(en && en.star) return true;
  if(current && current.date===ds && current.star) return true;
  var dr=state.drafts[ds];
  return !!(dr && dr.star);
}
function setDayStar(ds, on){
  ds=ds||selected;
  var v=on? 1:0;
  if(current && current.date===ds) current.star=!!v;
  if(state.drafts[ds]) state.drafts[ds].star=v;
  var en=state.entries[ds];
  if(en){
    if(v) en.star=1; else delete en.star;
    en.savedAt=Date.now();
  }
  state.savedAt=Date.now();
  scheduleSave();
  if(en) Cloud.pushEntry(ds);
  if(v) toast('⭐ 하이라이트에 담았어요', 1800);
  else toast('⭐ 하이라이트를 뻐어요', 1600);
  return !!v;
}
function toggleDayStar(ds){
  ds=ds||selected;
  return setDayStar(ds, !dayStarred(ds));
}
/* #143 영역별 ⭐ — 영역 하나만 하이라이트 (기록과 함께 저장·동기화·백업) */
function secStarred(ds, cid){
  if(current && current.date===ds && current.sections && current.sections[cid] && current.sections[cid].star) return true;
  var en=state.entries[ds];
  if(en && en.sections && en.sections[cid] && en.sections[cid].star) return true;
  var dr=state.drafts[ds];
  return !!(dr && dr.sections && dr.sections[cid] && dr.sections[cid].star);
}
function setSecStar(ds, cid, on){
  ds=ds||selected;
  var v=on? 1:0;
  function put(sec){ if(!sec) return false; if(v) sec.star=1; else delete sec.star; return true; }
  var inWrite=(activeTab==='write' && current && current.date===ds);
  if(inWrite && current.sections){ put(current.sections[cid]); current.isDraft=true; markEdited(); }
  if(state.drafts[ds] && state.drafts[ds].sections) put(state.drafts[ds].sections[cid]);
  var en=state.entries[ds];
  if(en && en.sections){ put(en.sections[cid]); en.savedAt=Date.now(); }
  if(!inWrite){ state.savedAt=Date.now(); scheduleSave(); }
  if(en) Cloud.pushEntry(ds);
  if(v) toast('⭐ 이 영역을 하이라이트에 담았어요', 1700);
  else toast('⭐ 이 영역 하이라이트를 뺐네요', 1500);
  return !!v;
}
function toggleSecStar(ds, cid, btn){
  if(!cid) return;
  ds=ds||selected;
  var on=!secStarred(ds, cid);
  setSecStar(ds, cid, on);
  if(btn && btn.classList){
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on? 'true':'false');
  }
  if(activeTab==='read'){ renderRead(); return; }
  /* 쓰기 — 카드를 다시 그리지 않고 머리글의 ⭐ 상태만 맞춘다 */
  var art=document.querySelector('#sections .sec[data-cat="'+cssEsc(cid)+'"]');
  var b2=art? art.querySelector('.sec-head .sstar') : null;
  if(b2 && b2!==btn){
    b2.classList.toggle('on', on);
    b2.setAttribute('aria-pressed', on? 'true':'false');
  }
}
function childLabel(){
  var nm=state.child.name||'나의 학습노트';
  return state.child.grade? nm+' ('+state.child.grade+')' : nm;
}

/* ── toast (공통) ── */
/* ────────────────────────────── toast ────────────────────────────── */
var toastTimer=null;
function toast(msg, ms){
  var el=$('toast');
  el.textContent=msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(function(){ el.classList.remove('on'); }, ms||2200);
}

/* ══════════════════════════ ☁️ 클라우드 (Supabase) ══════════════════════════
   - 로그인하기 전에는 앱 화면을 열지 않는다(게이트).
   - 로그인한 본인 행만 읽고 쓸 수 있다(RLS). 사진은 비공개 버킷의 서명 URL로만 본다.
   - 서버가 없거나 오프라인이어도 이 기기 저장소만으로 계속 기록할 수 있다.
*/
var SB_URL='https://qnvtnbeoqnbykwmqlasp.supabase.co';
var SB_KEY='sb_publishable_g6ueqIKFG3WiRBcqoHUvYg_YDoqb9tQ';
var LS_SB='ldyCloudSessionV1', LS_OWNER='ldyCloudOwnerV1';
var CLOUD={session:null, uid:'', email:'', lastOk:0, err:'', pulled:false};
var photoRefreshBusy={}, photoRerenderTimer=null, refreshPromise=null;
var gateMode='in', gateBusy=false, pendingRecovery=null;

/* ── 세션 ── */
function sbSaveSession(s){
  CLOUD.session=s||null;
  if(s){
    CLOUD.uid=(s.user&&s.user.id)||CLOUD.uid||'';
    CLOUD.email=(s.user&&s.user.email)||CLOUD.email||'';
    try{ localStorage.setItem(LS_SB, JSON.stringify(s)); }catch(e){}
  } else {
    CLOUD.uid=''; CLOUD.email='';
    try{ localStorage.removeItem(LS_SB); }catch(e){}
  }
  setPill();
}
function sbLoadSession(){
  try{
    var s=JSON.parse(localStorage.getItem(LS_SB)||'null');
    if(s && s.access_token && s.refresh_token) return s;
  }catch(e){}
  return null;
}
function authErrText(j){
  if(!j) return '연결에 문제가 생겼어요. 잠시 뒤 다시 해보세요';
  var code=String(j.error_code||j.code||'');
  var msg=String(j.msg||j.error_description||j.message||'');
  var low=msg.toLowerCase();
  if(code==='email_not_confirmed'||low.indexOf('not confirmed')>=0) return '이메일 인증 메일을 확인해 주세요! (스팸함도 함께 봐 주세요)';
  if(code==='invalid_credentials'||low.indexOf('invalid login')>=0) return '이메일 또는 비밀번호가 맞지 않아요';
  if(code==='user_already_exists'||code==='email_exists'||low.indexOf('already registered')>=0) return '이미 가입된 이메일이에요. 로그인 탭에서 로그인해 주세요';
  if(code==='weak_password'||low.indexOf('password should be')>=0||low.indexOf('at least 6')>=0) return '비밀번호는 6자 이상이어야 해요';
  if(code==='email_address_invalid'||low.indexOf('invalid email')>=0||low.indexOf('valid email')>=0) return '이메일 주소를 다시 확인해 주세요';
  if(code==='over_email_send_rate_limit'||low.indexOf('rate limit')>=0) return '메일을 너무 자주 보냈어요. 잠시 뒤 다시 해보세요';
  if(code==='signup_disabled') return '지금은 새 가입이 잠겨 있어요';
  if(code==='same_password') return '지금 쓰는 비밀번호와 같아요. 다른 비밀번호로 바꿔 주세요';
  return msg||'문제가 생겼어요';
}
function sbErrText(r){
  var m=(r&&r.data&&(r.data.message||r.data.msg))||'';
  if(/permission denied/i.test(m)) return '클라우드 저장 권한이 아직 준비되지 않았어요';
  if(r&&r.status===401) return '로그인이 만료됐어요';
  return m? String(m).slice(0,140) : '클라우드 연결에 문제가 생겼어요';
}
function authLost(){
  if(!CLOUD.session) return;
  sbSaveSession(null);
  try{ qClearCache(); }catch(e){}   /* #193 로그인 만료 — 남아 있던 퀘스트 상태 삭제 */
  if($('appRoot') && !$('appRoot').hidden) openGate(false,'로그인이 만료됐어요. 다시 로그인해 주세요.','err');
}
function sbRefresh(){
  if(refreshPromise) return refreshPromise;
  var s=CLOUD.session;
  if(!s||!s.refresh_token) return Promise.reject(new Error('로그인이 필요해요'));
  var p=fetch(SB_URL+'/auth/v1/token?grant_type=refresh_token',{
    method:'POST',
    headers:{apikey:SB_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({refresh_token:s.refresh_token})
  }).then(function(res){
    return res.text().then(function(t){
      var j=null; try{ j=t?JSON.parse(t):null; }catch(e){}
      if(!res.ok){ var e=new Error(authErrText(j)); e.auth=true; throw e; }
      return j;
    });
  }).then(function(j){
    sbSaveSession({
      access_token:j.access_token,
      refresh_token:j.refresh_token||s.refresh_token,
      expires_at:j.expires_at|| (Math.floor(Date.now()/1000)+(j.expires_in||3600)),
      user:j.user||s.user||{}
    });
    return CLOUD.session;
  }).catch(function(e){
    if(!e.auth) e.network=true;
    if(e.auth) authLost();
    throw e;
  });
  refreshPromise=p;
  p.then(function(){ refreshPromise=null; }, function(){ refreshPromise=null; });
  return p;
}
async function sbToken(){
  var s=CLOUD.session;
  if(!s) throw new Error('로그인이 필요해요');
  var now=Math.floor(Date.now()/1000);
  if(!s.expires_at || s.expires_at-120<now) await sbRefresh();
  return CLOUD.session.access_token;
}
async function sbApi(path, opts){
  opts=opts||{};
  var attempt=0;
  while(attempt<3){
    attempt++;
    var token=await sbToken();
    var headers={apikey:SB_KEY, Authorization:'Bearer '+token};
    if(opts.headers) Object.keys(opts.headers).forEach(function(k){ headers[k]=opts.headers[k]; });
    var body=opts.body;
    if(body!==undefined && body!==null && !(body instanceof Blob)){
      if(typeof body!=='string') body=JSON.stringify(body);
      if(!headers['Content-Type']) headers['Content-Type']='application/json';
    }
    var res, text;
    try{
      res=await fetch(SB_URL+path,{method:opts.method||'GET', headers:headers, body:body});
      text=await res.text();
    }catch(e){
      var ne=new Error('인터넷 연결을 확인해 주세요'); ne.network=true; throw ne;
    }
    var data=null; try{ data=text?JSON.parse(text):null; }catch(e){}
    if(res.status===401 && attempt===1){
      try{ await sbRefresh(); }catch(e){ if(e.auth){ authLost(); throw e; } }
      continue;
    }
    return {ok:res.ok, status:res.status, data:data, text:text};
  }
  return {ok:false, status:401, data:null, text:''};
}
async function sbAuthPost(path, payload){
  var res, text;
  try{
    res=await fetch(SB_URL+path,{method:'POST', headers:{apikey:SB_KEY,'Content-Type':'application/json'}, body:JSON.stringify(payload)});
    text=await res.text();
  }catch(e){ throw new Error('인터넷 연결을 확인해 주세요'); }
  var j=null; try{ j=text?JSON.parse(text):null; }catch(e){}
  if(!res.ok) throw new Error(authErrText(j));
  return j;
}

/* ── 로그인 / 가입 / 비밀번호 재설정 ── */
async function cloudSignIn(email,pw){
  var j=await sbAuthPost('/auth/v1/token?grant_type=password',{email:email,password:pw});
  if(!j||!j.access_token) throw new Error('로그인하지 못했어요');
  await adoptSession(j);
}
async function cloudSignUp(email,pw){
  var j=await sbAuthPost('/auth/v1/signup',{email:email,password:pw});
  if(j&&j.access_token){ await adoptSession(j); return 'in'; }
  return 'confirm';
}
function recoveryRedirect(){
  try{
    if(!/^https?:$/.test(location.protocol)) return undefined;
    /* Supabase Redirect URLs에 등록된 주소(폴더 주소)와 똑같이 맞춘다 — index.html은 떼어 낸다 */
    var path=location.pathname.replace(/index\.html?$/i,'');
    return location.origin+path;
  }catch(e){}
  return undefined;
}
async function cloudSendRecovery(email){
  /* redirect_to 는 본문이 아니라 쿼리 문자열로 보내야 Supabase가 경로까지 살려서 돌려준다 */
  var r=recoveryRedirect();
  var path='/auth/v1/recover'+(r? ('?redirect_to='+encodeURIComponent(r)) : '');
  await sbAuthPost(path, {email:email});
}
async function adoptSession(j){
  sbSaveSession({
    access_token:j.access_token,
    refresh_token:j.refresh_token,
    expires_at:j.expires_at|| (Math.floor(Date.now()/1000)+(j.expires_in||3600)),
    user:j.user||{}
  });
  var owner='';
  try{ owner=localStorage.getItem(LS_OWNER)||''; }catch(e){}
  if(owner && owner!=='guest' && CLOUD.uid && owner!==CLOUD.uid && Object.keys(state.entries||{}).length){
    if(!window.confirm('이 기기에 다른 계정으로 쓴 기록이 남아 있어요.\n지우고 이 계정의 기록을 불러올까요?')){
      sbSaveSession(null);
      throw new Error('로그인을 취소했어요');
    }
    await clearLocalData();
  }
  try{ localStorage.setItem(LS_OWNER, CLOUD.uid); }catch(e){}
  showApp();
  qBadgeRefreshSoon(600);   /* #152 로그인한 직후에도 퀘스트 N 배지 */
  queueSync(function(){ return cloudSync(); });
}

/* ── 동기화 ── */
var syncQ=Promise.resolve();
function queueSync(fn){
  syncQ=syncQ.then(function(){ return fn(); }).catch(function(e){
    if(e && !e.network){ CLOUD.err=e.message||'동기화에 문제가 생겼어요'; }
    setPill('error', CLOUD.err||'동기화 오류'); updateCloudUI();
  });
  return syncQ;
}
async function pushProfileNow(){
  if(!CLOUD.session) return;
  try{ await syncMemoPhotos(); }catch(e){}
  try{ await syncRecipePhotos(); }catch(e){}
  var cats=state.categories.map(function(c){
    return {id:c.id, name:c.name, timer:!!c.timer, group:c.group, hidden:!!c.hidden, order:c.order};
  });
  var st=state.settings||{};
  var body={user_id:CLOUD.uid, settings:{child:{name:state.child.name||'', grade:state.child.grade||''}, categories:cats, bookshelf:(state.bookshelf||[]).map(function(b){
    return {id:b.id, key:b.key, title:b.title, author:b.author, coverUrl:b.coverUrl, dates:b.dates, extraCount:b.extraCount, updatedAt:b.updatedAt};
  }),
    shelfGroups:st.shelfGroups||[], shelfRemoved:strList(st.shelfRemoved,3000), shelfOverrides:st.shelfOverrides||{},
    shelfExtra:st.shelfExtra||{}, templates:st.templates||{},
    tplList:normTplItems(st.tplList), tplAt:Number(st.tplAt)||0,
    shelfLang:st.shelfLang||'all', videoGroup:st.videoGroup||'title', shelfAt:Number(st.shelfAt)||0,
    shelfRatings:normRatings(st.shelfRatings), shelfSort:st.shelfSort||'new', videoFilter:st.videoFilter||'all',
    wishlist:(st.wishlist||[]).map(function(w){
      return {id:w.id, type:w.type, title:w.title, channel:w.channel||'', folder:w.folder||'', url:w.url||'', note:w.note||'', coverUrl:w.coverUrl||'', createdAt:Number(w.createdAt)||0};
    }), wishAt:Number(st.wishAt)||0,
    memos:(st.memos||[]).map(function(m){
      return {id:m.id, title:m.title, body:m.body||'', folder:m.folder||'', photos:(m.photos||[]).slice(), collapsed:!!m.collapsed, pinned:!!m.pinned, updatedAt:Number(m.updatedAt)||0};
    }), memoAt:Number(st.memoAt)||0, memoPhotos:memoPhotoRefs(),
    recipes:(st.recipes||[]).map(function(r){
      return {id:r.id, title:r.title, folder:r.folder||'', url:r.url||'', ing:r.ing||'', note:r.note||'', thumb:r.thumb||'',
        photo:r.photo||'', cookedDates:(r.cookedDates||[]).slice(0,2000), createdAt:Number(r.createdAt)||0};
    }), recipeAt:Number(st.recipeAt)||0, recipeFolders:(st.recipeFolders||[]).slice(0,50),
    recipeSort:st.recipeSort||'new', recipePhotos:recipePhotoRefs(),
    growthRecords:(st.growthRecords||[]).map(function(g){
      return {id:g.id, date:g.date, h:(g.h==null? null:g.h), w:(g.w==null? null:g.w), bone:g.bone||'', memo:g.memo||'', at:Number(g.at)||0};
    }), growthAt:Number(st.growthAt)||0, growthSeed:Number(st.growthSeed)||0, growthBirth:gBirthDate(),
    expStar:normExpIds(st.expStar), expVisit:normExpVisit(st.expVisit), expPhotos:normExpPhotos(st.expPhotos),
    expAt:Number(st.expAt)||0, expCat:st.expCat||'', expRegion:st.expRegion||'', expStarOnly:!!st.expStarOnly, expSort:st.expSort||'cat',
    routines:normRoutines(st.routines), routinesAt:Number(st.routinesAt)||0,
    routinesCatV:Number(st.routinesCatV)||0
  }, updated_at:new Date().toISOString()};
  var r=await sbApi('/rest/v1/diary_profiles?on_conflict=user_id',{method:'POST',headers:{'Prefer':'resolution=merge-duplicates,return=minimal'},body:body});
  if(!r.ok) throw new Error(sbErrText(r));
  CLOUD.lastOk=Date.now(); CLOUD.err=''; setPill('synced'); updateCloudUI();
}
async function uploadPhoto(id, date){
  var rec=PhotoCache.get(id);
  if(!rec || !rec.blob) return state.photoRefs[id]||null;
  var path=CLOUD.uid+'/'+date+'/'+id+'.jpg';
  var enc=path.split('/').map(encodeURIComponent).join('/');
  var r=await sbApi('/storage/v1/object/diary-photos/'+enc,{
    method:'POST',
    headers:{'Content-Type':'image/jpeg','x-upsert':'true','cache-control':'max-age=3600'},
    body:rec.blob
  });
  if(!r.ok) throw new Error('사진을 클라우드에 올리지 못했어요');
  var ref=Object.assign({path:path, storage:'supabase'}, refThumbFields(state.photoRefs[id]));
  state.photoRefs[id]=ref;
  scheduleSave();
  return ref;
}
async function pushEntry(date){
  if(!CLOUD.session) return;
  setPill('syncing');
  try{
    var en=state.entries[date];
    if(!en){
      var dr=await sbApi('/rest/v1/diary_entries?user_id=eq.'+encodeURIComponent(CLOUD.uid)+'&entry_date=eq.'+encodeURIComponent(date),{method:'DELETE'});
      if(!dr.ok) throw new Error(sbErrText(dr));
      CLOUD.lastOk=Date.now(); setPill('synced'); updateCloudUI();
      return;
    }
    var sections=clone(en.sections), ids=[];
    Object.keys(sections).forEach(function(cid){ (sections[cid].p||[]).forEach(function(id){ ids.push(id); }); });
    var refs={};
    for(var i=0;i<ids.length;i++){
      var id=ids[i], ref=state.photoRefs[id];
      if(!ref || (!ref.path && !ref.url)){ try{ ref=await uploadPhoto(id,date); }catch(e){ ref=null; } }
      if(ref && ref.path) refs[id]=Object.assign({id:id, path:ref.path, storage:'supabase'}, refThumbFields(ref));
      else if(ref && ref.url){
        refs[id]=Object.assign({id:id, url:ref.url, storage:'url'}, refThumbFields(ref));
        if(ref.fallback) refs[id].fallback=ref.fallback;
        if(ref.title) refs[id].title=ref.title;
      }
    }
    var body={
      user_id:CLOUD.uid,
      entry_date:date,
      data:{sections:sections, savedAt:en.savedAt, photoRefs:refs, star: en.star? 1:0},
      updated_at:new Date().toISOString()
    };
    var r=await sbApi('/rest/v1/diary_entries?on_conflict=user_id,entry_date',{method:'POST',headers:{'Prefer':'resolution=merge-duplicates,return=minimal'},body:body});
    if(!r.ok) throw new Error(sbErrText(r));
    saveNow();
    CLOUD.lastOk=Date.now(); CLOUD.err=''; setPill('synced'); updateCloudUI();
  }catch(e){
    CLOUD.err=e.message||'저장하지 못했어요';
    setPill('error', CLOUD.err); updateCloudUI();
  }
}
async function pushAllEntries(){
  if(!CLOUD.session) return;
  setPill('syncing');
  var dates=Object.keys(state.entries);
  for(var i=0;i<dates.length;i++){ await pushEntry(dates[i]); }
  try{ await pushProfileNow(); }catch(e){}
  CLOUD.lastOk=Date.now(); setPill('synced'); updateCloudUI();
}
/* #141 구름과 양식 목록 합치기 — 마지막으로 바꾼 쪽을 따르고, 다르면 다시 올릴지 알려 준다 */
function mergeCloudTplList(cs){
  cs=cs||{};
  var cTp=Number(cs.tplAt)||0, lTp=Number(state.settings.tplAt)||0;
  var cTpList=normTplItems(cs.tplList);
  if(!cTpList.length) cTpList=tplItemsFrom(cs.templates, 'tpC');
  var lTpList=normTplItems(state.settings.tplList);
  if(!lTpList.length) lTpList=tplItemsFrom(state.settings.templates, 'tpL');
  if(cTp>lTp || (!lTpList.length && cTpList.length)){
    state.settings.tplList=cTpList;
    state.settings.tplAt=cTp||lTp;
    tplSyncLegacy();
    return false;
  }
  if(cTp<lTp) return true;
  return JSON.stringify(lTpList)!==JSON.stringify(cTpList);
}
async function mergeCloud(profRow, rows){  var cloudDates={}, push=[], needProfilePush=false;
  if(profRow && profRow.settings && typeof profRow.settings==='object'){
    var cs=profRow.settings;
    if(cs.child && typeof cs.child==='object'){
      state.child={name:String(cs.child.name||''), grade:String(cs.child.grade||'')};
    }
    if(Array.isArray(cs.categories) && cs.categories.length){
      state.categories=normalizeState({categories:cs.categories}).categories;
    }
    if(Array.isArray(cs.bookshelf)){
      var cloudBooks=normalizeBookshelf(cs.bookshelf);
      var mergedBooks=mergeBookshelf(state.bookshelf, cloudBooks);
      state.bookshelf=mergedBooks;
      if(JSON.stringify(mergedBooks.map(bookSig))!==JSON.stringify(cloudBooks.map(bookSig))) needProfilePush=true;
    } else if((state.bookshelf||[]).length){
      needProfilePush=true;
    }
    /* 책장 표시 설정(병합·숨김·이름·양식·별점) — 더 최근에 바꿔 둔 쪽을 따른다 */
    var cloudAt=Number(cs.shelfAt)||0, localAt=Number(state.settings.shelfAt)||0;
    if(cloudAt>localAt){
      applyCloudShelfSettings(cs);
    } else if(cloudAt<localAt || shelfSettingsSig()!==cloudShelfSig(cs)){
      needProfilePush=true;
    }
    /* 위시리스트 · 메모장 — 마지막으로 바뀐 쪽을 따른다(삭제도 그대로 전해지게) */
    var cw=Number(cs.wishAt)||0, lw=Number(state.settings.wishAt)||0;
    var cwList=normWishlist(cs.wishlist), lwList=normWishlist(state.settings.wishlist);
    if(cw>lw){ state.settings.wishlist=cwList; state.settings.wishAt=cw; }
    else if(cw<lw || JSON.stringify(lwList)!==JSON.stringify(cwList)) needProfilePush=true;
    var cm=Number(cs.memoAt)||0, lm=Number(state.settings.memoAt)||0;
    var cmList=normMemos(cs.memos), lmList=normMemos(state.settings.memos);
    if(cm>lm){ state.settings.memos=cmList; state.settings.memoAt=cm; }
    else if(cm<lm || JSON.stringify(lmList)!==JSON.stringify(cmList)) needProfilePush=true;
    var cMP=normRefMap(cs.memoPhotos);
    Object.keys(cMP).forEach(function(id){ if(!state.photoRefs[id]) state.photoRefs[id]=cMP[id]; });
    /* 🍳 레시피 — 마지막으로 바뀐 쪽을 따른다 */
    var cr=Number(cs.recipeAt)||0, lr=Number(state.settings.recipeAt)||0;
    var crList=normRecipes(cs.recipes), lrList=normRecipes(state.settings.recipes);
    if(cr>lr){
      state.settings.recipes=crList; state.settings.recipeAt=cr;
      if(Array.isArray(cs.recipeFolders)) state.settings.recipeFolders=strList(cs.recipeFolders,50);
    } else if(cr<lr || JSON.stringify(lrList)!==JSON.stringify(crList)) needProfilePush=true;
    if(/^(new|count|recent|never)$/.test(String(cs.recipeSort||'')) && !state.settings.recipeSort) state.settings.recipeSort=cs.recipeSort;
    /* #96 단골 루틴 — 마지막으로 바꾼 쪽 */
    var cRt=Number(cs.routinesAt)||0, lRt=Number(state.settings.routinesAt)||0;
    var cRtList=normRoutines(cs.routines), lRtList=normRoutines(state.settings.routines);
    if(cRt>lRt){ state.settings.routines=cRtList; state.settings.routinesAt=cRt; }
    else if(cRt<lRt || JSON.stringify(lRtList)!==JSON.stringify(cRtList)) needProfilePush=true;
    /* #163 구름 쪽이 이미 영역별로 나눠 둔 목록이면 다시 나누지 않는다 */
    if(Number(cs.routinesCatV)>=163 && !(Number(state.settings.routinesCatV)>=163)) state.settings.routinesCatV=163;
    /* #141 양식 여러 개 — 마지막으로 바꾼 쪽 (구름에 목록이 없으면 예전 단일 양식에서) */
    if(mergeCloudTplList(cs)) needProfilePush=true;
    var cRP=normRefMap(cs.recipePhotos);
    Object.keys(cRP).forEach(function(id){ if(!state.photoRefs[id]) state.photoRefs[id]=cRP[id]; });
    /* 📏 성장 기록 — 마지막으로 바꾼 쪽을 따른다 */
    var cE=Number(cs.expAt)||0, lE=Number(state.settings.expAt)||0;
    var cStar=normExpIds(cs.expStar), lStar=normExpIds(state.settings.expStar);
    var cVisit=normExpVisit(cs.expVisit), lVisit=normExpVisit(state.settings.expVisit);
    if(cE>lE){
      state.settings.expStar=cStar; state.settings.expVisit=cVisit; state.settings.expAt=cE;
    } else if(cE<lE || JSON.stringify(lStar)!==JSON.stringify(cStar) || JSON.stringify(lVisit)!==JSON.stringify(cVisit)) needProfilePush=true;
    var cEP=normExpPhotos(cs.expPhotos);
    Object.keys(cEP).forEach(function(id){
      if(!state.settings.expPhotos) state.settings.expPhotos={};
      if(!state.settings.expPhotos[id]) state.settings.expPhotos[id]=cEP[id];
    });
    var cg=Number(cs.growthAt)||0, lg=Number(state.settings.growthAt)||0;
    var cgList=normGrowthRecords(cs.growthRecords), lgList=normGrowthRecords(state.settings.growthRecords);
    if(cg>lg || (cg>0 && Number(cs.growthSeed) && growthIsSeedOnly())){
      /* 다른 기기에서 이미 성장 기록을 쓰고 있었다면(시드만 있는 새 기기) 클라우드 쪽을 따른다 */
      state.settings.growthRecords=cgList; state.settings.growthAt=cg||lg;
      if(Number(cs.growthSeed)) state.settings.growthSeed=Number(cs.growthSeed);
      if(cg<lg) needProfilePush=true;
    } else if(cg<lg || JSON.stringify(lgList)!==JSON.stringify(cgList)) needProfilePush=true;
  } else {
    try{ await pushProfileNow(); }catch(e){}
  }
  (rows||[]).forEach(function(row){
    var d=String(row.entry_date||'');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    cloudDates[d]=true;
    var data=(row.data&&typeof row.data==='object')? row.data : {};
    if(data.photoRefs && typeof data.photoRefs==='object'){
      Object.keys(data.photoRefs).forEach(function(id){
        var ref=data.photoRefs[id];
        if(ref && ref.path){
          state.photoRefs[id]=Object.assign({path:String(ref.path), storage:'supabase'}, refThumbFields(ref));
          if(!PhotoCache.has(id)) PhotoCache.set(id,{url:'', remote:true});
        } else if(ref && typeof ref.url==='string' && /^https?:\/\//i.test(ref.url)){
          var o={url:ref.url, storage:'url'};
          if(typeof ref.fallback==='string' && /^https?:\/\//i.test(ref.fallback)) o.fallback=ref.fallback;
          if(typeof ref.title==='string' && ref.title) o.title=ref.title;
          Object.assign(o, refThumbFields(ref));
          state.photoRefs[id]=o;
          var cur=PhotoCache.get(id);
          if(!cur || !cur.url) PhotoCache.set(id,{url:ref.url, remoteUrl:true, fallback:o.fallback});
        }
      });
    }
    var secs=normalizeSections(data.sections, true);
    if(!Object.keys(secs).length) return;
    var cloudSaved=Number(data.savedAt)|| (row.updated_at? Date.parse(row.updated_at):0) || 0;
    var local=state.entries[d];
    var localSaved=local? (Number(local.savedAt)||0) : 0;
    /* #130 이 기기에서 방금 쓴 글(임시저장본)이 구름보다 새것이면 구름 것으로 덮지 않는다 */
    var dr=state.drafts[d];
    if(dr && (Number(dr.at)||0)>cloudSaved){
      if(!local) state.entries[d]={sections:normalizeSections(dr.sections,true), savedAt:Number(dr.at)||Date.now(), star: dr.star? 1:0};
      return;   /* 지금 쓰는 중 — 다음 자동 저장이 확정해 올린다 */
    }
    if(!local || cloudSaved>=localSaved) state.entries[d]={sections:secs, savedAt:cloudSaved, star: data.star? 1:0};
    else push.push(d);
  });
  Object.keys(state.entries).forEach(function(d){ if(!cloudDates[d]) push.push(d); });
  state.savedAt=Date.now();
  hydratePhotoRefs();
  await saveNow();
  /* 편집 중인 임시저장 내용은 건드리지 않는다 */
  renderHeader(); renderCalendar(); loadView(); renderCatChips(); syncRangeUI(); renderRead(); renderShelf(); renderMemo(); renderFood(); applyTip();
  if(!current || !state.drafts[current.date]){ loadEditor(selected); renderWrite(); updateDraftBadge(); }
  for(var i=0;i<push.length;i++){ await pushEntry(push[i]); }
  if(needProfilePush){ try{ await pushProfileNow(); }catch(e){} }
}
async function cloudSync(){
  if(!CLOUD.session) return;
  setPill('syncing');
  try{
    var uid=encodeURIComponent(CLOUD.uid);
    var pr=await sbApi('/rest/v1/diary_profiles?select=settings,updated_at&user_id=eq.'+uid);
    if(!pr.ok) throw new Error(sbErrText(pr));
    var er=await sbApi('/rest/v1/diary_entries?select=entry_date,data,updated_at&user_id=eq.'+uid);
    if(!er.ok) throw new Error(sbErrText(er));
    await mergeCloud(Array.isArray(pr.data)? pr.data[0]:null, Array.isArray(er.data)? er.data:[]);
    CLOUD.lastOk=Date.now(); CLOUD.err=''; CLOUD.pulled=true;
    setPill('synced'); updateCloudUI();
  }catch(e){
    CLOUD.err=e.message||'동기화하지 못했어요';
    setPill('error', CLOUD.err); updateCloudUI();
  }
}
async function clearLocalData(){
  state=defaultState();
  try{ qClearCache(); }catch(e){}   /* #193 퀘스트 메모리 상태·기기 캐시도 함께 삭제 */
  try{ hotDraftClear(); }catch(e){}   /* 쓰던 글의 임시 사본(핫 드래프트)도 남기지 않는다 */
  PhotoCache.forEach(function(r){ if(r&&r.url&&r.url.indexOf('blob:')===0){ try{ URL.revokeObjectURL(r.url); }catch(e){} } });
  PhotoCache.clear();
  try{ localStorage.removeItem(LS_STATE); localStorage.removeItem(LS_PHOTOS); }catch(e){}
  if(idb){
    try{ await idbDel('kv','state'); }catch(e){}
    try{
      var rows=await idbGetAll('photos');
      for(var i=0;i<(rows||[]).length;i++){ try{ await idbDel('photos', rows[i].id); }catch(e){} }
    }catch(e){}
  }
  selected=todayStr();
  var d=parseYmd(selected); viewY=d.getFullYear(); viewM=d.getMonth();
  loadEditor(selected);
  renderAll();
}

/* ── 로그아웃(이 기기 / 모든 기기) ── */
async function doSignOutRemote(global){
  if(!CLOUD.session) return true;
  var token=CLOUD.session.access_token;
  try{
    var r=await fetch(SB_URL+'/auth/v1/logout'+(global?'?scope=global':''),{
      method:'POST', headers:{apikey:SB_KEY, Authorization:'Bearer '+token}
    });
    return r.ok;
  }catch(e){ return false; }
}
async function cloudLogout(){
  if(!CLOUD.session){ openGate(false); return; }
  if(!window.confirm('로그아웃할까요?\n\n이 기기에 저장된 사본은 지우고 로그인 화면으로 돌아가요.\n기록과 사진은 클라우드에 그대로 있고, 다시 로그인하면 그대로 불러옵니다.')) return;
  $('appRoot').hidden=true; $('authGate').hidden=false; document.title='학습 · 성장 다이어리';
  var ok=await doSignOutRemote(false);
  sbSaveSession(null);
  try{ localStorage.setItem(LS_OWNER,''); }catch(e){}
  closeSheet();
  await clearLocalData();
  openGate(false, ok? '로그아웃했어요. 다시 로그인하면 클라우드에서 그대로 불러옵니다.' : '로그아웃했어요(서버 응답은 확인하지 못했어요).', ok?'ok':'err');
  toast('로그아웃했어요');
}
async function cloudLogoutAll(){
  if(!CLOUD.session){ openGate(false); return; }
  if(!window.confirm('모든 기기에서 로그아웃할까요?\n\n폰·컴퓨터·다른 브라우저까지 모두 로그아웃되고, 이 기기에 저장된 사본도 지워집니다.\n기록은 클라우드에 그대로 있고, 다시 로그인하면 그대로 불러옵니다.')) return;
  $('appRoot').hidden=true; $('authGate').hidden=false; document.title='학습 · 성장 다이어리';
  var ok=await doSignOutRemote(true);
  sbSaveSession(null);
  try{ localStorage.setItem(LS_OWNER,''); }catch(e){}
  closeSheet();
  await clearLocalData();
  openGate(false, ok? '모든 기기에서 로그아웃되었습니다. 다시 로그인하면 클라우드에서 그대로 불러옵니다.' : '이 기기에서는 로그아웃했지만, 다른 기기 해제는 서버 응답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.', ok?'ok':'err');
  toast(ok? '모든 기기에서 로그아웃되었습니다':'로그아웃했어요');
}

/* ── 사진 URL (버킷 서명 URL + 외부 표지 URL, 메모리 캐시) ── */
function hydratePhotoRefs(){
  var refs=state.photoRefs||{};
  Object.keys(refs).forEach(function(id){
    var ref=refs[id];
    if(!ref || !ref.url) return;
    var cur=PhotoCache.get(id);
    if(!cur || !cur.url) PhotoCache.set(id, {url:ref.url, remoteUrl:true, fallback:ref.fallback});
  });
}
function photoUrl(id){
  var r=PhotoCache.get(id);
  if(r && r.url && !(r.exp && Date.now()>r.exp-300000)) return r.url;
  var ref=state.photoRefs[id];
  if(ref && ref.url) return ref.url;
  if(ref && ref.path && CLOUD.session) refreshPhotoUrl(id);
  return r? (r.url||'') : '';
}
function photoImgHTML(id, alt, attrs){
  var u=photoUrl(id);
  if(!u) return '<div class="thumb loading" role="img" aria-label="사진 불러오는 중">⏳</div>';
  var ref=state.photoRefs[id]||{};
  var fb=(ref.fallback && ref.fallback!==u)? ' onerror="this.onerror=null;this.src=\''+esc(ref.fallback)+'\'"' : '';
  return '<img src="'+esc(u)+'" data-pid="'+esc(id)+'" alt="'+esc(alt)+'"'+(attrs? ' '+attrs : '')+fb+'>';
}
/* #107 사진이 화면에 뜰 때 가로세로 비율을 읽어 둔다 — 저장값(ar)이 없는 
   예전 사진도 '자동' 배치가 비율대로 자리를 잡게 한다 (보기 화면에서만 다시 그린다) */
function notePhotoImgAR(img){
  try{
    var id=(img && img.getAttribute)? img.getAttribute('data-pid') : '';
    if(!id || !img.naturalWidth || !img.naturalHeight) return;
    var ref=state.photoRefs? state.photoRefs[id] : null;
    if(ref && normPhotoAR(ref.ar)) return;              /* 이미 저장된 비율이 있으면 그대로 */
    var ar=normPhotoAR(img.naturalWidth/img.naturalHeight);
    if(!ar) return;
    var prev=PHOTO_AR[id];
    if(prev && Math.abs(prev-ar)<0.06) return;
    PHOTO_AR[id]=ar;
    if(activeTab!=='read' || kidOpen || sheetEl) return;
    var secs=(state.entries[selected]&&state.entries[selected].sections)||{}, hit=false;
    Object.keys(secs).forEach(function(cid){
      var s=secs[cid];
      if(!hit && s && s.pla==='auto' && (s.p||[]).indexOf(id)>=0) hit=true;
    });
    if(!hit) return;
    clearTimeout(arNoteTimer);
    arNoteTimer=setTimeout(function(){ try{ if(activeTab==='read') renderRead(); }catch(e){} }, 300);
  }catch(e){}
}
function refreshPhotoUrl(id){
  var ref=state.photoRefs[id];
  if(!ref||!ref.path||!CLOUD.session||photoRefreshBusy[id]) return;
  photoRefreshBusy[id]=true;
  var enc=String(ref.path).split('/').map(encodeURIComponent).join('/');
  sbApi('/storage/v1/object/sign/diary-photos/'+enc,{method:'POST',body:{expiresIn:3600}})
    .then(function(r){
      if(r.ok && r.data && r.data.signedURL){
        var prev=PhotoCache.get(id)||{};
        PhotoCache.set(id,{url:SB_URL+'/storage/v1'+r.data.signedURL, blob:prev.blob, exp:Date.now()+3300*1000, remote:true});
        schedulePhotoRerender();
      }
    })
    .catch(function(){})
    .then(function(){ delete photoRefreshBusy[id]; });
}
function schedulePhotoRerender(){
  clearTimeout(photoRerenderTimer);
  photoRerenderTimer=setTimeout(function(){
    if($('appRoot').hidden) return;
    if(activeTab==='read') renderRead();
    else if(activeTab==='shelf') renderShelf();
    else if(activeTab==='food') renderFood();
    if(kidOpen) renderKid();
    else renderSections();
  }, 350);
}

/* ── 상태 표시 ── */
function setPill(kind,msg){
  var el=$('cloudPill'); if(!el) return;
  if(!CLOUD.session){
    el.textContent='☁️ 로그인'; el.className='cloud-pill';
    el.title='로그인하면 폰과 컴퓨터가 자동으로 동기화돼요';
    return;
  }
  if(kind==='syncing'){ el.textContent='⏳ 저장 중'; el.className='cloud-pill syncing'; el.title='클라우드에 저장하는 중'; }
  else if(kind==='error'){ el.textContent='⚠️ 동기화 오류'; el.className='cloud-pill err'; el.title=msg||'동기화 오류'; }
  else { el.textContent='☁️ 동기화됨'; el.className='cloud-pill'; el.title=(CLOUD.email||'')+' · 마지막 '+fmtStamp(CLOUD.lastOk); }
}
function updateCloudUI(){
  var el=document.getElementById('cloudInfo');
  if(!el) return;
  if(CLOUD.session){
    el.innerHTML='<div class="stat-line"><span>로그인</span><b>'+esc(CLOUD.email||'')+'</b></div>'
      +'<div class="stat-line"><span>동기화</span><b>'+(CLOUD.err? '오류' : '자동 동기화 켜짐')+'</b></div>'
      +'<div class="stat-line"><span>마지막 동기화</span><b>'+esc(fmtStamp(CLOUD.lastOk))+'</b></div>'
      +(CLOUD.err? '<p class="hint" style="margin-top:7px;color:#a83b3b">'+esc(CLOUD.err)+'</p>' : '');
  } else {
    el.innerHTML='<div class="stat-line"><span>상태</span><b>로그인 안 됨</b></div>'
      +'<p class="hint" style="margin-top:7px">로그인하면 폰과 컴퓨터가 같은 기록을 봐요. 지금은 이 기기에만 저장되고 있어요.</p>';
  }
}

/* ── 게이트 ── */
function setGateMsg(text,kind){
  var el=$('gateMsg'); if(!el) return;
  el.hidden=false;
  el.className='gate-msg'+(kind==='err'?' err':'');
  el.textContent=text;
}
function clearGateMsg(){ var el=$('gateMsg'); if(el){ el.hidden=true; el.textContent=''; } }
function setGateMode(m){
  gateMode=m;
  var isUp=(m==='up'), isReset=(m==='reset'), isRec=(m==='recover');
  var tabs=document.querySelector('.gate-tabs'); if(tabs) tabs.hidden=isReset||isRec;
  $('gateForm').hidden=isRec;
  $('gateRecoverForm').hidden=!isRec;
  $('gatePwField').hidden=isReset;
  $('gateNote').hidden=isReset||isRec;
  $('gateGuest').hidden=isRec;
  $('gateForgot').hidden=isUp||isRec;
  $('gateForgot').textContent=isReset? '← 로그인으로 돌아가기' : '비밀번호를 잊으셨나요?';
  $('gateTabIn').classList.toggle('on', !isUp);
  $('gateTabUp').classList.toggle('on', isUp);
  $('gateTabIn').setAttribute('aria-selected', (!isUp&&!isReset&&!isRec)?'true':'false');
  $('gateTabUp').setAttribute('aria-selected', isUp?'true':'false');
  $('gateSubmit').textContent = isReset? '재설정 메일 보내기' : (isUp? '회원가입':'로그인');
  $('gatePw').setAttribute('autocomplete', isUp? 'new-password':'current-password');
  $('gatePw').placeholder = isUp? '6자 이상' : '비밀번호';
  $('gateSub').textContent = isRec? '🔑 새 비밀번호 설정'
    : isReset? '가입한 이메일로 재설정 링크를 보내 드려요'
    : (isUp? '이메일과 비밀번호만 넣으면 바로 시작할 수 있어요' : '로그인하면 폰과 컴퓨터가 자동으로 동기화돼요');
}
/* 로그인 전에는 앱 화면(아이 이름·학년·기록)이 DOM에 남지 않도록 비워 둔다 */
var appRendered=false;
var kidResume='';        /* #170 게이트에 가려지기 전에 열려 있던 래니😚 탭 */
function resumeKidPage(){
  if(!kidResume) return;
  var t=kidTabName(kidResume); kidResume='';
  kidOpen=true; kidTab=t; renderKid();
}
function lockAppForGate(){
  try{
    var ct=$('childTitle'); if(ct) ct.innerHTML='나의 학습노트';
    var m=$('mascot'); if(m) m.textContent='✏️';
    document.title='학습 · 성장 다이어리';
    ['qBody','sections','readContent','shelfBody','shelfSum','wishBody','wishFolds','memoBody','memoDetail','memoFolds','memoSum','cumStats','todayTable','todayStats','weekTable','calGrid','jumpBar','viewCatChips','rangeInfo','shSubTabs','vtCal','wtCal','recipeBody','recipeFolds','recipeSum','expBody','expCat','expRegion','expSum','wtMini','vtMini','growthTop','growthCards','growthChart','growthBone','growthList','kidName','kidSub'].forEach(function(id){
      var el=$(id); if(el) el.innerHTML='';
    });
    memoOpenId='';
    memoOrderMode=false;
    document.body.classList.remove('memo-order','shelf-sel','sel-mode');
    shelfSelectMode=false; shelfSel={};
    var mob=$('memoOrderBar'); if(mob) mob.hidden=true;
    /* #170 게이트가 앱을 잠글 때(새로고침·딥링크) 열려 있던 래니😚 탭을 기억해 뒀다가 로그인·게스트 뒤에 되살린다 */
    if(kidOpen && kidTab) kidResume=kidTab;
    if($('kidPage')) $('kidPage').hidden=true;
    kidOpen=false;
    var dc=$('draftBadge'); if(dc) dc.hidden=true;
  }catch(e){}
  appRendered=false;
}
function ensureAppRendered(){
  if(appRendered) return;
  appRendered=true;
  try{ renderAll(); }catch(e){}
}
function openGate(fromApp,msg,kind){
  $('authGate').hidden=false;
  $('appRoot').hidden=true;
  document.title='학습 · 성장 다이어리';
  $('gateClose').hidden=!fromApp;
  if(!fromApp){ $('gateEmail').value=''; $('gatePw').value=''; lockAppForGate(); }
  if(!pendingRecovery) setGateMode(gateMode==='reset'||gateMode==='up'? gateMode : 'in');
  if(msg) setGateMsg(msg, kind==='err'?'err':'ok'); else clearGateMsg();
  setPill();
}
function showApp(){
  $('authGate').hidden=true;
  $('appRoot').hidden=false;
  ensureAppRendered();
  try{ resumeKidPage(); }catch(e){}
  try{ if(activeTab==='quest') renderQuest(); }catch(e){}
  setPill();
  updateCloudUI();
  try{ syncStickyTop(); }catch(e){}
}
function startGuest(){
  $('authGate').hidden=true;
  $('appRoot').hidden=false;
  ensureAppRendered();
  try{ resumeKidPage(); }catch(e){}
  try{ if(!CLOUD.session) qClearCache(); }catch(e){}   /* #193 비로그인 — 남은 퀘스트 캐시 삭제 */
  try{ if(activeTab==='quest') renderQuest(); }catch(e){}
  try{ if(!localStorage.getItem(LS_OWNER)) localStorage.setItem(LS_OWNER,'guest'); }catch(e){}
  setPill();
  toast('로그인 없이 이 기기에만 저장돼요');
}
async function submitGate(e){
  if(e) e.preventDefault();
  if(gateBusy||gateMode==='recover') return;
  var email=$('gateEmail').value.trim();
  var pw=$('gatePw').value;
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ setGateMsg('이메일 주소를 정확히 입력해 주세요','err'); $('gateEmail').focus(); return; }
  if(gateMode==='reset'){
    gateBusy=true;
    var b0=$('gateSubmit');
    b0.disabled=true; b0.textContent='보내는 중…';
    setGateMsg('재설정 메일을 보내는 중이에요…','ok');
    try{
      await cloudSendRecovery(email);
      setGateMode('in');
      setGateMsg('재설정 메일을 보냈어요! 메일함(스팸함 포함)에서 링크를 눌러 새 비밀번호를 정해 주세요.','ok');
    }catch(err){ setGateMsg(err.message||'메일을 보내지 못했어요','err'); }
    finally{ gateBusy=false; b0.disabled=false; setGateMode(gateMode); }
    return;
  }
  if(pw.length<6){ setGateMsg('비밀번호는 6자 이상으로 해 주세요','err'); $('gatePw').focus(); return; }
  gateBusy=true;
  var btn=$('gateSubmit'); var label=btn.textContent;
  btn.disabled=true; btn.textContent=(gateMode==='up'?'가입 중…':'로그인 중…');
  setGateMsg(gateMode==='up'?'계정을 만드는 중이에요…':'확인하는 중이에요…','ok');
  try{
    if(gateMode==='up'){
      var r=await cloudSignUp(email,pw);
      if(r==='confirm'){
        setGateMode('in');
        setGateMsg('가입은 됐어요! 이메일로 온 인증 메일의 링크를 눌러 주세요. 그 뒤 이 화면에서 로그인하면 됩니다.','ok');
        $('gatePw').value='';
      } else { clearGateMsg(); toast('가입 완료! 이제 폰과 컴퓨터가 자동으로 동기화돼요'); }
    } else {
      await cloudSignIn(email,pw);
      clearGateMsg();
      toast('로그인했어요 · 기록을 불러오는 중');
    }
  }catch(err){ setGateMsg(err.message||'문제가 생겼어요','err'); }
  finally{ gateBusy=false; btn.disabled=false; setGateMode(gateMode); }
}
function parseHashAuth(){
  var h=String(location.hash||'');
  if(h.length<2) return null;
  var q=h.charAt(0)==='#'? h.slice(1):h;
  var o={};
  q.split('&').forEach(function(kv){
    var i=kv.indexOf('='); if(i<0) return;
    try{ o[decodeURIComponent(kv.slice(0,i))]=decodeURIComponent(kv.slice(i+1).replace(/\+/g,' ')); }catch(e){}
  });
  return o;
}
function handleRecoveryRedirect(o){
  pendingRecovery=o;
  try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){}
  $('authGate').hidden=false;
  $('appRoot').hidden=true;
  $('gateClose').hidden=true;
  clearGateMsg();
  setGateMode('recover');
  setGateMsg('메일 링크로 확인됐어요. 새 비밀번호를 정해 주세요.','ok');
  setPill();
  setTimeout(function(){ var el=$('recPw'); if(el) el.focus(); }, 120);
}
async function submitRecovery(e){
  if(e) e.preventDefault();
  if(gateBusy||!pendingRecovery) return;
  var p1=$('recPw').value, p2=$('recPw2').value;
  if(p1.length<6){ setGateMsg('비밀번호는 6자 이상으로 해 주세요','err'); $('recPw').focus(); return; }
  if(p1!==p2){ setGateMsg('두 비밀번호가 서로 달라요. 다시 확인해 주세요','err'); $('recPw2').focus(); return; }
  gateBusy=true;
  var btn=$('recSubmit'); var label=btn.textContent;
  btn.disabled=true; btn.textContent='바꾸는 중…';
  setGateMsg('비밀번호를 바꾸는 중이에요…','ok');
  try{
    var res, text;
    try{
      res=await fetch(SB_URL+'/auth/v1/user',{
        method:'PUT',
        headers:{apikey:SB_KEY, Authorization:'Bearer '+pendingRecovery.access_token, 'Content-Type':'application/json'},
        body:JSON.stringify({password:p1})
      });
      text=await res.text();
    }catch(err){ throw new Error('인터넷 연결을 확인해 주세요'); }
    var j=null; try{ j=text?JSON.parse(text):null; }catch(err){}
    if(!res.ok) throw new Error(authErrText(j));
    var o=pendingRecovery; pendingRecovery=null;
    $('recPw').value=''; $('recPw2').value='';
    clearGateMsg();
    await adoptSession({
      access_token:o.access_token,
      refresh_token:o.refresh_token,
      expires_at:Number(o.expires_at)||undefined,
      user:j||{}
    });
    toast('비밀번호를 바꿨어요 · 새 비밀번호로 로그인됐습니다');
  }catch(err){ setGateMsg(err.message||'비밀번호를 바꾸지 못했어요','err'); }
  finally{ gateBusy=false; btn.disabled=false; btn.textContent=label; }
}
function startCloudHeartbeat(){
  setInterval(function(){
    if(!CLOUD.session) return;
    var s=CLOUD.session, now=Math.floor(Date.now()/1000);
    if(s.expires_at && s.expires_at-300<now){ sbRefresh().catch(function(){}); }
  }, 4*60*1000);
  window.addEventListener('online', function(){
    if(CLOUD.session) queueSync(function(){ return cloudSync(); });
  });
}
async function cloudInit(){
  var o=parseHashAuth();
  if(o && o.type==='recovery' && o.access_token){ handleRecoveryRedirect(o); return; }
  var s=sbLoadSession();
  if(s){
    CLOUD.session=s;
    CLOUD.uid=(s.user&&s.user.id)||'';
    CLOUD.email=(s.user&&s.user.email)||'';
    showApp();
    setPill('syncing');
    queueSync(function(){ return cloudSync(); });
    return;
  }
  openGate(false);
}
function bindCloudEvents(){
  $('gateForm').addEventListener('submit', submitGate);
  $('gateRecoverForm').addEventListener('submit', submitRecovery);
  $('gateTabIn').addEventListener('click', function(){ setGateMode('in'); clearGateMsg(); });
  $('gateTabUp').addEventListener('click', function(){ setGateMode('up'); clearGateMsg(); });
  $('gateForgot').addEventListener('click', function(){
    clearGateMsg();
    setGateMode(gateMode==='reset'? 'in':'reset');
    var el=$('gateEmail'); if(el) el.focus();
  });
  $('gateGuest').addEventListener('click', startGuest);
  $('gateClose').addEventListener('click', startGuest);
  $('cloudPill').addEventListener('click', function(){
    if(CLOUD.session) openSettings(); else openGate(true);
  });
}
var Cloud={
  signedIn:function(){ return !!CLOUD.session; },
  pushEntry:function(date){ if(!CLOUD.session) return; queueSync(function(){ return pushEntry(date); }); },
  pushProfile:function(){ if(!CLOUD.session) return; queueSync(function(){ return pushProfileNow(); }); },
  pushAll:function(){ if(!CLOUD.session) return; queueSync(function(){ return pushAllEntries(); }); },
  sync:function(){ if(!CLOUD.session) return; queueSync(function(){ return cloudSync(); }); },
  deletePhoto:function(id){
    var ref=state.photoRefs[id];
    if(!ref) return;
    delete state.photoRefs[id];
    if(ref.url && !ref.path) return;   /* 외부 표지 URL은 버킷에 올린 파일이 없어요 */
    if(!CLOUD.session) return;
    var enc=String(ref.path).split('/').map(encodeURIComponent).join('/');
    queueSync(function(){ return sbApi('/storage/v1/object/diary-photos/'+enc,{method:'DELETE'}); });
  }
};

var QST = {state:null, rev:0, at:0, err:'', busy:false, misBusy:false, draftMissions:[], draftVals:{}, misDirty:false,
  mutSeq:0,   /* #198 낙관적 반영이 일어날 때마다 +1 — 뒤늦은 서버 응답이 최신 화면을 덮지 않게 */
  misOrder:null, justPaid:[],   /* #165 ↑↓ 로 바꾼 순서(저장 전) · 이번에 확인한 미션(편지함에 ↩️ 바로 보이게) */
  binDrafts:[], binDirty:false,   /* #166 📦 미션 임시보관함 — 저장 전 새 줄 · 저장 안 된 변경 */
  binFoldOv:{}, binFoldEdit:null, binFoldOpen:{}, binMigBusy:false,   /* #200 📦 요일별 폴더 — 저장 전 옮긴 위치 · 폴더 추가/삭제 · 접기 상태 · 마이그레이션 */
  colorOv:{}, binColOv:{},   /* #180 🎨 미션별 6색 — 아직 저장 전에 고른 색(서버 값을 다시 받아도 지킨다) */
  lifeBusy:false,   /* #175 🌿 생활 루틴 확인 처리 중 */
  rpHintBusy:false, /* #192 💡 Reading Planet 한글 힌트 스위치 저장 중 */
  mealPick:{},      /* #188 🍚 밥 — 엄마가 칩으로 고른 점수(요청 id → P). 다시 그려도 선택이 유지된다 */
  open:{hist:false, deck:false, mis:true, bin:false, sleep:false, appeals:null, award:false, goalMore:false, reqPast:false, reqPastGive:'', done:false, units:{}, hj:false, hjGroups:{}, hjEdit:'', hjAdd:false, hjDel:false}};   /* #195 📋 오늘의 미션은 기본 펼침 */
/* #161 ‘＋ 미션’은 서버로 바로 보내지 않는다 — QST.draftMissions 에 빈 줄만 담아 두고
   ‘저장’을 눌렀을 때 한 번에 서버에 보낸다(그 전엔 아이 앱에 보이지 않는다). */

/* ══ #193 🔐 로그아웃·비로그인 — 퀘스트 메모리 상태와 기기에 남은 퀘스트 캐시를 모두 비운다 ══
   - QST.state(포인트·미션·내역·단어장…)를 null 로 되돌리고, localStorage 의 퀘스트 캐시 키(⭐ 즐겨찾기 등)도 지운다.
   - 로그아웃(이 기기·모든 기기)·로그인 만료·계정 전환(clearLocalData)에서 함께 불리고,
     비로그인 상태로 퀘스트 탭을 그릴 때도 한 번 더 비운 뒤 ‘로그인하면 퀘스트를 불러올 수 있어요’ 카드만 보여 준다. */
var Q_CACHE_KEYS = ['ld_quest_favs', 'ld_quest_bin_ui'];
/* 메모리(QST)와 퀘스트 화면만 비운다 — 저장된 세션이 아직 안 읽힌 첫 화면(부트)에서는 로컬 캐시는 건드리지 않는다 */
function qResetMem(){
  try{
    QST.state = null; QST.rev = 0; QST.at = 0; QST.err = ''; QST.busy = false;
    QST.mutSeq = 0;   /* #198 뒤늦은 서버 응답 채택 방지 */
    QST.misBusy = false; QST.draftMissions = []; QST.draftVals = {}; QST.misDirty = false;
    QST.misOrder = null; QST.justPaid = []; QST.binDrafts = []; QST.binDirty = false;
    QST.binFoldOv = {}; QST.binFoldEdit = null; QST.binFoldOpen = {}; QST.binMigBusy = false;   /* #200 */
    QST.colorOv = {}; QST.binColOv = {}; QST.lifeBusy = false; QST.rpHintBusy = false;
    QST.mealPick = {}; QST.misUn = {}; QST.noKeep = false; QST.affTheme = 0; QST.affPick = '';
    QST.open.mis = true; QST.open.hist = false; QST.open.deck = false; QST.open.bin = false;   /* #195 기본 펼침 */
    QST.open.sleep = false; QST.open.award = false; QST.open.goalMore = false; QST.open.reqPast = false;
    QST.open.done = false; QST.open.hj = false; QST.open.hjEdit = ''; QST.open.hjAdd = false; QST.open.hjDel = false;
    QST.open.appeals = null; QST.open.reqPastGive = '';
  }catch(e){}
  /* #205 📦 미션 임시보관함 접힘 상태(박스·폴더)는 이 기기에 저장한 최근에 본 상태로 — 저장이 없으면 접힘 */
  try{ if(typeof qBinUiRestore === 'function') qBinUiRestore(); }catch(e){}
  try{ var qb = $('qBody'); if(qb) qb.innerHTML = ''; }catch(e){}
  try{ qDrawnSig = null; }catch(e){}
  try{ syncQuestBadge(); }catch(e){}
}
function qClearCache(){
  qResetMem();
  try{
    Q_CACHE_KEYS.forEach(function(k){ try{ localStorage.removeItem(k); }catch(e){} });
    /* 이름이 ld_quest·ldy_quest·quest_·raehyun_quest·rq_ 로 시작하는 퀘스트 캐시 키도 함께 지운다 */
    for(var i = localStorage.length - 1; i >= 0; i--){
      var k = localStorage.key(i) || '';
      if(/^(ld_quest|ldy_quest|quest_|raehyun_quest|rq_)/i.test(k)) localStorage.removeItem(k);
    }
  }catch(e){}
}
/* #193 퀘스트 탭 제목에 아이 이름을 쓰지 않는다 — 예전에 저장된 지갑 제목(아이 이름 포함)도 ‘👛 지갑’ 으로 보여 준다 */
function qGoalTitleText(t){
  var s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  if(!s) return '🏝️ 오키나와 포인트';
  if(s.indexOf('\ub798\ud604') >= 0) return '👛 지갑';
  return s;
}
