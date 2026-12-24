/* ══════════════════════════════════════════════════════════════
   래현 다이어리 · diary.js
   📝 기록 탭 — 캘린더 · 사진 · 작성/편집(리치 편집기) · 보기 · 백업/내보내기 · 책장 · 메모장 · 음식 · 체험 · 성장
   ══════════════════════════════════════════════════════════════ */
'use strict';

/* ────────────────────────────── editor buffer ────────────────────────────── */
function loadEditor(date){
  var draft=state.drafts[date];
  var src=draft || state.entries[date] || null;
  current={ date:date, sections: normalizeSections(src&&src.sections, false), isDraft: !!draft,
            star: !!(src && src.star) };
  var en=state.entries[date];
  if(en && en.star) current.star=true;   /* 임시저장본이 예전이어도 저장된 별표는 살린다 */
}
function ensureSec(cid){
  if(!current) return null;
  if(!current.sections[cid]) current.sections[cid]={m:0,t:'',p:[]};
  var s=current.sections[cid];
  if(!s.p) s.p=[];
  return s;
}
function markEdited(){
  if(!current) return;
  current.isDraft=true;
  state.drafts[current.date]={sections: current.sections, at: Date.now()};
  hotDraftWrite();       /* #130 앱이 바로 꺼져도 되살릴 수 있게 즉시 사본 */
  scheduleSave();        /* 450ms 뒤 로컬(IndexedDB·localStorage)에 사본만 남긴다 */
  /* #163 입력 중 자동 저장은 그만둔다 — `💾 저장`을 눌렀을 때만 기록(entries)·클라우드에 들어간다.
     (예전 #87 은 900ms 뒤 autoSaveNow 로 확정·업로드했다) */
  autoDirty=true;
  updateDraftBadge();
  updateTodayAnalysis();
  syncJumpBar();
}

/* ── #130 즉시 임시 사본(핫 드래프트) ────────────────────────────────
   자동 저장은 450ms·900ms 뒤에 돈다. 그 사이에 앱이 강제로 꺼지거나
   브라우저가 페이지를 버리면(이벤트 없이 종료) 그만큼의 글이 사라졌다.
   글자·체크·시간·사진이 바뀔 때마다(약 200ms 간격) 그 날 기록 하나만
   localStorage 에 작게 남겨 두고, 다음에 열 때 더 새것이면 되살린다. */
var HOT_KEY='raeniDiaryHotDraftV1', hotTimer=0, hotAt=0, HOT_RESTORED='';
function hotDraftWrite(){
  if(!current) return;
  var now=Date.now();
  if(now-hotAt<180){ if(!hotTimer){ hotTimer=setTimeout(function(){ hotTimer=0; hotDraftWrite(); }, 200); } return; }
  hotAt=now;
  try{ localStorage.setItem(HOT_KEY, JSON.stringify({d:current.date, at:now, star:current.star?1:0, sections:current.sections})); }catch(e){}
}
function hotDraftClear(){
  hotAt=0;
  if(hotTimer){ clearTimeout(hotTimer); hotTimer=0; }
  try{ localStorage.removeItem(HOT_KEY); }catch(e){}
}
function hotDraftTake(){
  var h=lsGet(HOT_KEY);
  if(!h) return;
  try{ localStorage.removeItem(HOT_KEY); }catch(e){}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String((h&&h.d)||'')) || !h.sections) return;
  var hs=normalizeSections(h.sections, false);
  if(!Object.keys(hs).length) return;
  var en=state.entries[h.d], dr=state.drafts[h.d];
  var at=Number(h.at)||0;
  if(at<=Math.max(en? Number(en.savedAt)||0:0, dr? Number(dr.at)||0:0)) return;
  state.drafts[h.d]={sections:hs, at:at, star:h.star?1:0};
  HOT_RESTORED=h.d;
}
/* 화면 편집창의 글자를 저장 글자로 조용히 맞추기 (체크·시간·사진·조합 중 글자 포함) */
function syncEditorsQuiet(){
  if(!current) return false;
  /* 쓰기 화면을 보고 있을 때만 — 다른 탭에서는 화면에 남아 있는 예전 편집창의 글자가
     방금 보기 화면에서 바꿔 둔 내용을 덮어쓸 수 있다 */
  if(activeTab!=='write') return false;
  var wv=$('view-write');
  if(wv && wv.hidden) return false;
  var changed=false;
  var list=document.querySelectorAll('#sections .sec-text');
  Array.prototype.forEach.call(list, function(ed){
    if(!ed || !ed.isConnected) return;
    var art=ed.closest? ed.closest('[data-cat]') : null;
    if(!art) return;
    var cid=art.getAttribute('data-cat');
    if(!cid) return;
    var sec=current.sections[cid];
    if(!sec) return;
    if(!ed.__edited && !ed.__composing) return;   /* 편집된 적 없는 편집창은 건드리지 않는다(서식 순서 보존) */
    if(!sec.p) sec.p=[];
    var res;
    try{ res=richTextFromEl(ed); }catch(e){ return; }
    if(res && typeof res.text==='string'){
      var txt=repairRichText(res.text);   /* #138 저장할 서식 표시 짝 맞추기 */
      if(sec.t!==txt){ sec.t=txt; changed=true; }
    }
    ed.__edited=false;
  });
  return changed;
}

/* ────────────────────────────── 사진 위치 마커 ────────────────────────────── */
var caretMem={};
var posSnap={};   /* 사진·표지 버튼을 누른 순간의 커서를 잡아 둔다 (#53) */
var caretTrackTimer=0;
var delFocus={};   /* #52 삭제 버튼을 누르기 직전에 편집창에 커서가 있었는지 */
function caretKey(cid){ return (current? current.date : '')+'|'+cid; }
function noteCaretFrom(el){
  if(!el || !current) return;
  var art=el.closest? el.closest('[data-cat]') : null;
  if(!art) return;
  if(!(el.isContentEditable || (el.classList && el.classList.contains('sec-text')))) return;
  if(el.__composing) return;
  /* 편집창이 초점을 잃으면 브라우저가 선택을 앞으로 접는 경우가 있어, 그 값은 저장하지 않는다 */
  var ae=document.activeElement;
  if(!(ae && (ae===el || (el.contains && el.contains(ae))))) return;
  if(document.hasFocus && !document.hasFocus()) return;   /* 다른 앱을 보고 있는 동안 접힌 값은 버린다 */
  var off=richCaretOffset(el);
  if(off==null) return;
  caretMem[caretKey(art.getAttribute('data-cat'))]={start:off, end:off, at:Date.now()};
}
function caretFor(cid){
  var c=caretMem[caretKey(cid)];
  return (c && typeof c.start==='number')? c : null;
}
/* 사진·표지·포스터·유튜브 버튼을 누르는 순간의 커서를 얼려 둔다 — 모달·파일 선택기 동안에도 그대로 남는다 */
/* 편집창의 지금 커서 자리 — ① 실제 선택 → ② 마지막으로 잡아 둔 선택 → ③ 마지막 커서 기록 순서.
   초점이 없을 때 브라우저가 선택을 맨 앞으로 접어 버리면, 기억해 둔 자리를 쓴다 (Ctrl+V 경로) */
function caretPosOf(ed, cid){
  var t=ed? richEditorText(ed) : String((current && current.sections && cid && current.sections[cid] && current.sections[cid].t) || '');
  var live=ed? richCaretOffset(ed) : null;
  var focused=!!(ed && (document.activeElement===ed || (ed.contains && document.activeElement && ed.contains(document.activeElement))));
  var alt=null;
  if(ed && lastRichRange && ed.contains(lastRichRange.commonAncestorContainer)){
    try{ alt=richTextFromEl(ed,{caret:{node:lastRichRange.startContainer, off:lastRichRange.startOffset}}).caretAt; }catch(e){ alt=null; }
  }
  var mem=cid? caretFor(cid) : null;
  var memOff=(mem && typeof mem.start==='number')? mem.start : null;
  var off=live;
  if(!focused && (off==null || (off===0 && memOff!=null && memOff>0))) off=memOff;
  if(off==null) off=alt;
  if(off==null) off=memOff;
  if(off==null) return null;
  off=Math.max(0, Math.min(String(t).length, off));
  return {start:off, end:off};
}
var lastFreeze={};   /* #68 한 번 누름에 pointerdown·touchstart·mousedown 이 겹쳐 들어온다 */
function freezeCaretFor(cid, art){
  if(!cid) return null;
  var nowT=Date.now();
  /* 같은 누름에서 두 번째부터는 포커스가 버튼으로 옮겨 간 뒤라 커서가 맨 앞(0)으로 접힌 값이
     잡혀, 방금 얼려 둔 자리를 덮어쓴다 — 첫 번째 값만 쓴다 */
  if(lastFreeze[cid] && nowT-lastFreeze[cid]<700) return posSnap[cid]||null;
  lastFreeze[cid]=nowT;
  var ed=art? art.querySelector('.sec-text') : null;
  try{ if(ed) noteCaretFrom(ed); }catch(e){}
  var p=caretPosOf(ed, cid);
  if(p){ posSnap[cid]={start:p.start, end:p.end, at:Date.now()}; return posSnap[cid]; }
  return null;
}
/* 사진을 넣을 자리: 마지막 글 커서 → 없으면 글 맨 끝 → 글도 없으면 null(글 아래에 그대로) */
function markPositionFor(cid, sec){
  var t=String((sec && sec.t)||'');
  var snap=posSnap[cid];
  if(snap && (Date.now()-(Number(snap.at)||0))<10*60*1000){
    delete posSnap[cid];   /* 한 번만 쓴다 */
    delete lastFreeze[cid];
    var ss=Math.max(0, Math.min(t.length, snap.start));
    var ee=Math.max(ss, Math.min(t.length, snap.end));
    return {start:ss, end:ee};
  }
  var c=caretFor(cid);
  if(c){
    var s=Math.max(0, Math.min(t.length, c.start));
    var e=Math.max(s, Math.min(t.length, c.end));
    return {start:s, end:e};
  }
  if(t.trim()) return {start:t.length, end:t.length};
  return null;
}
/* 서식 표시([c:] ** __ [[사진N]] …) 한가운데에 끼어들면 글이 깨지므로, 표시 뒤로 밀어 넣는다 */
var SNAP_TOKENS=[/\[c:#[0-9A-Fa-f]{6}\]/g, /\[\/c\]/g, /\*\*/g, /__/g, /\[b\]/g, /\[\/b\]/g, /\[u\]/g, /\[\/u\]/g, /\[h\]/g, /\[\/h\]/g, /\[s\]/g, /\[\/s\]/g, /\[d\]/g, /\[\/d\]/g, /\[i\]/g, /\[\/i\]/g, /\[fs:-?[1-4]\]/g, /\[\/fs\]/g, /\[al:[cr]\]/g, /\[box(?::[a-z]{2,8})?\]/g, /\[\/box\]/g, /\[\[\s*사진\s*\d{1,2}\s*\]\]/g];
function snapOutOfMarks(t, i){
  t=String(t||'');
  i=Math.max(0, Math.min(t.length, i|0));
  for(var k=0;k<SNAP_TOKENS.length;k++){
    var re=new RegExp(SNAP_TOKENS[k].source,'g'), m;
    while((m=re.exec(t))!==null){
      if(i>m.index && i<m.index+m[0].length) return m.index+m[0].length;
      if(!m[0].length) re.lastIndex++;
    }
  }
  return i;
}
function fmtStateAt(t, p){
  var re=/\[c:(#[0-9A-Fa-f]{6})\]|\[\/c\]|(\*\*)|(__)|(\[b\])|(\[\/b\])|(\[u\])|(\[\/u\])|(\[s\])|(\[\/s\])|(\[h\])|(\[\/h\])|(\[d\])|(\[\/d\])|(\[i\])|(\[\/i\])|(\[fs:(-?[1-4])\])|(\[\/fs\])/g, m;
  var st={b:false, u:false, c:'', s:false, h:false, i:false, d:false, z:0};
  while((m=re.exec(t))!==null){
    if(m.index>=p) break;
    if(m[1]) st.c=m[1].toLowerCase();
    else if(m[0]==='[/c]') st.c='';
    else if(m[0]==='**') st.b=!st.b;
    else if(m[0]==='__') st.u=!st.u;
    else if(m[0]==='[b]') st.b=true;
    else if(m[0]==='[/b]') st.b=false;
    else if(m[0]==='[u]') st.u=true;
    else if(m[0]==='[/u]') st.u=false;
    else if(m[0]==='[s]') st.s=true;
    else if(m[0]==='[/s]') st.s=false;
    else if(m[0]==='[h]') st.h=true;
    else if(m[0]==='[/h]') st.h=false;
    else if(m[0]==='[d]') st.d=true;
    else if(m[0]==='[/d]') st.d=false;
    else if(m[0]==='[i]') st.i=true;
    else if(m[0]==='[/i]') st.i=false;
    else if(m[3]) st.z=parseInt(m[3],10)||0;
    else if(m[0]==='[/fs]') st.z=0;
  }
  return st;
}
/* 서식 구간 한가운데에 글자·사진 표시를 넣으면 그 자리에서 서식을 닫고 뒤에서 다시 연다 */
function fmtBreakInsert(t, s, e, ins){
  t=String(t||'');
  ins=String(ins==null? '' : ins);
  s=snapOutOfMarks(t, Math.max(0, Math.min(t.length, s|0)));
  e=Math.max(s, Math.min(t.length, (e==null? s : e)|0));
  /* 서식 구간의 맨 앞이면 그 구간 앞으로 빼서 빈 서식 짝을 만들지 않는다 */
  for(var g=0; g<6; g++){
    var s0=fmtStateAt(t, s);
    if(!s0.c && !s0.b && !s0.u && !s0.s && !s0.h && !s0.i && !s0.d && !s0.z) break;
    var mOpen=t.slice(Math.max(0, s-24), s).match(/(\[c:#[0-9A-Fa-f]{6}\]|\[b\]|\[u\]|\[s\]|\[h\]|\[d\]|\[i\]|\[fs:-?[1-4]\]|\*\*|__)$/);
    if(!mOpen) break;
    s-=mOpen[0].length;
    e=Math.max(s, e-mOpen[0].length);
  }
  var st=fmtStateAt(t, s), reclose='', reopen='';
  if(st.c) reclose+='[/c]';
  if(st.z) reclose+='[/fs]';
  if(st.s) reclose+='[/s]';
  if(st.d) reclose+='[/d]';
  if(st.i) reclose+='[/i]';
  if(st.u) reclose+='__';
  if(st.b) reclose+='**';
  if(st.h) reclose+='[/h]';
  if(st.h) reopen+='[h]';
  if(st.b) reopen+='**';
  if(st.u) reopen+='__';
  if(st.i) reopen+='[i]';
  if(st.d) reopen+='[d]';
  if(st.s) reopen+='[s]';
  if(st.z) reopen+='[fs:'+st.z+']';
  if(st.c) reopen+='[c:'+st.c+']';
  return {text:t.slice(0,s)+reclose+ins+reopen+t.slice(e), offset:s+reclose.length+ins.length};
}
function insertPhotoMark(cid, n, pos){
  var sec=ensureSec(cid); if(!sec) return null;
  var token=photoMark(n);
  var t=String(sec.t||'');
  if(pos){ pos={start:snapOutOfMarks(t,pos.start), end:snapOutOfMarks(t,pos.end)}; }
  /* 같은 사진 표시가 이미 있으면 그 자리에서 빼고 새 위치로 옮긴다 */
  var re=new RegExp(PHOTO_MARK_RE.source,'g'), m;
  while((m=re.exec(t))!==null){
    if(+m[1]===n){
      var os=m.index, oe=m.index+m[0].length;
      t=t.slice(0,os)+t.slice(oe);
      /* 사진이 한 줄을 통째로 차지하고 있었으면(앞뒤가 모두 줄바꿈) 남는 빈 줄까지 정리한다 */
      var drop=0;
      if(os>0 && t.charAt(os-1)==='\n' && t.charAt(os)==='\n'){ t=t.slice(0,os)+t.slice(os+1); drop=1; }
      if(pos && pos.start>oe){ pos={start:pos.start-(oe-os)-drop, end:pos.end-(oe-os)-drop}; }
      else if(pos && pos.start>os){ pos={start:os, end:os}; }
      break;
    }
    if(!m[0].length) re.lastIndex++;
  }
  var s=pos? Math.max(0, Math.min(t.length, pos.start)) : t.length;
  var e=pos? Math.max(s, Math.min(t.length, pos.end)) : s;
  var res=fmtBreakInsert(t, s, e, token);
  sec.t=res.text;
  var after=res.offset;
  caretMem[caretKey(cid)]={start:after, end:after, at:Date.now()};
  return after;
}
function focusEditorCaret(cid, pos, photoN){
  var art=document.querySelector('#sections .sec[data-cat="'+String(cid).replace(/"/g,'\\"')+'"]');
  var ed=art? art.querySelector('.sec-text') : null;
  if(!ed) return;
  try{ ed.focus({preventScroll:true}); }catch(e){ try{ ed.focus(); }catch(_){} }
  if(photoN!=null){
    var chip=ed.querySelector('.re-ph[data-n="'+photoN+'"]');
    if(chip && chip.parentNode){
      /* #100 그리드 묶음 안의 칩이면 커서는 묶음 뒤로 (묶음 안에는 커서가 설 자리가 없다) */
      var host=chip.parentNode;
      var anchor=(host.classList && host.classList.contains('re-grid'))? host : chip;
      /* 칩이 글 맨 끝이면 커서 자리용 <br> 을 붙인다 — 없으면 이어 쓴 글이 사진 앞으로 들어간다 */
      var nxs=anchor.nextSibling;
      if(!nxs || (nxs.nodeType===3 && !nxs.data) || (nxs.nodeType===1 && nxs.classList && (nxs.classList.contains('re-ph')||nxs.classList.contains('re-grid')))){
        try{
          /* #79 data-filler — 커서 자리용 표시. 저장 글자로 바꿀 때 진짜 줄바꿈으로 세지 않는다 */
          var fbr=document.createElement('br');
          fbr.setAttribute('data-filler','1');
          anchor.parentNode.insertBefore(fbr, anchor.nextSibling);
        }catch(e){}
      }
      var sel=window.getSelection(), nr=document.createRange();
      nr.setStartAfter(anchor); nr.collapse(true);
      sel.removeAllRanges(); sel.addRange(nr);
      autoGrow(ed);
      return;
    }
  }
  richSetCaretByOffset(ed, (pos==null? richEditorText(ed).length : pos));
  autoGrow(ed);
}
function shiftPhotoMarks(text, removed){
  return String(text||'').replace(/\[\[\s*사진\s*(\d{1,2})\s*\]\]/g, function(all,n){
    var k=+n;
    if(k===removed) return '';
    if(k>removed) return photoMark(k-1);
    return all;
  });
}

/* ══════════════════ #40 리치 편집기 (서식 코드 ↔ 실제 서식·사진) ══════════════════
   저장 형식은 그대로 둔다: [c:#1f6feb]…[/c] · **굵게** · __밑줄__ · [[사진N]]
   편집창(contenteditable)에서는 실제 글자색·굵기·밑줄과 사진 썸네일로 보인다.          */
var RICH_CLOSED={b:false,u:false,c:'',s:false,h:false,i:false,d:false,z:0};
/* #145 네모칸 색 이름(저장 글자는 `[box:sky]` …). 기본 노랑은 이름 없이 `[box]` 그대로 */
var BX_COLORS=['sky','pink','mint','lav','peach'];
function bxColorOK(n){ n=String(n||'').toLowerCase(); return BX_COLORS.indexOf(n)>=0? n : ''; }
/* ══════════ #167 네모칸 짝 맞추기 (중첩 지원) ══════════
   예전에는 `[box]…[/box]` 를 정규식 한 번으로 찾아, 네모칸 안에 또 네모칸을 넣으면
   바깥 상자가 안쪽 `[/box]` 에서 닫혀 버리고 남은 `[/box]` 가 글자로 보였다.
   이제는 여는 표시마다 짝이 맞는 닫는 표시까지 세어(깊이) 나누므로 겹겹이 들어가도 된다.
   bxSplitBoxes(src) → [{t:'text', v, start, end} | {t:'box', col, raw, open, inner, start, end}] */
function bxSplitBoxes(src){
  var s=String(src==null? '' : src), parts=[], n=s.length, tx=0, i=0, m;
  var openRe=/\[box(?::([a-z]{2,8}))?\]/g;
  while(i<n){
    openRe.lastIndex=i;
    m=openRe.exec(s);
    if(!m) break;
    var from=m.index+m[0].length, depth=1, end=-1, t;
    var tokRe=/\[box(?::[a-z]{2,8})?\]|\[\/box\]/g;
    tokRe.lastIndex=from;
    while((t=tokRe.exec(s))!==null){
      if(t[0]==='[/box]'){ depth--; if(depth<=0){ end=t.index; break; } }
      else depth++;
    }
    if(end<0){ i=from; continue; }              /* 짝이 없는 여는 표시는 글자 그대로 둔다 */
    if(m.index>tx) parts.push({t:'text', v:s.slice(tx, m.index), start:tx, end:m.index});
    parts.push({t:'box', col:bxColorOK(m[1]), raw:m[1]||'', open:m[0],
                inner:s.slice(from, end), start:m.index, end:end+6});
    tx=end+6; i=tx;
  }
  if(tx<n) parts.push({t:'text', v:s.slice(tx), start:tx, end:n});
  return parts;
}
function bxHasBoxText(src){ return String(src||'').indexOf('[box')>=0; }
/* 가장 앞에서 시작하는 네모칸 하나를 정규식 match 처럼 돌려준다 (richCollect 가 쓴다) */
function bxFindBox(text){
  var s=String(text==null? '' : text);
  if(s.indexOf('[box')<0) return null;
  var parts=bxSplitBoxes(s);
  for(var i=0;i<parts.length;i++){
    var p=parts[i];
    if(p.t!=='box') continue;
    return {0:s.slice(p.start, p.end), 1:p.raw, 2:p.inner, index:p.start, length:3};
  }
  return null;
}
/* #148 글씨 크기 단계(-2~4) ↔ class 이름 */
var SZ_CLASSES={'-2':'szm2','-1':'szm1','1':'szp1','2':'szp2','3':'szp3','4':'szp4'};
function szClassOf(n){ return SZ_CLASSES[String(n)]||''; }
function szLevelOf(el){
  if(!el || !el.classList) return 0;
  if(el.classList.contains('szm2')) return -2;
  if(el.classList.contains('szm1') || el.classList.contains('fs')) return -1;
  if(el.classList.contains('szp1')) return 1;
  if(el.classList.contains('szp2')) return 2;
  if(el.classList.contains('szp3')) return 3;
  if(el.classList.contains('szp4')) return 4;
  return 0;
}
var RICH_RULES=[
  /* #120 포스트잇형 네모칸 — [box]…[/box] 안은 보기·인쇄에서도 같은 네모 상자
     #145 `[box:sky]` 처럼 색 이름을 붙이면 파스텔 색 상자가 된다(옛 `[box]` 는 노랑 그대로) */
  {re:/\[box(?::([a-z]{2,8}))?\]([\s\S]*?)\[\/box\]/g, box:true, inner:2,
   find:function(t){ return bxFindBox(t); },
   fmt:function(f,m){ return {b:f.b,u:f.u,c:f.c,s:f.s,h:f.h,i:f.i,d:f.d,z:f.z,box:true,bxc:bxColorOK(m[1])}; }},
  {re:/\[c:(#[0-9A-Fa-f]{6})\]([\s\S]*?)\[\/c\]/g, inner:2, fmt:function(f,m){ return {b:f.b,u:f.u,c:String(m[1]).toLowerCase(),s:f.s,h:f.h,i:f.i,d:f.d,z:f.z,box:f.box,bxc:f.bxc}; }},
  {re:/\*\*([^\n]{1,600}?)\*\*/g, inner:1, ok:function(m){ return !!String(m[1]).trim(); }, fmt:function(f){ return {b:true,u:f.u,c:f.c,s:f.s,h:f.h,i:f.i,d:f.d,z:f.z,box:f.box,bxc:f.bxc}; }},
  {re:/__([^\n]{1,600}?)__/g, inner:1, ok:function(m){ return !!String(m[1]).trim(); }, fmt:function(f){ return {b:f.b,u:true,c:f.c,s:f.s,h:f.h,i:f.i,d:f.d,z:f.z,box:f.box,bxc:f.bxc}; }},
  {re:/\[b\]([\s\S]*?)\[\/b\]/g, inner:1, ok:function(m){ return !!String(m[1]).trim(); }, fmt:function(f){ return {b:true,u:f.u,c:f.c,s:f.s,h:f.h,i:f.i,d:f.d,z:f.z,box:f.box,bxc:f.bxc}; }},
  {re:/\[u\]([\s\S]*?)\[\/u\]/g, inner:1, ok:function(m){ return !!String(m[1]).trim(); }, fmt:function(f){ return {b:f.b,u:true,c:f.c,s:f.s,h:f.h,i:f.i,d:f.d,z:f.z,box:f.box,bxc:f.bxc}; }},
  {re:/\[h\]([\s\S]*?)\[\/h\]/g, inner:1, ok:function(m){ return !!String(m[1]).trim(); }, fmt:function(f){ return {b:f.b,u:f.u,c:f.c,s:f.s,h:true,i:f.i,d:f.d,z:f.z,box:f.box,bxc:f.bxc}; }},
  {re:/\[s\]([\s\S]*?)\[\/s\]/g, inner:1, ok:function(m){ return !!String(m[1]).trim(); }, fmt:function(f){ return {b:f.b,u:f.u,c:f.c,s:true,h:f.h,i:f.i,d:f.d,z:f.z,box:f.box,bxc:f.bxc}; }},
  /* #149·#151 취소선([d]) · 기울임([i]) · 글씨 크기([fs:1]…) */
  {re:/\[d\]([\s\S]*?)\[\/d\]/g, inner:1, ok:function(m){ return !!String(m[1]).trim(); }, fmt:function(f){ return {b:f.b,u:f.u,c:f.c,s:f.s,h:f.h,i:f.i,d:true,z:f.z,box:f.box,bxc:f.bxc}; }},
  {re:/\[i\]([\s\S]*?)\[\/i\]/g, inner:1, ok:function(m){ return !!String(m[1]).trim(); }, fmt:function(f){ return {b:f.b,u:f.u,c:f.c,s:f.s,h:f.h,i:true,d:f.d,z:f.z,box:f.box,bxc:f.bxc}; }},
  {re:/\[fs:(-?[1-4])\]([\s\S]*?)\[\/fs\]/g, inner:2, ok:function(m){ return !!String(m[2]).trim(); }, fmt:function(f,m){ return {b:f.b,u:f.u,c:f.c,s:f.s,h:f.h,i:f.i,d:f.d,z:(parseInt(m[1],10)||0),box:f.box,bxc:f.bxc}; }}
];
function rgbToHex6(v){
  var s=String(v||'').trim();
  var m=s.match(/^#([0-9a-fA-F]{6})$/); if(m) return '#'+m[1].toLowerCase();
  m=s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if(m){
    return '#'+[1,2,3].map(function(i){ var h=(parseInt(m[i],10)||0).toString(16); return h.length<2? '0'+h : h; }).join('');
  }
  return '';
}
function richRuleSplit(text, rule){
  var re=new RegExp(rule.re.source,'g'), parts=[], last=0, m, hit=false;
  while((m=re.exec(text))!==null){
    if(!m[0].length){ re.lastIndex++; continue; }
    if(rule.ok && !rule.ok(m)) continue;
    hit=true;
    if(m.index>last) parts.push({v:text.slice(last, m.index)});
    parts.push({m:m});
    last=m.index+m[0].length;
  }
  if(!hit) return null;
  if(last<text.length) parts.push({v:text.slice(last)});
  return parts;
}
/* 가장 앞에서 시작하는 서식 짝부터 처리한다 (굵게 안의 색처럼 겹쳐 써도 순서가 유지된다) */
function richFirstRule(text){
  var best=null, bestIdx=-1;
  for(var i=0;i<RICH_RULES.length;i++){
    var rule=RICH_RULES[i], m;
    /* #167 네모칸은 짝을 세어 찾는 규칙(find) — 중첩이 있어도 정확한 자리를 준다 */
    if(rule.find){
      var fm=rule.find(text);
      if(fm && fm.index>=0 && (bestIdx<0 || fm.index<bestIdx)){ best={rule:rule, m:fm}; bestIdx=fm.index; }
      continue;
    }
    var re=new RegExp(rule.re.source,'g');
    while((m=re.exec(text))!==null){
      if(!m[0].length){ re.lastIndex++; continue; }
      if(rule.ok && !rule.ok(m)) continue;
      if(bestIdx<0 || m.index<bestIdx){ best={rule:rule, m:m}; bestIdx=m.index; }
      break;
    }
  }
  return best;
}
function richCollect(text, fmt, out, depth){
  var rest=String(text==null? '' : text), guard=0;
  while(rest && guard++<300){
    var best=richFirstRule(rest);
    if(!best){ richLeaf(rest, fmt, out); return out; }
    if(best.m.index>0) richLeaf(rest.slice(0, best.m.index), fmt, out);
    if(best.rule.box){
      /* #167 네모칸 — 안쪽부터 상자 열기/닫기 표시를 심어 겹겹이 그린다 */
      var bfmt=best.rule.fmt(fmt, best.m);
      out.push({k:'boxopen', bxc:bfmt.bxc});
      var bin=String(best.m[2]==null? '':best.m[2]);
      if(bin) richCollect(bin, bfmt, out, (depth||0)+1);
      out.push({k:'boxclose'});
    } else richCollect(best.m[best.rule.inner], best.rule.fmt(fmt, best.m), out, (depth||0)+1);
    rest=rest.slice(best.m.index+best.m[0].length);
  }
  if(rest) richLeaf(rest, fmt, out);
  return out;
}
function richLeaf(text, fmt, out){
  var re=new RegExp(PHOTO_MARK_RE.source,'g'), last=0, m;
  function pushText(s){
    if(!s) return;
    var segs=s.split('\n');
    for(var i=0;i<segs.length;i++){
      if(i>0) out.push({k:'br', b:fmt.b, u:fmt.u, c:fmt.c, s:!!fmt.s, h:!!fmt.h, i:!!fmt.i, d:!!fmt.d, z:fmt.z||0, bx:!!fmt.box, bxc:fmt.bxc||''});
      if(segs[i]) out.push({k:'t', v:segs[i], b:!!fmt.b, u:!!fmt.u, c:fmt.c||'', s:!!fmt.s, h:!!fmt.h, i:!!fmt.i, d:!!fmt.d, z:fmt.z||0, bx:!!fmt.box, bxc:fmt.bxc||''});
    }
  }
  while((m=re.exec(text))!==null){
    pushText(text.slice(last, m.index));
    out.push({k:'ph', n:+m[1]});
    last=m.index+m[0].length;
    if(!m[0].length) re.lastIndex++;
  }
  pushText(text.slice(last));
  return out;
}
/* 저장 글자(서식 코드) → 편집창 HTML */
/* 글 속 사진 칩 하나(편집창) — #100 그리드 묶음에서는 span(6칸 중 차지)을 달아 준다 */
function richPhChip(op, pid, span, zoom){
  var ref=state.photoRefs[pid]||{};
  var thumb=isThumbPhoto(pid);
  var cls='re-ph'+(thumb? ' th' : '')+(ref.kind==='youtube'? ' yt' : '');
  var canTitle=!!(ref.title || ref.kind==='poster' || ref.kind==='youtube' || ref.kind==='cover' || ref.kind==='book');
  var big=!thumb;   /* #63 큰 사진만 모서리 크기 조절 */
  var chipBar='<span class="reph-bar" contenteditable="false">'
    +'<button class="reph-b" type="button" data-phact="rot" data-n="'+op.n+'" aria-label="사진 '+op.n+' 90도 회전" title="왼쪽(반시계)으로 90도 회전">↺</button>'
    +(big? '<button class="reph-b" type="button" data-phact="crop" data-n="'+op.n+'" aria-label="사진 '+op.n+' 자르기" title="자르기">✂</button>' : '')
    +'<button class="reph-b rm" type="button" data-phact="del" data-n="'+op.n+'" aria-label="사진 '+op.n+' 삭제" title="사진 삭제">✕</button>'
    +(canTitle? '<button class="reph-b" type="button" data-phact="title" data-n="'+op.n+'" aria-label="제목 고치기" title="제목 고치기">🏷</button>' : '')
    +(big && zoom? '<button class="reph-b zoom" type="button" data-phact="zoom" data-n="'+op.n+'" aria-label="사진 '+op.n+' 크게 보기" title="크게 보기">⤢</button>' : '')
    +'</span>';
  return '<span class="'+cls+'" contenteditable="false" data-n="'+op.n+'"'+(span? ' data-span="'+span+'"':'')+' title="사진 '+op.n+'"'+(big? photoWAttr(pid):'')+'>'
    +photoImgHTML(pid,'사진 '+op.n)+chipBar
    +(big? '<span class="ph-rsz" contenteditable="false" data-phrsz="1" aria-hidden="true"></span>' : '')+'</span>';
}
/* #100 그리드 묶음 안의 빈 자리(공백·줄바꿈) — 화면에서는 숨기고 저장 글자로는 그대로 살린다 */
function richGapHTML(ops, from, to){
  var s='';
  for(var i=from;i<to;i++){
    var o=ops[i];
    if(!o) continue;
    if(o.k==='br') s+='<br>';
    else if(o.k==='t') s+=esc(o.v);
  }
  return s? '<span class="rg-gap" contenteditable="false">'+s+'</span>' : '';
}
/* 편집창이 속한 영역의 사진 배치 (#100·#107) */
function richLayoutOf(ed){
  var art=ed && ed.closest? ed.closest('[data-cat]') : null;
  var cid=art? art.getAttribute('data-cat') : '';
  var sec=(cid && current && current.sections)? current.sections[cid] : null;
  return secLayout(sec);
}
function richGridOn(ed){ return richLayoutOf(ed)!=='big'; }
/* 편집창 글자 한 조각 → HTML (굵게·밑줄·색·작은 글씨·취소선) */
function richTextOpHTML(op, skip){
  var h=esc(op.v);
  if(op.d) h='<span class="stk">'+h+'</span>';
  if(op.i) h='<span class="it">'+h+'</span>';
  if(op.z) h='<span class="'+szClassOf(op.z)+'">'+h+'</span>';
  if(skip) h='<span class="cb-skip">'+h+'</span>';
  if(op.u) h='<u>'+h+'</u>';
  if(op.b) h='<b>'+h+'</b>';
  if(op.c) h='<span style="color:'+op.c+'">'+h+'</span>';
  if(op.s) h='<span class="fs">'+h+'</span>';
  return h;
}
/* #167 네모칸 경계 다듬기 — 상자 가장자리의 빈 줄(문단 경계)을 버리고, 상자는 블록이라 그 앞뒤 줄바꿈 하나를 먹인다.
   겹겹이 들어간 상자도 안쪽부터 처리한다. ops 를 직접 고치고 새 끝 위치를 돌려준다. */
function bxNormalizeRange(ops, start, end){
  var i=start;
  while(i<end){
    if(ops[i].k!=='boxopen'){ i++; continue; }
    var d=1, j=i+1;
    while(j<end && d>0){ if(ops[j].k==='boxopen') d++; else if(ops[j].k==='boxclose') d--; j++; }
    if(d>0) break;                                     /* 짝이 맞지 않으면 그대로 둔다 */
    var close=j-1;
    var innerEnd=bxNormalizeRange(ops, i+1, close);     /* 안쪽 상자부터 */
    end+=innerEnd-close; close=innerEnd;
    var a=i+1, b=close;
    while(a<b && ops[a].k==='br'){ ops.splice(a,1); b--; end--; }
    while(b>a && ops[b-1].k==='br'){ ops.splice(b-1,1); b--; end--; }
    close=b;
    if(close+1<end && ops[close+1].k==='br'){ ops.splice(close+1,1); end--; }
    if(i>start && i-1>=0 && ops[i-1].k==='br'){ ops.splice(i-1,1); i--; close--; end--; }
    i=close+1;
  }
  return end;
}
function bxNormalizeOps(ops){ bxNormalizeRange(ops, 0, ops.length); }
function richHTML(text, pids, opt){
  opt=opt||{};
  var ops=[];
  /* #150 정렬은 줄 머리 표시만 쓴다 — 짝 없는 [/al] 가 섞여 있으면 보이지 않게 지운다 */
  if(text!=null && String(text).indexOf('[/al]')>=0) text=String(text).split('[/al]').join('');
  /* #138 이미 찢어진 서식 표시도 편집창에서 바로 서식으로 보이게 먼저 짝을 맞춘다 */
  richCollect(repairRichText(String(text==null? '' : text)), {b:false,u:false,c:'',s:false,h:false,i:false,d:false,z:0}, ops, 0);
  /* #120·#167 네모칸 경계 다듬기 — 상자 가장자리의 빈 줄을 버리고 앞뒤 줄바꿈 하나를 먹인다(중첩 포함) */
  bxNormalizeOps(ops);
  var lay=opt.layout || (opt.grid===false? 'big':'2col');
  var gridOn=(lay!=='big'), zoomOn=!!opt.phzoom;
  var out='';
  var lastKind=(ops.length? ops[ops.length-1].k : '');
  var skipLine=false, atLineStart=true, hideBrOnce=false;
  /* #150 줄 정렬 — 줄 머리의 `[al:c]`·`[al:r]` 를 div 블록으로 그린다.
     블록이 줄을 나누므로 앞의 <br> 는 지우고, 줄을 끝내는 <br> 는 먹어서 빈 줄이 생기지 않게 한다 */
  var curAl='';
  for(var i=0;i<ops.length;i++){
    var op=ops[i];
    if(op.k==='boxopen'){ if(curAl){ out+='</div>'; curAl=''; } out+='<div class="co-b'+(op.bxc? ' bx-'+op.bxc:'')+'">'; atLineStart=true; continue; }
    if(op.k==='boxclose'){
      /* #167 바로 앞 상자(안쪽 상자)가 맨 끝이면 그 뒤에 커서가 설 줄을 둔다 */
      if(i>0 && ops[i-1].k==='boxclose') out+='<br data-filler="1">';
      out+='</div>'; atLineStart=true; hideBrOnce=false; continue;
    }
    if(op.k==='br'){
      if(curAl){ out+='</div>'; curAl=''; atLineStart=true; skipLine=false; hideBrOnce=false; continue; }   /* 정렬 줄을 끝내는 줄바꿈은 블록이 대신한다 */
      out+=hideBrOnce? '<br class="lht-br">':'<br>'; hideBrOnce=false; skipLine=false; atLineStart=true; continue;
    }
    /* #150 줄 머리의 정렬 표시 — 줄 시작에서만 읽는다 */
    if(op.k==='t' && atLineStart && curAl===''){
      var alm=/^\s*\[al:([cr])\]/.exec(op.v);
      if(alm){
        op.v=op.v.slice(alm[0].length);
        curAl=alm[1];
        if(/<br[^>]*>$/.test(out)) out=out.replace(/<br[^>]*>$/,'');
        out+='<div class="al-'+curAl+'">';
        if(!op.v){ atLineStart=false; continue; }
      }
    }
    /* #118 한 줄이 --- 이면 노션처럼 가로 구분선으로 보여 준다 (저장 글자는 `---` 그대로) */
    if(atLineStart && op.k==='t' && op.v.trim()==='---'){
      var nx0=ops[i+1];
      if(!nx0 || nx0.k==='br' || nx0.k==='boxclose' || nx0.k==='boxopen'){
        out+='<span class="hr-g" contenteditable="false" data-hr="1" role="separator" aria-label="가로 구분선"></span>';
        atLineStart=false; continue;
      }
    }
    if(op.k==='ph'){
      var pid=(pids||[])[op.n-1];
      if(pid && PhotoCache.has(pid)){
        /* #100 사이에 공백·줄바꿈만 둔 큰 사진 2장 이상은 보기 화면과 같은 6칸 그리드로 묶는다 */
        if(gridOn && !isThumbPhoto(pid)){
          var runOps=[op], between=[], j=i+1, segFrom=j, lastEnd=i+1;
          while(j<ops.length){
            var nx=ops[j];
            if(nx.k==='ph'){
              var np=(pids||[])[nx.n-1];
              if(!np || !PhotoCache.has(np) || isThumbPhoto(np)) break;
              between.push([segFrom, j]);
              runOps.push(nx); j++; segFrom=j; lastEnd=j; continue;
            }
            if(nx.k==='br' || (nx.k==='t' && !String(nx.v||'').trim())){ j++; continue; }
            break;
          }
          if(runOps.length>=2){
            var runIds=runOps.map(function(o){ return (pids||[])[o.n-1]; });
            var spans=photoSpans(runIds, lay);
            var g='<span class="re-grid" contenteditable="false">';
            for(var k=0;k<runOps.length;k++){
              if(k>0) g+=richGapHTML(ops, between[k-1][0], between[k-1][1]);
              g+=richPhChip(runOps[k], (pids||[])[runOps[k].n-1], spans[k], zoomOn);
            }
            out+=g+'</span>';
            /* 마지막 사진 뒤의 줄바꿈은 묶음에 넣지 않고 그대로 둔다 (직렬화 보존) */
            atLineStart=false; i=lastEnd-1;
            continue;
          }
        }
        out+=richPhChip(op, pid, 0, zoomOn);
      } else out+=esc(photoMark(op.n));
      atLineStart=false;
      continue;
    }
    /* #94 ✕(못 함)로 시작하는 줄은 연하게 취소선 — 조각마다 감싸 서식 태그가 깨지지 않게 한다 */
    if(atLineStart && !skipLine && /^\s*\u2715/.test(op.v)) skipLine=true;
    /* #107 줄간격 좁게 — 같은 줄의 글자 조각들을 하나의 블록 상자로 묶어야
       실제 줄 높이가 1.3 으로 좁아진다(인라인 span 만으로는 블록 줄높이 아래로 못 내려간다) */
    if(op.h){
      var jj=i, inner='';
      while(jj<ops.length && ops[jj].k==='t' && ops[jj].h){ inner+=richTextOpHTML(ops[jj], skipLine); jj++; }
      if(/<br>$/.test(out)) out=out.replace(/<br>$/,'<br class="lht-br">');
      out+=cbFmtHTML('<span class="lht-e">'+inner+'</span>');
      hideBrOnce=true;
      atLineStart=false; i=jj-1;
      continue;
    }
    out+=cbFmtHTML(richTextOpHTML(op, skipLine));
    atLineStart=false;
  }
  /* 글 끝이 줄바꿈이면 커서가 설 filler <br>을 하나 더 둔다 (#79 — 저장 글자로 되돌릴 때 줄바꿈으로 세지 않게 표시) */
  if(curAl){ out+='</div>'; curAl=''; }
  if(lastKind==='br' || /\n$/.test(String(text==null? '' : text))) out+=hideBrOnce? '<br class="lht-br" data-filler="1">' : '<br data-filler="1">';
  /* #167 네모칸이 글 맨 끝이면 그 뒤에 커서가 설 빈 줄을 둔다(한글 '글자처럼 취급') —
     data-filler 표시라 저장 글자로 돌아갈 때 줄바꿈으로 세지 않는다(빈 줄이 늘어나지 않음) */
  if(lastKind==='boxclose' && !/<br data-filler="1">$/.test(out)) out+='<br data-filler="1">';
  /* #167 네모칸이 맨 첫 줄이면 그 위에도 커서 자리를 둔다 */
  if(/^<div class="co-b[\s">]/.test(out)) out='<div class="box-pre"><br></div>'+out;
  /* #123 사진(또는 사진 그리드)이 맨 첫 줄이면 그 위에 글을 쓸 수 있는 빈 줄을 둔다 */
  if(/^<span class="(re-grid|re-ph)\b/.test(out)) out='<div class="re-pre"><br></div>'+out;
  /* #120 빈 네모칸은 커서가 설 <br> 하나를 둔다 (#167 색이 있는 빈 칸도) */
  out=out.replace(/<div class="co-b((?: bx-[a-z]{2,8})?)"><\/div>/g, '<div class="co-b$1"><br></div>');
  return out;
}
function richFmtDelta(st, fmt){
  var cur=st.cur, s='';
  if(cur.c && cur.c!==fmt.c) s+='[/c]';
  if(cur.z && !fmt.z) s+='[/fs]';
  if(cur.s && !fmt.s) s+='[/s]';
  if(cur.d && !fmt.d) s+='[/d]';
  if(cur.i && !fmt.i) s+='[/i]';
  if(cur.u && !fmt.u) s+='__';
  if(cur.b && !fmt.b) s+='**';
  if(cur.h && !fmt.h) s+='[/h]';
  if(fmt.h && !cur.h) s+='[h]';
  if(fmt.b && !cur.b) s+='**';
  if(fmt.u && !cur.u) s+='__';
  if(fmt.i && !cur.i) s+='[i]';
  if(fmt.d && !cur.d) s+='[d]';
  if(fmt.s && !cur.s) s+='[s]';
  if(fmt.z && fmt.z!==cur.z) s+='[fs:'+fmt.z+']';
  if(fmt.c && cur.c!==fmt.c) s+='[c:'+fmt.c+']';
  st.cur={b:!!fmt.b, u:!!fmt.u, c:fmt.c||'', s:!!fmt.s, h:!!fmt.h, i:!!fmt.i, d:!!fmt.d, z:fmt.z||0};
  return s;
}
function richBreak(st, soft){
  st.out+=richFmtDelta(st, RICH_CLOSED);
  /* soft: 문단(DIV·P·LI) 경계 — 글이 아직 없거나 앞이 이미 줄바꿈이면 겹쳐 세지 않는다 (#79) */
  if(soft && (!st.out || st.out.slice(-1)==='\n')) return;
  st.out+='\n';
  /* #150 정렬 블록 안에서 엔터로 줄이 늘면 새 줄도 같은 정렬을 따른다 */
  if(st.al) st.out+='[al:'+st.al+']';
}
/* #79·#92 브라우저가 만든 빈 문단(<div><br></div>·<p><br></p>·<div><span><br></span></div>) — 문단 경계와
   안쪽 <br>이 겹쳐 두 줄이 되지 않게. 한 겹 더 감싼 빈 문단도 빈 줄 하나로 본다. */
function richBlankBlock(n){
  var kids=(n && n.childNodes) || [];
  if(!kids.length) return true;
  for(var i=0;i<kids.length;i++){
    var c=kids[i];
    if(c.nodeType===3){ if(String(c.data||'').replace(/[\s\u00a0\u200b]/g,'')) return false; continue; }
    if(c.nodeType!==1) return false;
    if(c.tagName==='BR') continue;
    if(c.classList && (c.classList.contains('re-ph')||c.classList.contains('cb-g'))) return false;
    if(!richBlankBlock(c)) return false;
  }
  return true;
}
function richEmit(text, fmt, st, node, off){
  var ws=!/\S/.test(text);
  st.out+=richFmtDelta(st, ws? RICH_CLOSED : fmt);
  var start=st.out.length;
  if(st.c && st.c.node===node && st.c.off>=off && st.c.off<=off+text.length && st.caretAt==null) st.caretAt=start+(st.c.off-off);
  if(st.target!=null && st.hit==null && st.target>=start && st.target<=start+text.length) st.hit={node:node, off:off+(st.target-start)};
  st.out+=text;
}
function richEmitPh(el, st){
  var n=parseInt(el.getAttribute('data-n'),10)||0;
  if(!n){ return; }
  /* 사진 표시가 색·굵게 구간을 가르지 않게, 앞 서식을 닫고 표시를 둔 뒤 다음 글자에서 다시 연다 */
  st.out+=richFmtDelta(st, RICH_CLOSED);
  var start=st.out.length, tok=photoMark(n);
  if(st.target!=null && st.hit==null && st.target<=start){
    var p=el.parentNode, idx=0;
    for(var i=0;i<p.childNodes.length;i++){ if(p.childNodes[i]===el){ idx=i; break; } }
    st.hit={node:p, off:idx+1};
  }
  /* #68 부모(요소 경계)에서 온 커서를 여기서 맞추면, 사진 아래 빈 줄·요소 경계에 둔 커서까지
     이 사진 뒤로 끌려간다. 부모 경계 위치는 richWalk가 정확한 off 로 처리하므로 여기서는
     커서가 이 사진 칩 자체에 있을 때만 잡는다. */
  if(st.c && st.c.node===el && st.caretAt==null) st.caretAt=start+tok.length;
  st.out+=tok;
}
function richWalk(node, fmt, st){
  var kids=node.childNodes||[];
  for(var i=0;i<kids.length;i++){
    /* 커서가 요소 경계(글 맨 앞·맨 끝)에 있을 때도 위치를 잡아 준다 */
    if(st.c && st.c.node===node && st.c.off===i && st.caretAt==null) st.caretAt=st.out.length;
    var n=kids[i];
    if(n.nodeType===3){
      var data=n.data||'';
      /* #104 커서 자리용 제로폭 문자는 글자로 세지 않는다 */
      if(data.indexOf('\u200b')>=0) data=data.split('\u200b').join('');
      if(!data){
        if(st.c && st.c.node===n && st.caretAt==null) st.caretAt=st.out.length;
        continue;
      }
      var parts=data.split('\n'), base=0;
      for(var k=0;k<parts.length;k++){
        if(k>0){ richBreak(st); base++; }
        if(parts[k]) richEmit(parts[k], fmt, st, n, base);
        base+=parts[k].length;
      }
      continue;
    }
    if(n.nodeType!==1) continue;
    var tag=n.tagName;
    if(tag==='BR'){
      /* #92 커서 자리용 filler <br> 은 언제나 '가상' 자리라 줄바꿈으로 세지 않는다.
         예전에는 바로 뒤에 <br> 이 이어질 때만 건너뛰어서, 표시 없는 <br> 이 하나 더 붙어 있으면
         엔터 한 번이 두 줄(\n\n)로 저장됐다. */
      if(n.getAttribute && n.getAttribute('data-filler')==='1') continue;
      richBreak(st);
      continue;
    }
    if(n.classList && n.classList.contains('re-ph')){ richEmitPh(n, st); continue; }
    if(n.classList && n.classList.contains('cb-g')){ richEmitCb(n, st); continue; }
    /* #118 가로 구분선 칩 → 저장 글자 `---` */
    if(n.classList && n.classList.contains('hr-g')){
      st.out+=richFmtDelta(st, RICH_CLOSED);
      var hs=st.out.length;
      if(st.c && st.c.node===n && st.caretAt==null) st.caretAt=hs+3;
      st.out+='---';
      continue;
    }
    /* #120 네모칸 → [box]…[/box] (안쪽 서식은 그대로) · #145 색이 있으면 [box:sky] */
    if(n.classList && n.classList.contains('co-b')){
      st.out+=richFmtDelta(st, RICH_CLOSED);
      if(st.out && st.out.slice(-1)!=='\n') st.out+='\n';
      var bcol='';
      for(var bci=0;bci<BX_COLORS.length;bci++){ if(n.classList.contains('bx-'+BX_COLORS[bci])){ bcol=BX_COLORS[bci]; break; } }
      var saveAl=st.al; st.al='';
      st.out+='[box'+(bcol? ':'+bcol:'')+']\n';
      richWalk(n, {b:false,u:false,c:'',s:false,h:false,i:false,d:false,z:0}, st);
      /* #138 상자 안에서 열린 굵게·색 같은 서식은 반드시 `[/box]` 앞에서 닫는다 —
         닫는 표시가 상자 밖으로 나가면 `**[c:#…]` / `[/c]**` 처럼 짝이 갈라져 원문이 보인다 */
      st.out+=richFmtDelta(st, RICH_CLOSED);
      if(st.out.slice(-1)!=='\n') st.out+='\n';
      st.out+='[/box]';
      st.al=saveAl;
      /* 다음이 <br>·문단이면 그쪽이 줄을 나누므로 줄바꿈을 더하지 않는다(빈 줄이 쌓이지 않게) */
      var nxb=n.nextSibling;
      var nb=(nxb && nxb.nodeType===1 && (nxb.tagName==='BR' || nxb.tagName==='DIV' || nxb.tagName==='P' || nxb.tagName==='LI'));
      if(!nb) st.out+='\n';
      continue;
    }
    /* #123 사진 위 빈 줄 — 비어 있으면 저장 글자에 아무것도 더하지 않는다 */
    if(n.classList && n.classList.contains('re-pre')){
      if(richBlankBlock(n)) continue;
      richWalk(n, {b:false,u:false,c:'',s:false,h:false,i:false,d:false,z:0}, st);
      if(st.out && st.out.slice(-1)!=='\n') st.out+='\n';
      continue;
    }
    var f2={b:fmt.b, u:fmt.u, c:fmt.c, s:fmt.s, h:fmt.h, i:fmt.i, d:fmt.d, z:fmt.z};
    try{
      var cs=window.getComputedStyle(n);
      if(cs){
        /* 굵기는 상속되는 값이라 계산된 값을 그대로 쓴다 (#65 font-weight:400 으로 벗긴 구간도)
           굵은 글씨 바로 안의 400 짜리 상자는 보통 글씨로 읽힌다 */
        var fwTxt=String(cs.fontWeight||'');
        var fwNum=parseInt(fwTxt,10)||0;
        if(fwTxt==='bold'||fwTxt==='bolder') f2.b=true;
        else if(fwTxt==='normal'||fwTxt==='lighter') f2.b=false;
        else if(fwNum) f2.b=(fwNum>=600);
        if(String(cs.textDecorationLine||cs.textDecoration||'').indexOf('underline')>=0) f2.u=true;
        var col=rgbToHex6(cs.color);
        if(col && col!==st.base) f2.c=col;
      }
    }catch(e){}
    /* #104·#106 작은 글씨·줄간격 좁게는 상자 표시로 읽는다(격자 안 사진 칩 등은 richSkipInFmt 로 따로 뺀다) */
    try{
      if(n.classList){
        if(n.classList.contains('fs')) f2.s=true;
        if(n.classList.contains('lht-e')) f2.h=true;
        if(n.classList.contains('it')) f2.i=true;      /* #151 기울임 */
        if(n.classList.contains('stk')) f2.d=true;     /* #149 취소선 */
        var szl=szLevelOf(n); if(szl) f2.z=szl;        /* #148 글씨 크기 */
      }
    }catch(e){}
    if(tag==='DIV'||tag==='P'||tag==='LI'){
      /* #79 문단 경계 — 문단 하나가 한 줄. 맨 앞 빈 줄은 버리고, 빈 문단(<div><br></div>)의
         안쪽 <br>은 세지 않아 두 줄이 되지 않게 한다 */
      if(st.out) richBreak(st);
      if(richBlankBlock(n)){
        if(st.c && st.caretAt==null && (st.c.node===n || (n.contains && n.contains(st.c.node)))) st.caretAt=st.out.length;
        continue;
      }
      /* #150 정렬 블록 — 줄 머리에 `[al:c]`·`[al:r]` 를 붙이고 안쪽 줄바꿈마다 다시 붙인다 */
      var alDir=(n.classList && n.classList.contains('al-c'))? 'c' : ((n.classList && n.classList.contains('al-r'))? 'r' : '');
      if(alDir){ st.out+=richFmtDelta(st, RICH_CLOSED); st.out+='[al:'+alDir+']'; st.al=alDir; }
      richWalk(n, f2, st);
      if(alDir){
        st.al='';
        /* 정렬 블록 다음에 <br>·문단이 없으면 여기서 줄을 닫는다(다음 글이 같은 줄로 붙지 않게) */
        var nxa=n.nextSibling;
        var nba=(nxa && nxa.nodeType===1 && (nxa.tagName==='BR'||nxa.tagName==='DIV'||nxa.tagName==='P'||nxa.tagName==='LI'));
        if(!nba && st.out.slice(-1)!=='\n') st.out+='\n';
      }
      continue;
    }
    richWalk(n, f2, st);
  }
  if(st.c && st.c.node===node && st.c.off>=kids.length && st.caretAt==null) st.caretAt=st.out.length;
}
/* 편집창 DOM → 저장 글자. opt.caret(커서 위치) / opt.target(글자 오프셋)을 함께 계산한다 */
function richTextFromEl(el, opt){
  opt=opt||{};
  var st={out:'', cur:{b:false,u:false,c:'',s:false,h:false,i:false,d:false,z:0}, base:'', caretAt:null, hit:null, al:'',
          target:(opt.target==null? null : opt.target), c:opt.caret||null};
  if(el){
    try{ st.base=rgbToHex6(window.getComputedStyle(el).color); }catch(e){}
    richWalk(el, {b:false,u:false,c:'',s:false,h:false,i:false,d:false,z:0}, st);
    st.out+=richFmtDelta(st, RICH_CLOSED);
  }
  /* #79 글 끝의 빈 줄(커서 자리·브라우저가 붙인 <br>)은 내용이 아니라 모두 지운다 */
  var txt=st.out;
  while(txt.slice(-1)==='\n') txt=txt.slice(0,-1);
  /* #104 커서 자리용 제로폭 문자는 저장 글자에 남기지 않는다 (커서 위치도 함께 당긴다) */
  if(txt.indexOf('\u200b')>=0){
    if(st.caretAt!=null) st.caretAt-=((txt.slice(0, st.caretAt).match(/\u200b/g)||[]).length);
    txt=txt.split('\u200b').join('');
  }
  if(st.caretAt!=null) st.caretAt=Math.max(0, Math.min(txt.length, st.caretAt));
  return {text:txt, caretAt:st.caretAt, hit:st.hit};
}
function richEditorText(el){ return el? richTextFromEl(el).text : ''; }
function richCaretOffset(el){
  if(!el) return null;
  var sel=window.getSelection();
  if(!sel || !sel.rangeCount) return null;
  var r=sel.getRangeAt(0);
  if(!el.contains(r.startContainer)) return null;
  var res=richTextFromEl(el, {caret:{node:r.startContainer, off:r.startOffset}});
  return (res.caretAt==null)? null : res.caretAt;
}
function richSetSel(el, node, off){
  var sel=window.getSelection();
  if(!sel) return false;
  var nr=document.createRange();
  try{ nr.setStart(node, off); }
  catch(e){ try{ nr.selectNodeContents(el); nr.collapse(false); }catch(_){ return false; } }
  nr.collapse(true);
  sel.removeAllRanges(); sel.addRange(nr);
  return true;
}
function richPlaceCaretEnd(el){
  if(!el) return false;
  var sel=window.getSelection();
  if(!sel) return false;
  var nr=document.createRange();
  nr.selectNodeContents(el); nr.collapse(false);
  sel.removeAllRanges(); sel.addRange(nr);
  return true;
}
function richSetCaretByOffset(el, offset){
  if(!el) return false;
  var res=richTextFromEl(el, {target:offset});
  /* 서식 표시 안쪽을 가리키면 가까운 글자 경계로 붙인다 */
  if((!res.hit || !res.hit.node) && offset!=null){
    for(var d=1; d<=14 && !(res.hit && res.hit.node); d++){
      res=richTextFromEl(el, {target:Math.min(offset+d, richEditorText(el).length)});
    }
    for(var d2=1; d2<=14 && !(res.hit && res.hit.node); d2++){
      res=richTextFromEl(el, {target:Math.max(0, offset-d2)});
    }
  }
  if(res.hit && res.hit.node){
    var n=res.hit.node, o=res.hit.off;
    if(n.nodeType===3) o=Math.max(0, Math.min(o, n.data.length));
    else o=Math.max(0, Math.min(o, n.childNodes.length));
    return richSetSel(el, n, o);
  }
  return richPlaceCaretEnd(el);
}
/* 커서 자리에 글자·줄바꿈을 넣는다 (사진 코드·토글 들여쓰기 등) */
function richInsertText(el, txt){
  if(!el) return false;
  var sel=window.getSelection();
  if(!sel) return false;
  if(!sel.rangeCount || !el.contains(sel.getRangeAt(0).commonAncestorContainer)) richPlaceCaretEnd(el);
  if(!sel.rangeCount) return false;
  var r=sel.getRangeAt(0);
  try{ r.deleteContents(); }catch(e){}
  var parts=String(txt==null? '' : txt).split('\n');
  var frag=document.createDocumentFragment(), last=null;
  for(var i=0;i<parts.length;i++){
    if(i>0){ var br=document.createElement('br'); frag.appendChild(br); last=br; }
    if(parts[i]){ var tn=document.createTextNode(parts[i]); frag.appendChild(tn); last=tn; }
  }
  if(!last){ var end=document.createTextNode(''); frag.appendChild(end); last=end; }
  try{ r.insertNode(frag); }catch(e){ return false; }
  /* #92 새 줄 커서 자리용 <br> — (1) 넣은 자리 뒤에 아무 내용도 없을 때만, (2) `data-filler` 표시와 함께.
     예전에는 표시 없는 <br> 을 늘 하나 더 붙여, 엔터 뒤에 이어 쓰면 <br><br>(두 줄)로 저장됐다. */
  if(last.nodeType===1 && richEndNeedsFiller(el, last)){
    try{
      var fbr=document.createElement('br');
      fbr.setAttribute('data-filler','1');
      last.parentNode.insertBefore(fbr, last.nextSibling);
    }catch(e){}
  }
  var nr=document.createRange();
  if(last.nodeType===3) nr.setStart(last, last.data.length); else nr.setStartAfter(last);
  nr.collapse(true);
  sel.removeAllRanges(); sel.addRange(nr);
  return true;
}
/* #92 넣은 자리 뒤에 진짜 내용이 없을 때만 true — 뒤에 <br>(진짜 줄바꿈)·글자·사진·체크 상자가 있으면
   커서 자리용 <br> 이 필요 없다(넣으면 그 자체가 한 줄로 더 세어질 수 있다) */
function richEndNeedsFiller(el, node){
  var n=node;
  while(n && n!==el){
    var s=n.nextSibling;
    while(s){
      if(s.nodeType===3){ if((s.data||'').replace(/[\s\u00a0\u200b]/g,'')) return false; }
      else if(s.nodeType===1){
        if(!(s.tagName==='BR' && s.getAttribute && s.getAttribute('data-filler')==='1')) return false;
      }
      s=s.nextSibling;
    }
    n=n.parentNode;
  }
  return true;
}
/* ══════════════════ #66 붙여넣기 서식 유지 ══════════════════
   클립보드의 HTML에서 우리가 쓰는 서식(굵게·밑줄·글자색)만 골라 편집창에 그대로 넣는다.
   배경색·글꼴·크기·링크 같은 잡동사니는 버리고, 줄·문단 경계는 <br> 하나로 맞춘다. */
function diaryPasteFrag(html, baseColor){
  var doc;
  try{ doc=new DOMParser().parseFromString(String(html||''),'text/html'); }catch(e){ return null; }
  if(!doc || !doc.body) return null;
  var frag=document.createDocumentFragment();
  var wrote=false, lastBr=false;
  function put(node){
    frag.appendChild(node);
    wrote=true;
    lastBr=(node.nodeType===1 && node.tagName==='BR');
  }
  function brk(){ if(!wrote || lastBr) return; put(document.createElement('br')); }
  function wrapText(text, f){
    var node=document.createTextNode(text);
    if(f.c){ var sp=document.createElement('span'); sp.style.color=f.c; sp.appendChild(node); node=sp; }
    if(f.u){ var uu=document.createElement('u'); uu.appendChild(node); node=uu; }
    if(f.b){ var bb=document.createElement('b'); bb.appendChild(node); node=bb; }
    return node;
  }
  var PASTE_BLOCK=/^(DIV|P|LI|UL|OL|DL|DT|DD|H[1-6]|TR|TABLE|TBODY|THEAD|TFOOT|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|FIGURE|FIGCAPTION)$/;
  var PASTE_SKIP=/^(SCRIPT|STYLE|IMG|PICTURE|SOURCE|VIDEO|AUDIO|IFRAME|SVG|CANVAS|OBJECT|EMBED|INPUT|BUTTON|TEXTAREA|SELECT|META|LINK|NOSCRIPT|TEMPLATE)$/;
  function walk(node, fmt){
    var kids=node.childNodes||[];
    for(var i=0;i<kids.length;i++){
      var n=kids[i];
      if(n.nodeType===3){
        var t=String(n.data||'').replace(/\u00a0/g,' ').replace(/\r\n?/g,'\n');
        if(!t) continue;
        var f={b:fmt.b, u:fmt.u, c:fmt.c};
        var segs=t.split('\n');
        for(var k=0;k<segs.length;k++){
          if(k>0) brk();
          if(segs[k]) put(wrapText(segs[k], f));
        }
        continue;
      }
      if(n.nodeType!==1) continue;
      var tag=String(n.tagName||'').toUpperCase();
      var cls=' '+String(n.className||'')+' ';
      if(tag==='BR'){ brk(); continue; }
      if(PASTE_SKIP.test(tag)) continue;
      if(cls.indexOf(' re-ph ')>=0) continue;   /* 사진 칩은 글자만 가져오지 않는다 */
      if(cls.indexOf(' cb-g ')>=0){ var pcv=n.getAttribute('data-v'); put(wrapText(pcv==='1'? CB_ON : (pcv==='2'? CB_SKIP : CB_OFF), fmt)); continue; }
      var f2={b:fmt.b, u:fmt.u, c:fmt.c};
      if(tag==='B'||tag==='STRONG') f2.b=true;
      if(tag==='U'||tag==='INS') f2.u=true;
      var sty=n.style||{};   /* 바깥 문서라 계산된 스타일은 못 읽는다 — tag·인라인 style 만 본다 */
      var fw=String(sty.fontWeight||'').toLowerCase();
      if(fw){
        var fwn=parseInt(fw,10);
        if(fw==='bold'||fw==='bolder'||(fwn||0)>=600) f2.b=true;
        else if(fw==='normal'||fw==='lighter'||(fwn||0)>0) f2.b=false;
      }
      var deco=String(sty.textDecorationLine||sty.textDecoration||'').toLowerCase();
      if(deco.indexOf('underline')>=0) f2.u=true;
      var col=rgbToHex6(sty.color||'') || (tag==='FONT'? rgbToHex6(n.getAttribute('color')||'') : '');
      /* 기본 글자색·검정은 서식으로 남기지 않는다(외부 페이지 잡동사니 제거) */
      if(col && col!==baseColor && col!=='#000000') f2.c=col;
      var isBlock=PASTE_BLOCK.test(tag);
      if(isBlock) brk();
      walk(n, f2);
      if(isBlock) brk();
    }
  }
  walk(doc.body, {b:false, u:false, c:''});
  /* 끝에 남은 빈 줄은 버린다(붙여넣은 글 뒤에 빈 줄이 생기지 않게) */
  while(frag.lastChild && frag.lastChild.nodeType===1 && frag.lastChild.tagName==='BR') frag.removeChild(frag.lastChild);
  return {frag:frag, empty:!wrote};
}
/* 커서 자리에 DOM 조각을 넣고 커서를 그 끝에 둔다 */
function richInsertFrag(ed, frag){
  if(!ed || !frag) return false;
  var sel=window.getSelection();
  if(!sel) return false;
  if(!sel.rangeCount || !ed.contains(sel.getRangeAt(0).commonAncestorContainer)) richPlaceCaretEnd(ed);
  if(!sel.rangeCount) return false;
  var r=sel.getRangeAt(0);
  try{ r.deleteContents(); }catch(e){}
  var last=frag.lastChild;
  try{ r.insertNode(frag); }catch(e){ return false; }
  if(!last) return true;
  var nr=document.createRange();
  try{
    if(last.nodeType===3) nr.setStart(last, last.data.length);
    else if(last.parentNode) nr.setStartAfter(last);
    else return true;
  }catch(e){ return true; }
  nr.collapse(true);
  sel.removeAllRanges(); sel.addRange(nr);
  return true;
}
/* ══════════════════ #50 체크리스트 (☐ / ☑) ══════════════════
   저장 글자에는 ☐(U+2610)·☑(U+2611) 글자 하나가 그대로 들어간다(기존 기록·백업과 그대로 호환).
   편집창에서는 네모 상자(.cb-g)로 보이고, 누르면 체크가 바뀐다. 보기·인쇄도 같은 모양으로 그린다. */
var CB_OFF='\u2610', CB_ON='\u2611', CB_SKIP='\u2715';
/* #94 세 단계: 0 ☐ → 1 ☑ → 2 ✕ → 0 */
var CB_NEXT=[CB_ON, CB_SKIP, CB_OFF];
function cbStateOf(ch){ return (ch===CB_ON)? 1 : ((ch===CB_SKIP)? 2 : 0); }
function cbChipLabel(v){ return (v===1)? ' (체크됨)' : (v===2? ' (못 함)' : ''); }
var CB_LINE_RE=/^(\s*)(?:[-*•·]\s*)?\[\s*([xX✓✔]?)\s*\]\s$/;
function cbChipHTML(v){
  v=(v===1||v===2)? v : 0;
  return '<span class="cb-g" contenteditable="false" data-v="'+v+'" role="checkbox" aria-checked="'+(v===1?'true':'false')+'" aria-label="체크박스'+cbChipLabel(v)+'"></span>';
}
function cbReadHTML(v){
  v=(v===1||v===2)? v : 0;
  return '<span class="cb-g cbx" data-v="'+v+'" role="checkbox" aria-checked="'+(v===1?'true':'false')+'"></span>';
}
function cbFmtHTML(html){
  if(html.indexOf(CB_OFF)<0 && html.indexOf(CB_ON)<0 && html.indexOf(CB_SKIP)<0) return html;
  return html.split(CB_OFF).join(cbChipHTML(0)).split(CB_ON).join(cbChipHTML(1)).split(CB_SKIP).join(cbChipHTML(2));
}
function cbRenderHTML(html){
  if(html.indexOf(CB_OFF)<0 && html.indexOf(CB_ON)<0 && html.indexOf(CB_SKIP)<0) return html;
  return html.split(CB_OFF).join(cbReadHTML(0)).split(CB_ON).join(cbReadHTML(1)).split(CB_SKIP).join(cbReadHTML(2));
}
/* 보기 화면의 체크 상자에 날짜·영역·번호를 붙여 누를 수 있게 만든다 */
function cbIndexHTML(html, ds, cid){
  if(!html || html.indexOf('cb-g')<0) return html;
  var k=0;
  return html.replace(/<span class="cb-g cbx" data-v="([012])"[^>]*><\/span>/g, function(all, v){
    k++;
    return '<span class="cb-g cbx" data-v="'+v+'" role="checkbox" tabindex="0" aria-checked="'+(v==='1'?'true':'false')+'"'
      +' data-act="togcb" aria-label="체크박스" data-cbdate="'+ds+'" data-cbcid="'+esc(cid)+'" data-cbn="'+k+'"></span>';
  });
}
/* 저장 글자에서 n번째 체크 상자가 있는 줄의 글자 */
function cbLineOf(t, n){
  var cnt=0, idx=-1, s=String(t||'');
  for(var i=0;i<s.length;i++){
    var ch=s.charAt(i);
    if(ch===CB_OFF||ch===CB_ON||ch===CB_SKIP){ cnt++; if(cnt===n){ idx=i; break; } }
  }
  if(idx<0) return '';
  var ls=s.lastIndexOf('\n', idx-1)+1;
  var le=s.indexOf('\n', idx); if(le<0) le=s.length;
  return s.slice(ls, le);
}
/* 체크 상자를 벗긴 항목 글자 */
function cbItemText(line){
  return String(line==null? '':line).replace(/^\s*[\u2610\u2611\u2715]\s*/,'').replace(/\s+$/,'');
}
/* #95 ✕(못 함)로 바꾼 항목을 다음 날(D+1) 같은 영역 맨 위에 ☐ 로 옮긴다 */
function carryOverSkip(ds, cid, text, n){
  try{
    if(!ds || !cid) return false;
    var item=cbItemText(cbLineOf(text, n));
    if(!item) return false;
    var d1=addDays(ds,1);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d1)) return false;
    var key=normKey(stripFmt(item));
    if(!key) return false;
    var touchedCurrent=false, added=0;
    function hasIt(sec){
      if(!sec || !sec.t) return false;
      var lines=String(sec.t).split('\n');
      for(var i=0;i<lines.length;i++){ if(normKey(stripFmt(cbItemText(lines[i])))===key) return true; }
      return false;
    }
    function prepend(sec){
      if(!sec) return false;
      if(hasIt(sec)) return false;
      var body=String(sec.t||'').replace(/\s+$/,'');
      sec.t=CB_OFF+' '+item+(body? '\n'+body : '');
      return true;
    }
    /* 1) 지금 편집 중인 날이 바로 내일이면 그 편집본에 먼저 넣는다 */
    if(current && current.date===d1){
      var sc=ensureSec(cid);
      if(prepend(sc)){ added++; touchedCurrent=true; }
    }
    /* 2) 기기에 남아 있는 임시저장본 */
    var dr=state.drafts[d1];
    if(dr && dr.sections){
      if(!dr.sections[cid]) dr.sections[cid]={m:0,t:'',p:[]};
      if(prepend(dr.sections[cid])) added++;
    }
    /* 3) 저장된 기록 — 편집 중인 날이면 커밋될 때 반영된다 */
    if(!(current && current.date===d1)){
      var en=state.entries[d1];
      if(!en){ en=state.entries[d1]={sections:{}, savedAt:Date.now()}; }
      if(!en.sections) en.sections={};
      if(!en.sections[cid]) en.sections[cid]={m:0,t:'',p:[]};
      if(prepend(en.sections[cid])){ added++; if(!en.savedAt) en.savedAt=Date.now(); }
    }
    if(!added) return false;
    if(touchedCurrent) markEdited(); else scheduleSave();
    try{ saveNow(); }catch(e){}
    Cloud.pushEntry(d1);
    if(touchedCurrent && activeTab==='write') setTimeout(function(){
      /* #163 다시 그리더라도 화면·스크롤이 맨 위로 튀지 않게 */
      try{
        var yCb=window.scrollY||0;
        var edA=document.querySelector('#sections .sec[data-cat="'+cssEsc(cid)+'"] .sec-text');
        var scA=edA? edA.closest('.sec-scroll') : null;
        var topA=scA? scA.scrollTop : 0;
        renderSections();
        var edB=document.querySelector('#sections .sec[data-cat="'+cssEsc(cid)+'"] .sec-text');
        var scB=edB? edB.closest('.sec-scroll') : null;
        if(scB) scB.scrollTop=topA;
        if((window.scrollY||0)!==yCb) window.scrollTo(0, yCb);
      }catch(e){ try{ renderSections(); }catch(_){} }
    }, 0);
    toast('내일 같은 영역 맨 위에 옮겼어요', 2400);
    return true;
  }catch(e){ return false; }
}
/* 보기 화면에서 체크 상자를 눌렀을 때 — 그 날 기록의 같은 번호 체크를 바꾸고 바로 저장한다 */
function toggleEntryCheckbox(ds, cid, n, el){
  var ent=state.entries[ds];
  var sec=ent && ent.sections? ent.sections[cid] : null;
  if(!sec || !n || !sec.t) return;
  var t=String(sec.t), out='', cnt=0, hit=-1, cur=0;
  for(var i=0;i<t.length;i++){
    var ch=t.charAt(i);
    if(ch===CB_OFF || ch===CB_ON || ch===CB_SKIP){
      cnt++;
      if(cnt===n){ cur=cbStateOf(ch); out+=CB_NEXT[cur]; hit=i; continue; }
    }
    out+=ch;
  }
  if(hit<0) return;
  var next=(cur+1)%3;
  sec.t=out;
  ent.savedAt=Date.now();
  /* 쓰기 화면의 편집본·임시저장본도 같은 글자로 맞춰 둔다 */
  if(current && current.date===ds && current.sections[cid]) current.sections[cid].t=out;
  if(state.drafts[ds] && state.drafts[ds].sections && state.drafts[ds].sections[cid]) state.drafts[ds].sections[cid].t=out;
  saveNow();
  if(next===2) carryOverSkip(ds, cid, out, n);
  Cloud.pushEntry(ds);
  /* ✕ 취소선은 그려진 글자 모양이라 화면을 다시 그린다(스크롤 위치는 그대로) */
  var y=window.scrollY||0;
  try{ renderRead(); }catch(e){}
  try{ window.scrollTo(0,y); }catch(e){}
}
/* 편집창의 체크 상자 → 저장 글자(☐/☑/✕). 사진 칩처럼 커서 위치도 살린다 */
function richEmitCb(el, st){
  var dv=el.getAttribute('data-v');
  var ch=(dv==='1')? CB_ON : ((dv==='2')? CB_SKIP : CB_OFF);
  st.out+=richFmtDelta(st, RICH_CLOSED);
  var start=st.out.length, len=ch.length;
  var p=el.parentNode, idx=0;
  for(var i=0;i<p.childNodes.length;i++){ if(p.childNodes[i]===el){ idx=i; break; } }
  if(st.target!=null && st.hit==null){
    if(st.target<=start) st.hit={node:p, off:idx};
    else if(st.target===start+len) st.hit={node:p, off:idx+1};
  }
  if(st.c && st.c.node===el && st.caretAt==null) st.caretAt=start+len;
  st.out+=ch;
}
/* #117 편집창의 글자 지도 — 서식 태그(색·굵게)는 빼고 화면에 보이는 글자만 센다.
   저장 글자로 바꾸면 [c:#…] 같은 표시가 줄 앞에 끼여 `-[]`·`---`를 못 알아보던 문제를 피한다. */
function richCharMap(ed){
  var map=[];
  function walk(node){
    var kids=node.childNodes||[];
    for(var i=0;i<kids.length;i++){
      var n=kids[i];
      if(n.nodeType===3){
        var d=n.data||'';
        for(var k=0;k<d.length;k++){
          var ch=d.charAt(k);
          if(ch==='\u200b') continue;   /* 커서 자리용 제로폭 문자는 글자로 세지 않는다 */
          map.push({n:n,o:k,ch:ch});
        }
        continue;
      }
      if(n.nodeType!==1) continue;
      /* 사진·체크·구분선 칩은 글자 하나로 센다 — 줄 앞에 칩이 있으면 `-[]`·`---`로 보지 않는다 */
      if(n.classList && (n.classList.contains('re-ph')||n.classList.contains('cb-g')||n.classList.contains('hr-g')||n.classList.contains('reph-bar')||n.classList.contains('ph-rsz'))){
        map.push({n:n, chip:true, ch:'\u0001'});
        continue;
      }
      if(n.getAttribute && n.getAttribute('contenteditable')==='false') continue;
      if(n.tagName==='BR'){ map.push({n:n,br:true,ch:'\n'}); continue; }
      var block=(n.tagName==='DIV'||n.tagName==='P'||n.tagName==='LI');
      if(block && map.length && map[map.length-1].ch!=='\n') map.push({n:n,blk:true,ch:'\n'});
      walk(n);
    }
  }
  walk(ed);
  return map;
}
function richLineInfoAtCaret(ed){
  if(!ed || !ed.isConnected) return null;
  var sel=window.getSelection();
  if(!sel || !sel.rangeCount) return null;
  var r=sel.getRangeAt(0);
  if(!r.collapsed) return null;
  if(!ed.contains(r.startContainer)) return null;
  var map=richCharMap(ed), idx=-1, i, e;
  if(r.startContainer.nodeType===3){
    for(i=0;i<map.length;i++){ e=map[i]; if(e.n===r.startContainer && !e.br && !e.blk && e.o===r.startOffset){ idx=i; break; } }
    if(idx<0){ for(i=map.length-1;i>=0;i--){ e=map[i]; if(e.n===r.startContainer && !e.br && !e.blk){ idx=i+1; break; } } }
  } else {
    var host=r.startContainer, pos=r.startOffset;
    if(host===ed || (host.nodeType===1 && ed.contains(host))){
      var before=(host.childNodes && pos>0)? host.childNodes[pos-1] : null;
      if(!before) idx=0;
      else {
        for(i=map.length-1;i>=0;i--){ e=map[i]; if(e.n===before){ idx=i+1; break; } }
      }
    }
  }
  if(idx<0) return null;
  var ls=idx; while(ls>0 && map[ls-1].ch!=='\n') ls--;
  var le=idx; while(le<map.length && map[le].ch!=='\n') le++;
  var pre='', suf='';
  for(i=ls;i<idx;i++) pre+=map[i].ch;
  for(i=idx;i<le;i++) suf+=map[i].ch;
  return {map:map, ls:ls, le:le, idx:idx, pre:pre, suf:suf};
}
/* 보이는 글자 구간 [from,to) 를 칩 하나로 바꾸고 커서를 칩 뒤에 둔다 */
function richReplaceWithChip(ed, info, from, to, chip){
  if(!ed || !info || from>=to) return false;
  var a=info.map[from], b=info.map[to-1];
  if(!a || !b || a.br || b.br || a.blk || b.blk || a.chip || b.chip) return false;
  var r=document.createRange();
  try{ r.setStart(a.n, a.o); r.setEnd(b.n, b.o+1); }catch(e){ return false; }
  try{ r.deleteContents(); r.insertNode(chip); }catch(e){ return false; }
  var sel=window.getSelection();
  try{
    var nr=document.createRange(); nr.setStartAfter(chip); nr.collapse(true);
    sel.removeAllRanges(); sel.addRange(nr);
  }catch(e){}
  return true;
}
/* '-[]' 또는 '- []' 쓰고 스페이스(또는 엔터)를 누르면 ☐ 로 바꿔 준다 — 색·굵게가 섞여 있어도 */
function checklistConvert(ed, pids, fromEnter){
  if(!ed || !ed.isConnected || ed.__composing) return false;
  if(!/\[\s*[xX✓✔]?\s*\]/.test(String(ed.textContent||''))) return false;   /* 빠른 걸러내기 */
  var info=richLineInfoAtCaret(ed);
  if(!info) return false;
  /* 줄 앞에서 `-[]` 를 치면 그 줄이 체크 항목이 된다 — 뒤에 글이 있어도 그대로 항목 글이 된다 */
  var m=(info.pre+(fromEnter? ' ':'')).match(CB_LINE_RE);
  if(!m) return false;
  var from=info.ls+m[1].length;
  var wrap=document.createElement('span');
  wrap.innerHTML=cbChipHTML(m[2]? 1 : 0);
  var chip=wrap.firstChild;
  if(!chip) return false;
  if(!richReplaceWithChip(ed, info, from, info.idx, chip)) return false;
  ed.classList.remove('is-empty');
  autoGrow(ed);
  return true;
}
/* #118 한 줄이 `---` 이면 노션처럼 가로 구분선 칩으로 바꾼다 (저장 글자는 `---` 그대로) */
function dividerConvert(ed, fromEnter){
  if(!ed || !ed.isConnected || ed.__composing) return false;
  if(String(ed.textContent||'').indexOf('---')<0) return false;   /* 빠른 걸러내기 */
  var info=richLineInfoAtCaret(ed);
  if(!info) return false;
  if(/\S/.test(info.suf)) return false;
  if(!/^\s*---\s*$/.test(info.pre+(fromEnter? ' ' : ''))) return false;
  var chip=document.createElement('span');
  chip.className='hr-g'; chip.setAttribute('contenteditable','false');
  chip.setAttribute('data-hr','1'); chip.setAttribute('role','separator'); chip.setAttribute('aria-label','가로 구분선');
  if(!richReplaceWithChip(ed, info, info.ls, info.idx, chip)) return false;
  /* #128 구분선을 만든 직후 커서를 바로 아래 새 줄로 내린다(자동 엔터) */
  hrCaretNextLine(ed, chip);
  autoGrow(ed);
  return true;
}
/* ══════════ #127·#128 가로 분기선(.hr-g) — 만들면 아래 줄로, 끝으면 ✕/백스페이스로 ══════════ */
function hrEditorOf(chip){
  var p=chip? chip.parentNode : null;
  while(p){
    if(p.nodeType===1 && (p.classList.contains('sec-text') || p.id==='memoBodyIn')) return p;
    p=p.parentNode;
  }
  return null;
}
/* #128 선 바로 아래 빈 줄로 커서를 내린다 — 바로 뒤에 이미 줄바꿈이 있으면 그 줄 첫머리로 */
function hrCaretNextLine(ed, chip){
  if(!ed || !chip || !chip.parentNode) return false;
  var sel=window.getSelection();
  if(!sel) return false;
  var par=chip.parentNode, nx=chip.nextSibling;
  while(nx && ((nx.nodeType===3 && !String(nx.data||'').replace(/[\s\u00a0\u200b]/g,'')) ||
               (nx.nodeType===1 && nx.tagName==='BR' && nx.getAttribute('data-filler')==='1'))){
    nx=nx.nextSibling;
  }
  var nr=document.createRange();
  if(nx && nx.nodeType===1 && nx.tagName==='BR'){
    nr.setStartAfter(nx); nr.collapse(true);
  } else {
    var br=document.createElement('br');
    par.insertBefore(br, nx);
    nr.setStartAfter(br); nr.collapse(true);
    try{
      if(richEndNeedsFiller(ed, br)){
        var fb=document.createElement('br');
        fb.setAttribute('data-filler','1');
        par.insertBefore(fb, br.nextSibling);
      }
    }catch(e){}
  }
  try{ sel.removeAllRanges(); sel.addRange(nr); }catch(e){ return false; }
  return true;
}
/* 커서 바로 앞(-1)/뒤(1)의 `가로 구분선` 칩 — 빈 글자·커서 자리 <br>과 바로 옆 <br> 하나까지 건너뛴다 */
function hrDeep(n, dir){
  if(!n) return null;
  while(dir<0? n.lastChild : n.firstChild){ n=dir<0? n.lastChild : n.firstChild; }
  return n;
}
function hrStep(n, dir, root){
  if(!n) return null;
  if(dir<0){
    if(n.previousSibling) return hrDeep(n.previousSibling, -1);
    var p=n.parentNode;
    while(p && p!==root){ if(p.previousSibling) return hrDeep(p.previousSibling, -1); p=p.parentNode; }
    return null;
  }
  if(n.nextSibling) return hrDeep(n.nextSibling, 1);
  var p2=n.parentNode;
  while(p2 && p2!==root){ if(p2.nextSibling) return hrDeep(p2.nextSibling, 1); p2=p2.parentNode; }
  return null;
}
function hrNearChip(ed, dir){
  var sel=window.getSelection();
  if(!sel || !sel.rangeCount) return null;
  var r=sel.getRangeAt(0);
  if(!r.collapsed) return null;
  if(!ed.contains(r.startContainer)) return null;
  var node=r.startContainer, off=r.startOffset, cand=null;
  if(node.nodeType===3){
    if(dir<0 && off>0) return null;
    if(dir>0 && off<(node.data||'').length) return null;
    cand=hrStep(node, dir, ed);
  } else {
    if(dir<0) cand=off>0? hrDeep(node.childNodes[off-1], -1) : hrStep(node, -1, ed);
    else cand=hrDeep(node.childNodes[off] || null, 1) || hrStep(node, 1, ed);
  }
  var brs=0;
  while(cand){
    if(cand.nodeType===3 && !String(cand.data||'').replace(/[\s\u00a0\u200b]/g,'')){ cand=hrStep(cand, dir, ed); continue; }
    if(cand.nodeType===1 && cand.tagName==='BR'){
      if(cand.getAttribute('data-filler')==='1'){ cand=hrStep(cand, dir, ed); continue; }
      if(brs<1){ brs++; cand=hrStep(cand, dir, ed); continue; }
      return null;
    }
    break;
  }
  if(cand && cand.nodeType===1 && cand.classList && cand.classList.contains('hr-g')) return cand;
  return null;
}
var hrSelChip=null;
function hrXBtn(){
  var b=$('hrXBtn');
  if(b) return b;
  b=document.createElement('button');
  b.id='hrXBtn'; b.className='hr-x'; b.type='button'; b.textContent='✕';
  b.setAttribute('aria-label','가로 구분선 지우기');
  b.title='가로 구분선 지우기';
  b.addEventListener('mousedown', function(e){ e.preventDefault(); });
  b.addEventListener('click', function(e){
    e.preventDefault(); e.stopPropagation();
    var c=hrSelChip;
    if(c) hrDeleteChip(c);
  });
  document.body.appendChild(b);
  return b;
}
function hrSelect(chip){
  if(hrSelChip && hrSelChip!==chip) hrSelChip.classList.remove('hr-sel');
  hrSelChip=chip;
  chip.classList.add('hr-sel');
  var b=hrXBtn(), r=chip.getBoundingClientRect(), w=24;
  b.style.display='flex';
  b.style.left=Math.max(6, Math.min(window.innerWidth-w-6, r.right-w-2))+'px';
  b.style.top=Math.max(6, Math.min(window.innerHeight-w-6, r.top+(r.height-w)/2))+'px';
}
function hrDeselect(){
  if(hrSelChip) hrSelChip.classList.remove('hr-sel');
  hrSelChip=null;
  var b=$('hrXBtn');
  if(b) b.style.display='none';
}
/* 선을 지우면 앞뒤 <br> 하나를 함께 지워 빈 줄이 생기지 않게 하고 커서를 그 자리에 둔다 */
function hrDeleteChip(chip){
  if(!chip || !chip.parentNode) return false;
  if(!chip.isConnected){ hrDeselect(); return false; }   /* 다시 그려진 뒤 남은 참조 */
  var ed=hrEditorOf(chip), par=chip.parentNode;
  var nx=chip.nextSibling, pv=chip.previousSibling;
  if(nx && nx.nodeType===1 && nx.tagName==='BR'){
    par.removeChild(nx);
  } else if(pv && pv.nodeType===1 && pv.tagName==='BR'){
    var pp=pv.previousSibling;
    par.removeChild(pv);
    pv=pp;
  }
  par.removeChild(chip);
  hrDeselect();
  var sel=window.getSelection();
  if(sel){
    var nr=document.createRange();
    try{
      if(pv) nr.setStartAfter(pv); else nr.setStart(par, 0);
      nr.collapse(true);
      sel.removeAllRanges(); sel.addRange(nr);
    }catch(e){}
  }
  if(ed){
    if(ed.id==='memoBodyIn'){ try{ memoAfterEdit(ed); }catch(e){} }
    else syncSectionText(ed);
  }
  return true;
}
/* #120 커서 자리에 포스트잇형 네모칸을 넣고 그 안에 커서를 둔다 */
function insertCallout(ed){
  if(!ed || !ed.isConnected) return false;
  try{ ed.focus({preventScroll:true}); }catch(e){}
  var sel=window.getSelection();
  var r=(sel && sel.rangeCount)? sel.getRangeAt(0) : null;
  if(!r || !ed.contains(r.commonAncestorContainer)){ richPlaceCaretEnd(ed); r=(sel && sel.rangeCount)? sel.getRangeAt(0) : null; }
  if(!r) return false;
  try{ r.deleteContents(); }catch(e){}
  var box=document.createElement('div');
  box.className='co-b';
  box.appendChild(document.createElement('br'));
  try{ r.insertNode(box); }catch(e){ return false; }
  try{
    var nr=document.createRange(); nr.setStart(box,0); nr.collapse(true);
    sel.removeAllRanges(); sel.addRange(nr);
  }catch(e){}
  ed.classList.remove('is-empty');
  autoGrow(ed);
  return true;
}
/* ══════════ #147 체크 상자를 눌러도 편집창을 다시 그리지 않는다 ══════════
   ✕ 줄의 연한 취소선(.cb-skip)만 그 줄에서 바로 바꾸고, 커서·스크롤은 건드리지 않는다. */
function cbChipTextNode(t){
  var p=t && t.parentNode;
  if(!p || !p.closest) return true;
  return !!p.closest('.re-ph,.reph-bar,.ph-rsz,.cb-g,.hr-g,.re-grid,.re-pre');
}
function cbLineNodeSpan(ed, chip){
  var map=richCharMap(ed), ci=-1, i;
  for(i=0;i<map.length;i++){ if(map[i].n===chip && map[i].chip){ ci=i; break; } }
  if(ci<0) return null;
  var ls=ci; while(ls>0 && map[ls-1].ch!=='\n') ls--;
  var le=ci; while(le<map.length && map[le].ch!=='\n') le++;
  var first=null, last=null;
  for(i=ls;i<le;i++){
    var e=map[i];
    if(e.chip || e.br || e.blk) continue;
    if(!first) first=e;
    last=e;
  }
  if(!first || !last) return null;
  return {first:first.n, last:last.n};
}
function cbSetSkipVisual(ed, chip, on){
  if(!ed || !chip || !chip.isConnected) return false;
  var ln=cbLineNodeSpan(ed, chip);
  if(!ln) return false;
  if(on){
    var walker=document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, null), t, started=false, list=[];
    while((t=walker.nextNode())){
      if(t===ln.first) started=true;
      if(started && !cbChipTextNode(t)) list.push(t);
      if(t===ln.last) break;
    }
    if(!started) return false;
    for(var i=0;i<list.length;i++){
      var n=list[i];
      if(!n.parentNode || !String(n.data||'').replace(/[\s\u200b]/g,'')) continue;
      if(n.parentNode.closest && n.parentNode.closest('.cb-skip')) continue;
      var sp=document.createElement('span'); sp.className='cb-skip';
      n.parentNode.insertBefore(sp, n); sp.appendChild(n);
    }
    return true;
  }
  var r=document.createRange();
  try{ r.setStart(ln.first, 0); r.setEnd(ln.last, (ln.last.data||'').length); }catch(e){ return false; }
  var hit=false;
  Array.prototype.slice.call(ed.querySelectorAll('span.cb-skip')).forEach(function(sp){
    var inLine=false;
    try{ inLine=r.intersectsNode(sp); }catch(e){}
    if(!inLine) return;
    var par=sp.parentNode; if(!par) return;
    while(sp.firstChild) par.insertBefore(sp.firstChild, sp);
    par.removeChild(sp);
    hit=true;
  });
  return true;
}
/* ══════════ #145 네모칸 색 바꾸기 ══════════
   커서가 네모칸(.co-b) 안에 들어가면 그 상자 오른쪽 위에 🎨 버튼이 뜨고,
   누르면 노랑(기본)·하늘·분홍·민트·연보라·살구 중에서 고른다. 저장 글자는 `[box:sky]` 처럼 바뀐다. */
var BX_FILL={'':'#fff7d1','sky':'#e8f3fc','pink':'#fdeef4','mint':'#e9f9f0','lav':'#f3eefc','peach':'#fdf1e6'};
var BX_EDGE={'':'#f0e0a4','sky':'#b7d9f2','pink':'#f3c6d8','mint':'#bfe4cd','lav':'#d3c6f0','peach':'#f1d3b6'};
var BX_NAMES={'':'노랑','sky':'하늘','pink':'분홍','mint':'민트','lav':'연보라','peach':'살구'};
var bxSelBox=null, bxPopEl=null;
function bxEditorOf(el){
  var p=el;
  while(p){
    if(p.nodeType===1 && ((p.classList && p.classList.contains('sec-text')) || p.id==='memoBodyIn')) return p;
    p=p.parentNode;
  }
  return null;
}
function bxBoxOf(ed){
  if(!ed) return null;
  var sel=window.getSelection();
  if(!sel || !sel.rangeCount) return null;
  var r=sel.getRangeAt(0);
  if(!r.startContainer || !ed.contains(r.startContainer)) return null;
  var n=r.startContainer;
  var el=(n.nodeType===3)? n.parentNode : n;
  var box=(el && el.closest)? el.closest('.co-b') : null;
  return (box && ed.contains(box))? box : null;
}
function bxSwatchBtn(){
  var b=$('bxSwatch');
  if(b) return b;
  b=document.createElement('button');
  b.id='bxSwatch'; b.className='bx-swatch'; b.type='button'; b.textContent='🎨';
  b.setAttribute('aria-label','네모칸 색 바꾸기');
  b.title='네모칸 색 바꾸기';
  b.addEventListener('pointerdown', function(e){ e.preventDefault(); });
  b.addEventListener('click', function(e){
    e.preventDefault(); e.stopPropagation();
    var box=bxSelBox;
    if(box && box.isConnected) openBoxColorPop(box);
  });
  document.body.appendChild(b);
  return b;
}
function bxSwatchShow(box){
  if(!box || !box.isConnected) return;
  bxSelBox=box;
  var b=bxSwatchBtn(), r=box.getBoundingClientRect();
  var vw=window.innerWidth||360, vh=window.innerHeight||600;
  b.classList.add('show');
  b.style.left=Math.round(Math.max(4, Math.min(vw-32, r.right-26)))+'px';
  b.style.top=Math.round(Math.max(4, Math.min(vh-32, r.top+3)))+'px';
  try{ if(!bxDrag) bxGripShow(box); }catch(e){}      /* #167 잡아서 옮기는 손잡이도 함께 */
}
function closeBoxColorPop(){
  if(!bxPopEl) return;
  try{ bxPopEl.remove(); }catch(e){}
  bxPopEl=null;
  document.removeEventListener('pointerdown', bxPopOutside, true);
}
function bxPopOutside(e){
  if(bxPopEl && !bxPopEl.contains(e.target)) closeBoxColorPop();
}
function bxSwatchHide(){
  bxSelBox=null;
  var b=$('bxSwatch');
  if(b) b.classList.remove('show');
  try{ bxGripHide(); }catch(e){}                      /* #167 손잡이도 함께 숨김 */
  closeBoxColorPop();
}
function openBoxColorPop(box){
  if(!box) return;
  if(bxPopEl) closeBoxColorPop();
  var pop=document.createElement('div');
  pop.className='cpop'; pop.id='bxPop'; pop.__box=box;
  var html='<span class="cpop-lab">네모칸 색</span>';
  ['','sky','pink','mint','lav','peach'].forEach(function(k){
    var on=(k? box.classList.contains('bx-'+k) : !BX_COLORS.some(function(c){ return box.classList.contains('bx-'+c); }));
    html+='<button class="fdot" type="button" data-bx="'+k+'" aria-label="네모칸 '+BX_NAMES[k]+'" title="'+BX_NAMES[k]+'" aria-pressed="'+(on?'true':'false')+'"'
      +' style="--c:'+BX_FILL[k]+';box-shadow:0 0 0 1px '+(on? 'var(--teal)' : BX_EDGE[k])+'"></button>';
  });
  pop.innerHTML=html;
  document.body.appendChild(pop);
  var b=$('bxSwatch'), r=(b? b.getBoundingClientRect() : box.getBoundingClientRect());
  var vw=window.innerWidth||360, vh=window.innerHeight||600;
  var left=Math.min(Math.max(6, r.right-pop.offsetWidth), Math.max(6, vw-pop.offsetWidth-6));
  var top=r.bottom+6;
  if(top+pop.offsetHeight>vh-6) top=Math.max(6, r.top-pop.offsetHeight-6);
  pop.style.left=Math.round(left)+'px';
  pop.style.top=Math.round(top)+'px';
  bxPopEl=pop;
  pop.addEventListener('pointerdown', function(e){ e.preventDefault(); e.stopPropagation(); }, true);
  pop.addEventListener('click', function(e){
    var d=e.target.closest? e.target.closest('[data-bx]') : null;
    if(!d) return;
    e.preventDefault(); e.stopPropagation();
    var col=bxColorOK(d.getAttribute('data-bx'));
    var target=pop.__box;
    closeBoxColorPop();
    applyBoxColor(target, col);
  });
  setTimeout(function(){ document.addEventListener('pointerdown', bxPopOutside, true); }, 0);
}
function applyBoxColor(box, col){
  if(!box || !box.isConnected) return false;
  BX_COLORS.forEach(function(c){ box.classList.remove('bx-'+c); });
  if(col) box.classList.add('bx-'+col);
  var ed=bxEditorOf(box);
  if(ed){
    if(ed.id==='memoBodyIn'){ try{ memoAfterEdit(ed); }catch(e){} }
    else syncSectionText(ed);
  }
  toast('네모칸 색을 '+BX_NAMES[col||'']+'(으)로 바꿨어요', 1400);
  return true;
}
function bxSyncSwatch(){
  var ae=document.activeElement;
  var ed=(ae && ae.isConnected)? bxEditorOf(ae) : null;
  if(!ed){
    var s=window.getSelection();
    if(s && s.rangeCount && s.getRangeAt(0).startContainer){
      var n=s.getRangeAt(0).startContainer;
      ed=bxEditorOf(n.nodeType===1? n : n.parentNode);
    }
  }
  var box=ed? bxBoxOf(ed) : null;
  if(box) bxSwatchShow(box); else bxSwatchHide();
}
var bxSyncT=0;
function bxSyncSwatchSoon(){
  clearTimeout(bxSyncT);
  bxSyncT=setTimeout(function(){ try{ bxSyncSwatch(); }catch(e){} }, 60);
}
/* 체크 상자를 눌러 ☐ → ☑ → ✕ → ☐ 로 돌린다 (#94) */
function checklistToggleChip(chip, ed, onChange){
  if(!chip) return 0;
  var cur=parseInt(chip.getAttribute('data-v'),10)||0;
  var next=(cur+1)%3;
  chip.setAttribute('data-v', String(next));
  chip.setAttribute('aria-checked', next===1? 'true':'false');
  chip.setAttribute('aria-label', '체크박스'+cbChipLabel(next));
  if(onChange) onChange(ed, next, chip);
  return next;
}
/* 편집창 안의 체크 상자·사진 코드가 실수로 지워지지 않게 — 앞뒤에서 지우기 누르면 커서만 옮긴다 */
function richChipGuard(e, el){
  if(e.key!=='Backspace' && e.key!=='Delete') return false;
  var sel=window.getSelection();
  if(!sel || !sel.rangeCount) return false;
  var r=sel.getRangeAt(0);
  if(!r.collapsed) return false;
  /* #127 가로 구분선 — 선 바로 아래(뒤)에서 백스페이스, 바로 위(앞)에서 Delete 면 선을 지운다 */
  var hrChip=hrNearChip(el, e.key==='Backspace'? -1 : 1);
  if(hrChip){ e.preventDefault(); hrDeleteChip(hrChip); return true; }
  function isChip(n){ return n && n.nodeType===1 && n.classList && n.classList.contains('re-ph'); }
  function prevNode(n){ while(n){ if(n.previousSibling) return n.previousSibling; n=n.parentNode; if(!n || n===el) return null; } return null; }
  function nextNode(n){ while(n){ if(n.nextSibling) return n.nextSibling; n=n.parentNode; if(!n || n===el) return null; } return null; }
  var node=r.startContainer, off=r.startOffset, cand=null, before=false;
  if(node.nodeType===1){
    var kids=node.childNodes;
    if(e.key==='Backspace'){ cand=kids[off-1]; before=true; }
    else { cand=kids[off]; before=false; }
  } else if(node.nodeType===3){
    if(e.key==='Backspace' && off===0){ cand=prevNode(node); before=true; }
    else if(e.key==='Delete' && off===node.data.length){ cand=nextNode(node); before=false; }
  }
  if(cand && cand.nodeType===1 && cand.classList && cand.classList.contains('cb-g')){
    /* 체크 상자 지우기 — 상자와 뒤따르는 한 칸만 사라지고 커서는 그 자리에 머문다 */
    e.preventDefault();
    var pc=cand.parentNode, nx=cand.nextSibling;
    if(nx && nx.nodeType===3 && nx.data && /^[ \u00A0]/.test(nx.data)) nx.data=nx.data.slice(1);
    var back=cand.previousSibling;
    pc.removeChild(cand);
    var nr2=document.createRange();
    if(back) nr2.setStartAfter(back); else nr2.setStart(pc, 0);
    nr2.collapse(true);
    sel.removeAllRanges(); sel.addRange(nr2);
    return true;
  }
  if(!isChip(cand)) return false;
  e.preventDefault();
  var nr=document.createRange();
  if(before) nr.setStartBefore(cand); else nr.setStartAfter(cand);
  nr.collapse(true);
  sel.removeAllRanges(); sel.addRange(nr);
  return true;
}
/* ══════════════════ #62·#63 본문 사진 — 끌어서 위치 이동 · 모서리로 크기 조절 ══════════════════
   · 터치는 길게 누르면(400ms) 사진이 반투명하게 들리고, 손을 뗄 자리에 세로 삽입선이 따라온다.
   · 마우스는 사진을 끌거나 5px 넘게 움직이면 바로 이동이 시작된다.
   · 사진을 한 번 탭/클릭하면 오른쪽 아래 손잡이(#sections .ph-rsz)가 나오고, 끌어서 30~100% 로 줄인다.
   저장되는 값은 photoRefs[id].w(0.3~1) 하나뿐이라 [[사진N]]·백업·클라우드와 그대로 호환된다. */
var PH_DRAG_LONG=400, PH_DRAG_TAP=10, PH_DRAG_MOUSE=5;
var phArm=null, phDrag=null, phRsz=null, phSelChip=null, phLineEl=null, phBadgeEl=null, phRaf=0, phPt=null;
function phLineGet(){
  if(!phLineEl || !phLineEl.isConnected){
    phLineEl=document.createElement('div'); phLineEl.className='ph-drop-line';
    document.body.appendChild(phLineEl);
  }
  return phLineEl;
}
function phBadgeGet(){
  if(!phBadgeEl || !phBadgeEl.isConnected){
    phBadgeEl=document.createElement('div'); phBadgeEl.className='ph-wbadge';
    document.body.appendChild(phBadgeEl);
  }
  return phBadgeEl;
}
function phChipOf(el){ return (el && el.closest)? el.closest('.re-ph') : null; }
function phEditorOf(el){ return (el && el.closest)? el.closest('.sec-text') : null; }
function phCatOf(ed){ var a=(ed && ed.closest)? ed.closest('[data-cat]') : null; return a? a.getAttribute('data-cat') : ''; }
function phChildIndex(el){
  var p=el && el.parentNode; if(!p) return -1;
  for(var i=0;i<p.childNodes.length;i++){ if(p.childNodes[i]===el) return i; }
  return -1;
}
function phCaretRange(x,y){
  try{
    if(document.caretRangeFromPoint) return document.caretRangeFromPoint(x,y);
    if(document.caretPositionFromPoint){
      var p=document.caretPositionFromPoint(x,y);
      if(p && p.offsetNode){ var r=document.createRange(); r.setStart(p.offsetNode, p.offset); r.collapse(true); return r; }
    }
  }catch(e){}
  return null;
}
/* 화면 좌표 → 저장 글자 오프셋 + 삽입선 자리 */
function phMeasure(ed, x, y){
  if(!ed) return null;
  var er=ed.getBoundingClientRect(), off=null, rect=null;
  var rng=phCaretRange(x,y);
  if(rng && rng.startContainer && ed.contains(rng.startContainer)){
    off=richTextFromEl(ed,{caret:{node:rng.startContainer, off:rng.startOffset}}).caretAt;
    try{ rect=rng.getBoundingClientRect(); }catch(e){ rect=null; }
    if(rect && !(rect.height>3)) rect=null;
  }
  if(off==null){
    if(y>er.bottom-2) off=richEditorText(ed).length;
    else if(y<er.top+2) off=0;
    else return null;
  }
  /* #100 그리드 묶음 위에 놓으면 가장 가까운 칸의 앞/뒤로 맞춘다 */
  var elPt=document.elementFromPoint(x,y);
  var rg=(elPt && elPt.closest)? elPt.closest('.re-grid') : null;
  if(rg && phEditorOf(rg)===ed){
    var chips=Array.prototype.slice.call(rg.querySelectorAll('.re-ph'));
    var pick=null, after=0;
    for(var ci=0;ci<chips.length;ci++){
      var cr0=chips[ci].getBoundingClientRect();
      if(x < cr0.left + cr0.width/2){ pick=chips[ci]; after=0; break; }
    }
    if(!pick && chips.length){ pick=chips[chips.length-1]; after=1; }
    if(pick){
      var b0=richTextFromEl(ed,{caret:{node:pick.parentNode, off:phChildIndex(pick)+after}}).caretAt;
      var rr0=pick.getBoundingClientRect();
      if(b0!=null){ off=b0; rect={left: after? rr0.right : rr0.left, top:rr0.top, height:Math.min(rr0.height,44)}; }
    }
  }
  /* 사진 칩의 왼쪽 절반을 가리키면 그 사진 앞으로 (칩은 통째로 한 글자로 다룬다) */
  var chip=phChipOf(elPt);
  if(chip && phEditorOf(chip)===ed){
    var cr=chip.getBoundingClientRect();
    if(x < cr.left + cr.width/2){
      var b=richTextFromEl(ed,{caret:{node:chip.parentNode, off:phChildIndex(chip)}}).caretAt;
      if(b!=null){ off=b; rect={left:cr.left, top:cr.top, height:cr.height}; }
    } else if(!rect){ rect={left:cr.right, top:cr.top, height:cr.height}; }
  }
  if(!rect) rect={left:er.left+13, top:Math.max(er.top, Math.min(er.bottom-24, y)), height:24};
  return {off:off, left:rect.left, top:rect.top, height:rect.height};
}
function phShowLine(info){
  var ln=phLineGet();
  if(!info){ ln.style.display='none'; return; }
  ln.style.display='block';
  ln.style.left=Math.round(info.left-2)+'px';
  ln.style.top=Math.round(info.top)+'px';
  ln.style.height=Math.max(18, Math.round(info.height||22))+'px';
}
/* 긴 글이 상자 밖으로 나가면 들고 있는 채로 살짝 스크롤해 준다 */
function phAutoScroll(ed, x, y){
  var box=(ed && ed.closest)? ed.closest('.sec-scroll') : null;
  if(box && box.scrollHeight>box.clientHeight+2){
    var br=box.getBoundingClientRect();
    if(y < br.top+40) box.scrollTop-=14;
    else if(y > br.bottom-40) box.scrollTop+=14;
    return;
  }
  if(y < 70) window.scrollBy(0,-14);
  else if(y > window.innerHeight-70) window.scrollBy(0,14);
}
function phHoverNow(x,y){
  if(!phDrag) return;
  phAutoScroll(phDrag.ed, x, y);
  var info=phMeasure(phDrag.ed, x, y);
  phDrag.off=info? info.off : null;
  phShowLine(info);
  phDrag.x=x; phDrag.y=y;
}
function phHover(x,y){
  phPt={x:x, y:y};
  if(phRaf) return;
  phRaf=requestAnimationFrame(function(){ phRaf=0; if(phPt) phHoverNow(phPt.x, phPt.y); });
}
function phBlockTouch(e){ if(phDrag && e.cancelable) e.preventDefault(); }
function phClearSel(){
  var list=document.querySelectorAll('.re-ph.sel');
  for(var i=0;i<list.length;i++) list[i].classList.remove('sel');
  phSelChip=null;
}
function phSelect(chip){
  if(!chip) return;
  var ed=phEditorOf(chip); if(!ed) return;
  var n=parseInt(chip.getAttribute('data-n'),10)||0;
  var cid=phCatOf(ed), sec=(current && current.sections)? current.sections[cid] : null;
  var pid=(sec && n)? (sec.p||[])[n-1] : '';
  if(!pid || isThumbPhoto(pid)){ phClearSel(); return; }   /* 표지·포스터 썸네일은 크기 조절 없음 */
  phClearSel();
  chip.classList.add('sel');
  phSelChip=chip;
}
function phStartDrag(chip, x, y){
  var ed=phEditorOf(chip); if(!ed) return false;
  var cid=phCatOf(ed), n=parseInt(chip.getAttribute('data-n'),10)||0;
  if(!cid || !n) return false;
  phClearSel();
  phDrag={chip:chip, ed:ed, cid:cid, n:n, off:null, x:x, y:y};
  chip.classList.add('drag-src');
  document.body.classList.add('ph-dragging');
  document.addEventListener('touchmove', phBlockTouch, {passive:false});
  phHoverNow(x, y);
  return true;
}
function phEndDrag(drop){
  var d=phDrag;
  if(!d) return;
  var off=drop? d.off : null;
  try{ d.chip.classList.remove('drag-src'); }catch(e){}
  phDrag=null;
  document.body.classList.remove('ph-dragging');
  document.removeEventListener('touchmove', phBlockTouch, {passive:false});
  phShowLine(null);
  if(off==null) return;
  phMovePhotoMark(d.cid, d.n, off);
}
/* 사진 표시를 새 자리로 — 저장 글자에서 [[사진N]] 하나만 옮기고 나머지 글·서식은 그대로 둔다 */
function phMovePhotoMark(cid, n, off){
  var sec=(current && current.sections)? current.sections[cid] : null;
  if(!sec) return false;
  var art=document.querySelector('#sections .sec[data-cat="'+String(cid).replace(/"/g,'\\"')+'"]');
  var ed=art? art.querySelector('.sec-text') : null;
  if(ed && ed.isConnected) syncSectionText(ed);   /* 화면 글자와 저장 글자를 먼저 맞춘다 */
  var after=insertPhotoMark(cid, n, {start:off, end:off});
  if(after==null) return false;
  markEdited();
  renderSections();
  focusEditorCaret(cid, after, n);
  return true;
}
/* ── #63 모서리 크기 조절 ── */
function phBadgePlace(x,y){
  var b=phBadgeGet(), w=b.offsetWidth||42;
  b.style.left=Math.round(x-w-10)+'px';
  b.style.top=Math.round(y-32)+'px';
}
function phResizeStart(e, handle){
  var chip=phChipOf(handle); if(!chip) return false;
  var ed=phEditorOf(chip); if(!ed) return false;
  var n=parseInt(chip.getAttribute('data-n'),10)||0;
  var cid=phCatOf(ed), sec=(current && current.sections)? current.sections[cid] : null;
  var pid=(sec && n)? (sec.p||[])[n-1] : '';
  if(!pid || isThumbPhoto(pid)) return false;
  if(e.pointerType==='mouse' && e.button!==0) return false;
  if(e.cancelable) e.preventDefault();
  if(e.stopPropagation) e.stopPropagation();
  var cr=chip.getBoundingClientRect();
  phRsz={chip:chip, pid:pid, left:cr.left, base:cr.width||1, ratio:photoW(pid), cur:photoW(pid)};
  document.body.classList.add('ph-dragging');
  var b=phBadgeGet();
  b.textContent=Math.round(phRsz.cur*100)+'%';
  b.style.display='block';
  phBadgePlace(e.clientX, e.clientY);
  return true;
}
function phResizeMove(e){
  if(!phRsz) return;
  if(e.cancelable) e.preventDefault();
  var r=phRsz.ratio * ((e.clientX - phRsz.left) / phRsz.base);
  r=Math.max(PHOTO_W_MIN, Math.min(PHOTO_W_MAX, Math.round(r*100)/100));
  phRsz.cur=r;
  phRsz.chip.style.setProperty('--pw', String(r));
  phRsz.chip.setAttribute('data-pw', String(r));
  var b=phBadgeGet();
  b.textContent=Math.round(r*100)+'%';
  b.style.display='block';
  phBadgePlace(e.clientX, e.clientY);
}
function phResizeEnd(){
  var r=phRsz; phRsz=null;
  document.body.classList.remove('ph-dragging');
  if(phBadgeEl) phBadgeEl.style.display='none';
  if(!r) return;
  /* 아직 클라우드에 안 올라간 사진은 참조가 없다 — 이때도 크기 비율을 남기도록 새로 만든다 */
  if(!state.photoRefs) state.photoRefs={};
  var ref=state.photoRefs[r.pid] || (state.photoRefs[r.pid]={});
  var w=Math.round(r.cur*100)/100;
  if(w>=0.995) delete ref.w;
  else ref.w=Math.max(PHOTO_W_MIN, w);
  scheduleSave();
  markEdited();
}
/* ── 입력 처리 ── */
function phPointerDown(e){
  var t=e.target;
  if(!t || !t.closest) return;
  if(t.closest('.reph-b')) return;            /* 회전·삭제·제목 버튼은 그대로 */
  var h=t.closest('.ph-rsz');
  if(h){ phResizeStart(e, h); return; }
  var chip=phChipOf(t);
  if(!chip) return;
  var ed=phEditorOf(chip); if(!ed) return;
  if(e.pointerType==='mouse'){
    if(e.button!==0) return;
    if(e.cancelable) e.preventDefault();      /* 글자 선택·이미지 기본 끌기를 막는다 */
  }
  var touch=(e.pointerType==='touch' || e.pointerType==='pen');
  phArm={chip:chip, x:e.clientX, y:e.clientY, touch:touch, long:null};
  if(touch){
    /* 길게 누르면 들어 올린다. 그 전에 손가락이 움직이면 스크롤로 넘긴다 */
    phArm.long=setTimeout(function(){
      var a=phArm; if(!a) return;
      phArm=null;
      phStartDrag(a.chip, a.x, a.y);
    }, PH_DRAG_LONG);
  }
}
function phPointerMove(e){
  if(phRsz){ phResizeMove(e); return; }
  if(phDrag){ phHover(e.clientX, e.clientY); return; }
  if(!phArm) return;
  var dx=e.clientX-phArm.x, dy=e.clientY-phArm.y;
  var dist=Math.sqrt(dx*dx+dy*dy);
  if(phArm.touch){
    if(dist>8){ if(phArm.long) clearTimeout(phArm.long); phArm=null; }
    return;
  }
  if(dist>PH_DRAG_MOUSE){
    var a=phArm; phArm=null;
    if(phStartDrag(a.chip, e.clientX, e.clientY)) phHover(e.clientX, e.clientY);
  }
}
function phPointerUp(e){
  if(phRsz){ phResizeEnd(); return; }
  if(phDrag){ phEndDrag(true); return; }
  if(!phArm) return;
  var a=phArm; phArm=null;
  if(a.long) clearTimeout(a.long);
  var dx=e.clientX-a.x, dy=e.clientY-a.y;
  if(dx*dx+dy*dy <= PH_DRAG_TAP*PH_DRAG_TAP) phSelect(a.chip);
}
function phPointerCancel(){
  if(phRsz){ phResizeEnd(); return; }
  if(phArm){ if(phArm.long) clearTimeout(phArm.long); phArm=null; }
  if(phDrag) phEndDrag(false);
}
function bindPhotoDragDrop(){
  var root=$('sections');
  if(!root || root.__phBound) return;
  root.__phBound=true;
  root.addEventListener('pointerdown', phPointerDown, true);
  document.addEventListener('pointermove', phPointerMove, true);
  document.addEventListener('pointerup', phPointerUp, true);
  document.addEventListener('pointercancel', phPointerCancel, true);
  /* 길게 누를 때 뜨는 메뉴·이미지 기본 끌기 막기 */
  root.addEventListener('contextmenu', function(e){ if(phChipOf(e.target)) e.preventDefault(); });
  root.addEventListener('dragstart', function(e){ if(phChipOf(e.target)) e.preventDefault(); });
  document.addEventListener('pointerdown', function(e){
    if(e.target && e.target.closest && e.target.closest('.re-ph.sel')) return;
    phClearSel();
  }, true);
}

/* ══════════════════ #167 네모칸 — 한글 '글자처럼 취급' · 잡아서 옮기기 ══════════════════
   ① 상자가 글 맨 끝(또는 상자 안 맨 끝)이면 그 뒤에 커서 자리용 <br data-filler> 을 늘 둔다(richHTML).
   ② 상자 바깥 여백(아래·오른쪽·상자 사이)을 누르면 상자 속이 아니라 바깥 줄에 커서를 둔다.
   ③ 상자 안 맨 끝(빈 줄)에서 Enter, 더 내려갈 줄이 없을 때 ArrowDown 이면 한 단계 바깥으로 빠져나간다.
   ④ 상자 오른쪽 위 ⠿ 손잡이(또는 상자 위 테두리를 길게)를 잡아 끝면 다른 줄·다른 상자 안/밖으로 옮긴다.
   저장 글자는 그대로 `[box…]…[/box]` 라 보기·인쇄·백업·동기화가 모두 같이 따른다. */
var BX_DRAG_LONG=380, BX_DRAG_MOUSE=5;
var bxGripEl=null, bxDrag=null, bxArm=null, bxRaf=0, bxPt=null;
function bxTapRange(x,y){
  try{
    if(document.caretRangeFromPoint) return document.caretRangeFromPoint(x,y);
    if(document.caretPositionFromPoint){
      var q=document.caretPositionFromPoint(x,y);
      if(q && q.offsetNode){ var r=document.createRange(); r.setStart(q.offsetNode, q.offset); r.collapse(true); return r; }
    }
  }catch(e){}
  return null;
}
function bxBoxesIn(ed){ return Array.prototype.slice.call(ed.querySelectorAll('.co-b')); }
function bxChildIdx17(el){ var p=el&&el.parentNode; if(!p) return -1; for(var i=0;i<p.childNodes.length;i++) if(p.childNodes[i]===el) return i; return -1; }
function bxCaretRange(ed){
  var sel=window.getSelection();
  if(!sel || !sel.rangeCount) return null;
  var r=sel.getRangeAt(0);
  if(!r.collapsed) return null;
  if(!ed.contains(r.startContainer)) return null;
  return r;
}
function bxCaretBox(ed){
  var r=bxCaretRange(ed); if(!r) return null;
  var n=r.startContainer, el=(n.nodeType===3)? n.parentNode : n;
  var box=(el && el.closest)? el.closest('.co-b') : null;
  if(!box || !ed.contains(box)) return null;
  return {box:box, r:r};
}
/* 커서 뒤에 진짜 내용(글자·진짜 줄바꿈·사진·상자)이 없으면 true — 커서 자리용 <br> 은 세지 않는다 */
function bxEmptyAhead(r, box){
  try{
    var probe=document.createRange();
    probe.selectNodeContents(box);
    probe.setStart(r.startContainer, r.startOffset);
    if(probe.toString().replace(/[\u200b\u00a0\s]/g,'')) return false;
    var frag=probe.cloneContents();
    if(frag.querySelector){
      var brs=frag.querySelectorAll('br');
      for(var i=0;i<brs.length;i++){ if(brs[i].getAttribute('data-filler')!=='1') return false; }
      if(frag.querySelector('.re-ph,.cb-g,.re-grid,.co-b,.hr-g')) return false;
    }
    return true;
  }catch(e){ return false; }
}
/* 커서 앞이 상자 시작(글자 없음)인지 */
function bxEmptyBehind(r, box){
  try{
    var pre=document.createRange();
    pre.selectNodeContents(box);
    pre.setEnd(r.startContainer, r.startOffset);
    var frag=pre.cloneContents();
    if(frag.textContent && frag.textContent.replace(/[\u200b\u00a0\s]/g,'')) return false;
    if(frag.querySelector && frag.querySelector('.re-ph,.cb-g,.re-grid,.co-b,.hr-g')) return false;
    return true;
  }catch(e){ return false; }
}
/* 커서가 있는 줄이 빈 줄인지(줄 머리부터 커서까지 글자가 없음) */
function bxLastLineEmpty(r, box){
  try{
    var pre=document.createRange();
    pre.selectNodeContents(box);
    pre.setEnd(r.startContainer, r.startOffset);
    var frag=pre.cloneContents();
    var has=false;
    (function walk(n){
      var kids=n.childNodes||[];
      for(var i=0;i<kids.length;i++){
        var c=kids[i];
        if(c.nodeType===3){ if(String(c.data||'').replace(/[\s\u200b\u00a0]/g,'')) has=true; continue; }
        if(c.nodeType!==1) continue;
        if(c.tagName==='BR'){ has=false; continue; }
        if(c.classList && (c.classList.contains('re-ph')||c.classList.contains('cb-g')||c.classList.contains('re-grid')||c.classList.contains('co-b')||c.classList.contains('hr-g'))){ has=true; continue; }
        walk(c);
      }
    })(frag);
    return !has;
  }catch(e){ return false; }
}
/* 줄바꿈(<br>) 바로 뒤 빈 줄에 커서를 둔다.
   다음 것이 상자 같은 블록이면 크롬이 커서를 그 블록 안으로 빨아들이므로,
   제로폭 문자를 둔 글자 자리에 커서를 놓는다(저장 글자에서는 지운다) */
function bxCaretAfterBr(par, br){
  var sel=window.getSelection(), r=document.createRange();
  var nx=br.nextSibling;
  var tn=null;
  if(nx && nx.nodeType===3 && String(nx.data||'\u200b').replace(/\u200b/g,'')==='') tn=nx;
  else if(nx && nx.nodeType===1){
    tn=document.createTextNode('\u200b');
    par.insertBefore(tn, br.nextSibling);
  }
  if(tn) r.setStart(tn, 0); else r.setStartAfter(br);
  r.collapse(true);
  sel.removeAllRanges(); sel.addRange(r);
  return true;
}
/* 상자 뒤에 커서 자리용 <br> 을 확보하고, 그 아래 빈 줄(브레이크 뒤)에 커서를 둔다 */
function bxPlaceAfterBox(box){
  if(!box || !box.parentNode) return false;
  var par=box.parentNode, nx=box.nextSibling, br=null;
  if(nx && nx.nodeType===1 && nx.tagName==='BR') br=nx;
  else{
    br=document.createElement('br'); br.setAttribute('data-filler','1');
    par.insertBefore(br, box.nextSibling);
  }
  try{
    bxCaretAfterBr(par, br);
    var ed=bxEditorOf(box); if(ed) autoGrow(ed);
    return true;
  }catch(e){ return false; }
}
function bxPlaceBeforeBox(box){
  if(!box || !box.parentNode) return false;
  var par=box.parentNode, pv=box.previousSibling;
  try{
    var sel=window.getSelection(), r=document.createRange();
    if(pv && pv.nodeType===3 && String(pv.data||'').replace(/[\s\u200b]/g,'')){
      r.setStart(pv, pv.data.length);                       /* 앞 줄 글 끝 — 한글처럼 그 줄 끝에 커서 */
    } else {
      /* 앞이 상자·줄바꿈·없음이면 커서 자리용 <br> 을 두고 그 뒤에 (저장 글자에는 안 들어간다) */
      if(!(pv && pv.nodeType===1 && pv.tagName==='BR' && pv.getAttribute('data-filler')==='1')){
        var br=document.createElement('br'); br.setAttribute('data-filler','1');
        par.insertBefore(br, box);
        pv=br;
      }
      bxCaretAfterBr(par, pv);
      var ed2=bxEditorOf(box); if(ed2) autoGrow(ed2);
      return true;
    }
    r.collapse(true);
    sel.removeAllRanges(); sel.addRange(r);
    var ed=bxEditorOf(box); if(ed) autoGrow(ed);
    return true;
  }catch(e){ return false; }
}
/* ── ③ 키보드로 빠져나가기 ── */
function bxEnterEscape(ed){
  if(!ed || !ed.isConnected) return false;
  var info=bxCaretBox(ed); if(!info) return false;
  if(!bxEmptyAhead(info.r, info.box)) return false;      /* 상자 안에 더 내려갈 줄이 있으면 그대로 */
  if(!bxLastLineEmpty(info.r, info.box)) return false;   /* 지금 줄에 글이 있으면 상자 안에서 줄바꿈 */
  return bxPlaceAfterBox(info.box);
}
function bxArrowEscape(ed, down){
  if(!ed || !ed.isConnected) return false;
  var info=bxCaretBox(ed); if(!info) return false;
  if(down){ if(!bxEmptyAhead(info.r, info.box)) return false; return bxPlaceAfterBox(info.box); }
  if(!bxEmptyBehind(info.r, info.box)) return false;
  return bxPlaceBeforeBox(info.box);
}
/* ── ② 상자 바깥 여백을 누를 때 ── */
function bxInnerRect(box){
  var r=box.getBoundingClientRect(), cs=null;
  try{ cs=window.getComputedStyle(box); }catch(e){}
  var pl=cs? parseFloat(cs.paddingLeft)||0 : 9, pr=cs? parseFloat(cs.paddingRight)||0 : 9;
  var pt=cs? parseFloat(cs.paddingTop)||0 : 7, pb=cs? parseFloat(cs.paddingBottom)||0 : 7;
  var bl=cs? parseFloat(cs.borderLeftWidth)||0 : 1, brr=cs? parseFloat(cs.borderRightWidth)||0 : 1;
  var bt=cs? parseFloat(cs.borderTopWidth)||0 : 1, bb=cs? parseFloat(cs.borderBottomWidth)||0 : 1;
  return {left:r.left+pl+bl, right:r.right-pr-brr, top:r.top+pt+bt, bottom:r.bottom-pb-bb};
}
function bxTapOutside(ed, x, y){
  var boxes=bxBoxesIn(ed);
  if(!boxes.length) return null;
  var er=ed.getBoundingClientRect();
  if(x<er.left-8 || x>er.right+8 || y<er.top-8 || y>er.bottom+8) return null;
  /* 누른 자리가 진짜 글줄 위면 그대로 — 브라우저가 그 자리에 커서를 잘 놓는다.
     단 상자 테두리보다 오른쪽(바깥 여백)이면 글줄로 보지 않는다 */
  var rng=bxTapRange(x,y), caretR=null, onText=false;
  if(rng && rng.startContainer && ed.contains(rng.startContainer)){
    try{ caretR=rng.getBoundingClientRect(); }catch(e){ caretR=null; }
    if(caretR && caretR.height>3 && y>=caretR.top-2 && y<=caretR.bottom+2){
      var nn0=rng.startContainer, el0=(nn0.nodeType===3? nn0.parentNode : nn0);
      var b0=(el0 && el0.closest)? el0.closest('.co-b') : null;
      if(!b0 || x<=b0.getBoundingClientRect().right+1) onText=true;
    }
  }
  if(onText) return null;
  var best=null;
  for(var i=0;i<boxes.length;i++){
    var r=boxes[i].getBoundingClientRect();
    if(x<r.left-16 || x>r.right+16) continue;
    var da=y-r.bottom, db=r.top-y;
    if(da>=0 && (!best || da<best.d)) best={box:boxes[i], after:true, d:da};
    if(db>=0 && (!best || db<best.d)) best={box:boxes[i], after:false, d:db};
    /* 상자 오른쪽 바깥 여백 — 그 줄 높이에서 상자 끝을 넘어섰다면 상자 뒤로 */
    if(x>=r.right && y>=r.top && y<=r.bottom && (!best || x-r.right<best.d))
      best={box:boxes[i], after:true, d:x-r.right};
  }
  if(!best) return null;
  if(best.d>10){
    /* 상자에서 좀 떨어진 빈 자리 — 브라우저가 이미 상자 바깥을 집었으면 그대로 둔다 */
    if(rng && rng.startContainer && ed.contains(rng.startContainer)){
      var nn=rng.startContainer, el=(nn.nodeType===3? nn.parentNode : nn);
      var inside=(el && el.closest)? el.closest('.co-b') : null;
      if(!inside) return null;
    }
  }
  return {box:best.box, after:best.after};
}
function bxTapApply(hit){
  if(!hit) return false;
  return hit.after? bxPlaceAfterBox(hit.box) : bxPlaceBeforeBox(hit.box);
}
function bxTapDown(e){
  if(bxDrag) return;
  var t=e.target; if(!t || !t.closest) return;
  if(t.closest('.bx-grip,.bx-swatch,.cpop')) return;
  var ed=bxEditorOf(t);
  if(!ed || !ed.isConnected) return;
  if(t.closest('.re-ph,.reph-bar,.ph-rsz,.cb-g,.hr-g,.re-grid,.re-pre')) return;
  if(e.pointerType==='mouse' && e.button!==0) return;
  var hit=bxTapOutside(ed, e.clientX, e.clientY);
  if(!hit) return;
  if(e.cancelable) e.preventDefault();
  try{ ed.focus({preventScroll:true}); }catch(err){}
  bxTapApply(hit);
}
/* ── ④ 잡아서 옮기기 ── */
function bxGripBtn(){
  if(bxGripEl && bxGripEl.isConnected) return bxGripEl;
  var b=document.createElement('button');
  b.id='bxGrip'; b.className='bx-grip'; b.type='button'; b.textContent='⠿';
  b.setAttribute('aria-label','네모칸 잡아서 옮기기'); b.title='잡아서 옮기기';
  b.addEventListener('pointerdown', bxGripDown, true);
  b.addEventListener('click', function(e){ e.preventDefault(); e.stopPropagation(); });
  document.body.appendChild(b);
  bxGripEl=b;
  return b;
}
function bxGripShow(box){
  if(!box || !box.isConnected) return;
  var b=bxGripBtn(), r=box.getBoundingClientRect();
  var vw=window.innerWidth||360, vh=window.innerHeight||600;
  b.__box=box;
  b.classList.add('show');
  b.style.left=Math.round(Math.max(4, Math.min(vw-32, r.right-57)))+'px';
  b.style.top=Math.round(Math.max(4, Math.min(vh-32, r.top+3)))+'px';
}
function bxGripHide(){ if(bxGripEl) bxGripEl.classList.remove('show'); }
function bxGripDown(e){
  var box=(bxSelBox && bxSelBox.isConnected)? bxSelBox : (bxGripEl? bxGripEl.__box : null);
  if(!box || !box.isConnected) return;
  if(e.pointerType==='mouse' && e.button!==0) return;
  if(e.cancelable) e.preventDefault();
  if(e.stopPropagation) e.stopPropagation();
  bxStartDrag(box, e.clientX, e.clientY);
}
function bxSpanOf(ed, box){
  var p=box.parentNode; if(!p) return null;
  var idx=bxChildIdx17(box);
  if(idx<0) return null;
  var a=richTextFromEl(ed,{caret:{node:p, off:idx}}).caretAt;
  var b=richTextFromEl(ed,{caret:{node:p, off:idx+1}}).caretAt;
  if(a==null || b==null || b<=a) return null;
  var t=richEditorText(ed);
  /* #167 상자는 블록이라 앞 줄과의 사이에 줄바꿈이 글자로 들어간다 — 그 줄바꿈을 건너뛰고 `[box` 자리부터 */
  if(a<b && t.charAt(a)!=='['){
    var i=a;
    while(i<b && /\s/.test(t.charAt(i))) i++;
    if(t.slice(i, i+4)==='[box') a=i;
  }
  return {a:a, b:b};
}
function bxBlockTouch(e){ if(bxDrag && e.cancelable) e.preventDefault(); }
function bxStartDrag(box, x, y){
  var ed=bxEditorOf(box); if(!ed) return false;
  var sp=bxSpanOf(ed, box); if(!sp) return false;
  bxDrag={box:box, ed:ed, sp:sp, drop:null, x:x, y:y};
  bxArm=null;
  bxGripHide();
  box.classList.add('bx-drag-src');
  document.body.classList.add('bx-dragging');
  document.addEventListener('touchmove', bxBlockTouch, {passive:false});
  return true;
}
/* 화면 좌표 → 놓을 자리. 상자 위쪽 20% = 그 상자 앞, 아래쪽 20% = 그 상자 뒤, 가운데 = 그 상자 안 */
function bxMeasureDrop(ed, x, y){
  if(!ed) return null;
  var er=ed.getBoundingClientRect();
  if(x<er.left-26 || x>er.right+26 || y<er.top-20 || y>er.bottom+20) return null;
  var drag=bxDrag;
  var elT=document.elementFromPoint(x,y);
  var tgt=(elT && elT.closest)? elT.closest('.co-b') : null;
  if(tgt && !ed.contains(tgt)) tgt=null;
  if(tgt && drag && (tgt===drag.box || drag.box.contains(tgt))) tgt=null;   /* 자기 자신·자기 안으로는 안 됨 */
  if(tgt){
    var tr=tgt.getBoundingClientRect(), rel=(y-tr.top)/Math.max(1,tr.height);
    var sp=bxSpanOf(ed, tgt);
    if(sp){
      if(rel<=0.2) return {mode:'before', box:tgt, off:sp.a, left:tr.left, top:tr.top, height:tr.height};
      if(rel>=0.8) return {mode:'after', box:tgt, off:sp.b, left:tr.left, top:tr.bottom, height:tr.height};
      var off=null, rng=bxTapRange(x,y);
      if(rng && rng.startContainer && ed.contains(rng.startContainer)) off=richTextFromEl(ed,{caret:{node:rng.startContainer, off:rng.startOffset}}).caretAt;
      if(off==null) off=sp.a;
      if(drag && off>drag.sp.a && off<drag.sp.b) return null;
      return {mode:'in', box:tgt, off:off, left:x, top:y, height:18};
    }
  }
  var rng2=bxTapRange(x,y), off2=null, rect2=null;
  if(rng2 && rng2.startContainer && ed.contains(rng2.startContainer)){
    off2=richTextFromEl(ed,{caret:{node:rng2.startContainer, off:rng2.startOffset}}).caretAt;
    try{ rect2=rng2.getBoundingClientRect(); }catch(e){ rect2=null; }
    if(rect2 && !(rect2.height>3)) rect2=null;
  }
  if(off2==null){
    if(y>er.bottom-2) off2=richEditorText(ed).length;
    else if(y<er.top+2) off2=0;
    else return null;
  }
  if(drag && off2>=drag.sp.a && off2<=drag.sp.b) return null;
  if(!rect2) rect2={left:er.left+13, top:Math.max(er.top, Math.min(er.bottom-24, y)), height:22};
  return {mode:'line', box:null, off:off2, left:rect2.left, top:rect2.top, height:rect2.height};
}
function bxShowDrop(info){
  var ln=phLineGet();
  var hl=document.querySelectorAll('.co-b.drop-in');
  for(var i=0;i<hl.length;i++) hl[i].classList.remove('drop-in');
  if(!info){ ln.style.display='none'; return; }
  if(info.mode==='in' && info.box) info.box.classList.add('drop-in');
  ln.style.display='block';
  ln.style.left=Math.round(info.left-2)+'px';
  ln.style.top=Math.round(info.top)+'px';
  ln.style.height=Math.max(18, Math.round(info.height||22))+'px';
}
function bxHoverNow(x,y){
  if(!bxDrag) return;
  phAutoScroll(bxDrag.ed, x, y);
  bxDrag.drop=bxMeasureDrop(bxDrag.ed, x, y);
  bxDrag.x=x; bxDrag.y=y;
  bxShowDrop(bxDrag.drop);
}
function bxHover(x,y){
  bxPt={x:x, y:y};
  if(bxRaf) return;
  bxRaf=requestAnimationFrame(function(){ bxRaf=0; if(bxPt) bxHoverNow(bxPt.x, bxPt.y); });
}
function bxEndDrag(drop){
  var d=bxDrag; if(!d) return;
  bxDrag=null;
  try{ d.box.classList.remove('bx-drag-src'); }catch(e){}
  document.body.classList.remove('bx-dragging');
  document.removeEventListener('touchmove', bxBlockTouch, {passive:false});
  bxShowDrop(null);
  if(!drop) return false;
  return bxMoveBox(d, drop);
}
/* 상자를 저장 글자에서 떼어 새 자리에 끼워 넣는다 */
function bxApplyText(ed, newT){
  if(!ed || !ed.isConnected) return false;
  if(ed.id==='memoBodyIn'){
    if(!memoDraft) return false;
    memoDraft.body=repairRichText(newT);
    memoRedrawBody(ed.closest('#memoSheet')||sheetEl||document, null);
    return true;
  }
  var art=ed.closest('[data-cat]'), cid=art? art.getAttribute('data-cat') : '';
  var sec=cid? ensureSec(cid) : null;
  if(!sec) return false;
  sec.t=repairRichText(newT);
  ed.innerHTML=richHTML(sec.t, sec.p, {layout:secLayout(sec), phzoom:true});
  ed.__edited=false;
  ed.classList.toggle('is-empty', !String(sec.t||'').trim());
  autoGrow(ed); markEdited();
  /* 화면 그대로를 다시 저장 글자로 — 옮기며 생긴 군더더기 빈 줄을 정리한다 */
  try{ syncSectionText(ed); }catch(e){}
  try{ markScrollable(); }catch(e){}
  return true;
}
function bxMoveBox(d, drop){
  var ed=d.ed;
  if(!ed || !ed.isConnected || !drop || drop.off==null) return false;
  var t=richEditorText(ed);
  var a=d.sp.a, b=d.sp.b;
  var seg=t.slice(a, b);
  if(seg.indexOf('[box')!==0){
    /* 앞뒤 공백을 건너뛰어 다시 한 번 찾는다 */
    var i2=a;
    while(i2<b && /\s/.test(t.charAt(i2))) i2++;
    if(t.slice(i2, i2+4)==='[box'){ a=i2; seg=t.slice(a, b); }
  }
  if(seg.indexOf('[box')!==0) return false;               /* 화면과 저장 글자가 어긋나면 그만둔다 */
  var body=(seg.slice(-1)==='\n')? seg.slice(0,-1) : seg;
  var head=t.slice(0,a), tail=t.slice(b), cut=0;
  /* 상자를 떼면 앞뒤 줄바꿈이 겹쳐 빈 줄이 생긴다 — 하나만 남긴다 */
  if(head.slice(-1)==='\n' && tail.charAt(0)==='\n'){ tail=tail.slice(1); cut=1; }
  var t2=head+tail;
  var off=drop.off;
  if(off>=b) off=off-(b-a)-cut;
  else if(off>a) off=a;
  off=Math.max(0, Math.min(t2.length, off));
  var before=t2.slice(0, off), after=t2.slice(off);
  if(before && before.slice(-1)!=='\n') before+='\n';
  if(after && after.charAt(0)!=='\n') after='\n'+after;
  var newT=(before+body+after).replace(/\n{3,}/g,'\n\n');
  var k=(before.match(/\[box(?::[a-z]{2,8})?\]/g)||[]).length;
  if(!bxApplyText(ed, newT)) return false;
  var boxes=ed.querySelectorAll('.co-b');
  var el=boxes[k]||null;
  if(el) bxPlaceAfterBox(el);
  else richSetCaretByOffset(ed, Math.min(newT.length, before.length+body.length));
  toast('네모칸을 옮겼어요', 1300);
  return true;
}
/* 상자 위 테두리(안쪽 여백)를 길게 누르거나 끌어도 잡힌다 — 글자 선택은 건드리지 않는다 */
function bxArmDown(e){
  if(bxDrag) return;
  var t=e.target; if(!t || !t.closest) return;
  if(t.closest('.bx-grip,.bx-swatch,.re-ph,.reph-bar,.cb-g,.hr-g,.re-grid')) return;
  var box=t.closest('.co-b'); if(!box) return;
  var ed=bxEditorOf(box); if(!ed) return;
  var r=box.getBoundingClientRect(), y=e.clientY;
  if(!(y>=r.top-3 && y<=r.top+6)) return;               /* 상자 위 테두리 띠 */
  if(e.pointerType==='mouse'){ if(e.button!==0) return; }
  var touch=(e.pointerType==='touch'||e.pointerType==='pen');
  bxArm={box:box, x:e.clientX, y:e.clientY, touch:touch, long:null};
  if(touch){
    bxArm.long=setTimeout(function(){
      var a=bxArm; if(!a) return;
      bxArm=null;
      bxStartDrag(a.box, a.x, a.y);
    }, BX_DRAG_LONG);
  }
}
function bxPointerMove(e){
  if(bxDrag){ bxHover(e.clientX, e.clientY); return; }
  if(!bxArm) return;
  var dx=e.clientX-bxArm.x, dy=e.clientY-bxArm.y;
  var dist=Math.sqrt(dx*dx+dy*dy);
  if(bxArm.touch){
    if(dist>8){ if(bxArm.long) clearTimeout(bxArm.long); bxArm=null; }
    return;
  }
  if(dist>BX_DRAG_MOUSE){
    var a=bxArm; bxArm=null;
    if(bxStartDrag(a.box, e.clientX, e.clientY)) bxHover(e.clientX, e.clientY);
  }
}
function bxPointerUp(e){
  if(bxArm){ if(bxArm.long) clearTimeout(bxArm.long); bxArm=null; }
  if(bxDrag) bxEndDrag(bxDrag.drop);
}
function bxPointerCancel(){
  if(bxArm){ if(bxArm.long) clearTimeout(bxArm.long); bxArm=null; }
  if(bxDrag) bxEndDrag(null);
}
function bindBoxDrag(){
  if(window.__bxBound) return;
  window.__bxBound=true;
  document.addEventListener('pointerdown', bxTapDown, true);
  document.addEventListener('pointerdown', bxArmDown, true);
  document.addEventListener('pointermove', bxPointerMove, true);
  document.addEventListener('pointerup', bxPointerUp, true);
  document.addEventListener('pointercancel', bxPointerCancel, true);
  document.addEventListener('contextmenu', function(e){
    if(!bxArm) return;
    if(e.cancelable) e.preventDefault();
    if(bxArm.long) clearTimeout(bxArm.long);
    bxArm=null;
  }, true);
  document.addEventListener('dragstart', function(e){ if(bxDrag) e.preventDefault(); }, true);
}

/* 편집창 안의 선택을 항상 잡아 둔다 (서식 버튼을 눌러 초점이 옮겨가도 살아 있게) */
var lastRichRange=null;
function richRememberRange(){
  var sel=window.getSelection();
  if(!sel || !sel.rangeCount) return;
  var r=sel.getRangeAt(0);
  var node=r.commonAncestorContainer;
  var el=node.nodeType===1? node : node.parentNode;
  if(el && el.closest && el.closest('.rich')){ try{ lastRichRange=r.cloneRange(); }catch(e){} }
}
function richFocusRange(ed){
  if(!ed) return null;
  var sel=window.getSelection();
  try{ ed.focus({preventScroll:true}); }catch(e){ try{ ed.focus(); }catch(_){} }
  if(sel && sel.rangeCount){
    var r0=sel.getRangeAt(0);
    if(ed.contains(r0.commonAncestorContainer)){
      /* #119 PC에서 버튼을 누르는 사이 선택이 접혔더라도, 방금 잡아 둔 블록이 있으면 그 블록에 적용한다 */
      if(r0.collapsed && lastRichRange && !lastRichRange.collapsed && ed.contains(lastRichRange.commonAncestorContainer)){
        try{ var rb=lastRichRange.cloneRange(); sel.removeAllRanges(); sel.addRange(rb); return sel.getRangeAt(0); }catch(e){}
      }
      return r0;
    }
  }
  if(lastRichRange && ed.contains(lastRichRange.commonAncestorContainer)){
    try{ sel.removeAllRanges(); sel.addRange(lastRichRange); return lastRichRange; }catch(e){}
  }
  richPlaceCaretEnd(ed);
  return (sel && sel.rangeCount)? sel.getRangeAt(0) : null;
}
function richWrapSel(ed, tag){
  var sel=window.getSelection();
  if(!sel || !sel.rangeCount) return false;
  var r=sel.getRangeAt(0);
  if(r.collapsed || !ed.contains(r.commonAncestorContainer)) return false;
  try{
    var el=document.createElement(tag);
    var frag=r.extractContents();
    el.appendChild(frag);
    r.insertNode(el);
    var nr=document.createRange(); nr.selectNodeContents(el);
    sel.removeAllRanges(); sel.addRange(nr);
    return true;
  }catch(e){ return false; }
}
function richUnwrapColor(ed, r){
  var list=Array.prototype.slice.call(ed.querySelectorAll('span[style*=color], font[color], span.fc'));
  var hit=0;
  list.forEach(function(el){
    try{ if(r && r.intersectsNode && !r.intersectsNode(el)) return; }catch(e){}
    if(el.style && el.style.color) el.style.color='';
    if(el.tagName==='FONT') el.removeAttribute('color');
    var hasColor=!!(el.getAttribute && (el.getAttribute('color') || (el.style && el.style.color)));
    if(!hasColor && el.parentNode){
      var p=el.parentNode;
      while(el.firstChild) p.insertBefore(el.firstChild, el);
      p.removeChild(el);
    }
    hit++;
  });
  return hit>0;
}
/* 글씨 서식 적용 — 굵게·밑줄·색 (선택이 있으면 감싸고, 없으면 이어 쓸 글자에 적용) */
/* #65 굵은지 — 요소 하나만 보고 판단한다(계산된 굵기는 상속되므로 그대로 믿어도 된다) */
function richIsBoldEl(el, ed){
  if(!el || el.nodeType!==1 || el===ed) return false;
  if(el.tagName==='B'||el.tagName==='STRONG') return true;
  var fw=String((el.style && el.style.fontWeight)||'').toLowerCase();
  if(fw){
    var fwn=parseInt(fw,10);
    if(fw==='bold'||fw==='bolder'||(fwn||0)>=600) return true;
    if(fw==='normal'||fw==='lighter'||(fwn||0)>0) return false;
  }
  try{ return (parseInt(window.getComputedStyle(el).fontWeight,10)||0)>=600; }catch(e){ return false; }
}
/* 선택 구간에 굵은 글씨·보통 글씨가 각각 들어 있는지 (사진 칩·체크 상자의 버튼 글씨는 빼고 본다) */
function richSkipInFmt(n, ed){
  var el=(n && n.nodeType===3)? n.parentNode : n;
  while(el && el!==ed){
    if(el.nodeType===1){
      if(el.classList && (el.classList.contains('re-ph')||el.classList.contains('cb-g')||el.classList.contains('reph-bar'))) return true;
      if(el.getAttribute && el.getAttribute('contenteditable')==='false') return true;
      if(el.tagName==='BUTTON') return true;
    }
    el=el.parentNode;
  }
  return false;
}
function richSelBoldInfo(ed, r){
  var info={bold:false, plain:false};
  if(!ed || !r) return info;
  var tw=document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, null), n;
  while((n=tw.nextNode())){
    var t=n.data||'';
    if(!t) continue;
    if(richSkipInFmt(n, ed)) continue;
    try{ if(r.intersectsNode && !r.intersectsNode(n)) continue; }catch(e){ continue; }
    var s=(n===r.startContainer)? r.startOffset : 0;
    var e=(n===r.endContainer)? r.endOffset : t.length;
    if(e<=s) continue;
    if(!t.slice(s,e).trim()) continue;
    if(richIsBoldEl(n.parentNode, ed)) info.bold=true; else info.plain=true;
    if(info.bold && info.plain) return info;
  }
  return info;
}
/* 선택 구간의 굵기를 통째로 뺀다 — 상속을 끊는 font-weight:400 상자로 감싼다 */
function richForceUnbold(ed, r){
  var sel=window.getSelection();
  if(!sel || !r) return false;
  var node;
  try{
    node=document.createElement('span');
    node.setAttribute('data-nob','1');
    node.style.fontWeight='400';
    node.appendChild(r.extractContents());
    r.insertNode(node);
  }catch(e){ return false; }
  /* 새로 감싼 안쪽에 남은 굵은 표시는 모두 벗긴다 */
  Array.prototype.forEach.call(node.querySelectorAll('b,strong,[style*=font-weight],[style*=FONT-WEIGHT]'), function(n){
    if(n.style && n.style.fontWeight) n.style.fontWeight='';
    if(n.tagName==='B'||n.tagName==='STRONG'){
      var p=n.parentNode;
      if(!p) return;
      while(n.firstChild) p.insertBefore(n.firstChild, n);
      p.removeChild(n);
    }
  });
  var nr=document.createRange();
  nr.selectNodeContents(node);
  sel.removeAllRanges(); sel.addRange(nr);
  return true;
}
/* 벗겨 둔 표시(span[data-nob])를 선택 구간에서 걷어낸다 — 다시 B 를 눌러 굵게 할 수 있게.
   상자 자체는 남겨 둔다(노드를 지우면 그 안을 가리키던 선택 범위가 풀린다) */
function richClearNob(ed, r){
  if(!ed) return;
  Array.prototype.forEach.call(ed.querySelectorAll('span[data-nob]'), function(el){
    try{ if(r && r.intersectsNode && !r.intersectsNode(el)) return; }catch(e){}
    el.style.fontWeight='';
    if(el.getAttribute('style')==='') el.removeAttribute('style');
    el.removeAttribute('data-nob');
  });
}
/* #104·#106 작은 글씨(`fs`)·줄간격 좁게(`lht-e`) — 선택을 감싸고, 커서만 있으면 이어 쓸 글자에 적용 */
function richClassOnSel(ed, cls){
  var sel=window.getSelection();
  if(!ed || !sel || !sel.rangeCount) return false;
  var node=sel.getRangeAt(0).startContainer;
  var el=(node && node.nodeType===3)? node.parentNode : node;
  while(el && el!==ed){
    if(el.nodeType===1 && el.classList && el.classList.contains(cls)) return true;
    el=el.parentNode;
  }
  return false;
}
function richHitAt(ed, off){
  var res=richTextFromEl(ed, {target:off});
  if(!(res.hit && res.hit.node)){
    var len=richEditorText(ed).length;
    for(var d=1; d<=24 && !(res.hit && res.hit.node); d++) res=richTextFromEl(ed, {target:Math.min(off+d, len)});
    for(var d2=1; d2<=24 && !(res.hit && res.hit.node); d2++) res=richTextFromEl(ed, {target:Math.max(0, off-d2)});
  }
  return res.hit||null;
}
function richRangeByOffsets(ed, s, e){
  var a=richHitAt(ed,s), b=richHitAt(ed,e);
  if(!a || !b || !a.node || !b.node) return null;
  function pos(n, o){
    if(n.nodeType===3) return Math.max(0, Math.min(o, n.data? n.data.length : 0));
    return Math.max(0, Math.min(o, n.childNodes? n.childNodes.length : 0));
  }
  var r=document.createRange();
  try{ r.setStart(a.node, pos(a.node,a.off)); r.setEnd(b.node, pos(b.node,b.off)); }
  catch(err){ return null; }
  return r;
}
/* 줄간격은 줄 단위 — 선택을 줄 경계까지 넘긴다 */
function richExpandToLines(ed, r){
  if(!ed || !r) return r;
  var rs=richTextFromEl(ed, {caret:{node:r.startContainer, off:r.startOffset}});
  var re2=richTextFromEl(ed, {caret:{node:r.endContainer, off:r.endOffset}});
  var s=rs.caretAt, e=re2.caretAt;
  if(s==null || e==null) return r;
  var txt=richEditorText(ed);
  var ls=txt.lastIndexOf('\n', Math.max(0, s-1))+1;
  var le=txt.indexOf('\n', e); if(le<0) le=txt.length;
  while(le>ls && txt.charAt(le-1)==='\n') le--;
  while(ls<le && txt.charAt(ls)==='\n') ls++;
  var nr=richRangeByOffsets(ed, ls, le);
  return nr||r;
}
/* #119 블록이 줄 경계에 맞는지 — 줄 중간을 블록(.lht-e)으로 감싸면 그 줄이 갈라져 보인다.
   저장 글자 오프셋([s]…[/s] 같은 표시가 끼면 어긋난다) 대신 화면에 보이는 글자로 따진다. */
function richMapIndexOf(map, node, off){
  if(!map || !node) return null;
  var i, e, after=-1;
  if(node.nodeType===3){
    for(i=0;i<map.length;i++){ e=map[i]; if(e.n===node){ if(e.o===off) return i; if(e.o<off) after=i; } }
    return after>=0? after+1 : null;
  }
  if(node.nodeType===1){
    if(!(off>0)) return 0;
    var before=(node.childNodes && off>0)? node.childNodes[off-1] : null;
    if(!before) return null;
    for(i=map.length-1;i>=0;i--){
      e=map[i];
      if(!e.n) continue;
      if(e.n===before) return i+1;
      if(e.n.parentNode && (e.n.parentNode===before || (before.contains && before.contains(e.n)))) return i+1;
    }
  }
  return null;
}
/* 화면 글자 지도로 줄 범위를 만든다 — 저장 글자 오프셋([s]·\u200b)과 무관하게 정확하다 */
function richRangeFromMap(map, from, to){
  if(!map) return null;
  while(from<to && (map[from].br || map[from].blk)) from++;
  while(to>from && (map[to-1].br || map[to-1].blk)) to--;
  if(to<=from) return null;
  var a=map[from], b=map[to-1];
  if(a.chip || b.chip) return null;
  var r=document.createRange();
  try{ r.setStart(a.n, a.o); r.setEnd(b.n, b.o+1); }catch(e){ return null; }
  return r;
}
function richLineRangeDom(ed, r){
  if(!ed || !r) return null;
  var map=richCharMap(ed);
  var a=richMapIndexOf(map, r.startContainer, r.startOffset);
  var b=richMapIndexOf(map, r.endContainer, r.endOffset);
  if(a==null || b==null) return null;
  var ls=a; while(ls>0 && map[ls-1].ch!=='\n') ls--;
  var le=b; while(le<map.length && map[le].ch!=='\n') le++;
  return richRangeFromMap(map, ls, le);
}
function richRangeLineAligned(ed, r){
  if(!ed || !r) return false;
  var map=richCharMap(ed);
  var a=richMapIndexOf(map, r.startContainer, r.startOffset);
  var b=richMapIndexOf(map, r.endContainer, r.endOffset);
  if(a==null || b==null) return false;
  var ls=a; while(ls>0 && map[ls-1].ch!=='\n') ls--;
  var le=b; while(le<map.length && map[le].ch!=='\n') le++;
  var pre='', suf='', i;
  for(i=ls;i<a;i++) pre+=map[i].ch;
  for(i=b;i<le;i++) suf+=map[i].ch;
  return !/\S/.test(pre) && !/\S/.test(suf);
}
function richWrapRangeClass(ed, r, cls){
  var sel=window.getSelection();
  if(!sel || !r) return false;
  try{
    var el=document.createElement('span');
    el.className=cls;
    el.appendChild(r.extractContents());
    r.insertNode(el);
    var nr=document.createRange(); nr.selectNodeContents(el);
    sel.removeAllRanges(); sel.addRange(nr);
    return el;
  }catch(e){ return false; }
}
/* #107 줄간격 좁게 — 블록 상자(.lht-e) 바로 앞뒤의 줄바꿈은 화면에서만 감춘다
   (블록 경계가 줄을 나누므로 두 번 벌어지지 않게). 저장 글자로는 <br> 그대로 세어진다. */
function richHideBlockBrs(el){
  if(!el || el.nodeType!==1) return;
  function near(node, dir){
    var n=node[dir];
    while(n && n.nodeType!==1 && !(n.nodeType===3 && n.data)) n=n[dir];
    return n;
  }
  var p=near(el,'previousSibling');
  if(p && p.nodeName==='BR') p.classList.add('lht-br');
  var n2=near(el,'nextSibling');
  if(n2 && n2.nodeName==='BR') n2.classList.add('lht-br');
}
function richSyncBlockBrs(ed){
  if(!ed || !ed.querySelectorAll) return;
  Array.prototype.forEach.call(ed.querySelectorAll('br.lht-br'), function(br){
    var p=br.previousSibling;
    while(p && p.nodeType!==1 && !(p.nodeType===3 && p.data)) p=p.previousSibling;
    var n=br.nextSibling;
    while(n && n.nodeType!==1 && !(n.nodeType===3 && n.data)) n=n.nextSibling;
    var before=!!(p && p.classList && p.classList.contains('lht-e'));
    var after=!!(n && n.classList && n.classList.contains('lht-e'));
    if(!before && !after) br.classList.remove('lht-br');
  });
}
/* #107 서식 토글 뒤에도 블록(선택) 유지 — 서식 표시가 없는 '화면 글자' 기준 위치로 기억한다.
   (저장 글자 오프셋은 [h]·** 같은 표시가 끼면 토글 뒤 위치가 달라져 엉뚱한 곳을 잡는다) */
function richDomLen(node){
  if(!node) return 0;
  if(node.nodeType===3) return (node.data||'').length;
  if(node.nodeName==='BR') return 1;
  if(node.nodeType!==1) return 0;
  if(node.classList && (node.classList.contains('re-ph')||node.classList.contains('cb-g'))) return 0;
  var s=0;
  for(var i=0;i<node.childNodes.length;i++) s+=richDomLen(node.childNodes[i]);
  return s;
}
function richDomOffsetOf(ed, node, off){
  if(!ed || !node) return null;
  if(node===ed){
    var a0=0, lim0=Math.min(Math.max(0, off||0), ed.childNodes.length);
    for(var k0=0;k0<lim0;k0++) a0+=richDomLen(ed.childNodes[k0]);
    return a0;
  }
  var acc=0, hit=null;
  (function walk(n){
    for(var i=0;i<n.childNodes.length;i++){
      var c=n.childNodes[i];
      if(c===node){
        var off2=Math.max(0, off||0);
        if(c.nodeType===3) hit=acc + Math.min(off2, (c.data||'').length);
        else {
          var extra=0, lim=Math.min(off2, c.childNodes.length);
          for(var k=0;k<lim;k++) extra+=richDomLen(c.childNodes[k]);
          hit=acc+extra;
        }
        return;
      }
      if(c.nodeType===3){ acc+=c.data.length; continue; }
      if(c.nodeName==='BR'){ acc+=1; continue; }
      if(c.nodeType===1){
        if(c.classList && (c.classList.contains('re-ph')||c.classList.contains('cb-g'))) continue;
        walk(c);
        if(hit!=null) return;
      }
    }
  })(ed);
  return hit;
}
function richDomRangeByPlain(ed, s, e){
  if(!ed) return null;
  var acc=0, start=null, end=null;
  (function walk(n){
    for(var i=0;i<n.childNodes.length;i++){
      var c=n.childNodes[i];
      if(c.nodeType===3){
        var L=c.data.length;
        if(start==null && s>=acc && s<=acc+L) start={node:c, off:s-acc};
        if(end==null && e>=acc && e<=acc+L) end={node:c, off:e-acc};
        acc+=L;
      } else if(c.nodeName==='BR'){
        if(start==null && s===acc) start={node:n, off:i};
        acc+=1;
        if(end==null && e===acc) end={node:n, off:i+1};
      } else if(c.nodeType===1){
        if(c.classList && (c.classList.contains('re-ph')||c.classList.contains('cb-g'))) continue;
        walk(c);
      }
      if(start && end) return;
    }
  })(ed);
  if(!start || !end) return null;
  try{
    var r=document.createRange();
    r.setStart(start.node, start.off);
    r.setEnd(end.node, end.off);
    return r;
  }catch(err){ return null; }
}
function richRangeHitsClass(ed, cls, r){
  if(!ed || !r) return false;
  var hit=false;
  Array.prototype.slice.call(ed.querySelectorAll('span.'+cls)).forEach(function(el){
    try{ if(r.intersectsNode && r.intersectsNode(el)) hit=true; }catch(e){}
  });
  return hit;
}
function richOffsetsOfRange(ed, r){
  if(!ed || !r) return null;
  var s=richDomOffsetOf(ed, r.startContainer, r.startOffset);
  var e=richDomOffsetOf(ed, r.endContainer, r.endOffset);
  if(s==null || e==null) return null;
  return {s:Math.min(s,e), e:Math.max(s,e)};
}
/* 화면 글자 위치로 같은 구간을 다시 잡는다 — 서식 토글 뒤에도 블록이 풀리지 않게 */
function richReselectOffsets(ed, off){
  if(!ed || !off || off.s==null || off.e==null) return false;
  var r=richDomRangeByPlain(ed, off.s, off.e);
  if(!r) return false;
  try{
    var sel=window.getSelection();
    sel.removeAllRanges(); sel.addRange(r);
    return true;
  }catch(e){ return false; }
}
function richUnwrapClass(ed, cls, r, keepSel){
  if(!ed) return false;
  var hit=false, first=null, last=null;
  Array.prototype.slice.call(ed.querySelectorAll('span.'+cls)).forEach(function(el){
    try{ if(r && r.intersectsNode && !r.intersectsNode(el)) return; }catch(e){}
    var p=el.parentNode;
    if(!p) return;
    if(keepSel){
      var idx=0;
      for(var i=0;i<p.childNodes.length;i++){ if(p.childNodes[i]===el){ idx=i; break; } }
      var s0=richDomOffsetOf(ed, p, idx);
      if(s0!=null){
        var s1=s0+richDomLen(el);
        first=(first==null)? s0 : Math.min(first, s0);
        last=(last==null)? s1 : Math.max(last, s1);
      }
    }
    while(el.firstChild) p.insertBefore(el.firstChild, el);
    p.removeChild(el);
    hit=true;
  });
  if(hit){
    richSyncBlockBrs(ed);
    if(keepSel && first!=null && last!=null && last>first) richReselectOffsets(ed, {s:first, e:last});
  }
  return hit;
}
/* 커서 자리에 빈 서식 상자를 둔다 — 이어 쓰는 글자가 그 안에 들어간다
   (제로폭 문자를 한 자 두어 크롬이 커서를 상자 안에 잡게 하고, 저장할 때는 지운다) */
function richTypingSpan(ed, r, cls){
  var sel=window.getSelection();
  if(!sel || !r) return false;
  try{
    var el=document.createElement('span');
    el.className=cls;
    var tn=document.createTextNode('\u200b');
    el.appendChild(tn);
    var rr=r.cloneRange(); rr.collapse(true);
    rr.insertNode(el);
    var nr=document.createRange(); nr.setStart(tn,1); nr.collapse(true);
    sel.removeAllRanges(); sel.addRange(nr);
    if(cls==='lht-e'){ richHideBlockBrs(el); richSyncBlockBrs(ed); }
    return true;
  }catch(e){ return false; }
}
/* #138 [box] 경계를 넘는 선택을 상자 안/밖 구간으로 나눈다 — 한 번에 감싸면 상자가 복제되거나
   서식 표시 짝이 상자 밖으로 갈라진다. (문단 상자 경계는 글자 지도에 끝 표시가 없어 DOM 으로 찾는다) */
function richSplitRangeByBlocks(ed, r){
  if(!ed || !r || r.collapsed) return null;
  function ctxOf(n){
    var b=(n && n.nodeType===1)? n : (n? n.parentNode : null);
    b=(b && b.closest)? b.closest('.co-b') : null;
    return (b && ed.contains(b))? b : null;
  }
  var segs=[], cur=null, t;
  try{
    var walker=document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, null);
    while((t=walker.nextNode())){
      var d=t.data||'';
      if(!d) continue;
      try{ if(r.intersectsNode && !r.intersectsNode(t)) continue; }catch(e){ continue; }
      var s=(t===r.startContainer)? r.startOffset : 0;
      var e=(t===r.endContainer)? r.endOffset : d.length;
      if(e<=s) continue;
      var ctx=ctxOf(t);
      if(!cur || cur.ctx!==ctx){ cur={ctx:ctx, a:t, ao:s, b:t, bo:e}; segs.push(cur); }
      else { cur.b=t; cur.bo=e; }
    }
  }catch(e){ return null; }
  if(segs.length<2) return null;
  var out=[];
  for(var i=0;i<segs.length;i++){
    var g=segs[i], rr=document.createRange();
    try{ rr.setStart(g.a, g.ao); rr.setEnd(g.b, g.bo); }catch(e){ continue; }
    if(!rr.collapsed) out.push(rr);
  }
  return out.length>1? out : null;
}
function richApplyFmt(ed, kind, color){
  if(!ed) return false;
  var r=richFocusRange(ed);
  var segs=richSplitRangeByBlocks(ed, r);
  if(segs){
    var keep=richOffsetsOfRange(ed, r), ok=false;
    for(var i=segs.length-1;i>=0;i--){
      var s1=window.getSelection();
      try{ s1.removeAllRanges(); s1.addRange(segs[i]); }catch(e){ continue; }
      try{ lastRichRange=segs[i].cloneRange(); }catch(e){}
      if(richApplyFmtOne(ed, kind, color)) ok=true;
    }
    if(keep) richReselectOffsets(ed, keep);
    return ok;
  }
  return richApplyFmtOne(ed, kind, color);
}
function richApplyFmtOne(ed, kind, color){
  if(!ed) return false;
  var r=richFocusRange(ed);
  var collapsed=!(r && !r.collapsed);
  if(kind==='b' || kind==='u'){
    var tag=kind==='b'? 'b':'u';
    var cmd=kind==='b'? 'bold':'underline';
    var psel=window.getSelection();
    var pRange=(psel && psel.rangeCount && !psel.getRangeAt(0).collapsed)? psel.getRangeAt(0) : null;
    /* #65 복사해 온 <b>/<strong>/font-weight 굵은 글씨가 섞인 구간에서는 B 가 굵기를 '뺀다'.
       브라우저 기본 명령은 섞인 구간을 도리어 전체 굵게 만들기 때문에 직접 벗긴다. */
    if(kind==='b' && pRange){
      var bi=richSelBoldInfo(ed, pRange);
      if(bi.bold && bi.plain && richForceUnbold(ed, pRange)) return true;
    }
    if(pRange) richClearNob(ed, pRange);
    /* 전부 굵으면 벗기고, 아니면 굵게 — 커서만 있을 때도 같은 '켜기/끄기' */
    var ok=false;
    try{ document.execCommand('styleWithCSS', false, false); ok=document.execCommand(cmd, false); }catch(e){ ok=false; }
    if(!ok){ if(collapsed) richInsertText(ed, ''); else richWrapSel(ed, tag); }
    return true;
  }
  if(kind==='c'){
    var hex=fmtColorOK(color);
    if(!hex) return false;
    if(collapsed){ toast('색을 넣을 글자를 먼저 골라 주세요'); return false; }
    var sel=window.getSelection();
    var range=sel.getRangeAt(0);
    try{
      var el=document.createElement('span');
      el.setAttribute('style','color:'+hex);
      var frag=range.extractContents();
      el.appendChild(frag);
      /* #163 이미 다른 색이 입혀진 글씨와 일반 글씨를 함께 골라도 새 색 하나로 덮는다.
         (예전에는 같은 색만 벗겨서, 빨강으로 쓰던 부분이 빨강으로 남았다) */
      Array.prototype.slice.call(el.querySelectorAll('span[style*="color"], span[style*="COLOR"], font[color], span.fc')).forEach(function(n){
        if(!n.parentNode) return;
        if(n.tagName==='FONT') n.removeAttribute('color');
        if(n.style && n.style.color) n.style.color='';
        if(n.classList && n.classList.contains('fc')) n.classList.remove('fc');
        var still=String((n.getAttribute && n.getAttribute('style'))||'').trim();
        if(!still){
          var p=n.parentNode;
          while(n.firstChild) p.insertBefore(n.firstChild, n);
          p.removeChild(n);
        }
      });
      range.insertNode(el);
      var nr=document.createRange(); nr.selectNodeContents(el);
      sel.removeAllRanges(); sel.addRange(nr);
      return true;
    }catch(e){ return false; }
  }
  if(kind==='c0'){
    if(collapsed){ toast('색을 뺄 부분을 먼저 골라 주세요'); return false; }
    var sel2=window.getSelection();
    if(!richUnwrapColor(ed, sel2.getRangeAt(0))){ toast('색을 뺄 부분을 먼저 골라 주세요'); return false; }
    return true;
  }
  if(kind==='s' || kind==='h'){
    var cls=(kind==='s')? 'fs' : 'lht-e';
    var r0=richFocusRange(ed);
    if(!r0) return false;
    /* #107 켜기·끄기 모두 적용 뒤에 같은 글자 구간을 다시 잡아 블럭이 풀리지 않게 한다 */
    var scope=r0;
    var keep=(scope && !scope.collapsed)? richOffsetsOfRange(ed, scope) : null;
    if(richClassOnSel(ed, cls) || richRangeHitsClass(ed, cls, r0)){
      richUnwrapClass(ed, cls, r0, !!keep);
      return true;
    }
    var caret=!!r0.collapsed, at=null;
    if(caret) at=richTextFromEl(ed, {caret:{node:r0.startContainer, off:r0.startOffset}}).caretAt;
    if(kind==='h'){
      /* #119 블록·커서 모두 '줄 경계'로 넓혀 감싼다 — 줄 중간에 블록을 넣어 줄이 갈라지던 문제 방지.
         화면 글자 지도(richLineRangeDom)를 먼저 쓰고, 안 되면 예전 오프셋 방식으로 물러난다. */
      var rl=richLineRangeDom(ed, r0);
      if(!rl) rl=richExpandToLines(ed, r0);
      if(rl && !rl.collapsed && !richRangeLineAligned(ed, rl)) rl=null;
      /* #138 줄 범위가 네모칸([box]) 경계를 넘으면 상자 안에서 끊는다 — 상자가 둘로 갈라지지 않게 */
      if(rl && !rl.collapsed){
        var bseg=richSplitRangeByBlocks(ed, rl);
        if(bseg && bseg.length){
          var pick=null, si;
          for(si=0;si<bseg.length;si++){
            try{ if(bseg[si].comparePoint && bseg[si].comparePoint(r0.startContainer, r0.startOffset)===0){ pick=bseg[si]; break; } }catch(e){}
          }
          if(!pick){ try{ for(si=0;si<bseg.length;si++){ if(bseg[si].comparePoint(r0.endContainer, r0.endOffset)===0){ pick=bseg[si]; break; } } }catch(e){} }
          if(!pick) pick=bseg[0];
          if(!pick.collapsed) rl=pick;
        }
      }
      if(rl && !rl.collapsed){
        var el=richWrapRangeClass(ed, rl, cls);
        if(el && el.nodeType===1){ richHideBlockBrs(el); richSyncBlockBrs(ed); }
        if(el && caret && at!=null) richSetCaretByOffset(ed, at);
        return !!el;
      }
      if(!caret) return false;
      return richTypingSpan(ed, r0, cls);
    }
    if(caret) return richTypingSpan(ed, r0, cls);
    return !!richWrapRangeClass(ed, r0, cls);
  }
  /* #149·#151 ㈐소선(stk) · 기울임(it) — 커서만 있어도 이어 쓸 글자에 적용되고,
     이미 켜져 있으면 커서가 든 상자를 통째로 벗겨 확실히 해제된다 */
  if(kind==='d' || kind==='i'){
    var clsDI=(kind==='i')? 'it' : 'stk';
    var rDI=richFocusRange(ed);
    if(!rDI) return false;
    var keepDI=(!rDI.collapsed)? richOffsetsOfRange(ed, rDI) : null;
    var caretDI=(rDI.collapsed)? richCaretOffset(ed) : null;
    if(richClassOnSel(ed, clsDI) || richRangeHitsClass(ed, clsDI, rDI)){
      richUnwrapClass(ed, clsDI, rDI, !!keepDI);
      if(keepDI) richReselectOffsets(ed, keepDI);
      else if(caretDI!=null) richSetCaretByOffset(ed, caretDI);
      return true;
    }
    if(rDI.collapsed) return richTypingSpan(ed, rDI, clsDI);
    return !!richWrapRangeClass(ed, rDI, clsDI);
  }
  /* #148 ㈆글씨 크기 — -2~4 단계. 커서가 이미 크기 상자 안이면 그 상자 전체를 바꿔 글자가 섞이지 않게 한다 */
  if(kind==='z+' || kind==='z-'){
    var step=(kind==='z+')? 1 : -1;
    var rZ=richFocusRange(ed);
    if(!rZ) return false;
    var lvZ=szLevelAtNode(ed, rZ.startContainer);
    var wantZ=Math.max(-2, Math.min(4, lvZ+step));
    if(wantZ===lvZ) return true;   /* 더 못 키우거나 줄임 */
    var spanZ=szSpanOfNode(ed, rZ.startContainer);
    if(spanZ){
      var caretZ=richCaretOffset(ed);
      if(wantZ===0){
        var parZ=spanZ.parentNode;
        while(spanZ.firstChild) parZ.insertBefore(spanZ.firstChild, spanZ);
        parZ.removeChild(spanZ);
      } else {
        szStrip(spanZ);
        spanZ.classList.add(szClassOf(wantZ));
      }
      if(caretZ!=null) richSetCaretByOffset(ed, caretZ);
      return true;
    }
    if(wantZ===0) return true;
    if(rZ.collapsed) return richTypingSpan(ed, rZ, szClassOf(wantZ));
    var keepZ=richOffsetsOfRange(ed, rZ);
    Object.keys(SZ_CLASSES).forEach(function(k){ richUnwrapClass(ed, SZ_CLASSES[k], rZ, false); });
    var rrZ=keepZ? richRangeByOffsets(ed, keepZ.s, keepZ.e) : richFocusRange(ed);
    if(!rrZ || rrZ.collapsed) return false;
    return !!richWrapRangeClass(ed, rrZ, szClassOf(wantZ));
  }
  return false;
}
/* #148 글씨 크기 — 커서가 든 크기 상자/단계 찾기 */
function szSpanOfNode(ed, node){
  var el=(node && node.nodeType===3)? node.parentNode : node;
  while(el && el!==ed){
    if(el.nodeType===1 && el.classList && szLevelOf(el)) return el;
    el=el.parentNode;
  }
  return null;
}
function szLevelAtNode(ed, node){
  var el=szSpanOfNode(ed, node);
  return el? szLevelOf(el) : 0;
}
function szStrip(el){ Object.keys(SZ_CLASSES).forEach(function(k){ el.classList.remove(SZ_CLASSES[k]); }); }
/* ══════════ #149 엔터가 취소선 안쪽에 끼어 다음 줄까지 취소선이 번지던 문제 ══════════
   `.cb-skip`(✕ 줄) · `[d]` 취소선 · 작은 글씨 · 크기 는 줄 단위 서식이라 다음 줄로 번지면 안 된다.
   엔터를 칠 때 커서가 그런 인라인 상자 안이면 상자를 커서 자리에서 갈라(또는 밖으로 내보내) 줄바꿈이 밖에서 일어나게 한다. */
var RICH_BREAKOUT_CLASSES=['cb-skip','stk','fs','szm2','szm1','szp1','szp2','szp3','szp4'];
function richBreakoutClassOf(el){
  if(!el || el.nodeType!==1 || !el.classList) return '';
  for(var i=0;i<RICH_BREAKOUT_CLASSES.length;i++){ if(el.classList.contains(RICH_BREAKOUT_CLASSES[i])) return RICH_BREAKOUT_CLASSES[i]; }
  return '';
}
function richStripBreakout(el){
  if(!el || el.nodeType!==1) return;
  Array.prototype.slice.call(el.querySelectorAll('span')).forEach(function(sp){
    if(!richBreakoutClassOf(sp)) return;
    var p=sp.parentNode; if(!p) return;
    while(sp.firstChild) p.insertBefore(sp.firstChild, sp);
    p.removeChild(sp);
  });
  if(richBreakoutClassOf(el) && el.parentNode){
    var p2=el.parentNode;
    while(el.firstChild) p2.insertBefore(el.firstChild, el);
    p2.removeChild(el);
  }
}
/* 커서에서 상자 끝까지 아무 글자·줄바꿈도 없으면 true */
function richCaretAtEndOf(r, el){
  if(!r || !el) return false;
  try{
    var probe=document.createRange();
    probe.selectNodeContents(el);
    probe.setStart(r.startContainer, r.startOffset);
    if(probe.toString().replace(/[\u200b\u00a0\s]/g,'')) return false;
    var frag=probe.cloneContents();
    if(frag && frag.querySelector && frag.querySelector('br')) return false;
    return true;
  }catch(e){ return false; }
}
function richEnterBreakOut(ed){
  if(!ed || !ed.isConnected) return false;
  var sel=window.getSelection();
  if(!sel || !sel.rangeCount) return false;
  var r=sel.getRangeAt(0);
  if(!r.collapsed) return false;
  var moved=false;
  for(var guard=0; guard<6; guard++){
    var node=r.startContainer;
    var cur=(node.nodeType===3)? node.parentNode : node;
    var hit=null;
    while(cur && cur!==ed){
      if(richBreakoutClassOf(cur)){ hit=cur; break; }
      cur=cur.parentNode;
    }
    if(!hit) break;
    if(richCaretAtEndOf(r, hit)){
      /* 상자 밖으로 커서를 내보낸다 — 줄바꿈이 상자 밖에서 생긴다 */
      var par=hit.parentNode;
      if(!par) break;
      var nr=document.createRange();
      nr.setStartAfter(hit); nr.collapse(true);
      sel.removeAllRanges(); sel.addRange(nr);
      r=sel.getRangeAt(0);
      moved=true;
      continue;
    }
    /* 줄 중간이면 상자를 커서 자리에서 갈라 두고, 뒷부분은 취소선 같은 줄 서식을 벗긴다 */
    try{
      var tail=hit.cloneNode(false);
      var rng=document.createRange();
      rng.selectNodeContents(hit);
      rng.setStart(r.startContainer, r.startOffset);
      tail.appendChild(rng.extractContents());
      richStripBreakout(tail);
      hit.parentNode.insertBefore(tail, hit.nextSibling);
      var nr2=document.createRange();
      nr2.setStartBefore(tail); nr2.collapse(true);
      sel.removeAllRanges(); sel.addRange(nr2);
      r=sel.getRangeAt(0);
      moved=true;
    }catch(e){ break; }
    if(richBreakoutClassOf(r.startContainer.parentNode)) break;
    break;
  }
  return moved;
}
/* 편집창 키보드 — Enter는 항상 <br> 하나(div 난립 없이), 사진 코드는 보호한다 */
function richEditorKey(e, ed, mode){
  if(!ed) return;
  var composing = e.isComposing || e.keyCode===229 || ed.__composing;
  if(e.key==='Enter'){
    if(composing) return;
    e.preventDefault();
    if(mode==='memo' && !e.shiftKey && memoEnterFold(ed)) return;
    /* #167 네모칸 안 맨 끝 빈 줄에서 엔터면 상자 밖으로 빠져나간다(한글 '글자처럼 취급') */
    if(bxEnterEscape(ed)){
      if(mode==='memo'){ try{ memoAfterEdit(ed); }catch(_){} } else syncSectionText(ed);
      return;
    }
    /* #149 취소선 안쪽에서 엔터를 쳐도 다음 줄로 번지지 않게 먼저 상자 밖으로 */
    richEnterBreakOut(ed);
    /* #117·#118 엔터로도 체크리스트·구분선 (색이 섞여 있어도) */
    checklistConvert(ed, null, true);
    /* #128 구분선이 되면 이미 아래 줄로 내려갔으므로 엔터를 더 넣지 않는다 */
    if(!dividerConvert(ed, true)) richInsertText(ed, '\n');
    if(mode==='memo') memoAfterEdit(ed); else syncSectionText(ed);
    return;
  }
  /* #167 네모칸 안 맨 끝에서 ArrowDown/ArrowUp 이면 한 단계 바깥으로 */
  if((e.key==='ArrowDown' || e.key==='ArrowUp') && !composing){
    if(bxArrowEscape(ed, e.key==='ArrowDown')){
      e.preventDefault();
      if(mode==='memo'){ try{ memoAfterEdit(ed); }catch(_){} } else syncSectionText(ed);
      return;
    }
  }
  if(richChipGuard(e, ed)){
    if(mode==='memo'){ try{ memoAfterEdit(ed); }catch(_){} } else syncSectionText(ed);
    return;
  }
}
/* 사진 표시를 본문에서 뺀다 (사진 카드의 사진 자체는 그대로) */
function removePhotoMarkText(cid, n){
  var sec=ensureSec(cid);
  if(!sec || !n) return;
  var tok=photoMark(n), t=String(sec.t||'');
  var i=t.indexOf(tok);
  if(i<0){ toast('글 속에 사진 '+n+' 표시가 없어요'); return; }
  var artR=null;
  Array.prototype.forEach.call(document.querySelectorAll('#sections .sec'), function(a){
    if(!artR && a.getAttribute('data-cat')===cid) artR=a;
  });
  var edR=artR? artR.querySelector('.sec-text') : null;
  var hadFocus=!!(edR && (delFocus[cid] || document.activeElement===edR));
  delete delFocus[cid];
  var cut=i+tok.length;
  var pid=(sec.p||[])[n-1], ref=pid? (state.photoRefs[pid]||{}) : {};
  var ttl=String(ref.title||'').trim();
  if(ttl){
    var sp=t.slice(cut, cut+ttl.length+2).match(/^\s+/);
    if(sp && t.slice(cut+sp[0].length, cut+sp[0].length+ttl.length)===ttl) cut+=sp[0].length+ttl.length;
  }
  sec.t=(t.slice(0,i)+t.slice(cut)).replace(/\n{3,}/g,'\n\n');
  markEdited();
  renderSections();
  if(hadFocus){
    var lim=String(sec.t||'').length;
    focusEditorCaret(cid, Math.min(i, lim));
  }
  toast('사진 '+n+' 표시를 글에서 뺐어요 · 사진은 아래 카드에 그대로 있어요', 2600);
}
/* 영상 포스터·유튜브의 제목 저장·수정 (#41) */
function editVideoTitle(cid, pid){
  if(!pid) return;
  var ref=state.photoRefs[pid]||{};
  var oldT=String(ref.title||'').trim();
  var isBook=(ref.kind==='cover' || ref.kind==='book');
  var v=window.prompt((isBook? '책 제목을 넣어 주세요. (본문에도 함께 적혀요)' : '영상 제목을 넣어 주세요. (본문에도 함께 적혀요)'), oldT);
  if(v==null) return;
  v=String(v).replace(/\s+/g,' ').trim().slice(0,120);
  ref.title=v;
  if(ref.kind!=='poster' && ref.kind!=='youtube') ref.kind=ref.kind||'poster';
  state.photoRefs[pid]=ref;
  var sec=ensureSec(cid);
  var secIndex=sec? (sec.p||[]).indexOf(pid) : -1;
  if(sec && secIndex>=0){
    var t=String(sec.t||''), tok=photoMark(secIndex+1), i=t.indexOf(tok);
    if(i>=0){
      var after=i+tok.length, tail=t.slice(after, after+240);
      if(oldT && tail.indexOf(oldT)>=0){
        var j=after+tail.indexOf(oldT);
        sec.t=t.slice(0,j)+v+t.slice(j+oldT.length);
      } else if(v && tail.trim().indexOf(v)!==0){
        sec.t=t.slice(0,after)+'\n'+v+t.slice(after);
      }
    }
  }
  markEdited();
  renderSections();
  toast(v? (isBook? '책 제목을 저장했어요' : '영상 제목을 저장했어요') : '제목을 지웠어요');
}
/* ── 글씨 서식 버튼: 고른 글자(또는 커서)에 실제 색·굵기·밑줄을 바로 적용한다 ── */
function applyFmt(art, cid, kind, color){
  if(!art || !current) return;
  var ed=art.querySelector('.sec-text');
  if(!ed) return;
  var sec=ensureSec(cid);
  if(!sec) return;
  /* #150 정렬은 줄 단위라 저장 글자(sec.t)에서 줄 머리 표시를 바꾼다 */
  if(kind && kind.indexOf('al:')===0){ alignLineApply(art, cid, String(kind).slice(3)); return; }
  richApplyFmt(ed, kind, color);
  syncSectionText(ed);
}
/* #150 왼쪽·가운데·오른쪽 정렬 — 커서(또는 선택)가 닿는 줄마다 줄 머리 `[al:c]`·`[al:r]` 를 붙이거나 뗀다.
   저장 글자는 그대로 두고 줄 표시만 바꾸므로 보기·PDF·동기화·백업이 모두 같이 따른다. */
function alignLineApply(art, cid, dir){
  if(!art) return false;
  dir=(dir==='c'||dir==='r')? dir : 'l';
  var ed=art.querySelector('.sec-text');
  var sec=ensureSec(cid);
  if(!ed || !sec) return false;
  syncSectionText(ed);
  var t=String(sec.t||'');
  var sel=window.getSelection();
  var a=richCaretOffset(ed);
  if(a==null) a=t.length;
  var b=a;
  if(sel && sel.rangeCount && !sel.getRangeAt(0).collapsed){
    var re2=richTextFromEl(ed, {caret:{node:sel.getRangeAt(0).endContainer, off:sel.getRangeAt(0).endOffset}});
    if(re2.caretAt!=null) b=Math.max(a, re2.caretAt);
  }
  if(a>b){ var tp=a; a=b; b=tp; }
  var ls=t.lastIndexOf('\n', Math.max(0, a-1))+1;
  var le=t.indexOf('\n', b); if(le<0) le=t.length;
  var lines=t.slice(ls, le).split('\n');
  var upto=t.slice(ls, Math.min(a, le)).split('\n');
  var caretLine=Math.max(0, upto.length-1);
  var offInLine=upto[caretLine].length;
  var newLines=lines.map(function(ln){
    var stripped=ln.replace(/^\s*\[al:[cr]\]/,'');
    return (dir==='l')? stripped : '[al:'+dir+']'+stripped;
  });
  var caretBase=0;
  for(var i=0;i<caretLine;i++) caretBase+=newLines[i].length+1;
  var delta=newLines[caretLine].length-lines[caretLine].length;
  var nt=t.slice(0, ls)+newLines.join('\n')+t.slice(le);
  if(nt!==t){
    sec.t=nt;
    markEdited();
  }
  var y=window.scrollY||0;
  var sc=ed.closest('.sec-scroll'), scTop=sc? sc.scrollTop:0;
  ed.innerHTML=richHTML(sec.t, sec.p, {layout:secLayout(sec), phzoom:true});
  autoGrow(ed);
  try{ ed.focus({preventScroll:true}); }catch(e){}
  richSetCaretByOffset(ed, Math.max(0, Math.min(String(sec.t||'').length, caretBase+offInLine+delta)));
  if(sc) sc.scrollTop=scTop;
  if((window.scrollY||0)!==y) window.scrollTo(0,y);
  syncAaChips(ed, art.querySelector('.fmt-row'));
  return true;
}

/* ── 영역별 양식(템플릿) 저장 · 불러오기 ── */
/* #140 양식·루틴을 마지막으로 커서를 둔 자리에 넣는다 (커서를 기억하지 못했을 때만 맨 끝)
   #143 안전하게 — 커서 자리의 굵게·색이 새 글에 번지지 않게 닫았다가 뒤 글에서 다시 연다. */
function writeEditorOf(cid){
  var art=document.querySelector('#sections .sec[data-cat="'+cssEsc(cid)+'"]');
  return art? art.querySelector('.sec-text') : null;
}
function insertCaretPos(cid, t){
  var ed=writeEditorOf(cid), off=null;
  if(ed){
    var ae=document.activeElement;
    if(ae && (ae===ed || (ed.contains && ed.contains(ae)))) off=richCaretOffset(ed);
  }
  if(off==null){
    var mem=caretFor(cid);
    if(mem && typeof mem.start==='number') off=mem.start;
  }
  if(off==null) return null;
  var len=String(t||'').length;
  return {start:Math.max(0, Math.min(len, off)), end:Math.max(0, Math.min(len, off))};
}
function insertTextAtCaret(cid, text){
  var sec=ensureSec(cid);
  if(!sec) return null;
  var ins=String(text==null? '':text).replace(/\r/g,'').replace(/[ \t]+$/gm,'').replace(/\n{3,}$/,'');
  if(!ins.trim()) return null;
  var t=String(sec.t||'');
  var pos=insertCaretPos(cid, t);
  var s=pos? pos.start : t.length;
  var e=pos? pos.end : t.length;
  s=snapOutOfMarks(t, s); e=Math.max(s, snapOutOfMarks(t, e));
  var before=t.slice(0,s), after=t.slice(e);
  var pre=(before && !/\n$/.test(before))? '\n' : '';
  var post=(after && !/^\n/.test(after))? '\n' : '';
  var st=fmtStateAt(t, s), close='', reopen='';
  if(st.c) close+='[/c]';
  if(st.z) close+='[/fs]';
  if(st.s) close+='[/s]';
  if(st.d) close+='[/d]';
  if(st.i) close+='[/i]';
  if(st.u) close+='__';
  if(st.b) close+='**';
  if(st.h) close+='[/h]';
  if(after.trim()){
    if(st.h) reopen+='[h]';
    if(st.b) reopen+='**';
    if(st.u) reopen+='__';
    if(st.i) reopen+='[i]';
    if(st.d) reopen+='[d]';
    if(st.s) reopen+='[s]';
    if(st.z) reopen+='[fs:'+st.z+']';
    if(st.c) reopen+='[c:'+st.c+']';
  }
  var block=pre+ins+post;
  sec.t=before+close+block+reopen+after;
  var caret=before.length+close.length+block.length;
  caretMem[caretKey(cid)]={start:caret, end:caret, at:Date.now()};
  delete posSnap[cid]; delete lastFreeze[cid];
  return caret;
}
function applyTemplate(cid, text, opts){
  opts=opts||{};
  var sec=ensureSec(cid);
  if(!sec) return false;
  var cur=String(sec.t||'');
  var caret=insertTextAtCaret(cid, text);
  if(caret==null) return false;
  markEdited();
  renderSections();
  var art=document.querySelector('#sections .sec[data-cat="'+cssEsc(cid)+'"]');
  if(art){
    var ed=art.querySelector('.sec-text');
    if(ed){
      autoGrow(ed); markScrollable();
      if(!opts.noScroll) focusEditorCaret(cid, caret);
    }
    if(art.scrollIntoView && !opts.noScroll) art.scrollIntoView({block:'center'});
  }
  toast(opts.msg || (cur.trim()? '📋 양식을 커서 자리에 붙였어요' : '📋 양식을 불러왔어요'));
  return true;
}
/* #121 `📋 양식`·`🧾 루틴` — 짧게 누르면 저장된 것을 바로 넣고, 길게(약 450ms) 누르면 설정 창.
   PC는 오른쪽 버튼(우클릭)으로도 설정을 연다. */
var qTap={btn:null,x:0,y:0,timer:0,long:false,id:null,scroll:[]}, qTapSuppress=0, qTapTouch=null;
function qTapScrollSnap(){
  var out=[window.scrollY||window.pageYOffset||0, window.scrollX||window.pageXOffset||0];
  var el=qTap.btn? qTap.btn.parentElement : null, guard=0;
  while(el && guard++<40){
    if(el.scrollTop) out.push(el.scrollTop);
    if(el.scrollLeft) out.push(el.scrollLeft);
    el=el.parentElement;
  }
  return out;
}
function qTapSame(a, b){
  if(!a || !b || a.length!==b.length) return false;
  for(var i=0;i<a.length;i++){ if(Math.abs(a[i]-b[i])>0.5) return false; }
  return true;
}
function qTapClear(){ if(qTap.timer){ clearTimeout(qTap.timer); qTap.timer=0; } qTap.btn=null; qTap.id=null; }
/* #132 스크롤·취소에서는 절대 누른 것으로 치지 않는다 */
function qTapCancel(){ if(!qTap.btn) return; qTapClear(); qTap.long=false; qTapSuppress=Date.now(); }
function quickTemplate(cid){
  /* #141 양식도 여러 개 — 하나면 바로 커서 자리에, 둘 이상이면 목록에서 골라 넣는다 */
  var list=tplItems(cid).slice().sort(function(a,b){ return (b.at||0)-(a.at||0); });
  if(!list.length){ openTemplateSheet(cid); return false; }
  if(list.length===1){ applyTemplate(cid, list[0].t, {msg:'📋 ‘'+list[0].name+'’ 양식을 커서 자리에 붙였어요'}); return true; }
  openTemplatePick(cid);
  return true;
}
function quickRoutine(cid){
  /* #133 루틴은 한 번에 쏟아붓지 않고, 저장해 둔 목록을 보여 주고 고른 것만 넣는다 */
  var list=normRoutines(state.settings&&state.settings.routines);
  if(!list.length){ openRoutineSheet(cid); return false; }
  openRoutinePick(cid);
  return true;
}
function qTapOpenSettings(btn){
  if(!btn) return;
  var art=btn.closest? btn.closest('[data-cat]') : null;
  var cid=art? art.getAttribute('data-cat') : '';
  if(!cid) return;
  if(btn.getAttribute('data-act')==='routine') openRoutineSheet(cid); else openTemplateSheet(cid);
}
function qTapStart(e){
  var b=e.target && e.target.closest? e.target.closest('[data-act="routine"],[data-act="template"]') : null;
  if(!b) return;
  if(e.pointerType==='mouse' && e.button) return;   /* 오른쪽·가운데 버튼은 contextmenu가 맡는다 */
  qTapClear();
  qTap.btn=b; qTap.x=e.clientX||0; qTap.y=e.clientY||0; qTap.long=false;
  qTap.id=(e.pointerId==null? null : e.pointerId);
  qTap.scroll=qTapScrollSnap();
  qTap.timer=setTimeout(function(){
    qTap.timer=0;
    if(!qTap.btn) return;
    if(!qTapSame(qTap.scroll, qTapScrollSnap())){ qTapCancel(); return; }   /* 누르고 있는 동안 화면이 움직였으면 취소 */
    qTap.long=true;
    qTapSuppress=Date.now();
    qTapOpenSettings(qTap.btn);
  }, 450);
}
function qTapMove(e){
  if(!qTap.btn) return;
  if(qTap.id!=null && e.pointerId!=null && e.pointerId!==qTap.id) return;
  if(Math.abs((e.clientX||0)-qTap.x)>10 || Math.abs((e.clientY||0)-qTap.y)>10){ qTapCancel(); return; }
  if(!qTapSame(qTap.scroll, qTapScrollSnap())) qTapCancel();
}
function qTapEnd(e){
  e=e||{};
  if(!qTap.btn) return;
  if(qTap.id!=null && e.pointerId!=null && e.pointerId!==qTap.id) return;
  var b=qTap.btn, wasLong=qTap.long;
  var moved=(Math.abs((e.clientX||0)-qTap.x)>10 || Math.abs((e.clientY||0)-qTap.y)>10);
  var scrolled=!qTapSame(qTap.scroll, qTapScrollSnap());
  var sameBtn=true;
  if(e.target && e.target.closest) sameBtn=(e.target.closest('[data-act="routine"],[data-act="template"]')===b);
  if(qTap.timer){ clearTimeout(qTap.timer); qTap.timer=0; }
  qTap.btn=null; qTap.id=null; qTap.long=false;
  qTapSuppress=Date.now();
  if(wasLong || moved || scrolled || !sameBtn || !b.isConnected) return;
  var art=b.closest? b.closest('[data-cat]') : null;
  var cid=art? art.getAttribute('data-cat') : '';
  if(!cid) return;
  if(b.getAttribute('data-act')==='routine') quickRoutine(cid); else quickTemplate(cid);
}
/* ══════════════════ #96 단골 루틴 — 자주 쓰는 체크리스트를 한 번에 ══════════════════ */
function routinesTouch(){
  if(!state.settings) return;
  state.settings.routinesAt=Date.now();
  state.settings.routines=normRoutines(state.settings.routines);
  scheduleSave();
  Cloud.pushProfile();
}
function routineById(id){
  var list=state.settings.routines||[];
  for(var i=0;i<list.length;i++){ if(list[i].id===id) return list[i]; }
  return null;
}
/* ══════════ #163 루틴을 영역별로 ══════════
   `catId` 가 없으면 `전체 공용`(예전 루틴·일부러 공용으로 둔 것), 있으면 그 영역에서만 보인다.
   `＋ 새 루틴` 은 지금 연 카드의 영역으로 바로 들어간다. ✏️ 편집에서 영역을 바꿀 수 있다. */
function routineForCat(r, cid){
  if(!r) return false;
  if(!r.catId) return true;                 /* 전체 공용 */
  return !!cid && r.catId===cid;
}
function routineAreaName(r){
  if(!r || !r.catId) return '전체 공용';
  var c=catById(r.catId);
  return c? catLabel(c) : '지운 영역';
}
/* 기존 루틴을 영역으로 나누는 기준 영역 찾기
   · 영어: 이름에 `영어학습` → 없으면 보이는 영어 영역 → 없으면 영어 묶음 중 하나
   · 엄마의 하루: 이름에 `엄마의 하루` → 없으면 첫 번째 일반 영역(영어·비공개·MEMO 제외) */
function routineCatPick(kind){
  var vis=visibleCats(), i, c;
  function named(re){ for(var j=0;j<vis.length;j++){ if(re.test(String(vis[j].name||''))) return vis[j]; } return null; }
  if(kind==='english'){
    c=named(/영어\s*학습/); if(c) return c;
    for(i=0;i<vis.length;i++){ if(vis[i].group==='english') return vis[i]; }
    for(i=0;i<state.categories.length;i++){ if(state.categories[i].group==='english') return state.categories[i]; }
    return null;
  }
  c=named(/엄마의\s*하루/); if(c) return c;
  for(i=0;i<vis.length;i++){
    var v=vis[i];
    if(v.group==='english') continue;
    if(isPrivate(v)) continue;
    if(/^\s*MEMO/i.test(String(v.name||''))) continue;
    return v;
  }
  return null;
}
function migrateRoutines163(){
  var st=state.settings;
  if(!st || !Array.isArray(st.routines) || !st.routines.length) return false;
  if(Number(st.routinesCatV)>=163) return false;
  st.routines=normRoutines(st.routines);
  var needsEn=false, needsMom=false;
  st.routines.forEach(function(r){
    if(r.catId) return;
    var hay=(String(r.name||'')+' '+(r.items||[]).join(' ')).toLowerCase();
    if(/pathways|reading\s*planet/.test(hay)) needsEn=true; else needsMom=true;
  });
  if(!needsEn && !needsMom){ st.routinesCatV=163; return false; }
  var ec=needsEn? routineCatPick('english') : null;
  var mc=needsMom? routineCatPick('mom') : null;
  if((needsEn && !ec) || (needsMom && !mc)) return false;   /* 영역 목록이 아직 없으면 다음에 다시 */
  var n=0;
  st.routines.forEach(function(r){
    if(r.catId) return;
    var hay=(String(r.name||'')+' '+(r.items||[]).join(' ')).toLowerCase();
    var tgt=/pathways|reading\s*planet/.test(hay)? ec : mc;
    if(!tgt || !tgt.id) return;
    r.catId=tgt.id; n++;
  });
  st.routinesCatV=163;
  if(n){ try{ routinesTouch(); }catch(e){} return true; }
  try{ scheduleSave(); }catch(e){}
  return false;
}
function applyRoutine(cid, rt, opts){
  opts=opts||{};
  var sec=ensureSec(cid);
  if(!sec || !rt || !(rt.items||[]).length) return false;
  var lines=rt.items.map(function(x){ return CB_OFF+' '+x; }).join('\n');
  var caret=insertTextAtCaret(cid, lines);   /* #140 글 맨 끝이 아니라 커서 둔 자리에 */
  if(caret==null) return false;
  markEdited();
  renderSections();
  var art=document.querySelector('#sections .sec[data-cat="'+cssEsc(cid)+'"]');
  if(art){
    var ed=art.querySelector('.sec-text');
    if(ed){ autoGrow(ed); markScrollable(); if(!opts.noScroll) focusEditorCaret(cid, caret); }
    if(art.scrollIntoView && !opts.noScroll) art.scrollIntoView({block:'center'});
  }
  toast('🧾 ‘'+rt.name+'’ 루틴을 '+(opts.noScroll? '넣었어요':'커서 자리에 넣었어요'), 2200);
  return true;
}
/* #133 `🧾 루틴` 을 누르면 뜨는 고르기 목록 — 하나를 탭하면 그 루틴만 들어가고, 창은 그대로 열려 있어
   두 개가 필요하면 다른 것을 한 번 더 누르면 된다. 길게 누르면 예전처럼 편집 창이 열린다. */
function openRoutinePick(cid){
  var c=catById(cid);
  if(!c){ toast('영역을 찾지 못했어요'); return; }
  try{ migrateRoutines163(); }catch(e){}
  var showAll=false;
  function rowsHTML(used){
    var list=normRoutines(state.settings.routines);
    var mine=[], others=[];
    list.forEach(function(r){ if(routineForCat(r, cid)) mine.push(r); else others.push(r); });
    if(!list.length) return '<p class="hint">아직 저장한 루틴이 없어요. 아래 <b>＋ 새 루틴</b>으로 자주 쓰는 체크리스트를 만들어 보세요.</p>';
    if(!mine.length && !showAll) return '<p class="hint">‘'+esc(catBase(c))+'’ 영역에 쓸 루틴이 아직 없어요. 아래 <b>＋ 새 루틴</b>으로 만들면 이 영역에만 들어가요. 다른 영역 루틴은 오른쪽 위 <b>전체 보기</b>로 볼 수 있어요.</p>';
    var shown=mine.concat(showAll? others : []);
    return shown.map(function(r){
      var prev=(r.items||[]).slice(0,2).join(' · ');
      if((r.items||[]).length>2) prev+=' …';
      var other=!routineForCat(r, cid);
      return '<div class="rtp-row'+(other? ' other':'')+'">'
        +'<button class="rtp'+(used[r.id]? ' on':'')+'" type="button" data-rtpick="'+esc(r.id)+'" aria-label="'+esc(r.name)+' 루틴 넣기">'
          +'<span class="rtp-m"><span class="rtp-n">'+esc(r.name)
            +(other? ' <span class="rtp-a">'+esc(routineAreaName(r))+'</span>' : (r.catId? '':' <span class="rtp-a">공용</span>'))+'</span>'
            +'<span class="rtp-p">'+esc(prev)+'</span></span>'
          +'<span class="rtp-c">'+((used[r.id]? '✓ ':'')+r.items.length)+'개</span>'
        +'</button>'
        +'<button class="rtp-e" type="button" data-rtedit="'+esc(r.id)+'" aria-label="'+esc(r.name)+' 루틴 고치기">✏️</button>'
        +'<button class="rtp-d" type="button" data-rtdel="'+esc(r.id)+'" aria-label="'+esc(r.name)+' 루틴 지우기">🗑</button>'
      +'</div>';
    }).join('');
  }
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>🧾 루틴 고르기</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<div class="rtp-top">'
        +'<p class="hint">‘'+esc(catBase(c))+'’ 영역에 넣을 루틴을 <b>한 번 탭</b>하면 바로 들어가요. 두 개는 하나 더 탭하면 돼요.</p>'
        +'<button class="rtp-all" type="button" data-rtall aria-pressed="false">전체 보기</button>'
      +'</div>'
      +'<div class="rtp-list" id="rtpList">'+rowsHTML({})+'</div>'
    +'</div>'
    +'<div class="two-btns" style="margin-top:2px">'
      +'<button class="btn-line teal" type="button" data-rtnew>＋ 새 루틴</button>'
      +'<button class="btn-line" type="button" data-rtmanage>✏️ 편집</button>'
    +'</div>';
  openSheet(html, function(root){
    var used={};
    function refresh(){
      var l=root.querySelector('#rtpList');
      if(l) l.innerHTML=rowsHTML(used);
    }
    root.addEventListener('click', function(e){
      var all=e.target.closest('[data-rtall]');
      if(all){
        e.preventDefault();
        showAll=!showAll;
        all.classList.toggle('on', showAll);
        all.setAttribute('aria-pressed', showAll? 'true':'false');
        refresh();
        return;
      }
      var pick=e.target.closest('[data-rtpick]');
      if(pick){
        e.preventDefault();
        var rt=routineById(pick.getAttribute('data-rtpick'));
        if(!rt){ toast('루틴을 찾지 못했어요'); return; }
        if(state.settings) state.settings.lastRoutineId=rt.id;
        if(applyRoutine(cid, rt, {noScroll:true})){ used[rt.id]=1; refresh(); }
        return;
      }
      if(e.target.closest('[data-rtnew]') || e.target.closest('[data-rtmanage]')){
        e.preventDefault();
        openRoutineSheet(cid);   /* 새로 만들기·고치기·지우기는 편집 창에서 */
        return;
      }
      var edt=e.target.closest('[data-rtedit]');
      if(edt){
        e.preventDefault();
        openRoutineSheet(cid, edt.getAttribute('data-rtedit'));
        return;
      }
      var del=e.target.closest('[data-rtdel]');
      if(del){
        e.preventDefault();
        var r3=routineById(del.getAttribute('data-rtdel'));
        if(!r3) return;
        if(!window.confirm('‘'+r3.name+'’ 루틴을 지울까요?')) return;
        state.settings.routines=(state.settings.routines||[]).filter(function(x){ return x.id!==r3.id; });
        routinesTouch();
        delete used[r3.id];
        refresh();
        toast('루틴을 지웠어요');
        return;
      }
    });
  }, 'routine');
}
function openRoutineSheet(cid, startEditId){
  var c=catById(cid);
  if(!c){ toast('영역을 찾지 못했어요'); return; }
  try{ migrateRoutines163(); }catch(e){}
  var showAll=false;
  function catOptions(sel){
    var v=String(sel||'');
    return '<option value=""'+(v? '':' selected')+'>공용–모든 영역</option>'
      + visibleCats().map(function(k){
          return '<option value="'+esc(k.id)+'"'+(k.id===v? ' selected':'')+'>'+esc(catLabel(k))+'</option>';
        }).join('');
  }
  function listHTML(){
    var list=normRoutines(state.settings.routines);
    if(!list.length) return '<p class="hint">아직 저장한 루틴이 없어요. 아래에서 자주 쓰는 체크리스트를 만들어 보세요.</p>';
    var mine=[], others=[];
    list.forEach(function(r){ if(routineForCat(r, cid)) mine.push(r); else others.push(r); });
    var shown=mine.concat(showAll? others : []);
    if(!shown.length) return '<p class="hint">이 영역에 쓸 루틴이 아직 없어요. 아래에서 새로 만들어 보세요.</p>';
    return shown.map(function(r){
      var other=!routineForCat(r, cid);
      return '<div class="routine-row'+(other? ' other':'')+'" data-rid="'+esc(r.id)+'">'
        +'<span class="rn">'+esc(r.name)+' <span style="font-weight:700;color:var(--muted);font-size:9.5px">'+esc(routineAreaName(r))+'</span></span><span class="rc">'+r.items.length+'개</span>'
        +'<button class="rgo" type="button" data-rtgo="'+esc(r.id)+'">넣기</button>'
        +'<button class="redit" type="button" data-rtedit="'+esc(r.id)+'" aria-label="이 루틴 고치기">✏️</button>'
        +'<button class="rdel" type="button" data-rtdel="'+esc(r.id)+'" aria-label="이 루틴 지우기">🗑</button>'
      +'</div>';
    }).join('');
  }
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>🧾 단골 루틴</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<div class="rtp-top"><p class="hint">‘'+esc(catBase(c))+'’ 영역에 넣을 체크리스트 묶음이에요. <b>넣기</b>를 누르면 이 영역 글 뒤에 ☐ 목록으로 붙습니다.</p>'
        +'<button class="rtp-all" type="button" data-rtall aria-pressed="false">전체 보기</button></div>'
      +'<div id="rtList">'+listHTML()+'</div>'
    +'</div>'
    +'<div class="sheet-block">'
      +'<h3 id="rtFormTitle">새 루틴 만들기</h3>'
      +'<input class="inp" id="rtName" type="text" maxlength="30" placeholder="루틴 이름 (예: 영어 숙제)" aria-label="루틴 이름">'
      +'<div style="display:flex;align-items:center;gap:6px;margin-top:7px">'
        +'<span style="font-size:10.5px;font-weight:800;color:var(--muted);white-space:nowrap">보이는 곳</span>'
        +'<select class="rt-cat" id="rtCat" aria-label="이 루틴을 보여 줄 영역">'+catOptions(cid)+'</select>'
      +'</div>'
      +'<textarea class="ta" id="rtItems" rows="5" placeholder="한 줄에 하나씩 적어 주세요&#10;예) 단어 10개 외우기&#10;예) 지문 1개 읽기" aria-label="루틴 항목" style="margin-top:7px"></textarea>'
      +'<div class="two-btns" style="margin-top:10px">'
        +'<button class="btn-line teal" type="button" id="rtSave">저장</button>'
        +'<button class="btn-line" type="button" id="rtCancel" hidden>취소</button>'
      +'</div>'
    +'</div>';
  openSheet(html, function(root){
    var editId='';
    function refresh(){ var l=root.querySelector('#rtList'); if(l) l.innerHTML=listHTML(); }
    function setCat(v){
      var s=root.querySelector('#rtCat');
      if(s) s.value=String(v||'');
    }
    function resetForm(){
      editId='';
      if(root.querySelector('#rtName')) root.querySelector('#rtName').value='';
      if(root.querySelector('#rtItems')) root.querySelector('#rtItems').value='';
      if(root.querySelector('#rtFormTitle')) root.querySelector('#rtFormTitle').textContent='새 루틴 만들기';
      if(root.querySelector('#rtCancel')) root.querySelector('#rtCancel').hidden=true;
      setCat(cid);
    }
    root.addEventListener('click', function(e){
      var all=e.target.closest('[data-rtall]');
      if(all){
        e.preventDefault();
        showAll=!showAll;
        all.classList.toggle('on', showAll);
        all.setAttribute('aria-pressed', showAll? 'true':'false');
        refresh();
        return;
      }
      var go=e.target.closest('[data-rtgo]');
      if(go){
        e.preventDefault();
        var rt=routineById(go.getAttribute('data-rtgo'));
        if(!rt) return;
        closeSheet(true);
        applyRoutine(cid, rt);
        return;
      }
      var ed=e.target.closest('[data-rtedit]');
      if(ed){
        e.preventDefault();
        var r2=routineById(ed.getAttribute('data-rtedit'));
        if(!r2) return;
        editId=r2.id;
        if(root.querySelector('#rtName')) root.querySelector('#rtName').value=r2.name;
        if(root.querySelector('#rtItems')) root.querySelector('#rtItems').value=r2.items.join('\n');
        if(root.querySelector('#rtFormTitle')) root.querySelector('#rtFormTitle').textContent='루틴 고치기';
        if(root.querySelector('#rtCancel')) root.querySelector('#rtCancel').hidden=false;
        setCat(r2.catId||'');   /* #163 지금 보이는 영역 — 비어 있으면 공용 */
        var nm=root.querySelector('#rtName'); if(nm) nm.focus();
        return;
      }
      var del=e.target.closest('[data-rtdel]');
      if(del){
        e.preventDefault();
        var r3=routineById(del.getAttribute('data-rtdel'));
        if(!r3) return;
        if(!window.confirm('‘'+r3.name+'’ 루틴을 지울까요?')) return;
        state.settings.routines=(state.settings.routines||[]).filter(function(x){ return x.id!==r3.id; });
        routinesTouch();
        if(editId===r3.id) resetForm();
        refresh();
        toast('루틴을 지웠어요');
        return;
      }
      var sv=e.target.closest('#rtSave');
      if(sv){
        e.preventDefault();
        var name=String((root.querySelector('#rtName')||{}).value||'').replace(/\s+/g,' ').trim();
        var raw=String((root.querySelector('#rtItems')||{}).value||'');
        var items=raw.split('\n').map(function(x){ return String(x).replace(/^\s*[\u2610\u2611\u2715]\s*/,'').trim(); }).filter(Boolean);
        if(!name){ toast('루틴 이름을 적어 주세요'); return; }
        if(!items.length){ toast('넣을 항목을 한 줄에 하나씩 적어 주세요'); return; }
        var list=state.settings=state.settings||{};
        var catSel=root.querySelector('#rtCat');
        var catId=catSel? String(catSel.value||'').replace(/\s+/g,'') : '';
        if(catId==='all') catId='';
        list.routines=normRoutines(list.routines);
        if(editId){
          var tgt=null;
          list.routines.forEach(function(x){ if(x.id===editId) tgt=x; });
          if(tgt){
            tgt.name=name.slice(0,30); tgt.items=items.slice(0,30);
            if(catId) tgt.catId=catId; else delete tgt.catId;   /* #163 영역 바꾸기·공용으로 */
          }
        } else {
          if(list.routines.length>=60){ toast('루틴은 60개까지만 둘 수 있어요'); return; }
          var nr={id:'rt'+Date.now().toString(36)+Math.random().toString(36).slice(2,5), name:name.slice(0,30), items:items.slice(0,30)};
          if(catId) nr.catId=catId;
          list.routines.push(nr);
        }
        routinesTouch();
        var wasEdit=!!editId;
        resetForm(); refresh();
        var areaName=catId? catBase(catById(catId)||{name:''}) : '모든 영역';
        toast(wasEdit? '루틴을 고쳤어요' : ('루틴을 저장했어요 — ‘'+areaName+'’에서 보여요'), 2400);
        return;
      }
      if(e.target.closest('#rtCancel')){ e.preventDefault(); resetForm(); return; }
    });
    if(startEditId){
      var r0=routineById(startEditId);
      if(r0){
        editId=r0.id;
        if(root.querySelector('#rtName')) root.querySelector('#rtName').value=r0.name;
        if(root.querySelector('#rtItems')) root.querySelector('#rtItems').value=r0.items.join('\n');
        if(root.querySelector('#rtFormTitle')) root.querySelector('#rtFormTitle').textContent='루틴 고치기';
        if(root.querySelector('#rtCancel')) root.querySelector('#rtCancel').hidden=false;
        setCat(r0.catId||'');   /* #163 ✏️ 로 열었을 때도 영역 선택이 같이 열린다 */
        var nm0=root.querySelector('#rtName'); if(nm0) nm0.focus();
      }
    }
  }, 'routine');
}
function openTemplateSheet(cid, startEditId){
  var c=catById(cid);
  if(!c){ toast('영역을 찾지 못했어요'); return; }
  var sec=(current && current.sections)? current.sections[cid] : null;
  var cur=String((sec && sec.t)||'');
  function rowsHTML(){
    var list=tplItems(cid).slice().sort(function(a,b){ return (b.at||0)-(a.at||0); });
    if(!list.length) return '<p class="hint">아직 저장된 양식이 없어요. 아래에서 자주 쓰는 서식을 만들어 두면 다른 날 한 번에 붙일 수 있어요.</p>';
    return list.map(function(t){
      var n=String(t.t||'').split('\n').length;
      var prev=String(t.t||'').replace(/\s*\n+\s*/g,' · ').slice(0,46);
      return '<div class="routine-row" data-tid="'+esc(t.id)+'">'
        +'<span class="rn" title="'+esc(t.name)+'">'+esc(t.name)+' <span style="font-weight:600;color:var(--muted);font-size:10.5px">'+esc(prev)+'</span></span>'
        +'<span class="rc">'+n+'줄</span>'
        +'<button class="rgo" type="button" data-tplgo="'+esc(t.id)+'">넣기</button>'
        +'<button class="redit" type="button" data-tpledit="'+esc(t.id)+'" aria-label="'+esc(t.name+' 양식 수정')+'">✏️</button>'
        +'<button class="rdel" type="button" data-tpldel="'+esc(t.id)+'" aria-label="'+esc(t.name+' 양식 지우기')+'">🗑</button>'
      +'</div>';
    }).join('');
  }
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>📋 ‘'+esc(catBase(c))+'’ 양식</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<p class="hint">이 영역에서 늘 쓰는 서식을 <b>여러 개</b> 저장해 두고, 다른 날 <b>커서 둔 자리</b>에 한 번에 붙일 수 있어요.</p>'
      +'<div id="tplList">'+rowsHTML()+'</div>'
    +'</div>'
    +'<div class="sheet-block">'
      +'<h3 id="tplFormTitle">새 양식 만들기</h3>'
      +'<input class="inp" id="tplName" type="text" maxlength="30" placeholder="양식 이름 (예: 엄마의 하루)" aria-label="양식 이름">'
      +'<textarea class="ta" id="tplText" rows="6" placeholder="양식 내용을 적어 주세요&#10;예) ☐ 아침&#10;☐ 저녁" aria-label="양식 내용" style="margin-top:7px"></textarea>'
      +'<div class="two-btns" style="margin-top:9px">'
        +'<button class="btn-line teal" type="button" id="tplSave">저장</button>'
        +'<button class="btn-line" type="button" id="tplCancel" hidden>취소</button>'
      +'</div>'
      +'<button class="btn-line" type="button" id="tplGrab"'+(cur.trim()? '':' disabled aria-disabled="true"')+' style="margin-top:8px">📥 지금 이 영역 글을 양식으로 가져오기</button>'
    +'</div>';
  openSheet(html, function(root){
    var editId='';
    function q(sel){ return root.querySelector(sel); }
    function refresh(){ var l=q('#tplList'); if(l) l.innerHTML=rowsHTML(); }
    function resetForm(){
      editId='';
      if(q('#tplName')) q('#tplName').value='';
      if(q('#tplText')) q('#tplText').value='';
      if(q('#tplFormTitle')) q('#tplFormTitle').textContent='새 양식 만들기';
      if(q('#tplCancel')) q('#tplCancel').hidden=true;
    }
    function fillForm(t){
      if(!t) return;
      editId=t.id;
      if(q('#tplName')) q('#tplName').value=t.name;
      if(q('#tplText')) q('#tplText').value=t.t;
      if(q('#tplFormTitle')) q('#tplFormTitle').textContent='양식 수정';
      if(q('#tplCancel')) q('#tplCancel').hidden=false;
      var nm=q('#tplName'); if(nm) nm.focus();
      var fp=q('#tplFormTitle'); if(fp && fp.scrollIntoView) fp.scrollIntoView({block:'center'});
    }
    root.addEventListener('click', function(e){
      var go=e.target.closest('[data-tplgo]');
      if(go){
        e.preventDefault();
        var t0=tplById(go.getAttribute('data-tplgo'));
        if(!t0){ toast('양식을 찾지 못했어요'); return; }
        closeSheet(true);
        applyTemplate(cid, t0.t, {msg:'📋 ‘'+t0.name+'’ 양식을 커서 자리에 붙였어요'});
        return;
      }
      var edt=e.target.closest('[data-tpledit]');
      if(edt){ e.preventDefault(); fillForm(tplById(edt.getAttribute('data-tpledit'))); return; }
      var del=e.target.closest('[data-tpldel]');
      if(del){
        e.preventDefault();
        var t1=tplById(del.getAttribute('data-tpldel'));
        if(!t1) return;
        if(!window.confirm('‘'+t1.name+'’ 양식을 지울까요?')) return;
        state.settings.tplList=normTplItems((state.settings.tplList||[]).filter(function(x){ return x.id!==t1.id; }));
        tplTouch();
        if(editId===t1.id){ resetForm(); renderSections(); }
        refresh();
        toast('양식을 지웠어요');
        return;
      }
      var grab=e.target.closest('#tplGrab');
      if(grab){
        e.preventDefault();
        if(!cur.trim()){ toast('먼저 이 영역에 양식으로 쓸 글을 적어 주세요', 2600); return; }
        if(q('#tplText')) q('#tplText').value=cur.slice(0,4000);
        if(q('#tplName') && !String(q('#tplName').value||'').trim()) q('#tplName').value=catBase(c).slice(0,30);
        toast('지금 글을 양식 내용으로 불러왔어요 — 이름을 정해 주세요', 2400);
        return;
      }
      if(e.target.closest('#tplSave') || e.target.closest('[data-tplsave]')){
        e.preventDefault();
        var name=String((q('#tplName')||{}).value||'').replace(/\s+/g,' ').trim();
        var text=String((q('#tplText')||{}).value||'').replace(/\r/g,'');
        if(!name){ toast('양식 이름을 적어 주세요'); return; }
        if(!text.trim()){ toast('양식 내용을 적어 주세요'); return; }
        var list=normTplItems(state.settings.tplList||[]);
        if(editId){
          var hit=false;
          list.forEach(function(x){ if(x.id===editId){ hit=true; x.name=name.slice(0,30); x.t=text.slice(0,4000); x.at=Date.now(); } });
          if(!hit) list.push({id:'tp'+Date.now().toString(36)+Math.random().toString(36).slice(2,5), cid:cid, name:name.slice(0,30), t:text.slice(0,4000), at:Date.now()});
        } else {
          var mine=list.filter(function(x){ return x.cid===cid; });
          if(mine.length>=30){ toast('양식은 영역마다 30개까지만 둘 수 있어요'); return; }
          list.push({id:'tp'+Date.now().toString(36)+Math.random().toString(36).slice(2,5), cid:cid, name:name.slice(0,30), t:text.slice(0,4000), at:Date.now()});
        }
        state.settings.tplList=list;
        tplTouch();
        var wasEdit=!!editId;
        resetForm(); refresh(); renderSections();
        toast(wasEdit? '양식을 수정했어요' : '양식을 저장했어요 — 다른 날 📋 양식으로 한 번에 붙여요', 2600);
        return;
      }
      if(e.target.closest('#tplCancel')){ e.preventDefault(); resetForm(); return; }
    });
    if(startEditId) fillForm(tplById(startEditId));
    else {
      var mine0=tplItems(cid);
      if(!mine0.length && cur.trim() && q('#tplText')) q('#tplText').value=cur.slice(0,4000);
    }
  }, 'template');
}
/* #141 여러 양식 중 골라 넣기 — 루틴 고르기와 같은 방식(한 번 탭하면 그 양식만 커서 자리에) */
function openTemplatePick(cid){
  var c=catById(cid);
  if(!c){ toast('영역을 찾지 못했어요'); return; }
  function rowsHTML(used){
    var list=tplItems(cid).slice().sort(function(a,b){ return (b.at||0)-(a.at||0); });
    if(!list.length) return '<p class="hint">아직 저장한 양식이 없어요. 아래 <b>＋ 새 양식</b>으로 만들어 보세요.</p>';
    return list.map(function(t){
      var n=String(t.t||'').split('\n').length;
      var prev=String(t.t||'').replace(/\s*\n+\s*/g,' · ').slice(0,46);
      return '<div class="rtp-row">'
        +'<button class="rtp'+(used[t.id]? ' on':'')+'" type="button" data-tplpick="'+esc(t.id)+'" aria-label="'+esc(t.name)+' 양식 붙이기">'
          +'<span class="rtp-m"><span class="rtp-n">'+esc(t.name)+'</span><span class="rtp-p">'+esc(prev)+'</span></span>'
          +'<span class="rtp-c">'+((used[t.id]? '✓ ':'')+n)+'줄</span>'
        +'</button>'
        +'<button class="rtp-e" type="button" data-tpledit="'+esc(t.id)+'" aria-label="'+esc(t.name)+' 양식 수정">✏️</button>'
        +'<button class="rtp-d" type="button" data-tpldel="'+esc(t.id)+'" aria-label="'+esc(t.name)+' 양식 지우기">🗑</button>'
      +'</div>';
    }).join('');
  }
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>📋 양식 고르기</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<p class="hint">‘'+esc(catBase(c))+'’ 영역에 붙일 양식을 <b>한 번 탭</b>하면 커서 둔 자리에 들어가요.</p>'
      +'<div class="rtp-list" id="tplPickList">'+rowsHTML({})+'</div>'
    +'</div>'
    +'<div class="two-btns" style="margin-top:2px">'
      +'<button class="btn-line teal" type="button" data-tplnew>＋ 새 양식</button>'
      +'<button class="btn-line" type="button" data-tplmanage>✏️ 편집</button>'
    +'</div>';
  openSheet(html, function(root){
    var used={};
    function refresh(){
      var l=root.querySelector('#tplPickList');
      if(l) l.innerHTML=rowsHTML(used);
    }
    root.addEventListener('click', function(e){
      var pick=e.target.closest('[data-tplpick]');
      if(pick){
        e.preventDefault();
        var t=tplById(pick.getAttribute('data-tplpick'));
        if(!t){ toast('양식을 찾지 못했어요'); return; }
        if(state.settings) state.settings.lastTplId=t.id;
        if(applyTemplate(cid, t.t, {noScroll:true, msg:'📋 ‘'+t.name+'’ 양식을 커서 자리에 붙였어요'})){ used[t.id]=1; refresh(); }
        return;
      }
      if(e.target.closest('[data-tplnew]') || e.target.closest('[data-tplmanage]')){
        e.preventDefault();
        openTemplateSheet(cid);
        return;
      }
      var edt=e.target.closest('[data-tpledit]');
      if(edt){ e.preventDefault(); openTemplateSheet(cid, edt.getAttribute('data-tpledit')); return; }
      var del=e.target.closest('[data-tpldel]');
      if(del){
        e.preventDefault();
        var t2=tplById(del.getAttribute('data-tpldel'));
        if(!t2) return;
        if(!window.confirm('‘'+t2.name+'’ 양식을 지울까요?')) return;
        state.settings.tplList=normTplItems((state.settings.tplList||[]).filter(function(x){ return x.id!==t2.id; }));
        tplTouch();
        delete used[t2.id];
        refresh();
        toast('양식을 지웠어요');
        return;
      }
    });
  }, 'template');
}

/* ────────────────────────────── render: header ────────────────────────────── */
function renderHeader(){
  var nm=(CLOUD.session && state.child.name)||'';   /* #193 로그인 전에는 이름을 보여 주지 않는다 */
  var gr=state.child.grade||'';
  $('childTitle').innerHTML = nm
    ? esc(nm)+(gr? ' <small>('+esc(gr)+')</small>' : '')
    : '나의 학습노트';
  $('mascot').textContent = nm? nm.charAt(0) : '✏️';
  document.title = (nm && CLOUD.session) ? nm+(gr?' ('+gr+')':'')+' · 학습 · 성장 다이어리' : '학습 · 성장 다이어리';
}

/* ────────────────────────────── 공휴일(빨간날) 데이터 ────────────────────────────── */
/* #199 대한민국 법정 공휴일 · 대체공휴일 · 임시공휴일 · 선거일 (2022~2028)
   출처 — 국가법령정보센터 「관공서의 공휴일에 관한 규정」(대통령령 제36290호, 2026-04-30 개정 · 2026-05-01 시행)
        · 우주항공청·한국천문연구원 월력요항(2022~2027년도 공식 발표) · 2028년은 한국천문연구원 달력자료(2026-06-30 생성, 월력요항 발표 전)
        · 인사혁신처 보도자료 「올해부터 노동절, 제헌절 공휴일로」(2026-04-28 국무회의 의결)
   규칙 메모 —
     · 2026년부터 노동절(5-1) · 제헌절(7-17)이 공휴일(대체공휴일도 적용)
     · 2023년부터 부처님오신날 · 성탄절 대체공휴일 적용 → 2022-05-08 · 2022-12-25(일요일)은 대체 없음
     · 신정(1-1) · 현충일(6-6) · 선거일은 주말과 겹쳐도 대체공휴일 없음
     · 설날·추석 연휴는 일요일과 겹칠 때만 대체공휴일 · 토요일 겹침은 대체 없음(예: 2026-09-26)
     · 임시공휴일 — 2023-10-02 · 2024-10-01(국군의 날) · 2025-01-27 · 2025-06-03(제21대 대통령선거, 궐위 선거로 임시공휴일 지정)
     · 2026-12-24 기준 2026년에 따로 지정된 임시공휴일은 없음 · 2028년 4-12 국회의원선거일은 달력자료의 예정일 */
var KR_HOLIDAYS = (function(){
  var src = {
    2022: ['01-01 신정','01-31 설날 연휴','02-01 설날','02-02 설날 연휴','03-01 삼일절','03-09 대통령선거일','05-05 어린이날','05-08 부처님오신날','06-01 지방선거일','06-06 현충일','08-15 광복절','09-09 추석 연휴','09-10 추석','09-11 추석 연휴','09-12 추석 대체공휴일','10-03 개천절','10-09 한글날','10-10 한글날 대체공휴일','12-25 성탄절'],
    2023: ['01-01 신정','01-21 설날 연휴','01-22 설날','01-23 설날 연휴','01-24 설날 대체공휴일','03-01 삼일절','05-05 어린이날','05-27 부처님오신날','05-29 부처님오신날 대체공휴일','06-06 현충일','08-15 광복절','09-28 추석 연휴','09-29 추석','09-30 추석 연휴','10-02 임시공휴일','10-03 개천절','10-09 한글날','12-25 성탄절'],
    2024: ['01-01 신정','02-09 설날 연휴','02-10 설날','02-11 설날 연휴','02-12 설날 대체공휴일','03-01 삼일절','04-10 국회의원선거일','05-05 어린이날','05-06 어린이날 대체공휴일','05-15 부처님오신날','06-06 현충일','08-15 광복절','09-16 추석 연휴','09-17 추석','09-18 추석 연휴','10-01 국군의 날 임시공휴일','10-03 개천절','10-09 한글날','12-25 성탄절'],
    2025: ['01-01 신정','01-27 임시공휴일','01-28 설날 연휴','01-29 설날','01-30 설날 연휴','03-01 삼일절','03-03 삼일절 대체공휴일','05-05 어린이날·부처님오신날','05-06 부처님오신날 대체공휴일','06-03 대통령선거일','06-06 현충일','08-15 광복절','10-03 개천절','10-05 추석 연휴','10-06 추석','10-07 추석 연휴','10-08 추석 대체공휴일','10-09 한글날','12-25 성탄절'],
    2026: ['01-01 신정','02-16 설날 연휴','02-17 설날','02-18 설날 연휴','03-01 삼일절','03-02 삼일절 대체공휴일','05-01 노동절','05-05 어린이날','05-24 부처님오신날','05-25 부처님오신날 대체공휴일','06-03 지방선거일','06-06 현충일','07-17 제헌절','08-15 광복절','08-17 광복절 대체공휴일','09-24 추석 연휴','09-25 추석','09-26 추석 연휴','10-03 개천절','10-05 개천절 대체공휴일','10-09 한글날','12-25 성탄절'],
    2027: ['01-01 신정','02-06 설날 연휴','02-07 설날','02-08 설날 연휴','02-09 설날 대체공휴일','03-01 삼일절','05-01 노동절','05-03 노동절 대체공휴일','05-05 어린이날','05-13 부처님오신날','06-06 현충일','07-17 제헌절','07-19 제헌절 대체공휴일','08-15 광복절','08-16 광복절 대체공휴일','09-14 추석 연휴','09-15 추석','09-16 추석 연휴','10-03 개천절','10-04 개천절 대체공휴일','10-09 한글날','10-11 한글날 대체공휴일','12-25 성탄절','12-27 성탄절 대체공휴일'],
    2028: ['01-01 신정','01-26 설날 연휴','01-27 설날','01-28 설날 연휴','03-01 삼일절','04-12 국회의원선거일','05-01 노동절','05-02 부처님오신날','05-05 어린이날','06-06 현충일','07-17 제헌절','08-15 광복절','10-02 추석 연휴','10-03 추석·개천절','10-04 추석 연휴','10-05 개천절·추석 대체공휴일','10-09 한글날','12-25 성탄절']
  };
  var map = {};
  Object.keys(src).forEach(function(y){
    src[y].forEach(function(item){
      var i = item.indexOf(' ');
      map[y+'-'+item.slice(0,i)] = item.slice(i+1);
    });
  });
  return map;
})();
/* 날짜(YYYY-MM-DD)의 공휴일 이름 — 공휴일이 아니면 '' */
function holidayName(ds){ return KR_HOLIDAYS[ds] || ''; }

/* ────────────────────────────── render: calendar ────────────────────────────── */
function renderCalendar(){
  var t=parseYmd(selected);
  if(!viewY){ viewY=t.getFullYear(); viewM=t.getMonth(); }
  $('calTitle').textContent = viewY+'년 '+(viewM+1)+'월';
  var first=new Date(viewY, viewM, 1);
  var startDow=first.getDay();
  var daysInMonth=new Date(viewY, viewM+1, 0).getDate();
  var prevDays=new Date(viewY, viewM, 0).getDate();
  var today=todayStr();
  var cells=[];
  for(var i=0;i<42;i++){
    var offset=i-startDow;
    var d, inMonth=true;
    if(offset<0){ d=new Date(viewY, viewM-1, prevDays+offset+1); inMonth=false; }
    else if(offset>=daysInMonth){ d=new Date(viewY, viewM+1, offset-daysInMonth+1); inMonth=false; }
    else { d=new Date(viewY, viewM, offset+1); }
    var ds=ymd(d);
    var dow=d.getDay();
    var cls='cal-cell';
    if(!inMonth) cls+=' out';
    var hol=holidayName(ds), rec=dayHasRecord(ds);
    if(dow===0) cls+=' sun';
    if(dow===6) cls+=' sat';
    if(hol) cls+=' hol';
    if(rec) cls+=' has';
    if(ds===today) cls+=' today';
    if(ds===selected) cls+=' sel';
    cells.push('<button class="'+cls+'" data-date="'+ds+'"'+(hol?' title="'+esc(hol)+'"':'')+' aria-label="'+esc(fmtFull(ds)+(hol?' · '+hol:'')+(rec?' · 기록 있음':''))+'"><span class="num">'+d.getDate()+'</span></button>');
  }
  $('calGrid').innerHTML=cells.join('');
  var collapsed=!!state.settings.calCollapsed;
  $('calCard').classList.toggle('collapsed', collapsed);
  $('calToggle').setAttribute('aria-label', collapsed?'달력 펼치기':'달력 접기');
  renderMiniCal();
}
/* 상단 초소형 달력(칸 22px) — 쓰기·보기 모두 같은 달(viewY·viewM)을 본다 */
function miniCalHTML(){
  var t=parseYmd(selected);
  if(!viewY){ viewY=t.getFullYear(); viewM=t.getMonth(); }
  var first=new Date(viewY, viewM, 1);
  var startDow=first.getDay();
  var daysInMonth=new Date(viewY, viewM+1, 0).getDate();
  var prevDays=new Date(viewY, viewM, 0).getDate();
  var today=todayStr();
  var cells=[];
  var dows=['일','월','화','수','목','금','토'];
  var head='<div class="mc-head">'
    /* #85 연도 이동 — 월 이동 ‹ › 바깥쪽에 « » */
    +'<button class="mc-nav mc-year" type="button" data-mc="-12" aria-label="1년 전">«</button>'
    +'<button class="mc-nav" type="button" data-mc="-1" aria-label="지난달">‹</button>'
    +'<b>'+(viewY+'.')+pad2(viewM+1)+'</b>'
    +'<button class="mc-nav" type="button" data-mc="1" aria-label="다음달">›</button>'
    +'<button class="mc-nav mc-year" type="button" data-mc="12" aria-label="1년 후">»</button>'
  +'</div><div class="mc-dow" aria-hidden="true">'+dows.map(function(x){ return '<span>'+x+'</span>'; }).join('')+'</div>';
  for(var i=0;i<Math.ceil((startDow+daysInMonth)/7)*7;i++){
    var offset=i-startDow, d, inMonth=true;
    if(offset<0){ d=new Date(viewY, viewM-1, prevDays+offset+1); inMonth=false; }
    else if(offset>=daysInMonth){ d=new Date(viewY, viewM+1, offset-daysInMonth+1); inMonth=false; }
    else d=new Date(viewY, viewM, offset+1);
    var ds=ymd(d), dow=d.getDay(), cls='mc-c';
    var hol=holidayName(ds), rec=dayHasRecord(ds);
    if(!inMonth) cls+=' out';
    if(dow===0) cls+=' sun';
    if(dow===6) cls+=' sat';
    if(hol) cls+=' hol';
    if(rec) cls+=' has';
    if(ds===today) cls+=' today';
    if(ds===selected) cls+=' sel';
    cells.push('<button class="'+cls+'" type="button" data-mcdate="'+ds+'"'+(hol?' title="'+esc(hol)+'"':'')+' aria-label="'+esc(fmtFull(ds)+(hol?' · '+hol:'')+(rec?' · 기록 있음':''))+'">'+d.getDate()+'</button>');
  }
  return head+'<div class="mc-grid">'+cells.join('')+'</div>';
}
function renderMiniCal(){
  var v=$('vtCal'); if(v) v.innerHTML=miniCalHTML();
  var w=$('wtCal'); if(w) w.innerHTML=miniCalHTML();
  renderPcSide();
}
/* #61 PC 사이드바 — 미니 달력 · Today 요약 · 날짜 이동 · 단축키 안내 */
function setHTMLIfChanged(el, html){
  if(!el) return;
  if(el.__h===html) return;
  el.__h=html;
  el.innerHTML=html;
}
function pcSideDatebarHTML(){
  var draft=(current && current.isDraft)? '<span class="badge">임시저장본</span>' : '';
  var st=dayStarred(selected);
  var hnm=holidayName(selected);   /* #199 PC 사이드바 날짜 이동 바 — 공휴일이면 날짜 빨강 + hover 이름 */
  return '<button class="wt-today" type="button" data-pctoday>오늘로</button>'
    +'<button class="dnav" type="button" data-pcprev aria-label="전날">‹</button>'
    +'<span class="pcs-dt"><b'+(hnm?' class="hol-b" title="'+esc(hnm)+'"':'')+'>'+fmtMD(selected)+'</b><span class="wd">('+DOW[parseYmd(selected).getDay()]+')</span></span>'
    +'<button class="dnav" type="button" data-pcnext aria-label="다음날">›</button>'
    +'<button class="dnav pcs-star'+(st?' on':'')+'" type="button" data-pcstar aria-pressed="'+(st?'true':'false')+'" aria-label="이 날 하이라이트" title="⭐ 이 날 하이라이트">⭐</button>'
    +draft;
}
/* #72·#144 보기 모드의 검색·기간·복사/PDF·영역 필터를 PC 사이드바로 옮겼다 되돌린다 */
function syncReadToolsPlacement(){
  var host=$('pcReadTools');
  var home=$('rvTools');
  var vr=$('vtTools'), vc=$('vtCats');
  var acts=document.querySelector('.vt-acts');   /* #183 복사·PDF — 모바일은 #rvTools 맨 아래, PC 는 사이드바 */
  if(!host || !home || !vr || !vc) return;
  var pc=false;
  try{ pc=window.matchMedia('(min-width:960px)').matches; }catch(e){}
  var put=(pc && activeTab==='read');
  if(put){
    if(vr.parentNode!==host){ host.appendChild(vr); host.appendChild(vc); }
    else if(vc.parentNode!==host){ host.appendChild(vc); }
    if(acts && (acts.parentNode!==host || host.lastElementChild!==acts)) host.appendChild(acts);
    host.hidden=false;
  } else {
    if(vr.parentNode!==home){ home.appendChild(vr); home.appendChild(vc); }
    else if(vc.parentNode!==home){ home.appendChild(vc); }
    if(acts && (acts.parentNode!==home || home.lastElementChild!==acts)) home.appendChild(acts);
    host.hidden=true;
  }
  /* #144 보기에도 `이 날 요약`이 필요하다 — PC 에서는 사이드바가 달력·날짜·요약·검색을 모두 맡는다 */
  var mini=$('pcsToday');
  if(mini) mini.hidden=false;
}
function renderPcSide(){
  if(!$('pcSide')) return;
  var isWrite=(activeTab==='write');
  var secs=isWrite? (current? current.sections : {}) : readMiniSections();
  setHTMLIfChanged($('pcsCal'), miniCalHTML());
  setHTMLIfChanged($('pcsDatebar'), pcSideDatebarHTML());
  setHTMLIfChanged($('pcsMini'), miniTodayHTML(secs));
  syncVtFold();
}

/* ────────────────────────────── render: write ────────────────────────────── */
function secNameHTML(c){
  var base=esc(c.name);
  if(isEnglish(c) && !/^영어/.test(c.name)) return '<span class="pre">영어 › </span>'+base;
  return base;
}
function timeRowHTML(c, m){
  var h=Math.floor(m/60), mm=m%60;
  /* 누를 때마다 지금 적힌 시간에 더해지는 버튼 (+5m +15m +30m +1h) */
  var presets=[5,15,30,60];
  var chips=presets.map(function(v){
    return '<button class="chip add" data-act="addtime" data-add="'+v+'" aria-label="'+(v===60?'1시간':v+'분')+' 더하기">+'+(v===60?'1h':v+'m')+'</button>';
  }).join('');
  chips+='<button class="chip clear'+(m===0?' on':'')+'" data-act="preset" data-min="0">안함</button>';
  return '<div class="time-row">'
    +'<div class="time-in">'
    +'<input class="tin" type="number" inputmode="numeric" min="0" max="99" step="1" value="'+(h||'')+'" placeholder="0" data-field="h" aria-label="시간">'
    +'<span>시간</span>'
    +'<input class="tin" type="number" inputmode="numeric" min="0" max="59" step="1" value="'+(mm||'')+'" placeholder="0" data-field="m" aria-label="분">'
    +'<span>분</span>'
    +'</div>'
    +'<div class="chips">'+chips+'</div>'
    +'</div>';
}
function photoAlt(id, n){
  var ref=state.photoRefs[id];
  if(ref && ref.title){
    var pre=(ref.kind==='youtube')? '유튜브 — ' : (ref.kind==='poster'? '포스터 — ' : '책 표지 — ');
    return pre+ref.title;
  }
  return '사진 '+n;
}
function isBookPhoto(id){
  var ref=state.photoRefs[id];
  return !!(ref && ref.storage==='url');
}
/* 책 표지·영화 포스터·유튜브 썸네일은 작은 썸네일로, 직접 올린 사진은 크게 */
var THUMB_KINDS={cover:1, book:1, poster:1, youtube:1};
function isThumbPhoto(id){
  var ref=state.photoRefs[id];
  if(!ref) return false;
  return ref.thumb===true || !!(ref.kind && THUMB_KINDS[ref.kind]);
}
function refThumbFields(r){
  var o={};
  if(!r || typeof r!=='object') return o;
  if(r.thumb===true) o.thumb=true;
  if(r.kind && THUMB_KINDS[r.kind]) o.kind=r.kind;
  /* 영상 목록·최근 목록에서 이름을 보여 주려고 함께 보관한다 */
  if(typeof r.title==='string' && r.title) o.title=String(r.title).slice(0,120);
  if(typeof r.channel==='string' && r.channel) o.channel=String(r.channel).slice(0,80);
  /* #63 모서리로 조절한 가로 비율(0.3~1) — 백업·클라우드·동기화에 함께 실린다 */
  var w=normPhotoW(r.w);
  if(w) o.w=w;
  /* #107 사진 가로세로 비율(w/h) — 자동 콜라주 배치를 다른 기기에서도 같게 그린다 */
  var ar=normPhotoAR(r.ar);
  if(ar) o.ar=ar;
  return o;
}
/* #63 본문 사진 가로 비율 — 기본 100%, 최소 30% */
var PHOTO_W_MIN=0.3, PHOTO_W_MAX=1;
function normPhotoW(v){
  var w=Number(v);
  if(!isFinite(w) || w<=0) return 0;
  w=Math.max(PHOTO_W_MIN, Math.min(PHOTO_W_MAX, Math.round(w*100)/100));
  return (w>=0.995)? 0 : w;   /* 100%는 값 없음(=기본)과 같게 둔다 */
}
function photoW(id){
  var r=state.photoRefs? state.photoRefs[id] : null;
  return (r && normPhotoW(r.w)) || 1;
}
/* 비율이 100%가 아니면 칩·그림에 --pw 를 달아 준다 */
function photoWAttr(id){
  var w=photoW(id);
  return (w<0.995)? ' data-pw="'+w.toFixed(2)+'" style="--pw:'+w.toFixed(2)+'"' : '';
}
/* 본문 속 사진 위치 표시: [[사진3]] — sec.p 의 3번째 사진 */
var PHOTO_MARK_RE=/\[\[\s*사진\s*(\d{1,2})\s*\]\]/g;
function photoMark(n){ return '[[사진'+n+']]'; }
function stripPhotoMarks(t){ return String(t||'').replace(/\[\[\s*사진\s*\d{1,2}\s*\]\]/g,''); }
function markIndexes(t){
  var src=String(t||''), re=new RegExp(PHOTO_MARK_RE.source,'g'), m, out=[];
  while((m=re.exec(src))!==null){ out.push(+m[1]); if(!m[0].length) re.lastIndex++; }
  return out;
}
function hasPhotoMark(t,n){ return markIndexes(t).indexOf(n)>=0; }
/* #99 글 속에 이어 붙은 큰 사진(사이에 공백·줄바꿈만) 묶음 중 가장 긴 길이.
   쓰기 화면에서 '사진 배치' 바를 띄울지 판단한다. */
function bigPhotoRunMax(txt, all){
  var src=String(txt||''), re=new RegExp(PHOTO_MARK_RE.source,'g'), m, run=0, best=0, prevEnd=-1;
  while((m=re.exec(src))!==null){
    if(!m[0].length){ re.lastIndex++; continue; }
    var pid=(all||[])[(+m[1])-1];
    var big=!!pid && PhotoCache.has(pid) && !isThumbPhoto(pid);
    var gap=(prevEnd>=0)? src.slice(prevEnd, m.index) : '';
    if(big && run>0 && /^\s*$/.test(gap)) run++;
    else run = big? 1 : 0;
    if(run>best) best=run;
    prevEnd=m.index+m[0].length;
  }
  return best;
}
/* #42 본문 안에 이미 보이는 사진은 아래 카드를 숨긴다 (글 밖에 남은 사진만 카드로) */
function unplacedPhotoIds(sec){
  var all=(sec? sec.p : [])||[];
  var txt=String((sec&&sec.t)||'');
  return all.filter(function(id){
    if(!PhotoCache.has(id)) return false;
    return !hasPhotoMark(txt, all.indexOf(id)+1);
  });
}
/* #100 쓰기 화면 사진 카드도 그리드로 — 2장 이상이고 '크게'(1열)가 아닐 때 */
function photoCardsGridOn(sec){
  if(!sec || isBigLayout(sec)) return false;
  var big=unplacedPhotoIds(sec).filter(function(id){ return !isThumbPhoto(id); });
  return big.length>=2;
}
/* ── #134 여러 장 사진 — 정사각 칸에 맞춰 자르지 않고, 원본 비율 그대로 2열에
   짧은 칸부터 차곡차곡 쌓는다(pinterest 식). 사진이 늘거나 줄거나 회전해도
   다시 그릴 때마다 이 함수가 배치를 잡는다. ── */
function pmItemAR(el){
  var ar=0;
  var id=el && el.getAttribute? (el.getAttribute('data-pid')||'') : '';
  if(id) ar=photoAROf(id);
  if(!ar && el && el.getAttribute){
    var a=Number(el.getAttribute('data-ar'));
    if(a>0) ar=a;
  }
  if(!ar){
    var img=el && el.querySelector? el.querySelector('img') : null;
    if(img && img.naturalWidth && img.naturalHeight) ar=img.naturalWidth/img.naturalHeight;
  }
  return ar>0? Math.max(0.2, Math.min(5, ar)) : 1;
}
function pmFlatten(box){
  var cols=Array.prototype.slice.call(box.querySelectorAll(':scope > .pm-col'));
  cols.forEach(function(c){
    while(c.firstChild) box.insertBefore(c.firstChild, c);
    c.remove();
  });
  return Array.prototype.slice.call(box.children);
}
function pmIsItem(el){
  if(!el || el.nodeType!==1) return false;
  if(el.classList.contains('pm-col')) return false;
  if(el.classList.contains('pseq') || el.classList.contains('pl-bar') || el.classList.contains('thumb-card')) return false;
  return !!(el.matches('.pcard.gc') || el.matches('button') || el.classList.contains('txt-photo'));
}
function pmLayout(box){
  if(!box) return;
  pmFlatten(box);
  var items=Array.prototype.slice.call(box.children).filter(pmIsItem);
  if(items.length<2){ box.classList.remove('pm-grid'); return; }
  if(box.querySelector('.thumb-card')){ box.classList.remove('pm-grid'); return; }   /* 썸네일 카드와 섞으면 예전 배치 그대로 */
  var lay=box.getAttribute('data-lay')||'';
  var first=null;
  if(lay==='1+2' && items.length>=2) first=items.shift();
  var c1=document.createElement('div'), c2=document.createElement('div');
  c1.className='pm-col'; c2.className='pm-col';
  var h1=0, h2=0;
  items.forEach(function(it){
    var h=1/pmItemAR(it)+0.08;   /* 칸 높이를 비율로 어림잡아 짧은 칸부터 넣는다 */
    if(h1<=h2){ c1.appendChild(it); h1+=h; } else { c2.appendChild(it); h2+=h; }
  });
  if(first){
    var full=document.createElement('div');
    full.className='pm-full'; full.appendChild(first);
    box.appendChild(full);
  }
  box.appendChild(c1); box.appendChild(c2);
  box.classList.add('pm-grid');
  /* 비율을 몾라 1로 잡았던 사진이 로드되면 한 번만 다시 배치(무한 반복 없이) */
  Array.prototype.forEach.call(box.querySelectorAll('img'), function(img){
    if(img.__pmBound) return;
    img.__pmBound=true;
    if(img.complete && img.naturalWidth) return;
    img.addEventListener('load', function(){ if(box.isConnected) pmLayout(box); });
  });
}
function pmLayoutAll(root){
  if(!root) return;
  var boxes=root.querySelectorAll('.photo-grid.pgg, .photos.pgg');
  Array.prototype.forEach.call(boxes, pmLayout);
}
function photosEditHTML(sec, cid){
  var all=(sec.p||[]).slice();
  var txt=String(sec.t||'');
  var pids=unplacedPhotoIds(sec);
  /* #99 글 속에 이어 붙인 큰 사진 2장 이상도 글 아래 사진과 똑같이 다룬다 */
  var inlineRun=bigPhotoRunMax(txt, all);
  var needBar=(inlineRun>=2 || pids.length>=2);
  /* 글 속 사진만 있으면 카드가 없으므로 배치 바는 편집창 위(photosTopBarHTML)에 둔다 */
  if(!pids.length) return '';
  /* #100·#107 그리드 모드 — 사진 비율에 맞춘 6칸 그리드(자동·2열·1+2) */
  var gc=photoCardsGridOn(sec);
  var bigIds=pids.filter(function(id){ return !isThumbPhoto(id); });
  var spans=gc? photoSpans(bigIds, secLayout(sec)) : [];
  var bi=0;
  var cards=pids.map(function(id,i){
    var n=all.indexOf(id)+1;
    var used=hasPhotoMark(txt,n);
    var ref=state.photoRefs[id]||{};
    var yt=(ref.kind==='youtube');
    var thumb=isThumbPhoto(id);
    var span=(gc && !thumb)? (spans[bi++]||0) : 0;
    var isVideo=(ref.kind==='poster'||ref.kind==='youtube');
    var vTitle=isVideo? String(ref.title||'').trim() : '';
    var titleBtn=isVideo
      ? '<button class="pmark ptitle" type="button" data-act="edittitle" data-pid="'+id+'" aria-label="영상 제목 고치기">🏷 '
          +(vTitle? esc(vTitle.length>34? vTitle.slice(0,34)+'…' : vTitle) : '영상 제목 넣기')+'</button>'
      : '';
    var viewBtn='<button class="pimg" type="button" data-act="viewphoto" data-pids="'+esc(pids.join(','))+'" data-idx="'+i+'" aria-label="'+esc(photoAlt(id,n))+' 크게 보기">'+photoImgHTML(id, photoAlt(id,n))+'</button>';
    /* 그리드 칸은 사진이 주인공 — 조작은 칸 위/아래에 아이콘으로만 남긴다 */
    if(span){
      return '<div class="pcard gc" data-pid="'+id+'" data-span="'+span+'">'
        +viewBtn
        +'<button class="del" data-act="delphoto" data-pid="'+id+'" aria-label="사진 삭제">✕</button>'
        +'<div class="pbar"><span class="pn">'+n+'</span>'
          +'<button class="pmark" type="button" data-act="markphoto" data-n="'+n+'" aria-label="사진 '+n+'을 글 커서 위치에 넣기" title="글 커서 위치에 넣기">📍</button>'
          +'<button class="pmark" type="button" data-act="cropphoto" data-pid="'+id+'" aria-label="사진 '+n+' 자르기" title="필요한 부분만 네모로 잘라내기">✂</button>'
          +'<button class="prot" type="button" data-act="rotphoto" data-pid="'+id+'" aria-label="사진 '+n+' 90도 회전" title="90도씩 시계 반대 방향으로 돌리기">↺</button>'
        +'</div>'
      +'</div>';
    }
    var rotBtn='<button class="prot" type="button" data-act="rotphoto" data-pid="'+id+'" aria-label="사진 '+n+' 90도 회전" title="90도씩 시계 반대 방향으로 돌리기">↺ 회전</button>';
    var rotOv='<button class="prot ov" type="button" data-act="rotphoto" data-pid="'+id+'" aria-label="사진 '+n+' 90도 회전" title="90도씩 시계 반대 방향으로 돌리기">↺ 회전</button>';
    return '<div class="pcard'+(thumb?' thumb-card':'')+(yt?' yt-card':'')+'" data-pid="'+id+'">'
      +viewBtn
      +'<button class="del" data-act="delphoto" data-pid="'+id+'" aria-label="사진 삭제">✕</button>'
      +(thumb? '' : rotOv)
      +'<div class="pbar"><span class="pn">사진 '+n+'</span>'
        +(thumb? rotBtn : '')
        +(used? '<span class="pused">글 속 '+n+(thumb? '':'번 자리에 있음')+'<button class="punmark" type="button" data-act="unmarkphoto" data-n="'+n+'" aria-label="사진 '+n+'을 글에서 빼기" title="글에서 빼기">✕</button></span>' : '')
        +'<button class="pmark" type="button" data-act="markphoto" data-n="'+n+'" aria-label="사진 '+n+'을 글 커서 위치에 넣기">📍 '+(thumb? '넣기':'글 커서 위치에 넣기')+'</button>'
        +(thumb? '' : '<button class="pmark" type="button" data-act="cropphoto" data-pid="'+id+'" aria-label="사진 '+n+' 자르기" title="필요한 부분만 네모로 잘라내기">✂ 자르기</button>')
        +(titleBtn||'')
      +'</div>'
    +'</div>';
  }).join('');
  /* #93 사진이 2장 이상이면 카드 위에 배치 바(자동·2열·1+2·크게 · 📌) */
  var bar=needBar? '<div class="pl-bar">'+writePgBarHTML(sec, cid)+'</div>'+photoSeqHTML(sec, cid) : '';
  return bar+cards;
}
/* #99 글 속에 이어 붙인 사진 2장 이상이면 편집창 위에 배치 바 — 사진 카드가 없어도 바로 보이게 */
function photosTopBarHTML(sec, cid){
  var all=(sec.p||[]).slice(), txt=String(sec.t||'');
  if(bigPhotoRunMax(txt, all)<2) return '';
  for(var i=0;i<all.length;i++){
    var id=all[i];
    if(!PhotoCache.has(id)) continue;
    if(!hasPhotoMark(txt, i+1)) return '';   /* 아래 카드가 있으면 그 카드 위 바가 맡는다 */
  }
  return '<div class="photos"><div class="pl-bar">'+writePgBarHTML(sec, cid)+'</div>'+photoSeqHTML(sec, cid)+'</div>';
}
/* #107 순서 바꾸기 — 순서 모드에서 사진을 두 번 눌러 자리를 바꾸는 줄 */
var swapOpen={}, swapPick={};
function photoSeqHTML(sec, cid){
  if(!cid || !swapOpen[cid]) return '';
  var p=(sec.p||[]), big=[];
  p.forEach(function(id, i){ if(!isThumbPhoto(id) && PhotoCache.has(id)) big.push({id:id, i:i}); });
  if(big.length<2) return '';
  var pick=(swapPick[cid]==null)? null : swapPick[cid];
  return '<div class="pseq" data-noswipe="1">'
    +'<span class="psq-lab">'+(pick==null? '순서 · 사진 두 장을 차례로 눌러요' : '순서 · '+(pick+1)+'번 자리와 바꿀 사진을 눌러요')+'</span>'
    +big.map(function(b){
      var on=(pick===b.i);
      return '<button type="button" class="psq'+(on?' on':'')+'" data-act="swapsel" data-idx="'+b.i+'" aria-label="사진 '+(b.i+1)+'번 자리" aria-pressed="'+(on?'true':'false')+'">'
        +'<span class="psq-n">'+(b.i+1)+'</span>'+photoImgHTML(b.id, '사진 '+(b.i+1))+'</button>';
    }).join('')
    +'<button type="button" class="psq-done" data-act="swapdone" aria-label="순서 바꾸기 끝내기">✓ 끝</button>'
  +'</div>';
}
/* #107 사진 순서 바꾸기 — sec.p 두 자리를 맞바꾼다(글 속 [[사진N]] 은 번호 그대로라 함께 따라온다) */
function swapPhotos(cid, i, j){
  var sec=ensureSec(cid); if(!sec) return;
  var p=sec.p||[];
  if(i===j || i<0 || j<0 || i>=p.length || j>=p.length) return;
  var t=p[i]; p[i]=p[j]; p[j]=t;
  delete swapPick[cid];
  markEdited();
  renderSectionsKeepY();
  toast('사진 '+(i+1)+'번과 '+(j+1)+'번 자리를 바꿨어요', 1600);
}
function renderSectionsKeepY(){
  var y=window.scrollY||0;
  renderSections();
  try{ window.scrollTo(0,y); }catch(e){}
}
/* #93 쓰기 화면에서 그 영역의 사진 배치를 바꾼다 */
function setSectionPg(cid, mode){
  var sec=ensureSec(cid);
  if(!sec) return;
  var lay=layoutFromMode(mode);
  sec.pla=lay;
  markEdited();
  renderSectionsKeepY();
  toast(lay==='auto'? '사진 비율에 맞춰 자동으로 배치했어요'
    : (lay==='big'? '사진을 1열 큰 사진으로 보여 줄게요'
    : (lay==='1+2'? '첫 장은 크게, 나머지는 두 장씩 놓을게요' : '사진을 두 장씩 나란히 놓을게요')), 1800);
}
function setSectionPin(cid, on){
  var sec=ensureSec(cid);
  if(!sec) return;
  if(on){ sec.pgp=1; }
  else delete sec.pgp;
  markEdited();
  renderSectionsKeepY();
  toast(on? '📌 사진 배치를 고정했어요 — PDF·인쇄에서도 그대로 나와요' : '📌 사진 배치 고정을 풀었어요', 2200);
}
/* 보기 화면에서 그 날 기록의 사진 배치를 바꾼다 */
function setSectionPgDate(ds, cid, mode){
  if(!cid) return;
  var day=(/^\d{4}-\d{2}-\d{2}$/.test(String(ds||'')))? ds : selected;
  var ent=state.entries[day];
  var sec=ent && ent.sections? ent.sections[cid] : null;
  if(!sec) return;
  var lay=layoutFromMode(mode);
  function apply(o){
    if(!o) return;
    o.pla=lay;
  }
  apply(sec);
  ent.savedAt=Date.now();
  if(current && current.date===day && current.sections[cid]) apply(current.sections[cid]);
  if(state.drafts[day] && state.drafts[day].sections && state.drafts[day].sections[cid]) apply(state.drafts[day].sections[cid]);
  saveNow(); Cloud.pushEntry(day);
  var y=window.scrollY||0;
  try{ renderRead(); }catch(e){}
  try{ window.scrollTo(0,y); }catch(e){}
}
function secButtonSet(c){
  var id=c? c.id:'', nm=normKey(catBase(c));
  var set={book:false, poster:false, youtube:false};
  if(id==='c_fl' || nm==='흘려듣기'){ set.poster=true; set.youtube=true; }
  else if(id==='c_eng' || nm==='영어책읽기' || id==='c_kr' || nm==='한글책읽기'){ set.book=true; }
  else if(id==='c_mind' || nm.indexOf('정신건강')>=0){ set.youtube=true; }
  return set;
}
function secActionsHTML(c){
  var s=secButtonSet(c), out='';
  if(s.poster) out+='<button class="photo-btn book-btn" data-act="poster" aria-label="영화·시리즈 포스터 검색" title="영화·시리즈 포스터 검색">🎬 포스터</button>';
  if(s.book) out+='<button class="photo-btn book-btn" data-act="book" aria-label="책 표지 검색" title="책 표지 검색">📚 책 표지</button>';
  if(s.youtube) out+='<button class="photo-btn book-btn yt-btn" data-act="youtube" aria-label="유튜브 링크로 썸네일 넣기" title="유튜브 링크로 썸네일 넣기">▶️ 유튜브</button>';
  out+='<button class="photo-btn" data-act="photo">📷 사진</button>';
  return out;
}
/* #105 색 동그라미 — 앞의 3개(빨·파·초)는 늘 보이고, 나머지는 `+` 로 펼친다 */
function fmtDotHTML(f, memo){
  if(memo) return '<button class="fdot" type="button" data-mfmt="c" data-mcolor="'+f.hex+'" style="--c:'+f.hex+'" aria-label="'+f.name+' 글자색" title="'+f.name+'"></button>';
  return '<button class="fdot" type="button" data-act="fmt" data-fmt="c" data-color="'+f.hex+'" style="--c:'+f.hex+'" aria-label="'+f.name+' 글자색" title="'+f.name+'"></button>';
}
function fmtBaseDotHTML(memo){
  if(memo) return '<button class="fdot base" type="button" data-mfmt="c0" aria-label="기본 글자색" title="기본 글자색"></button>';
  return '<button class="fdot base" type="button" data-act="fmt" data-fmt="c0" aria-label="기본 글자색" title="기본 글자색"></button>';
}
/* #122 서식 줄 재구성 — Aa 안에 묶여 있던 작은 글씨·줄간격을 1탭 토글로 꺼내고,
   색 동그라미들은 색상 버튼 하나로 합쳐 누르면 플로팅 팝오버로 펼친다. */
function fmtTogButtonHTML(kind, memo){
  var isS=(kind==='s');
  var attr=memo? ' data-mfmt="'+kind+'"' : ' data-act="fmt" data-fmt="'+kind+'"';
  var name=isS? '작은 글씨' : '줄간격 좁게';
  return '<button class="fmt tog '+(isS?'sm':'lh')+'" type="button"'+attr+' aria-pressed="false" aria-label="'+name+'" title="'+name+'">'+(isS? 'A⁻' : '↕')+'</button>';
}
function fmtColorButtonHTML(memo){
  return memo
    ? '<button class="fmt color" type="button" data-mcolorbtn="1" aria-label="글자색" title="글자색">🎨</button>'
    : '<button class="fmt color" type="button" data-act="color" aria-label="글자색" title="글자색">🎨</button>';
}
function fmtCalloutButtonHTML(){
  return '<button class="fmt callout" type="button" data-act="callout" aria-label="네모칸(포스트잇) 넣기" title="네모칸(포스트잇) 넣기">▭</button>';
}
/* Aa 패널의 두 토글(작은 글씨·줄간격 좁게)이 지금 커서·선택에 켜져 있는지 보여 준다 */
function fmtAlignButtonHTML(dir, name){
  return '<button class="fmt al" type="button" data-act="fmt" data-fmt="al:'+dir+'" aria-label="'+name+'" title="'+name+'" aria-pressed="false">'
    +'<span class="alic '+dir+'" aria-hidden="true"><i></i><i></i><i></i></span></button>';
}
function syncAaChips(ed, row){
  if(!ed || !row) return;
  Array.prototype.forEach.call(row.querySelectorAll('.fmt.tog,.fmt.al,.fmt.i,.fmt.d'), function(b){
    var k=b.getAttribute('data-fmt')||b.getAttribute('data-mfmt')||'';
    var cls=(k==='s')? 'fs' : (k==='h')? 'lht-e' : (k==='i')? 'it' : (k==='d')? 'stk' :
            (k==='al:c')? 'al-c' : (k==='al:r')? 'al-r' : '';
    if(!cls) return;
    var on=richClassOnSel(ed, cls);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on? 'true':'false');
  });
}
/* 색상 팝오버 — 카드 밖(화면 고정)에 떠서 PC에서도 줄바꿈되지 않는다 */
var colorPopEl=null;
function closeColorPop(){
  if(!colorPopEl) return;
  try{ colorPopEl.remove(); }catch(e){}
  colorPopEl=null;
  document.removeEventListener('pointerdown', colorPopOutside, true);
  document.removeEventListener('keydown', colorPopKey, true);
}
function colorPopOutside(e){
  if(colorPopEl && !colorPopEl.contains(e.target)) closeColorPop();
}
function colorPopKey(e){ if(e.key==='Escape') closeColorPop(); }
function openColorPop(btn, memo){
  if(!btn) return;
  if(colorPopEl && colorPopEl.__for===btn){ closeColorPop(); return; }
  closeColorPop();
  var pop=document.createElement('div');
  pop.className='cpop';
  pop.__for=btn;
  pop.__memo=!!memo;
  var html='<span class="cpop-lab">글자색</span>'
    +'<button class="fdot base" type="button" data-cpop="c0" aria-label="기본 글자색" title="기본 글자색"></button>';
  FMT_COLORS.forEach(function(f){
    html+='<button class="fdot" type="button" data-cpop="'+f.hex+'" style="--c:'+f.hex+'" aria-label="'+f.name+'" title="'+f.name+'"></button>';
  });
  pop.innerHTML=html;
  document.body.appendChild(pop);
  var r=btn.getBoundingClientRect(), w=pop.offsetWidth, h=pop.offsetHeight;
  var vw=window.innerWidth||document.documentElement.clientWidth;
  var vh=window.innerHeight||document.documentElement.clientHeight;
  var left=Math.min(Math.max(6, r.right-w), Math.max(6, vw-w-6));
  var top=r.bottom+6;
  if(top+h>vh-6) top=Math.max(6, r.top-h-6);
  pop.style.left=Math.round(left)+'px';
  pop.style.top=Math.round(top)+'px';
  colorPopEl=pop;
  pop.addEventListener('pointerdown', function(e){ e.preventDefault(); e.stopPropagation(); }, true);
  pop.addEventListener('click', function(e){
    var d=e.target.closest? e.target.closest('[data-cpop]') : null;
    if(!d) return;
    e.preventDefault(); e.stopPropagation();
    var v=d.getAttribute('data-cpop')||'c0';
    var memo2=!!pop.__memo, anchor=pop.__for;
    closeColorPop();
    applyColorChoice(memo2, v, anchor);
  });
  setTimeout(function(){
    document.addEventListener('pointerdown', colorPopOutside, true);
    document.addEventListener('keydown', colorPopKey, true);
  }, 0);
}
function applyColorChoice(memo, v, anchor){
  var kind=(v==='c0')? 'c0' : 'c';
  var hex=(v==='c0')? '' : v;
  if(memo){
    var ed=document.querySelector('#memoBodyIn');
    if(!ed || !memoDraft) return;
    richApplyFmt(ed, kind, hex);
    try{ memoAfterEdit(ed); }catch(e){}
    return;
  }
  var art=anchor && anchor.closest? anchor.closest('[data-cat]') : null;
  var ed2=art? art.querySelector('.sec-text') : null;
  if(!ed2) return;
  try{ ed2.focus({preventScroll:true}); }catch(e){}
  richApplyFmt(ed2, kind, hex);
  syncSectionText(ed2);
  syncAaChips(ed2, art.querySelector('.fmt-row'));
}
function fmtRowHTML(c){
  var tplN=tplItems(c.id).length;
  return '<div class="fmt-row">'
    +'<button class="fmt routine" type="button" data-act="routine" aria-label="단골 루틴 넣기" title="짧게 누르면 바로 넣기 · 길게 누르면 편집">🧾 루틴</button>'
    +'<button class="fmt tpl'+(tplN?' has':'')+'" type="button" data-act="template" aria-label="영역 양식" title="짧게 누르면 바로 넣기 · 길게 누르면 설정">📋 양식</button>'
    /* #151 서식 버튼 세 묶음 — 글씨 크기 · 글씨 색 · 글씨 모양 */
    +'<span class="fsep" aria-hidden="true"></span>'
    +'<span class="fgrp" role="group" aria-label="글씨 크기">'
      +'<button class="fmt sz" type="button" data-act="fmt" data-fmt="z-" aria-label="글씨 작게" title="글씨 작게">A−</button>'
      +'<button class="fmt sz" type="button" data-act="fmt" data-fmt="z+" aria-label="글씨 크게" title="글씨 크게">A+</button>'
    +'</span>'
    +'<span class="fsep" aria-hidden="true"></span>'
    +'<span class="fgrp" role="group" aria-label="글씨 색">'+fmtColorButtonHTML(false)+'</span>'
    +'<span class="fsep" aria-hidden="true"></span>'
    +'<span class="fgrp" role="group" aria-label="글씨 모양">'
      +'<button class="fmt b" type="button" data-act="fmt" data-fmt="b" aria-label="굵게" title="굵게">B</button>'
      +'<button class="fmt i" type="button" data-act="fmt" data-fmt="i" aria-label="기울임" title="기울임">I</button>'
      +'<button class="fmt u" type="button" data-act="fmt" data-fmt="u" aria-label="밑줄" title="밑줄">U</button>'
      +'<button class="fmt d" type="button" data-act="fmt" data-fmt="d" aria-label="취소선" title="취소선">S</button>'
      +fmtAlignButtonHTML('l','왼쪽 정렬')
      +fmtAlignButtonHTML('c','가운데 정렬')
      +fmtAlignButtonHTML('r','오른쪽 정렬')
    +'</span>'
    +'<span class="fsep" aria-hidden="true"></span>'
    +'<span class="fgrp" role="group" aria-label="그 밖의 서식">'
      +fmtTogButtonHTML('s', false)
      +fmtTogButtonHTML('h', false)
      +fmtCalloutButtonHTML()
    +'</span>'
  +'</div>';
}
function sectionHTML(c){
  var sec=current.sections[c.id] || {m:0,t:'',p:[]};
  var m=Math.max(0, Math.round(Number(sec.m)||0));
  var filled=hasContent(sec);
  var slim=SEC_ALWAYS_OPEN? false : !filled;
  var open=slim && !!slimOpen[(current?current.date:'')+'|'+c.id];
  var ph='<'+catBase(c)+'> 내용을 입력해 주세요.';
  return '<article class="sec'+(filled?' is-filled':'')+(slim? ' slim':'')+(open? ' open':'')+'" data-cat="'+c.id+'">'
    +'<div class="sec-head'+(isEnglish(c)?'':' other')+'">'
      +'<i class="gd" aria-hidden="true"></i>'
      +'<div class="sec-name">'+secNameHTML(c)+'</div>'
      +secActionsHTML(c)
      +secStarBtnHTML(c, current? current.date : selected)
    +'</div>'
    +'<div class="sec-body">'
      +(c.timer? timeRowHTML(c,m) : '')
      +fmtRowHTML(c)
      +photosTopBarHTML(sec, c.id)
      +'<div class="sec-scroll">'
        +'<div class="sec-text rich'+(String(sec.t||'').trim()? '':' is-empty')+'" data-field="t" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="false" data-ph="'+esc(ph)+'" aria-label="'+esc(catBase(c)+' 내용')+'">'+richHTML(sec.t, sec.p, {layout:secLayout(sec), phzoom:true})+'</div>'
        +'<div class="photos'+(photoCardsGridOn(sec)?' pgg':'')+'" data-lay="'+esc(secLayout(sec))+'">'+photosEditHTML(sec, c.id)+'</div>'
      +'</div>'
    +'</div>'
  +'</article>';
}
/* #32 기본 5줄(약 135px) · 최대 10줄(약 253px)까지만 늘고 그 이상은 안에서 스크롤 */
var SEC_TEXT_MIN=135, SEC_TEXT_MAX=253;
function autoGrow(ta){
  if(!ta) return;
  var y=window.scrollY||0;
  var ce=!!ta.isContentEditable;   /* #40 편집창은 글 길이만큼 늘고, 상자(.sec-scroll)가 스크롤한다 */
  ta.style.height='auto';
  var need=ta.scrollHeight+2;
  if(ce){
    ta.style.height='auto';          /* 글 길이만큼 자연스럽게 늘고 상자(.sec-scroll)가 스크롤 */
    ta.style.overflowY='visible';
  } else {
    ta.style.height=Math.min(SEC_TEXT_MAX, Math.max(SEC_TEXT_MIN, need))+'px';
    ta.style.overflowY=(need>SEC_TEXT_MAX)? 'auto':'hidden';
  }
  if((window.scrollY||0)!==y) window.scrollTo(0,y);
}
/* 편집창(contenteditable) → 저장 글자(sec.t) 동기화. 조합 중에는 다시 그리지 않는다 */
function syncSectionText(el){
  if(!el || !current) return;
  var art=el.closest? el.closest('[data-cat]') : null;
  if(!art) return;
  var cid=art.getAttribute('data-cat');
  var sec=ensureSec(cid);
  if(!sec) return;
  var res=richTextFromEl(el);
  /* #138 저장할 때 서식 표시 짝을 한 번 맞춰 둔다 — 상자 경계에서 갈라진 표시가 그대로 쌓이지 않게 */
  res.text=repairRichText(res.text);
  if(sec.t!==res.text) sec.t=res.text;
  el.__edited=false;   /* #130 화면 글자를 저장 글자로 맞췄다 */
  el.classList.toggle('is-empty', !res.text.trim());
  autoGrow(el);
  markScrollable();
  art.classList.toggle('is-filled', hasContent(sec));
  syncPhotoUsedLabels(art, sec);
  markEdited();
}
/* 사진 카드의 ‘글 속 N번 자리에 있음’ 표시를 편집창과 맞춘다 */
function syncPhotoUsedLabels(art, sec){
  if(!art || !sec) return;
  var txt=String(sec.t||'');
  Array.prototype.forEach.call(art.querySelectorAll('.pcard[data-pid]'), function(card){
    var n=(sec.p||[]).indexOf(card.getAttribute('data-pid'))+1;
    var used=n>0 && hasPhotoMark(txt, n);
    card.classList.toggle('in-text', used);
    var lab=card.querySelector('.pused');
    if(used && !lab){
      var bar=card.querySelector('.pbar'); var pn=bar? bar.querySelector('.pn') : null;
      if(bar && pn){
        lab=document.createElement('span'); lab.className='pused';
        bar.insertBefore(lab, pn.nextSibling);
      }
    }
    if(lab){
      if(used) lab.textContent='글 속 '+n+'번 자리에 있음';
      else if(lab.parentNode) lab.parentNode.removeChild(lab);
    }
  });
}
/* #36 빈 영역도 항상 펼친 상태로 둔다 (접힘·숨김 없음) */
var SEC_ALWAYS_OPEN=true;
/* 슬림(빈) 카드를 누르면 그 카드만 펼친다 — 날짜마다 따로 기억한다 */
var slimOpen={};
function openSlimCard(art){
  if(!art || !art.classList.contains('slim') || art.classList.contains('open')) return;
  art.classList.add('open');
  if(current) slimOpen[current.date+'|'+art.getAttribute('data-cat')]=1;
  var ta=art.querySelector('.sec-text');
  if(ta) autoGrow(ta);
  markScrollable();
}
/* 내용이 넘치는 영역 카드에는 아래쪽 그림자를 보여 스크롤이 있음을 알린다 */
function markScrollable(){
  var list=document.querySelectorAll('#sections .sec-scroll');
  Array.prototype.forEach.call(list, function(el){
    el.classList.toggle('has-more', el.scrollHeight > el.clientHeight + 4);
  });
  watchSectionImages();
}
/* 사진이 늦게 로드돼 높이가 커지면 다시 재서 스크롤을 연다 */
function watchSectionImages(){
  var list=document.querySelectorAll('#sections .sec-scroll img');
  Array.prototype.forEach.call(list, function(im){
    if(im.__msWatch) return;
    im.__msWatch=true;
    var again=function(){ setTimeout(markScrollable, 30); };
    im.addEventListener('load', again);
    im.addEventListener('error', again);
    if(!im.complete) setTimeout(again, 120);
  });
}
function renderJumpBar(){
  var bar=$('jumpBar');
  if(!bar) return;
  var cats=visibleCats();
  if(cats.length<2){ bar.hidden=true; return; }
  bar.hidden=false;
  bar.innerHTML=cats.map(function(c){
    var has=hasContent(current.sections[c.id]);
    return '<button class="jump'+(has?' on':'')+'" data-jump="'+c.id+'">'
      +(has? '<i class="d"></i>' : '')
      +esc(catBase(c))+'</button>';
  }).join('');
}
function syncJumpBar(){
  var bar=$('jumpBar');
  if(!bar || bar.hidden || !current) return;
  Array.prototype.forEach.call(bar.querySelectorAll('[data-jump]'), function(ch){
    var has=hasContent(current.sections[ch.getAttribute('data-jump')]);
    ch.classList.toggle('on', has);
    var dot=ch.querySelector('.d');
    if(has && !dot){
      var i=document.createElement('i'); i.className='d'; ch.insertBefore(i, ch.firstChild);
    } else if(!has && dot){ dot.parentNode.removeChild(dot); }
  });
}
function renderSections(){
  var wrap=$('sections');
  var cats=writeCats();   /* #81 영역 필터 — 골랐으면 그 카드만 그린다 */
  if(!cats.length){
    wrap.innerHTML='<div class="card empty"><span class="em">🗂</span><b>영역이 모두 숨겨져 있어요</b>아래 ‘영역 추가 / 편집’에서 영역을 되살려 주세요.</div>';
    if($('jumpBar')) $('jumpBar').hidden=true;
    return;
  }
  wrap.innerHTML=cats.map(sectionHTML).join('');
  pmLayoutAll(wrap);   /* #134 사진 여러 장은 원본 비율로 2열 */
  var tas=wrap.querySelectorAll('.sec-text');
  for(var i=0;i<tas.length;i++) autoGrow(tas[i]);
  markScrollable();
  setTimeout(markScrollable, 260);
  renderJumpBar();
}
function updateDraftBadge(){
  /* #163 저장 안 한 수정이 있으면 날짜 옆 `미저장` + 오른쪽 아래 💾 에 빨간 점 */
  var dirty=!!(current && current.isDraft);
  var b=$('draftBadge');
  if(b){
    b.hidden=!dirty;
    b.textContent='미저장';
    b.className='badge'+(dirty? ' dirty':'');
    b.title=dirty? '💾 저장을 눌러야 이 날 기록에 들어가요' : '';
  }
  var sb=$('btnSaveW');
  if(sb) sb.classList.toggle('dirty', dirty);
}
function updateWtInfo(){
  var el=$('wtInfo'); if(!el || !current) return;
  var secs=current.sections||{}, n=0, tot=0;
  visibleCats().forEach(function(c){
    var s=secs[c.id];
    if(hasContent(s)){ n++; tot+=Number(s.m)||0; }
  });
  el.innerHTML = n? ('이 날 기록 <b>'+n+'</b>개 영역'+(tot? ' · <b>'+fmtMin(tot)+'</b>':'')) : '아직 기록이 없어요';
}
function renderWrite(){
  $('writeDate').textContent=fmtMD(selected);
  $('writeWeekday').textContent='('+DOW[parseYmd(selected).getDay()]+')';
  var whEl=$('writeHoliday'), whTxt=holidayName(selected);
  if(whEl){ whEl.hidden=!whTxt; whEl.textContent=whTxt; whEl.title=whTxt; }
  var wstar=$('wtStar');
  if(wstar){
    var on=dayStarred(selected);
    wstar.classList.toggle('on', on);
    wstar.setAttribute('aria-pressed', on?'true':'false');
    wstar.setAttribute('title', on? '⭐ 하이라이트에 담김 — 누르면 빼요' : '⭐ 이 날을 하이라이트로');
  }
  if(activeTab!=='write') return;
  renderWriteCatChips();
  syncWtFold();
  renderSections();
  updateTodayAnalysis();
  updateDraftBadge();
  updateWtInfo();
}

/* ────────────────────────────── analysis tables ────────────────────────────── */
function analysisTableHTML(sections){
  var cats=visibleCats().filter(function(c){ return c.timer; });
  var total=calcTotals(sections);
  var max=1;
  cats.forEach(function(c){ var s=sections[c.id]; var m=s?(Number(s.m)||0):0; if(m>max) max=m; });
  var rows=cats.map(function(c){
    var s=sections[c.id];
    var m=s? Math.max(0, Math.round(Number(s.m)||0)) : 0;
    var pct=total.all? Math.round(m/total.all*100) : 0;
    var w=total.all? Math.round(m/max*100) : 0;
    return '<tr>'
      +'<td class="nm"><i class="gd'+(isEnglish(c)?'':' other')+'"></i>'+esc(catBase(c))+'</td>'
      +'<td class="'+(m?'has':'dim')+'">'+(m? fmtMin(m) : '–')+'</td>'
      +'<td><div class="bar" title="'+(m?pct+'%':'0%')+'"><i style="width:'+w+'%"></i></div></td>'
      +'<td class="'+(m?'':'dim')+'">'+(m? pct+'%' : '–')+'</td>'
    +'</tr>';
  }).join('');
  if(!rows) rows='<tr><td colspan="4" class="dim">표시할 영역이 없어요</td></tr>';
  return '<div class="tbl-wrap"><table class="tbl">'
    +'<thead><tr><th class="nm">영역</th><th>진행시간</th><th>비중</th><th>%</th></tr></thead>'
    +'<tbody>'+rows+'</tbody></table></div>';
}
function statsHTML(tot){
  return '<div class="stat"><div class="k">영어 총시간</div><div class="v">'+fmtMin(tot.en)+'</div></div>'
    +'<div class="stat"><div class="k">영어 외 총시간</div><div class="v">'+fmtMin(tot.other)+'</div></div>'
    +'<div class="stat"><div class="k">전체 총시간</div><div class="v">'+fmtMin(tot.all)+'</div></div>';
}
/* ── 월별·연도별 누적 시간 (이번 달 / 올해) ── */
function monthTotals(y, m){
  var last=new Date(y, m+1, 0).getDate();
  var from=y+'-'+pad2(m+1)+'-01', to=y+'-'+pad2(m+1)+'-'+pad2(last);
  var en=0, other=0, days=0;
  Object.keys(state.entries||{}).forEach(function(d){
    if(d<from || d>to) return;
    var t=calcTotals(sectionsOf(d));
    if(!t.all) return;
    en+=t.en; other+=t.other; days++;
  });
  return {en:en, other:other, all:en+other, days:days};
}
function yearTotals(y){
  var en=0, other=0, days=0, months=[];
  for(var m=0;m<12;m++){
    var t=monthTotals(y,m);
    months.push(t);
    en+=t.en; other+=t.other; days+=t.days;
  }
  return {en:en, other:other, all:en+other, days:days, months:months};
}
function cumRowHTML(label, note, t){
  return '<div class="cum-row"><div class="lbl">'+label+(note? '<s>'+esc(note)+'</s>':'')+'</div>'
    +'<div class="bar3">'
      +'<div class="b3"><div class="k">영어</div><div class="v">'+fmtMin(t.en)+'</div></div>'
      +'<div class="b3 oth"><div class="k">영어 외</div><div class="v">'+fmtMin(t.other)+'</div></div>'
      +'<div class="b3 allv"><div class="k">전체</div><div class="v">'+fmtMin(t.all)+'</div></div>'
    +'</div></div>';
}
function renderCumStats(){
  var el=$('cumStats');
  if(!el) return;
  var td=new Date();
  var y=td.getFullYear(), m=td.getMonth();
  var cur=monthTotals(y,m), yr=yearTotals(y);
  el.innerHTML='<div class="cum-head"><h3>📊 누적 시간</h3>'
      +'<button class="mini-btn" type="button" data-cumact="month">월별 보기 ›</button></div>'
    +'<div class="cum-rows">'
      +cumRowHTML('이번 달', (m+1)+'월 · 기록 '+(cur.days? cur.days+'일':'없음'), cur)
      +cumRowHTML('올해', y+'년 · 기록 '+(yr.days? yr.days+'일':'없음'), yr)
    +'</div>';
}
function openMonthlyStats(){
  var td=new Date();
  var y=td.getFullYear();
  var yt=yearTotals(y), ly=yearTotals(y-1);
  var maxAll=1;
  yt.months.forEach(function(t){ if(t.all>maxAll) maxAll=t.all; });
  var rows=yt.months.map(function(t,i){
    var w=t.all? Math.max(4, Math.round(t.all/maxAll*100)) : 0;
    var cur=(i===td.getMonth());
    return '<tr'+(cur? ' class="total"':'')+'><td class="nm">'+(i+1)+'월</td>'
      +'<td class="'+(t.en?'has':'dim')+'">'+(t.en? fmtMin(t.en):'–')+'</td>'
      +'<td class="'+(t.other?'has':'dim')+'">'+(t.other? fmtMin(t.other):'–')+'</td>'
      +'<td class="'+(t.all?'':'dim')+'" style="font-weight:800">'+(t.all? fmtMin(t.all):'–')+'</td>'
      +'<td><div class="bar"><i style="width:'+w+'%"></i></div></td></tr>';
  }).join('');
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>📊 월별·연도별 누적 시간</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block"><h3>'+y+'년 월별</h3>'
      +'<div class="tbl-wrap"><table class="tbl mstats-tbl">'
        +'<thead><tr><th class="nm">월</th><th>영어</th><th>영어 외</th><th>전체</th><th>막대</th></tr></thead>'
        +'<tbody>'+rows+'</tbody></table></div>'
      +'<p class="hint" style="margin-top:8px">그 달에 기록한 시간을 모두 더한 값이에요. 기록이 없는 달은 – 로 나와요.</p>'
    +'</div>'
    +'<div class="sheet-block"><h3>연도 합계</h3>'
      +'<div class="stat-line"><span>'+(y-1)+'년 전체</span><b>'+fmtMin(ly.all)+'</b></div>'
      +'<div class="stat-line"><span>'+y+'년 영어</span><b>'+fmtMin(yt.en)+'</b></div>'
      +'<div class="stat-line"><span>'+y+'년 영어 외</span><b>'+fmtMin(yt.other)+'</b></div>'
      +'<div class="stat-line"><span>'+y+'년 전체</span><b>'+fmtMin(yt.all)+'</b></div>'
      +'<div class="stat-line"><span>기록한 날</span><b>'+yt.days+'일</b></div>'
    +'</div>';
  openSheet(html, null, 'mstats');
}
function updateTodayAnalysis(){
  if(!current) return;
  var sub=$('todaySub'); if(sub) sub.textContent = fmtShort(current.date)+' 기준 · 입력하는 즉시 반영돼요';
  var tbl=$('todayTable'); if(tbl) tbl.innerHTML = analysisTableHTML(current.sections);
  var st=$('todayStats'); if(st) st.innerHTML = statsHTML(calcTotals(current.sections));
  renderMiniSummary();
  updateWeekAnalysis();
}
/* #45 달력 오른쪽 — 영역별 진행시간만 보는 미니 Today 요약 (비중·% 막대와 3개 총시간 박스 없음)
   #124 했든 안 했든 활성 영역을 모두 보여 준다(안 한 영역은 0분·흐리게). PC·휴대폰 공통. */
var MINI_LIMIT=7;
function miniTodayHTML(secs){
  var rows=[], tot=0, done=0;
  visibleCats().forEach(function(c){
    var s=secs? secs[c.id] : null;
    var m=s? Math.max(0, Math.round(Number(s.m)||0)) : 0;
    if(m>0) done++;
    tot+=m;
    rows.push({c:c, m:m});
  });
  if(!rows.length){
    return '<div class="tdm-h">Today</div><div class="tdm-empty">보이는 영역이 없어요.<br>영역 추가에서 영역을 만들어 보세요.</div>';
  }
  /* #146 작성 영역 순서(state.settings.categories = visibleCats 순서) 그대로 고정 — 시간 많은 순 정렬 없음.
     0분 영역도 같은 자리에 회색으로 남는다. */
  var head='<div class="tdm-h">이 날 <b>'+done+'</b>/<b>'+rows.length+'</b> 영역 · <b>'+fmtMin(tot)+'</b></div>';
  var body=rows.map(function(r){
    /* #73 영역 줄을 누르면 오른쪽 본문의 그 영역 카드로 이동 */
    var zero=(r.m<=0);
    return '<div class="tdm-row'+(isEnglish(r.c)?'':' other')+(zero?' zero':'')+'" role="button" tabindex="0" data-tdmcat="'+esc(r.c.id)+'" title="'+esc(catBase(r.c)+' 영역으로 이동')+'"><i class="gdd"></i><span class="nmm">'+esc(catBase(r.c))+'</span><b>'+(zero? '0분' : fmtMin(r.m))+'</b></div>';
  }).join('');
  return head+body;
}
function readMiniSections(){
  if(viewRange==='day') return sectionsOf(selected);
  var out={};
  rangeDays().forEach(function(ds){
    var secs=sectionsOf(ds);
    Object.keys(secs).forEach(function(k){
      var m=Math.max(0, Math.round(Number(secs[k]&&secs[k].m)||0));
      if(!out[k]) out[k]={m:0};
      out[k].m+=m;
    });
  });
  return out;
}
function renderMiniSummary(){
  var w=$('wtMini'); if(w) w.innerHTML=miniTodayHTML(current? current.sections : {});
  var v=$('vtMini'); if(v) v.innerHTML=miniTodayHTML(readMiniSections());
  renderPcSide();
}
function renderReadDateBar(){
  var b=$('readDate'), w=$('readWeekday');
  if(b) b.textContent=fmtMD(selected);
  if(w) w.textContent='('+DOW[parseYmd(selected).getDay()]+')';
}
function updateWeekAnalysis(){
  var sub=$('weekSub'), tbl=$('weekTable');
  if(!sub || !tbl || !current) return;
  var ws=weekStartOf(current.date), we=addDays(ws,6);
  var total=0;
  for(var i=0;i<7;i++){
    var ds=addDays(ws,i);
    total += calcTotals(ds===current.date? current.sections : sectionsOf(ds)).all;
  }
  sub.textContent = fmtMD(ws)+' ~ '+fmtMD(we)+' · 월~일 · 이번 주 '+fmtMin(total);
  tbl.innerHTML = weeklyTableHTML(current.date, current.sections);
}
function weeklyTableHTML(ds, override){
  var start=weekStartOf(ds);
  var days=[];
  for(var i=0;i<7;i++) days.push(addDays(start,i));
  var cats=visibleCats().filter(function(c){ return c.timer; });
  function secsAt(d){ return (override && d===ds)? override : sectionsOf(d); }
  var perDay=days.map(function(d){ return calcTotals(secsAt(d)); });
  function sumOf(getter){
    var arr=days.map(function(d,i){ return getter(d,i); });
    var sum=arr.reduce(function(a,b){ return a+b; },0);
    return {arr:arr, sum:sum, avg: sum/7};
  }
  var head='<tr><th class="nm">영역</th>'+days.map(function(d){
    return '<th>'+DOW[parseYmd(d).getDay()]+'</th>';
  }).join('')+'<th>주간합계</th><th>일평균</th></tr>';
  var body=cats.map(function(c){
    var r=sumOf(function(d){ var s=secsAt(d)[c.id]; return s? Math.max(0,Math.round(Number(s.m)||0)) : 0; });
    return '<tr><td class="nm"><i class="gd'+(isEnglish(c)?'':' other')+'"></i>'+esc(catBase(c))+'</td>'
      +r.arr.map(function(m){ return '<td class="'+(m?'has':'dim')+'">'+(m? m+'m':'–')+'</td>'; }).join('')
      +'<td class="'+(r.sum?'':'dim')+'">'+(r.sum? fmtMin(r.sum):'–')+'</td>'
      +'<td class="'+(r.sum?'':'dim')+'">'+(r.sum? Math.round(r.avg)+'분':'–')+'</td></tr>';
  }).join('');
  var en=sumOf(function(d,i){ return perDay[i].en; });
  var ot=sumOf(function(d,i){ return perDay[i].other; });
  var al=sumOf(function(d,i){ return perDay[i].all; });
  function totRow(label,r){
    return '<tr class="total"><td class="nm">'+label+'</td>'
      +r.arr.map(function(m){ return '<td>'+(m? m+'m':'–')+'</td>'; }).join('')
      +'<td>'+(r.sum? fmtMin(r.sum):'–')+'</td><td>'+(r.sum? Math.round(r.avg)+'분':'–')+'</td></tr>';
  }
  return '<div class="tbl-wrap"><table class="tbl">'
    +'<thead>'+head+'</thead><tbody>'+body
    +totRow('영어 합계',en)+totRow('영어 외 합계',ot)+totRow('전체 합계',al)
    +'</tbody></table></div>';
}
/* ────────────────────────────── render: read ────────────────────────────── */
/* ── 글씨 서식: **굵게** · __밑줄__ · [c:#HEX]글자색[/c] (esc() 뒤에만 안전하게 바꿔 넣는다) ── */
var FMT_COLORS=[{hex:'#d92f14',name:'빨강'},{hex:'#1f6feb',name:'파랑'},{hex:'#2b8396',name:'초록'},{hex:'#8e44ad',name:'보라'},{hex:'#c98a1c',name:'주황'}];
function fmtColorOK(hex){
  var h=String(hex||'').toLowerCase();
  for(var i=0;i<FMT_COLORS.length;i++){ if(FMT_COLORS[i].hex===h) return FMT_COLORS[i].hex; }
  return '';
}
/* ══════════ #138 서식 표시 복구 — [box] 경계에서 갈라진 태그 짝 맞추기 ══════════
   저장 글자에서 `[box]` 안팎을 넘나들며 짝이 어긋난 서식 표시(`**`·`__`·`[c:#…]`·`[s]`·`[h]`·`[b]`·`[u]`)를
   상자 안/밖으로 나누어 짝을 맞춘다.
   · 상자 안에서 열린 서식은 `[/box]` 앞에서 닫고, 상자 밖에서 다시 연다
   · 짝 없는 닫기 표시는 버리고, 같은 서식이 겹쳐 열리면 닫기로 본다(`****받아쓰기****` → `**받아쓰기**`)
   · 내용이 없는 빈 짝은 표시를 지운다 */
var FMT_MARK_RE=/\[\/?(?:box(?::[a-z]{2,8})?|fs(?::-?[1-4])?|c:#[0-9A-Fa-f]{6}|c|b|u|s|h|d|i)\]|\*\*|__/g;
var FMT_MARK_CLOSE={'**':'**','[b]':'[/b]','__':'__','[u]':'[/u]','[s]':'[/s]','[h]':'[/h]','[d]':'[/d]','[i]':'[/i]','[/fs]':'[fs]'};
function fmtMarkKind(mark){
  if(mark==='**'||mark==='[b]'||mark==='[/b]') return 'b';
  if(mark==='__'||mark==='[u]'||mark==='[/u]') return 'u';
  if(mark==='[s]'||mark==='[/s]') return 's';
  if(mark==='[h]'||mark==='[/h]') return 'h';
  if(mark==='[d]'||mark==='[/d]') return 'd';
  if(mark==='[i]'||mark==='[/i]') return 'i';
  if(mark==='[/fs]' || mark.indexOf('[fs:')===0) return 'z';
  if(mark==='[/c]'||(mark.charAt(1)==='c' && mark.charAt(2)===':')) return 'c';
  return '';
}
function fmtMarkCloseOf(mark){
  if(mark.charAt(1)==='c' && mark.charAt(2)===':') return '[/c]';
  if(mark.indexOf('[fs:')===0) return '[/fs]';
  return FMT_MARK_CLOSE[mark]||'';
}
function fmtMarkIsClose(mark){
  return mark==='**'||mark==='__'||(mark.charAt(0)==='[' && mark.charAt(1)==='/');
}
function fmtOnlySpace(s){ return !/[^\s\u200b]/.test(String(s==null? '':s)); }
function repairRichText(src){
  var s=String(src==null? '':src);
  if(!s || (s.indexOf('**')<0 && s.indexOf('__')<0 && s.indexOf('[/')<0 && s.indexOf('[c:')<0)) return s;
  var out='', last=0, depth=0, stack=[], pending=[], m;
  var re=new RegExp(FMT_MARK_RE.source,'g');
  function openEntry(kind, mark, close){
    /* `**`·`__`·`[s]`·`[h]`·`[d]`·`[i]`·`[fs:n]` 는 한 줄 안에서만 서식이 된다 — 줄을 넘으면 줄 끝에서 닫고 다음 줄에서 다시 연다 */
    var lineLimit=(mark==='**'||mark==='__'||mark==='[s]'||mark==='[h]'||mark==='[d]'||mark==='[i]'||mark.indexOf('[fs:')===0);
    /* 빈 짝 정리 — 밑줄(`__`)은 `____` 같은 글자를 지우지 않도록 그대로 둔다 */
    stack.push({t:kind, open:mark, close:close||fmtMarkCloseOf(mark), at:out.length, depth:depth, ll:lineLimit, dropEmpty:(kind!=='u')});
    out+=mark;
  }
  function dropOpen(e){ if(out.length>=e.at+e.open.length) out=out.slice(0, e.at)+out.slice(e.at+e.open.length); }
  function shutEntry(e){
    var inner=out.slice(e.at+e.open.length);
    if(fmtOnlySpace(inner) && e.dropEmpty){ dropOpen(e); return false; }   /* 빈 짝은 표시를 지운다 */
    out+=e.close;
    return true;
  }
  function closeTo(idx){
    while(stack.length>idx) shutEntry(stack.pop());
  }
  function flushPending(){
    if(!pending.length) return;
    var list=pending; pending=[];
    for(var i=0;i<list.length;i++) openEntry(list[i].t, list[i].open, list[i].close);
  }
  function breakLine(){
    /* 이 줄에서 열린 것 중 한 줄짜리 서식이 있으면, 줄 끝에서 모두 닫았다가 다음 줄에서 다시 연다 */
    var cut=stack.length, i;
    while(cut>0 && stack[cut-1].depth>=depth) cut--;
    var need=false;
    for(i=cut;i<stack.length;i++){ if(stack[i].ll){ need=true; break; } }
    if(!need){ out+='\n'; return; }
    var closing=stack.splice(cut), reopenOpen=[], reopenAt=[];
    for(i=closing.length-1;i>=0;i--){
      var e=closing[i];
      var inner=out.slice(e.at+e.open.length);
      if(fmtOnlySpace(inner) && e.dropEmpty){ dropOpen(e); }
      else { out+=e.close; reopenOpen.unshift(e.open); reopenAt.unshift(e); }
    }
    out+='\n';
    for(i=0;i<reopenAt.length;i++) openEntry(reopenAt[i].t, reopenOpen[i], reopenAt[i].close);
  }
  function pushText(chunk){
    if(!chunk) return;
    var parts=chunk.split('\n');
    for(var pi=0; pi<parts.length; pi++){
      if(pi>0) breakLine();
      if(parts[pi]){
        if(/[^\s\u200b]/.test(parts[pi])) flushPending();
        out+=parts[pi];
      }
    }
  }
  while((m=re.exec(s))!==null){
    var mark=m[0], i=m.index;
    if(i>last) pushText(s.slice(last, i));
    last=i+mark.length;
    if(mark.indexOf('[box')===0 && mark!=='[/box]'){ pending=[]; out+=mark; depth++; continue; }
    if(mark==='[/box]'){
      if(depth<=0) continue;                        /* 짝 없는 상자 닫기는 버린다 */
      var reopen=[];
      while(stack.length && stack[stack.length-1].depth>=depth){
        var e2=stack.pop();
        shutEntry(e2);
        reopen.push(e2);
      }
      out+='[/box]'; depth--;
      /* 상자 밖에서 이어질 서식은 다음 글자가 나올 때 다시 연다 — 바로 닫히면 열었다 닫지 않는다 */
      pending=[];
      for(var rj=reopen.length-1; rj>=0; rj--) pending.push({t:reopen[rj].t, open:reopen[rj].open, close:reopen[rj].close});
      continue;
    }
    var kind=fmtMarkKind(mark);
    if(!kind) continue;
    if(pending.length){
      if(pending[pending.length-1].t===kind){ pending.pop(); continue; }   /* 상자 직후에 바로 닫히면 이어 쓰지 않는다 */
      flushPending();
    }
    /* `**`·`__` 는 열기·닫기 공용 — 짝이 없으면 열기로 본다 */
    var toggle=(mark==='**'||mark==='__');
    var found=-1;
    for(var k=stack.length-1;k>=0;k--){ if(stack[k].t===kind){ found=k; break; } }
    if(found>=0){
      /* 같은 서식이 다시 나오면 닫기 — 겹쳐 열어 `****` 가 되지 않게 한다 */
      if(stack[found].depth===depth){ closeTo(found); }
      continue;
    }
    if(!toggle && fmtMarkIsClose(mark)) continue;   /* 짝 없는 닫기만 버린다 */
    openEntry(kind, mark);
  }
  if(last<s.length) pushText(s.slice(last));
  pending=[];
  closeTo(0);
  return out;
}
function richFmt(e){
  var s=String(e||'');
  s=s.replace(/\[c:(#[0-9A-Fa-f]{6})\]([\s\S]*?)\[\/c\]/g, function(m,hex,inner){
    var ok=fmtColorOK(hex);
    return ok? '<span class="fc" style="color:'+ok+'">'+inner+'</span>' : m;
  });
  /* #138 `[b]`·`[u]` 표기도 편집창과 같이 굵게·밑줄로 (보기 화면에 원문이 남지 않게) */
  s=s.replace(/\[b\]([\s\S]*?)\[\/b\]/g, function(m,inner){ return inner.trim()? '<strong>'+inner+'</strong>' : m; });
  s=s.replace(/\[u\]([\s\S]*?)\[\/u\]/g, function(m,inner){ return inner.trim()? '<u>'+inner+'</u>' : m; });
  s=s.replace(/\*\*([^\n]{1,600}?)\*\*/g, function(m,inner){ return inner.trim()? '<strong>'+inner+'</strong>' : m; });
  s=s.replace(/__([^\n]{1,600}?)__/g, function(m,inner){ return inner.trim()? '<u>'+inner+'</u>' : m; });
  /* #104·#106 작은 글씨 — 줄간격([h])은 cbSkipWrap 이 줄을 모아 .lht 로 그리므로 여기서는 표시만 지운다 */
  s=s.replace(/\[s\]([^\n]*?)\[\/s\]/g, function(m,inner){ return inner.trim()? '<span class="fs">'+inner+'</span>' : m; });
  /* #149·#151 취소선 · 기울임 · 글씨 크기 */
  s=s.replace(/\[d\]([\s\S]*?)\[\/d\]/g, function(m,inner){ return inner.trim()? '<span class="stk">'+inner+'</span>' : m; });
  s=s.replace(/\[i\]([\s\S]*?)\[\/i\]/g, function(m,inner){ return inner.trim()? '<span class="it">'+inner+'</span>' : m; });
  s=s.replace(/\[fs:(-?[1-4])\]([\s\S]*?)\[\/fs\]/g, function(m,n,inner){ return inner.trim()? '<span class="'+szClassOf(parseInt(n,10)||0)+'">'+inner+'</span>' : m; });
  s=s.replace(/\[h\]/g,'').replace(/\[\/h\]/g,'');
  s=s.replace(/\[box(?::[a-z]{2,8})?\]/g,'').replace(/\[\/box\]/g,'');
  /* #138 짝이 남아 있는 표시가 있으면 원문 기호를 그대로 보여 주지 않는다 */
  s=s.replace(/\[\/?[busdi]\]/g,'').replace(/\[fs:-?[1-4]\]/g,'').replace(/\[\/fs\]/g,'');
  s=s.replace(/\[\/al\]/g,'');
  return s;
}
/* 순수 글자만 필요할 때(검색 요약·복사·인쇄 텍스트) 서식 기호를 걷어 낸다 */
function stripFmt(t){
  return String(t==null?'':t)
    .replace(/\[box(?::[a-z]{2,8})?\]/g,'').replace(/\[\/box\]/g,'')
    .replace(/\[c:#[0-9A-Fa-f]{6}\]/g,'').replace(/\[\/c\]/g,'')
    .replace(/\*\*/g,'').replace(/__/g,'')
    .replace(/\[\/?(?:b|u|s|h|d|i)\]/g,'')
    .replace(/\[fs:-?[1-4]\]/g,'').replace(/\[\/fs\]/g,'')
    .replace(/\[al:[cr]\]/g,'').replace(/\[\/al\]/g,'');
}
function linkify(text){
  var e=richFmt(esc(text));
  return e.replace(/(https?:\/\/[^\s<]+)/g, function(u){
    return '<a href="'+u+'" target="_blank" rel="noopener">'+u+'</a>';
  });
}
/* 잠수네 책 레벨 태그 [J1] [JK3] [JR1] [J-] … 앞에서 줄을 바꿔 한 권씩 쌓아 보여 준다 */
var JTAG_RE=/\[J[0-9A-Za-z\-]{0,4}\]/g;
function jTagBreak(t){
  var s=String(t||'');
  if(s.indexOf('[J')<0) return s;
  var out='', last=0, m;
  var re=new RegExp(JTAG_RE.source,'g');
  while((m=re.exec(s))!==null){
    var i=m.index;
    if(!m[0].length){ re.lastIndex++; continue; }
    var seg=s.slice(last,i);
    var nl=s.slice(0,i).lastIndexOf('\n');
    var lineOnly=(nl>=0? s.slice(nl+1,i) : s.slice(0,i));
    if(lineOnly.replace(/\s+/g,'')!==''){
      /* 태그 앞이 이미 글자로 차 있으면 태그 앞에서 한 줄 띄운다 */
      out+=seg.replace(/[ \t]+$/,'')+'\n';
    } else {
      out+=seg;
    }
    out+=m[0];
    last=i+m[0].length;
  }
  out+=s.slice(last);
  return out;
}
/* 보기·인쇄용 글 — #94 ✕(못 함)로 시작하는 줄은 연한 취소선으로 감싼다
   (줄 앞에 굵게·색 표시가 있어도 알아본다) */
var CB_SKIP_LINE_RE=/^\s*(?:(?:\[c:#[0-9A-Fa-f]{6}\]|\[\/c\]|\*\*|__|\[b\]|\[\/b\]|\[u\]|\[\/u\])\s*)*\u2715/;
function cbSkipWrap(text){
  var s=String(text==null? '':text);
  if(s.indexOf(CB_SKIP)<0 && s.indexOf('[h]')<0 && s.indexOf('---')<0 && s.indexOf('[al:')<0) return linkify(s);
  /* #150 정렬 줄이 있으면 줄 단위로 그린다 — 블록(div)이 줄을 대신 나누므로 앞뒤 \n 을 빼야 빈 줄이 생기지 않는다 */
  if(s.indexOf('[al:')>=0) return cbSkipLinesAligned(s);
  /* #116 [h]가 없는 글은 fmtGroupText 가 줄을 나누지 않고 통째로 lineFn 에 넘겼다 →
     ✕ 줄에 연 취소선(.cb-skip)이 아래 ☑·☐ 줄까지 번졌다. 줄 단위로 적용한다. */
  if(s.indexOf('[h]')<0){
    return s.split('\n').map(function(line){ return cbSkipLineHTML(line); }).join('\n');
  }
  return fmtGroupText(s, function(line){ return cbSkipLineHTML(line); });
}
/* #104·#106 줄간격 좁게 — [h]…[/h] 로 표시된 줄들을 모아 한 덩어리(.lht)로 그린다.
   줄 앞뒤 공백은 그대로 두고 표시만 뺀다. */
var TIGHT_LINE_RE=/^\s*\[h\][\s\S]*\[\/h\]\s*$/;
function tightLineInner(line){
  return String(line==null? '':line).replace(/^(\s*)\[h\]/,'$1').replace(/\[\/h\](\s*)$/,'$1');
}
/* #150 정렬 줄 — 그 줄만 div 블록으로 감싸고 이웃한 줄바꿈은 그리지 않는다(빈 줄이 생기지 않게) */
function cbSkipLinesAligned(s){
  var lines=String(s==null? '':s).split('\n'), out='', prevBlock=false;
  for(var i=0;i<lines.length;i++){
    var h=cbSkipLineHTML(lines[i]);
    var isBlock=/^<div class="al-[cr]"/.test(h);
    if(i>0 && !isBlock && !prevBlock) out+='\n';
    out+=h;
    prevBlock=isBlock;
  }
  return out;
}
function cbSkipLineHTML(line){
  var raw=String(line==null? '':line);
  /* #150 줄 머리의 정렬 표시 — 이 줄만 div 로 감싼다(왼쪽 정렬은 표시가 없다) */
  var al='';
  var alm=/^\s*\[al:([cr])\]/.exec(raw);
  if(alm){ al=alm[1]; raw=raw.slice(alm[0].length); }
  /* #118 한 줄이 `---` 이면 가로 구분선 — 굵게·색 표시가 묶여 있어도 */
  if(raw.indexOf('---')>=0){
    var plain=raw.replace(/\[c:#[0-9A-Fa-f]{6}\]/g,'').replace(/\[\/c\]/g,'')
      .replace(/\[\/?[bus h]\]/g,'').replace(/\*\*/g,'').replace(/__/g,'');
    if(plain.trim()==='---') return '<hr class="dv-hr">';
  }
  var h=linkify(raw);
  if(CB_SKIP_LINE_RE.test(raw)) h='<span class="cb-skip">'+h+'</span>';
  if(al) return '<div class="al-'+al+'">'+(h||'<br>')+'</div>';
  return h;
}
/* 줄 단위 서식 묶음 — 줄이 아닌 덩어리(.lht) 앞뒤로는 줄바꿈을 더하지 않는다(빈 줄이 생기지 않게) */
function fmtGroupText(text, lineFn){
  var s=String(text==null? '':text);
  if(s.indexOf('[h]')<0) return lineFn(s);
  var lines=s.split('\n'), parts=[], grp=null;
  function flush(){ if(grp){ parts.push({b:true, h:'<div class="lht">'+grp.join('\n')+'</div>'}); grp=null; } }
  for(var i=0;i<lines.length;i++){
    var ln=lines[i];
    if(TIGHT_LINE_RE.test(ln)){
      if(!grp) grp=[];
      grp.push(lineFn(tightLineInner(ln)));
    } else {
      flush();
      parts.push({b:false, h:lineFn(ln)});
    }
  }
  flush();
  var out='';
  for(i=0;i<parts.length;i++){
    if(i>0 && !parts[i-1].b) out+='\n';
    out+=parts[i].h;
  }
  return out;
}
function renderTextWithPhotos(text, rawIds, used, opt){
  opt=opt||{};
  /* #138 [box] 경계에서 갈라진 서식 표시를 먼저 복구한다 — 보기·인쇄에 원문 기호가 남지 않게 */
  var src=repairRichText(String(text||''));
  /* #120 네모칸 [box]…[/box] — 안쪽도 같은 규칙으로 그리고 상자로 감싼다 (#145 색 이름 `[box:sky]` · #167 중첩) */
  if(src.indexOf('[box')>=0){
    var bparts=bxSplitBoxes(src), hasBx=false;
    for(var bp0=0;bp0<bparts.length;bp0++){ if(bparts[bp0].t==='box'){ hasBx=true; break; } }
    if(hasBx){
      var bout='';
      for(var bp=0;bp<bparts.length;bp++){
        var bq=bparts[bp];
        if(bq.t!=='box'){ if(bq.v) bout+=renderTextWithPhotos(bq.v, rawIds, used, opt); continue; }
        var bin=String(bq.inner||'').replace(/^\n+/,'').replace(/\n+$/,'');
        bout+='<div class="co-b'+(bq.col? ' bx-'+bq.col:'')+'">'+(bin.trim()? renderTextWithPhotos(bin, rawIds, used, opt) : '<br>')+'</div>';
      }
      return bout;
    }
  }
  var pids=rawIds.filter(function(id){ return PhotoCache.has(id); });
  var re=new RegExp(PHOTO_MARK_RE.source,'g');
  var tokens=[], last=0, m;
  while((m=re.exec(src))!==null){
    if(m.index>last) tokens.push({x:'t', v:src.slice(last,m.index)});
    var n=+m[1];
    var pid=rawIds[n-1];
    if(pid && PhotoCache.has(pid)){ used[n-1]=true; tokens.push({x:'p', id:pid, n:n}); }
    last=m.index+m[0].length;
    if(!m[0].length) re.lastIndex++;
  }
  if(last<src.length) tokens.push({x:'t', v:src.slice(last)});
  /* #49 사진은 자기 줄(블록)로 그려지므로 표시 앞뒤의 줄바꿈 한 개는 그리지 않는다 — 빈 줄이 생기는 문제 */
  for(var ti=0; ti<tokens.length; ti++){
    if(tokens[ti].x!=='p') continue;
    var pv=tokens[ti-1];
    if(pv && pv.x==='t' && pv.v.slice(-1)==='\n') pv.v=pv.v.slice(0,-1);
    var nv=tokens[ti+1];
    if(nv && nv.x==='t' && nv.v.charAt(0)==='\n') nv.v=nv.v.slice(1);
  }
  function btn(pid,n,span){
    var li=pids.indexOf(pid);
    var r=state.photoRefs[pid]||{};
    var big=!isThumbPhoto(pid);
    var b='<button class="txt-photo'+(r.kind==='youtube'?' yt':'')+(span?' pgc':'')+'" type="button" data-act="viewphoto" data-pids="'+esc(pids.join(','))+'" data-idx="'+(li<0?0:li)+'"'+(span? ' data-span="'+span+'"':'')+((big && !span)? photoWAttr(pid):'')+' aria-label="'+esc(photoAlt(pid,n))+' 크게 보기">'+photoImgHTML(pid, photoAlt(pid,n))+'</button>';
    /* #41 옛 기록: 본문에 제목이 없어도 사진 정보에 제목이 있으면 썸네일 밑에 보여 준다 */
    var t=String(r.title||'').trim();
    if(!span && t && (r.kind==='poster' || r.kind==='youtube' || r.kind==='cover' || r.kind==='book') && src.indexOf(t)<0){
      return '<span class="tfig">'+b+'<span class="tcap">'+esc(t)+'</span></span>';
    }
    return b;
  }
  /* #99 글 속 사진도 글 아래 사진과 같은 규칙으로 묶는다 —
     공백·줄바꿈만 사이에 둔 큰 사진 2장 이상은 그리드(+배치 바), 한 장은 1열 큰 사진,
     썸네일은 한 줄(flex wrap) */
  var st=opt.state||{};
  var lay=opt.layout||'2col';
  var gridOn=(lay!=='big');
  function barHTML(){
    if(!opt.bar || st.shown) return '';
    st.shown=true;
    return '<div class="pl-bar">'+opt.bar(gridOn)+'</div>';
  }
  var out='', group=null;
  function flush(){
    if(group && group.length) out+='<div class="txt-thumbs">'+group.join('')+'</div>';
    group=null;
  }
  var i=0;
  while(i<tokens.length){
    var tk=tokens[i];
    if(tk.x==='t'){
      if(!tk.v.trim()){ if(!group) out+=' '; i++; continue; }
      flush(); out+=cbRenderHTML(cbSkipWrap(jTagBreak(tk.v)));
      i++; continue;
    }
    if(isThumbPhoto(tk.id)){
      if(!group) group=[];
      group.push(btn(tk.id, tk.n));
      i++; continue;
    }
    /* 큰 사진 — 이어지는 큰 사진(사이에 공백만)을 한 묶음으로 모은다 */
    flush();
    var run=[tk], j=i+1;
    while(j<tokens.length){
      var nx=tokens[j];
      if(nx.x==='p'){
        if(isThumbPhoto(nx.id)) break;
        run.push(nx); j++; continue;
      }
      if(!nx.v.trim()){
        var k=j+1;
        while(k<tokens.length && tokens[k].x==='t' && !tokens[k].v.trim()) k++;
        if(k<tokens.length && tokens[k].x==='p' && !isThumbPhoto(tokens[k].id)){ j=k; continue; }
      }
      break;
    }
    if(run.length>=2){
      st.multi=true;
      out+=barHTML();
      var spans=gridOn? photoSpans(run.map(function(t2){ return t2.id; }), lay) : [];
      out+='<div class="photo-grid'+(gridOn?' pgg':'')+'" data-lay="'+esc(lay)+'">'+run.map(function(t2,idx){ return btn(t2.id, t2.n, spans[idx]||0); }).join('')+'</div>';
    } else {
      out+=btn(run[0].id, run[0].n);
    }
    i=j;
  }
  flush();
  return out;
}
/* #102 사진은 한 줄에 최대 2장 — 6칸 그리드에서 사진마다 3칸(절반)씩 차지해
   2장이면 한 줄, 3장이면 두 줄(2+1), 5장이면 (2+2+1) 로 크게 놓인다.
   (예전 #93 은 2·3열을 섞어 3장 이상일 때 한 줄에 3개씩 작아 보였다) */
function pgRows(n){
  var rows=[], left=Math.max(0, n|0);
  while(left>0){ var k=(left>=2)? 2 : 1; rows.push(k); left-=k; }
  return rows;
}
function pgSpans(n){
  /* #102 모든 사진이 절반(3칸) — 홀수로 끝나면 마지막 한 장은 한 칸(절반)만 차지한다 */
  var out=[];
  for(var i=0;i<Math.max(0, n|0);i++) out.push(3);
  return out;
}
/* 보기 화면 사진 배치 바 — 2장 이상일 때만 나온다 */
/* #107 사진 배치 칩 — 자동 · 2열 · 1+2 · 크게 (읽기·쓰기 공통) */
function photoLayChipsHTML(sec, opt){
  opt=opt||{};
  var cur=secLayout(sec), out='<span class="pl-lab">사진 배치</span>';
  PHOTO_PLAYS.forEach(function(L){
    var on=(cur===L.id);
    out+='<button type="button" class="lay'+(on?' on':'')+'" data-act="'+(opt.write? 'pgset':'pgmode')+'"'
      +(opt.write? '' : ' data-pgdate="'+esc(opt.ds||'')+'" data-pgcat="'+esc(opt.cid||'')+'"')
      +' data-pgmode="'+L.id+'" title="'+esc(L.h)+'" aria-label="사진 배치 '+esc(L.h)+'" aria-pressed="'+(on?'true':'false')+'">'+esc(L.t)+'</button>';
  });
  return out;
}
function readPgBarHTML(cid, ds, layout){
  return photoLayChipsHTML({pla:layout}, {ds:ds, cid:cid});
}
/* 쓰기 화면 사진 배치 바 — 자동·2열·1+2·크게 + 📌 그리드 고정 + ↔ 순서 */
function writePgBarHTML(sec, cid){
  var pin=!!sec.pgp, sw=!!(cid && swapOpen[cid]);
  return photoLayChipsHTML(sec, {write:true})
    +'<button type="button" data-act="pgpin" class="'+(pin?'on':'')+'" aria-pressed="'+(pin?'true':'false')+'" title="켜 두면 PDF·인쇄에서도 그리드 그대로 나와요">📌 '+(pin?'고정됨':'고정')+'</button>'
    +'<button type="button" data-act="swapmode" class="'+(sw?'on':'')+'" aria-pressed="'+(sw?'true':'false')+'" title="사진 두 장을 차례로 눌러 자리를 바꿔요">↔ 순서</button>';
}
/* #143 영역별 ⭐ — 보기·쓰기 카드 머리글에 붙는 작은 별 버튼 */
function secStarBtnHTML(c, ds){
  if(!c || !ds) return '';   /* 인쇄·PDF(buildPrintHTML)에는 별 버튼을 넣지 않는다 */
  var on=!!secStarred(ds, c.id);
  return '<button class="sstar'+(on?' on':'')+'" type="button" data-act="secstar" data-cat="'+esc(c.id)+'"'
    +(ds? ' data-date="'+esc(ds)+'"':'')+' aria-pressed="'+(on?'true':'false')+'">⭐</button>';
}
function readSectionHTML(c, s, ds){
  var m=Math.max(0, Math.round(Number(s.m)||0));
  var raw=(s.p||[]).slice();
  var pids=raw.filter(function(id){ return PhotoCache.has(id); });
  var used=[];
  var body='';
  /* #99 글 속 사진 묶음이 배치 바를 이미 그렸는지·2장 이상 묶음이 있는지 */
  var pst={shown:false, multi:false};
  var lay=secLayout(s);
  if(s.t && s.t.trim()) body+='<div class="txt">'+renderTextWithPhotos(s.t, raw, used, {layout:lay, state:pst, bar:function(){ return readPgBarHTML(c.id, ds, lay); }})+'</div>';
  var rest=pids.filter(function(id){ var i=raw.indexOf(id); return i<0 || !used[i]; });
  var restTh=rest.filter(function(id){ return isThumbPhoto(id); });
  var restBig=rest.filter(function(id){ return !isThumbPhoto(id); });
  var isYtPhoto=function(id){ var r=state.photoRefs[id]; return !!(r && r.kind==='youtube'); };
  var restYt=restTh.filter(isYtPhoto);
  var restTh2=restTh.filter(function(id){ return !isYtPhoto(id); });
  var pinGrid=!!(s.pgp===1 && lay!=='big' && (pst.multi || restBig.length>=2));   /* #93·#99 📌 그리드 고정 — PDF에서도 그리드 유지 */
  if(restYt.length){
    body+='<div class="photo-thumbs">'+restYt.map(function(id,i){
      return '<button class="yt" data-act="viewphoto" data-pids="'+esc(restYt.join(','))+'" data-idx="'+i+'">'+photoImgHTML(id,photoAlt(id, raw.indexOf(id)+1))+'</button>';
    }).join('')+'</div>';
  }
  if(restTh2.length){
    body+='<div class="photo-thumbs">'+restTh2.map(function(id,i){
      return '<button data-act="viewphoto" data-pids="'+esc(restTh2.join(','))+'" data-idx="'+i+'">'+photoImgHTML(id,photoAlt(id, raw.indexOf(id)+1))+'</button>';
    }).join('')+'</div>';
  }
  if(restBig.length){
    /* #93 글 아래 큰 사진이 2장 이상이면 사진 수에 맞춰 그리드로 묶는다(기본) — '크게 보기'를 고른 영역은 1열 */
    var bigGrid=(restBig.length>=2 && lay!=='big');
    var spans=bigGrid? photoSpans(restBig, lay) : [];
    if(restBig.length>=2){
      pst.multi=true;
      /* 글 속 사진에 배치 바를 이미 달았으면 또 달지 않는다 */
      if(!pst.shown){ body+='<div class="pl-bar">'+readPgBarHTML(c.id, ds, lay)+'</div>'; pst.shown=true; }
    }
    body+='<div class="photo-grid'+(bigGrid?' pgg':'')+'" data-lay="'+esc(lay)+'">'+restBig.map(function(id,i){
      var sp=spans.length? spans[i] : 0;
      return '<button'+(sp? ' data-span="'+sp+'"':'')+photoWAttr(id)+' data-act="viewphoto" data-pids="'+esc(restBig.join(','))+'">'+photoImgHTML(id,photoAlt(id, raw.indexOf(id)+1))+'</button>';
    }).join('')+'</div>';
  }
  var tm = c.timer
    ? '<span class="tm'+(m?'':' none')+'">'+(m? fmtMin(m) : '시간 없음')+'</span>'
    : '<span class="tm none">메모</span>';
  if(ds) body=cbIndexHTML(body, ds, c.id);
  return '<section class="read-sec'+(pids.length?' has-photos':'')+(pinGrid?' pg-pin':'')+'" data-rcat="'+esc(c.id)+'"'+(ds? ' data-rdate="'+esc(ds)+'"':'')+'><div class="rh">'
    +'<div class="nm">'+secNameHTML(c)+(isPrivate(c)?'<span class="private-tag">비공개</span>':'')+'</div>'
    +tm
    +secStarBtnHTML(c, ds)
    +'</div><div class="body">'+body+'</div></section>';
}
function dayHeadHTML(ds, sub){  return '<button class="rv-day-head" data-act="openday" data-date="'+ds+'" aria-label="'+fmtFull(ds)+' 하루 보기">'
    +(dayStarred(ds)? '<span class="rv-day-star" aria-label="하이라이트">⭐</span>' : '')
    +'<span class="rv-day-date">'+fmtFull(ds)+'</span>'
    +'<span class="rv-day-sub">'+(sub.all? '소계: '+fmtMin(sub.all) : '메모')+'</span>'
    +'<span class="rv-day-chev" aria-hidden="true">›</span>'
  +'</button>';
}

/* ── 기간 계산 ── */
function selectedMonth(){
  var d=parseYmd(selected);
  return {y:d.getFullYear(), m:d.getMonth()};
}
function monthAnchor(){
  /* 달력에 보이는 달을 따른다 (달력 화살표로 넘긴 달과 화면을 맞추기 위해) */
  if(typeof viewY==='number' && viewY>0 && viewM>=0) return {y:viewY, m:viewM};
  return selectedMonth();
}
function monthRange(y, m){
  var last=new Date(y, m+1, 0).getDate();
  return {from:y+'-'+pad2(m+1)+'-01', to:y+'-'+pad2(m+1)+'-'+pad2(last)};
}
function rangeDays(){
  var out=[], i;
  if(viewRange==='week'){ for(i=6;i>=0;i--) out.push(addDays(selected,-i)); return out; }
  if(viewRange==='2week'){ for(i=13;i>=0;i--) out.push(addDays(selected,-i)); return out; }
  if(viewRange==='month' || viewRange==='lastmonth'){
    var mm=monthAnchor(), y=mm.y, m=mm.m;
    if(viewRange==='lastmonth'){ m--; if(m<0){ m=11; y--; } }
    var b=monthRange(y,m);
    for(var d=parseYmd(b.from); ymd(d)<=b.to; d.setDate(d.getDate()+1)) out.push(ymd(d));
    return out;
  }
  if(viewRange==='custom'){
    var f=rangeFrom||selected, t=rangeTo||selected;
    if(f>t){ var tmp=f; f=t; t=tmp; }
    var guard=0;
    for(var c=parseYmd(f); ymd(c)<=t && guard<400; c.setDate(c.getDate()+1)){ out.push(ymd(c)); guard++; }
    return out;
  }
  return [selected];   /* day */
}
function rangeTitle(){
  var days=rangeDays(), a=days[0], b=days[days.length-1];
  if(viewRange==='day') return fmtFull(a);
  if(viewRange==='month' || viewRange==='lastmonth'){
    var d=parseYmd(a);
    return d.getFullYear()+'년 '+(d.getMonth()+1)+'월';
  }
  return fmtFull(a)+' ~ '+fmtFull(b);
}

/* ── 영역 거르기 ── */
function viewCats(){
  var cats=visibleCats();
  if(!viewCat) return cats;
  if(viewCat==='english') return cats.filter(function(c){ return isEnglish(c); });
  return cats.filter(function(c){ return c.id===viewCat; });
}
function catFilterValid(){
  if(!viewCat) return true;
  if(viewCat==='english') return true;
  return visibleCats().some(function(c){ return c.id===viewCat; });
}
function catFilterLabel(){
  if(!viewCat) return '전체 영역';
  if(viewCat==='english') return '영어 전체';
  var c=catById(viewCat);
  return c? catLabel(c) : '전체 영역';
}
function daySubtotal(ds, cats){
  var secs=sectionsOf(ds), en=0, other=0;
  (cats||viewCats()).forEach(function(c){
    var s=secs[c.id]; if(!s) return;
    var m=Math.max(0, Math.round(Number(s.m)||0));
    if(!m) return;
    if(isEnglish(c)) en+=m; else other+=m;
  });
  return {en:en, other:other, all:en+other};
}

/* ── 지금 화면에 보이는 기록 묶음 ── */
function viewModel(){
  var q=searchQuery.trim();
  var cats=viewCats();
  var ql=q.toLowerCase();
  function hit(c, s){
    if(!s || !hasContent(s)) return false;
    if(!q) return true;
    if(catLabel(c).toLowerCase().indexOf(ql)>=0) return true;
    return stripPhotoMarks(s.t||'').toLowerCase().indexOf(ql)>=0;
  }
  /* #97·#143 ⭐ 하이라이트 — 기간과 상관없이 모두 모아 보여 준다(검색어가 있으면 그 안에서 거른다).
     날짜 전체 ⭐면 그 날 영역을 모두, 영역 ⭐만 있으면 그 영역들만 추린다. */
  if(viewStarOnly){
    var sdays=[];
    Object.keys(state.entries).sort().reverse().forEach(function(ds){
      var whole=dayStarred(ds);
      var secs=sectionsOf(ds);
      var cs=cats.filter(function(c){ return hit(c, secs[c.id]) && (whole || !!(secs[c.id] && secs[c.id].star)); });
      if(cs.length) sdays.push({ds:ds, cats:cs});
    });
    return {mode:'star', q:q, cats:cats, days:sdays};
  }
  if(q){
    var hitsDays=[];
    Object.keys(state.entries).sort().forEach(function(ds){
      var secs=sectionsOf(ds);
      var hits=cats.filter(function(c){ return hit(c, secs[c.id]); });
      if(hits.length) hitsDays.push({ds:ds, cats:hits});
    });
    return {mode:'search', q:q, cats:cats, days:hitsDays};
  }
  var list=[];
  rangeDays().forEach(function(ds){
    var secs=sectionsOf(ds);
    var cs=cats.filter(function(c){ return hasContent(secs[c.id]); });
    if(cs.length) list.push({ds:ds, cats:cs});
  });
  return {mode:'range', cats:cats, days:list};
}
function modelTotals(model){
  var t={en:0, other:0, all:0, photos:0, sections:0};
  model.days.forEach(function(d){
    var secs=sectionsOf(d.ds);
    var sub=daySubtotal(d.ds, d.cats);
    t.en+=sub.en; t.other+=sub.other; t.all+=sub.all;
    d.cats.forEach(function(c){
      var s=secs[c.id]; if(!s) return;
      t.sections++;
      t.photos+=(s.p||[]).filter(function(id){ return PhotoCache.has(id); }).length;
    });
  });
  return t;
}
function modelAnalysisTableHTML(model, tot, headLabel){
  var cats=(model.cats||visibleCats()).filter(function(c){ return c.timer; });
  var per={};
  cats.forEach(function(c){ per[c.id]=0; });
  model.days.forEach(function(d){
    var secs=sectionsOf(d.ds);
    d.cats.forEach(function(c){
      var s=secs[c.id]; if(!s) return;
      var m=Math.max(0, Math.round(Number(s.m)||0));
      if(!m) return;
      if(per[c.id]===undefined) per[c.id]=0;
      per[c.id]+=m;
    });
  });
  var total=tot? tot.all : 0, max=1;
  Object.keys(per).forEach(function(k){ if(per[k]>max) max=per[k]; });
  var rows=cats.map(function(c){
    var m=per[c.id]||0, pct=total? Math.round(m/total*100) : 0, w=total? Math.round(m/max*100) : 0;
    return '<tr>'
      +'<td class="nm"><i class="gd'+(isEnglish(c)?'':' other')+'"></i>'+esc(catBase(c))+'</td>'
      +'<td class="'+(m?'has':'dim')+'">'+(m? fmtMin(m) : '–')+'</td>'
      +'<td><div class="bar" title="'+(m?pct+'%':'0%')+'"><i style="width:'+w+'%"></i></div></td>'
      +'<td class="'+(m?'':'dim')+'">'+(m? pct+'%' : '–')+'</td>'
    +'</tr>';
  }).join('');
  if(!rows) rows='<tr><td colspan="4" class="dim">표시할 영역이 없어요</td></tr>';
  return '<div class="tbl-wrap"><table class="tbl">'
    +'<thead><tr><th class="nm">영역</th><th>'+(headLabel||'합계')+'</th><th>비중</th><th>%</th></tr></thead>'
    +'<tbody>'+rows+'</tbody></table></div>';
}

/* ── 하루 보기 ── */
/* #98 주간 요약(월~일) — 기록한 날·책·체험/요리·체크 완료/못함 */
function weekStats(ds){
  var ws=weekStartOf(ds), we=addDays(ws,6);
  var rec=0, done=0, skip=0, i, j;
  for(i=0;i<7;i++){
    var d=addDays(ws,i);
    if(dayHasRecord(d)) rec++;
    var secs=sectionsOf(d);
    Object.keys(secs).forEach(function(k){
      var t=String((secs[k]||{}).t||'');
      for(var q=0;q<t.length;q++){
        var ch=t.charAt(q);
        if(ch===CB_ON) done++; else if(ch===CB_SKIP) skip++;
      }
    });
  }
  var books=(state.bookshelf||[]).filter(function(b){
    return (b.dates||[]).some(function(x){ return x>=ws && x<=we; });
  }).length;
  var expN=0, ev=state.settings.expVisit||{};
  Object.keys(ev).forEach(function(k){ var d=String(ev[k]||''); if(d>=ws && d<=we) expN++; });
  var cookN=(state.settings.recipes||[]).filter(function(r){
    return (r.cookedDates||[]).some(function(x){ return x>=ws && x<=we; });
  }).length;
  return {ws:ws, we:we, rec:rec, books:books, exp:expN, cook:cookN, done:done, skip:skip};
}
function weekCardHTML(ds){
  var w=weekStats(ds);
  return '<section class="card wk-card'+(wkOpen?'':' fold')+'" id="wkCard">'
    +'<button class="wk-head" type="button" data-act="wktoggle" aria-expanded="'+(wkOpen?'true':'false')+'">'
      +'<span class="wk-ttl">📅 이번 주 요약 · '+fmtMD(w.ws)+'~'+fmtMD(w.we)+'</span><span class="wk-cv" aria-hidden="true">▾</span>'
    +'</button>'
    +'<div class="wk-body">'
      +'<div class="wk-cell"><div class="k">기록한 날</div><div class="v">'+w.rec+'<small>/7</small></div></div>'
      +'<div class="wk-cell"><div class="k">읽은 책</div><div class="v">'+w.books+'<small>권</small></div></div>'
      +'<div class="wk-cell"><div class="k">체험·요리</div><div class="v">'+(w.exp+w.cook)+'<small>회</small></div></div>'
      +'<div class="wk-cell'+(w.skip?' skip':'')+'"><div class="k">체크 완료 / ✕</div><div class="v">'+w.done+'<small> / '+w.skip+'</small></div></div>'
    +'</div></section>';
}
function renderDay(){
  var date=selected;
  var secs=sectionsOf(date);
  var cats=visibleCats();
  var items=[];
  cats.forEach(function(c){ var s=secs[c.id]; if(hasContent(s)) items.push({c:c, s:s}); });
  var draft=state.drafts[date];
  var draftHas=!!draft && Object.keys(draft.sections||{}).some(function(k){ return hasContent(draft.sections[k]); });
  /* #144 날짜·영역별 시간·날짜 ⭐는 위 카드(미니 달력 옆)로 옮겼다 — 예전 `read-head` 는 그리지 않는다 */
  var html=weekCardHTML(date);
  if(draftHas){
    html+='<div class="tip"><div class="tx">✏️ <b>저장 전 임시저장본</b>이 있어요. 보기에는 저장한 기록만 보여요.</div>'
      +'<button class="mini-btn" data-act="gowrite">쓰기로</button></div>';
  }
  if(!items.length){
    html+='<div class="card empty"><span class="em">🌱</span><b>이 날은 기록이 아직 없어요</b>배우고 느낀 걸 영역별로 남겨 보세요.<button class="btn soft sm" data-act="gowrite" style="flex:none;padding:0 16px">✏️ 이 날 기록 쓰기</button></div>';
  } else {
    html+=items.map(function(it){ return readSectionHTML(it.c, it.s, date); }).join('');
  }
  var ws=weekStartOf(date), we=addDays(ws,6);
  var weekTotal=0;
  for(var di=0;di<7;di++){ weekTotal+=calcTotals(sectionsOf(addDays(ws,di))).all; }
  if(weekTotal>0){
    html+='<section class="card analysis"><h3>Weekly 결과분석</h3>'
      +'<div class="sub">'+fmtMD(ws)+' ~ '+fmtMD(we)+' · 월~일</div>'
      +weeklyTableHTML(date)+'</section>';
  }
  $('readContent').innerHTML=html;
  pmLayoutAll($('readContent'));   /* #134 사진 여러 장은 원본 비율로 2열 */
}

/* ── 기간 보기 ── */
function renderRangeView(){
  var model=viewModel();
  var tot=modelTotals(model);
  var days=model.days.slice().sort(function(a,b){ return a.ds<b.ds? -1 : (a.ds>b.ds? 1 : 0); });
  var starMode=(model.mode==='star');
  var starFilterPrefix=(viewCat? (catFilterLabel()+' · ') : '')+(model.q? ('‘'+model.q+'’ 검색 · ') : '');
  var html='<div class="rv-head">'
    +'<div class="rv-title">'+esc(starMode? '⭐ 하이라이트 모음' : rangeTitle())+'</div>'
    +'<div class="rv-sub">'+esc(starMode? (starFilterPrefix+'⭐ 하이라이트 '+days.length+'일 · 영역 '+tot.sections+'개'+(tot.photos? ' · 사진 '+tot.photos+'장':'')) : (catFilterLabel()+' · 기록 '+days.length+'일'+(tot.photos? ' · 사진 '+tot.photos+'장':'')))+'</div>'
    +'<div class="sum-chips">'
      +'<span class="sum-chip">영어 총시간 <b>'+fmtMin(tot.en)+'</b></span>'
      +'<span class="sum-chip">영어 외 총시간 <b>'+fmtMin(tot.other)+'</b></span>'
      +'<span class="sum-chip all">전체 총시간 <b>'+fmtMin(tot.all)+'</b></span>'
    +'</div>'
  +'</div>';
  if(!days.length){
    html+= starMode
      ? ((viewCat || model.q)
          ? '<div class="card empty"><span class="em">⭐</span><b>고른 조건에 맞는 하이라이트가 없어요</b>영역 필터를 전체로 돌리거나 검색어를 지워 보세요.<button class="btn soft sm" type="button" data-act="resetfilter" style="flex:none;padding:0 14px">🔄 필터 초기화</button></div>'
          : '<div class="card empty"><span class="em">⭐</span><b>아직 하이라이트한 기록이 없어요</b>보기 화면의 날짜 ⭐나 영역 카드의 ⭐를 누르면 여기에 모여요.</div>')
      : '<div class="card empty"><span class="em">🗓</span><b>이 기간에는 기록이 없어요</b>기간을 바꾸거나 다른 영역을 골라 보세요.</div>';
  } else {
    html+=days.map(function(d){
      var secs=sectionsOf(d.ds);
      var sub=daySubtotal(d.ds, d.cats);
      return '<section class="rv-day">'+dayHeadHTML(d.ds, sub)
        +d.cats.map(function(c){ return readSectionHTML(c, secs[c.id], d.ds); }).join('')
      +'</section>';
    }).join('');
    html+='<section class="card analysis"><h3>기간 결과분석</h3>'
      +'<div class="sub">'+esc(rangeTitle())+' · '+esc(catFilterLabel())+'</div>'
      +modelAnalysisTableHTML(model, tot)
      +'<div class="stats">'+statsHTML({en:tot.en, other:tot.other, all:tot.all})+'</div></section>';
  }
  $('readContent').innerHTML=html;
  pmLayoutAll($('readContent'));   /* #134 사진 여러 장은 원본 비율로 2열 */
  setMeta('기록 '+days.length+'일 · 영역 '+tot.sections+'개'+(tot.photos? ' · 사진 '+tot.photos+'장':''));
}
function setMeta(t){
  var el=$('rangeInfo');
  if(el) el.textContent=t||'';
}
function renderView(){
  if(viewStarOnly){ renderRangeView(); return; }
  if(viewRange==='day'){
    renderDay();
    var n=0, secs=sectionsOf(selected);
    visibleCats().forEach(function(c){ if(hasContent(secs[c.id])) n++; });
    setMeta(n? ('영역 '+n+'개'+(dayPhotoCount(selected)? ' · 사진 '+dayPhotoCount(selected)+'장':'')) : '기록 없음');
    return;
  }
  renderRangeView();
}

/* ── 기간·영역 고르기 ── */
function saveView(){
  state.settings.view={range:viewRange, cat:viewCat, from:rangeFrom, to:rangeTo, star: viewStarOnly?1:0};
  scheduleSave();
}
function loadView(){
  var v=(state.settings && state.settings.view) || {};
  viewRange = /^(day|week|2week|month|lastmonth|custom)$/.test(v.range||'') ? v.range : 'day';
  viewCat = (typeof v.cat==='string')? v.cat : '';
  viewStarOnly = !!v.star;
  rangeFrom = /^\d{4}-\d{2}-\d{2}$/.test(v.from||'')? v.from : '';
  rangeTo = /^\d{4}-\d{2}-\d{2}$/.test(v.to||'')? v.to : '';
  if(viewRange==='custom' && (!rangeFrom || !rangeTo)){ viewRange='day'; rangeFrom=''; rangeTo=''; }
  /* #129 저장된 기간·영역·하이라이트 거르기가 켜져 있으면 보기 상단을 편 채로 연다 */
  if(viewRange!=='day' || viewCat || viewStarOnly) rvFoldOpen=true;
}
function syncRangeUI(){
  var chips=document.querySelectorAll('#rangeChips .rchip');
  Array.prototype.forEach.call(chips, function(b){
    var on=b.getAttribute('data-range')===viewRange;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on? 'true':'false');
  });
  var box=$('rangeCustom');
  if(box) box.hidden = (viewRange!=='custom');
  var sc=$('starOnlyChip');
  if(sc){ sc.classList.toggle('on', viewStarOnly); sc.setAttribute('aria-pressed', viewStarOnly?'true':'false'); }
  if(viewRange==='custom'){
    if($('rangeFrom')) $('rangeFrom').value=rangeFrom||'';
    if($('rangeTo')) $('rangeTo').value=rangeTo||'';
  }
  renderCatChips();
}
function renderCatChips(){
  var el=$('viewCatChips');
  if(!el) return;
  if(!catFilterValid()) viewCat='';
  var html='<button class="cchip'+(viewCat===''?' on':'')+'" data-vcat="" aria-pressed="'+(viewCat===''?'true':'false')+'">전체</button>'
    +'<button class="cchip'+(viewCat==='english'?' on':'')+'" data-vcat="english" aria-pressed="'+(viewCat==='english'?'true':'false')+'">영어 전체</button>';
  visibleCats().forEach(function(c){
    var on=(viewCat===c.id);
    html+='<button class="cchip'+(on?' on':'')+'" data-vcat="'+c.id+'" aria-pressed="'+(on?'true':'false')+'">'+esc(catBase(c))+'</button>';
  });
  html+='<button class="cchip hl-chip'+(viewStarOnly?' on':'')+'" type="button" id="starOnlyChip" data-star-only="1" aria-pressed="'+(viewStarOnly?'true':'false')+'" title="하이라이트만 보기">⭐</button>';
  el.innerHTML=html;
}
function setRange(r){
  if(!/^(day|week|2week|month|lastmonth|custom)$/.test(r)) return;
  viewRange=r;
  if(r==='custom'){
    if(!rangeFrom) rangeFrom=addDays(selected,-6);
    if(!rangeTo) rangeTo=selected;
    if(rangeFrom>rangeTo){ var t=rangeFrom; rangeFrom=rangeTo; rangeTo=t; }
  }
  saveView();
  syncRangeUI();
  renderRead();
  if(r==='custom' && $('rangeFrom')) $('rangeFrom').focus();
}
function setViewCat(id){
  viewCat=id||'';
  saveView();
  renderCatChips();
  renderRead();
}
/* #97 ⭐ 하이라이트만 모아 보기 */
function setStarOnly(flag){
  viewStarOnly=!!flag;
  if(viewStarOnly) rvFoldOpen=true;   /* 필터를 끌 수 있게 패널을 편다 */
  saveView(); syncRangeUI(); syncVtFold(); renderRead();
}
function resetViewFilters(){
  viewRange='day'; viewCat=''; viewStarOnly=false; rangeFrom=''; rangeTo='';
  searchQuery='';
  if($('searchInput')) $('searchInput').value='';
  if($('searchClear')) $('searchClear').hidden=true;
  if($('searchResults')) $('searchResults').hidden=true;
  if($('readContent')) $('readContent').hidden=false;
  saveView(); syncRangeUI(); syncVtFold(); renderRead();
  toast('필터를 초기화했어요', 1500);
}
function applyCustomRange(){
  var f=$('rangeFrom').value, t=$('rangeTo').value;
  if(!f || !t){ toast('시작일과 마지막 날을 모두 골라 주세요'); return; }
  if(f>t){ var tmp=f; f=t; t=tmp; $('rangeFrom').value=f; $('rangeTo').value=t; }
  rangeFrom=f; rangeTo=t;
  if(viewRange!=='custom'){ viewRange='custom'; }
  saveView();
  syncRangeUI();
  renderRead();
}

/* ────────────────────────────── search ────────────────────────────── */
function highlightHTML(text, q){
  if(!q) return esc(text);
  var re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi');
  var out='', last=0, m;
  while((m=re.exec(text))!==null){
    out+=esc(text.slice(last, m.index))+'<mark>'+esc(m[0])+'</mark>';
    last=m.index+m[0].length;
    if(!m[0].length) re.lastIndex++;
  }
  return out+esc(text.slice(last));
}
function snippetHTML(text, q){
  text=stripFmt(text);
  var i=text.toLowerCase().indexOf(q.toLowerCase());
  if(i<0) return esc(text.slice(0,90));
  var start=Math.max(0, i-26), end=Math.min(text.length, i+q.length+60);
  var slice=(start>0?'…':'')+text.slice(start,end)+(end<text.length?'…':'');
  return highlightHTML(slice, q);
}
var searchTimer=null;
function runSearch(){
  var q=searchQuery.trim();
  syncVtFold();
  if(!q){
    $('searchResults').hidden=true;
    $('searchResults').innerHTML='';
    $('readContent').hidden=false;
    renderView();
    return;
  }
  var model=viewModel();
  var totals=modelTotals(model);
  var ql=q.toLowerCase();
  var days=model.days.slice().sort(function(a,b){ return a.ds<b.ds? 1 : (a.ds>b.ds? -1 : 0); });
  $('readContent').hidden=true;
  $('searchResults').hidden=false;
  var html='';
  if(!days.length){
    html='<div class="card no-res">🔍 ‘'+esc(q)+'’ 기록이 없어요.<br><span class="tiny">다른 낱말로 찾아보세요.</span></div>';
  } else {
    var shown=days.slice(0,40);
    html=shown.map(function(d){
      var secs=sectionsOf(d.ds);
      return '<div class="res-group"><div class="res-date"><span>'+fmtFull(d.ds)+'</span><span class="k">'+d.cats.length+'건</span></div>'
        +d.cats.map(function(c){
          var s=secs[c.id];
          var text=stripPhotoMarks(s.t||'');
          var sn = text.toLowerCase().indexOf(ql)>=0
            ? snippetHTML(text, q)
            : '<span class="muted">영역 이름에서 찾았어요</span>';
          var extra=[];
          var m=Math.max(0, Math.round(Number(s.m)||0));
          if(m) extra.push(fmtMin(m));
          if(s.p && s.p.length) extra.push('📷'+s.p.length);
          return '<button class="res-item" data-date="'+d.ds+'" data-cat="'+c.id+'">'
            +'<div class="r1"><span class="cat'+(isEnglish(c)?'':' other')+'">'+esc(catLabel(c))+'</span>'
            +(extra.length? '<span class="tiny muted">'+extra.join(' · ')+'</span>':'')+'</div>'
            +(sn? '<div class="snip">'+sn+'</div>':'')
          +'</button>';
        }).join('')
      +'</div>';
    }).join('');
    if(days.length>shown.length) html+='<div class="no-res tiny">최근 40일치까지 보여드려요</div>';
  }
  $('searchResults').innerHTML=html;
  setMeta('‘'+q+'’ '+days.length+'일 · '+totals.sections+'건');
  syncVtFold();
}
/* #144 📖 보기 상단 — 📝 기록과 같이 달력·`이 날 요약`은 늘 보이고, `🔍 검색·필터`만 아래로 펼친다 */
var rvFoldOpen=false;
function vtFilterActive(){ return !!(String(searchQuery||'').trim() || viewRange!=='day' || viewCat || viewStarOnly); }
function syncReadStarBtn(){
  var b=$('rvStar');
  if(!b) return;
  var on=dayStarred(selected);
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', on? 'true':'false');
  b.title=on? '⭐ 하이라이트에 담김 — 누르면 빼요' : '⭐ 이 날을 하이라이트로';
}
function syncVtFold(){
  var btn=$('rvFoldBtn'), body=$('rvTools'), active=vtFilterActive();
  if(body) body.hidden=!rvFoldOpen;
  if(btn){
    btn.classList.toggle('on', rvFoldOpen);
    btn.setAttribute('aria-expanded', rvFoldOpen? 'true':'false');
    btn.innerHTML='🔍 검색·필터'+(active? '<i class="ffdot" aria-hidden="true"></i>' : '');
    btn.title=active? '검색·기간·영역·⭐ 필터가 켜져 있어요' : '검색·기간·⭐ 하이라이트·복사 / PDF';
  }
  var dt=$('rvTopDate');
  if(dt){
    var hn=holidayName(selected);
    dt.innerHTML=esc(fmtFull(selected))+(hn?' <span class="hol-tag" title="'+esc(hn)+'">'+esc(hn)+'</span>':'');
  }
  syncReadStarBtn();
  syncReadToolsPlacement();
}
/* #81 📝 기록(쓰기) 화면 `🔍 검색·필터` — 영역만 골라 쓰고, 검색어는 📖 보기 검색으로 넘긴다 */
var writeCat='';
var wtFoldOpen=false;
function writeCatValid(){
  if(!writeCat) return true;
  return visibleCats().some(function(c){ return c.id===writeCat; });
}
function writeCats(){
  var cats=visibleCats();
  if(!writeCatValid()) writeCat='';
  if(!writeCat) return cats;
  return cats.filter(function(c){ return c.id===writeCat; });
}
function renderWriteCatChips(){
  var el=$('writeCatChips');
  if(!writeCatValid()) writeCat='';
  var note=$('wtToolsNote');
  if(el){
    var html='<button class="cchip'+(writeCat===''?' on':'')+'" data-wcat="" aria-pressed="'+(writeCat===''?'true':'false')+'">전체</button>';
    visibleCats().forEach(function(c){
      var on=(writeCat===c.id);
      html+='<button class="cchip'+(on?' on':'')+'" data-wcat="'+c.id+'" aria-pressed="'+(on?'true':'false')+'">'+esc(catBase(c))+'</button>';
    });
    el.innerHTML=html;
  }
  if(note){
    if(writeCat){
      var c=catById(writeCat);
      note.textContent='‘'+catBase(c)+'’ 영역만 보는 중 — 다른 영역은 ‘전체’로 돌아오면 그대로 있어요';
    } else {
      note.textContent='영역을 고르면 그 카드만 보여요 · 검색하면 그 날짜 기록으로 넘어가요';
    }
  }
}
function setWriteCat(id){
  writeCat=id||'';
  renderWriteCatChips();
  renderSections();
  syncWtFold();
}
function syncWtFold(){
  var box=$('wtTools'), btn=$('wtFoldBtn');
  if(box) box.hidden=!wtFoldOpen;
  if(btn){
    btn.classList.toggle('on', wtFoldOpen);
    btn.setAttribute('aria-expanded', wtFoldOpen?'true':'false');
    btn.innerHTML='🔍 검색·필터'+(writeCat? '<i class="ffdot" aria-hidden="true"></i>' : '');
    btn.title=writeCat? '영역 필터가 켜져 있어요' : '';
  }
}
function writeSearchGo(){
  var inp=$('wSearchInput');
  var q=inp? String(inp.value||'').trim() : '';
  if(!q){ if(inp) inp.focus(); toast('찾을 단어를 넣어 주세요', 1800); return; }
  searchQuery=q;
  if($('searchInput')) $('searchInput').value=q;
  if($('searchClear')) $('searchClear').hidden=false;
  /* 보기에 걸어 둔 기간·영역 거르기가 검색 결과를 가리지 않게 풀어 둔다 */
  viewRange='day'; viewCat=''; saveView(); syncRangeUI();
  rvFoldOpen=true;            /* #129 검색창·필터가 보이게 보기 상단을 편다 */
  switchTab('read');          /* 📖 보기 검색과 같은 결과 — 그 날짜 결과를 누르면 그 날로 이동 */
}
function renderRead(){
  if(activeTab!=='read') return;
  if(!catFilterValid()) viewCat='';
  if(!catFilterValid()) viewCat='';
  renderCumStats();
  renderMiniSummary();
  renderReadDateBar();
  syncVtFold();
  var q=searchQuery.trim();
  if(q){ runSearch(); return; }
  $('searchResults').hidden=true;
  $('searchResults').innerHTML='';
  $('readContent').hidden=false;
  renderView();
}
/* ── #73 왼쪽 요약의 영역 줄 → 그 영역 카드로 / #74 보기 카드 두 번 두드리기 → 기록 화면 ── */
function cssEsc(v){
  var s=String(v||'');
  if(window.CSS && CSS.escape) return CSS.escape(s);
  return s.replace(/["\\]/g,'\\$&');
}
function sectionScrollTarget(cid){
  if(!cid) return null;
  if(activeTab==='read'){
    var list=document.querySelectorAll('#readContent .read-sec[data-rcat="'+cssEsc(cid)+'"]');
    for(var i=0;i<list.length;i++){ if(list[i].getAttribute('data-rdate')===selected) return list[i]; }
    return list.length? list[0] : null;
  }
  if(activeTab==='write') return document.querySelector('#sections .sec[data-cat="'+cssEsc(cid)+'"]');
  return null;
}
function flashEl(el){
  if(!el) return;
  el.classList.remove('sec-flash');
  void el.offsetWidth;
  el.classList.add('sec-flash');
  setTimeout(function(){ el.classList.remove('sec-flash'); }, 1300);
}
function smoothTo(el){
  if(!el) return;
  try{ el.scrollIntoView({behavior:'smooth', block:'start'}); }
  catch(e){ try{ el.scrollIntoView(); }catch(e2){} }
}
function goToSection(cid){
  var el=sectionScrollTarget(cid);
  if(!el){ toast('이 화면에서 그 영역을 찾지 못했어요', 2200); return false; }
  smoothTo(el);
  if(activeTab==='write') flashEl(el);
  return true;
}
/* 두드린 자리의 글자 위치를 저장 글자 기준 오프셋으로 어림한다 (-1이면 못 찾음) */
function readTapTextOffset(e, sec){
  try{
    var x=e.clientX, y=e.clientY, r=null;
    if(document.caretRangeFromPoint) r=document.caretRangeFromPoint(x, y);
    else if(document.caretPositionFromPoint){ var p=document.caretPositionFromPoint(x, y); if(p) r={startContainer:p.offsetNode, startOffset:p.offset}; }
    if(!r || !r.startContainer) return -1;
    var txtEl=sec.querySelector('.txt');
    if(!txtEl || !txtEl.contains(r.startContainer)) return -1;
    var node=r.startContainer;
    if(node.nodeType!==3) return -1;
    var full=String(node.nodeValue||''), off=Math.max(0, Math.min(r.startOffset||0, full.length));
    var ls=full.lastIndexOf('\n', off-1)+1;
    var le=full.indexOf('\n', ls); if(le<0) le=full.length;
    var lineText=full.slice(ls, le), prefix=full.slice(ls, off);
    var head=lineText.replace(/^\s+/,'');
    if(!head) return -1;
    var cid=sec.getAttribute('data-rcat')||'';
    var ds=sec.getAttribute('data-rdate')||selected;
    var raw=String(((sectionsOf(ds)||{})[cid]||{}).t||'');
    var lead=lineText.length-head.length;
    for(var n=Math.min(18, head.length); n>=3; n--){
      var probe=head.slice(0, n);
      var idx=raw.indexOf(probe);
      if(idx>=0) return Math.max(0, Math.min(raw.length, idx + Math.max(0, prefix.length-lead)));
    }
    return -1;
  }catch(err){ return -1; }
}
/* #74 보기 모드에서 그 영역 카드로 거슬러 올라가 기록 화면을 열고 커서를 둔다 */
function openWriteAtSection(cid, pos, dateStr){
  var ds=(/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr||'')))? dateStr : selected;
  if(ds!==selected) selectDate(ds);
  if(!current || current.date!==selected) loadEditor(selected);
  if(activeTab!=='write') switchTab('write');
  setTimeout(function(){
    var art=sectionScrollTarget(cid);
    if(!art){ toast('그 영역 칸을 찾지 못했어요', 2000); return; }
    var ed=art.querySelector('.sec-text');
    smoothTo(art);
    flashEl(art);
    if(ed){
      try{ ed.focus({preventScroll:true}); }catch(err){ ed.focus(); }
      var at=(pos>=0)? pos : String((ensureSec(cid)||{}).t||'').length;
      try{ if(typeof richSetCaretByOffset==='function') richSetCaretByOffset(ed, at); }catch(err){}
      setTimeout(function(){ try{ ed.focus({preventScroll:true}); }catch(err){} }, 90);
    }
    toast('📝 기록 화면으로 왔어요', 1800);
  }, 70);
}
var readTap={t:0, x:0, y:0, key:''};
function readSecTapHandler(e){
  if(activeTab!=='read') return;
  var t=e.target;
  if(!t || !t.closest) return;
  /* 체크박스·사진·버튼·링크 같은 누를 것들은 두 번 두드리기에서 제외 */
  if(t.closest('button,a,input,textarea,select,label,summary,.cb-g,[data-act],[data-cbx]')) return;
  var sec=t.closest('#readContent .read-sec');
  if(!sec) return;
  var cid=sec.getAttribute('data-rcat')||'';
  if(!cid) return;
  var now=Date.now(), x=e.clientX||0, y=e.clientY||0;
  var twice=(now-readTap.t<340 && Math.abs(x-readTap.x)<34 && Math.abs(y-readTap.y)<34 && readTap.key===cid);
  readTap={t:now, x:x, y:y, key:cid};
  if(!twice) return;
  readTap.t=0;
  var pos=readTapTextOffset(e, sec);
  openWriteAtSection(cid, pos, sec.getAttribute('data-rdate'));
}
/* ────────────────────────────── lightbox ────────────────────────────── */
var lbPids=[], lbIdx=0;
/* #114 확대·이동(팬) — 배율 lbZ.s, 이동 lbZ.tx·lbZ.ty(px, 화면 중심 기준). 사진을 바꾸면 1배로 돌아간다 */
var lbZ={s:1, tx:0, ty:0}, lbZMax=4.5;
var lbZSw=0;                                  /* 스와이프 중 임시 가로 이동(1배에서만) */
var lbPtrs={}, lbPinch=null, lbPan=null, lbTap=null, lbTouchAt=0;
function lbZoomed(){ return lbZ.s>1.01; }
function lbZApply(anim){
  var im=$('lbImg'); if(!im) return;
  im.style.transition = anim? 'transform .18s ease' : 'none';
  im.style.transform = 'translate3d('+Math.round(lbZ.tx+lbZSw)+'px,'+Math.round(lbZ.ty)+'px,0) scale('+(Math.round(lbZ.s*1000)/1000)+')';
  var lbx=$('lightbox'); if(lbx) lbx.classList.toggle('zoomed', lbZoomed());
  var b=$('lbZoom');
  if(b){ b.textContent = lbZoomed()? '⤢ 원래대로' : '⤢ 확대'; b.setAttribute('aria-pressed', lbZoomed()? 'true':'false'); b.setAttribute('aria-label', lbZoomed()? '원래 크기로 보기' : '사진 확대'); }
}
function lbZClamp(){
  var im=$('lbImg'); if(!im) return;
  var W=window.innerWidth||0, H=window.innerHeight||0;
  var w=im.offsetWidth||0, h=im.offsetHeight||0;
  var mx=Math.max(0, (w*lbZ.s-W)/2), my=Math.max(0, (h*lbZ.s-H)/2);
  if(lbZ.tx>mx) lbZ.tx=mx; else if(lbZ.tx<-mx) lbZ.tx=-mx;
  if(lbZ.ty>my) lbZ.ty=my; else if(lbZ.ty<-my) lbZ.ty=-my;
}
function lbZoomTo(s2, cx, cy, anim){
  if(!(s2>1)) s2=1;
  if(s2>lbZMax) s2=lbZMax;
  if(s2<=1){ lbZ.s=1; lbZ.tx=0; lbZ.ty=0; }
  else{
    var W=window.innerWidth||0, H=window.innerHeight||0;
    var px=(cx==null? W/2 : cx), py=(cy==null? H/2 : cy);
    var k=s2/lbZ.s;                     /* 손가락(또는 마우스) 아래 점을 그 자리에 붙잡고 확대 */
    lbZ.tx=(px-W/2)-((px-W/2)-lbZ.tx)*k;
    lbZ.ty=(py-H/2)-((py-H/2)-lbZ.ty)*k;
    lbZ.s=s2;
    lbZClamp();
  }
  lbZApply(anim);
}
function lbDblScale(){
  var im=$('lbImg');
  var w=(im&&im.offsetWidth)||1, h=(im&&im.offsetHeight)||1;
  var W=window.innerWidth||1, H=window.innerHeight||1;
  var cover=Math.max(W/w, H/h);        /* 화면을 꽉 채우는 배율 — 작은 사진은 더 크게, 큰 사진은 2.2배 */
  var s=Math.max(2.2, cover*1.2);
  return s>lbZMax? lbZMax : s;
}
function lbToggleZoom(cx, cy){
  if(lbZoomed()) lbZoomTo(1, null, null, true);
  else lbZoomTo(lbDblScale(), cx, cy, true);
}
function lbResetImg(anim){
  lbZ={s:1, tx:0, ty:0}; lbZSw=0; lbPinch=null; lbPan=null; lbTap=null;
  lbZApply(anim);
}
function renderLightbox(){
  var id=lbPids[lbIdx];
  var url=id? PhotoStore.url(id) : '';
  if(url) $('lbImg').src=url; else $('lbImg').removeAttribute('src');
  $('lbCount').textContent = lbPids.length? (lbIdx+1)+' / '+lbPids.length : '';
  $('lbPrev').hidden = lbIdx<=0;
  $('lbNext').hidden = lbIdx>=lbPids.length-1;
  lbResetImg(false);
}
function openLightbox(pids, idx){
  lbPids=(pids||[]).filter(function(id){ return PhotoStore.url(id); });
  if(!lbPids.length) return;
  lbIdx=Math.max(0, Math.min(idx||0, lbPids.length-1));
  renderLightbox();
  $('lightbox').hidden=false;
  document.body.style.overflow='hidden';
  if(!HIST.restoring) histPushNav();
}
function closeLightbox(internal){
  var wasOpen=!$('lightbox').hidden;
  $('lightbox').hidden=true;
  if(!sheetEl) document.body.style.overflow='';
  if(internal || !wasOpen || HIST.restoring || HIST.closing) return;
  var st=history.state;
  if(st && st.ldy && st.sheet==='lightbox'){
    HIST.closing=true;
    try{ history.back(); return; }catch(e){ HIST.closing=false; }
  }
  HIST.closing=false;
}
function lbStep(n){
  var next=lbIdx+n;
  if(next<0 || next>=lbPids.length) return;
  lbIdx=next; renderLightbox();
}
/* #101 좌우 스와이프 — 같은 목록(lbPids)의 이전·다음 사진. 터치·마우스 드래그 모두
   #114 확대(1배 초과) 중에는 한 손가락이 팬(이동)이 되고 스와이프는 잠시 꺼진다 */
var lbSw=null, lbSwipedAt=0;
function lbPtrList(){
  var a=[]; for(var k in lbPtrs){ if(lbPtrs.hasOwnProperty(k)) a.push(lbPtrs[k]); } return a;
}
function lbSwStart(e){
  if(!e || (e.target && e.target.closest && e.target.closest('button'))) return;
  if(e.pointerType==='mouse' && e.button!==0) return;
  if(lbPids.length<2){ lbSw=null; return; }
  lbSw={x0:e.clientX, y0:e.clientY, x:e.clientX, y:e.clientY, id:e.pointerId, horiz:false};
  lbZSw=0; lbZApply(false);
}
function lbSwMove(e){
  var d=lbSw; if(!d) return;
  if(d.id!=null && e.pointerId!=null && e.pointerId!==d.id) return;
  var dx=e.clientX-d.x0, dy=e.clientY-d.y0;
  if(!d.horiz){
    if(Math.abs(dy)>16 && Math.abs(dy)>Math.abs(dx)){ lbSw=null; return; }   /* 세로 손짓은 그대로 */
    if(Math.abs(dx)<12 || Math.abs(dx)<=Math.abs(dy)*1.2) return;
    d.horiz=true;
  }
  d.x=e.clientX; d.y=e.clientY;
  var edge=((dx>0 && lbIdx<=0) || (dx<0 && lbIdx>=lbPids.length-1));
  lbZSw=Math.round(edge? dx*0.32 : dx);
  lbZApply(false);
}
function lbSwEnd(sw){
  var d=sw||lbSw; lbSw=null;
  if(!d){ return false; }
  if(!d.horiz){ lbZSw=0; lbZApply(false); return false; }
  var dx=d.x-d.x0;
  lbSwipedAt=Date.now();
  var need=Math.max(34, Math.min(80, (window.innerWidth||360)*0.12));
  lbZSw=0; lbZApply(true);
  if(dx<=-need && lbIdx<lbPids.length-1) lbStep(1);
  else if(dx>=need && lbIdx>0) lbStep(-1);
  return true;
}
/* #114 두 손가락 핀치 — 두 점 사이 거리·가운데 점을 기준으로 배율·이동을 함께 계산 */
function lbPinchStart(){
  var a=lbPtrList(); if(a.length<2){ lbPinch=null; return; }
  var p1=a[0], p2=a[1];
  var d=Math.sqrt((p1.x-p2.x)*(p1.x-p2.x)+(p1.y-p2.y)*(p1.y-p2.y))||1;
  lbPinch={d0:d, s0:lbZ.s, tx0:lbZ.tx, ty0:lbZ.ty, mx0:(p1.x+p2.x)/2, my0:(p1.y+p2.y)/2};
  lbSw=null; lbZSw=0; lbPan=null;
}
function lbPinchMove(){
  var p=lbPinch; if(!p) return;
  var a=lbPtrList(); if(a.length<2) return;
  var p1=a[0], p2=a[1];
  var d=Math.sqrt((p1.x-p2.x)*(p1.x-p2.x)+(p1.y-p2.y)*(p1.y-p2.y))||1;
  var s2=p.s0*(d/p.d0);
  if(s2>lbZMax) s2=lbZMax;
  if(s2<1) s2=1;
  lbZ.s=s2;
  if(s2<=1.001){ lbZ.s=1; lbZ.tx=0; lbZ.ty=0; }
  else{
    var W=window.innerWidth||0, H=window.innerHeight||0;
    var mx=(p1.x+p2.x)/2, my=(p1.y+p2.y)/2;
    var ux=(p.mx0-W/2-p.tx0)/p.s0, uy=(p.my0-H/2-p.ty0)/p.s0;
    lbZ.tx=(mx-W/2)-ux*s2;
    lbZ.ty=(my-H/2)-uy*s2;
    lbZClamp();
  }
  lbZApply(false);
}
function lbPanMove(e){
  var p=lbPan; if(!p) return;
  var dx=e.clientX-p.x0, dy=e.clientY-p.y0;
  p.mv=Math.max(p.mv||0, Math.abs(dx)+Math.abs(dy));
  lbZ.tx=p.tx0+dx; lbZ.ty=p.ty0+dy;
  lbZClamp(); lbZApply(false);
}
function lbTapHandle(x, y){
  var now=Date.now();
  if(lbTap && now-lbTap.t<340 && Math.abs(x-lbTap.x)<32 && Math.abs(y-lbTap.y)<32){
    lbTap=null; lbSwipedAt=now; lbToggleZoom(x, y);
  } else lbTap={x:x, y:y, t:now};
}
function lbPtrDown(e){
  if(e.pointerType==='mouse' && e.button!==0) return;
  var onBtn=!!(e.target && e.target.closest && e.target.closest('button'));
  if(onBtn && e.pointerType!=='touch' && e.pointerType!=='pen') return;
  if(e.pointerType==='touch' || e.pointerType==='pen') lbTouchAt=Date.now();
  lbPtrs[e.pointerId]={x:e.clientX, y:e.clientY, x0:e.clientX, y0:e.clientY, t:Date.now(), type:e.pointerType, btn:onBtn};
  if(lbPtrList().length>=2){ lbPinchStart(); return; }
  if(onBtn) return;
  if(lbZoomed()){ lbPan={x0:e.clientX, y0:e.clientY, tx0:lbZ.tx, ty0:lbZ.ty, mv:0}; lbSw=null; lbZSw=0; }
  else lbSwStart(e);
}
function lbPtrMove(e){
  var p=lbPtrs[e.pointerId]; if(!p) return;
  p.x=e.clientX; p.y=e.clientY;
  if(lbPinch){ lbPinchMove(); return; }
  if(lbPtrList().length>=2){ lbPinchStart(); lbPinchMove(); return; }
  if(p.btn) return;
  if(lbPan){ lbPanMove(e); return; }
  if(lbZoomed()){ lbSw=null; lbZSw=0; lbPan={x0:e.clientX, y0:e.clientY, tx0:lbZ.tx, ty0:lbZ.ty, mv:0}; return; }
  if(!lbSw){ lbSwStart(e); if(lbSw) lbSwMove(e); return; }
  lbSwMove(e);
}
function lbPtrUp(e, cancel){
  var p=lbPtrs[e.pointerId]; if(!p) return;
  var cx=(p.x!=null? p.x : e.clientX), cy=(p.y!=null? p.y : e.clientY);
  var moved=cancel? 999 : Math.sqrt((cx-p.x0)*(cx-p.x0)+(cy-p.y0)*(cy-p.y0));
  var dur=Date.now()-p.t;
  delete lbPtrs[e.pointerId];
  var n=lbPtrList().length;
  if(lbPinch){
    if(n<2){
      lbPinch=null; lbSwipedAt=Date.now(); lbSw=null;
      if(lbZ.s<1.06){ lbZ.s=1; lbZ.tx=0; lbZ.ty=0; }
      lbZClamp(); lbZApply(true);
      if(n===1 && lbZoomed()){ var r=lbPtrList()[0]; lbPan={x0:r.x, y0:r.y, tx0:lbZ.tx, ty0:lbZ.ty, mv:0}; }
    }
    return;
  }
  if(lbPan){
    lbPan=null;
    if(moved>6) lbSwipedAt=Date.now();
    lbZClamp(); lbZApply(true);
  }
  if(lbSw){ var hz=lbSw.horiz; lbSwEnd(lbSw); if(hz) return; }
  if(!cancel && !p.btn && moved<12 && dur<450 && (p.type==='touch' || p.type==='pen')) lbTapHandle(cx, cy);
}

/* ────────────────────────────── copy ────────────────────────────── */
function buildViewText(model){
  var title = model.mode==='search'? '‘'+model.q+'’ 검색 결과' : (model.mode==='star'? '⭐ 하이라이트 모음' : rangeTitle());
  var tot=modelTotals(model);
  var lines=[];
  lines.push('📓 '+childLabel()+' · '+title);
  if(viewCat) lines.push('영역: '+catFilterLabel());
  if(!model.days.length){
    lines.push('');
    lines.push('기록이 없어요.');
    return lines.join('\n');
  }
  lines.push('');
  var days=model.days.slice().sort(function(a,b){ return a.ds<b.ds? -1 : (a.ds>b.ds? 1 : 0); });
  days.forEach(function(d){
    var secs=sectionsOf(d.ds);
    var sub=daySubtotal(d.ds, d.cats);
    lines.push('■ '+fmtFull(d.ds)+(sub.all? ' · 전체 '+fmtMin(sub.all) : ''));
    d.cats.forEach(function(c){
      var s=secs[c.id];
      if(isPrivate(c)) return;              /* 비공개 메모는 복사본에 담지 않는다 */
      var m=Math.max(0, Math.round(Number(s.m)||0));
      lines.push('· '+catLabel(c)+(m? ' ('+fmtMin(m)+')':''));
      if(s.t && s.t.trim()) lines.push(stripFmt(stripPhotoMarks(s.t)).trim());
      if(s.p && s.p.length) lines.push('📷 사진 '+s.p.length+'장');
    });
    lines.push('');
  });
  lines.push('⏱ 영어 '+fmtMin(tot.en)+' / 영어 외 '+fmtMin(tot.other)+' / 전체 '+fmtMin(tot.all));
  return lines.join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
function copyText(t){
  var done=function(){ toast('전체 내용을 복사했어요 ✅'); };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(t).then(done).catch(function(){ legacyCopy(t) ? done() : toast('복사가 안 됐어요. 화면을 길게 눌러 복사해 주세요'); });
  } else {
    legacyCopy(t) ? done() : toast('복사가 안 됐어요. 화면을 길게 눌러 복사해 주세요');
  }
}
function legacyCopy(t){
  try{
    var ta=document.createElement('textarea');
    ta.value=t;
    ta.style.position='fixed'; ta.style.top='0'; ta.style.left='0'; ta.style.opacity='0';
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    var ok=document.execCommand('copy');
    ta.remove();
    return ok;
  }catch(e){ return false; }
}

/* ────────────────────────────── PDF 저장 (인쇄) ──────────────────────────────
   외부 라이브러리 없이 @media print 서식 + window.print()만 쓴다.
   지금 화면에 보이는 기간·영역(또는 검색 결과)을 #printArea에 A4 문서로 만들고
   window.print()로 인쇄한다. afterprint 뒤에는 화면을 원래대로 되돌린다. */
var printGuard=null, printRestore=null;

function isPrinting(){
  return document.body.classList.contains('print-doc');
}
function whenImagesReady(root){
  var imgs = root ? Array.prototype.slice.call(root.querySelectorAll('img')) : [];
  var waits=[];
  imgs.forEach(function(im){
    if(im.complete && im.naturalWidth) return;
    waits.push(new Promise(function(res){
      var done=function(){ im.removeEventListener('load',done); im.removeEventListener('error',done); res(); };
      im.addEventListener('load',done);
      im.addEventListener('error',done);
    }));
  });
  if(!waits.length) return Promise.resolve();
  return Promise.race([Promise.all(waits), new Promise(function(res){ setTimeout(res, 1800); })]);
}
function firePrint(container){
  whenImagesReady(container).then(function(){
    setTimeout(function(){
      if(!isPrinting()) return;
      printGuard=setTimeout(endPrint, 30000);   /* afterprint가 안 오는 브라우저용 안전장치 */
      try{ window.print(); }
      catch(e){ endPrint(); toast('인쇄 창을 열지 못했어요. 브라우저 메뉴의 ‘인쇄’를 써 주세요'); }
    }, 60);
  });
}
function endPrint(){
  if(printGuard){ clearTimeout(printGuard); printGuard=null; }
  var was=isPrinting();
  document.body.classList.remove('print-doc');
  if(!was) return;
  var restore=printRestore; printRestore=null;
  if(restore){ try{ restore(); }catch(e){ console.warn('print restore failed', e); } }
}
function buildPrintHTML(model){
  var tot=modelTotals(model);
  var days=model.days.slice();
  if(model.mode==='search' && days.length>40){
    /* 화면과 같이 최근 40일치까지만 인쇄한다 */
    days.sort(function(a,b){ return a.ds<b.ds? 1 : (a.ds>b.ds? -1 : 0); });
    days=days.slice(0,40);
  }
  days.sort(function(a,b){ return a.ds<b.ds? -1 : (a.ds>b.ds? 1 : 0); });
  var title = model.mode==='search' ? '‘'+model.q+'’ 검색 결과' : (model.mode==='star'? '⭐ 하이라이트 모음' : (rangeTitle()+' 학습노트'));
  var sub = (model.mode==='search'? '전체 기간 검색 · ' : (model.mode==='star'? '⭐ 별표한 날 · ' : ''))
    +'기록 '+days.length+'일 · '+catFilterLabel()
    +' · 영어 '+fmtMin(tot.en)+' / 영어 외 '+fmtMin(tot.other)+' / 전체 '+fmtMin(tot.all);
  var html='<header class="pa-head">'
    +'<div class="pa-kicker">'+esc(childLabel())+' · 학습·성장 다이어리</div>'
    +'<h1 class="pa-title">'+esc(title)+'</h1>'
    +'<div class="pa-sub">'+esc(sub)+'</div>'
  +'</header>';
  html+=days.map(function(d){
    var secs=sectionsOf(d.ds);
    var sub2=daySubtotal(d.ds, d.cats);
    return '<section class="pa-day">'+dayHeadHTML(d.ds, sub2)
      +d.cats.map(function(c){ return readSectionHTML(c, secs[c.id]); }).join('')
    +'</section>';
  }).join('');
  var single = (model.mode==='range' && days.length===1 && viewRange==='day' && !viewCat);
  if(single){
    var ds=days[0].ds, secs=sectionsOf(ds);
    html+='<section class="analysis"><h3>Today 결과분석</h3>'
      +'<div class="sub">'+fmtShort(ds)+' · 저장된 기록 기준</div>'
      +analysisTableHTML(secs)
      +'<div class="stats">'+statsHTML(calcTotals(secs))+'</div></section>';
    var ws=weekStartOf(ds), weekTotal=0;
    for(var i=0;i<7;i++){ weekTotal+=calcTotals(sectionsOf(addDays(ws,i))).all; }
    if(weekTotal>0){
      html+='<section class="analysis"><h3>Weekly 결과분석</h3>'
        +'<div class="sub">'+fmtMD(ws)+' ~ '+fmtMD(addDays(ws,6))+' · 월~일</div>'
        +weeklyTableHTML(ds)+'</section>';
    }
  } else if(days.length){
    var aHead = model.mode==='search'? '검색 결과 분석' : (viewRange==='day'? 'Today 결과분석' : '기간 결과분석');
    var aSub = model.mode==='search'? (title+' · 기록 '+days.length+'일')
      : (viewRange==='day'? (fmtShort(days[0].ds)+' · '+catFilterLabel()) : (title+' · '+catFilterLabel()+' · 기록 '+days.length+'일'));
    html+='<section class="analysis"><h3>'+aHead+'</h3>'
      +'<div class="sub">'+esc(aSub)+'</div>'
      +modelAnalysisTableHTML(model, tot)
      +'<div class="stats">'+statsHTML({en:tot.en, other:tot.other, all:tot.all})+'</div></section>';
  }
  html+='<div class="pa-foot"><span>'+esc(childLabel())+'</span><span>'+esc(title)+' · '+fmtFull(todayStr())+' 출력</span></div>';
  return html;
}
function doPrintView(){
  if(isPrinting()) return;
  var model=viewModel();
  if(!model.days.length){ toast('지금 화면에 저장된 기록이 없어요'); return; }
  var pa=$('printArea');
  if(!pa) return;
  pa.innerHTML=buildPrintHTML(model);
  document.body.classList.add('print-doc');
  printRestore=function(){ pa.innerHTML=''; };
  firePrint(pa);
  var label = model.mode==='search'? '검색 결과' : (viewRange==='day'? fmtShort(selected)+' 기록' : rangeTitle());
  toast(label+' PDF · 인쇄 창에서 ‘PDF로 저장’을 골라 주세요', 3600);
}
/* ────────────────────────────── sheet ────────────────────────────── */
var sheetEl=null, sheetKey='';
/* ── 뒤로가기(폰·브라우저) — 앱이 바로 꺼지지 않게: 열린 시트 닫기 → 이전 탭·날짜 ── */
var HIST={restoring:false, warned:false, closing:false, lastNoop:0};
function navSnap(){
  var lb=($('lightbox') && !$('lightbox').hidden)? 'lightbox' : '';
  return {ldy:1, tab:activeTab, date:selected, sheet: sheetEl? (sheetKey||'sheet') : lb,
    kid: kidOpen? kidTab : '',
    memo: (kidOpen && kidTab==='memo' && memoOpenId)? memoOpenId : ''};
}
function histPushNav(){
  if(HIST.restoring) return;
  try{ history.pushState(navSnap(), ''); }catch(e){}
}
function histReplaceNav(){
  if(HIST.restoring) return;
  try{ history.replaceState(navSnap(), ''); }catch(e){}
}
function histBase(){
  try{ history.replaceState({ldy:1, base:true, tab:activeTab, date:selected, sheet:'', kid: kidOpen? kidTab:''}, ''); }catch(e){}
}
function applyNavState(s){
  var changed=false;
  HIST.restoring=true;
  try{
    if($('lightbox') && !$('lightbox').hidden && s.sheet!=='lightbox'){ closeLightbox(true); changed=true; }
    if(sheetEl && !s.sheet){ closeSheet(true); changed=true; }
    var wantKid=String(s.kid||'');
    if(wantKid !== (kidOpen? kidTab : '')){
      if(wantKid){ kidOpen=true; kidTab=kidTabName(wantKid); renderKid(); }
      else hideKidPage();
      changed=true;
    }
    if(s.tab && /^(write|read|quest)$/.test(String(s.tab)) && s.tab!==activeTab){ switchTab(s.tab); changed=true; }
    if(typeof s.memo==='string' && (s.memo||'')!==memoOpenId && kidOpen && kidTab==='memo'){
      memoOpenId=s.memo||''; renderMemo(); changed=true;
    }
    if(s.date && s.date!==selected){ selectDate(s.date); changed=true; }
  }catch(e){ /* 복원 중 오류는 화면을 망가뜨리지 않게 넘긴다 */ }
  HIST.restoring=false;
  HIST.closing=false;
  return changed;
}
function histSentinel(){
  try{ history.pushState({ldy:1, base:true, tab:activeTab, date:selected, sheet:'', kid: kidOpen? kidTab:''}, ''); }catch(e){}
}
function bindHistory(){
  window.addEventListener('popstate', function(e){
    var s=e.state;
    if(!s || !s.ldy) return;       /* 이전 문서로 넘어가는 것은 막을 수 없다 */
    var changed=applyNavState(s);
    HIST.warned=false;
    if(!changed && s.base){
      /* 이미 첫 화면 — 바로 나가면 앱이 궜진 것처럼 보이니 한 번 더 누르라고 알린다 */
      var now=Date.now();
      if(HIST.lastNoop && now-HIST.lastNoop<2500){
        HIST.lastNoop=0;
        try{ history.back(); }catch(_){}
        return;
      }
      HIST.lastNoop=now;
      histSentinel();
      toast('한 번 더 누르면 앱을 닫아요', 1800);
      return;
    }
    HIST.lastNoop=0;
  });
}
/* 사용자가 시트를 닫을 때: 방금 쌓은 history 한 칸을 되돌려 앱 화면으로 돌아간다 */
function closeSheetUI(){
  if(!sheetEl) return;
  if(HIST.restoring){ closeSheet(true); return; }
  if(HIST.closing) return;
  var st=history.state;
  if(st && st.ldy && st.sheet && !st.base){
    HIST.closing=true;
    try{ history.back(); return; }catch(e){ HIST.closing=false; }
  }
  closeSheet(true);
}
function openSheet(html, mount, key){
  var wasOpen=!!sheetEl;
  closeSheet(true);
  refreshAfterCatChange();
  var b=document.createElement('div');
  b.className='backdrop';
  b.innerHTML='<div class="sheet" role="dialog" aria-modal="true">'+html+'</div>';
  document.body.appendChild(b);
  sheetEl=b; sheetKey=key||'sheet';
  b.__openedAt=Date.now();
  b.addEventListener('click', function(e){
    /* 방금 연 시트가 같은 손가락·마우스의 남은 클릭으로 곧바로 닫히지 않게 */
    if(Date.now()-b.__openedAt<450) return;
    if(e.target===b) closeSheetUI();
  });
  Array.prototype.forEach.call(b.querySelectorAll('[data-close]'), function(x){
    x.addEventListener('click', function(){ closeSheetUI(); });
  });
  document.body.style.overflow='hidden';
  if(mount) mount(b);
  if(wasOpen) histReplaceNav(); else histPushNav();
}
function closeSheet(internal){
  var had=!!sheetEl;
  if(sheetEl){ sheetEl.remove(); sheetEl=null; }
  sheetKey='';
  document.body.style.overflow='';
  HIST.closing=false;
  /* 저장·삭제처럼 코드로 시트를 닫았을 때도 history에 '열린 시트' 기록이 남지 않게 맞춰 둔다 */
  if(had && !HIST.restoring) histReplaceNav();
}


/* ────────────────────────────── 🧒 아이 페이지 (래니😚 → 📏 성장 · 📝 메모장 · 🧭 체험) ────────────────────────────── */
var kidOpen=false, kidTab='growth';
/* #170 📚 책장 · 🍳 음식도 래니😚 페이지 안 탭이 됐다 (메인 탭은 기록·퀘스트 2개) */
var KID_TABS={growth:1, memo:1, exp:1, shelf:1, food:1};
var KID_ORDER=['growth','memo','exp','shelf','food'];
var KID_SUB={exp:'잠수네 체험·캠프 모음', shelf:'📚 책장 · 🎬 영상 모음', food:'🍳 레시피 모음'};
function kidTabName(t){ return KID_TABS[t]? t : 'growth'; }
function kidCap(t){ return t.charAt(0).toUpperCase()+t.slice(1); }
function kidPaneOf(t){ return $('kidPane'+kidCap(t)); }
function kidTabOf(t){ return $('kidTab'+kidCap(t)); }
function kidScrollTop(){ var kb=$('kidPage')? $('kidPage').querySelector('.kid-body') : null; if(kb) kb.scrollTop=0; }
function renderKid(){
  var pg=$('kidPage'); if(!pg) return;
  pg.hidden=!kidOpen;
  if(!kidOpen) return;
  kidTab=kidTabName(kidTab);
  KID_ORDER.forEach(function(k){
    var btn=kidTabOf(k), on=(kidTab===k);
    if(btn){ btn.classList.toggle('on', on); btn.setAttribute('aria-selected', on?'true':'false'); }
    var pane=kidPaneOf(k);
    if(pane) pane.hidden=!on;
  });
  var nm=(CLOUD.session && state.child.name)||'우리 아이';   /* #193 로그인 전에는 이름 숨김 */
  if($('kidName')) $('kidName').textContent=nm+'😚';
  var latest=gLatest(), mo=latest? gMonthsOn(latest.date) : null;
  var sub=[state.child.grade||'', mo!=null? '만 '+gAgeText(mo) : '', '기록 '+growthList().length+'개'].filter(Boolean).join(' · ');
  if($('kidSub')) $('kidSub').textContent=KID_SUB[kidTab]||sub;
  if(kidTab==='growth') renderGrowth();
  else if(kidTab==='exp') renderExp();
  else if(kidTab==='shelf'){ if($('view-shelf')) $('view-shelf').hidden=false; renderShelf(); }
  else if(kidTab==='food'){ if($('view-food')) $('view-food').hidden=false; renderFood(); }
  else { if($('view-memo')) $('view-memo').hidden=false; renderMemo(); }
  kidNavSave();
}
function showKidPage(tab){
  if(activeTab==='write') flushAutoSave();   /* #130 다른 화면으로 넘어가기 전에 쓰던 글 확정 */
  var was=kidOpen;
  kidOpen=true;
  kidTab=kidTabName(tab);
  if(kidTab==='memo') memoOpenId='';
  if(kidTab==='exp') memoOpenId='';
  if(!was) histPushNav(); else histReplaceNav();   /* #170 먼저 history 칸을 만든 뒤 그리기 — 연 직후 주소(#책장)가 이전 칸을 덮지 않게 */
  renderKid();
  kidScrollTop();
}
function hideKidPage(){
  if(typeof memoOrderMode!=='undefined' && memoOrderMode){
    memoOrderMode=false;
    document.body.classList.remove('memo-order');
    var mob=$('memoOrderBar'); if(mob) mob.hidden=true;
  }
  /* #170 책장·음식이 페이지 안으로 와서 — 나갈 때 다중 선택을 풀어 둔다 */
  if(typeof shelfSelectMode!=='undefined' && shelfSelectMode){
    shelfSelectMode=false; shelfSel={};
    document.body.classList.remove('shelf-sel','sel-mode');
    var sbar=$('shelfSelBar'); if(sbar) sbar.hidden=true;
  }
  if(typeof wishSelectMode!=='undefined' && wishSelectMode){
    wishSelectMode=false; wishSel={};
    document.body.classList.remove('wish-sel');
    var wbar=$('wishSelBar'); if(wbar) wbar.hidden=true;
  }
  kidOpen=false;
  if($('kidPage')) $('kidPage').hidden=true;
  /* #170 페이지를 닫으면 그 안의 책장·음식 뷰도 함께 감춘다 (다시 열 때 renderKid 가 켠다) */
  ['view-shelf','view-food'].forEach(function(id){ var el=$(id); if(el) el.hidden=true; });
  kidNavSave(true);   /* 페이지가 닫히면 주소도 지금(기록/퀘스트) 탭으로 */
}
function closeKidPage(){
  if(!kidOpen) return;
  var st=history.state;
  /* #170 새로고침·딥링크로 페이지가 첫 화면이 된 경우(base 칸)에는 back 이 페이지를 못 닫으므로 바로 닫는다 */
  if(st && st.ldy && st.kid && !st.base && !HIST.restoring && !HIST.closing){
    HIST.closing=true;
    try{ history.back(); return; }catch(e){ HIST.closing=false; }
  }
  hideKidPage();
  histReplaceNav();
}

/* ── 📏 성장 기록 데이터 ── */
var GROWTH_BIRTH='2018-08-09';
var GROWTH_H_RAW="36:89.7/91.8/93.9/96.5/99.2/101.8/104.4,39:91.2/93.3/95.5/98.1/100.9/103.5/106.1,42:92.7/94.9/97.1/99.8/102.6/105.1/107.8,45:94.2/96.4/98.7/101.4/104.2/106.8/109.5,48:95.6/97.9/100.3/103.1/105.9/108.5/111.2,51:97.1/99.5/101.9/104.7/107.6/110.2/112.9,54:98.6/101/103.5/106.3/109.2/111.9/114.6,57:100.1/102.6/105.1/108/110.9/113.6/116.3,60:101.6/104.1/106.7/109.6/112.6/115.3/118,63:103/105.6/108.2/111.2/114.2/117/119.7,66:104.5/107.1/109.8/112.8/115.8/118.7/121.5,69:105.9/108.6/111.3/114.4/117.5/120.3/123.2,72:107.4/110.1/112.8/115.9/119.1/122/125,75:108.8/111.5/114.3/117.5/120.7/123.7/126.7,78:110.3/113/115.8/119/122.3/125.4/128.4,81:111.7/114.4/117.3/120.5/123.9/127/130.1,84:113.1/115.9/118.8/122.1/125.4/128.6/131.7,87:114.4/117.3/120.2/123.5/127/130.1/133.3,90:115.8/118.7/121.6/125/128.5/131.7/134.9,93:117.1/120/123/126.5/130/133.2/136.4,96:118.5/121.4/124.4/127.9/131.4/134.7/137.9,99:119.8/122.7/125.8/129.3/132.8/136.1/139.4,102:121/124/127.2/130.7/134.3/137.6/140.9,105:122.3/125.4/128.5/132.1/135.7/139/142.4,108:123.6/126.6/129.8/133.4/137.1/140.5/143.9,111:124.8/127.9/131.1/134.8/138.5/142/145.4,114:126/129.1/132.4/136.1/139.9/143.4/147,117:127.2/130.4/133.7/137.5/141.4/145/148.6,120:128.4/131.6/135/138.8/142.8/146.5/150.2,123:129.6/132.9/136.3/140.3/144.3/148.1/151.9,126:130.8/134.2/137.7/141.7/145.8/149.7/153.6,129:132/135.5/139.1/143.2/147.4/151.3/155.3,132:133.2/136.8/140.5/144.7/149/153/157.1,135:134.4/138.1/141.9/146.3/150.7/154.8/159,138:135.7/139.5/143.5/147.9/152.5/156.7/160.8,141:136.9/140.9/145.1/149.7/154.3/158.6/162.8,144:138.2/142.4/146.7/151.4/156.2/160.5/164.7,147:139.6/144/148.4/153.2/158.1/162.4/166.6,150:141.1/145.6/150.1/155/159.9/164.2/168.5,153:142.6/147.2/151.9/156.8/161.7/166/170.2,156:144.2/148.9/153.6/158.6/163.5/167.8/171.9,159:145.8/150.6/155.3/160.3/165.2/169.3/173.3,162:147.4/152.3/157/162/166.7/170.8/174.7,165:149/153.9/158.6/163.5/168.2/172.1/175.8,168:150.6/155.5/160.2/165/169.5/173.3/176.9,171:152.2/157/161.5/166.2/170.6/174.3/177.8,174:153.8/158.4/162.8/167.4/171.6/175.2/178.6,177:155.2/159.7/163.9/168.3/172.4/175.9/179.2,180:156.5/160.8/164.9/169.2/173.2/176.6/179.9,183:157.6/161.7/165.7/169.9/173.8/177.2/180.4,186:158.6/162.6/166.4/170.5/174.3/177.7/180.9,189:159.5/163.3/167/171/174.8/178.1/181.3,192:160.3/163.9/167.5/171.4/175.2/178.5/181.7,195:160.9/164.4/167.9/171.8/175.5/178.8/182.1,198:161.5/164.9/168.3/172.1/175.8/179.2/182.4,201:161.9/165.2/168.6/172.4/176.1/179.5/182.8,204:162.2/165.5/168.9/172.6/176.4/179.7/183.1,207:162.5/165.8/169.1/172.9/176.6/180/183.4,210:162.8/166.1/169.4/173.1/176.9/180.3/183.7,213:163.1/166.3/169.6/173.4/177.1/180.6/184,216:163.3/166.6/169.9/173.6/177.4/180.8/184.3";
var GROWTH_W_RAW="36:12.3/13/13.8/14.7/15.7/16.7/17.7,39:12.7/13.4/14.3/15.3/16.3/17.4/18.5,42:13/13.8/14.7/15.8/16.9/18.1/19.3,45:13.4/14.3/15.2/16.3/17.5/18.8/20.1,48:13.8/14.7/15.6/16.8/18.1/19.5/20.9,51:14.2/15.1/16.1/17.4/18.8/20.2/21.8,54:14.6/15.5/16.6/17.9/19.4/20.9/22.6,57:15/16/17.1/18.4/20/21.6/23.5,60:15.4/16.4/17.5/19/20.6/22.4/24.3,63:15.8/16.8/18/19.5/21.3/23.1/25.2,66:16.2/17.3/18.5/20.1/21.9/23.9/26.2,69:16.7/17.8/19/20.7/22.7/24.8/27.3,72:17.1/18.3/19.6/21.3/23.4/25.7/28.3,75:17.5/18.8/20.2/22/24.2/26.6/29.5,78:18/19.3/20.8/22.7/25.1/27.6/30.7,81:18.5/19.8/21.4/23.5/25.9/28.7/31.9,84:18.9/20.4/22/24.2/26.9/29.7/33.2,87:19.4/20.9/22.7/25/27.8/30.9/34.5,90:19.9/21.5/23.4/25.8/28.8/32/35.9,93:20.4/22.1/24.1/26.7/29.8/33.2/37.3,96:20.9/22.7/24.8/27.5/30.8/34.4/38.7,99:21.4/23.3/25.5/28.4/31.9/35.7/40.2,102:21.9/24/26.3/29.4/33/37/41.6,105:22.5/24.6/27.1/30.3/34.2/38.3/43.2,108:23/25.3/27.9/31.3/35.4/39.7/44.7,111:23.5/25.9/28.7/32.3/36.6/41.1/46.3,114:24.1/26.6/29.6/33.4/37.8/42.5/47.9,117:24.6/27.3/30.4/34.4/39.1/44/49.5,120:25.2/28.1/31.3/35.5/40.4/45.5/51.2,123:25.8/28.8/32.3/36.7/41.7/47/52.9,126:26.4/29.6/33.2/37.8/43.1/48.5/54.6,129:27.1/30.4/34.2/39/44.5/50.1/56.3,132:27.7/31.2/35.2/40.2/45.9/51.7/58.1,135:28.4/32.1/36.3/41.5/47.4/53.3/59.9,138:29.2/33/37.3/42.8/48.9/55/61.7,141:30/34/38.5/44.1/50.4/56.7/63.6,144:30.8/35/39.6/45.4/51.9/58.4/65.4,147:31.7/36/40.8/46.8/53.4/60/67.2,150:32.7/37.1/42.1/48.2/55/61.7/69,153:33.7/38.2/43.3/49.5/56.4/63.3/70.6,156:34.7/39.4/44.6/50.9/57.9/64.8/72.2,159:35.8/40.5/45.8/52.2/59.3/66.2/73.6,162:36.9/41.7/47/53.5/60.6/67.6/75,165:38/42.9/48.3/54.8/61.9/68.8/76.2,168:39.2/44.1/49.5/56/63.1/70/77.3,171:40.3/45.2/50.6/57.1/64.2/71/78.3,174:41.5/46.4/51.8/58.2/65.2/72/79.1,177:42.6/47.5/52.8/59.2/66.1/72.8/79.9,180:43.7/48.5/53.8/60.1/66.9/73.6/80.5,183:44.7/49.5/54.7/60.9/67.7/74.2/81.1,186:45.7/50.4/55.6/61.7/68.4/74.8/81.6,189:46.6/51.3/56.3/62.4/69/75.3/82.1,192:47.5/52.1/57.1/63.1/69.6/75.9/82.5,195:48.3/52.8/57.7/63.6/70.1/76.4/83,198:49/53.4/58.3/64.2/70.6/76.8/83.5,201:49.5/53.9/58.8/64.6/71/77.3/83.9,204:50.1/54.4/59.2/65/71.4/77.7/84.3,207:50.6/54.9/59.7/65.5/71.8/78/84.7,210:51/55.4/60.1/65.9/72.2/78.4/85.1,213:51.5/55.8/60.6/66.3/72.6/78.8/85.5,216:52/56.3/61/66.7/73/79.2/85.9";
var GROWTH_TBL={h:null, w:null};
var G_PCT=[3,10,25,50,75,90,97];
var G_Z=[-1.880794,-1.281552,-0.674490,0,0.674490,1.281552,1.880794];
function gParsed(kind){
  var k=(kind==='w')? 'w':'h';
  if(!GROWTH_TBL[k]){
    var raw=(k==='w')? GROWTH_W_RAW : GROWTH_H_RAW;
    var map={};
    raw.split(',').forEach(function(seg){
      var i=seg.indexOf(':');
      if(i<1) return;
      var m=parseInt(seg.slice(0,i),10);
      if(!m) return;
      var arr=seg.slice(i+1).split('/').map(function(v){ return parseFloat(v)||0; });
      if(arr.length===7) map[m]=arr;
    });
    GROWTH_TBL[k]=map;
  }
  return GROWTH_TBL[k];
}
function gBirthDate(){
  var b=String((state.settings||{}).growthBirth||'');
  return /^\d{4}-\d{2}-\d{2}$/.test(b)? b : GROWTH_BIRTH;
}
function gMonthsOn(ds){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(ds||''))) return null;
  var b=parseYmd(gBirthDate()), d=parseYmd(ds);
  if(isNaN(b.getTime())||isNaN(d.getTime())) return null;
  var mo=(d.getFullYear()-b.getFullYear())*12+(d.getMonth()-b.getMonth());
  if(d.getDate()<b.getDate()) mo-=1;
  return Math.max(0, mo);
}
function gAgeText(mo){
  if(mo==null || !isFinite(mo)) return '';
  var y=Math.floor(mo/12), m=mo%12;
  return y+'세'+(m? ' '+m+'개월':'');
}
function gErf(x){
  var sign=(x<0)? -1:1; x=Math.abs(x);
  var a1=0.254829592,a2=-0.284496736,a3=1.421413741,a4=-1.453152027,a5=1.061405429,pp=0.3275911;
  var t=1/(1+pp*x);
  var y=1-(((((a5*t+a4)*t)+a3)*t+a2)*t+a1)*t*Math.exp(-x*x);
  return sign*y;
}
function gNormCdf(z){ return 0.5*(1+gErf(z/Math.SQRT2)); }
function gRowAt(kind, mo){
  var map=gParsed(kind);
  mo=Math.max(36, Math.min(216, Math.round(Number(mo)||0)));
  var lo=36+Math.floor((mo-36)/3)*3;
  var hi=Math.min(216, lo+3);
  var a=map[lo]||map[36], b=map[hi]||a;
  var t=(hi===lo)? 0 : (mo-lo)/3;
  return a.map(function(v,i){ return v+(b[i]-v)*t; });
}
/* LMS 대신 3·10·25·50·75·90·97 백분위 사이를 z(표준점수)로 잇는다 */
function gPercentile(kind, mo, v){
  v=Number(v);
  if(!isFinite(v) || mo==null || mo<36 || mo>216) return null;
  var vals=gRowAt(kind, mo), z=null, i;
  for(i=0;i<6;i++){
    if(v>=vals[i] && v<=vals[i+1]){
      var span=vals[i+1]-vals[i];
      z=(span>0)? G_Z[i]+(v-vals[i])/span*(G_Z[i+1]-G_Z[i]) : G_Z[i];
      break;
    }
  }
  if(z===null){
    if(v<vals[0]){
      var s0=(vals[1]-vals[0])/(G_Z[1]-G_Z[0]);
      z=G_Z[0]-(vals[0]-v)/(s0>0? s0 : 1);
    } else {
      var s6=(vals[6]-vals[5])/(G_Z[6]-G_Z[5]);
      z=G_Z[6]+(v-vals[6])/(s6>0? s6 : 1);
    }
  }
  return Math.max(0.1, Math.min(99.9, gNormCdf(z)*100));
}
function gPctText(p){
  if(p==null) return '';
  var r=Math.round(p*10)/10;
  return (r<1? '1' : (r>99? '99' : String(r)))+' 백분위';
}
function gBmi(h, w){
  if(!(h>0) || !(w>0)) return null;
  return w/(h*h)*10000;
}
/* ── 기록 CRUD ── */
function growthList(){
  var l=((state.settings||{}).growthRecords||[]).slice();
  return l.sort(function(a,b){ return String(a.date).localeCompare(String(b.date)); });
}
function growthById(id){
  var l=growthList();
  for(var i=0;i<l.length;i++){ if(l[i].id===id) return l[i]; }
  return null;
}
function growthTouch(){ if(state.settings) state.settings.growthAt=Date.now(); }
function normGrowthItem(r){
  if(!r || typeof r!=='object') return null;
  var date=/^\d{4}-\d{2}-\d{2}$/.test(String(r.date||''))? String(r.date) : '';
  if(!date) return null;
  var h=Number(r.h), w=Number(r.w);
  h=(isFinite(h) && h>=40 && h<=200)? Math.round(h*10)/10 : null;
  w=(isFinite(w) && w>=5 && w<=120)? Math.round(w*10)/10 : null;
  var bone=String(r.bone||'').replace(/\s+/g,' ').trim().slice(0,20);
  var memo=String(r.memo||'').replace(/\u0000/g,'').slice(0,600);
  if(h==null && w==null && !bone && !memo.trim()) return null;
  var id=String(r.id||'').trim().slice(0,60);
  if(!/^[A-Za-z0-9_\-]{1,60}$/.test(id)) id='g'+wishHash(date+'|'+h+'|'+w);
  return { id:id, date:date, h:h, w:w, bone:bone, memo:memo, at:Number(r.at)||0 };
}
function normGrowthRecords(v){
  if(!Array.isArray(v)) return [];
  var out=[], byDate={};
  v.forEach(function(raw){
    var g=normGrowthItem(raw);
    if(!g) return;
    var prev=byDate[g.date];
    if(prev){   /* 같은 날짜는 한 건만 — 더 최근에 고친 쪽을 남긴다 */
      if((g.at||0) >= (prev.at||0)){ out[out.indexOf(prev)]=g; byDate[g.date]=g; }
      return;
    }
    byDate[g.date]=g; out.push(g);
  });
  out.sort(function(a,b){ return String(a.date).localeCompare(String(b.date)); });
  return out.slice(-400);
}
function gDateShort(ds){
  var d=parseYmd(ds);
  if(isNaN(d.getTime())) return String(ds||'');
  return String(d.getFullYear()).slice(2)+'.'+pad2(d.getMonth()+1)+'.'+pad2(d.getDate());
}
function gLatest(){ var l=growthList(); return l.length? l[l.length-1] : null; }
function gPrevOf(rec){
  var l=growthList(), out=null;
  for(var i=0;i<l.length;i++){
    if(l[i].date < rec.date || (l[i].date===rec.date && l[i].id!==rec.id)) out=l[i];
  }
  return out;
}
/* 화면 그리기 */
function gCardHTML(label, unit, v, p, prev, prevKey){
  if(v==null) return '<div class="g-card"><div class="k">'+label+'</div><div class="v">—</div><div class="d">기록 없음</div></div>';
  var diff='';
  if(prev && prev[prevKey]!=null){
    var dv=Math.round((v-prev[prevKey])*10)/10;
    if(dv!==0) diff='<div class="d'+(dv>0?' up':'')+'">직전 '+esc(gDateShort(prev.date))+' 대비 '+(dv>0?'+':'')+dv+unit+'</div>';
    else diff='<div class="d">직전 '+esc(gDateShort(prev.date))+'과 같아요</div>';
  }
  return '<div class="g-card"><div class="k">'+label+'</div><div class="v">'+v+'<small>'+unit+'</small></div>'
    +(p!=null? '<div class="p'+(p<3||p>97?' warn':'')+'">'+esc(gPctText(p))+'</div>' : '')
    +diff+'</div>';
}
var gPts=[], gTipIdx=-1;
function growthSvg(kind){
  var W=320, H=170, L=31, R=8, T=10, B=20;
  var recs=growthList().filter(function(r){ return r[kind]!=null; });
  var yMin=Infinity, yMax=-Infinity, x, i;
  var pts3=[], pts50=[], pts97=[];
  for(var m=36;m<=216;m+=6){
    var row=gRowAt(kind,m);
    pts3.push([m,row[0]]); pts50.push([m,row[3]]); pts97.push([m,row[6]]);
    yMin=Math.min(yMin,row[0]); yMax=Math.max(yMax,row[6]);
  }
  recs.forEach(function(r){ yMin=Math.min(yMin,r[kind]); yMax=Math.max(yMax,r[kind]); });
  if(!isFinite(yMin) || !isFinite(yMax) || yMax<=yMin){ yMin=0; yMax=1; }
  var pad=(yMax-yMin)*0.06; yMin-=pad; yMax+=pad;
  function X(mo){ return L+(mo-36)/(216-36)*(W-L-R); }
  function Y(v){ return T+(1-(v-yMin)/(yMax-yMin))*(H-T-B); }
  function path(arr){ return arr.map(function(q,k){ return (k?'L':'M')+X(q[0]).toFixed(1)+' '+Y(q[1]).toFixed(1); }).join(''); }
  var g='';
  /* 가로 눈금 4개 + 값 */
  for(i=0;i<=4;i++){
    var vv=yMin+(yMax-yMin)*i/4, yy=Y(vv);
    g+='<line x1="'+L+'" y1="'+yy.toFixed(1)+'" x2="'+(W-R)+'" y2="'+yy.toFixed(1)+'" stroke="#eee9df" stroke-width="1"/>';
    g+='<text x="'+(L-3)+'" y="'+(yy+2.6).toFixed(1)+'" text-anchor="end" font-size="7" fill="#9aaab1">'+(Math.round(vv*10)/10)+'</text>';
  }
  /* 세로 눈금: 3·6·9·12·15·18세 */
  [36,72,108,144,180,216].forEach(function(mo){
    var xx=X(mo);
    g+='<line x1="'+xx.toFixed(1)+'" y1="'+T+'" x2="'+xx.toFixed(1)+'" y2="'+(H-B)+'" stroke="#f4ebdf" stroke-width="1"/>';
    g+='<text x="'+xx.toFixed(1)+'" y="'+(H-B+9)+'" text-anchor="middle" font-size="7" fill="#9aaab1">'+(mo/12)+'세</text>';
  });
  g+='<path d="'+path(pts3)+'" fill="none" stroke="#c9e4ea" stroke-width="1.1" stroke-dasharray="3 2"/>';
  g+='<path d="'+path(pts97)+'" fill="none" stroke="#c9e4ea" stroke-width="1.1" stroke-dasharray="3 2"/>';
  g+='<path d="'+path(pts50)+'" fill="none" stroke="#a8dceb" stroke-width="1.4"/>';
  gPts=[];
  if(recs.length){
    var line=[];
    recs.forEach(function(r){
      var mo=gMonthsOn(r.date);
      if(mo==null || r[kind]==null) return;
      line.push({mo:mo, v:r[kind], x:X(mo), y:Y(r[kind]), rec:r});
    });
    gPts=line;
    if(line.length>1) g+='<path d="'+line.map(function(p,k){ return (k?'L':'M')+p.x.toFixed(1)+' '+p.y.toFixed(1); }).join('')+'" fill="none" stroke="#2b8396" stroke-width="1.8" stroke-linejoin="round"/>';
    line.forEach(function(p,i){
      g+='<circle class="g-pt" data-gpt="'+i+'" cx="'+p.x.toFixed(1)+'" cy="'+p.y.toFixed(1)+'" r="2.6" fill="#2b8396" stroke="#fff" stroke-width="1"/>';
    });
    var last=line[line.length-1];
    if(last){
      var lx=last.x, ly=last.y;
      var tx=Math.min(W-R-3, lx+5), anchor=(lx>W-70)? 'end':'start';
      if(anchor==='end') tx=Math.max(L+2,lx-5);
      g+='<text x="'+tx.toFixed(1)+'" y="'+(ly-4).toFixed(1)+'" text-anchor="'+anchor+'" font-size="8" font-weight="700" fill="#1f6b7c">'+(last.v)+(kind==='h'?'cm':'kg')+'</text>';
    }
  }
  return '<div class="g-wrap"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="성장 곡선 그래프 — 점을 누르면 키·몸무게·백분위가 보여요"><rect x="0" y="0" width="'+W+'" height="'+H+'" fill="#fff" rx="8"/>'+g+'</svg><div class="g-tip" id="gTip" hidden></div></div>';
}
/* #25 점을 누르면 키·몸무게·백분위 말풍선 */
function growthTipHTML(p){
  var r=p.rec;
  var hp=gPercentile('h', p.mo, r.h), wp=gPercentile('w', p.mo, r.w);
  var h='<div class="hd"><b>'+esc(gDateShort(r.date))+'</b><span class="r">· 만 '+esc(gAgeText(p.mo))+'</span></div>';
  var rows=[];
  if(r.h!=null) rows.push('<div>키 <b class="v">'+r.h+'</b>cm'+(hp!=null? ' <span class="r">'+esc(gPctText(hp))+'</span>':'')+'</div>');
  if(r.w!=null) rows.push('<div>몸무게 <b class="v">'+r.w+'</b>kg'+(wp!=null? ' <span class="r">'+esc(gPctText(wp))+'</span>':'')+'</div>');
  if(r.bone) rows.push('<div>🦴 '+esc(r.bone)+'</div>');
  return h+rows.join('');
}
function growthTipClear(){
  var box=$('growthChart'), tip=$('gTip');
  if(tip) tip.hidden=true;
  if(box) Array.prototype.forEach.call(box.querySelectorAll('.g-pt.on'), function(c){ c.classList.remove('on'); c.setAttribute('r','2.6'); });
  gTipIdx=-1;
}
function growthNearPoint(e){
  var box=$('growthChart'); if(!box) return -1;
  var svg=box.querySelector('svg'); if(!svg) return -1;
  var r=svg.getBoundingClientRect();
  if(!r.width) return -1;
  var sc=r.width/320;
  var vx=(e.clientX-r.left)/sc, vy=(e.clientY-r.top)/sc;
  var best=-1, bd=1e9;
  for(var i=0;i<gPts.length;i++){
    var dx=gPts[i].x-vx, dy=gPts[i].y-vy, d=dx*dx+dy*dy;
    if(d<bd){ bd=d; best=i; }
  }
  return (best>=0 && Math.sqrt(bd)<=11)? best : -1;
}
function growthTipShow(i){
  var box=$('growthChart'), tip=$('gTip');
  if(!box || !tip || !gPts[i]) return;
  var wrap=box.querySelector('.g-wrap'), svg=box.querySelector('svg');
  if(!wrap || !svg) return;
  var p=gPts[i];
  var sr=svg.getBoundingClientRect(), wr=wrap.getBoundingClientRect();
  var sc=(sr.width||320)/320;
  var px=(sr.left-wr.left)+p.x*sc, py=(sr.top-wr.top)+p.y*sc;
  tip.innerHTML=growthTipHTML(p);
  tip.hidden=false;
  var tw=tip.offsetWidth||120, th=tip.offsetHeight||44;
  var left=Math.max(1, Math.min(Math.max(1, wr.width-tw-1), px-tw/2));
  var top=py-th-7, below=false;
  if(top<0){ top=py+9; below=true; }
  tip.style.left=left.toFixed(1)+'px';
  tip.style.top=top.toFixed(1)+'px';
  tip.classList.toggle('below', below);
  tip.style.setProperty('--ax', Math.max(10, Math.min(tw-10, px-left)).toFixed(1)+'px');
  Array.prototype.forEach.call(box.querySelectorAll('.g-pt.on'), function(c){ c.classList.remove('on'); c.setAttribute('r','2.6'); });
  Array.prototype.forEach.call(box.querySelectorAll('.g-pt[data-gpt="'+i+'"]'), function(c){ c.classList.add('on'); c.setAttribute('r','4.2'); });
  gTipIdx=i;
}
function growthChartClick(e){
  var hit=e.target.closest('[data-gpt]');
  var i=hit? parseInt(hit.getAttribute('data-gpt'),10) : -1;
  if(!(i>=0 && gPts[i] && i<gPts.length)) i=growthNearPoint(e);
  if(i<0){ growthTipClear(); return; }
  if(i===gTipIdx){ growthTipClear(); return; }
  growthTipShow(i);
}
var growthKind='h';
function renderGrowth(){
  var top=$('growthTop'), cards=$('growthCards'), chart=$('growthChart'), bone=$('growthBone'), list=$('growthList');
  if(!top) return;
  var latest=gLatest(), prev=latest? gPrevOf(latest):null;
  var mo=latest? gMonthsOn(latest.date) : null;
  top.innerHTML='<div class="g-top"><b>📏 성장 기록</b>'
    +(latest? '<span class="g-age">최근 '+esc(fmtFull(latest.date))+(mo!=null? ' · 만 '+esc(gAgeText(mo)):'')+'</span>' : '<span class="g-age">생년월일 '+esc(gBirthDate())+' 기준으로 개월 수를 계산해요</span>')
  +'</div>';
  var ph=gPercentile('h', mo, latest&&latest.h), pw=gPercentile('w', mo, latest&&latest.w);
  cards.innerHTML = latest
    ? gCardHTML('키','cm',latest.h, ph, prev, 'h')+gCardHTML('몸무게','kg',latest.w, pw, prev, 'w')
    : '<div class="g-card" style="grid-column:1/-1"><div class="k">아직 기록이 없어요</div><div class="d">아래 <b>＋ 성장 기록 추가</b>를 눌러 키·몸무게를 넣어 보세요.</div></div>';
  chart.innerHTML='<div class="g-chart-head">'
    +'<button class="lchip'+(growthKind==='h'?' on':'')+'" type="button" data-gkind="h">키</button>'
    +'<button class="lchip'+(growthKind==='w'?' on':'')+'" type="button" data-gkind="w">몸무게</button>'
    +'<span class="lg">— 50 · ┄ 3·97 백분위</span>'
  +'</div>'+growthSvg(growthKind);
  gTipIdx=-1;
  if(bone){
    var bm=latest&&latest.bone;
    bone.hidden=!bm;
    if(bm) bone.innerHTML='🦴 뼈나이 · <b>'+esc(bm)+'</b> <span style="color:var(--muted);font-weight:700">— '+esc(gDateShort(latest.date))+' 검사</span>';
  }
  var all=growthList().slice().reverse();
  if(!all.length){
    list.innerHTML='<div class="card g-empty"><b>성장 기록이 비어 있어요</b>키·몸무게를 넣으면 또래 백분위와 성장 곡선 위 위치를 함께 보여 드려요.</div>';
    return;
  }
  list.innerHTML=all.map(function(r){
    var m=gMonthsOn(r.date), hp=gPercentile('h', m, r.h), wp=gPercentile('w', m, r.w);
    var vals=[];
    if(r.h!=null) vals.push('키 '+r.h+'cm'+(hp!=null?' <i>'+gPctText(hp)+'</i>':''));
    if(r.w!=null) vals.push('몸무게 '+r.w+'kg'+(wp!=null?' <i>'+gPctText(wp)+'</i>':''));
    var bmi=gBmi(r.h,r.w);
    if(bmi) vals.push('BMI '+(Math.round(bmi*10)/10));
    return '<div class="g-item" data-gid="'+esc(r.id)+'">'
      +'<button class="g-item-main" type="button" data-gedit="'+esc(r.id)+'">'
        +'<span class="dt">'+esc(gDateShort(r.date))+' <span>'+esc(gAgeText(m))+'</span>'+(r.bone? ' <span>🦴 '+esc(r.bone)+'</span>':'')+'</span>'
        +'<span class="vals">'+vals.map(function(v){ return '<span>'+v+'</span>'; }).join('')+'</span>'
        +(r.memo? '<span class="memo">'+esc(r.memo)+'</span>':'')
      +'</button>'
      +'<span class="acts"><button type="button" data-gedit="'+esc(r.id)+'" aria-label="수정">✏️</button>'
      +'<button type="button" data-gdel="'+esc(r.id)+'" aria-label="삭제">🗑️</button></span>'
    +'</div>';
  }).join('');
}
function openGrowthEditor(id){
  var src=id? growthById(id) : null;
  var d=src? {date:src.date, h:src.h, w:src.w, bone:src.bone||'', memo:src.memo||''}
           : {date: todayStr(), h:null, w:null, bone:'', memo:''};
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>'+(src? '✏️ 성장 기록 고치기':'📏 성장 기록 추가')+'</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<div class="field"><label>날짜</label><input class="inp" id="grDate" type="date" value="'+esc(d.date)+'" max="'+todayStr()+'"></div>'
      +'<div class="two-fields" style="display:flex;gap:8px">'
        +'<div class="field" style="flex:1"><label>키 (cm)</label><input class="inp" id="grH" type="number" inputmode="decimal" step="0.1" min="40" max="200" value="'+(d.h!=null? d.h:'')+'" placeholder="127.4"></div>'
        +'<div class="field" style="flex:1"><label>몸무게 (kg)</label><input class="inp" id="grW" type="number" inputmode="decimal" step="0.1" min="5" max="120" value="'+(d.w!=null? d.w:'')+'" placeholder="30.6"></div>'
      +'</div>'
      +'<div class="field"><label>뼈나이 (선택)</label><input class="inp" id="grBone" maxlength="20" value="'+esc(d.bone)+'" placeholder="예: 6세 7개월"></div>'
      +'<div class="field"><label>진료 메모 (선택)</label><textarea class="inp" id="grMemo" maxlength="600" rows="3" style="height:auto;min-height:72px;padding:9px 11px;line-height:1.6" placeholder="예: 퍼스트아이소아과 성장검사 · BMI 18.9 정상">'+esc(d.memo)+'</textarea></div>'
      +'<div class="two-btns" style="margin-top:4px">'
        +'<button class="btn-line teal" type="button" data-grsave>저장</button>'
        +'<button class="btn-line" type="button" data-close>취소</button>'
      +'</div>'
    +'</div>';
  openSheet(html, function(root){
    var m=root.querySelector('#grMemo'); if(m) m.value=d.memo;
    root.addEventListener('click', function(e){
      if(e.target.closest('[data-grsave]')){ e.preventDefault(); saveGrowth(root, src? src.id:''); }
    });
  }, 'growth-edit');
}
function saveGrowth(root, id){
  root=root||sheetEl;
  var q=function(sel){ var el=root? root.querySelector(sel):null; return el? el : null; };
  var dateEl=q('#grDate');
  var ds=String(dateEl? dateEl.value:'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(ds)){ toast('날짜를 골라 주세요'); return; }
  if(ds>todayStr()){ toast('오늘보다 뒤 날짜는 넣을 수 없어요'); return; }
  var h=parseFloat(String((q('#grH')||{}).value||''));
  var w=parseFloat(String((q('#grW')||{}).value||''));
  h=isFinite(h)? h : null; w=isFinite(w)? w : null;
  if(h!=null && (h<40 || h>200)){ toast('키는 40~200cm 사이로 넣어 주세요'); return; }
  if(w!=null && (w<5 || w>120)){ toast('몸무게는 5~120kg 사이로 넣어 주세요'); return; }
  var bone=String((q('#grBone')||{}).value||'').replace(/\s+/g,' ').trim().slice(0,20);
  var memo=String((q('#grMemo')||{}).value||'').trim().slice(0,600);
  if(h==null && w==null && !bone && !memo){ toast('키나 몸무게를 넣어 주세요'); return; }
  var list=growthList();
  var target=null;
  if(id){ for(var i=0;i<list.length;i++){ if(list[i].id===id) target=list[i]; } }
  if(!target){ for(var j=0;j<list.length;j++){ if(list[j].date===ds) target=list[j]; } }   /* 같은 날짜는 한 건만 */
  var item=normGrowthItem({
    id: target? target.id : ('g'+Date.now().toString(36)+Math.random().toString(36).slice(2,4)),
    date: ds, h: h, w: w, bone: bone, memo: memo, at: Date.now()
  });
  if(!item){ toast('저장할 내용이 없어요'); return; }
  if(target) list[list.indexOf(target)]=item; else list.push(item);
  state.settings.growthRecords=normGrowthRecords(list);
  growthTouch(); scheduleSave(); Cloud.pushProfile();
  closeSheet(true);
  if(kidOpen) renderKid();
  toast(id? '성장 기록을 고쳤어요' : '📏 성장 기록을 저장했어요');
}
function deleteGrowth(id){
  var g=growthById(id); if(!g) return;
  if(!window.confirm(fmtMD(g.date)+' 성장 기록을 지울까요?')) return;
  state.settings.growthRecords=normGrowthRecords(growthList().filter(function(x){ return x.id!==id; }));
  growthTouch(); scheduleSave(); Cloud.pushProfile();
  if(kidOpen) renderKid();
  toast('성장 기록을 지웠어요');
}
/* 초기 시드 — 문진표(기억값)와 2026-11-24 병원 검사 결과. 이미 있는 날짜는 건드리지 않는다 */
var GROWTH_SEED=[
  {date:'2021-11-24', h:94.5, w:15.2, bone:'', memo:'성장 문진표에 적은 5년 전 기억값'},
  {date:'2022-11-24', h:101.7, w:17, bone:'', memo:'성장 문진표에 적은 4년 전 기억값'},
  {date:'2023-11-24', h:107.6, w:19, bone:'', memo:'성장 문진표에 적은 3년 전 기억값'},
  {date:'2024-11-24', h:114.2, w:21.8, bone:'', memo:'성장 문진표에 적은 2년 전 기억값'},
  {date:'2025-11-24', h:120, w:24.5, bone:'', memo:'성장 문진표에 적은 1년 전 기억값'},
  {date:'2026-11-24', h:127.4, w:30.6, bone:'6세 7개월', memo:'퍼스트아이소아과 성장검사 · BMI 18.9(비만도 115% 정상) · 뼈나이 AI 6세 7개월(의사 판독 6세 11개월, 실제나이 -20개월) · 유전적 기대치 174.0cm · 뼈나이 기반 예측키 A 175.8±3.8cm / B 179.7cm'}
];
function gSeedId(ds){ return 'g'+wishHash('seed|'+ds); }
/* 아직 시드(문진표·병원 결과)만 들어 있는 상태인지 — 클라우드에 이미 기록이 있으면 그쪽을 따른다 */
function growthIsSeedOnly(){
  var l=growthList();
  if(!l.length) return true;
  var ok=true;
  l.forEach(function(g){ if(gSeedId(g.date)!==g.id) ok=false; });
  return ok;
}
function ensureGrowthSeed(){
  var st=state.settings||{};
  if(st.growthSeed) return false;
  var have={};
  growthList().forEach(function(r){ have[r.date]=1; });
  var add=[];
  GROWTH_SEED.forEach(function(x){
    if(have[x.date]) return;
    add.push(Object.assign({id:gSeedId(x.date), at:Date.now()}, x));
  });
  if(add.length){
    st.growthRecords=normGrowthRecords(growthList().concat(add));
    growthTouch();
  }
  st.growthSeed=1;
  return !!add.length;
}

/* ────────────────────────────── settings sheet ────────────────────────────── */
function fmtStamp(ts){
  if(!ts) return '아직 없음';
  var d=new Date(ts);
  return (d.getMonth()+1)+'.'+d.getDate()+'('+DOW[d.getDay()]+') '+pad2(d.getHours())+':'+pad2(d.getMinutes());
}
function openSettings(){
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>⚙️ 설정 · 백업</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block"><h3>👦 아이 정보</h3>'
      +'<div class="row2">'
        +'<div class="field"><label>이름</label><input class="inp" id="setName" value="'+esc(state.child.name)+'" maxlength="16"></div>'
        +'<div class="field"><label>학년</label><input class="inp" id="setGrade" value="'+esc(state.child.grade)+'" maxlength="8"></div>'
      +'</div>'
      +'<button class="btn-line teal" id="setSave" style="margin-top:9px">이름 · 학년 저장</button>'
    +'</div>'
    +'<div class="sheet-block"><h3>🗂 영역 관리</h3>'
      +'<p class="hint">영역 추가 · 이름 변경 · 순서 변경 · 숨김을 할 수 있어요.</p>'
      +'<button class="btn-line" id="openCat" style="margin-top:9px">영역 추가 · 편집 →</button>'
    +'</div>'
    +'<div class="sheet-block"><h3>💾 백업</h3>'
      +'<div class="two-btns">'
        +'<button class="btn-line teal" id="btnExport">⬇️ 전체 내보내기</button>'
        +'<button class="btn-line" id="btnImport">⬆️ 불러오기</button>'
      +'</div>'
      +'<div class="bk-period">'
        +'<div class="bk-lab">기간을 골라 내보내기</div>'
        +'<div class="range-chips bk-chips" id="bkChips" role="group" aria-label="백업 기간">'
          +'<button class="rchip on" data-bk="all" aria-pressed="true">전체</button>'
          +'<button class="rchip" data-bk="month" aria-pressed="false">이번 달</button>'
          +'<button class="rchip" data-bk="lastmonth" aria-pressed="false">지난 달</button>'
          +'<button class="rchip" data-bk="custom" aria-pressed="false">기간 지정</button>'
        +'</div>'
        +'<div class="range-custom" id="bkCustom" hidden>'
          +'<input class="date-inp" type="date" id="bkFrom" aria-label="시작일">'
          +'<span class="tilde" aria-hidden="true">~</span>'
          +'<input class="date-inp" type="date" id="bkTo" aria-label="끝나는 날">'
        +'</div>'
        +'<div class="bk-prev" id="bkPrev" aria-live="polite"></div>'
        +'<button class="btn-line teal" id="btnExportRange">📤 백업 내보내기</button>'
      +'</div>'
      +'<div style="margin-top:10px">'
        +'<div class="stat-line"><span>마지막 백업</span><b id="bkLastBackup">'+fmtStamp(state.settings.lastBackupAt)+'</b></div>'
      +'</div>'
      +'<p class="hint" style="margin-top:8px">백업 파일(.json)에는 사진까지 다 담겨요. ‘전체’는 이 기기의 기록 전부, ‘기간 지정’은 그 기간 기록과 그 기록이 쓰는 사진만 담아 가볍게 저장해요. ‘불러오기’는 지금 기록을 지우지 않고 파일에 든 날짜만 더해요(같은 날짜는 파일 내용으로 바뀜).</p>'
    +'</div>'
    +'<div class="sheet-block"><h3>☁️ 클라우드 동기화</h3><div id="cloudInfo"></div>'
      +'<div class="two-btns" style="margin-top:9px">'
        +'<button class="btn-line teal" id="cloudSyncNow">지금 동기화</button>'
        +'<button class="btn-line" id="cloudLogout">로그아웃</button>'
      +'</div>'
      +(CLOUD.session? '<button class="btn-line" id="cloudChangePwBtn" style="margin-top:8px;width:100%">🔑 비밀번호 변경</button>'
        +'<div id="cloudPwBox" hidden style="margin-top:8px;padding:10px;border:1px solid #d9e6ea;border-radius:12px;background:#f8fbfc">'
          +'<div class="field"><label for="cloudNewPw">새 비밀번호 (6자 이상)</label><input class="inp" id="cloudNewPw" type="password" autocomplete="new-password" placeholder="6자 이상"></div>'
          +'<div class="field"><label for="cloudNewPw2">새 비밀번호 확인</label><input class="inp" id="cloudNewPw2" type="password" autocomplete="new-password" placeholder="한 번 더 입력"></div>'
          +'<div id="cloudPwMsg" class="hint" hidden style="margin-bottom:8px;color:#b91c1c"></div>'
          +'<div class="two-btns">'
            +'<button class="btn-line" id="cloudPwCancel" type="button">취소</button>'
            +'<button class="btn-line teal" id="cloudPwSave" type="button">비밀번호 저장</button>'
          +'</div>'
        +'</div>' : '')
      +'<button class="btn-line danger" id="cloudLogoutAll" style="margin-top:8px">🚪 모든 기기에서 로그아웃</button>'
      +'<p class="hint" style="margin-top:8px">로그인한 본인만 자기 기록을 열 수 있어요. 사진은 비공개 저장소에 보관돼요.</p>'
      +'<p class="hint" style="margin-top:4px">🚪 모든 기기 로그아웃은 다른 기기의 로그인을 끊어요(그 기기가 바로 쓰고 있으면 최대 1시간 안에 끊깁니다).</p>'
    +'</div>'
    +'<div class="sheet-block"><h3>📦 저장 현황</h3><div id="storeInfo"><div class="stat-line"><span>확인 중…</span><b></b></div></div>'
      +'<p class="hint" style="margin-top:8px">기록은 이 기기에 먼저 저장되고, 로그인하면 클라우드에도 함께 저장돼요. 한 달에 한 번 백업해 두면 더 안전해요.</p>'
      +(idb? '' : '<p class="hint" style="margin-top:6px;color:#a06a1c">이 브라우저에서는 간이 저장소를 써요. 사진은 20장 안팎까지만 담기니 백업을 자주 해 주세요.</p>')
    +'</div>'
    +'<div class="sheet-block"><h3>💡 화면</h3>'
      +'<div class="two-btns">'
        +'<button class="btn-line" id="btnTipOn">사용 안내 다시 보기</button>'
        +'<button class="btn-line" id="btnCloseSheet">닫기</button>'
      +'</div>'
    +'</div>';
  openSheet(html, function(root){
    root.querySelector('#setSave').addEventListener('click', function(){
      var nm=root.querySelector('#setName').value.trim();
      var gr=root.querySelector('#setGrade').value.trim();
      state.child.name=nm; state.child.grade=gr;
      saveNow(); renderHeader(); closeSheet(); Cloud.pushProfile();
      toast(nm? '이름 · 학년을 저장했어요' : '이름을 비웠어요');
    });
    root.querySelector('#openCat').addEventListener('click', function(){ openCatManager(); });
    root.querySelector('#btnExport').addEventListener('click', function(){ exportBackup(); });
    root.querySelector('#btnExportRange').addEventListener('click', function(){ exportBackupFromSheet(root); });
    bindBackupRange(root);
    root.querySelector('#btnImport').addEventListener('click', function(){ $('importInput').value=''; $('importInput').click(); });
    root.querySelector('#btnTipOn').addEventListener('click', function(){
      state.settings.tipDismissed=false; saveNow(); applyTip(); closeSheetUI();
      toast('사용 안내를 다시 켰어요');
    });
    root.querySelector('#btnCloseSheet').addEventListener('click', function(){ closeSheetUI(); });
    root.querySelector('#cloudSyncNow').addEventListener('click', function(){ Cloud.sync(); toast('동기화를 시작했어요'); });
    root.querySelector('#cloudLogout').addEventListener('click', cloudLogout);
    root.querySelector('#cloudLogoutAll').addEventListener('click', cloudLogoutAll);
    var pwBtn=root.querySelector('#cloudChangePwBtn'), pwBox=root.querySelector('#cloudPwBox');
    if(pwBtn && pwBox){
      var pw1=root.querySelector('#cloudNewPw'), pw2=root.querySelector('#cloudNewPw2'), pwMsg=root.querySelector('#cloudPwMsg'), pwSave=root.querySelector('#cloudPwSave'), pwCancel=root.querySelector('#cloudPwCancel');
      pwBtn.addEventListener('click', function(){ pwBox.hidden=!pwBox.hidden; if(!pwBox.hidden && pw1) pw1.focus(); });
      pwCancel.addEventListener('click', function(){ pwBox.hidden=true; if(pw1) pw1.value=''; if(pw2) pw2.value=''; if(pwMsg){ pwMsg.hidden=true; pwMsg.textContent=''; } });
      pwSave.addEventListener('click', async function(){
        var a=(pw1? pw1.value : ''), b=(pw2? pw2.value : '');
        function showPwErr(t){ if(pwMsg){ pwMsg.textContent=t; pwMsg.hidden=false; } }
        if(a.length<6){ showPwErr('비밀번호는 6자 이상이어야 해요'); return; }
        if(a!==b){ showPwErr('두 비밀번호가 서로 달라요'); return; }
        if(pwMsg) pwMsg.hidden=true;
        pwSave.disabled=true; pwSave.textContent='변경 중…';
        try{
          if(!CLOUD.session) throw new Error('로그인이 필요해요');
          var req=function(tok){
            return fetch(SB_URL+'/auth/v1/user',{
              method:'PUT',
              headers:{apikey:SB_KEY, Authorization:'Bearer '+tok, 'Content-Type':'application/json'},
              body:JSON.stringify({password:a})
            });
          };
          var res=await req(CLOUD.session.access_token);
          if(res.status===401){
            var s=await sbRefresh();
            res=await req(s.access_token);
          }
          var txt=await res.text(), j=null; try{ j=txt?JSON.parse(txt):null; }catch(e){}
          if(!res.ok) throw new Error(authErrText(j));
          pwBox.hidden=true; pw1.value=''; pw2.value='';
          toast('비밀번호를 바꿨어요! 다음부터 새 비밀번호로 로그인하세요', 3200);
        }catch(err){
          showPwErr((err && err.message) || '비밀번호 변경에 실패했어요');
        }finally{
          pwSave.disabled=false; pwSave.textContent='비밀번호 저장';
        }
      });
    }
    updateCloudUI();
    fillStorageInfo(root.querySelector('#storeInfo'));
  }, 'settings');
}
async function fillStorageInfo(el){
  if(!el) return;
  var days=Object.keys(state.entries).length;
  var photos=PhotoCache.size;
  var bytes=0;
  PhotoCache.forEach(function(r){
    if(r.blob && r.blob.size) bytes+=r.blob.size;
    else if(r.url && r.url.indexOf('data:')===0) bytes+=r.url.length*0.75;
  });
  var usage='';
  try{
    if(navigator.storage && navigator.storage.estimate){
      var est=await navigator.storage.estimate();
      if(est && est.usage) usage=(est.usage/1048576).toFixed(1)+' MB';
    }
  }catch(e){}
  el.innerHTML=''
    +'<div class="stat-line"><span>기록한 날</span><b>'+days+'일</b></div>'
    +'<div class="stat-line"><span>사진</span><b>'+photos+'장 · '+(bytes/1048576).toFixed(1)+' MB</b></div>'
    +'<div class="stat-line"><span>저장 방식</span><b>'+(idb? 'IndexedDB (든든)' : 'localStorage (간이)')+'</b></div>'
    +'<div class="stat-line"><span>클라우드</span><b>'+(Cloud.signedIn()? '로그인됨 · 자동 동기화' : '로그인 안 됨')+'</b></div>'
    +(usage? '<div class="stat-line"><span>브라우저 전체 사용량</span><b>'+usage+'</b></div>' : '');
}

/* ────────────────────────────── category manager ────────────────────────────── */
function catIndexById(id){
  for(var i=0;i<state.categories.length;i++){ if(state.categories[i].id===id) return i; }
  return -1;
}
function renderCatList(root){
  var list=root.querySelector('#catList');
  if(!list) return;
  var last=state.categories.length-1;
  list.innerHTML=state.categories.map(function(c,i){
    return '<div class="cat-row'+(c.hidden?' hidden':'')+'" data-id="'+c.id+'">'
      +'<div class="cm">'
        +'<input class="cname" value="'+esc(c.name)+'" maxlength="24" aria-label="영역 이름">'
        +'<div class="cm2">'
          +'<label><input type="checkbox" data-f="timer"'+(c.timer?' checked':'')+'> 시간</label>'
          +'<div class="sel-wrap"><select class="mini-sel" data-f="group">'
            +'<option value="english"'+(isEnglish(c)?' selected':'')+'>영어</option>'
            +'<option value="other"'+(!isEnglish(c)?' selected':'')+'>영어 외</option>'
          +'</select></div>'
          +'<button data-a="hide" style="font-size:10.5px;font-weight:800;color:'+(c.hidden?'#2b8396':'#9aa7ad')+'">'+(c.hidden?'숨김':'보임')+'</button>'
        +'</div>'
      +'</div>'
      +'<div class="cat-acts">'
        +'<button data-a="up" aria-label="위로"'+(i===0?' style="opacity:.3"':'')+'>▲</button>'
        +'<button data-a="down" aria-label="아래로"'+(i===last?' style="opacity:.3"':'')+'>▼</button>'
        +'<button data-a="del" class="del" aria-label="삭제">🗑</button>'
      +'</div>'
    +'</div>';
  }).join('');
  attachCatListEvents(root, list);
}
function attachCatListEvents(root, list){
  if(list.getAttribute('data-bound')==='1') return;
  list.setAttribute('data-bound','1');
  list.addEventListener('change', function(e){
    var row=e.target.closest('.cat-row'); if(!row) return;
    var idx=catIndexById(row.dataset.id); if(idx<0) return;
    var f=e.target.getAttribute('data-f');
    if(f==='timer'){ state.categories[idx].timer=!!e.target.checked; }
    else if(f==='group'){ state.categories[idx].group=e.target.value==='english'?'english':'other'; }
    else if(e.target.classList.contains('cname')){
      var v=e.target.value.trim();
      if(!v){ e.target.value=state.categories[idx].name; toast('이름은 비워 둘 수 없어요'); return; }
      state.categories[idx].name=v;
    }
    persistCats(root);
  });
  list.addEventListener('click', function(e){
    var btn=e.target.closest('[data-a]'); if(!btn) return;
    var row=btn.closest('.cat-row'); if(!row) return;
    var idx=catIndexById(row.dataset.id); if(idx<0) return;
    var a=btn.getAttribute('data-a');
    var cats=state.categories;
    if(a==='up' && idx>0){
      var tmp=cats[idx-1]; cats[idx-1]=cats[idx]; cats[idx]=tmp;
    } else if(a==='down' && idx<cats.length-1){
      var tmp2=cats[idx+1]; cats[idx+1]=cats[idx]; cats[idx]=tmp2;
    } else if(a==='hide'){
      cats[idx].hidden=!cats[idx].hidden;
    } else if(a==='del'){
      var nm=catLabel(cats[idx]);
      if(!window.confirm('‘'+nm+'’ 영역을 지울까요?\n이 영역의 지난 기록은 화면에서 안 보이게 돼요(백업 파일에는 남아 있어요).')) return;
      cats.splice(idx,1);
    } else return;
    persistCats(root);
    if(a==='del'||a==='hide') toast('영역을 정리했어요');
  });
}
function persistCats(root){
  state.categories.forEach(function(c,i){ c.order=i; });
  saveNow();
  renderCatList(root);
  refreshAfterCatChange();
  Cloud.pushProfile();
}
function refreshAfterCatChange(){
  if(!current) return;
  updateDraftBadge();
  if(activeTab==='write'){
    renderSections();
    updateTodayAnalysis();
  }
  renderCalendar();
  renderCatChips();
  if(activeTab==='read') renderRead();
}
function addCategory(root){
  var nameInput=root.querySelector('#newCatName');
  var name=nameInput.value.trim();
  if(!name){ toast('영역 이름을 먼저 입력해 주세요'); nameInput.focus(); return; }
  if(state.categories.some(function(c){ return c.name===name; })){ toast('같은 이름의 영역이 이미 있어요'); return; }
  var timer=!!root.querySelector('#newCatTimer').checked;
  var group=root.querySelector('#newCatGroup').value==='english'? 'english':'other';
  state.categories.push({
    id:uid('c'), name:name.replace(/^영어\s*[>›]\s*/,''), timer:timer, group:group, hidden:false
  });
  nameInput.value='';
  persistCats(root);
  toast('‘'+name+'’ 영역을 추가했어요');
  var sh=root.querySelector('.sheet');
  if(sh) sh.scrollTop=sh.scrollHeight;
}
function restoreDefaultCats(root){
  var added=0;
  DEFAULT_CATS.forEach(function(d){
    var found=null;
    for(var i=0;i<state.categories.length;i++){
      if(state.categories[i].id===d.id || state.categories[i].name===d.name){ found=state.categories[i]; break; }
    }
    if(!found){
      state.categories.push({id:d.id, name:d.name, timer:d.timer, group:d.group, hidden:false});
      added++;
    } else if(found.hidden){ found.hidden=false; added++; }
  });
  persistCats(root);
  toast(added? '기본 영역을 되살렸어요' : '기본 영역이 이미 다 있어요');
}
function openCatManager(){
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>🗂 영역 관리</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<p class="hint">▲▼로 순서를 바꾸고, 이름을 눌러 고칠 수 있어요. 숨긴 영역은 기록에 그대로 남고 화면에서만 빠져요.</p>'
      +'<div id="catList" style="margin-top:10px"></div>'
      +'<div class="addcat-form">'
        +'<input class="inp" id="newCatName" placeholder="새 영역 이름 (예: 받아쓰기)" maxlength="24">'
        +'<div class="ar" style="align-items:center">'
          +'<label class="pretty-check"><input type="checkbox" id="newCatTimer" checked> 시간 재기</label>'
          +'<div class="sel-wrap" style="flex:1;min-width:88px"><select class="filter-sel" id="newCatGroup" aria-label="영어 영역인지">'
            +'<option value="other">영어 외</option><option value="english">영어</option>'
          +'</select></div>'
          +'<button class="btn-line teal" id="btnAddCatOk" style="width:auto;flex:0 0 auto;padding:0 16px">추가</button>'
        +'</div>'
        +'<p class="hint">‘영어’로 넣으면 카드에 ‘영어 ›’가 붙고, 영어 총시간에 더해져요.</p>'
      +'</div>'
      +'<button class="btn-line" id="btnRestoreCats" style="margin-top:10px">기본 영역 복원</button>'
    +'</div>';
  openSheet(html, function(root){
    renderCatList(root);
    root.querySelector('#btnAddCatOk').addEventListener('click', function(){ addCategory(root); });
    root.querySelector('#newCatName').addEventListener('keydown', function(e){
      if(e.key==='Enter'){ e.preventDefault(); addCategory(root); }
    });
    root.querySelector('#btnRestoreCats').addEventListener('click', function(){ restoreDefaultCats(root); });
  }, 'cats');
}

/* ────────────────────────────── backup ────────────────────────────── */
/* 기간별 백업: opts 없이 부르면 전체, {from,to}를 주면 그 기간만 담는다.
   기간을 주면 entries·drafts·photoRefs 를 그 날짜만 남기고, photos 에도 그 기간 기록이
   실제로 쓰는 사진만 넣어 파일을 가볍게 만든다. 불러오기(mergeBackupIntoState)와 같은 형식. */
var bkRange='all', bkFrom='', bkTo='';

function bkMonthBounds(offset){
  var now=new Date();
  var first=new Date(now.getFullYear(), now.getMonth()+offset, 1);
  var last=new Date(now.getFullYear(), now.getMonth()+offset+1, 0);
  return {from:ymd(first), to:ymd(last)};
}
function bkPeriod(){
  if(bkRange==='month') return bkMonthBounds(0);
  if(bkRange==='lastmonth') return bkMonthBounds(-1);
  if(bkRange==='custom'){
    var f=bkFrom, t=bkTo;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(f) || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
    if(f>t){ var tmp=f; f=t; t=tmp; }
    return {from:f, to:t};
  }
  return null;   /* 전체 */
}
function bkDot(ds){
  if(!ds) return '';
  return ds.slice(0,4)+'.'+ds.slice(5,7)+'.'+ds.slice(8,10);
}
function bkEntryDates(from,to){
  var out=[];
  Object.keys(state.entries||{}).sort().forEach(function(d){
    if(from && d<from) return;
    if(to && d>to) return;
    if(dayHasRecord(d)) out.push(d);
  });
  return out;
}
function bkPhotoIdsOf(dates){
  var seen={}, out=[];
  (dates||[]).forEach(function(d){
    var secs=sectionsOf(d);
    Object.keys(secs).forEach(function(cid){
      ((secs[cid]||{}).p||[]).forEach(function(id){
        if(!seen[id]){ seen[id]=true; out.push(id); }
      });
    });
  });
  return out;
}
/* 클라우드에만 있는 사진(IndexedDB 에 바이트가 없음)을 받기 위한 서명 URL */
async function bkSignedPhotoUrl(id){
  var ref=(state.photoRefs||{})[id];
  if(!ref || !ref.path || !CLOUD.session) return '';
  var enc=String(ref.path).split('/').map(encodeURIComponent).join('/');
  try{
    var r=await sbApi('/storage/v1/object/sign/diary-photos/'+enc,{method:'POST',body:{expiresIn:3600}});
    if(r && r.ok && r.data && r.data.signedURL) return SB_URL+'/storage/v1'+r.data.signedURL;
  }catch(e){}
  return '';
}
/* 사진 URL 을 받아 data URL 로. 사진이 아닌 응답(JSON·HTML 오류 페이지)은 버린다 */
async function bkFetchDataUrl(url){
  var resp=await fetch(url);
  if(!resp.ok) throw new Error('photo '+resp.status);
  var b=await resp.blob();
  var t=String(b.type||'').toLowerCase();
  if(t && t.indexOf('image/')!==0 && t.indexOf('application/octet-stream')!==0) throw new Error('not image');
  return await blobToDataURL(b);
}
/* 사진 바이트를 JSON 에 넣을 data URL 로 모은다.
   이 기기(IndexedDB·캐시) → 클라우드 버킷(서명 URL) → 외부 HTTPS 표지 순서. */
async function bkPhotoData(ids){
  var photos={}, total=ids.length, signed={};
  for(var i=0;i<total;i++){
    var id=ids[i], rec=PhotoCache.get(id), ref=(state.photoRefs||{})[id]||{};
    try{
      if(rec && rec.blob){ photos[id]=await blobToDataURL(rec.blob); }
      else if(rec && rec.url && rec.url.indexOf('data:')===0){ photos[id]=rec.url; }
      else if(rec && rec.url && /^https?:/.test(rec.url) && !ref.path){
        photos[id]=await bkFetchDataUrl(rec.url);
      }
      else if(ref.path && CLOUD.session){
        if(!signed[id]) signed[id]=await bkSignedPhotoUrl(id);
        if(signed[id]) photos[id]=await bkFetchDataUrl(signed[id]);
      }
      else if(ref.url && /^https?:/.test(ref.url)){
        photos[id]=await bkFetchDataUrl(ref.url);
      }
      else if(rec && rec.url && /^https?:/.test(rec.url)){
        photos[id]=await bkFetchDataUrl(rec.url);
      }
    }catch(e){}
    if(total>40 && (i+1)%20===0) toast('사진 담는 중… '+(i+1)+'/'+total, 1400);
  }
  return photos;
}
async function exportBackup(opts){
  opts=opts||{};
  var from=opts.from||'', to=opts.to||'';
  var ranged=!!(from && to);
  try{
    var st=state, ids=[];
    if(ranged){
      var dates=bkEntryDates(from,to);
      if(!dates.length){
        toast(bkDot(from)+' ~ '+bkDot(to)+' 에는 기록이 없어요. 기간을 바꿔 보세요', 3600);
        return false;
      }      toast('백업 파일을 만드는 중… '+dates.length+'일치 기록', 5000);
      st=clone(state);
      var ents={};
      dates.forEach(function(d){ ents[d]=state.entries[d]; });
      st.entries=ents;
      var dr={};
      Object.keys(st.drafts||{}).forEach(function(d){
        if(d>=from && d<=to) dr[d]=st.drafts[d];
      });
      st.drafts=dr;
      ids=bkPhotoIdsOf(dates);
      /* 메모 사진은 날짜와 상관없으니 기간 백업에도 함께 담는다 */
      memos().forEach(function(m){ (m.photos||[]).forEach(function(id){ if(ids.indexOf(id)<0) ids.push(id); }); });
      var refs={};
      ids.forEach(function(id){ if(state.photoRefs && state.photoRefs[id]) refs[id]=state.photoRefs[id]; });
      st.photoRefs=refs;
    } else {
      toast('백업 파일을 만드는 중… 사진이 많으면 조금 걸려요', 5000);
      /* 전체 — 이 기기에 있는 사진 전부 + 기록이 참조하는(기기에 없는) 원격 사진 */
      var seen={};
      PhotoCache.forEach(function(rec, id){ if(!seen[id]){ seen[id]=true; ids.push(id); } });
      bkEntryDates('','').forEach(function(d){
        bkPhotoIdsOf([d]).forEach(function(id){ if(!seen[id]){ seen[id]=true; ids.push(id); } });
      });
      memos().forEach(function(m){ (m.photos||[]).forEach(function(id){ if(!seen[id]){ seen[id]=true; ids.push(id); } }); });
    }
    var photos=await bkPhotoData(ids);
    state.settings.lastBackupAt=Date.now();
    if(st!==state) st.settings.lastBackupAt=state.settings.lastBackupAt;
    var payload={app:'raeni-diary', v:1, exportedAt:new Date().toISOString(), child:st.child, state:st, photos:photos};
    if(ranged) payload.range={from:from, to:to};
    var blob=new Blob([JSON.stringify(payload)], {type:'application/json'});
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a');
    a.href=url;
    a.download=(state.child.name||'학습')+'-다이어리-'+(ranged? from+'_'+to : todayStr())+'.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function(){ a.remove(); URL.revokeObjectURL(url); }, 1500);
    await saveNow();
    toast(ranged? (bkDot(from)+' ~ '+bkDot(to)+' 백업을 저장했어요 (기록 '+Object.keys(st.entries).length+'일 · 사진 '+Object.keys(photos).length+'장)')
                : '백업 파일을 저장했어요 (다운로드 폴더 확인)', ranged? 4200 : 2400);
    return true;
  }catch(e){
    console.warn(e);
    toast('백업을 만들지 못했어요: '+(e.message||'오류'));
    return false;
  }
}
/* ── 설정 창의 기간 고르기 ── */
function bkPrevInfo(){
  var per=bkPeriod();
  if(bkRange==='custom' && !per) return {warn:true, html:'시작일과 끝나는 날을 모두 골라 주세요'};
  var dates=bkEntryDates(per? per.from:'', per? per.to:'');
  var ids=bkPhotoIdsOf(dates);
  var photoN=ids.filter(function(id){ return PhotoCache.has(id) || (state.photoRefs||{})[id]; }).length;
  var head=per? bkDot(per.from)+' ~ '+bkDot(per.to) : '전체';
  if(!dates.length) return {warn:true, html:'<b>'+esc(head)+'</b>에는 기록이 없어요. 다른 기간을 골라 주세요'};
  return {warn:false, html:'<b>'+esc(head)+'</b> · 기록 <b>'+dates.length+'일</b> · 사진 <b>'+photoN+'장</b>'};
}
function syncBackupRangeUI(root){
  if(!root) return;
  Array.prototype.forEach.call(root.querySelectorAll('#bkChips .rchip'), function(b){
    var on=b.getAttribute('data-bk')===bkRange;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on? 'true':'false');
  });
  var box=root.querySelector('#bkCustom');
  if(box) box.hidden=(bkRange!=='custom');
  var f=root.querySelector('#bkFrom'), t=root.querySelector('#bkTo');
  if(f && document.activeElement!==f) f.value=bkFrom||'';
  if(t && document.activeElement!==t) t.value=bkTo||'';
  var pv=root.querySelector('#bkPrev');
  if(pv){ var p=bkPrevInfo(); pv.className='bk-prev'+(p.warn? ' warn':''); pv.innerHTML=p.html; }
  var btn=root.querySelector('#btnExportRange');
  if(btn) btn.textContent=(bkRange==='all')? '📤 전체 백업 내보내기' : '📤 기간 백업 내보내기';
}
function bindBackupRange(root){
  if(!root || !root.querySelector('#bkChips')) return;
  bkRange='all'; bkFrom=''; bkTo='';
  Array.prototype.forEach.call(root.querySelectorAll('#bkChips .rchip'), function(b){
    b.addEventListener('click', function(){
      bkRange=b.getAttribute('data-bk')||'all';
      if(bkRange==='custom'){
        var mb=bkMonthBounds(0);
        if(!bkFrom) bkFrom=mb.from;
        if(!bkTo) bkTo=mb.to;
        if(bkFrom>bkTo){ var tmp=bkFrom; bkFrom=bkTo; bkTo=tmp; }
      }
      syncBackupRangeUI(root);
      if(bkRange==='custom'){ var f=root.querySelector('#bkFrom'); if(f) f.focus(); }
    });
  });
  function onDate(){
    var f=root.querySelector('#bkFrom'), t=root.querySelector('#bkTo');
    bkFrom=f? f.value : '';
    bkTo=t? t.value : '';
    if(bkFrom && bkTo && bkFrom>bkTo){
      var tmp=bkFrom; bkFrom=bkTo; bkTo=tmp;
      if(f) f.value=bkFrom;
      if(t) t.value=bkTo;
    }
    syncBackupRangeUI(root);
  }
  Array.prototype.forEach.call(root.querySelectorAll('#bkCustom .date-inp'), function(el){
    el.addEventListener('change', onDate);
  });
  syncBackupRangeUI(root);
}
async function exportBackupFromSheet(root){
  var per=bkPeriod();
  if(bkRange==='custom' && !per){ toast('시작일과 끝나는 날을 모두 골라 주세요'); return; }
  var ok=per? await exportBackup({from:per.from, to:per.to}) : await exportBackup();
  if(!ok) return;
  var lb=root.querySelector('#bkLastBackup');
  if(lb) lb.textContent=fmtStamp(state.settings.lastBackupAt);
  syncBackupRangeUI(root);
}
/* ── 백업 병합 준비: 기존 기록은 그대로 두고 파일에 든 날짜만 더한다(같은 날짜는 파일 내용으로 갱신) ── */
function backupMergePlan(src){
  var plan={added:[], overlap:[], catNames:[], remap:{}};
  Object.keys(src.entries||{}).forEach(function(d){
    if(state.entries[d]) plan.overlap.push(d); else plan.added.push(d);
  });
  var knownId={}, byName={};
  state.categories.forEach(function(c){ knownId[c.id]=true; byName[normKey(catBase(c))]=c.id; });
  (src.categories||[]).forEach(function(c){
    if(knownId[c.id]) return;
    var same=byName[normKey(catBase(c))];
    /* 이름이 같은 영역은 새로 만들지 않고 기존 영역 id 로 옮겨 붙인다 */
    if(same){ plan.remap[c.id]=same; return; }
    knownId[c.id]=true; byName[normKey(catBase(c))]=c.id;
    plan.catNames.push(c.name);
  });
  return plan;
}
function mergeBackupIntoState(src, plan){
  var rep={added:0, updated:0, cats:0, books:0, memos:0, ratings:0, growth:0};
  /* 1) 영역 — 기존 영역은 그대로, 파일에만 있는 영역만 뒤에 추가 */
  var knownId={}, byName={};
  state.categories.forEach(function(c){ knownId[c.id]=true; byName[normKey(catBase(c))]=c.id; });
  (src.categories||[]).forEach(function(c){
    if(knownId[c.id]) return;
    var same=byName[normKey(catBase(c))];
    if(same){ plan.remap[c.id]=same; return; }
    knownId[c.id]=true; byName[normKey(catBase(c))]=c.id;
    state.categories.push({id:c.id, name:c.name, timer:!!c.timer, group:c.group, hidden:!!c.hidden, order:state.categories.length});
    rep.cats++;
  });
  state.categories.forEach(function(c,i){ c.order=i; });
  /* 2) 그날 기록 — 파일의 날짜 키만 추가/갱신. 지금 반영했으니 savedAt 은 현재 시각(=이 기기 내용이 최신) */
  Object.keys(src.entries||{}).forEach(function(d){
    var raw=src.entries[d].sections||{}, secs={};
    Object.keys(raw).forEach(function(cid){
      var target=plan.remap[cid]||cid, s=raw[cid], prev=secs[target];
      var sm=Number(s.m)||0, st2=s.t||'', sp=(s.p||[]).slice();
      var spla=normPla(s.pla, s.pg);
      var spgp=(s.pgp===1 || s.pgp===true)? 1 : 0;
      if(!prev){
        secs[target]={m:sm, t:st2, p:sp};
        if(spla) secs[target].pla=spla;
        if(spgp) secs[target].pgp=1;
        return;
      }
      prev.m=(prev.m||0)+(Number(s.m)||0);
      if(s.t && s.t.trim()) prev.t=(prev.t? prev.t+'\n':'')+s.t;
      (s.p||[]).forEach(function(id){ if(prev.p.indexOf(id)<0) prev.p.push(id); });
      if(spla && !prev.pla) prev.pla=spla;
      if(spgp) prev.pgp=1;
    });
    if(!Object.keys(secs).length) return;
    var existed=!!state.entries[d];
    var keepStar=(state.entries[d]&&state.entries[d].star) || (src.entries[d].star? 1:0);
    state.entries[d]={sections:secs, savedAt:Date.now()};
    if(keepStar) state.entries[d].star=1;   /* #97 별표는 백업 불러오기·병합에서도 유지 */
    if(existed) rep.updated++; else rep.added++;
  });
  /* 3) 사진 참조 — 외부(HTTPS) 그림과, 파일에 내장된 사진의 썸네일 표시.
     버킷 경로(path)는 다른 계정 것이라 가져오지 않는다 */
  Object.keys(src.photoRefs||{}).forEach(function(id){
    var r=src.photoRefs[id], cur=state.photoRefs[id];
    if(cur){
      /* 이미 있는 참조 — 파일이 썸네일 표시를 갖고 있는데 빠져 있으면 표시만 보탠다
         (예전 버전에서 병합해 표시를 잃은 기록을 같은 파일로 다시 불러올 때 되살아난다) */
      if(r && r.thumb===true && cur.thumb!==true){ cur.thumb=true; if(!cur.kind && r.kind) cur.kind=r.kind; }
      if(r && r.title && !cur.title) cur.title=String(r.title).slice(0,120);
      if(r && r.channel && !cur.channel) cur.channel=String(r.channel).slice(0,80);
      /* #63 파일에만 크기 조절 값이 있으면 보탠다 */
      if(r && !normPhotoW(cur.w) && normPhotoW(r.w)) cur.w=normPhotoW(r.w);
      /* #107 파일에만 사진 비율이 있으면 보탠다 */
      if(r && !normPhotoAR(cur.ar) && normPhotoAR(r.ar)) cur.ar=normPhotoAR(r.ar);
      return;
    }
    if(r && r.url && /^https?:\/\//i.test(r.url)){
      var o={url:r.url, storage:'url'};
      if(typeof r.fallback==='string' && /^https?:\/\//i.test(r.fallback)) o.fallback=r.fallback;
      state.photoRefs[id]=Object.assign(o, refThumbFields(r));
    }
    else if(r && r.thumb) state.photoRefs[id]=Object.assign({ thumb: true, kind: r.kind || 'cover' }, refThumbFields(r));
    /* #63 사진 크기 비율·#107 사진 비율만이라도 이 기기 사진에 남긴다 (버킷 경로는 가져오지 않는다) */
    else if(r && (normPhotoW(r.w) || normPhotoAR(r.ar))) state.photoRefs[id]=Object.assign({ local:true }, refThumbFields(r));
  });
  /* 4) 책장 — 제목/저자 기준 합집합 (기존 책장은 그대로 유지) */
  var before=(state.bookshelf||[]).length;
  state.bookshelf=mergeBookshelf(src.bookshelf, state.bookshelf||[]);
  rep.books=Math.max(0, state.bookshelf.length-before);
  /* 5) 아이 정보 — 비어 있을 때만 채운다 */
  if(!state.child.name && src.child.name) state.child.name=src.child.name;
  if(!state.child.grade && src.child.grade) state.child.grade=src.child.grade;
  /* 6) 설정 — 기존 값이 비어 있는 항목만 */
  Object.keys(src.settings||{}).forEach(function(k){
    if(k==='bookshelf') return;
    var cur=state.settings[k];
    if(cur===undefined || cur===null || cur==='') state.settings[k]=src.settings[k];
  });
  /* 6-1) 책장 표시 설정(병합·숨김·이름·양식)도 파일에서 살린다 — 원문은 그대로 */
  var ss=src.settings||{};
  if(Array.isArray(ss.shelfGroups) && ss.shelfGroups.length){
    if(!Array.isArray(state.settings.shelfGroups)) state.settings.shelfGroups=[];
    var haveG={};
    state.settings.shelfGroups.forEach(function(g){ haveG[g.id]=1; });
    normShelfGroups(ss.shelfGroups).forEach(function(g){ if(!haveG[g.id]){ state.settings.shelfGroups.push(g); haveG[g.id]=1; } });
    state.settings.shelfGroups=normShelfGroups(state.settings.shelfGroups);
  }
  if(Array.isArray(ss.shelfRemoved) || Array.isArray(ss.shelfHidden)){
    var rmB=strList((ss.shelfRemoved||[]).concat(ss.shelfHidden||[]), 3000);
    state.settings.shelfRemoved=strList((state.settings.shelfRemoved||[]).concat(rmB), 3000);
  }
  var ovB=normShelfOverrides(ss.shelfOverrides);
  Object.keys(ovB).forEach(function(k){ if(!state.settings.shelfOverrides[k]) state.settings.shelfOverrides[k]=ovB[k]; });
  var exB=normCountMap(ss.shelfExtra);
  Object.keys(exB).forEach(function(k){ state.settings.shelfExtra[k]=Math.max(Number(state.settings.shelfExtra[k])||0, exB[k]); });
  var tpB=normTemplates(ss.templates);
  Object.keys(tpB).forEach(function(k){
    var c=state.settings.templates[k];
    if(!c || (tpB[k].at||0)>(c.at||0)) state.settings.templates[k]=tpB[k];
  });
  /* #141 양식 여러 개 — 같은 id는 더 최근 것, 새 양식은 더한다 */
  var tpL=normTplItems(ss.tplList);
  if(!tpL.length) tpL=tplItemsFrom(ss.templates, 'tpB');
  if(tpL.length){
    var curT=normTplItems(state.settings.tplList), byT={};
    curT.forEach(function(x){ byT[x.id]=x; });
    var addedT=0;
    tpL.forEach(function(x){
      var have=byT[x.id];
      if(!have){ curT.push(x); byT[x.id]=x; addedT++; }
      else if((x.at||0)>(have.at||0)){ curT[curT.indexOf(have)]=x; byT[x.id]=x; addedT++; }
    });
    if(addedT){ state.settings.tplList=normTplItems(curT); state.settings.tplAt=Date.now(); tplSyncLegacy(); }
  }
  state.settings.shelfAt=Math.max(Number(state.settings.shelfAt)||0, Number(ss.shelfAt)||0, Date.now());
  /* 6-2) 메모장 — 같은 메모는 더 최근 것, 새 메모는 더한다 (기존 메모는 그대로) */
  var memB=normMemos(ss.memos||[]);
  if(memB.length){
    var curM=memos().slice(), byId={};
    curM.forEach(function(m){ byId[m.id]=m; });
    memB.forEach(function(m){
      var have=byId[m.id];
      if(!have){ curM.push(m); byId[m.id]=m; rep.memos++; return; }
      if((Number(m.updatedAt)||0)>(Number(have.updatedAt)||0)){
        var mi=curM.indexOf(have);
        if(mi>=0){ curM[mi]=m; rep.memos++; }
      }
    });
    if(rep.memos){ state.settings.memos=normMemos(curM); state.settings.memoAt=Date.now(); }
  }
  /* 6-3) 별점 — 아직 안 매긴 항목만 채운다 */
  var ratB=normRatings(ss.shelfRatings);
  Object.keys(ratB).forEach(function(k){
    if(!(state.settings.shelfRatings||{})[k]){ state.settings.shelfRatings[k]=ratB[k]; rep.ratings++; }
  });
  /* 6-4) 🍳 레시피 — 같은 id는 더 최근 것, 새 레시피는 더한다 */
  var rcB=normRecipes(ss.recipes||[]);
  if(rcB.length){
    var curR=recipes().slice(), byR={};
    curR.forEach(function(x){ byR[x.id]=x; });
    var addedR=0;
    rcB.forEach(function(x){
      if(!byR[x.id]){ curR.push(x); byR[x.id]=x; addedR++; }
    });
    if(addedR){ state.settings.recipes=normRecipes(curR); state.settings.recipeAt=Date.now(); }
    var fB=strList(ss.recipeFolders,50);
    if(fB.length){
      var curF=recipeFolders();
      fB.forEach(function(f){ if(curF.indexOf(f)<0) curF.push(f); });
      state.settings.recipeFolders=curF;
    }
  }
  /* 6-5) 📏 성장 기록 — 같은 날짜는 더 최근에 고친 것, 새 날짜는 더한다 */
  var grB=normGrowthRecords(ss.growthRecords||[]);
  if(grB.length){
    var curG=growthList().slice(), byG={};
    curG.forEach(function(g){ byG[g.date]=g; });
    var addedG=0;
    grB.forEach(function(g){
      var have=byG[g.date];
      if(!have){ curG.push(g); byG[g.date]=g; addedG++; return; }
      if((Number(g.at)||0)>(Number(have.at)||0)){ curG[curG.indexOf(have)]=g; byG[g.date]=g; addedG++; }
    });
    if(addedG){ state.settings.growthRecords=normGrowthRecords(curG); growthTouch(); rep.growth=addedG; }
    if(Number(ss.growthSeed)) state.settings.growthSeed=Math.max(Number(state.settings.growthSeed)||0, Number(ss.growthSeed)||0);
  }
  /* 6-6) 🧭 체험 찜·다녀옴 — 더 최근에 바꾼 쪽을 따르고, 표지 참조는 합친다 */
  var eb=Number(ss.expAt)||0, el=Number(state.settings.expAt)||0;
  if(eb && (eb>el || !el)){
    state.settings.expStar=normExpIds((ss.expStar||[]).concat(state.settings.expStar||[]));
    var vb=normExpVisit(ss.expVisit), vl=normExpVisit(state.settings.expVisit);
    Object.keys(vb).forEach(function(k){ if(!vl[k]) vl[k]=vb[k]; });
    state.settings.expVisit=vl;
    state.settings.expAt=Math.max(eb, el);
  }
  var epB=normExpPhotos(ss.expPhotos);
  if(Object.keys(epB).length){
    if(!state.settings.expPhotos) state.settings.expPhotos={};
    Object.keys(epB).forEach(function(id){ if(!state.settings.expPhotos[id]) state.settings.expPhotos[id]=epB[id]; });
  }
  return rep;
}
async function pushImportedDates(dates){
  if(!CLOUD.session) return;
  for(var i=0;i<dates.length;i++){
    await pushEntry(dates[i]);
    if(dates.length>4 && (i+1)%4===0) toast('☁️ 클라우드에 올리는 중… '+(i+1)+'/'+dates.length, 1600);
  }
  try{ await pushProfileNow(); }catch(e){}
  toast('☁️ 클라우드에도 저장했어요', 2500);
}
function importBackupFile(file){
  if(!file) return;
  var reader=new FileReader();
  reader.onload=function(){
    var data;
    try{ data=JSON.parse(String(reader.result)); }
    catch(e){ toast('백업 파일을 읽을 수 없어요 (JSON 형식 아님)'); return; }
    /* 백업 파일이 아니어도 위시리스트 배열만 있으면 그것만 병합한다 */
    var rawWish=null;
    if(Array.isArray(data)) rawWish=data;
    else if(data && typeof data==='object'){
      if(Array.isArray(data.wishlist)) rawWish=data.wishlist;
      else if(data.state && data.state.settings && Array.isArray(data.state.settings.wishlist)) rawWish=data.state.settings.wishlist;
      else if(data.state && Array.isArray(data.state.wishlist)) rawWish=data.state.wishlist;
    }
    if(!(data && data.app==='raeni-diary' && data.state)){
      if(rawWish){ importWishlistOnly(rawWish); return; }
      toast('이 앱의 백업 파일이 아니에요');
      return;
    }
    var src;
    try{ src=normalizeState(data.state); }
    catch(e){ toast('백업 파일 내용을 알아보지 못했어요'); return; }
    var plan=backupMergePlan(src);
    var n=Object.keys(src.entries||{}).length;
    var wishAdd=rawWish? wishMergeCount(rawWish) : 0;
    var memoHave={};
    memos().forEach(function(m){ memoHave[m.id]=1; });
    var memoAdd=normMemos((src.settings||{}).memos||[]).filter(function(m){ return !memoHave[m.id]; }).length;
    var photoMap=data.photos||{};
    var freshPhotos=Object.keys(photoMap).filter(function(id){
      var rec=PhotoCache.get(id);
      return !(rec && (rec.blob || rec.url));
    });
    if(!n && !freshPhotos.length && !wishAdd && !memoAdd){ toast('백업 파일에 새로 담을 기록이 없어요'); return; }
    var msg='기존 기록은 그대로 두고, 파일의 '+n+'일치 기록만 추가할까요? (같은 날짜가 있으면 파일 내용으로 업데이트됩니다)';
    msg+='\n\n· 새 날짜 '+(n-plan.overlap.length)+'일';
    if(plan.overlap.length) msg+=' · 파일 내용으로 바뀌는 날짜 '+plan.overlap.length+'일';
    if(freshPhotos.length) msg+='\n· 새 사진 '+freshPhotos.length+'장';
    if(plan.catNames.length) msg+='\n· 새 영역 '+plan.catNames.join(', ');
    if(wishAdd) msg+='\n· 새 위시리스트 '+wishAdd+'개';
    if(memoAdd) msg+='\n· 새 메모 '+memoAdd+'개';
    if(!window.confirm(msg)) return;
    (async function(){
      try{
        var rep=mergeBackupIntoState(src, plan);
        var wishN=rawWish? wishMergeAdd(rawWish) : 0;
        var ids=Object.keys(photoMap), restored=0, failed=0;
        for(var i=0;i<ids.length;i++){
          var cur=PhotoCache.get(ids[i]);
          if(cur && (cur.blob || cur.url)) continue;   /* 이 기기에 이미 있는 사진은 건드리지 않는다 */
          try{
            await PhotoStore.put(ids[i], dataURLToBlob(photoMap[ids[i]]));
            restored++;
          }catch(e){ failed++; }
          if((restored+failed)%20===0) toast('사진 저장 중… '+(restored+failed)+'/'+ids.length, 1400);
        }
        hydratePhotoRefs();
        await saveNow();
        var dates=Object.keys(src.entries||{});
        renderAll();
        closeSheetUI();
        var ext='';
        if(rep.cats) ext+=' · 영역 '+rep.cats+'개';
        if(rep.books) ext+=' · 책 '+rep.books+'권';
        if(rep.memos) ext+=' · 메모 '+rep.memos+'개';
        if(wishN) ext+=' · 위시리스트 '+wishN+'개';
        toast('백업을 병합했어요 · 새 기록 '+rep.added+'일'+(rep.updated? ' · 갱신 '+rep.updated+'일':'')
          +(restored? ' · 사진 '+restored+'장':'')+ext+(failed? ' ('+failed+'장 실패)':''), 5200);
        if(CLOUD.session && dates.length) queueSync(function(){ return pushImportedDates(dates); });
      }catch(e){
        console.warn(e);
        toast('불러오기 중 문제가 생겼어요: '+(e.message||'오류'));
      }
    })();
  };
  reader.onerror=function(){ toast('파일을 읽지 못했어요'); };
  reader.readAsText(file);
}

/* ────────────────────────────── navigation ────────────────────────────── */
function selectDate(ds){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(ds)) return;
  var changed=(ds!==selected);
  if(changed){
    var hadUnsaved=hasUnsavedEdits();
    flushAutoSave();   /* #163 그 날 변경분은 임시저장본으로만 남긴다 */
    if(hadUnsaved) warnUnsaved();
  }
  selected=ds;
  var d=parseYmd(ds);
  viewY=d.getFullYear(); viewM=d.getMonth();
  loadEditor(ds);
  renderCalendar();
  renderWrite();
  updateDraftBadge();
  if(activeTab==='read') renderRead();
  renderPcSide();
  syncHdrDate();
  if(changed) histPushNav();
  uiPersistNow();
}
function shiftMonth(n){
  var m=viewM+n, y=viewY;
  while(m<0){ m+=12; y--; }
  while(m>11){ m-=12; y++; }
  viewY=y; viewM=m;
  renderCalendar();
}
/* #30 기록 탭 하나로 쓰기·보기 스위칭 (탭을 한 번 더 누르면 서로 바뀐다) */
var recordLast='write';
function recordTabLabel(mode){ return (mode==='read')? '📖 보기' : '📝 기록'; }
function syncTabUI(name){
  var rt=$('tabRecord');
  if(rt){
    var isRec=(name==='write'||name==='read');
    rt.classList.toggle('active', isRec);
    rt.setAttribute('aria-selected', isRec?'true':'false');
    var lab=recordTabLabel(isRec? name : recordLast);
    rt.innerHTML='<span class="tl tl-long">'+lab+'</span><span class="tl tl-short">'+lab+'</span>';
  }
  if($('tabMemo')){ $('tabMemo').classList.toggle('active', name==='memo'); $('tabMemo').setAttribute('aria-selected', name==='memo'?'true':'false'); }
  if($('tabQuest')){ $('tabQuest').classList.toggle('active', name==='quest'); $('tabQuest').setAttribute('aria-selected', name==='quest'?'true':'false'); }
  if($('view-write')) $('view-write').hidden = name!=='write';
  if($('view-read')) $('view-read').hidden = name!=='read';
  /* #170 📚 책장·🍳 음식은 래니😚 페이지 안에서만 보인다 */
  if($('view-shelf')) $('view-shelf').hidden = !(kidOpen && kidTab==='shelf');
  if($('view-food')) $('view-food').hidden = !(kidOpen && kidTab==='food');
  if($('view-quest')) $('view-quest').hidden = name!=='quest';
  /* #71 🧭 체험는 메인 탭에서 빠져 래니😚 페이지 안에서 열린다 (view-exp 는 kidPaneExp 안) */
  /* 달력은 쓰기·보기 상단의 초소형 달력 하나로 통일했다 */
  if($('calCard')) $('calCard').style.display='none';
}
function switchTab(name){
  if(name==='memo'){ showKidPage('memo'); return; }
  if(name==='exp'){ showKidPage('exp'); return; }   /* #71 체험은 래니😚 페이지 안에서 */
  if(name==='shelf'){ showKidPage('shelf'); return; }   /* #170 책장도 래니😚 페이지 안에서 */
  if(name==='food'){ showKidPage('food'); return; }     /* #170 음식도 래니😚 페이지 안에서 */
  if(name!=='write' && name!=='read' && name!=='shelf' && name!=='food' && name!=='quest') name='write';
  var changed=(name!==activeTab);
  if(activeTab==='write' && name!=='write'){
    var hadUnsaved=hasUnsavedEdits();
    flushAutoSave();   /* #163 탭을 옮길 때도 기록에는 넣지 않고 임시저장본만 */
    if(hadUnsaved) warnUnsaved();
  }
  activeTab=name;
  if(name==='write' || name==='read') recordLast=name;
  if(changed) memoOpenId='';   /* 탭을 옮기면 메모장은 목록부터 */
  syncTabUI(name);
  lastTabSave(name);   /* #161 해시·localStorage 에 현재 탭을 남겨 새로고침해도 같은 탭 */
  if(name==='write'){ renderWrite();
    var bar=document.querySelector('.actionbar'); if(bar) bar.style.display='flex';
  } else if(name==='read'){
    renderRead();
  } else if(name==='memo'){
    renderMemo();
  } else if(name==='food'){
    renderFood();
  } else if(name==='quest'){
    renderQuest(); qLoad();
  } else {
    renderShelf();
  }
  window.scrollTo(0,0);
  renderPcSide();
  syncHdrDate();
  if(changed) histPushNav();
  uiPersistNow();
}
function renderAll(){
  renderHeader();
  syncTabUI(activeTab);
  renderCalendar();
  loadEditor(selected);
  renderWrite();
  updateDraftBadge();
  loadView();
  renderCatChips();
  syncRangeUI();
  renderRead();
  renderShelf();
  renderMemo();
  renderFood();
  renderExp();
  renderCumStats();
  applyTip();
  syncHdrDate();
}
function applyTip(){
  $('tipBanner').hidden = !!state.settings.tipDismissed;
}

/* ────────────────────────────── editing actions ────────────────────────────── */
/* #87 자동 저장 — 입력·체크·시간·사진 변경 후 잠시(900ms) 있으면 그 날 기록을 확정해
   이 기기(IndexedDB·localStorage)와 클라우드에 저절로 저장한다. 화면은 다시 그리지 않아
   커서·포커스가 그대로다. 저장 상태는 상단 동기화 알약이 `⏳ 저장 중` → `✓ 저장됨` 으로 보여 준다. */
var autoSaveTimer=null, autoDirty=false;
var autoPushTimer=null, autoPushDate='', autoPushAt=0;
var savePillTimer=null;
function savePill(kind){
  var el=$('cloudPill'); if(!el) return;
  if(kind==='saving'){ el.textContent='⏳ 저장 중'; el.className='cloud-pill syncing'; }
  else { el.textContent='✓ 저장됨'; el.className='cloud-pill saved'; }
  clearTimeout(savePillTimer);
  savePillTimer=setTimeout(restoreSavePill, kind==='saving'? 6000 : 1700);
}
function restoreSavePill(){
  clearTimeout(savePillTimer); savePillTimer=null;
  if(!$('cloudPill')) return;
  if(!CLOUD.session){ setPill('off'); return; }
  if(CLOUD.err) setPill('error', CLOUD.err); else setPill('synced');
}
function scheduleAutoSave(){
  /* #163 자동 확정은 쓰지 않는다 — 호출하는 곳이 남아 있어도 '저장 안 됨' 표시만 한다 */
  autoDirty=true;
}
/* 화면을 다시 그리지 않고 그 날 기록만 확정 (커서·포커스 유지). 동기 실행이라 pagehide 에도 안전 */
function commitCurrentQuiet(){
  if(!current) return false;
  var d=current.date;
  var secs=normalizeSections(current.sections, true);
  var n=Object.keys(secs).length;
  if(!n){
    delete state.entries[d];
    delete state.drafts[d];
    current.isDraft=false;
  } else {
    state.entries[d]={sections:secs, savedAt:Date.now()};
    if(current.star) state.entries[d].star=1;   /* #97 ⭐ 하이라이트 표시를 저장에 함께 넣는다 */
    delete state.drafts[d];
    current.isDraft=false;
  }
  state.savedAt=Date.now();
  try{ lsSet(LS_STATE, state); }catch(e){}
  hotDraftClear();          /* #130 기록으로 확정됐으니 즉시 사본은 지운다 */
  return true;
}
/* 클라우드 올리기는 너무 잦지 않게 묶는다 (기본 6초 간격, 날짜 이동·탭 전환·이탈 때는 바로) */
function pushFromDate(date, now){
  if(!CLOUD.session || !date) return;
  if(now){
    if(autoPushTimer){ clearTimeout(autoPushTimer); autoPushTimer=null; }
    autoPushDate=''; autoPushAt=Date.now();
    Cloud.pushEntry(date);
    return;
  }
  autoPushDate=date;
  if(autoPushTimer) return;
  var wait=Math.max(0, 6000-(Date.now()-autoPushAt));
  autoPushTimer=setTimeout(function(){
    autoPushTimer=null;
    var d=autoPushDate; autoPushDate='';
    if(!d) return;
    autoPushAt=Date.now();
    Cloud.pushEntry(d);
  }, wait);
}
async function autoSaveNow(opts){
  opts=opts||{};
  clearTimeout(autoSaveTimer);
  if(!current) return;
  if(syncEditorsQuiet()) autoDirty=true;   /* #130 화면 글자를 먼저 저장 글자로 */
  if(!autoDirty && !opts.force) return;
  autoDirty=false;
  var date=current.date;
  var emptyNow=!Object.keys(normalizeSections(current.sections, true)).length;
  commitCurrentQuiet();
  updateDraftBadge();
  if(opts.toastEmpty && emptyNow) toast('저장할 내용이 없어 빈 날로 두었어요');
  savePill('saving');
  await saveNow();
  savePill('saved');
  pushFromDate(date, opts.now);
}
/* 날짜 이동·탭 전환·페이지 이탈에서 남은 변경을 바로 확정한다 */
function flushAutoSave(now){
  /* #163 날짜 이동·탭 전환·앱 이탈에서는 쓰던 글을 '임시저장본'으로만 남긴다.
     기록(entries)·클라우드에는 들어가지 않는다 — 그것은 `💾 저장`을 누를 때만. */
  return stashUnsavedQuiet();
}
function stashUnsavedQuiet(){
  if(!current) return false;
  try{ if(syncEditorsQuiet()) autoDirty=true; }catch(e){}
  if(!autoDirty) return false;
  var d=current.date;
  var secs=normalizeSections(current.sections, false);
  if(Object.keys(secs).length){
    state.drafts[d]={sections:secs, at:Date.now()};
    if(current.star) state.drafts[d].star=1;
    current.isDraft=true;
  }
  try{ hotDraftWrite(); }catch(e){}
  try{ saveNow(); }catch(e){}    /* 이 기기의 사본만 — 서버에는 안 올린다 */
  updateDraftBadge();
  return true;
}
async function doSave(opts){
  opts=opts||{};
  if(!current) return;
  syncEditorsQuiet();
  autoDirty=true;
  await autoSaveNow({force:true, now:true, toastEmpty:opts.toastEmpty!==false});
}
/* #130 기록 화면 구석의 저장 버튼 — 직접 누르면 바로 기기+클라우드 저장하고 상태를 보여 준다 */
var saveBtnTimer=null;
function setSaveBtn(kind){
  var b=$('btnSaveW'); if(!b) return;
  b.classList.toggle('saving', kind==='saving');
  b.classList.toggle('saved', kind==='saved');
  if(kind==='saving') b.innerHTML='<span class="sv-ic" aria-hidden="true">⏳</span>';
  else if(kind==='saved') b.innerHTML='<span class="sv-ic" aria-hidden="true">✓</span>';
  else b.innerHTML='<span class="sv-ic" aria-hidden="true">💾</span>';
  var lbl = kind==='saving'? '저장 중' : (kind==='saved'? '저장됨' : '저장');
  b.setAttribute('aria-label', lbl); b.setAttribute('title', lbl);
}
function hasUnsavedEdits(){
  if(!current || !current.isDraft) return false;
  return Object.keys(current.sections||{}).some(function(k){ return hasContent(current.sections[k]); });
}
var unsavedWarnAt=0;
function warnUnsaved(){
  var now=Date.now();
  if(now-unsavedWarnAt<15000) return;
  unsavedWarnAt=now;
  toast('✏️ 저장 안 한 글이 있어요 — 그 날짜에 임시로 남겨 뒀어요. 💾 저장을 누르면 기록에 들어가요', 3400);
}
async function doSaveUser(){
  if(!current) return;
  clearTimeout(saveBtnTimer);
  var any=Object.keys(current.sections).some(function(k){ return hasContent(current.sections[k]); });
  setSaveBtn('saving');
  try{ await doSave({toastEmpty:false}); }catch(e){}
  updateDraftBadge();
  setSaveBtn(any? 'saved' : '');
  if(any) toast('저장했어요', 1300);
  else toast('저장할 내용이 없어 빈 날로 두었어요');
  saveBtnTimer=setTimeout(function(){ setSaveBtn(''); }, 1400);
}
async function doDraft(){
  if(!current) return;
  var has=Object.keys(current.sections).some(function(k){ return hasContent(current.sections[k]); });
  state.drafts[current.date]={sections: current.sections, at: Date.now()};
  current.isDraft=true;
  await saveNow();
  updateDraftBadge();
  toast(has? '임시저장했어요 — 나중에 이어서 쓸 수 있어요' : '아직 쓴 내용이 없어요');
}
function doReset(){
  if(!current) return;
  var has=Object.keys(current.sections).some(function(k){ return hasContent(current.sections[k]); });
  if(!has){ toast('비울 내용이 없어요'); return; }
  if(!window.confirm('이 날짜에 입력한 내용을 모두 지울까요?\n‘저장’을 눌러야 실제 기록에 반영돼요.')) return;
  current.sections={};
  markEdited();
  renderSections();
  updateDraftBadge();
  toast('입력한 내용을 지웠어요');
}
function updateTimeUI(art, m){
  var h=Math.floor(m/60), mm=m%60;
  var hIn=art.querySelector('[data-field="h"]'), mIn=art.querySelector('[data-field="m"]');
  if(hIn) hIn.value = h? h : '';
  if(mIn) mIn.value = mm? mm : '';
  Array.prototype.forEach.call(art.querySelectorAll('.chip[data-min]'), function(ch){
    ch.classList.toggle('on', (parseInt(ch.getAttribute('data-min'),10)||0)===m);
  });
  var sec=current.sections[art.getAttribute('data-cat')];
  art.classList.toggle('is-filled', hasContent(sec));
  updateTodayAnalysis();
  updateWtInfo();
}
function compressImage(file, maxDim, quality){
  maxDim=maxDim||1600; quality=quality||0.82;
  return new Promise(function(resolve,reject){
    if(!/^image\//.test(file.type)){ reject(new Error('이미지가 아니에요')); return; }
    var url=URL.createObjectURL(file);
    var img=new Image();
    img.onload=function(){
      var w=img.naturalWidth||img.width, h=img.naturalHeight||img.height;
      try{
        var scale=Math.min(1, maxDim/Math.max(w,h));
        var cw=Math.max(1, Math.round(w*scale)), ch=Math.max(1, Math.round(h*scale));
        var cv=document.createElement('canvas');
        cv.width=cw; cv.height=ch;
        var ctx=cv.getContext('2d');
        ctx.fillStyle='#ffffff'; ctx.fillRect(0,0,cw,ch);
        ctx.drawImage(img,0,0,cw,ch);
        var done=function(blob){
          URL.revokeObjectURL(url);
          if(blob){ try{ blob._ar=cw/ch; }catch(e){} resolve(blob); }
          else { try{ resolve(dataURLToBlob(cv.toDataURL('image/jpeg',quality))); }catch(e){ reject(new Error('변환 실패')); } }
        };
        if(cv.toBlob) cv.toBlob(done,'image/jpeg',quality);
        else done(null);
      }catch(err){ URL.revokeObjectURL(url); reject(err); }
    };
    img.onerror=function(){ URL.revokeObjectURL(url); reject(new Error('사진을 읽을 수 없어요')); };
    img.src=url;
  });
}
/* ── #33 올린 사진 90도 회전 — 실제 이미지 바이트까지 돌린다 ──────────────
   IndexedDB의 blob(또는 URL 그림)을 캔버스로 90° 시계 반대(왼쪽) 방향 회전 → 다시 저장 →
   클라우드 버킷의 같은 경로에 덮어 올린다(x-upsert). URL 참조 그림은 받아진 바이트를
   버킷으로 옮겨 같은 사진이 다른 기기에서도 돌아간 채로 보이게 한다. */
function rotateBlob90(blob){
  return new Promise(function(resolve, reject){
    if(!blob || !/^image\//.test(blob.type||'image/')){ reject(new Error('이미지가 아니에요')); return; }
    var url=URL.createObjectURL(blob);
    var img=new Image();
    img.onload=function(){
      try{
        var w=img.naturalWidth||img.width, h=img.naturalHeight||img.height;
        if(!w || !h) throw new Error('사진 크기를 읽지 못했어요');
        var cv=document.createElement('canvas');
        cv.width=h; cv.height=w;
        var ctx=cv.getContext('2d');
        ctx.fillStyle='#ffffff'; ctx.fillRect(0,0,h,w);
        ctx.translate(0,w); ctx.rotate(-Math.PI/2);
        ctx.drawImage(img,0,0,w,h);
        var done=function(out){
          URL.revokeObjectURL(url);
          if(out) resolve(out);
          else { try{ resolve(dataURLToBlob(cv.toDataURL('image/jpeg',0.9))); }catch(e){ reject(new Error('회전 실패')); } }
        };
        if(cv.toBlob) cv.toBlob(done,'image/jpeg',0.9);
        else done(null);
      }catch(err){ URL.revokeObjectURL(url); reject(err); }
    };
    img.onerror=function(){ URL.revokeObjectURL(url); reject(new Error('사진을 읽을 수 없어요')); };
    img.src=url;
  });
}
async function sbPutPhotoBlob(path, blob){
  var enc=String(path).split('/').map(encodeURIComponent).join('/');
  var r=await sbApi('/storage/v1/object/diary-photos/'+enc, {
    method:'POST',
    /* 회전 결과가 다른 기기에도 빨리 보이도록 짧게 캐시한다 */
    headers:{'Content-Type':'image/jpeg','x-upsert':'true','cache-control':'max-age=60'},
    body:blob
  });
  if(!r.ok) throw new Error('사진을 클라우드에 올리지 못했어요');
  return true;
}
async function rotatePhoto(id, opts){
  opts=opts||{};
  if(!id || (!state.photoRefs[id] && !PhotoCache.has(id))){ toast('사진을 찾지 못했어요'); return false; }
  var rec=PhotoCache.get(id), blob=rec && rec.blob;
  if(!blob){
    var u=photoUrl(id);
    if(!u){ toast('사진을 찾지 못했어요'); return false; }
    try{
      var rs=await fetch(u, {mode:'cors', cache:'no-store'});
      if(!rs.ok) throw new Error('status '+rs.status);
      var b=await rs.blob();
      if(!/^image\//.test(b.type||'')) throw new Error('not-image');
      blob=b;
    }catch(e){
      toast('외부 링크로 불러온 그림이라 돌릴 수 없어요', 3000);
      return false;
    }
  }
  var out;
  try{ out=await rotateBlob90(blob); }
  catch(e){ toast('사진을 돌리지 못했어요'); return false; }
  try{ await PhotoStore.put(id, out); }
  catch(e){ toast('사진을 저장하지 못했어요 — 저장 공간을 확인해 주세요', 3200); return false; }
  var ref=state.photoRefs[id]||{};
  if(CLOUD.session){
    try{
      var path=ref.path || (CLOUD.uid+'/'+(opts.folder||'rot')+'/'+id+'.jpg');
      await sbPutPhotoBlob(path, out);
      state.photoRefs[id]=Object.assign({}, refThumbFields(ref), {path:path, storage:'supabase'});
    }catch(e){ console.warn('rotate upload failed', e); }
  }
  /* #107 90도 돌면 가로세로가 뒤집힌다 — 자동 배치가 바로 따라오게 */
  var arOld=photoAROf(id);
  if(arOld) photoSetAR(id, 1/arOld);
  scheduleSave();
  return true;
}
/* 회전 뒤 그 사진이 보이는 화면만 다시 그린다 */
function refreshAfterRotate(id){  if(activeTab==='write') renderSections();
  else if(activeTab==='read') renderRead();
  else if(activeTab==='food') renderFood();
  else if(activeTab==='shelf') renderShelf();
  if(kidOpen) renderKid();
  if($('lightbox') && !$('lightbox').hidden) renderLightbox();
  if(recipeEditPhoto && recipeEditPhoto===id && sheetEl) drawRecipePhoto();
  if(memoDraft && sheetEl && sheetEl.querySelector('#memoBodyIn')) drawMemoPhotoStrip();
}
/* ── #67 본문 사진 자르기(크롭) ──────────────────────────────────
   큰 사진 칩의 ✂ 버튼(또는 사진 카드의 `✂ 자르기`)을 누르면 네모 영역을 터치·마우스로
   조절해 잘라 저장한다. 자른 결과는 실제 이미지 바이트로 바뀌고 IndexedDB·클라우드
   버킷의 같은 경로에 함께 덮어 올라간다(다른 기기·미리보기·보기 화면까지 반영). */
var cropUI=null;
function cropImgBlob(blob, sx, sy, sw, sh){
  return new Promise(function(resolve, reject){
    if(!blob || !/^image\//.test(blob.type||'')){ reject(new Error('사진이 아니에요')); return; }
    var url=URL.createObjectURL(blob), img=new Image();
    img.onload=function(){
      try{
        var maxDim=1600, sc=Math.min(1, maxDim/Math.max(sw,sh));
        var cw=Math.max(1, Math.round(sw*sc)), ch=Math.max(1, Math.round(sh*sc));
        var cv=document.createElement('canvas'); cv.width=cw; cv.height=ch;
        var ctx=cv.getContext('2d');
        ctx.fillStyle='#ffffff'; ctx.fillRect(0,0,cw,ch);
        try{ ctx.imageSmoothingQuality='high'; }catch(e){}
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
        var done=function(out){
          URL.revokeObjectURL(url);
          if(out) resolve(out);
          else { try{ resolve(dataURLToBlob(cv.toDataURL('image/jpeg',0.9))); }catch(e){ reject(new Error('자르지 못했어요')); } }
        };
        if(cv.toBlob) cv.toBlob(done,'image/jpeg',0.9);
        else done(null);
      }catch(err){ URL.revokeObjectURL(url); reject(err); }
    };
    img.onerror=function(){ URL.revokeObjectURL(url); reject(new Error('사진을 읽을 수 없어요')); };
    img.src=url;
  });
}
/* 바뀐 사진 바이트를 이 기기(IndexedDB)와 클라우드 버킷 같은 경로에 함께 저장한다 */
async function storePhotoBlob(id, blob, folder){
  try{ await PhotoStore.put(id, blob); }
  catch(e){ toast('사진을 저장하지 못했어요 — 저장 공간을 확인해 주세요', 3200); return false; }
  var ref=state.photoRefs[id]||{};
  if(CLOUD.session){
    try{
      var path=ref.path || (CLOUD.uid+'/'+(folder||'edit')+'/'+id+'.jpg');
      await sbPutPhotoBlob(path, blob);
      state.photoRefs[id]=Object.assign({}, refThumbFields(ref), {path:path, storage:'supabase'});
    }catch(e){ console.warn('photo upload failed', e); }
  }
  scheduleSave();
  return true;
}
async function openCropSheet(cid, pid){
  if(!pid) return;
  var rec=PhotoCache.get(pid), blob=rec && rec.blob;
  if(!blob){
    var u=photoUrl(pid);
    if(!u){ toast('사진을 찾지 못했어요'); return; }
    try{
      var rs=await fetch(u, {mode:'cors', cache:'no-store'});
      if(!rs.ok) throw new Error('status '+rs.status);
      var fetched=await rs.blob();
      if(!/^image\//.test(fetched.type||'')) throw new Error('not-image');
      blob=fetched;
    }catch(e){ toast('사진을 불러오지 못했어요', 3000); return; }
  }
  var src=URL.createObjectURL(blob);
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>✂ 사진 자르기</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="crop-stage" id="cropStage"><img id="cropImg" alt="자를 사진" src="'+esc(src)+'" draggable="false">'
      +'<div class="crop-box" id="cropBox">'
        +'<i class="crop-h nw" data-h="nw"></i><i class="crop-h ne" data-h="ne"></i><i class="crop-h sw" data-h="sw"></i><i class="crop-h se" data-h="se"></i>'
      +'</div>'
    +'</div>'
    +'<p class="hint">네모 안쪽을 끌면 자를 자리가, 네 모서리 동그라미를 끌면 크기가 바뀌어요.</p>'
    +'<div class="crop-actions">'
      +'<button class="btn-line" type="button" data-cropall>전체</button>'
      +'<button class="btn-line" type="button" data-close>취소</button>'
      +'<button class="btn-line teal crop-go" type="button" data-cropsave>이만큼 자르기</button>'
    +'</div>';
  openSheet(html, function(root){
    var stage=root.querySelector('#cropStage'), img=root.querySelector('#cropImg'), box=root.querySelector('#cropBox');
    if(!stage || !img || !box){ try{ URL.revokeObjectURL(src); }catch(e){} return; }
    var st={pid:pid, cid:cid, blob:blob, url:src, drag:null, busy:false,
            cx:0.06, cy:0.06, cw:0.88, ch:0.88, natW:0, natH:0};
    cropUI=st;
    function imgRect(){
      var ir=img.getBoundingClientRect(), sr=stage.getBoundingClientRect();
      return {ox:ir.left-sr.left, oy:ir.top-sr.top, iw:ir.width, ih:ir.height};
    }
    function draw(){
      var r=imgRect();
      if(!r.iw || !r.ih) return;
      box.style.left=Math.round(r.ox+st.cx*r.iw)+'px';
      box.style.top=Math.round(r.oy+st.cy*r.ih)+'px';
      box.style.width=Math.max(10, Math.round(st.cw*r.iw))+'px';
      box.style.height=Math.max(10, Math.round(st.ch*r.ih))+'px';
    }
    function ready(){
      st.natW=img.naturalWidth||0; st.natH=img.naturalHeight||0;
      box.classList.add('ready');
      draw();
    }
    if(img.complete && img.naturalWidth) ready();
    else {
      img.addEventListener('load', ready);
      img.addEventListener('error', function(){ toast('사진을 보여 주지 못했어요', 3000); });
    }
    function onResize(){ if(!document.body.contains(box)){ window.removeEventListener('resize', onResize); return; } draw(); }
    window.addEventListener('resize', onResize);
    function ptNorm(e){
      var r=imgRect();
      return {x:(e.clientX-r.ox)/Math.max(1,r.iw), y:(e.clientY-r.oy)/Math.max(1,r.ih), r:r};
    }
    stage.addEventListener('pointerdown', function(e){
      if(st.busy || !st.natW) return;
      var h=e.target.closest? e.target.closest('[data-h]') : null;
      var inBox=!!(e.target===box || (box.contains && box.contains(e.target)));
      if(!h && !inBox) return;
      e.preventDefault();
      st.drag={mode:h? h.getAttribute('data-h') : 'move', x:e.clientX, y:e.clientY,
               cx:st.cx, cy:st.cy, cw:st.cw, ch:st.ch};
      try{ stage.setPointerCapture(e.pointerId); }catch(_){}
    });
    stage.addEventListener('pointermove', function(e){
      var d=st.drag; if(!d) return;
      e.preventDefault();
      var p=ptNorm(e), r=p.r;
      var dx=(e.clientX-d.x)/Math.max(1,r.iw), dy=(e.clientY-d.y)/Math.max(1,r.ih);
      var MIN=0.08;
      if(d.mode==='move'){
        st.cx=Math.max(0, Math.min(1-d.cw, d.cx+dx));
        st.cy=Math.max(0, Math.min(1-d.ch, d.cy+dy));
      }else{
        var l=d.cx, t=d.cy, rt=d.cx+d.cw, bb=d.cy+d.ch;
        if(d.mode.indexOf('w')>=0) l=Math.max(0, Math.min(rt-MIN, d.cx+dx));
        if(d.mode.indexOf('e')>=0) rt=Math.min(1, Math.max(l+MIN, d.cx+d.cw+dx));
        if(d.mode.indexOf('n')>=0) t=Math.max(0, Math.min(bb-MIN, d.cy+dy));
        if(d.mode.indexOf('s')>=0) bb=Math.min(1, Math.max(t+MIN, d.cy+d.ch+dy));
        st.cx=l; st.cy=t; st.cw=rt-l; st.ch=bb-t;
      }
      draw();
    });
    function endDrag(e){
      if(!st.drag) return;
      st.drag=null;
      try{ stage.releasePointerCapture(e.pointerId); }catch(_){}
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', function(){ st.drag=null; });
    root.addEventListener('click', function(e){
      if(e.target.closest('[data-cropall]')){ st.cx=0; st.cy=0; st.cw=1; st.ch=1; draw(); return; }
      var sv=e.target.closest('[data-cropsave]');
      if(!sv) return;
      e.preventDefault();
      doCrop(sv);
    });
    async function doCrop(btn){
      if(st.busy) return;
      st.busy=true;
      var old=btn.textContent;
      btn.textContent='자르는 중…';
      btn.disabled=true;
      try{
        var nw=st.natW||img.naturalWidth, nh=st.natH||img.naturalHeight;
        if(!nw || !nh) throw new Error('사진을 아직 읽지 못했어요');
        var sx=Math.round(st.cx*nw), sy=Math.round(st.cy*nh);
        var sw=Math.max(1, Math.round(st.cw*nw)), sh=Math.max(1, Math.round(st.ch*nh));
        sx=Math.max(0, Math.min(nw-sw, sx));
        sy=Math.max(0, Math.min(nh-sh, sy));
        sw=Math.min(sw, nw-sx); sh=Math.min(sh, nh-sy);
        if(sw<16 || sh<16) throw new Error('자를 자리가 너무 작아요 — 네모를 조금 넓혀 주세요');
        var out=await cropImgBlob(st.blob, sx, sy, sw, sh);
        if(!await storePhotoBlob(st.pid, out, 'crop')) throw new Error('사진을 저장하지 못했어요');
        photoSetAR(st.pid, sw/sh);   /* #107 자른 사진의 새 비율 */
        var pidDone=st.pid;
        try{ URL.revokeObjectURL(st.url); }catch(e){}
        cropUI=null;
        closeSheetUI();
        refreshAfterRotate(pidDone);
        toast('사진을 잘랐어요 ✂');
      }catch(err){
        st.busy=false;
        btn.textContent=old;
        btn.disabled=false;
        toast(err && err.message? err.message : '사진을 자르지 못했어요', 3200);
      }
    }
  }, 'crop');
}
async function removePhoto(cid, pid){
  var sec=ensureSec(cid); if(!sec) return;
  /* #52 지운 자리에 커서를 그대로 둔다 (맨 앞으로 튀지 않게) */
  var artR=null, edR=null, hadFocus=false, keepOff=null;
  Array.prototype.forEach.call(document.querySelectorAll('#sections .sec'), function(a){
    if(!artR && a.getAttribute('data-cat')===cid) artR=a;
  });
  edR=artR? artR.querySelector('.sec-text') : null;
  hadFocus=!!(edR && (delFocus[cid] || document.activeElement===edR));
  delete delFocus[cid];
  var i=sec.p.indexOf(pid);
  if(hadFocus && sec.t && i>=0){
    var atMark=String(sec.t).indexOf(photoMark(i+1));
    if(atMark>=0) keepOff=atMark;
  }
  if(i>=0){
    sec.p.splice(i,1);
    /* 지운 사진의 표시를 본문에서 빼고, 뒤 번호는 하나씩 당긴다 */
    if(sec.t){
      var ref=state.photoRefs[pid]||{};
      var ttl=String(ref.title||'').trim();
      if(ttl){
        /* #41 사진과 함께 적힌 제목도 같이 뺀다 */
        var tok=photoMark(i+1), t0=String(sec.t), at=t0.indexOf(tok);
        if(at>=0){
          var after=at+tok.length, head=t0.slice(after, after+ttl.length+2);
          var sp=head.match(/^\s+/);
          if(sp && head.slice(sp[0].length, sp[0].length+ttl.length)===ttl){
            sec.t=t0.slice(0,after)+t0.slice(after+sp[0].length+ttl.length);
          }
        }
      }
      sec.t=shiftPhotoMarks(sec.t, i+1);
    }
  }
  markEdited();
  renderSections();
  if(hadFocus){
    var secNow=(current && current.sections)? current.sections[cid] : null;
    var lim=secNow? String(secNow.t||'').length : 0;
    focusEditorCaret(cid, keepOff==null? lim : Math.min(keepOff, lim));
  }
  try{ await PhotoStore.del(pid); }catch(e){}
  Cloud.deletePhoto(pid);
  toast('사진을 지웠어요');
}
/* #61 PC 단축키 — 클립보드 이미지를 파일 입력과 같은 압축·등록 경로로 현재 커서 자리에 넣는다 */
function clipboardImages(cd){
  var out=[];
  if(!cd) return out;
  try{
    var items=cd.items||[];
    for(var i=0;i<items.length;i++){
      var it=items[i];
      if(!it || it.kind!=='file' || !/^image\//.test(it.type||'')) continue;
      var f=it.getAsFile();
      if(f) out.push(f);
    }
    if(!out.length && cd.files){
      for(var j=0;j<cd.files.length;j++){
        var g=cd.files[j];
        if(g && /^image\//.test(g.type||'')) out.push(g);
      }
    }
  }catch(e){}
  return out;
}
function pastePhotosToSection(ed, files){
  if(!ed || !current || !files || !files.length) return;
  var art=ed.closest? ed.closest('[data-cat]') : null;
  if(!art) return;
  var cid=art.getAttribute('data-cat');
  /* 커서 자리를 가장 먼저 잡아 둔다 — 저장 글자 맞추기·다시 그리기보다 앞에서.
     📷 사진 버튼과 똑같이 “이 순간의 커서”만 쓴다 (posSnap 같은 이전 값에 기대지 않는다) */
  var pos=caretPosOf(ed, cid);
  syncSectionText(ed);      /* 붙여넣기 전까지 쓴 글을 먼저 저장 글자에 반영 */
  ensureSec(cid);
  pendingPhotoCat=cid;
  handlePhotoFiles(files, pos);
}
async function handlePhotoFiles(files, atPos){
  var cid=pendingPhotoCat; pendingPhotoCat=null;
  if(!cid || !files || !files.length) return;
  var date=current? current.date : null;
  var cat=catById(cid); if(!cat) return;
  var sec=ensureSec(cid); if(!sec) return;
  var pos=atPos || markPositionFor(cid, sec);
  var added=0, failed=0, caretPos=null, lastPhotoN=null;
  for(var i=0;i<files.length;i++){
    try{
      var blob=await compressImage(files[i]);
      var id='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
      await PhotoStore.put(id, blob);
      if(blob._ar) state.photoRefs[id]=Object.assign(state.photoRefs[id]||{}, {ar:normPhotoAR(blob._ar)});
      if(!current || current.date!==date){ failed++; continue; }
      var s=ensureSec(cid); if(!s){ failed++; continue; }
      s.p.push(id);
      if(pos){
        var after=insertPhotoMark(cid, s.p.length, pos);
        if(after!=null){ caretPos=after; pos={start:after, end:after}; lastPhotoN=s.p.length; }
      }
      added++;
    }catch(err){ console.warn('photo fail', err); failed++; }
  }
  if(added){
    /* #107 여러 장을 넣었으면 사진 비율을 보고 콜라주 배치를 자동으로 잡아 준다
       (이미 배치를 골라 둔 영역은 건드리지 않는다) */
    var sFin=(current && current.date===date)? ensureSec(cid) : null;
    if(!sFin){ var enF=state.entries[date]; sFin=enF&&enF.sections? enF.sections[cid] : null; }
    var autoSet=false;
    if(sFin && !sFin.pla){
      var bigN=(sFin.p||[]).filter(function(id){ return !isThumbPhoto(id) && PhotoCache.has(id); }).length;
      if(bigN>=2){ sFin.pla='auto'; autoSet=true; }
    }
    if(current && current.date===date){ markEdited(); renderSections(); }
    else{ state.savedAt=Date.now(); try{ lsSet(LS_STATE, state); }catch(e){} saveNow(); Cloud.pushEntry(date); }
    if(caretPos!=null) focusEditorCaret(cid, caretPos, lastPhotoN);
    if(failed) toast('사진 '+failed+'장은 넣지 못했어요. 다른 사진으로 해보세요');
    else if(autoSet) toast('사진 '+added+'장 · 비율에 맞춰 콜라주를 자동으로 잡았어요', 2400);
  } else {
    toast('사진을 넣지 못했어요. 다른 사진으로 해보세요');
  }
}

/* ────────────────────────────── 표지·포스터 검색 (책: Google Books·Open Library / 영화·시리즈: 위키백과·TVMaze) ────────────────────────────── */
var coverResults=[], coverBusy=false, bookGoogleUntil=0, coverMode='book', coverCtx={cid:null, shelf:false};
function coverUp(u, zoom){
  if(!u) return '';
  u=String(u).replace(/^http:\/\//i,'https://');
  if(zoom) u=u.replace(/([?&])zoom=\d+/,'$1zoom='+zoom);
  return u;
}
function googleBook(it){
  var vi=(it && it.volumeInfo && typeof it.volumeInfo==='object')? it.volumeInfo : {};
  var links=(vi.imageLinks && typeof vi.imageLinks==='object')? vi.imageLinks : {};
  var u=links.thumbnail || links.smallThumbnail || '';
  return {
    type:'book',
    title: String(vi.title||''),
    subtitle: String(vi.subtitle||''),
    authors: Array.isArray(vi.authors)? vi.authors : [],
    author: (Array.isArray(vi.authors)&&vi.authors.length)? String(vi.authors[0]) : '',
    cover: coverUp(u,2),
    base: coverUp(u,1),
    src: 'google'
  };
}
function openLibBook(doc){
  var id=doc? doc.cover_i : 0;
  return {
    type:'book',
    title: String((doc&&doc.title)||''),
    subtitle: String((doc&&doc.subtitle)||''),
    authors: (doc && Array.isArray(doc.author_name))? doc.author_name : [],
    author: (doc && Array.isArray(doc.author_name) && doc.author_name.length)? String(doc.author_name[0]) : '',
    cover: id? 'https://covers.openlibrary.org/b/id/'+id+'-L.jpg' : '',
    base: id? 'https://covers.openlibrary.org/b/id/'+id+'-M.jpg' : '',
    src: 'openlibrary'
  };
}
function fetchJSON(url, ms){
  var ctl=(typeof AbortController!=='undefined')? new AbortController() : null;
  var tm=setTimeout(function(){ if(ctl) ctl.abort(); }, ms||10000);
  return fetch(url, {signal: ctl? ctl.signal : undefined, credentials:'omit'})
    .then(function(r){
      if(!r.ok) throw new Error(r.status===429? '요청 한도를 넘었어요' : ('연결 오류 ('+r.status+')'));
      return r.json();
    })
    .finally(function(){ clearTimeout(tm); });
}
function fetchJSONQuiet(url, ms){
  return fetchJSON(url, ms).catch(function(){ return null; });
}
function searchGoogleBooks(q){
  return fetchJSON('https://www.googleapis.com/books/v1/volumes?q='+encodeURIComponent(q)+'&maxResults=12&printType=books', 10000)
    .then(function(d){
      return ((d && Array.isArray(d.items))? d.items : []).map(googleBook).filter(function(b){ return b.title; });
    });
}
function searchOpenLibrary(q){
  return fetchJSON('https://openlibrary.org/search.json?q='+encodeURIComponent(q)+'&limit=12&fields=title,subtitle,author_name,cover_i', 10000)
    .then(function(d){
      return ((d && Array.isArray(d.docs))? d.docs : []).map(openLibBook).filter(function(b){ return b.title; });
    });
}
/* ── 알라딘 검색: Supabase Edge Function `book-search` (국내 어린이책·영어 원서 표지) ── */
function isAladinCover(url){
  try{ return /(^|\.)image\.aladin\.co\.kr$/i.test(new URL(url, location.href).hostname); }
  catch(e){ return false; }
}
function coverProxyUrl(url){
  return SB_URL+'/functions/v1/book-search?proxy='+encodeURIComponent(url);
}
function aladinBook(it){
  var title=String((it&&it.title)||'').replace(/\s+/g,' ').trim();
  var cover=String((it&&it.cover)||'');
  var author=String((it&&it.author)||'').replace(/\s+/g,' ').trim();
  return {
    type:'book',
    title: title,
    subtitle:'',
    authors: author? [author] : [],
    author: author,
    cover: cover,
    /* 그리드 미리보기는 작은 200px 표지를, 실패하면 500px로 */
    thumb: cover? cover.replace(/\/cover\d+\//,'/cover200/') : '',
    base: cover,
    src:'aladin'
  };
}
function searchAladinBooks(q){
  var ctl=(typeof AbortController!=='undefined')? new AbortController() : null;
  var tm=setTimeout(function(){ if(ctl) ctl.abort(); }, 12000);
  return fetch(SB_URL+'/functions/v1/book-search?q='+encodeURIComponent(q),
      {headers:{apikey:SB_KEY}, credentials:'omit', signal: ctl? ctl.signal : undefined})
    .then(function(r){
      if(!r.ok) throw new Error('연결 오류 ('+r.status+')');
      return r.json();
    })
    .then(function(d){
      return ((d && Array.isArray(d.items))? d.items : []).map(aladinBook).filter(function(b){ return b.title; });
    })
    .finally(function(){ clearTimeout(tm); });
}

/* ── 영화·시리즈: 위키백과(한국어·영어) 문서 첫 그림 = 포스터 · TVMaze(시리즈) ── */
function stripUtm(u){
  u=String(u||'').replace(/^http:\/\//i,'https://');
  var i=u.indexOf('?');
  return i>0? u.slice(0,i) : u;
}
function isSvgUrl(u){ return /\.svg(\?|$)/i.test(String(u||'')); }
function isLogoUrl(u){ return /logo/i.test(String(u||'')) || isSvgUrl(u); }
function wikiSearchList(lang, q, limit){
  var u='https://'+lang+'.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch='+encodeURIComponent(q)
    +'&gsrlimit='+(limit||6)+'&srnamespace=0&prop=description&format=json&origin=*';
  return fetchJSONQuiet(u, 9000).then(function(d){
    if(!d || !d.query || !d.query.pages) return [];
    return Object.keys(d.query.pages).map(function(k){ return d.query.pages[k]; })
      .sort(function(a,b){ return (a.index||99)-(b.index||99); })
      .map(function(p){ return {title:String((p&&p.title)||''), desc:String((p&&p.description)||'')}; })
      .filter(function(p){ return !!p.title; });
  });
}
function wikiSummary(lang, title){
  var u='https://'+lang+'.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(title)+'?redirect=true';
  var ctl=(typeof AbortController!=='undefined')? new AbortController() : null;
  var tm=setTimeout(function(){ if(ctl) ctl.abort(); }, 9000);
  return fetch(u, {credentials:'omit', signal: ctl? ctl.signal : undefined})
    .then(function(r){ if(!r.ok) return null; return r.json(); })
    .catch(function(){ return null; })
    .finally(function(){ clearTimeout(tm); });
}
function wikiLangLink(lang, title, to){
  var u='https://'+lang+'.wikipedia.org/w/api.php?action=query&titles='+encodeURIComponent(title)
    +'&prop=langlinks&lllang='+to+'&lllimit=1&format=json&origin=*';
  return fetchJSONQuiet(u, 8000).then(function(d){
    if(!d || !d.query || !d.query.pages) return '';
    var keys=Object.keys(d.query.pages);
    if(!keys.length) return '';
    var p=d.query.pages[keys[0]];
    var ll=p && p.langlinks && p.langlinks[0];
    return ll? String(ll['*']||'') : '';
  });
}
function tvmazeSearch(q){
  return fetchJSONQuiet('https://api.tvmaze.com/search/shows?q='+encodeURIComponent(q), 9000)
    .then(function(d){ return Array.isArray(d)? d : []; });
}
/* '인사이드 아웃 (2015년 영화)' → '인사이드 아웃' */
function cleanWorkTitle(t){
  return String(t||'').replace(/\s*\([^()]*?(?:년|영화|드라마|시리즈|애니|텔레비전|TV)[^()]*\)\s*$/,'').trim();
}
var WORK_DESC=/(영화|애니|드라마|시리즈|텔레비전|방송|작품|넷플릭스|디즈니|film|movie|series|animation|television|anime|netflix|disney)/i;
var PEOPLE_DESC=/(배우|성우|감독|가수|작가|프로듀서|정치인|기자|actor|actress|director|singer|writer|producer|politician)/i;
var LIST_TITLE=/(목록|list of|에피소드|episodes|등장인물|캐릭터 목록|사운드트랙|soundtrack|ost)/i;
function movieItemFromSummary(sm, listDesc, lang){
  if(!sm || sm.type==='disambiguation') return null;
  var desc=String(sm.description || listDesc || '');
  if(/동음이의/.test(desc)) return null;
  var full=String(sm.title||'');
  var cov=stripUtm((sm.originalimage && sm.originalimage.source) || (sm.thumbnail && sm.thumbnail.source) || '');
  if(isSvgUrl(cov)) cov='';
  return {type:'movie', title: cleanWorkTitle(full)||full, full:full, sub:desc, cover:cov, base:cov, lang:lang, src:'wikipedia'};
}
/* 검색어와 제목이 실제로 맞는지 (관련 없는 인물·장소 문서 걸러내기) */
function movieRelevant(item, q){
  var qt=normKey(q);
  if(!qt) return false;
  var t=normKey(item.title), f=normKey(item.full);
  if(!t) return false;
  if(t.indexOf(qt)===0 || f.indexOf(qt)===0) return !LIST_TITLE.test(item.title);
  if(t.indexOf(qt)>0 || f.indexOf(qt)>0) return !LIST_TITLE.test(item.title) && !PEOPLE_DESC.test(item.sub);
  return false;
}
function movieScore(item, q){
  var s=0, qt=normKey(q), t=normKey(item.title);
  if(t===qt) s+=10; else if(t.indexOf(qt)===0) s+=5; else s+=2;
  if(WORK_DESC.test(item.sub||'')) s+=3;
  if(PEOPLE_DESC.test(item.sub||'')) s-=5;
  if(/character|fictional|캐릭터|등장인물/i.test(item.sub||'')) s-=4;
  if(/album|single|song|사운드트랙|노래|음반/i.test(item.sub||'')) s-=5;
  if(item.cover) s+=3;
  if(item.src==='tvmaze') s+=1;
  return s;
}
async function searchMovies(q){
  var hasHangul=/[\u3131-\u318E\uAC00-\uD7A3]/.test(q);
  var lists=await Promise.all([wikiSearchList('ko', q, 6), hasHangul? Promise.resolve([]) : wikiSearchList('en', q, 6)]);
  var koList=lists[0]||[], enList=lists[1]||[];
  var ko=await Promise.all(koList.map(function(c){
    return wikiSummary('ko', c.title).then(function(sm){ return movieItemFromSummary(sm, c.desc, 'ko'); });
  }));
  var en=[];
  if(!hasHangul){
    en=await Promise.all(enList.map(function(c){
      return wikiSummary('en', c.title).then(function(sm){ return movieItemFromSummary(sm, c.desc, 'en'); });
    }));
  }
  var items=ko.concat(en).filter(Boolean);
  /* 한국어 문서에 그림이 없거나 로고뿐이면 → 영어 문서(같은 작품)의 포스터로 채운다 (예: 겨울왕국, 기묘한 이야기) */
  var need=items.filter(function(it){ return it.lang==='ko'; }).slice(0,3);
  await Promise.all(need.map(async function(it){
    var enTitle=await wikiLangLink('ko', it.full, 'en');
    if(!enTitle) return;
    it.enTitle=enTitle;
    if(it.cover && !isLogoUrl(it.cover)) return;
    var sm=await wikiSummary('en', enTitle);
    var alt=movieItemFromSummary(sm, '', 'en');
    if(alt){
      if(alt.cover && !isLogoUrl(alt.cover)){ it.cover=alt.cover; it.base=alt.base; }
      if(!it.sub) it.sub=alt.sub;
      if(alt.title) it.enTitle=alt.title;
    }
  }));
  /* TVMaze: 영어 제목으로 찾은 시리즈는 원본 크기 포스터가 좋다 */
  if(!hasHangul){
    var tm=await tvmazeSearch(q);
    var nq=normKey(q);
    tm.slice(0,8).forEach(function(x){
      var s=x && x.show;
      if(!s || !s.image) return;
      var name=String(s.name||''), nn=normKey(name);
      if(!nn) return;
      var tail=nn.slice(nq.length);
      if(!(nn===nq || (nn.indexOf(nq)===0 && /^[0-9]+$/.test(tail)))) return;
      var y=(s.premiered||'').slice(0,4);
      items.push({type:'movie', title:name, full:name, sub:[y, (s.genres||[]).join('·')].filter(Boolean).join(' · '),
        cover:stripUtm(s.image.original||s.image.medium), base:stripUtm(s.image.medium||s.image.original), src:'tvmaze', lang:'en'});
    });
  } else {
    var koNeed=items.filter(function(it){ return it.lang==='ko' && it.enTitle && (!it.cover || isLogoUrl(it.cover)); }).slice(0,2);
    await Promise.all(koNeed.map(async function(it){
      var tm=await tvmazeSearch(it.enTitle);
      var hit=tm.map(function(x){ return x&&x.show; }).filter(function(s){ return s && s.image && normKey(s.name)===normKey(it.enTitle); })[0];
      if(hit){
        it.cover=stripUtm(hit.image.original||hit.image.medium);
        it.base=stripUtm(hit.image.medium||hit.image.original);
      }
    }));
  }
  /* 관련도 필터 · 중복 제거 */
  var out=[], seen={};
  items.filter(function(it){ return movieRelevant(it, q); })
    .sort(function(a,b){ return movieScore(b,q)-movieScore(a,q); })
    .forEach(function(it){
      var k=normKey(it.title);
      if(!k || seen[k]) return;
      seen[k]=1; out.push(it);
    });
  return out;
}

function sortBooks(list){
  return list.slice().sort(function(a,b){ return (b.cover?1:0)-(a.cover?1:0); });
}
function coverSubText(item){
  if(item.type==='movie') return item.sub || (item.cover? '' : '포스터 없음');
  var a=(item.authors&&item.authors.length)? item.authors.join(', ') : (item.author||'');
  return a || '저자 정보 없음';
}
function coverItemHTML(item, i){
  var cov=item.cover||'', base=item.base||'';
  var show=item.thumb || cov;
  var title=item.title || '(제목 없음)';
  var sub=coverSubText(item);
  var fb='';
  var fbTo=(show!==cov && cov)? cov : ((base && base!==show)? base : '');
  if(show && fbTo) fb=' onerror="this.onerror=null;this.src=\''+esc(fbTo)+'\'"';
  return '<button class="bk-item'+(cov?'':' nocover')+'" type="button" data-ci="'+i+'" aria-label="'+esc(title+' 붙이기')+'">'
    +'<span class="bk-cover'+(item.type==='movie'?' poster':'')+'">'+(show? '<img src="'+esc(show)+'" alt="'+esc(title+' 그림')+'" loading="lazy" referrerpolicy="no-referrer"'+fb+'>' : (item.type==='movie'?'🎬':'📕'))+'</span>'
    +'<span class="bk-t">'+esc(title)+'</span>'
    +'<span class="'+(item.type==='movie'?'bk-sub':'bk-a')+'">'+esc(sub)+'</span>'
  +'</button>';
}
function coverState(root, html){
  var box=root.querySelector('#cvResult');
  if(box) box.innerHTML=html;
}
/* ── 최근 추가한 썸네일 (localStorage, 최대 3개 · URL만 저장) ── */
var LS_RECENT='diary_recent_thumbs_v1';
function getRecentThumbs(){
  try{
    var a=JSON.parse(localStorage.getItem(LS_RECENT)||'[]');
    if(!Array.isArray(a)) return [];
    return a.filter(function(x){ return x && typeof x.cover==='string' && /^https?:\/\//i.test(x.cover); }).slice(0,12);
  }catch(e){ return []; }
}
function recentThumbKey(x){ return String(x&&x.type||'book')+'|'+String(x&&x.cover||''); }
function recordRecentThumb(item){
  if(!item || !item.cover || !/^https?:\/\//i.test(String(item.cover))) return;
  var row={type: item.type==='movie'? 'movie':'book', title:String(item.title||''),
    author:String(item.author || (item.authors&&item.authors[0]) || ''),
    channel:String(item.channel||''),
    cover:String(item.cover), base:String(item.base||''), at:Date.now()};
  var list=getRecentThumbs().filter(function(x){ return recentThumbKey(x)!==recentThumbKey(row); });
  list.unshift(row);
  try{ localStorage.setItem(LS_RECENT, JSON.stringify(list.slice(0,12))); }catch(e){}
}
function recentThumbItem(x){
  return {type:x.type==='movie'?'movie':'book', title:String(x.title||''), author:String(x.author||''),
    authors: x.author? [String(x.author)]:[], cover:String(x.cover||''), base:String(x.base||''),
    channel:String(x.channel||''), sub:'',
    yt: /img\.youtube\.com/i.test(String(x.cover||''))};
}
/* 최근 목록은 지금 탭의 종류(책·영화)만 따로 보여 준다 */
function recentListFor(mode){
  var want=(mode==='movie')? 'movie':'book';
  return getRecentThumbs().filter(function(x){
    return (x.type==='movie'? 'movie':'book')===want;
  }).slice(0,9);
}
function recentThumbsHTML(mode){
  var list=recentListFor(mode);
  var isMovie=(mode==='movie');
  if(!list.length){
    return '<div class="th-recent"><div class="th-recent-h">🕒 최근 추가한 '+(isMovie?'포스터':'표지')+'</div>'
      +'<p class="bk-hint" style="margin:0">아직 없어요. 위에서 찾아 하나 붙이면 여기에 바로 쌓여요.</p></div>';
  }
  return '<div class="th-recent">'
    +'<div class="th-recent-h">🕒 최근 추가한 '+(isMovie?'포스터':'표지')+' <span style="font-weight:700;color:var(--muted)">— 눌러서 바로 넣기</span></div>'
    +'<div class="th-recent-row">'
    +list.map(function(x,i){
      return '<button class="th-ritem" type="button" data-recent="'+i+'" aria-label="'+esc((x.title||'최근 썸네일')+' 바로 넣기')+'">'
        +'<span class="th-rimg">'+(x.type==='movie'?'🎬':'📕')
          +'<img src="'+esc(x.cover)+'" alt="" loading="lazy" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">'
        +'</span>'
        +'<span class="th-rt">'+esc(x.title||'이름 없음')+'</span>'
      +'</button>';
    }).join('')
    +'</div></div>';
}
function renderRecentThumbs(root){
  if(!root) return;
  var wrap=root.querySelector('#thRecentWrap');
  if(wrap) wrap.innerHTML=recentThumbsHTML(coverMode);
}
function coverPlaceholder(mode, shelf){
  if(shelf) return '📚 책장에 담을 책을 찾아요. 책 제목이나 저자를 넣고 검색해 주세요.';
  if(mode==='movie') return '🎬 영화·시리즈 포스터를 찾아요. 예) 주토피아, 인사이드 아웃, 기묘한 이야기';
  return '📚 책 표지를 찾아요. 예) 마당을 나온 암탉, 황선미';
}
function coverQueryPlaceholder(mode){
  return mode==='movie'? '영화·시리즈 제목 (한글·영어)' : '책 제목이나 저자';
}
function renderCoverTabs(root){
  if(!root) return;
  Array.prototype.forEach.call(root.querySelectorAll('[data-cvm]'), function(b){
    b.classList.toggle('on', b.getAttribute('data-cvm')===coverMode);
  });
  var hint=root.querySelector('#cvHint');
  if(hint) hint.innerHTML=coverPlaceholder(coverMode, coverCtx.shelf);
  var qi=root.querySelector('#cvQuery');
  if(qi) qi.setAttribute('placeholder', coverQueryPlaceholder(coverMode));
  coverState(root, '<div class="bk-state idle"><b>'+(coverMode==='movie'?'영화·시리즈':'책')+' 찾기</b> — 검색어를 넣으면 '+(coverMode==='movie'?'포스터':'표지')+'가 있는 작품만 보여 드려요.</div>');
}
function openCoverSearch(cid, opts){
  opts=opts||{};
  coverCtx={cid: cid||null, shelf: !!opts.shelf};
  coverMode = (opts.mode==='movie')? 'movie' : 'book';
  coverResults=[];
  var cat=(!coverCtx.shelf && cid)? catById(cid) : null;
  var where=coverCtx.shelf? '📚 책장' : '‘'+esc(cat? catBase(cat) : '이 영역')+'’';
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>📚🎬 표지·포스터</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<div class="cv-tabs" role="tablist" aria-label="찾을 종류">'
        +'<button class="cv-tab on" type="button" data-cvm="book" role="tab">📚 책</button>'
        +'<button class="cv-tab" type="button" data-cvm="movie" role="tab">🎬 영화·시리즈</button>'
      +'</div>'
      +'<p class="hint" id="cvHint">'+coverPlaceholder('book', coverCtx.shelf)+'</p>'
      +'<form class="bk-form" id="cvForm" autocomplete="off">'
        +'<input class="inp" id="cvQuery" type="search" placeholder="'+coverQueryPlaceholder('book')+'" maxlength="60" enterkeyhint="search" aria-label="검색어">'
        +'<button class="btn-line teal" id="cvGo" type="submit">검색</button>'
      +'</form>'
      +'<p class="bk-hint" style="margin-top:8px">고른 그림은 '+where+'에 사진으로 붙어요. 쓴 글은 그대로 남아요.</p>'
    +'</div>'
    +'<div id="cvResult"><div class="bk-state"></div></div>'
    +(coverCtx.shelf? '' : '<div id="thRecentWrap"></div>');
  openSheet(html, function(root){
    if(coverCtx.shelf){
      var tabs=root.querySelector('.cv-tabs'); if(tabs) tabs.style.display='none';
    }
    renderCoverTabs(root);
    renderRecentThumbs(root);
    var form=root.querySelector('#cvForm');
    if(form) form.addEventListener('submit', function(e){ e.preventDefault(); runCoverSearch(root); });
    root.addEventListener('click', function(e){
      var tab=e.target.closest('[data-cvm]');
      if(tab){
        e.preventDefault();
        var m=tab.getAttribute('data-cvm')==='movie'? 'movie':'book';
        if(m!==coverMode){ coverMode=m; coverResults=[]; renderCoverTabs(root); renderRecentThumbs(root); }
        var qi=root.querySelector('#cvQuery'); if(qi) qi.focus();
        return;
      }
      var rec=e.target.closest('[data-recent]');
      if(rec){
        e.preventDefault();
        var rl=recentListFor(coverMode)[parseInt(rec.getAttribute('data-recent'),10)||0];
        if(rl) addThumbToArea(coverCtx.cid, recentThumbItem(rl), rec, {});
        return;
      }
      var man=e.target.closest('#cvManual');
      if(man){
        e.preventDefault();
        var qi2=root.querySelector('#cvQuery');
        var q2=qi2? String(qi2.value||'').trim() : '';
        if(!q2){ if(qi2) qi2.focus(); return; }
        var book=shelfAddItem({type:'book', title:q2, author:'', cover:''});
        if(book){ closeSheetUI(); renderShelf(); scheduleSave(); Cloud.pushProfile(); toast('‘'+q2+'’ 책장에 담있어요'); }
        return;
      }
      var b=e.target.closest('[data-ci]');
      if(!b) return;
      e.preventDefault();
      var it=coverResults[parseInt(b.getAttribute('data-ci'),10)||0];
      if(it) addThumbToArea(coverCtx.cid, it, b, {shelfOnly: coverCtx.shelf});
    });
    var qi=root.querySelector('#cvQuery');
    if(qi) setTimeout(function(){ try{ qi.focus(); }catch(e){} }, 140);
  }, 'cover');
}
function openBookSearch(cid){ openCoverSearch(cid, {}); }

/* ────────────────────────────── ▶️ 유튜브 링크 썸네일 ────────────────────────────── */
function ytVideoId(u){
  var s=String(u||'').trim();
  if(!s) return '';
  if(/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  if(!/(^|\.|\/\/)(?:youtu\.be|youtube\.com|youtube-nocookie\.com)\//i.test(s)) return '';
  var m=s.match(/[?&]v=([A-Za-z0-9_-]{11})/);
  if(m) return m[1];
  m=s.match(/youtu\.be\/([A-Za-z0-9_-]{11})/);
  if(m) return m[1];
  m=s.match(/(?:youtube\.com|youtube-nocookie\.com)\/(?:shorts|live|embed|v)\/([A-Za-z0-9_-]{11})/);
  if(m) return m[1];
  return '';
}
function ytThumbUrl(id, big){ return 'https://img.youtube.com/vi/'+id+'/'+(big?'maxresdefault.jpg':'hqdefault.jpg'); }
function openYouTube(cid){
  var cat=catById(cid);
  if(!cat){ toast('영역을 찾지 못했어요'); return; }
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>▶️ 유튜브 썸네일</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<p class="hint">‘'+esc(catBase(cat))+'’에 넣을 유튜브 링크를 붙여넣어 주세요.<br>youtube.com/watch?v=… · youtu.be/… · shorts · live</p>'
      +'<form class="bk-form" id="ytForm" autocomplete="off" style="margin-top:10px">'
        +'<input class="inp" id="ytUrl" type="text" inputmode="url" placeholder="https://youtu.be/…" maxlength="200" aria-label="유튜브 링크">'
      +'</form>'
      +'<div id="ytPreview" hidden style="margin-top:12px">'
        +'<div class="yt-card">'
          +'<div class="yt-thumb"><img id="ytImg" alt="유튜브 썸네일 미리보기" referrerpolicy="no-referrer"></div>'
          +'<div class="yt-meta"><b id="ytTitle">유튜브 영상</b><span id="ytBy" class="tiny muted"></span></div>'
        +'</div>'
        +'<button class="btn-line teal" id="ytAdd" type="button" style="margin-top:10px">추가하기</button>'
      +'</div>'
      +'<p class="hint" id="ytMsg" style="margin-top:10px">링크를 넣으면 썸네일이 바로 보여요.</p>'
    +'</div>';
  openSheet(html, function(root){
    var input=root.querySelector('#ytUrl'), box=root.querySelector('#ytPreview');
    var img=root.querySelector('#ytImg'), tEl=root.querySelector('#ytTitle'), byEl=root.querySelector('#ytBy');
    var msg=root.querySelector('#ytMsg'), addBtn=root.querySelector('#ytAdd');
    var picked=null, seq=0, timer=null;
    function reset(){
      picked=null; box.hidden=true;
      img.removeAttribute('src'); tEl.textContent='유튜브 영상'; byEl.textContent='';
    }
    async function probe(id){
      var mx=ytThumbUrl(id,true), hq=ytThumbUrl(id,false);
      var ok=await new Promise(function(res){
        var im=new Image();
        im.onload=function(){ res((im.naturalWidth||0)>120); };
        im.onerror=function(){ res(false); };
        im.src=mx;
      });
      return ok? {cover:mx, base:hq} : {cover:hq, base:''};
    }
    async function look(){
      var id=ytVideoId(input.value);
      seq++; var my=seq;
      if(!id){ reset(); msg.textContent='유튜브 링크를 다시 확인해 주세요.'; return; }
      msg.textContent='썸네일을 불러오는 중…';
      var pic=await probe(id);
      var info=await fetchJSONQuiet('https://www.youtube.com/oembed?url='+encodeURIComponent('https://www.youtube.com/watch?v='+id)+'&format=json', 7000);
      if(my!==seq) return;
      var title=(info && info.title)? String(info.title) : '유튜브 영상';
      var by=(info && info.author_name)? String(info.author_name) : '';
      picked={type:'movie', yt:true, title:title, cover:pic.cover, base:pic.base, channel:by};
      img.src=pic.cover;
      tEl.textContent=title;
      byEl.textContent=(by? by+' · ':'')+id;
      box.hidden=false;
      msg.textContent='이 썸네일을 ‘'+catBase(cat)+'’에 넣을까요?';
    }
    input.addEventListener('input', function(){
      clearTimeout(timer);
      timer=setTimeout(look, 320);
    });
    root.querySelector('#ytForm').addEventListener('submit', function(e){ e.preventDefault(); clearTimeout(timer); look(); });
    addBtn.addEventListener('click', function(){
      if(!picked){ clearTimeout(timer); look(); return; }
      addThumbToArea(cid, picked, addBtn, {});
    });
    setTimeout(function(){ try{ input.focus(); }catch(e){} }, 140);
  }, 'youtube');
}
async function runCoverSearch(root){
  var input=root.querySelector('#cvQuery');
  var q=input? String(input.value||'').replace(/\s+/g,' ').trim() : '';
  if(!q){
    coverState(root,'<div class="bk-state"><b>검색어를 적어 주세요</b>'+esc(coverPlaceholder(coverMode, coverCtx.shelf))+'</div>');
    if(input) input.focus();
    return;
  }
  if(coverBusy) return;
  coverBusy=true;
  var go=root.querySelector('#cvGo');
  if(go) go.disabled=true;
  coverState(root,'<div class="bk-state"><span class="spin">◌</span> ‘'+esc(q)+'’ 찾는 중…</div>');
  var items=[], src='', errs=[];
  if(coverMode==='book'){
    /* 1순위: 알라딘(book-search 엣지 함수) — 국내 어린이책·영어 원서 표지 */
    try{
      items=await searchAladinBooks(q);
      if(items.length) src='aladin';
    }catch(e){ errs.push('알라딘: '+((e&&e.message)||'연결 실패')); }
    /* 알라딘에서 못 찾았을 때만 구글 도서·Open Library로 대체 */
    if(!items.length && Date.now()>=bookGoogleUntil){
      try{ items=await searchGoogleBooks(q); if(items.length) src='google'; }
      catch(e){
        errs.push('Google 도서: '+((e&&e.message)||'연결 실패'));
        if(/한도/.test(String(e&&e.message))) bookGoogleUntil=Date.now()+5*60*1000;
      }
    }
    /* 구글 결과에 표지가 하나도 없으면 Open Library도 함께 찾는다 */
    if(!items.length || !items.some(function(it){ return !!it.cover; })){
      try{
        var alt=await searchOpenLibrary(q);
        if(alt.length){
          if(!items.length) src='openlibrary';
          var have={};
          items.forEach(function(it){ have[normKey(it.title)]=1; });
          alt.forEach(function(it){ if(!have[normKey(it.title)]){ items.push(it); have[normKey(it.title)]=1; } });
        }
      }catch(e){ errs.push('Open Library: '+((e&&e.message)||'연결 실패')); }
    }
  } else {
    try{ items=await searchMovies(q); if(items.length) src='wiki'; }
    catch(e){ errs.push('위키백과·TVMaze: '+((e&&e.message)||'연결 실패')); }
  }
  coverBusy=false;
  if(go) go.disabled=false;
  if(!root.isConnected) return;
  if(!items.length){
    var kind=coverMode==='movie'?'영화·시리즈':'책';
    coverState(root,'<div class="bk-state"><b>'+kind+' 정보를 불러오지 못했어요</b>'
      +(errs.length? esc(errs.join(' · '))+'<br>' : '<b style="font-weight:800">찾은 '+kind+'이 없어요</b>')
      +'제목을 조금 짧게 줄여 다시 찾아보거나 ‘📷 사진’으로 직접 넣어 주세요.'
      +(coverCtx.shelf? '<br><button class="btn-line" type="button" id="cvManual" style="margin-top:11px">‘'+esc(q)+'’ 제목으로 책장에 담기</button>' : '')
      +(errs.length? '<br><span style="font-size:11px">잠시 뒤 다시 해보세요.</span>' : '')+'</div>');
    return;
  }
  items=sortBooks(items);
  coverResults=items;
  var withCover=items.filter(function(it){ return !!it.cover; }).length;
  var srcLabel = coverMode==='movie'? '위키백과 · TVMaze'
    : (src==='aladin'? '알라딘' : (src==='openlibrary'? 'Open Library' : 'Google 도서'));
  var kind=coverMode==='movie'? '포스터' : '표지';
  coverState(root,'<div class="bk-grid">'+items.map(coverItemHTML).join('')+'</div>'
    +'<p class="bk-hint">'+srcLabel+'에서 찾은 '+items.length+'개 · '+kind+'가 있는 작품 '+withCover+'개<br>'
    +kind+'를 누르면 이 영역 사진으로 붙어요. 마음에 드는 게 없으면 ‘📷 사진’으로 직접 넣어 주세요.</p>'
    +(coverCtx.shelf? '<button class="btn-line" type="button" id="cvManual" style="margin-top:10px">‘'+esc(q)+'’ 제목으로 책장에 담기</button>' : ''));
}
function coverFetchable(url){
  try{
    var h=new URL(url, location.href).hostname.toLowerCase();
    /* 구글 도서 표지 서버는 CORS 헤더를 주지 않아 바이트 읽기가 막힌다 — 시도 없이 URL로 저장 */
    if(/(^|\.)books\.google\.(com|co\.kr)$/.test(h)) return false;
    return true;
  }catch(e){ return false; }
}
async function fetchImageBlob(url, headers){
  if(!coverFetchable(url)) throw new Error('이 서버는 그림 바이트를 바로 건네지 않아요');
  var ctl=(typeof AbortController!=='undefined')? new AbortController() : null;
  var tm=setTimeout(function(){ if(ctl) ctl.abort(); }, 9000);
  try{
    var res=await fetch(url, {mode:'cors', credentials:'omit', cache:'force-cache', headers: headers||{}, signal: ctl? ctl.signal : undefined});
    if(!res.ok) throw new Error('HTTP '+res.status);
    var b=await res.blob();
    if(!b || !b.size) throw new Error('빈 그림');
    if(!/^image\//.test(b.type||'')) throw new Error('그림 파일이 아니에요');
    return b;
  } finally { clearTimeout(tm); }
}
/* 알라딘 표지는 프록시(book-search?proxy=)로 먼저 받고, 프록시가 실패할 때만 직접 받는다 */
async function fetchCoverBytes(url){
  if(isAladinCover(url)){
    try{ return await fetchImageBlob(coverProxyUrl(url), {apikey:SB_KEY}); }
    catch(e){ console.warn('알라딘 프록시 실패 — 직접 시도', e); }
  }
  if(!coverFetchable(url)) throw new Error('이 서버는 그림 바이트를 바로 건네지 않아요');
  return await fetchImageBlob(url);
}
/* #41 영상 포스터·유튜브를 붙일 때 제목도 본문에 함께 적는다 */
function insertVideoCaption(cid, n, title, pos){
  var sec=ensureSec(cid);
  var t=String((sec&&sec.t)||''), name=String(title||'').replace(/\s+/g,' ').trim();
  if(!sec || !n || !name) return pos;
  var tok=photoMark(n), i=t.indexOf(tok);
  if(i<0) return pos;
  var after=i+tok.length;
  var tail=t.slice(after);
  var head=tail.replace(/^[ \t]*\n?/,'');
  if(head.indexOf(name)===0) return after;   /* 이미 제목이 붙어 있다 */
  var ins=' '+name+(tail.trim()? ' ' : '');
  sec.t=t.slice(0,after)+ins+tail;
  return after+ins.length;
}
/* 책·영화 그림을 지금 영역의 사진으로 붙인다 (책장 전용이면 책장에만 담는다) */
async function addThumbToArea(cid, item, btnEl, opts){
  opts=opts||{};
  if(!item) return;
  if(opts.shelfOnly){
    var bk=shelfAddItem(item);
    if(bk){
      closeSheetUI();
      renderShelf();
      scheduleSave();
      Cloud.pushProfile();
      toast('‘'+String(item.title||'책')+'’ 책장에 담았어요');
    } else toast('책장에 담지 못했어요');
    return;
  }
  var date=current? current.date : null;
  var sec=ensureSec(cid);
  if(!sec || !date){ toast('영역을 찾지 못했어요'); return; }
  var title=item.title || (item.type==='movie'?'포스터':'책 표지');
  var cover=item.cover || '', base=item.base || '';
  if(!cover){ toast('이 항목은 그림이 없어요. 다른 걸 골라 주세요'); return; }
  if(btnEl){ btnEl.classList.add('busy'); btnEl.disabled=true; }
  var pos=markPositionFor(cid, sec);
  var id='b'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  /* 표지·포스터·유튜브는 작은 썸네일로 보이도록 표시를 남긴다 (직접 올린 사진은 크게) */
  var thumbKind=item.yt? 'youtube' : (item.type==='movie'? 'poster' : 'cover');
  var refMeta={thumb:true, kind:thumbKind};
  if(title) refMeta.title=String(title).slice(0,120);
  if(item.channel) refMeta.channel=String(item.channel).slice(0,80);
  state.photoRefs[id]=Object.assign(state.photoRefs[id]||{}, refMeta);
  var stored=false;
  try{
    var blob=await fetchCoverBytes(cover);
    var small=await compressImage(blob);
    await PhotoStore.put(id, small);
    stored=true;
  }catch(e){ console.warn('cover bytes blocked', e); }
  if(!current || current.date!==date){ toast('날짜가 바뀌어 그림을 붙이지 못했어요'); return; }
  if(!stored){
    var ref=Object.assign({url:cover, storage:'url'}, state.photoRefs[id]||{});
    if(base && base!==cover) ref.fallback=base;
    if(title) ref.title=title;
    ref.kind=item.yt? 'youtube' : (item.type==='movie'?'poster':'cover');
    state.photoRefs[id]=ref;
    PhotoCache.set(id, {url:cover, remoteUrl:true});
  }
  var s2=ensureSec(cid);
  if(!s2){ toast('영역을 찾지 못했어요'); return; }
  if(!s2.p) s2.p=[];
  s2.p.push(id);
  var caretPos=pos? insertPhotoMark(cid, s2.p.length, pos) : null;
  var withTitle=!!(title && (thumbKind==='poster' || thumbKind==='youtube' || thumbKind==='cover'));
  if(caretPos!=null && withTitle) caretPos=insertVideoCaption(cid, s2.p.length, title, caretPos);
  markEdited();
  closeSheetUI();
  renderSections();
  if(caretPos!=null) focusEditorCaret(cid, caretPos, withTitle? null : s2.p.length);
  recordRecentThumb(item);
  if(item.type==='book'){
    var saved=shelfBump(item, date);
    if(saved){ scheduleSave(); Cloud.pushProfile(); }
  }
}
function addBookCover(cid, item, btnEl, opts){ return addThumbToArea(cid, item, btnEl, opts); }

/* ────────────────────────────── 📚 책장 ────────────────────────────── */
var shelfQuery='';
var shelfTab='book';
function normKey(t){
  return String(t||'')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'').normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g,'')
    .replace(/[\-_,:;.'"`·()\[\]{}<>~!?\/\\|+*&^%$#@]/g,'')
    .trim();
}
function bookKeyOf(b){ return (b && b.key)? String(b.key) : (normKey(b&&b.title)+'|'+normKey(b&&b.author)); }
function bookCount(b){
  var n=((b&&Array.isArray(b.dates))? b.dates.length : 0);
  return n + Math.max(0, Math.floor(Number(b&&b.extraCount)||0));
}
function normalizeBook(b){
  if(!b || typeof b!=='object') return null;
  var title=String(b.title||'').trim();
  if(!title) return null;
  var dates=[];
  if(Array.isArray(b.dates)) b.dates.forEach(function(d){
    d=String(d||'');
    if(/^\d{4}-\d{2}-\d{2}$/.test(d) && dates.indexOf(d)<0) dates.push(d);
  });
  dates.sort();
  var o={
    id: String(b.id||''),
    title: title.slice(0,120),
    author: String(b.author||'').trim().slice(0,80),
    coverUrl: /^https?:\/\//i.test(String(b.coverUrl||''))? String(b.coverUrl) : '',
    dates: dates,
    extraCount: Math.max(0, Math.floor(Number(b.extraCount)||0)),
    updatedAt: Number(b.updatedAt)||0
  };
  if(!o.id) o.id='bk'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  o.key=bookKeyOf({title:o.title, author:o.author, key:b.key});
  return o;
}
function normalizeBookshelf(list){
  var out=[], seen={};
  (Array.isArray(list)? list:[]).forEach(function(b){
    var nb=normalizeBook(b);
    if(!nb || seen[nb.key]) return;
    seen[nb.key]=1; out.push(nb);
  });
  return out.slice(0,500);
}
function shelfById(id){
  var list=state.bookshelf||[];
  for(var i=0;i<list.length;i++){ if(list[i].id===id) return list[i]; }
  return null;
}
function bookSig(b){
  return [b.key, b.title, b.author, b.coverUrl, (b.dates||[]).join(','), Number(b.extraCount)||0].join('|');
}
/* 클라우드와 이 기기의 책장을 합진다 (날짜는 합집합, 횟수는 큰 쪽) */
function mergeBookshelf(local, cloud){
  var out=[], map={};
  function take(raw){
    var b=normalizeBook(raw);
    if(!b) return;
    var cur=map[b.key];
    if(!cur){ map[b.key]=b; out.push(b); return; }
    var ds={};
    (cur.dates||[]).concat(b.dates||[]).forEach(function(d){ ds[d]=1; });
    cur.dates=Object.keys(ds).sort();
    cur.extraCount=Math.max(Number(cur.extraCount)||0, Number(b.extraCount)||0);
    if((Number(b.updatedAt)||0) > (Number(cur.updatedAt)||0)){
      cur.title=b.title||cur.title;
      cur.author=b.author||cur.author;
      cur.coverUrl=b.coverUrl||cur.coverUrl;
      cur.updatedAt=b.updatedAt;
      if(b.id) cur.id=b.id;
    }
  }
  (cloud||[]).forEach(take);
  (local||[]).forEach(take);
  return out;
}
function shelfFind(key){
  var list=state.bookshelf||[];
  for(var i=0;i<list.length;i++){ if(list[i].key===key) return list[i]; }
  return null;
}
/* 책장에 담기(이미 있으면 표지·저자만 보완). 날짜가 있으면 읽은 날로 기록 */
function shelfAddItem(item, date){
  if(!item || !String(item.title||'').trim()) return null;
  if(!Array.isArray(state.bookshelf)) state.bookshelf=[];
  var title=String(item.title).trim();
  var author=String(item.author || (item.authors&&item.authors[0]) || '').trim();
  var key=normKey(title)+'|'+normKey(author);
  var b=shelfFind(key);
  if(!b){
    b=normalizeBook({title:title, author:author, coverUrl:item.cover||'', dates: date? [date]:[], extraCount:0, updatedAt:Date.now()});
    state.bookshelf.unshift(b);
  } else {
    if(date && b.dates.indexOf(date)<0){ b.dates.push(date); b.dates.sort(); }
    if(!b.coverUrl && item.cover) b.coverUrl=String(item.cover);
    if(!b.author && author) b.author=author;
    b.updatedAt=Date.now();
  }
  return b;
}
/* 쓰기 화면에서 책 표지를 붙이면 그 날짜를 읽은 날로 자동 기록 */
function shelfBump(item, date){
  var b=shelfAddItem(item, date||todayStr());
  return b;
}
function shelfMarkRead(id, date){
  var b=shelfById(id);
  if(!b) return null;
  var d=date||todayStr();
  if(b.dates.indexOf(d)>=0) b.extraCount=(Number(b.extraCount)||0)+1;
  else { b.dates.push(d); b.dates.sort(); }
  b.updatedAt=Date.now();
  return b;
}
function shelfRemoveDate(id, date){
  var b=shelfById(id);
  if(!b) return null;
  var i=b.dates.indexOf(date);
  if(i>=0) b.dates.splice(i,1);
  b.updatedAt=Date.now();
  return b;
}
function shelfDelete(id){
  var list=state.bookshelf||[];
  for(var i=0;i<list.length;i++){
    if(list[i].id===id){ list.splice(i,1); return true; }
  }
  return false;
}
/* ── 책장 표시 설정 값 정리 (원문 entries·photos 는 건드리지 않는다) ── */
function strList(v, max){
  if(!Array.isArray(v)) return [];
  var out=[], seen={};
  v.forEach(function(x){
    var s=String(x==null? '':x).trim();
    if(!s || s.length>200 || seen[s]) return;
    seen[s]=1; out.push(s);
  });
  return out.slice(0, max||500);
}
function normShelfGroups(v){
  if(!Array.isArray(v)) return [];
  var out=[], seen={};
  v.forEach(function(g){
    if(!g || typeof g!=='object') return;
    var keys=strList(g.keys, 400);
    var name=String(g.name||'').trim().slice(0,80);
    if(!keys.length || !name) return;
    var id=String(g.id||'').trim();
    if(!/^[A-Za-z0-9_\-]{1,40}$/.test(id)) id='sg'+Math.random().toString(36).slice(2,10);
    if(seen[id]) return;
    seen[id]=1;
    out.push({ id:id, kind:(g.kind==='video')? 'video':'book', name:name,
      cover:String(g.cover||'').slice(0,200), keys:keys, at:Number(g.at)||0 });
  });
  return out.slice(0,300);
}
function normShelfOverrides(v){
  var out={};
  if(!v || typeof v!=='object') return out;
  Object.keys(v).forEach(function(k){
    var r=v[k];
    if(!r || typeof r!=='object') return;
    var o={};
    if(typeof r.title==='string' && r.title.trim()) o.title=r.title.trim().slice(0,80);
    if(typeof r.channel==='string') o.channel=String(r.channel).trim().slice(0,60);
    if(o.title!==undefined || o.channel!==undefined) out[String(k).slice(0,200)]=o;
  });
  return out;
}
function normCountMap(v){
  var out={};
  if(!v || typeof v!=='object') return out;
  Object.keys(v).forEach(function(k){
    var n=Math.floor(Number(v[k])||0);
    if(n>0 && n<10000) out[String(k).slice(0,200)]=n;
  });
  return out;
}
function normTemplates(v){
  var out={};
  if(!v || typeof v!=='object') return out;
  Object.keys(v).forEach(function(k){
    var r=v[k];
    if(!r && r!==0) return;
    var t=(typeof r==='string')? r : (r && typeof r.t==='string'? r.t : '');
    if(!t || !t.trim()) return;
    out[String(k).slice(0,60)]={t:t.slice(0,4000), at:Number(r && r.at)||0};
  });
  return out;
}
/* #141 양식 여러 개 — [{id, cid, name, t, at}] 로 두고 settings.tplList 로 동기화한다.
   예전의 영역별 단일 양식(templates)은 읽을 때 ‘기본 양식’으로 옮겨 둔다(그대로 호환). */
/* 예전 영역별 단일 양식(templates) → 목록. id 는 영역 id 로 고정해 두 번 생기지 않게 한다 */
function tplItemsFrom(templates, prefix){
  var leg=normTemplates(templates), seed=[];
  Object.keys(leg).forEach(function(cid){
    var c=(typeof catById==='function')? catById(cid) : null;
    var nm=c? String(catBase(c)||'').trim() : '';
    seed.push({id:(prefix||'tpM')+'_'+cid, cid:cid, name:(nm||'기본 양식').slice(0,30), t:leg[cid].t, at:leg[cid].at||0});
  });
  return seed;
}
function normTplItems(v){
  var out=[], seen={};
  if(!Array.isArray(v)) return out;
  v.forEach(function(r, i){
    if(!r || typeof r!=='object') return;
    var cid=String(r.cid||'').slice(0,60);
    if(!cid) return;
    var t=String(r.t||'').replace(/\u0000/g,'');
    if(!t.trim()) return;
    var id=String(r.id||('tp'+i+'_'+Math.random().toString(36).slice(2,6))).slice(0,50);
    if(seen[id]) id=id+'_'+i;
    seen[id]=1;
    var name=String(r.name||'').replace(/\s+/g,' ').trim().slice(0,30) || '양식';
    out.push({id:id, cid:cid, name:name, t:t.slice(0,4000), at:Number(r.at)||0});
  });
  return out.slice(0,300);
}
function tplMigrateLegacy(){
  var st=state.settings;
  if(!st) return;
  st.tplList=normTplItems(st.tplList);
  if(st.tplList.length) return;
  var leg=normTemplates(st.templates), seed=[], i=0;
  Object.keys(leg).forEach(function(cid){
    var c=catById(cid);
    var nm=c? String(catBase(c)||'').trim() : '';
    seed.push({id:'tpL'+(i++)+'_'+Math.random().toString(36).slice(2,6), cid:cid, name:(nm||'기본 양식').slice(0,30), t:leg[cid].t, at:leg[cid].at||0});
  });
  if(seed.length) st.tplList=seed;
}
function tplItems(cid){
  tplMigrateLegacy();
  var all=normTplItems((state.settings||{}).tplList);
  return cid? all.filter(function(x){ return x.cid===cid; }) : all;
}
function tplById(id){
  var all=tplItems();
  for(var i=0;i<all.length;i++){ if(all[i].id===id) return all[i]; }
  return null;
}
/* 예전 버전·다른 기기와도 맞도록 영역별 최신 양식 하나는 templates[cid] 에도 남긴다 */
function tplSyncLegacy(){
  var st=state.settings;
  if(!st) return;
  var newest={};
  normTplItems(st.tplList).forEach(function(x){ if(!newest[x.cid] || (x.at||0)>=(newest[x.cid].at||0)) newest[x.cid]=x; });
  var out={};
  Object.keys(newest).forEach(function(k){ out[k]={t:newest[k].t, at:newest[k].at||0}; });
  st.templates=out;
}
function tplTouch(){
  var st=state.settings;
  if(!st) return;
  st.tplList=normTplItems(st.tplList);
  st.tplAt=Date.now();
  tplSyncLegacy();
  shelfTouch();
  scheduleSave();
  Cloud.pushProfile();
}
/* ── 위시리스트 · 메모장 · 별점 (모두 settings 안에 두어 클라우드·백업과 함께 다닌다) ── */
var WISH_FOLDERS=['초2~3 추천','과학','사회/역사','판타지/모험','미술/음악','영어','수학','국어'];
var WISH_TYPES={book:'📕 책', video:'🎬 영상', youtube:'▶️ 유튜브'};
function wishHash(s){ var h=5381; s=String(s||''); for(var i=0;i<s.length;i++) h=((h*33)^s.charCodeAt(i))>>>0; return h.toString(36); }
/* http·https 링크만 통과 (javascript: 같은 스킴은 빈 값) */
function safeHttpUrl(u){
  var s=String(u==null? '':u).trim().slice(0,1000);
  if(!s) return '';
  if(/^https?:\/\/[^\s<>"']+$/i.test(s)) return s;
  if(/^[a-z0-9][a-z0-9.\-]+\.[a-z]{2,}([\/?#]|$)/i.test(s)) return 'https://'+s;
  return '';
}
function normWishItem(w){
  if(!w || typeof w!=='object') return null;
  var title=String(w.title||w.name||'').replace(/\s+/g,' ').trim();
  if(!title) return null;
  var url=safeHttpUrl(w.url||w.link||w.href||'');
  var type=String(w.type||w.kind||'').toLowerCase();
  if(type==='movie'||type==='movies'||type==='series'||type==='video'||type==='영상'||type==='영화') type='video';
  else if(type==='youtube'||type==='yt'||type==='유튜브') type='youtube';
  else if(type!=='book') type=/(^|\/\/)(www\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)/i.test(url)? 'youtube' : 'book';
  var nk=normKey(title);
  var id=String(w.id||'').trim().slice(0,60);
  if(!/^[A-Za-z0-9_\-]{1,60}$/.test(id)) id='w'+wishHash(nk);
  return {
    id: id,
    type: type,
    title: title.slice(0,120),
    channel: String(w.channel||w.author||w.creator||w.writer||'').replace(/\s+/g,' ').trim().slice(0,60),
    folder: String(w.folder||w.tag||w.category||w.group||'').replace(/\s+/g,' ').trim().slice(0,30),
    url: url,
    note: String(w.note||w.memo||w.desc||w.description||'').slice(0,600),
    coverUrl: safeHttpUrl(w.coverUrl||w.cover||w.image||w.thumbnail||w.thumb||''),
    createdAt: Number(w.createdAt||w.created||w.at||0)||0
  };
}
function normWishlist(v){
  if(!Array.isArray(v)) return [];
  var out=[], seenId={}, seenTitle={};
  v.forEach(function(raw){
    var it=normWishItem(raw);
    if(!it || seenId[it.id]) return;
    var nk=normKey(it.title);
    if(nk && seenTitle[nk]) return;
    seenId[it.id]=1; if(nk) seenTitle[nk]=1;
    if(!it.createdAt) it.createdAt=Date.now();
    out.push(it);
  });
  return out.slice(0,800);
}
function normMemoItem(m){
  if(!m || typeof m!=='object') return null;
  var body=typeof m.body==='string'? m.body : (typeof m.text==='string'? m.text : '');
  body=body.replace(/\u0000/g,'').slice(0,20000);
  var title=String(m.title||'').replace(/\s+/g,' ').trim().slice(0,80);
  var folder=String(m.folder||'').replace(/\s+/g,' ').trim().slice(0,30);
  var photos=strList(m.photos, 60).filter(function(id){ return /^[A-Za-z0-9_\-]{1,80}$/.test(id); });
  if(!title && !body.trim() && !photos.length) return null;
  if(!title) title=String(body.trim().split('\n')[0]||'').slice(0,40) || '메모';
  var at=Number(m.updatedAt||m.at||0)||0;
  var id=String(m.id||'').trim().slice(0,60);
  if(!/^[A-Za-z0-9_\-]{1,60}$/.test(id)) id='m'+wishHash(normKey(title)+'|'+at+'|'+body.slice(0,30));
  return { id:id, title:title, body:body, folder:folder, photos:photos, collapsed:!!m.collapsed, pinned:!!m.pinned, updatedAt:at };
}
function normMemos(v){
  if(!Array.isArray(v)) return [];
  var out=[], seen={};
  v.forEach(function(raw){
    var m=normMemoItem(raw);
    if(!m || seen[m.id]) return;
    seen[m.id]=1;
    if(!m.updatedAt) m.updatedAt=Date.now();
    out.push(m);
  });
  return out.slice(0,400);
}
/* #96 단과 루틴 — {id, name, items:[문자열]}. 기기 저장 + diary_profiles.settings 로 동기화 */
function normRoutines(v){
  if(!Array.isArray(v)) return [];
  var out=[], seen={};
  v.forEach(function(raw, i){
    if(!raw || typeof raw!=='object') return;
    var id=String(raw.id||('rt'+i+'_'+Math.random().toString(36).slice(2,6))).slice(0,40);
    if(seen[id]) return;
    var name=String(raw.name||'').replace(/\s+/g,' ').trim().slice(0,30);
    if(!name) return;
    var items=[];
    (Array.isArray(raw.items)? raw.items:[]).forEach(function(x){
      var s=String(x==null? '':x).replace(/\r/g,'').split('\n')[0].replace(/^\s*[\u2610\u2611\u2715]\s*/,'').trim().slice(0,120);
      if(s) items.push(s);
    });
    if(!items.length) return;
    seen[id]=1;
    /* #163 영역별 루틴 — catId 가 있으면 그 영역에서만, 없으면 오래 쓰던 `전체 공용` */
    var catId=String(raw.catId==null? '':raw.catId).replace(/\s+/g,'').slice(0,40);
    if(catId==='all' || catId==='*') catId='';
    var o={id:id, name:name, items:items.slice(0,30)};
    if(catId) o.catId=catId;
    out.push(o);
  });
  return out.slice(0,60);
}
/* ── 🍳 레시피 (음식 탭) ── */
function normRecipe(r){
  if(!r || typeof r!=='object') return null;
  var title=String(r.title||'').replace(/\s+/g,' ').trim().slice(0,80);
  var folder=String(r.folder||'').replace(/\s+/g,' ').trim().slice(0,30);
  var url=String(r.url||'').trim().slice(0,400);
  if(url && !/^https?:\/\//i.test(url)) url='';
  var ing=String(r.ing||r.ingredients||'').replace(/\u0000/g,'').slice(0,4000);
  var note=String(r.note||r.memo||'').replace(/\u0000/g,'').slice(0,4000);
  var thumb=/^https?:\/\//i.test(String(r.thumb||''))? String(r.thumb).slice(0,400) : '';
  var photo=/^[A-Za-z0-9_\-]{1,60}$/.test(String(r.photo||''))? String(r.photo) : '';
  var cd=[];
  if(Array.isArray(r.cookedDates)){
    var cdSeen={};
    r.cookedDates.forEach(function(d){
      d=String(d||'');
      if(/^\d{4}-\d{2}-\d{2}$/.test(d) && !cdSeen[d]){ cdSeen[d]=1; cd.push(d); }
    });
  }
  cd.sort();
  if(!title && !url && !ing.trim() && !note.trim() && !photo) return null;
  if(!title) title=url? (recipeHost(url)||'레시피') : (ing.trim().split('\n')[0]||'레시피').slice(0,40);
  var id=String(r.id||'').trim().slice(0,60);
  if(!/^[A-Za-z0-9_\-]{1,60}$/.test(id)) id='r'+wishHash(normKey(title)+'|'+url+'|'+(Number(r.createdAt)||0));
  return { id:id, title:title, folder:folder, url:url, ing:ing, note:note, thumb:thumb,
    photo:photo, cookedDates:cd.slice(0,2000), createdAt:Number(r.createdAt)||0 };
}
function normRecipes(v){
  if(!Array.isArray(v)) return [];
  var out=[], seen={};
  v.forEach(function(raw){
    var r=normRecipe(raw);
    if(!r || seen[r.id]) return;
    seen[r.id]=1;
    if(!r.createdAt) r.createdAt=Date.now();
    out.push(r);
  });
  return out.slice(0,800);
}
function normRatings(v){
  var out={};
  if(!v || typeof v!=='object') return out;
  var n=0;
  Object.keys(v).forEach(function(k){
    if(n>=4000) return;
    var r=Math.round(Number(v[k])||0);
    if(r>=1 && r<=5){ out[String(k).slice(0,200)]=r; n++; }
  });
  return out;
}
/* 메모 사진의 클라우드 참조(작은 사본) — 다른 기기에서도 열리게 settings 에 함께 둔다 */
function normRefMap(v){
  var out={};
  if(!v || typeof v!=='object') return out;
  Object.keys(v).forEach(function(id){
    if(!/^[A-Za-z0-9_\-]{1,80}$/.test(id)) return;
    var r=v[id]; if(!r || typeof r!=='object') return;
    if(typeof r.path==='string' && r.path) out[id]=Object.assign({path:r.path.slice(0,300), storage:'supabase'}, refThumbFields(r));
    else if(typeof r.url==='string' && /^https?:\/\//i.test(r.url)) out[id]={url:r.url.slice(0,1000), storage:'url'};
  });
  return out;
}
/* 책장 정렬 */
var SHELF_SORTS={new:'최신순', old:'오래된순', name:'이름순', rate:'별점순', count:'많이 본 순'};
function shelfRating(key){ return Math.round(Number((state.settings.shelfRatings||{})[key])||0); }
function setShelfRating(key, n){
  if(!key) return;
  if(!state.settings.shelfRatings) state.settings.shelfRatings={};
  n=Math.round(Number(n)||0);
  if(n>=1 && n<=5) state.settings.shelfRatings[key]=n;
  else delete state.settings.shelfRatings[key];
  shelfTouch(); scheduleSave(); Cloud.pushProfile();
}
function rateRowHTML(key){
  var r=shelfRating(key);
  var btns='';
  for(var i=1;i<=5;i++){
    btns+='<button class="star'+(r>=i? ' on':'')+'" type="button" data-rate="'+i+'" aria-label="별점 '+i+'점" aria-pressed="'+(r===i? 'true':'false')+'"></button>';
  }
  return '<div class="rate-row">'+btns
    +(r? '<span class="rate-note">★'+r+'</span><button class="clr" type="button" data-rate="0">지우기</button>'
       : '<span class="hint" style="margin-left:4px">눌러서 1~5점</span>')
  +'</div>';
}
function sortShelfList(list, mode){  mode=SHELF_SORTS[mode]? mode : 'new';
  function byTitle(a,b){ return String(a.title||'').localeCompare(String(b.title||''),'ko'); }
  return list.slice().sort(function(a,b){
    var al=a.last||'', bl=b.last||'';
    if(mode==='old'){
      if(al!==bl){ if(!al) return 1; if(!bl) return -1; return al<bl? -1 : 1; }
      return byTitle(a,b);
    }
    if(mode==='name') return byTitle(a,b);
    if(mode==='rate'){
      var ar=shelfRating(a.key), br=shelfRating(b.key);
      if(ar!==br) return br-ar;
      if(al!==bl) return al<bl? 1 : -1;
      return byTitle(a,b);
    }
    if(mode==='count'){
      var ac=Number(a.count)||0, bc=Number(b.count)||0;
      if(ac!==bc) return bc-ac;
      if(al!==bl) return al<bl? 1 : -1;
      return byTitle(a,b);
    }
    /* 최신순 */
    if(al!==bl) return al<bl? 1 : -1;
    var au=Number(a.updatedAt)||0, bu=Number(b.updatedAt)||0;
    if(au!==bu) return bu-au;
    return byTitle(a,b);
  });
}
/* 책장 표시 설정이 마지막으로 바뀐 때 — 클라우드와 합칠 기준 */
function shelfTouch(){ if(state.settings) state.settings.shelfAt=Date.now(); }
function keyedSig(o){
  o=o||{};
  return Object.keys(o).sort().map(function(k){ return [k, o[k]]; });
}
function shelfSettingsSig(){
  var s=state.settings||{};
  return JSON.stringify([normShelfGroups(s.shelfGroups), strList(s.shelfRemoved,3000), keyedSig(normShelfOverrides(s.shelfOverrides)), keyedSig(normCountMap(s.shelfExtra)), keyedSig(normTemplates(s.templates)), keyedSig(normRatings(s.shelfRatings)), s.shelfLang||'all', s.videoGroup||'title', s.shelfSort||'new']);
}
function cloudShelfSig(cs){
  cs=cs||{};
  return JSON.stringify([normShelfGroups(cs.shelfGroups), strList(cs.shelfRemoved,3000).concat(strList(cs.shelfHidden,3000)).filter(function(v,i,a){ return a.indexOf(v)===i; }), keyedSig(normShelfOverrides(cs.shelfOverrides)), keyedSig(normCountMap(cs.shelfExtra)), keyedSig(normTemplates(cs.templates)), keyedSig(normRatings(cs.shelfRatings)), cs.shelfLang||'all', cs.videoGroup||'title', cs.shelfSort||'new']);
}
function applyCloudShelfSettings(cs){
  cs=cs||{};
  var s=state.settings;
  s.shelfGroups=normShelfGroups(cs.shelfGroups);
  s.shelfRemoved=strList(cs.shelfRemoved,3000);
  strList(cs.shelfHidden,3000).forEach(function(k){ if(s.shelfRemoved.indexOf(k)<0) s.shelfRemoved.push(k); });
  s.shelfOverrides=normShelfOverrides(cs.shelfOverrides);
  s.shelfExtra=normCountMap(cs.shelfExtra);
  s.templates=normTemplates(cs.templates);
  /* #141 양식 여러 개 — 구름에 목록이 없고 예전 단일 양식만 있으면 그것부터 씨앗으로 */
  s.tplList=normTplItems(cs.tplList);
  if(!s.tplList.length){
    var lg=normTemplates(cs.templates), seed=[], i=0;
    Object.keys(lg).forEach(function(cid){
      var c=catById(cid);
      var nm=c? String(catBase(c)||'').trim() : '';
      seed.push({id:'tpC'+(i++)+'_'+Math.random().toString(36).slice(2,6), cid:cid, name:(nm||'기본 양식').slice(0,30), t:lg[cid].t, at:lg[cid].at||0});
    });
    if(seed.length) s.tplList=seed;
  }
  s.tplAt=Number(cs.tplAt)||s.tplAt||0;
  s.shelfRatings=normRatings(cs.shelfRatings);
  if(/^(all|kr|en)$/.test(String(cs.shelfLang||''))) s.shelfLang=cs.shelfLang;
  if(cs.videoGroup==='channel' || cs.videoGroup==='title') s.videoGroup=cs.videoGroup;
  if(/^(all|yt|movie|channel)$/.test(String(cs.videoFilter||''))) s.videoFilter=cs.videoFilter;
  if(SHELF_SORTS[String(cs.shelfSort||'')]) s.shelfSort=cs.shelfSort;
  s.shelfAt=Number(cs.shelfAt)||s.shelfAt||0;
}

/* ── 본문([J1]·[JD5] …)에서 책·영상 제목 읽기 ── */
var SHELF_TITLE_WORDS={시리즈:1,tv:1,영화:1,책:1,dvd:1,애니:1,애니메이션:1,리더스북:1,챕터북:1,특집:1,스페셜:1,단편:1,뮤지컬:1,ost:1,시즌:1,박물관:1};
var DEFAULT_ITEM_TITLES={'영화 포스터':1,'유튜브 영상':1,'책 표지':1};
function isDefaultItemTitle(t){ var s=String(t||'').trim(); return !s || DEFAULT_ITEM_TITLES[s]===1; }
/* [JD5] · (2회) · '2시간30분' · ' / 설명' 같은 껍데기를 걷어 낸 제목 */
function cleanShelfTitle(raw){
  var t=String(raw||'').replace(/\s+/g,' ').trim();
  if(!t) return '';
  t=t.replace(/^[\-–—:·•*>#\[\]\s]+/,'');
  t=t.replace(/\s*\(\s*\d+\s*회\s*\)/g,' ');
  t=t.replace(/\s*\d+\s*시간\s*\d*\s*분?/g,' ');
  t=t.replace(/\s*\d+\s*분(?=[\s,)]|$)/g,' ');
  t=t.replace(/\s*\/\s+.*$/,'');
  t=t.replace(/\s*메모\s*:.*$/,'');
  /* 영어 제목 뒤에 붙은 한글 설명은 자른다 (시리즈·TV 같은 꼬리는 남긴다) */
  if(/^[A-Za-z0-9('"]/.test(t)){
    var toks=t.split(' '), keep=[];
    for(var i=0;i<toks.length;i++){
      var w=toks[i];
      var wl=w.replace(/[^가-힣A-Za-z]/g,'').toLowerCase();
      if(/[가-힣]/.test(w) && !SHELF_TITLE_WORDS[wl]) break;
      keep.push(w);
    }
    if(keep.length) t=keep.join(' ');
  }
  t=t.replace(/\s+/g,' ').replace(/[\s\-–—:·•]+$/,'').trim();
  t=t.replace(/\s*\([^()]*$/,'');          /* 닫히지 않은 괄호 꼬리 정리 */
  if(t.length>70){
    t=t.slice(0,70);
    var sp=t.lastIndexOf(' ');
    if(sp>40) t=t.slice(0,sp);
    t=t.replace(/[\s\-–—:·•,(]+$/,'').trim();
  }
  return t;
}
var JTAG_SCAN=/\[J[0-9A-Za-z\-]{0,4}\]/g;
function tagTitles(text){
  var src=String(text||''), out=[], m;
  var re=new RegExp(JTAG_SCAN.source,'g');
  while((m=re.exec(src))!==null){
    if(!m[0].length){ re.lastIndex++; continue; }
    var from=re.lastIndex, end=src.length;
    var nl=src.indexOf('\n', from);
    if(nl>=0) end=nl;
    var nx=src.slice(from).search(JTAG_SCAN);
    if(nx>=0) end=Math.min(end, from+nx);
    out.push({ at:m.index, title:cleanShelfTitle(src.slice(from, end)) });
  }
  return out;
}
/* 사진(책 표지·포스터·유튜브)에 붙일 이름 — 저장된 이름 → [[사진N]] 위 줄 → 순서 순으로 찾는다 */
function titleForPhoto(sec, pid, kind){
  var ref=(state.photoRefs||{})[pid]||{};
  var own=String(ref.title||'').trim();
  if(own && !isDefaultItemTitle(own)) return own;
  var titles=tagTitles(sec && sec.t);
  if(!titles.length) return '';
  var p=(sec && sec.p) || [];
  var txt=String((sec && sec.t) || '');
  var n=p.indexOf(pid)+1;
  if(n>0){
    var mm=txt.match(new RegExp('\\[\\[\\s*사진\\s*'+n+'\\s*\\]\\]'));
    if(mm){
      var pick='';
      titles.forEach(function(t){ if(t.at<mm.index && t.title) pick=t.title; });
      if(pick) return pick;
    }
  }
  var same=p.filter(function(id){
    var r=(state.photoRefs||{})[id]||{};
    return (kind==='video')? (r.kind==='poster'||r.kind==='youtube') : (r.kind==='cover');
  });
  var idx=same.indexOf(pid);
  if(idx<0) idx=0;
  if(titles.length===same.length) return titles[idx].title || titles[0].title || '';
  if(titles.length===1) return titles[0].title || '';
  return (titles[Math.min(idx, titles.length-1)]||titles[0]).title || '';
}

/* ── 책장에 담을 항목 만들기 (책 = 책장 + 옛 백업 표지, 영상 = 포스터·유튜브) ── */
function bookItems(){
  var out=[], autoMap={}, seenTitle={};
  (state.bookshelf||[]).forEach(function(b){
    var it={ key:'b:'+b.id, kind:'book', real:true, bookId:b.id,
      title:b.title, author:b.author||'', channel:'', photo:'', coverUrl:b.coverUrl||'',
      dates:(b.dates||[]).slice(), extraCount:Number(b.extraCount)||0,
      last:(b.dates&&b.dates.length)? b.dates[b.dates.length-1] : '',
      count:bookCount(b), updatedAt:Number(b.updatedAt)||0 };
    seenTitle[normKey(it.title)]=1;
    out.push(it);
  });
  var extra=(state.settings && state.settings.shelfExtra)||{};
  Object.keys(state.entries||{}).sort().forEach(function(ds){
    var secs=sectionsOf(ds);
    Object.keys(secs).forEach(function(cid){
      var sec=secs[cid];
      if(!sec || !sec.p || !sec.p.length) return;
      sec.p.forEach(function(pid){
        var ref=(state.photoRefs||{})[pid];
        if(!ref || ref.kind!=='cover') return;
        if(!PhotoCache.has(pid)) return;
        var title=titleForPhoto(sec, pid, 'cover');
        if(!title) return;
        var nk=normKey(title);
        if(!nk || seenTitle[nk]) return;
        var it=autoMap[nk];
        if(!it){
          it=autoMap[nk]={ key:'c:'+nk, kind:'book', auto:true, title:title, author:'', channel:'',
            photo:pid, coverUrl:'', dates:[], extraCount:0, last:ds, count:0, updatedAt:0 };
          autoMap[nk]=it; out.push(it);
        }
        if(it.dates.indexOf(ds)<0) it.dates.push(ds);
        if(ds>it.last) it.last=ds;
        if(!it.photo || !PhotoCache.has(it.photo)) it.photo=pid;
      });
    });
  });
  out.forEach(function(it){
    if(!it.auto) return;
    it.dates.sort();
    it.count=it.dates.length + (Number(extra[it.key])||0);
  });
  return out;
}
function videoItems(){
  var out=[], seen={};
  Object.keys(state.entries||{}).sort().forEach(function(ds){
    var secs=sectionsOf(ds);
    Object.keys(secs).forEach(function(cid){
      var sec=secs[cid];
      if(!sec || !sec.p || !sec.p.length) return;
      sec.p.forEach(function(pid){
        var ref=(state.photoRefs||{})[pid];
        if(!ref || (ref.kind!=='poster' && ref.kind!=='youtube')) return;
        if(!PhotoCache.has(pid)) return;
        var vkind=(ref.kind==='youtube')? 'youtube':'poster';
        var title=titleForPhoto(sec, pid, 'video');
        var key='v:'+vkind+'|'+(normKey(title)||('id'+pid));
        var it=seen[key];
        if(!it){
          it=seen[key]={ key:key, kind:'video', vkind:vkind, title:title,
            channel:String(ref.channel||''), photo:pid, dates:[], last:ds, count:0, cat:'' };
          var cat=catById(cid); if(cat) it.cat=catBase(cat);
          seen[key]=it; out.push(it);
        }
        if(!it.channel && ref.channel) it.channel=String(ref.channel);
        if(it.dates.indexOf(ds)<0) it.dates.push(ds);
        if(ds>it.last) it.last=ds;
        it.count++;
        if(!PhotoCache.has(it.photo) && PhotoCache.has(pid)) it.photo=pid;
      });
    });
  });
  out.forEach(function(it){ it.dates.sort(); });
  return out;
}
/* 채널명으로 묶어 보기 — 저장은 그대로, 화면에서만 뭉친다 */
function channelize(items){
  var out=[], byCh={};
  items.forEach(function(it){
    var ch=String(it.channel||'').trim();
    if(it.group || !ch){ out.push(it); return; }
    var k='ch:'+normKey(ch), g=byCh[k];
    if(!g){
      g=byCh[k]={ key:k, kind:it.kind, vkind:it.vkind, channel:ch, title:ch, channelGroup:true,
        photo:it.photo||'', dates:[], last:it.last||'', count:0, videos:0, yt:0, members:[] };
      byCh[k]=g; out.push(g);
    }
    g.members.push(it.key);
    g.videos++;
    if(it.vkind==='youtube') g.yt=(Number(g.yt)||0)+1;
    (it.dates||[]).forEach(function(d){ if(g.dates.indexOf(d)<0) g.dates.push(d); });
    g.count+=(Number(it.count)||1);
    if(!g.photo) g.photo=it.photo||'';
    if((it.last||'')>g.last) g.last=it.last;
  });
  out.forEach(function(g){ if(g.channelGroup) g.dates.sort(); });
  return out;
}
/* 항목 + 저장된 이름·병합·숨김 설정을 한 화면 목록으로 */
function shelfView(kind, opts){
  opts=opts||{};
  var base=(kind==='video')? videoItems() : bookItems();
  var ovs=state.settings.shelfOverrides||{};
  var map={};
  base.forEach(function(it){
    var ov=ovs[it.key];
    if(ov){
      if(ov.title) it.title=ov.title;
      if(typeof ov.channel==='string' && ov.channel) it.channel=ov.channel;
    }
    map[it.key]=it;
  });
  var used={}, out=[];
  (state.settings.shelfGroups||[]).forEach(function(g){
    if(!g || g.kind!==kind) return;
    var members=[];
    g.keys.forEach(function(k){
      var m=map[k];
      if(m && !used[k]){ used[k]=1; members.push(m); }
    });
    if(!members.length) return;
    var dd={}, count=0, photo='', last='';
    members.forEach(function(m){
      (m.dates||[]).forEach(function(d){ dd[d]=1; });
      count += (Number(m.count)||1);
      if(!photo && m.photo) photo=m.photo;
      if(m.last && m.last>last) last=m.last;
    });
    var dates=Object.keys(dd).sort();
    if(!last && dates.length) last=dates[dates.length-1];
    var gk='g:'+g.id, go=ovs[gk]||{};
    var cover=String(g.cover||'');
    out.push({ key:gk, kind:kind, group:true, groupId:g.id,
      title:go.title || g.name || '합친 항목',
      channel:(typeof go.channel==='string' && go.channel)? go.channel : (members[0].channel||''),
      vkind:members[0].vkind || '',
      photo: /^https?:\/\//i.test(cover)? '' : (cover || photo),
      coverUrl: /^https?:\/\//i.test(cover)? cover : '',
      dates:dates, last:last, count:count,
      members:members.map(function(m){ return m.key; }),
      memberTitles:members.map(function(m){ return m.title; }),
      author:'' });
  });
  base.forEach(function(it){ if(!used[it.key]) out.push(it); });
  if(kind==='video' && state.settings.videoGroup==='channel' && !opts.raw) out=channelize(out);
  if(!opts.includeRemoved){
    var gone=shelfRemovedList();
    out=out.filter(function(it){ return gone.indexOf(it.key)<0; });
  }
  out.sort(function(a,b){
    if((a.last||'')!==(b.last||'')) return (a.last||'')<(b.last||'')? 1 : -1;
    var au=Number(a.updatedAt)||0, bu=Number(b.updatedAt)||0;
    if(au!==bu) return bu-au;
    return String(a.title||'')<String(b.title||'')? -1 : 1;
  });
  return out;
}
function findShelfItem(key){
  var k=String(key||'');
  var order=(k.indexOf('v:')===0 || k.indexOf('ch:')===0)? ['video','book'] : ['book','video'];
  for(var n=0;n<order.length;n++){
    var kind=order[n];
    var list=shelfView(kind, {includeRemoved:true, raw:true});
    for(var i=0;i<list.length;i++){ if(list[i].key===key) return list[i]; }
    list=shelfView(kind, {includeRemoved:true});
    for(var j=0;j<list.length;j++){ if(list[j].key===key) return list[j]; }
  }
  return null;
}
/* ── 카드 그리기 ── */
function itemCoverHTML(it, cls, withRate){
  var ph=it.channelGroup? '📺' : (it.kind==='video'? '🎬' : '📕');
  var alt=String(it.title||'')+' 표지';
  var img='';
  if(it.photo && PhotoCache.has(it.photo)) img=photoImgHTML(it.photo, alt, 'loading="lazy" referrerpolicy="no-referrer"');
  else if(it.coverUrl) img='<img src="'+esc(it.coverUrl)+'" alt="'+esc(alt)+'" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">';
  var r=withRate? shelfRating(it.key) : 0;
  return '<span class="'+cls+(it.channelGroup?' yt':'')+'"><span class="bk-ph" aria-hidden="true">'+ph+'</span>'+img
    +(r? '<span class="bk-rate" aria-label="별점 '+r+'점">★'+r+'</span>':'')+'</span>';
}
function shelfSelMarkHTML(){
  return shelfSelectMode? '<span class="selmark" aria-hidden="true">✓</span>' : '';
}
function bookCardHTML(it){
  var n=Number(it.count)||0;
  var last=it.last||'';
  var sub=last? esc(fmtMD(last))+' 읽음' : (it.auto? '표지에서 자동으로 담김' : '아직 읽은 날 없음');
  var r=shelfRating(it.key);
  return '<div class="bk-card'+(shelfSel[it.key]?' sel':'')+'" data-bcard="'+esc(it.key)+'">'
    +'<button class="bk-card-main" type="button" data-itemopen="'+esc(it.key)+'" aria-label="'+esc(it.title+' 자세히 보기')+'">'
      +itemCoverHTML(it,'bk-cv', true)
      +shelfSelMarkHTML()
      +(it.group? '<span class="bk-grp" aria-hidden="true">🔗</span>':'')
      +'<span class="bk-badge'+(n?'':' zero')+'">'+n+'회</span>'
      +'<span class="bk-tt">'+esc(it.title)+'</span>'
      +'<span class="bk-dd">'+sub+'</span>'
    +'</button>'
  +'</div>';
}
function videoCardHTML(it){
  var title=it.title || (it.vkind==='youtube'? '유튜브 영상' : '영화 포스터');
  var sub;
  if(it.channelGroup) sub=(it.videos||it.members.length)+'편';
  else sub=it.channel || (it.vkind==='youtube'? '유튜브' : '영화·시리즈');
  var badge=it.channelGroup? '📺' : (it.vkind==='youtube'? '▶️' : '🎬');
  var r=shelfRating(it.key);
  return '<div class="vid-card'+(shelfSel[it.key]?' sel':'')+'" data-vidcard="'+esc(it.key)+'">'
    +'<button class="bk-card-main" type="button" data-itemopen="'+esc(it.key)+'" aria-label="'+esc(title+' 자세히 보기')+'">'
      +'<span class="vid-cv'+(it.vkind==='youtube'?' yt':'')+'">'
        +(it.photo && PhotoCache.has(it.photo)? photoImgHTML(it.photo, title, 'loading="lazy" referrerpolicy="no-referrer"') : '')
        +'<span class="vid-k" aria-hidden="true">'+badge+'</span>'
        +(r? '<span class="bk-rate" aria-label="별점 '+r+'점">★'+r+'</span>':'')
      +'</span>'
      +'<span class="vid-t">'+esc(title)+'</span>'
      +'<span class="vid-s">'+esc(sub)+'</span>'
      +'<span class="vid-d">'+esc(fmtShort(it.last))+(it.count>1? ' · '+it.count+'회' : '')+'</span>'
    +'</button>'
    +shelfSelMarkHTML()
  +'</div>';
}
function shelfQueryText(){ return String(shelfQuery||'').trim().toLowerCase(); }
/* 한글책/영어책 — '시리즈' 같은 껍데기 낱말만 있는 제목은 영어책으로 본다 */
function shelfLangOf(title){
  var t=String(title||'');
  var rest=t.split(/\s+/).filter(function(w){
    var wl=w.replace(/[^가-힣A-Za-z]/g,'').toLowerCase();
    return !SHELF_TITLE_WORDS[wl];
  }).join(' ');
  if(/[가-힣]/.test(rest)) return 'kr';
  if(/[A-Za-z]/.test(rest)) return 'en';
  return 'all';
}
/* 책장 두 탭 아래 서브 탭 — 읽은 책/찜한 책, 본 영상/찜한 영화/찜한 유튜브 */
var SHELF_SUBS={
  book:[['read','📚 읽은 책'],['wish','📌 찜한 책']],
  video:[['read','🎬 본 영상'],['movie','📌 찜한 영화'],['yt','📌 찜한 유튜브']]
};
function shelfSubKey(){
  var s=(state.settings && state.settings.shelfSub)||{};
  if(shelfTab==='video') return (s.video==='movie'||s.video==='yt')? s.video : 'read';
  return (s.book==='wish')? 'wish' : 'read';
}
function shelfSubSet(k){
  if(!state.settings.shelfSub) state.settings.shelfSub={book:'read', video:'read'};
  if(shelfTab==='video') state.settings.shelfSub.video=(k==='movie'||k==='yt')? k : 'read';
  else state.settings.shelfSub.book=(k==='wish')? 'wish' : 'read';
  shelfTouch(); scheduleSave();
}
function wishTypeOfSub(){
  var k=shelfSubKey();
  if(shelfTab==='book' && k==='wish') return 'book';
  if(shelfTab==='video' && k==='movie') return 'video';
  if(shelfTab==='video' && k==='yt') return 'youtube';
  return '';
}
function renderShelf(){
  syncShelfTabs();
  var wt=wishTypeOfSub();
  if(wt){ renderShelfWish(wt); return; }
  if(shelfTab==='video'){ renderShelfVideo(); return; }
  var body=$('shelfBody');
  if(!body) return;
  var list=shelfView('book');
  var total=0;
  list.forEach(function(it){ total+=(Number(it.count)||0); });
  var sum=$('shelfSum');
  if(sum) sum.innerHTML='<b>📚 '+list.length+'권</b><span>누적 '+total+'회 읽음</span>';
  var q=shelfQueryText();
  var lang=state.settings.shelfLang||'all';
  var shown=list.filter(function(it){
    var hay=(it.title+' '+(it.author||'')).toLowerCase();
    if(q && hay.indexOf(q)<0) return false;
    if(lang==='all') return true;
    return shelfLangOf(it.title)===lang;
  });
  shown=sortShelfList(shown, state.settings.shelfSort||'new');
  if(!list.length){
    body.innerHTML='<div class="card bk-empty"><b>아직 담긴 책이 없어요</b>'
      +'‘＋ 책 추가’로 책을 담거나, 쓰기에서 <b>📚 책</b> 표지를 붙이면 자동으로 책장에 쌓여요.</div>';
    syncShelfBar();
    return;
  }
  if(!shown.length){
    body.innerHTML='<div class="card bk-empty"><b>'+(q? '‘'+esc(shelfQuery)+'’로 찾은 책이 없어요' : '이 목록에는 책이 없어요')+'</b>'
      +(q? '다른 낱말로 찾아보세요.' : '위의 <b>전체</b>를 눌러 보세요.')+'</div>';
    syncShelfBar();
    return;
  }
  body.innerHTML='<div class="shelf-grid">'+shown.map(bookCardHTML).join('')+'</div>';
  syncShelfBar();
}
function renderShelfVideo(){
  var body=$('shelfBody');
  if(!body) return;
  var list=shelfView('video');
  var total=0, yt=0, movie=0;
  list.forEach(function(it){
    var n=it.channelGroup? (Number(it.videos)||1) : 1;
    var yc=it.channelGroup? (Number(it.yt)||0) : (it.vkind==='youtube'? 1:0);
    total+=n; yt+=yc; movie+=(n-yc);
  });
  var sum=$('shelfSum');
  if(sum) sum.innerHTML='<b>🎬 '+total+'편</b><span>유튜브 '+yt+' · 영화·시리즈 '+movie+'</span>';
  var q=shelfQueryText();
  var vf=state.settings.videoFilter||'all';
  var shown=!q? list.slice() : list.filter(function(it){
    return (String(it.title||'')+' '+String(it.channel||'')).toLowerCase().indexOf(q)>=0;
  });
  if(vf==='yt') shown=shown.filter(function(it){
    return it.channelGroup? (Number(it.yt)||0)>0 : it.vkind==='youtube';
  });
  else if(vf==='movie') shown=shown.filter(function(it){
    if(it.channelGroup) return (Number(it.videos)||0)-(Number(it.yt)||0)>0;
    return it.vkind!=='youtube';
  });
  shown=sortShelfList(shown, state.settings.shelfSort||'new');
  if(!list.length){
    body.innerHTML='<div class="card bk-empty"><b>아직 모인 영상이 없어요</b>'
      +'쓰기에서 <b>🎬 포스터</b>나 <b>▶️ 유튜브</b>로 그림을 붙이면 여기에 한눈에 모여요.</div>';
    syncShelfBar();
    return;
  }
  if(!shown.length){
    var why = q? '‘'+esc(shelfQuery)+'’로 찾은 영상이 없어요'
      : (vf==='yt'? '유튜브 영상이 아직 없어요' : (vf==='movie'? '영화·시리즈가 아직 없어요' : '이 목록에는 영상이 없어요'));
    body.innerHTML='<div class="card bk-empty"><b>'+why+'</b>'+(q? '다른 낱말로 찾아보세요.' : '위의 <b>전체</b>를 눌러 보세요.')+'</div>';
    syncShelfBar();
    return;
  }
  body.innerHTML='<div class="vid-grid">'+shown.map(videoCardHTML).join('')+'</div>';
  syncShelfBar();
}
function syncShelfTabs(){
  var b=$('shTabBook'), v=$('shTabVideo');
  var isVid=(shelfTab==='video'), sub=shelfSubKey(), wt=wishTypeOfSub();
  if(b){ b.classList.toggle('on', !isVid); b.setAttribute('aria-selected', !isVid? 'true':'false'); }
  if(v){ v.classList.toggle('on', isVid); v.setAttribute('aria-selected', isVid? 'true':'false'); }
  /* 서브 탭 */
  var st=$('shSubTabs');
  if(st){
    var subs=SHELF_SUBS[isVid? 'video':'book'];
    st.innerHTML=subs.map(function(x){
      var on=(sub===x[0]);
      return '<button class="sub-tab'+(on?' on':'')+'" type="button" role="tab" data-sub="'+x[0]+'" aria-selected="'+(on?'true':'false')+'">'+x[1]+'</button>';
    }).join('');
    st.setAttribute('aria-label', isVid? '영상 목록 고르기':'책 목록 고르기');
  }
  var srow=document.querySelector('.shelf-subrow');
  if(srow) srow.classList.toggle('vid', isVid);
  var body=$('shelfBody'), wish=$('wishBody');
  if(body) body.hidden=!!wt;
  if(wish) wish.hidden=!wt;
  var qi=$('shelfQuery'), add=$('shelfAdd'), lang=$('shelfLang'), vf=$('shVideoFilter'), sortRow=$('shelfSortRow'), form=$('shelfForm');
  var tools=$('shelfTools'), wtools=$('wishTools'), folds=$('wishFolds');
  if(form) form.hidden=false;
  if(qi) qi.placeholder = wt? '찜한 책·영상 찾기' : (isVid? '제목·채널로 찾기' : '제목·저자로 찾기');
  if(add) add.hidden = !!wt || isVid;
  if(tools) tools.hidden=!!wt;
  if(wtools) wtools.hidden=!wt;
  if(folds) folds.hidden=!wt;
  if(lang){
    lang.hidden = !!wt || isVid;
    Array.prototype.forEach.call(lang.querySelectorAll('[data-lang]'), function(ch){
      var on=(state.settings.shelfLang||'all')===ch.getAttribute('data-lang');
      ch.classList.toggle('on', on && !wt && !isVid);
      ch.setAttribute('aria-pressed', (on && !wt && !isVid)? 'true':'false');
    });
  }
  if(vf){
    vf.hidden = !(isVid && !wt);
    Array.prototype.forEach.call(vf.querySelectorAll('[data-vfilter]'), function(ch){
      var on=(state.settings.videoFilter||'all')===ch.getAttribute('data-vfilter');
      ch.classList.toggle('on', on && isVid && !wt);
      ch.setAttribute('aria-pressed', (on && isVid && !wt)? 'true':'false');
    });
  }
  if(sortRow) sortRow.hidden=!!wt;
  var sortSel=$('shelfSort');
  if(sortSel) sortSel.value=state.settings.shelfSort||'new';
  var sel=$('shelfSelBtn');
  if(sel) sel.hidden=!!wt;
  syncWishTools();
}
/* 위시리스트 버튼 줄(찜하기·선택·JSON) — 개수 줄 바로 아래 */
function syncWishTools(){
  var box=$('wishTools');
  if(!box) return;
  var sel=box.querySelector('[data-wishsel]');
  if(sel){
    sel.classList.toggle('on', wishSelectMode);
    sel.textContent=wishSelectMode? '✕ 선택 끝':'☑️ 선택';
    sel.setAttribute('aria-pressed', wishSelectMode? 'true':'false');
  }
}
function syncShelfBar(){
  var sel=$('shelfSelBtn'), bar=$('shelfSelBar');
  if(wishTypeOfSub()){ if(bar) bar.hidden=true; if(sel) sel.hidden=true; return; }
  var n=shelfSelCount();
  if(sel){
    sel.hidden=false;
    sel.classList.toggle('on', shelfSelectMode);
    sel.textContent=shelfSelectMode? '✕ 선택 끝' : '☑️ 선택';
    sel.setAttribute('aria-pressed', shelfSelectMode? 'true':'false');
    var blocked=(shelfTab==='video' && state.settings.videoGroup==='channel');
    sel.disabled=blocked;
    sel.title=blocked? '채널별로 묶은 보기에서는 합치기를 쓸 수 없어요' : '여러 개를 골라 합치거나 지우기';
  }
  if(bar){
    bar.hidden=!shelfSelectMode;
    var m=bar.querySelector('[data-selact="merge"]'), dl=bar.querySelector('[data-selact="del"]');
    if(m){ m.textContent='🔗 합치기 ('+n+'개)'; m.disabled=n<2; }
    if(dl){ dl.textContent='🗑 삭제 ('+n+'개)'; dl.disabled=n<1; }
  }
}
function setShelfTab(t){
  t=(t==='video')? 'video' : 'book';
  var changed=(shelfTab!==t);
  shelfTab=t;
  if(state.settings) state.settings.shelfTab=t;
  if(changed){
    shelfSel={}; shelfSelectMode=false;
    wishSel={}; wishSelectMode=false;
    shelfQuery=''; var qi=$('shelfQuery'); if(qi) qi.value='';
    document.body.classList.remove('shelf-sel','sel-mode','wish-sel');
    renderShelf(); scheduleSave();
  } else renderShelf();
}
function setShelfSub(k){
  if(shelfSubKey()===k){ syncShelfTabs(); return; }
  shelfSubSet(k);
  shelfSel={}; shelfSelectMode=false;
  wishSel={}; wishSelectMode=false;
  document.body.classList.remove('shelf-sel','sel-mode','wish-sel');
  renderShelf();
}
/* ── 다중 선택 ── */
var shelfSelectMode=false, shelfSel={};
function shelfSelCount(){ var n=0; Object.keys(shelfSel).forEach(function(k){ if(shelfSel[k]) n++; }); return n; }
function selKeys(){ var out=[]; Object.keys(shelfSel).forEach(function(k){ if(shelfSel[k]) out.push(k); }); return out; }
function toggleShelfSelect(){
  if(shelfTab==='video' && state.settings.videoGroup==='channel'){
    toast('채널로 묶은 보기를 끄면 여러 개를 고를 수 있어요', 2600);
    return;
  }
  shelfSelectMode=!shelfSelectMode;
  shelfSel={};
  document.body.classList.toggle('shelf-sel', shelfSelectMode);
  document.body.classList.toggle('sel-mode', shelfSelectMode);
  renderShelf();
  if(shelfSelectMode) toast('카드를 눌러 여러 개를 고른 뒤 아래 버튼을 눌러 주세요', 2600);
}
function toggleSelKey(k){
  if(!k) return;
  if(shelfSel[k]) delete shelfSel[k]; else shelfSel[k]=1;
  renderShelf();
}
/* ── 상세 · 이름 수정 · 병합 · 숨기기 ── */
function itemDatesHTML(it){
  if(it.channelGroup){
    var list=[];
    (it.members||[]).forEach(function(k){ var m=findShelfItem(k); if(m) list.push(m); });
    return '<div class="bk-tags">'+list.map(function(m){
      return '<span class="bk-tag">'+esc(m.title)+(m.last? '<b style="font-size:11px;color:var(--muted)">'+esc(fmtMD(m.last))+'</b>':'')+'</span>';
    }).join('')+'</div>';
  }
  if(it.group){
    var uniq={}, list=[];
    (it.members||[]).forEach(function(k){ var m=findShelfItem(k); if(m && uniq[k]!==1){ uniq[k]=1; list.push(m); } });
    return '<div class="bk-tags">'+list.map(function(m){
      return '<span class="bk-tag">'+esc(m.title)+(m.last? '<b style="font-size:11px;color:var(--muted)">'+esc(fmtMD(m.last))+'</b>':'')+'</span>';
    }).join('')+'</div>'
      +(it.dates.length? '<div class="bk-tags" style="margin-top:8px">'+it.dates.slice().reverse().map(function(d){
          return '<span class="bk-tag">'+esc(d)+'</span>';
        }).join('')+'</div>' : '');
  }
  if(!(it.dates||[]).length) return '<p class="hint">아직 기록된 날이 없어요. 아래 ‘＋1 오늘’을 눌러 주세요.</p>';
  return '<div class="bk-tags">'+it.dates.slice().reverse().map(function(d){
    return '<span class="bk-tag">'+esc(d)
      +(it.real? '<button class="x2" type="button" data-deldate="'+esc(d)+'" aria-label="'+esc(d+' 빼기')+'">✕</button>':'')
      +'</span>';
  }).join('')+'</div>';
}
function openItemSheet(key){
  var it=findShelfItem(key);
  if(!it){ toast('항목을 찾지 못했어요'); return; }
  var isVid=(it.kind==='video');
  var head=it.channelGroup? '📺 채널 묶음' : (it.group? (isVid? '🎬 합친 영상':'📚 합친 책') : (isVid? '🎬 영상 자세히':'📚 책 자세히'));
  var sub=isVid
    ? (it.channelGroup? (it.videos||(it.members||[]).length)+'편 · '+esc(it.title) : (it.channel? esc(it.channel) : (it.vkind==='youtube'? '유튜브':'영화·시리즈')))
    : (it.author? esc(it.author) : (it.group? '합친 카드' : (it.auto? '본문에서 자동으로 찾은 제목' : '저자 정보 없음')));
  var cover=itemCoverHTML(it, 'bk-sh-cv'+(isVid && it.vkind==='youtube'? ' yt':''));
  var extra=(it.auto && (state.settings.shelfExtra||{})[it.key])? Number((state.settings.shelfExtra||{})[it.key])||0 : 0;
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>'+head+'</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<div class="bk-sh">'+cover
        +'<div class="bk-sh-t"><b>'+esc(it.title)+'</b><span>'+sub+'</span>'
          +'<span style="color:var(--teal-3);font-weight:900;font-size:14px">'+(isVid? '총 '+(Number(it.count)||0)+'회 봄' : '총 '+(Number(it.count)||0)+'회 읽음')+'</span>'
        +'</div>'
      +'</div>'
    +'</div>'
    +'<div class="sheet-block"><h3>⭐ 별점</h3>'+rateRowHTML(it.key)
      +'<p class="hint" style="margin-top:6px">누르면 카드에 ★로 표시되고, 책장 위 <b>정렬</b>을 <b>별점순</b>으로 바꿔 모아 볼 수 있어요.</p>'
    +'</div>'
    +'<div class="sheet-block"><h3>📅 '+(it.group? '합쳐진 날짜' : '기록된 날짜')+'</h3>'+itemDatesHTML(it)      +(extra? '<p class="hint" style="margin-top:8px">날짜 없이 더 센 횟수 '+extra+'회</p>':'')
      +(it.group? '<p class="hint" style="margin-top:8px">🔗 합친 카드예요. 다이어리 원문은 그대로 있고, 책장에서만 한 장으로 보여요.</p>':'')
      +(it.auto? '<p class="hint" style="margin-top:8px">옛 백업 표지에서 자동으로 담았어요. 제목이 다르면 ✏️ 이름 바꾸기로 고쳐 주세요.</p>':'')
      +(it.channelGroup? '<p class="hint" style="margin-top:8px">같은 채널 영상을 한 장으로 모아 보여요. 채널 묶기를 끄면 하나씩 보여요.</p>':'')
    +'</div>'
    +(it.channelGroup
      ? '<button class="btn-line" type="button" data-itemedit="'+esc(it.key)+'" style="margin-bottom:8px">✏️ 채널 이름 바꾸기</button>'
      : '<div class="two-btns" style="margin-bottom:8px">'
        +'<button class="btn-line teal" type="button" data-itemplus="'+esc(it.key)+'">＋1 오늘</button>'
        +'<button class="btn-line" type="button" data-itemedit="'+esc(it.key)+'">✏️ 이름 바꾸기</button>'
      +'</div>')
    +(it.group? '<button class="btn-line" type="button" data-itemunmerge="'+esc(it.key)+'" style="margin-bottom:8px">🔗 병합 해제</button>':'')
    +(isVid? '<button class="btn-line" type="button" data-itembig="'+esc(it.key)+'" style="margin-bottom:8px">🖼️ 사진으로 크게 보기</button>':'')
    +'<div class="two-btns">'
      +'<button class="btn-line danger" type="button" data-itemdel="'+esc(it.key)+'">🗑 삭제</button>'
      +'<button class="btn-line" type="button" data-close>닫기</button>'
    +'</div>';
  openSheet(html, function(root){
    root.addEventListener('click', function(e){
      var del=e.target.closest('[data-deldate]');
      if(del){
        e.preventDefault();
        var d=del.getAttribute('data-deldate');
        shelfRemoveDate(it.bookId, d);
        shelfTouch(); scheduleSave(); Cloud.pushProfile();
        openItemSheet(it.key); renderShelf();
        toast(d+' 기록을 뺐어요');
        return;
      }
      var plus=e.target.closest('[data-itemplus]');
      if(plus){
        e.preventDefault();
        if(it.real){
          var b=shelfMarkRead(it.bookId);
          if(b) toast('‘'+b.title+'’ 오늘 +1 · 총 '+bookCount(b)+'회');
        } else {
          if(!state.settings.shelfExtra) state.settings.shelfExtra={};
          state.settings.shelfExtra[it.key]=(Number(state.settings.shelfExtra[it.key])||0)+1;
          toast('‘'+it.title+'’ 오늘 +1');
        }
        shelfTouch(); scheduleSave(); Cloud.pushProfile();
        openItemSheet(it.key); renderShelf();
        return;
      }
      var ed=e.target.closest('[data-itemedit]');
      if(ed){ e.preventDefault(); openItemEditor(ed.getAttribute('data-itemedit')); return; }
      var rt=e.target.closest('[data-rate]');
      if(rt){
        e.preventDefault();
        var val=parseInt(rt.getAttribute('data-rate'),10)||0;
        var curR=shelfRating(it.key);
        var nextR=(val>0 && val===curR)? 0 : val;
        setShelfRating(it.key, nextR);
        openItemSheet(it.key); renderShelf();
        toast(nextR? '★'+nextR+'점을 남겼어요':'별점을 지웠어요', 1800);
        return;
      }
      var un=e.target.closest('[data-itemunmerge]');
      if(un){
        e.preventDefault();
        if(!window.confirm('이 카드의 병합을 풀까요?\n\n각 항목이 원래대로 따로 보여요. 다이어리 기록은 그대로입니다.')) return;
        state.settings.shelfGroups=(state.settings.shelfGroups||[]).filter(function(g){ return 'g:'+g.id!==it.key; });
        shelfTouch(); scheduleSave(); Cloud.pushProfile(); closeSheet(true); renderShelf();
        toast('병합을 풀었어요');
        return;
      }
      var big=e.target.closest('[data-itembig]');
      if(big){
        e.preventDefault();
        var pids=[];
        if(it.members){
          it.members.forEach(function(k){ var m=findShelfItem(k); if(m && m.photo && pids.indexOf(m.photo)<0) pids.push(m.photo); });
        } else if(it.photo){ pids.push(it.photo); }
        if(!pids.length){ toast('크게 볼 사진이 없어요'); return; }
        closeSheetUI();
        openLightbox(pids, 0);
        return;
      }
      var dl=e.target.closest('[data-itemdel]');
      if(dl){
        e.preventDefault();
        shelfDeleteOne(it, function(){ closeSheetUI(); renderShelf(); });
        return;
      }
    });
  }, 'item');
}
function openItemEditor(key){
  var it=findShelfItem(key);
  if(!it) return;
  var ov=(state.settings.shelfOverrides||{})[key]||{};
  var isVid=(it.kind==='video');
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>✏️ '+(it.group? '카드 이름':'이름')+' 바꾸기</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<p class="hint">책장에 보이는 이름만 바꿔요. 다이어리 기록과 사진은 그대로입니다.</p>'
      +'<div class="field" style="margin-top:10px"><label>'+(isVid? '제목':'제목')+'</label>'
        +'<input class="inp" id="mgTitle" maxlength="80" value="'+esc(ov.title || it.title)+'"></div>'
      +(isVid? '<div class="field" style="margin-top:9px"><label>채널명</label>'
        +'<input class="inp" id="mgChannel" maxlength="60" value="'+esc(typeof ov.channel==='string'? ov.channel : (it.channel||''))+'"></div>':'')
      +'<div class="two-btns" style="margin-top:12px">'
        +'<button class="btn-line teal" type="button" data-saveedit="'+esc(key)+'">저장</button>'
        +'<button class="btn-line" type="button" data-resetedit="'+esc(key)+'">되돌리기</button>'
      +'</div>'
    +'</div>';
  openSheet(html, function(root){
    root.addEventListener('click', function(e){
      var sv=e.target.closest('[data-saveedit]');
      if(sv){
        e.preventDefault();
        var title=String((root.querySelector('#mgTitle')||{}).value||'').trim().slice(0,80);
        var chEl=root.querySelector('#mgChannel');
        var o={};
        if(title) o.title=title;
        if(chEl) o.channel=String(chEl.value||'').trim().slice(0,60);
        if(!state.settings.shelfOverrides) state.settings.shelfOverrides={};
        if(o.title || o.channel) state.settings.shelfOverrides[key]=o;
        else delete state.settings.shelfOverrides[key];
        shelfTouch(); scheduleSave(); Cloud.pushProfile();
        closeSheet(true); renderShelf();
        openItemSheet(key);
        toast('이름을 저장했어요');
        return;
      }
      var rs=e.target.closest('[data-resetedit]');
      if(rs){
        e.preventDefault();
        if(state.settings.shelfOverrides) delete state.settings.shelfOverrides[rs.getAttribute('data-resetedit')];
        shelfTouch(); scheduleSave(); Cloud.pushProfile();
        closeSheet(true); renderShelf();
        openItemSheet(key);
        toast('원래 이름으로 되돌렸어요');
        return;
      }
    });
  }, 'edit');
}
/* ── #69 숨김을 없애고 ‘삭제’로 — 목록에서 바로 지운다 (다이어리 기록·사진은 그대로) ── */
function shelfRemovedList(){
  if(!Array.isArray(state.settings.shelfRemoved)) state.settings.shelfRemoved=strList(state.settings.shelfRemoved, 3000);
  return state.settings.shelfRemoved;
}
function shelfRemoveKeys(keys){
  if(!Array.isArray(keys) || !keys.length) return;
  var list=shelfRemovedList();
  keys.forEach(function(k){ k=String(k||''); if(k && list.indexOf(k)<0) list.push(k); });
}
function shelfRemoveItem(it){
  if(!it) return;
  if(it.real && it.bookId){
    shelfDelete(it.bookId);
    /* 같은 제목 표지가 본문에 남아 자동 카드로 되살아나지 않게 */
    if(it.title) shelfRemoveKeys(['c:'+normKey(it.title)]);
    return;
  }
  if(it.group){
    state.settings.shelfGroups=(state.settings.shelfGroups||[]).filter(function(g){ return 'g:'+g.id!==it.key; });
    return;
  }
  if(it.channelGroup && it.members && it.members.length){ shelfRemoveKeys(it.members); return; }
  shelfRemoveKeys([it.key]);
}
function shelfDeleteItems(items){
  var list=(items||[]).filter(Boolean);
  if(!list.length) return 0;
  list.forEach(shelfRemoveItem);
  shelfTouch(); scheduleSave(); Cloud.pushProfile();
  if(shelfSelectMode){ shelfSel={}; shelfSelectMode=false; document.body.classList.remove('shelf-sel','sel-mode'); }
  renderShelf();
  return list.length;
}
function shelfDeleteOne(it, after){
  if(!it) return;
  var msg='‘'+it.title+'’을(를) 책장에서 지울까요?\n\n다이어리 기록과 사진은 그대로 남아요.';
  if(it.channelGroup) msg='‘'+it.title+'’ 채널의 영상 '+(it.members||[]).length+'편을 책장에서 지울까요?\n\n다이어리 기록과 사진은 그대로 남아요.';
  else if(it.group) msg='‘'+it.title+'’ 합친 카드를 지울까요?\n\n합쳐 두었던 항목이 원래대로 따로 보여요. 다이어리 기록은 그대로예요.';
  if(!window.confirm(msg)) return;
  shelfDeleteItems([it]);
  if(after) after();
  toast(it.group? '합친 카드를 지웠어요' : ('‘'+it.title+'’을(를) 책장에서 지웠어요'), 2600);
}
/* ── 다중 선택 → 하나로 합치기 ── */
function openMergeSheet(){
  var keys=selKeys();
  if(keys.length<2){ toast('두 개 이상 골라 주세요'); return; }
  var kind=(shelfTab==='video')? 'video':'book';
  var list=shelfView(kind, {includeRemoved:true}).filter(function(it){ return shelfSel[it.key]; });
  if(list.length<2){ toast('다시 골라 주세요'); return; }
  var defName=list[0].title;
  var covers=list.filter(function(it){ return (it.photo && PhotoCache.has(it.photo)) || it.coverUrl; });
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>🔗 하나로 합치기</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<p class="hint">고른 '+list.length+'개를 한 카드로 묶어요. 날짜와 횟수는 합쳐지고, 다이어리 원문은 그대로 남아요.</p>'
      +'<div class="field" style="margin-top:10px"><label>대표 이름</label>'
        +'<input class="inp" id="mgName" maxlength="80" value="'+esc(defName)+'" placeholder="예: 캐리비안의 해적 시리즈"></div>'
      +(covers.length? '<div style="margin-top:11px"><div class="bk-lab" style="font-size:11.5px;font-weight:800;color:var(--muted);margin-bottom:6px">대표 그림 고르기</div>'
        +'<div class="mg-covers">'+covers.map(function(it,i){
          var u=(it.photo && PhotoCache.has(it.photo))? photoUrl(it.photo) : it.coverUrl;
          return '<button class="mg-cv'+(i===0?' on':'')+'" type="button" data-mgcov="'+esc(it.key)+'">'
            +'<img src="'+esc(u||'')+'" alt="'+esc(it.title)+'" referrerpolicy="no-referrer"></button>';
        }).join('')+'</div></div>' : '')
      +'<div class="bk-lab" style="font-size:11.5px;font-weight:800;color:var(--muted);margin:12px 0 6px">합칠 항목</div>'
      +'<div>'+list.map(function(it){
          return '<div class="cat-row"><div class="cm"><b style="font-size:13px;font-weight:800">'+esc(it.title)+'</b>'
            +'<span style="font-size:11px;color:var(--muted)">'+esc((it.dates||[]).length? fmtMD(it.last)+' · '+(Number(it.count)||0)+'회' : '날짜 없음')+'</span></div></div>';
        }).join('')+'</div>'
      +'<button class="btn-line teal" type="button" id="mgGo" style="margin-top:11px">🔗 합치기 ('+list.length+'개)</button>'
    +'</div>';
  openSheet(html, function(root){
    var chosen=(covers[0] && covers[0].key) || '';
    root.addEventListener('click', function(e){
      var cv=e.target.closest('[data-mgcov]');
      if(cv){
        e.preventDefault();
        Array.prototype.forEach.call(root.querySelectorAll('.mg-cv'), function(x){ x.classList.remove('on'); });
        cv.classList.add('on');
        chosen=cv.getAttribute('data-mgcov');
        return;
      }
      if(e.target.closest('#mgGo')){
        e.preventDefault();
        var name=String((root.querySelector('#mgName')||{}).value||'').trim().slice(0,80) || defName;
        var newKeys=[], drop={};
        list.forEach(function(it){
          if(it.group){
            drop[it.groupId]=1;
            (it.members||[]).forEach(function(k){ if(newKeys.indexOf(k)<0) newKeys.push(k); });
          } else if(newKeys.indexOf(it.key)<0) newKeys.push(it.key);
        });
        var coverItem=null;
        list.forEach(function(it){ if(it.key===chosen) coverItem=it; });
        var cover='';
        if(coverItem){
          cover=(coverItem.photo && PhotoCache.has(coverItem.photo))? coverItem.photo : (coverItem.coverUrl||'');
        }
        var groups=(state.settings.shelfGroups||[]).filter(function(g){ return !drop[g.id]; });
        groups.forEach(function(g){ g.keys=(g.keys||[]).filter(function(k){ return newKeys.indexOf(k)<0; }); });
        groups=groups.filter(function(g){ return g.keys && g.keys.length; });
        groups.push({ id:'sg'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),
          kind:kind, name:name, cover:cover, keys:newKeys, at:Date.now() });
        state.settings.shelfGroups=groups;
        shelfSel={}; shelfSelectMode=false;
        document.body.classList.remove('shelf-sel','sel-mode');
        shelfTouch(); scheduleSave(); Cloud.pushProfile();
        closeSheet(true); renderShelf();
        toast('‘'+name+'’ 하나로 합쳤어요', 2800);
        return;
      }
    });
  }, 'merge');
}
/* ── 📌 위시리스트 (읽고 싶은 책 · 보고 싶은 영상) ── */
var wishFold='', wishSel={}, wishSelectMode=false;
function wishAll(){ return (state.settings.wishlist||[]); }
function wishById(id){ var l=wishAll(); for(var i=0;i<l.length;i++){ if(l[i].id===id) return l[i]; } return null; }
function wishTouch(){ if(state.settings) state.settings.wishAt=Date.now(); }
function wishFolders(){
  var seen={}, out=[];
  wishAll().forEach(function(it){ var f=it.folder||''; if(f && !seen[f]){ seen[f]=1; out.push(f); } });
  var rec=WISH_FOLDERS.filter(function(f){ return seen[f]; });
  var rest=out.filter(function(f){ return WISH_FOLDERS.indexOf(f)<0; }).sort(function(a,b){ return a.localeCompare(b,'ko'); });
  return rec.concat(rest);
}
function wishCounts(){ var c={}; wishAll().forEach(function(it){ var f=it.folder||''; c[f]=(c[f]||0)+1; }); return c; }
function wishSelectedIds(){ return Object.keys(wishSel).filter(function(k){ return wishSel[k]; }); }
function wishRemove(ids){
  if(!Array.isArray(ids) || !ids.length) return 0;
  var drop={}; ids.forEach(function(id){ drop[id]=1; });
  var before=wishAll().length;
  state.settings.wishlist=wishAll().filter(function(it){ return !drop[it.id]; });
  var n=before-state.settings.wishlist.length;
  if(n){ wishTouch(); scheduleSave(); Cloud.pushProfile(); }
  wishSel={}; wishSelectMode=false;
  document.body.classList.remove('wish-sel');
  return n;
}
function wishMoveTo(ids, folder){
  var set={}; (ids||[]).forEach(function(id){ set[id]=1; });
  var n=0;
  wishAll().forEach(function(it){ if(set[it.id]){ it.folder=String(folder||'').slice(0,30); n++; } });
  if(n){ wishTouch(); scheduleSave(); Cloud.pushProfile(); }
  wishSel={}; wishSelectMode=false;
  document.body.classList.remove('wish-sel');
  return n;
}
function wishComplete(id){
  var it=wishById(id);
  if(!it) return;
  if(it.type==='book'){
    var b=shelfAddItem({title:it.title, author:it.channel, cover:it.coverUrl}, todayStr());
    wishRemove([id]);
    closeSheet(true); histReplaceNav(); renderShelf();
    toast('📚 ‘'+it.title+'’ 책장에 담았어요 · 오늘 읽은 날로 기록'+((b&&bookCount(b)>1)? ' ('+bookCount(b)+'회)':''), 3400);
  } else {
    wishRemove([id]);
    closeSheet(true); histReplaceNav(); renderShelf();
    toast('✅ ‘'+it.title+'’ 다 본 것으로 하고 위시리스트에서 뺐어요', 3200);
  }
}
function wishCardHTML(it){
  var badge=(it.type==='youtube')? '▶️' : ((it.type==='video')? '🎬' : '📕');
  var img=it.coverUrl? '<img src="'+esc(it.coverUrl)+'" alt="'+esc(it.title)+'" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '';
  var sub=it.channel || (it.type==='book'? '책' : (it.type==='youtube'? '유튜브' : '영상'));
  return '<div class="wish-card'+(wishSel[it.id]?' sel':'')+'" data-wcard="'+esc(it.id)+'">'
    +'<button class="bk-card-main" type="button" data-wopen="'+esc(it.id)+'" aria-label="'+esc(it.title+' 자세히 보기')+'">'
      +'<span class="wish-cv"><span class="bk-ph" aria-hidden="true">'+badge+'</span>'+img
        +(it.coverUrl? '<span class="wish-k" aria-hidden="true">'+badge+'</span>':'')
        +(wishSelectMode? '<span class="selmark" aria-hidden="true">✓</span>':'')+'</span>'
    +'</button>'
    +'<div class="wish-row">'
      +'<button class="wish-tb" type="button" data-wopen="'+esc(it.id)+'" aria-label="'+esc(it.title+' 자세히 보기')+'">'
        +'<span class="wish-tt">'+esc(it.title)+'</span>'
        +'<span class="wish-fd">'+esc(it.folder||'폴더 없음')+'</span>'
        +'<span class="wish-ch">'+esc(sub)+'</span>'
      +'</button>'
      +(safeHttpUrl(it.url)? '<a class="wish-go2" href="'+esc(safeHttpUrl(it.url))+'" target="_blank" rel="noopener noreferrer" data-wlink="1" title="링크 열기" aria-label="'+esc(it.title+' 링크 열기')+'">▶️</a>':'')
    +'</div>'
  +'</div>';
}
function renderShelfWish(type){
  var body=$('wishBody');
  if(!body) return;
  type=/^(book|video|youtube)$/.test(type||'')? type : (wishTypeOfSub()||'book');
  var kindName = type==='book'? '책' : (type==='youtube'? '유튜브' : '영화·시리즈');
  var all=wishAll().filter(function(it){ return it.type===type; });
  var counts={};
  all.forEach(function(it){ var f=it.folder||''; counts[f]=(counts[f]||0)+1; });
  if(wishFold && wishFold!=='__none' && !counts[wishFold]) wishFold='';
  var q=shelfQueryText();
  var list=all.filter(function(it){
    if(wishFold==='__none'){ if(it.folder) return false; }
    else if(wishFold && (it.folder||'')!==wishFold) return false;
    if(q){
      var hay=(it.title+' '+(it.channel||'')+' '+(it.folder||'')+' '+(it.note||'')).toLowerCase();
      if(hay.indexOf(q)<0) return false;
    }
    return true;
  });
  list=list.slice().sort(function(a,b){ return (Number(b.createdAt)||0)-(Number(a.createdAt)||0); });
  var sum=$('shelfSum');
  if(sum){
    sum.innerHTML='<b>📌 '+all.length+(type==='book'?'권':'편')+'</b><span>찜한 '+kindName+(list.length!==all.length? ' · 보기 '+list.length:'')+'</span>';
  }
  /* 폴더 칩 — 작고 총총하게 */
  var folds=$('wishFolds');
  if(folds){
    if(all.length){
      var chips=[{f:'',label:'전체',n:all.length}];
      wishFolders().forEach(function(f){ if(counts[f]) chips.push({f:f,label:f,n:counts[f]}); });
      if(counts['']) chips.push({f:'__none',label:'폴더 없음',n:counts['']});
      folds.innerHTML=chips.map(function(c){
        var on=(wishFold===(c.f||''));
        return '<button class="lchip'+(on?' on':'')+'" type="button" data-wfold="'+esc(c.f)+'" aria-pressed="'+(on?'true':'false')+'">'+esc(c.label)+' <b style="font-weight:900;opacity:.6">'+c.n+'</b></button>';
      }).join('');
      folds.hidden=false;
    } else { folds.innerHTML=''; folds.hidden=false; }
  }
  var h='';
  if(!all.length){
    h+='<div class="card wish-empty"><b>아직 찜한 '+(type==='book'? '책':'영상')+'이 없어요</b>‘＋ 찜하기’로 '+kindName+'을 모으거나, <b>⬆️ JSON</b>으로 미리 만든 목록을 한 번에 담을 수 있어요.</div>';
  } else if(!list.length){
    h+='<div class="card wish-empty"><b>'+(q? '‘'+esc(shelfQuery)+'’로 찾은 게 없어요':'이 폴더에는 아직 없어요')+'</b>위의 <b>전체</b>를 눌러 보세요.</div>';
  } else {
    h+='<div class="wish-grid">'+list.map(wishCardHTML).join('')+'</div>';
  }
  if(wishSelectMode){
    var n=wishSelectedIds().length;
    h+='<div class="sel-bar" id="wishSelBar">'
      +'<button class="del" type="button" data-wishact="del"'+(n?'':' disabled')+'>🗑️ 삭제 ('+n+'개)</button>'
      +'<button class="move" type="button" data-wishact="move"'+(n?'':' disabled')+'>📁 폴더 ('+n+'개)</button>'
      +'<button class="x" type="button" data-wishact="cancel" aria-label="선택 취소">✕</button>'
    +'</div>';
    document.body.classList.add('wish-sel');
  } else document.body.classList.remove('wish-sel');
  var bar=$('shelfSelBar'); if(bar) bar.hidden=true;
  body.innerHTML=h;
  syncWishTools();
}
function wishFieldHTML(d){
  var type=d.type||'book';
  var typeChips=[['book','📕 책'],['video','🎬 영상'],['youtube','▶️ 유튜브']].map(function(t){
    return '<button class="lchip'+(type===t[0]?' on':'')+'" type="button" data-wtype="'+t[0]+'" aria-pressed="'+(type===t[0]?'true':'false')+'">'+t[1]+'</button>';
  }).join('');
  var foldChips=WISH_FOLDERS.map(function(f){
    return '<button class="lchip'+(d.folder===f?' on':'')+'" type="button" data-wpickfold="'+esc(f)+'">'+esc(f)+'</button>';
  }).join('');
  return '<div class="field"><label>종류</label><div class="shelf-lang" id="wTypeChips" style="margin-top:0">'+typeChips+'</div></div>'
    +'<div class="field"><label>제목</label><input class="inp" id="wTitle" maxlength="120" value="'+esc(d.title||'')+'" placeholder="예: Wings of Fire 1"></div>'
    +'<div class="field"><label>채널 · 저자 (선택)</label><input class="inp" id="wChannel" maxlength="60" value="'+esc(d.channel||'')+'" placeholder="예: Scholastic / 유튜브 채널 이름"></div>'
    +'<div class="field"><label>폴더</label><input class="inp" id="wFolder" maxlength="30" value="'+esc(d.folder||'')+'" placeholder="폴더 이름 (비워도 돼요)">'
      +'<div class="shelf-lang" id="wFoldChips" style="margin-top:2px">'+foldChips+'</div></div>'
    +'<div class="field"><label>링크 (유튜브·인터넷 주소)</label><input class="inp" id="wUrl" inputmode="url" maxlength="1000" value="'+esc(d.url||'')+'" placeholder="https://…"></div>'
    +'<div class="field"><label>표지 그림 (선택)</label>'
      +'<div class="wcv-head"><input class="inp" id="wCover" inputmode="url" maxlength="1000" value="'+esc(d.coverUrl||'')+'" placeholder="https://… (비워도 돼요)">'
        +'<button class="btn-line" type="button" data-wcvopen>🔍 찾기</button></div>'
      +'<div class="wcv-prev" id="wCoverPrevBox"'+(d.coverUrl?'':' hidden')+'><img id="wCoverPrev" src="'+esc(d.coverUrl||'')+'" alt="표지 미리보기" referrerpolicy="no-referrer" onerror="this.parentNode.hidden=true"></div>'
      +'<div id="wCvWrap" hidden>'+wishCvBlockHTML()+'</div>'
    +'</div>'
    +'<div class="field"><label>메모 (선택)</label><textarea class="inp" id="wNote" rows="3" maxlength="600" style="height:auto;padding:9px 11px;line-height:1.5">'+esc(d.note||'')+'</textarea></div>';
}
/* ── 위시리스트 표지·포스터 검색 (알라딘 book-search · 위키/TVMaze 포스터) ── */
function wishCvBlockHTML(){
  return '<div class="wcv" data-wcv>'
    +'<div class="sub-tabs wcv-tabs">'
      +'<button class="sub-tab on" type="button" data-wcvm="book">📚 책 표지</button>'
      +'<button class="sub-tab" type="button" data-wcvm="movie">🎬 영화 포스터</button>'
    +'</div>'
    +'<div class="bk-form" style="margin-top:0">'
      +'<input class="inp" data-wcvq type="search" maxlength="60" placeholder="책 제목·저자" autocomplete="off" enterkeyhint="search">'
      +'<button class="btn-line teal" type="button" data-wcvgo>검색</button>'
    +'</div>'
    +'<div class="wcv-res" data-wcvres><p class="bk-hint" style="margin:0">찾은 표지·포스터를 누르면 그림 주소가 채워져요.</p></div>'
  +'</div>';
}
async function searchWishCovers(mode, q){
  var items=[];
  if(mode==='movie'){ try{ items=await searchMovies(q); }catch(e){} return items; }
  try{ items=await searchAladinBooks(q); }catch(e){}
  if(!items.length && Date.now()>=bookGoogleUntil){ try{ items=await searchGoogleBooks(q); }catch(e){} }
  if(!items.length || !items.some(function(it){ return !!it.cover; })){
    try{
      var alt=await searchOpenLibrary(q);
      var have={}; items.forEach(function(it){ have[normKey(it.title)]=1; });
      alt.forEach(function(it){ if(!have[normKey(it.title)]){ items.push(it); have[normKey(it.title)]=1; } });
    }catch(e){}
  }
  return items;
}
function bindWishCv(root, onPick, initMode){
  var box=root? root.querySelector('[data-wcv]') : null;
  if(!box) return;
  var mode=(initMode==='movie')? 'movie':'book', busy=false, items=[];
  var res=box.querySelector('[data-wcvres]');
  var qi=box.querySelector('[data-wcvq]');
  function setMode(m){
    mode=(m==='movie')? 'movie':'book';
    Array.prototype.forEach.call(box.querySelectorAll('[data-wcvm]'), function(b){
      var on=(b.getAttribute('data-wcvm')===mode);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on? 'true':'false');
    });
    if(qi) qi.setAttribute('placeholder', mode==='movie'? '영화·시리즈 제목':'책 제목·저자');
    items=[];
    if(res) res.innerHTML='<p class="bk-hint" style="margin:0">'+(mode==='movie'? '영화·시리즈 포스터를 찾아요. 예) 주토피아':'책 표지를 찾아요. 예) 마당을 나온 암탉')+'</p>';
  }
  async function run(){
    var q=qi? String(qi.value||'').replace(/\s+/g,' ').trim() : '';
    if(!q){ if(qi) qi.focus(); return; }
    if(busy) return;
    busy=true;
    if(res) res.innerHTML='<div class="bk-state"><span class="spin">◌</span> ‘'+esc(q)+'’ 찾는 중…</div>';
    var list=[];
    try{ list=await searchWishCovers(mode, q); }catch(e){}
    busy=false;
    if(!root.isConnected || !box.isConnected) return;
    items=sortBooks(list||[]);
    if(!items.length){
      if(res) res.innerHTML='<div class="bk-state idle"><b>찾은 '+(mode==='movie'? '포스터':'표지')+'가 없어요</b>제목을 짧게 줄여 다시 찾아보세요.</div>';
      return;
    }
    if(res) res.innerHTML='<div class="bk-grid">'+items.map(coverItemHTML).join('')+'</div>';
  }
  box.addEventListener('click', function(e){
    var tb=e.target.closest('[data-wcvm]');
    if(tb){ e.preventDefault(); setMode(tb.getAttribute('data-wcvm')); return; }
    if(e.target.closest('[data-wcvgo]')){ e.preventDefault(); run(); return; }
    var it=e.target.closest('[data-ci]');
    if(it){
      e.preventDefault();
      var pick=items[parseInt(it.getAttribute('data-ci'),10)||0];
      if(pick && pick.cover && onPick) onPick(pick);
      return;
    }
  });
  if(qi) qi.addEventListener('keydown', function(e){
    if(e.key==='Enter'){ e.preventDefault(); run(); }
  });
  setMode(mode);
}
/* 찜한 책·영화 표지 바로 찾기 — 누르면 지금 폼의 표지 주소만 바꾼다 */
function wishCvToggle(root, btn){
  var wrap=root.querySelector('#wCvWrap');
  if(!wrap) return;
  var open=!wrap.hidden;
  wrap.hidden=open;
  if(btn) btn.classList.toggle('on', !open);
  if(!open && !wrap.getAttribute('data-bound')){
    wrap.setAttribute('data-bound','1');
    var tyEl=root.querySelector('[data-wtype].on');
    var ty=tyEl? tyEl.getAttribute('data-wtype') : '';
    bindWishCv(wrap, function(pick){
      var ci=root.querySelector('#wCover');
      if(ci) ci.value=pick.cover||'';
      var ti=root.querySelector('#wTitle');
      if(ti && !String(ti.value||'').trim() && pick.title) ti.value=pick.title;
      var ch=root.querySelector('#wChannel');
      if(ch && !String(ch.value||'').trim()){
        var who=(pick.authors&&pick.authors[0])||pick.author||pick.channel||'';
        if(who) ch.value=String(who).slice(0,60);
      }
      var box=root.querySelector('#wCoverPrevBox');
      var img=root.querySelector('#wCoverPrev');
      if(img){ img.src=pick.cover; if(box) box.hidden=false; }
    }, ty==='video'? 'movie':'book');
  }
}
function openWishEditor(id, defType){
  var src=id? wishById(id) : null;
  var dt=/^(book|video|youtube)$/.test(defType||'')? defType : (wishTypeOfSub()||'book');
  var d=src? {id:src.id, type:src.type, title:src.title, channel:src.channel, folder:src.folder, url:src.url, note:src.note, coverUrl:src.coverUrl, createdAt:src.createdAt}
           : {id:'', type:dt, title:'', channel:'', folder:(wishFold && wishFold!=='__none')? wishFold:'', url:'', note:'', coverUrl:'', createdAt:0};
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>'+(src? '✏️ 찜 수정':'📌 찜하기')+'</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'+wishFieldHTML(d)
      +'<div class="two-btns" style="margin-top:4px">'
        +'<button class="btn-line teal" type="button" data-wsave>저장</button>'
        +'<button class="btn-line" type="button" data-close>취소</button>'
      +'</div>'
      +'<p class="hint" style="margin-top:9px">링크는 https:// · http:// 주소만 열 수 있어요.</p>'
    +'</div>';
  openSheet(html, function(root){
    var cur={type:d.type, folder:d.folder};
    root.addEventListener('click', function(e){
      var cvb=e.target.closest('[data-wcvopen]');
      if(cvb){ e.preventDefault(); wishCvToggle(root, cvb); return; }
      var ty=e.target.closest('[data-wtype]');
      if(ty){
        e.preventDefault();
        cur.type=ty.getAttribute('data-wtype');
        Array.prototype.forEach.call(root.querySelectorAll('[data-wtype]'), function(x){
          var on=x.getAttribute('data-wtype')===cur.type;
          x.classList.toggle('on', on); x.setAttribute('aria-pressed', on? 'true':'false');
        });
        return;
      }
      var pf=e.target.closest('[data-wpickfold]');
      if(pf){
        e.preventDefault();
        var f=pf.getAttribute('data-wpickfold');
        var inp=root.querySelector('#wFolder');
        cur.folder=(cur.folder===f)? '' : f;
        if(inp) inp.value=cur.folder;
        Array.prototype.forEach.call(root.querySelectorAll('[data-wpickfold]'), function(x){
          x.classList.toggle('on', x.getAttribute('data-wpickfold')===cur.folder);
        });
        return;
      }
      if(e.target.closest('[data-wsave]')){
        e.preventDefault();
        var title=String((root.querySelector('#wTitle')||{}).value||'').replace(/\s+/g,' ').trim();
        if(!title){ toast('제목을 넣어 주세요'); return; }
        var uRaw=String((root.querySelector('#wUrl')||{}).value||'').trim();
        var cRaw=String((root.querySelector('#wCover')||{}).value||'').trim();
        if(uRaw && !safeHttpUrl(uRaw)){ toast('링크는 http:// 또는 https:// 주소만 넣을 수 있어요', 3000); return; }
        if(cRaw && !safeHttpUrl(cRaw)){ toast('표지 주소는 http:// 또는 https:// 주소만 넣을 수 있어요', 3000); return; }
        var it=normWishItem({
          id: d.id || undefined, type: cur.type, title: title,
          channel: (root.querySelector('#wChannel')||{}).value||'',
          folder: (root.querySelector('#wFolder')||{}).value||'',
          url: uRaw, coverUrl: cRaw,
          note: (root.querySelector('#wNote')||{}).value||'',
          createdAt: d.createdAt||Date.now()
        });
        if(!it){ toast('저장하지 못했어요'); return; }
        if(!it.createdAt) it.createdAt=Date.now();
        var list=wishAll().slice();
        var idx=-1; for(var i=0;i<list.length;i++){ if(list[i].id===it.id) idx=i; }
        if(idx>=0) list[idx]=it; else list.unshift(it);
        state.settings.wishlist=normWishlist(list);
        wishTouch(); scheduleSave(); Cloud.pushProfile();
        closeSheet(true); renderShelf();
        toast(idx>=0? '찜을 고쳤어요' : '📌 ‘'+it.title+'’ 찜했어요');
        return;
      }
    });
  }, 'wish-edit');
}
function openWishSheet(id){
  var it=wishById(id);
  if(!it){ toast('항목을 찾지 못했어요'); return; }
  var badge=(it.type==='youtube')? '▶️ 유튜브' : ((it.type==='video')? '🎬 영상':'📕 책');
  var cov=it.coverUrl? '<img src="'+esc(it.coverUrl)+'" alt="'+esc(it.title)+'" referrerpolicy="no-referrer" onerror="this.remove()">' : '';
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>📌 찜한 '+badge.replace(/^\S+\s/,'')+'</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<div class="bk-sh">'
        +'<span class="bk-sh-cv'+(it.type==='youtube'? ' yt':'')+'">'+cov+'<span class="bk-ph" aria-hidden="true">'+(it.type==='youtube'? '▶️':(it.type==='video'? '🎬':'📕'))+'</span></span>'
        +'<div class="bk-sh-t"><b>'+esc(it.title)+'</b>'
          +'<span>'+esc(badge)+(it.channel? ' · '+esc(it.channel):'')+'</span>'
          +'<span>'+esc(it.folder||'폴더 없음')+(it.createdAt? ' · '+esc(fmtMD(ymd(new Date(it.createdAt))))+' 찜':'')+'</span>'
        +'</div>'
      +'</div>'
      +(safeHttpUrl(it.url)? '<a class="btn-line teal" href="'+esc(safeHttpUrl(it.url))+'" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;justify-content:center;text-decoration:none;margin-bottom:8px">▶️ 링크 열기</a>':'<p class="hint">저장된 링크가 없어요. ✏️ 수정에서 유튜브·인터넷 주소를 넣을 수 있어요.</p>')
      +(it.note? '<p class="memo-text" style="margin-top:9px">'+esc(it.note)+'</p>':'')
      +((it.type==='book'||it.type==='video')? '<button class="btn-line" type="button" data-wcvopen style="margin-top:9px">🔍 '+(it.type==='book'? '표지':'포스터')+' 찾기</button><div id="wCvWrap" hidden>'+wishCvBlockHTML()+'</div>' : '')
    +'</div>'
    +'<div class="two-btns" style="margin-bottom:8px">'
      +'<button class="btn-line" type="button" data-wedit="'+esc(it.id)+'">✏️ 수정</button>'
      +'<button class="btn-line" type="button" data-wmove1="'+esc(it.id)+'">📁 폴더 옮기기</button>'
    +'</div>'
    +'<button class="btn-line teal" type="button" data-wdone="'+esc(it.id)+'" style="margin-bottom:8px">'+(it.type==='book'? '✅ 읽었어요 · 책장에 담기':'✅ 다 봤어요 · 목록에서 빼기')+'</button>'
    +'<div class="two-btns">'
      +'<button class="btn-line danger" type="button" data-wdel1="'+esc(it.id)+'">🗑️ 삭제</button>'
      +'<button class="btn-line" type="button" data-close>닫기</button>'
    +'</div>';
  openSheet(html, function(root){
    root.addEventListener('click', function(e){
      var cvb=e.target.closest('[data-wcvopen]');
      if(cvb){
        e.preventDefault();
        var wrap=root.querySelector('#wCvWrap');
        if(!wrap) return;
        var opened=!wrap.hidden;
        wrap.hidden=opened;
        cvb.classList.toggle('on', !opened);
        if(!opened && !wrap.getAttribute('data-bound')){
          wrap.setAttribute('data-bound','1');
          bindWishCv(wrap, function(pick){
            var t=wishById(it.id);
            if(!t || !pick.cover) return;
            t.coverUrl=pick.cover; wishTouch(); scheduleSave(); Cloud.pushProfile();
            openWishSheet(it.id);
            toast('표지를 바꿨어요');
          }, it.type==='video'? 'movie':'book');
        }
        return;
      }
      if(e.target.closest('[data-wedit]')){ e.preventDefault(); openWishEditor(it.id); return; }
      if(e.target.closest('[data-wmove1]')){ e.preventDefault(); openWishMove([it.id], it.folder||''); return; }
      if(e.target.closest('[data-wdone]')){ e.preventDefault(); wishComplete(it.id); return; }
      if(e.target.closest('[data-wdel1]')){
        e.preventDefault();
        if(!window.confirm('‘'+it.title+'’을(를) 위시리스트에서 지울까요?')) return;
        wishRemove([it.id]);
        closeSheet(true); histReplaceNav(); renderShelf();
        toast('위시리스트에서 지웠어요');
        return;
      }
    });
  }, 'wish-item');
}
/* 폴더 옮기기 — 고른 항목들을 한 폴더로 */
function openWishMove(ids, curFolder){
  ids=ids||wishSelectedIds();
  if(!ids.length){ toast('옮길 항목을 먼저 골라 주세요'); return; }
  var chips=[{f:'',label:'폴더 없음'}].concat(wishFolders().map(function(f){ return {f:f,label:f}; }));
  WISH_FOLDERS.forEach(function(f){ if(!chips.some(function(c){ return c.f===f; })) chips.push({f:f,label:f}); });
  var start=(curFolder!==undefined)? String(curFolder||'') : ((wishFold==='__none')? '' : wishFold);
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>📁 폴더 옮기기 ('+ids.length+'개)</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<p class="hint">고른 항목을 한 폴더로 모아요.</p>'
      +'<div class="shelf-lang" id="wMoveChips" style="margin-top:8px">'+chips.map(function(c){
          var on=(start===(c.f||''));
          return '<button class="lchip'+(on?' on':'')+'" type="button" data-wmovefold="'+esc(c.f)+'">'+esc(c.label)+'</button>';
        }).join('')+'</div>'
      +'<div class="field" style="margin-top:10px"><label>새 폴더 이름</label><input class="inp" id="wMoveNew" maxlength="30" placeholder="예: 초4+ 추천"></div>'
      +'<button class="btn-line teal" type="button" data-wmovego style="margin-top:4px">옮기기</button>'
    +'</div>';
  openSheet(html, function(root){
    var cur=start;
    root.addEventListener('click', function(e){
      var f=e.target.closest('[data-wmovefold]');
      if(f){
        e.preventDefault();
        cur=f.getAttribute('data-wmovefold')||'';
        var inp=root.querySelector('#wMoveNew'); if(inp) inp.value='';
        Array.prototype.forEach.call(root.querySelectorAll('[data-wmovefold]'), function(x){
          x.classList.toggle('on', (x.getAttribute('data-wmovefold')||'')===cur);
        });
        return;
      }
      if(e.target.closest('[data-wmovego]')){
        e.preventDefault();
        var nw=String((root.querySelector('#wMoveNew')||{}).value||'').replace(/\s+/g,' ').trim();
        var folder=nw? nw.slice(0,30) : cur;
        var n=wishMoveTo(ids, folder);
        wishFold=folder||'';
        closeSheet(true); renderShelf();
        toast(n+'개를 '+(folder? '‘'+folder+'’ 폴더로':'폴더 없이')+' 옮겼어요', 2800);
        return;
      }
    });
  }, 'wish-move');
}
/* 파일에서 온 위시리스트 — 기존 항목은 그대로 두고 새 항목만 더한다 */
function wishMergeCount(list){
  var have={}, titles={}, add=0;
  wishAll().forEach(function(it){ have[it.id]=1; titles[normKey(it.title)]=1; });
  normWishlist(list).forEach(function(it){
    if(have[it.id] || titles[normKey(it.title)]) return;
    add++;
  });
  return add;
}
function wishMergeAdd(list){
  var cur=wishAll().slice(), have={}, titles={}, add=0;
  cur.forEach(function(it){ have[it.id]=1; titles[normKey(it.title)]=1; });
  normWishlist(list).forEach(function(it){
    if(have[it.id] || titles[normKey(it.title)]) return;
    if(!it.createdAt) it.createdAt=Date.now();
    cur.push(it); have[it.id]=1; titles[normKey(it.title)]=1; add++;
  });
  if(add){ state.settings.wishlist=normWishlist(cur); wishTouch(); }
  return add;
}
function importWishlistOnly(list){
  var items=normWishlist(list);
  if(!items.length){ toast('파일에서 찜할 항목을 찾지 못했어요'); return; }
  var add=wishMergeCount(items);
  if(!add){ toast('이미 다 담겨 있어요 ('+items.length+'개 확인)', 3000); return; }
  if(!window.confirm('위시리스트 '+items.length+'개 중 새 항목 '+add+'개를 더할까요?\n\n기존 기록과 찜해 둔 목록은 그대로 두고 새 항목만 더합니다.')) return;
  var n=wishMergeAdd(items);
  wishFold='';
  scheduleSave(); renderAll(); Cloud.pushProfile();
  toast('📌 위시리스트에 '+n+'개를 더했어요', 3200);
}

/* ── 📝 메모장 (날짜에 묶이지 않는 메모 + 사진) ── */
var memoDraft=null, memoOpenId='', memoFold='', memoDraftSel=null;
function memos(){ return (state.settings.memos||[]); }
function memoById(id){ var l=memos(); for(var i=0;i<l.length;i++){ if(l[i].id===id) return l[i]; } return null; }
function memoTouch(){ if(state.settings) state.settings.memoAt=Date.now(); }
/* #27·#29 표시 순서: 고정된 메모가 늘 맨 위, 그 안에서는 저장된 배열 순서를 그대로 쓴다 */
function memoOrderFix(){
  var l=memos().slice(), pin=[], rest=[];
  l.forEach(function(m){ (m.pinned? pin:rest).push(m); });
  var out=pin.concat(rest);
  var a=out.map(function(m){ return m.id; }).join('|');
  var b=l.map(function(m){ return m.id; }).join('|');
  if(a!==b && state.settings) state.settings.memos=out;
  return out;
}
function memoSetPinned(id, on){
  var list=memos().slice(), i=-1;
  for(var k=0;k<list.length;k++){ if(list[k].id===id) i=k; }
  if(i<0) return;
  var it=list.splice(i,1)[0];
  it.pinned=!!on;
  if(on) list.unshift(it);
  else { var at=0; while(at<list.length && list[at].pinned) at++; list.splice(at,0,it); }
  state.settings.memos=normMemos(list);
  memoTouch(); scheduleSave(); Cloud.pushProfile();
  renderMemo();
  toast(on? '📌 맨 위에 고정했어요' : '📌 고정을 풀었어요', 2000);
}
/* #27 순서 바꾸기 모드 */
var memoOrderMode=false;
function memoOrderEnter(){
  if(memoOrderMode) return;
  memoOrderMode=true;
  document.body.classList.add('memo-order');
  var bar=$('memoOrderBar'); if(bar) bar.hidden=false;
  renderMemo();
  toast('순서 바꾸기 · ▲▼로 옮기고 ✓ 순서 저장을 눌러 주세요', 3000);
}
function memoOrderExit(){
  if(!memoOrderMode) return;
  memoOrderMode=false;
  document.body.classList.remove('memo-order');
  var bar=$('memoOrderBar'); if(bar) bar.hidden=true;
  renderMemo();
}
function memoMove(id, dir){
  var list=memos().slice(), i=-1;
  for(var k=0;k<list.length;k++){ if(list[k].id===id) i=k; }
  if(i<0) return;
  var j=i+((dir==='down')? 1 : -1);
  if(j<0){ toast('맨 위예요'); return; }
  if(j>=list.length){ toast('맨 아래예요'); return; }
  if(!!list[j].pinned !== !!list[i].pinned){ toast('📌 고정된 메모는 고정된 것끼리만 옮길 수 있어요'); return; }
  var tmp=list[i]; list[i]=list[j]; list[j]=tmp;
  state.settings.memos=normMemos(list);
  memoTouch(); scheduleSave(); Cloud.pushProfile();
  var y=window.scrollY||0;
  renderMemo();
  window.scrollTo(0,y);
}
function memoFolders(){
  var seen={}, out=[];
  memos().forEach(function(m){ var f=String(m.folder||''); if(f && !seen[f]){ seen[f]=1; out.push(f); } });
  out.sort();
  return out;
}
/* ── 본문 토글: {{토글 제목}} … {{/토글}} · 붙여넣은 <details>도 같은 모양으로 바꿔 읽는다 ── */
var MEMO_DETAILS_RE=/<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi;
function memoToggleBlocks(src){
  var s=String(src||'').replace(MEMO_DETAILS_RE, function(_, t, inner){
    var tt=String(t||'').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
    return '{{토글 '+tt+'}}\n'+String(inner||'').trim()+'\n{{/토글}}';
  });
  var opens=(s.match(/\{\{\s*토글\s*[^}\n]*\}\}/g)||[]).length;
  var closes=(s.match(/\{\{\s*\/\s*토글\s*\}\}/g)||[]).length;
  while(closes<opens){ s+='\n{{/토글}}'; closes++; }
  return s;
}
function memoPlainHTML(s){
  /* #40 메모 본문도 색·굵게·밑줄 표시를 실제 서식으로 보여 준다 */
  /* #50 체크리스트도 같은 네모 상자로 · #104 작은 글씨·좁은 줄간격도 그대로 */
  /* #120 [box]…[/box] 는 네모칸으로 · #138 상자 경계에서 갈라진 표시는 먼저 복구 */
  var src=repairRichText(String(s==null? '':s));
  if(src.indexOf('[box')>=0){
    var bparts=bxSplitBoxes(src), hasBx=false;
    for(var bp0=0;bp0<bparts.length;bp0++){ if(bparts[bp0].t==='box'){ hasBx=true; break; } }
    if(hasBx){
      var bout='';
      for(var bp=0;bp<bparts.length;bp++){
        var bq=bparts[bp];
        if(bq.t!=='box'){ if(bq.v) bout+=memoPlainHTML(bq.v); continue; }
        var bin=String(bq.inner||'').replace(/^\n+/,'').replace(/\n+$/,'');
        bout+='<div class="co-b'+(bq.col? ' bx-'+bq.col:'')+'">'+(bin.trim()? memoPlainHTML(bin) : '<br>')+'</div>';
      }
      return bout;
    }
  }
  return s? '<div class="memo-p">'+cbRenderHTML(cbSkipWrap(s))+'</div>' : '';
}
/* ── 메모 본문 문법 (2026-11-24 개편) ──
   ① `> 제목` 한 줄이 접었다 펴는 토글의 제목, 그 아래 앞을 2칸 들인 줄들이 토글 내용
      · 기존 `>>> 11월부터…` 처럼 `>` 가 붙은 글은 토글로 보지 않는다(`> ` 뒤에 공백 1칸일 때만)
      · 예전 `{{토글 제목}} … {{/토글}}` 표기는 그대로 읽는다
   ② `[[사진2]]` = 그 자리에 메모 사진 2번째 장을 끼워 넣는다 */
function foldLineText(line){
  var s=String(line==null?'':line);
  if(s==='>') return '';
  if(s.slice(0,2)==='> ') return s.slice(2);
  return null;
}
/* 토글 내용 줄: 앞에 공백 2칸(또는 탭)을 들인 줄 */
function foldBodyText(line){
  var s=String(line==null?'':line);
  if(s.slice(0,2)==='  ') return s.slice(2);
  if(s.slice(0,1)==='\t') return s.slice(1);
  return null;
}
function legacyToggleToFold(src){
  var re=/\{\{\s*토글\s*([^}\n]*)\}\}([\s\S]*?)\{\{\s*\/\s*토글\s*\}\}/g;
  return String(src||'').replace(re, function(_, t, inner){
    var title=String(t||'').replace(/\s+/g,' ').trim()||'토글';
    var body=String(inner||'').replace(/^\n+/,'').replace(/\n+$/,'');
    var lines=body.split('\n').map(function(l){ return l.trim()? ('  '+l) : ''; });
    return ['> '+title].concat(lines).join('\n');
  });
}
function memoBlocks(src){
  var lines=String(src||'').split('\n'), blocks=[], buf=[], i=0;
  function flush(){ if(buf.length){ blocks.push({f:false, text:buf.join('\n')}); buf=[]; } }
  while(i<lines.length){
    var t=foldLineText(lines[i]);
    if(t===null){ buf.push(lines[i]); i++; continue; }
    flush();
    var body=[]; i++;
    while(i<lines.length){
      var b=foldBodyText(lines[i]);
      if(b!==null){ body.push(b); i++; continue; }
      if(!String(lines[i]).trim()){
        var j=i; while(j<lines.length && !String(lines[j]).trim()) j++;
        if(j<lines.length && foldBodyText(lines[j])!==null){ body.push(''); i++; continue; }
      }
      break;
    }
    blocks.push({f:true, title:t.trim()||'토글', body:body.join('\n')});
  }
  flush();
  return blocks;
}
function memoTextHTML(text, memo){
  var chunk=String(text==null?'':text);
  if(!chunk.trim()) return '';
  var photos=(memo && memo.photos)||[];
  var re=/\[\[\s*사진\s*(\d{1,2})\s*\]\]/g, out='', last=0, m;
  while((m=re.exec(chunk))!==null){
    var before=chunk.slice(last, m.index).replace(/^\n+/,'').replace(/\n+$/,'');
    if(before) out+=memoPlainHTML(before);
    var n=parseInt(m[1],10)||0, pid=photos[n-1];
    if(pid){
      out+='<button class="memo-fig" type="button" data-memophoto="'+esc(memo.id)+'" data-pid="'+esc(pid)+'" data-idx="'+(n-1)+'" aria-label="사진 '+(n-1+1)+' 크게 보기">'+photoImgHTML(pid,'메모 사진 '+n,'loading="lazy"')+'</button>';
    }
    last=m.index+m[0].length;
  }
  var tail=chunk.slice(last).replace(/^\n+/,'').replace(/\n+$/,'');
  if(tail) out+=memoPlainHTML(tail);
  return out;
}
function memoBodyHTML(text, memo, opt){
  var src=legacyToggleToFold(memoToggleBlocks(text));
  var m=memo||{id:'', photos:[]};
  var openT=(opt && opt.openTitles) || null;
  return memoBlocks(src).map(function(b){
    if(!b.f) return memoTextHTML(b.text, m);
    var op=false;
    if(openT && b.title){
      var tt=String(b.title);
      for(var i=0;i<openT.length;i++){ if(tt.indexOf(openT[i])>=0){ op=true; break; } }
    }
    return '<details class="memo-tg"'+(op?' open':'')+'><summary><span class="mtg-ic" aria-hidden="true">▸</span>'+esc(b.title)+'</summary>'
      +'<div class="memo-tg-b">'+(b.body.trim()? memoTextHTML(b.body, m) : '<div class="memo-p" style="color:var(--muted);font-size:12px">내용이 없어요</div>')+'</div></details>';
  }).join('');
}
function memoUsedPhotoIdx(m){
  var out=[];
  var re=/\[\[\s*사진\s*(\d{1,2})\s*\]\]/g, m2, src=String((m&&m.body)||'');
  while((m2=re.exec(src))!==null){ var n=parseInt(m2[1],10)||0; if(n && out.indexOf(n)<0) out.push(n); }
  return out;
}
function memoSummary(m){
  var t=stripFmt(String(m.body||''))
    .replace(/^\s*>\s?/gm,' ')
    .replace(/\{\{\s*\/?\s*토글[^}]*\}\}/g,' ')
    .replace(/\[\[\s*사진\s*\d{1,2}\s*\]\]/g,' ')
    .replace(/\s+/g,' ').trim();
  if(!t && (m.photos||[]).length) return '사진 '+(m.photos||[]).length+'장';
  return t.slice(0,90);
}
function renderMemo(){
  var list=memoOrderFix();
  var top=$('memoTop'), body=$('memoBody'), det=$('memoDetail');
  if(memoOpenId && !memoById(memoOpenId)) memoOpenId='';
  var cur=memoOpenId? memoById(memoOpenId) : null;
  var sum=$('memoSum');
  if(sum) sum.innerHTML='<b>📝 '+list.length+'개</b><span>'+(cur? '메모 읽는 중' : (list.length? '폴더·제목을 누르면 펼쳐져요' : '아직 메모가 없어요'))+'</span>';
  if(top) top.hidden=!!cur;
  var folds=$('memoFolds');
  if(body) body.hidden=!!cur;
  if(det) det.hidden=!cur;
  if(cur){
    if(folds) folds.hidden=true;
    if(det) det.innerHTML=memoDetailHTML(cur);
    return;
  }
  if(det) det.innerHTML='';
  /* 폴더 칩 */
  if(folds){
    var counts={};
    list.forEach(function(m){ var f=m.folder||''; counts[f]=(counts[f]||0)+1; });
    if(memoFold && memoFold!=='__none' && !counts[memoFold]) memoFold='';
    if(list.length){
      var chips=[{f:'',label:'전체',n:list.length}];
      memoFolders().forEach(function(f){ chips.push({f:f,label:f,n:counts[f]||0}); });
      if(counts['']) chips.push({f:'__none',label:'폴더 없음',n:counts['']});
      folds.innerHTML=chips.map(function(c){
        var on=(memoFold===(c.f||''));
        return '<button class="lchip'+(on?' on':'')+'" type="button" data-mefold="'+esc(c.f)+'" aria-pressed="'+(on?'true':'false')+'">'+esc(c.label)+' <b style="font-weight:900;opacity:.6">'+c.n+'</b></button>';
      }).join('');
      folds.hidden=false;
    } else folds.hidden=true;
  }
  if(!list.length){
    body.innerHTML='<div class="card memo-empty"><b>아직 메모가 없어요</b>‘＋ 새 메모’로 아이의 연도별 계획, 목표, 학원·교재 메모처럼 날짜와 상관없는 내용을 적어 두세요.</div>';
    return;
  }
  var shown=list.filter(function(m){
    if(memoFold==='__none') return !m.folder;
    if(memoFold) return (m.folder||'')===memoFold;
    return true;
  });
  if(!shown.length){
    body.innerHTML='<div class="card memo-empty"><b>이 폴더에는 메모가 없어요</b>위의 <b>전체</b>를 눌러 보세요.</div>';
    return;
  }
  body.innerHTML='<div class="memo-list">'+shown.map(memoCardHTML).join('')+'</div>';
}
function memoCardHTML(m){
  var sum=memoSummary(m);
  var ph=(m.photos||[]).length;
  var pin=!!m.pinned;
  var ctl = memoOrderMode
    ? '<span class="mi-ord">'
        +'<button type="button" data-memomove="up" data-id="'+esc(m.id)+'" aria-label="'+esc(m.title+' 위로 옮기기')+'">▲</button>'
        +'<button type="button" data-memomove="down" data-id="'+esc(m.id)+'" aria-label="'+esc(m.title+' 아래로 옮기기')+'">▼</button>'
      +'</span>'
    : '<button class="mi-pin'+(pin?' on':'')+'" type="button" data-memopin="'+esc(m.id)+'" aria-label="'+esc(m.title+(pin? ' 고정 해제':' 맨 위에 고정'))+'" aria-pressed="'+(pin?'true':'false')+'">📌</button>';
  return '<div class="memo-item'+(pin?' pinned':'')+'" data-memocard="'+esc(m.id)+'">'
    +'<button class="mi-main" type="button" data-memoopen="'+esc(m.id)+'">'
      +'<span class="mi-top">'
        +(pin? '<span class="mi-pin-on" aria-hidden="true">📌</span>':'')
        +(m.folder? '<span class="mi-fd">'+esc(m.folder)+'</span>' : '<span class="mi-fd none">폴더 없음</span>')
        +'<span class="mi-at">'+esc(m.updatedAt? fmtStamp(m.updatedAt):'')+'</span>'
      +'</span>'
      +'<b class="mi-t">'+esc(m.title)+'</b>'
      +(sum? '<span class="mi-sum">'+esc(sum)+'</span>' : '<span class="mi-sum none">내용이 비어 있어요</span>')
      +(ph? '<span class="mi-meta">📷 사진 '+ph+'장</span>' : '')
    +'</button>'
    +ctl
  +'</div>';
}
function memoDetailHTML(m){
  var ids=(m.photos||[]);
  var used=memoUsedPhotoIdx(m);
  var rest=ids.filter(function(pid,i){ return used.indexOf(i+1)<0; });
  return '<div class="memo-page">'
    +'<div class="mp-head">'
      +'<button class="mp-back" type="button" data-memoback>← 목록</button>'
      +'<span class="mp-at">'+esc(m.updatedAt? fmtStamp(m.updatedAt)+' 수정':'')+'</span>'
      +'<button class="mp-pin'+(m.pinned?' on':'')+'" type="button" data-memopin="'+esc(m.id)+'" aria-pressed="'+(m.pinned?'true':'false')+'">'+(m.pinned? '📌 고정됨':'📌 고정')+'</button>'
    +'</div>'
    +'<article class="card memo-page-card">'
      +(m.folder? '<div class="mp-fd">📁 '+esc(m.folder)+'</div>' : '')
      +'<h2 class="mp-t">'+esc(m.title)+'</h2>'
      +(m.body && m.body.trim()? '<div class="memo-text">'+memoBodyHTML(m.body, m)+'</div>'
        : ((m.photos||[]).length? '' : '<p class="hint">내용이 비어 있어요. ✏️ 수정으로 적어 보세요.</p>'))
      +(rest.length? '<div class="memo-photos">'+rest.map(function(pid){
          var idx=ids.indexOf(pid);
          return '<button type="button" data-memophoto="'+esc(m.id)+'" data-pid="'+esc(pid)+'" data-idx="'+idx+'" aria-label="사진 크게 보기">'+photoImgHTML(pid, m.title+' 사진', 'loading="lazy"')+'</button>';
        }).join('')+'</div>':'')
    +'</article>'
    +'<div class="memo-act">'
      +'<button class="btn-line" type="button" data-memoedit="'+esc(m.id)+'">✏️ 수정</button>'
      +'<button class="btn-line" type="button" data-memopic="'+esc(m.id)+'">📷 사진</button>'
      +'<button class="btn-line danger" type="button" data-memodel="'+esc(m.id)+'">🗑️ 삭제</button>'
    +'</div>'
  +'</div>';
}
function openMemoPage(id){
  if(!memoById(id)){ toast('메모를 찾지 못했어요'); return; }
  if(memoOpenId===id){ renderMemo(); return; }
  memoOpenId=id;
  renderMemo();
  if(!HIST.restoring) histPushNav();
  window.scrollTo(0,0);
}
function closeMemoPage(){
  if(!memoOpenId) return;
  if(HIST.restoring){ memoOpenId=''; renderMemo(); return; }
  var st=history.state;
  if(st && st.ldy && st.memo){ try{ history.back(); return; }catch(e){} }
  memoOpenId='';
  renderMemo();
  window.scrollTo(0,0);
}
function memoPhotoStripHTML(){
  if(!memoDraft) return '';
  if(!memoDraft.photos.length) return '';
  return memoDraft.photos.map(function(pid,i){
    return '<span class="mp">'
      +'<button class="mp-ins" type="button" data-mdins="'+(i+1)+'" aria-label="사진 '+(i+1)+'을 글 커서 자리에 넣기">'
        +photoImgHTML(pid,'메모 사진','loading="lazy"')
        +'<span class="ins">글에</span>'
      +'</button>'
      +'<button class="rm" type="button" data-mdphoto="'+esc(pid)+'" aria-label="사진 빼기">✕</button>'
      +'<button class="rt" type="button" data-mdrot="'+esc(pid)+'" aria-label="사진 90도 회전" title="90도씩 반시계 방향으로 돌리기">↺</button>'
    +'</span>';
  }).join('');
}
function drawMemoPhotoStrip(root){
  var el=root? root.querySelector('#memoPhotoStrip') : (sheetEl? sheetEl.querySelector('#memoPhotoStrip') : null);
  if(el) el.innerHTML=memoPhotoStripHTML();
}
/* 사진 순번이 바뀌면 본문의 [[사진N]] 표시도 같이 옮겨 준다 */
function memoRenumberAfterRemove(dropIdx){
  if(!memoDraft) return;
  function fix(txt){
    return String(txt||'').replace(/\[\[\s*사진\s*(\d{1,2})\s*\]\]/g, function(all, n){
      var k=parseInt(n,10)||0;
      if(k===dropIdx) return '';
      if(k>dropIdx) return '[[사진'+(k-1)+']]';
      return all;
    }).replace(/\n{3,}/g,'\n\n');
  }
  memoDraft.body=fix(memoDraft.body);
  var off=(memoDraftSel && memoDraftSel.s!=null)? memoDraftSel.s : null;
  var active=document.activeElement;
  var focused=!!(sheetEl && sheetEl.querySelector('#memoBodyIn') && active===sheetEl.querySelector('#memoBodyIn'));
  memoRedrawBody(sheetEl, focused? (off==null? null : Math.min(off, memoDraft.body.length)) : null);
}
function memoInsertText(txt, root){
  root=root||sheetEl;
  var ed=root? root.querySelector('#memoBodyIn') : null;
  if(!memoDraft) return;
  if(!ed){
    memoDraft.body=String(memoDraft.body||'')+txt;
    return;
  }
  var at=null;
  var sel=window.getSelection();
  if(document.activeElement===ed && sel && sel.rangeCount && ed.contains(sel.getRangeAt(0).commonAncestorContainer)) at=richCaretOffset(ed);
  if(at==null && memoDraftSel && memoDraftSel.s!=null) at=memoDraftSel.s;
  if(at==null) at=String(memoDraft.body||'').length;
  var res=fmtBreakInsert(memoDraft.body, at, at, txt);
  memoDraft.body=res.text;
  var off=res.offset;
  memoDraftSel={s:off, e:off};
  if(String(txt||'').indexOf('[[사진')>=0) memoRedrawBody(root, off);
  else if(ed){
    try{ ed.focus({preventScroll:true}); }catch(_){}
    richSetCaretByOffset(ed, off);
  }
}
function memoFmtRowHTML(){
  return '<div class="fmt-row me-fmt">'
    +'<button class="fmt b" type="button" data-mfmt="b" aria-label="굵게" title="굵게">B</button>'
    +'<button class="fmt u" type="button" data-mfmt="u" aria-label="밑줄" title="밑줄">U</button>'
    +fmtTogButtonHTML('s', true)
    +fmtTogButtonHTML('h', true)
    +fmtColorButtonHTML(true)
    +'<button class="fmt callout" type="button" data-mcallout="1" aria-label="네모칸(포스트잇) 넣기" title="네모칸(포스트잇) 넣기">▭</button>'
  +'</div>';
}
/* 메모 편집창 DOM → memoDraft.body 동기화 */
function memoAfterEdit(ed){
  if(!ed || !memoDraft) return;
  memoDraft.body=repairRichText(richEditorText(ed));
  ed.classList.toggle('is-empty', !String(memoDraft.body||'').trim());
  var off=richCaretOffset(ed);
  if(off!=null) memoDraftSel={s:off, e:off};
}
/* 제목·본문을 다시 그려 사진 코드를 실제 썸네일로 바꾼다 (커서 위치는 글자 오프셋으로 복원) */
function memoRedrawBody(root, caretOff){
  root=root||sheetEl;
  var ed=root? root.querySelector('#memoBodyIn') : null;
  if(!ed || !memoDraft) return;
  ed.innerHTML=richHTML(memoDraft.body, memoDraft.photos);
  ed.classList.toggle('is-empty', !String(memoDraft.body||'').trim());
  if(caretOff!=null){
    try{ ed.focus({preventScroll:true}); }catch(e){}
    richSetCaretByOffset(ed, caretOff);
  }
}
/* 토글 줄(‘> 제목’ · 들여쓴 내용)에서 Enter → 다음 줄을 토글 안에 이어 쓴다 */
function memoEnterFold(ed){
  var off=richCaretOffset(ed);
  if(off==null) return false;
  var txt=richEditorText(ed);
  var ls=txt.lastIndexOf('\n', off-1)+1;
  var le=txt.indexOf('\n', off); if(le<0) le=txt.length;
  var line=txt.slice(ls, le);
  var isFold=foldLineText(line)!==null, isBody=foldBodyText(line)!==null;
  if(!isFold && !isBody) return false;
  richSetCaretByOffset(ed, off);
  richInsertText(ed, line.trim()? '\n  ' : '\n');
  memoAfterEdit(ed);
  return true;
}
function memoEditorHTML(){
  var d=memoDraft;
  var foldChips=memoFolders().map(function(f){
    return '<button class="lchip'+(d.folder===f?' on':'')+'" type="button" data-mpickfold="'+esc(f)+'">'+esc(f)+'</button>';
  }).join('');
  return '<div class="me-bar">'
      +'<button class="me-x" type="button" data-close aria-label="닫기">✕</button>'
      +'<input class="me-title" id="memoTitle" maxlength="80" value="'+esc(d.title)+'" placeholder="제목" aria-label="메모 제목">'
      +'<button class="me-fold" id="memoFoldBtn" type="button" aria-label="폴더 고르기">'+esc(d.folder? '📁 '+d.folder : '📁 폴더')+'</button>'
      +'<button class="me-save" type="button" data-mdsave>저장</button>'
    +'</div>'
    +'<div class="me-fold-row" id="meFoldRow" hidden>'
      +'<input class="inp" id="memoFolder" maxlength="30" value="'+esc(d.folder)+'" placeholder="폴더 이름 (예: 계획 · 교재)" aria-label="메모 폴더">'
      +(foldChips||'<span class="hint" style="font-size:10px">아직 폴더가 없어요. 이름을 적으면 새 폴더가 돼요.</span>')
    +'</div>'
    +'<div class="me-tools">'
      +'<button class="mini-btn" type="button" data-mdtoggle>➕ 토글</button>'
      +'<button class="mini-btn" type="button" data-mdpic>📷 사진</button>'
      +'<span class="hint">‘&gt; ’ 토글 · 2칸 들여쓰면 내용</span>'
    +'</div>'
    +memoFmtRowHTML()
    +'<div class="me-body-wrap" id="memoBodyWrap">'
      +'<div class="me-body rich'+(String(d.body||'').trim()? '':' is-empty')+'" id="memoBodyIn" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="false" data-ph="자유롭게 적어 두세요.&#10;&#10;> 이렇게 쓰면 접히는 토글&#10;  이 줄은 토글 안에 들어가요" aria-label="메모 내용">'+richHTML(d.body, d.photos)+'</div>'
    +'</div>'
    +'<div class="me-ph" id="memoPhotoStrip">'+memoPhotoStripHTML()+'</div>';
}
function syncMemoFoldBtn(root){
  root=root||sheetEl;
  if(!root) return;
  var inp=root.querySelector('#memoFolder'), btn=root.querySelector('#memoFoldBtn');
  var v=inp? String(inp.value||'').trim() : '';
  if(btn) btn.textContent=v? '📁 '+v : '📁 폴더';
  Array.prototype.forEach.call(root.querySelectorAll('[data-mpickfold]'), function(x){
    x.classList.toggle('on', (x.getAttribute('data-mpickfold')||'')===v);
  });
}
function openMemoEditor(id, opts){
  opts=opts||{};
  var src=id? memoById(id) : null;
  memoDraft= src? { id:src.id, title:src.title, body:src.body, folder:src.folder||'', photos:(src.photos||[]).slice(), collapsed:!!src.collapsed, updatedAt:Number(src.updatedAt)||0 }
              : { id:'m'+Date.now().toString(36)+Math.random().toString(36).slice(2,5), title:'', body:'', folder:(memoFold && memoFold!=='__none')? memoFold:'', photos:[], collapsed:false, updatedAt:0 };
  memoDraftSel=null;
  openSheet(memoEditorHTML(), function(root){
    root.classList.add('backdrop-fs');
    var ti=root.querySelector('#memoTitle');
    var bodyEd=root.querySelector('#memoBodyIn');
    function noteSel(){
      if(!bodyEd) return;
      var off=richCaretOffset(bodyEd);
      if(off!=null) memoDraftSel={s:off, e:off};
      if(memoDraft) memoDraft.body=repairRichText(richEditorText(bodyEd));
      bodyEd.classList.toggle('is-empty', !String((memoDraft&&memoDraft.body)||'').trim());
    }
    if(bodyEd){
      ['keyup','mouseup','select','click','blur','input'].forEach(function(ev){
        bodyEd.addEventListener(ev, noteSel);
      });
      bodyEd.addEventListener('focus', noteSel);
      bodyEd.addEventListener('keydown', function(e){ richEditorKey(e, bodyEd, 'memo'); });
      /* #92 안드로이드 한글 키보드 — 조합 중 Enter 의 beforeinput 줄바꿈도 <br> 하나로 */
      bodyEd.addEventListener('beforeinput', function(e){
        var it=String(e.inputType||'');
        if(it!=='insertLineBreak' && it!=='insertParagraph') return;
        if(e.isComposing || bodyEd.__composing) return;
        e.preventDefault();
        if(bxEnterEscape(bodyEd)){ memoAfterEdit(bodyEd); return; }   /* #167 네모칸 맨 끝 빈 줄 → 상자 밖 */
        richInsertText(bodyEd, '\n');
        memoAfterEdit(bodyEd);
      });
      /* #50 '-[]' 쓰고 스페이스 → 체크 상자 · #118 '---' → 가로 구분선 */
      bodyEd.addEventListener('input', function(){
        if(bodyEd.__composing) return;
        if(checklistConvert(bodyEd, (memoDraft&&memoDraft.photos)||[])) noteSel();
        if(dividerConvert(bodyEd)) noteSel();
      });
      bodyEd.addEventListener('paste', function(e){
        var cd=e.clipboardData||window.clipboardData;
        var imgs=clipboardImages(cd);
        e.preventDefault();
        if(imgs.length){ noteSel(); handleMemoPhotoFiles(imgs); return; }
        var txt=cd? String(cd.getData('text/plain')||'') : '';
        var html=cd? String(cd.getData('text/html')||'') : '';
        if(html && /<(b|strong|u|ins|span|font|p|div|li|h[1-6]|br)\b/i.test(html)){
          var mbase='';
          try{ mbase=rgbToHex6(window.getComputedStyle(bodyEd).color)||''; }catch(_){}
          var mmade=diaryPasteFrag(html, mbase);
          if(mmade && !mmade.empty && richInsertFrag(bodyEd, mmade.frag)){ memoAfterEdit(bodyEd); return; }
        }
        if(txt) richInsertText(bodyEd, txt);
        memoAfterEdit(bodyEd);
      });
      ['compositionstart','compositionend'].forEach(function(ev){
        bodyEd.addEventListener(ev, function(){
          bodyEd.__composing=(ev==='compositionstart');
          if(ev==='compositionend') setTimeout(function(){ if(bodyEd.isConnected) memoAfterEdit(bodyEd); }, 0);
        }, true);
      });
    }
    if(ti){
      ti.addEventListener('input', function(){ if(memoDraft) memoDraft.title=ti.value; });
    }
    root.addEventListener('click', function(e){
      /* #50 메모 체크 상자 누르기 */
      var mcb=e.target.closest('.me-body .cb-g');
      if(mcb){
        e.preventDefault();
        if(bodyEd) checklistToggleChip(mcb, bodyEd, function(){ noteSel(); });
        return;
      }
      if(e.target.closest('#memoFoldBtn')){
        e.preventDefault();
        var row=root.querySelector('#meFoldRow');
        if(row) row.hidden=!row.hidden;
        if(row && !row.hidden){ var f=root.querySelector('#memoFolder'); if(f) f.focus(); }
        return;
      }
      var pf=e.target.closest('[data-mpickfold]');
      if(pf){
        e.preventDefault();
        var f=pf.getAttribute('data-mpickfold')||'';
        var inp=root.querySelector('#memoFolder');
        var cur=(inp&&inp.value.trim())||'';
        var nv=(cur===f)? '':f;
        if(inp) inp.value=nv;
        syncMemoFoldBtn(root);
        return;
      }
      if(e.target.closest('[data-mdtoggle]')){
        e.preventDefault();
        if(!bodyEd) return;
        var txt=richEditorText(bodyEd);
        var s0=richCaretOffset(bodyEd);
        if(s0==null) s0=txt.length;
        var ls=txt.lastIndexOf('\n', s0-1)+1;
        var lineEnd=txt.indexOf('\n', s0); if(lineEnd<0) lineEnd=txt.length;
        var line=txt.slice(ls, lineEnd);
        if(foldLineText(line)!==null){ toast('이미 토글 줄이에요'); return; }
        try{ bodyEd.focus({preventScroll:true}); }catch(_){}
        richSetCaretByOffset(bodyEd, ls);
        richInsertText(bodyEd, '> ');
        memoAfterEdit(bodyEd);
        richSetCaretByOffset(bodyEd, Math.min(s0+2, richEditorText(bodyEd).length));
        return;
      }
      var maa=e.target.closest('[data-mcolorbtn]');
      if(maa){
        e.preventDefault();
        openColorPop(maa, true);
        return;
      }
      var mcall=e.target.closest('[data-mcallout]');
      if(mcall){
        e.preventDefault();
        if(!bodyEd) return;
        insertCallout(bodyEd);
        memoAfterEdit(bodyEd);
        return;
      }
      var fm=e.target.closest('[data-mfmt]');
      if(fm){
        e.preventDefault();
        if(!bodyEd) return;
        richApplyFmt(bodyEd, fm.getAttribute('data-mfmt'), fm.getAttribute('data-mcolor')||'');
        syncAaChips(bodyEd, fm.closest('.fmt-row'));
        memoAfterEdit(bodyEd);
        return;
      }
      if(e.target.closest('[data-mdpic]')){
        e.preventDefault();
        noteSel();
        $('photoInput').value='';
        $('photoInput').click();
        return;
      }
      var ins=e.target.closest('[data-mdins]');
      if(ins){
        e.preventDefault();
        var n=parseInt(ins.getAttribute('data-mdins'),10)||0;
        if(!n) return;
        memoInsertText('[[사진'+n+']]\n', root);
        return;
      }
      var dp=e.target.closest('[data-mdphoto]');
      if(dp){
        e.preventDefault();
        var pid=dp.getAttribute('data-mdphoto');
        var i=memoDraft.photos.indexOf(pid);
        if(i>=0){
          memoDraft.photos.splice(i,1);
          memoRenumberAfterRemove(i+1);
        }
        drawMemoPhotoStrip(root);
        return;
      }
      var rot=e.target.closest('[data-mdrot]');
      if(rot){
        e.preventDefault();
        var rpid=rot.getAttribute('data-mdrot');
        if(!rpid || rot.disabled) return;
        rot.disabled=true;
        rotatePhoto(rpid, {folder:'memo'}).then(function(ok){
          rot.disabled=false;
          if(ok){ drawMemoPhotoStrip(root); toast('사진을 90도 돌렸어요 ↺ · 저장을 눌러 주세요', 2600); }
        });
        return;
      }
      if(e.target.closest('[data-mdsave]')){
        e.preventDefault();
        saveMemoDraft(root);
        return;
      }
    });
    root.addEventListener('input', function(e){
      if(e.target && e.target.id==='memoFolder') syncMemoFoldBtn(root);
    });
    root.addEventListener('mousedown', function(e){
      if(e.target.closest && e.target.closest('.me-fmt')) e.preventDefault();
    }, true);
    if(opts.pickPhoto){ setTimeout(function(){ $('photoInput').value=''; $('photoInput').click(); }, 140); }
    else if(!src && ti){ setTimeout(function(){ try{ ti.focus(); }catch(_){} }, 120); }
  }, 'memo-edit');
}
function saveMemoDraft(root){
  if(!memoDraft) return;
  root=root||sheetEl;
  var ti=root? root.querySelector('#memoTitle') : null;
  var bo=root? root.querySelector('#memoBodyIn') : null;
  var fo=root? root.querySelector('#memoFolder') : null;
  if(ti) memoDraft.title=ti.value;
  if(bo) memoDraft.body=repairRichText(richEditorText(bo));
  if(fo) memoDraft.folder=fo.value;
  var it=normMemoItem({
    id:memoDraft.id, title:memoDraft.title, body:memoDraft.body, folder:memoDraft.folder,
    photos:memoDraft.photos, collapsed:memoDraft.collapsed, updatedAt:Date.now()
  });
  if(!it){ toast('제목이나 내용을 넣어 주세요'); return; }
  it.updatedAt=Date.now();
  var list=memos().slice(), idx=-1;
  for(var i=0;i<list.length;i++){ if(list[i].id===it.id) idx=i; }
  if(idx>=0) list[idx]=it; else list.unshift(it);
  state.settings.memos=normMemos(list);
  memoTouch(); memoDraft=null;
  scheduleSave(); Cloud.pushProfile();
  closeSheet(true); renderMemo();
}
async function handleMemoPhotoFiles(files){
  if(!memoDraft || !files || !files.length) return;
  var added=0, failed=0, marks=[];
  for(var i=0;i<files.length;i++){
    try{
      var blob=await compressImage(files[i]);
      var id='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
      await PhotoStore.put(id, blob);
      memoDraft.photos.push(id);
      marks.push(memoDraft.photos.length);
      added++;
    }catch(err){ console.warn('memo photo fail', err); failed++; }
  }
  if(marks.length){
    /* 사진을 넣은 자리에 그대로 보이도록 본문 커서 자리에 [[사진N]] 을 남긴다 */
    memoInsertText('\n'+marks.map(function(n){ return '[[사진'+n+']]'; }).join('\n')+'\n');
  }
  drawMemoPhotoStrip();
  if(!added) toast('사진을 넣지 못했어요. 다른 사진으로 해보세요', 2600);
}
async function syncMemoPhotos(){
  if(!CLOUD.session) return;
  var ids=[];
  memos().forEach(function(m){ (m.photos||[]).forEach(function(id){ if(ids.indexOf(id)<0) ids.push(id); }); });
  for(var i=0;i<ids.length;i++){
    var ref=state.photoRefs[ids[i]];
    if(ref && (ref.path || ref.url)) continue;
    try{ await uploadPhoto(ids[i], 'memo'); }catch(e){}
  }
}
async function syncRecipePhotos(){
  if(!CLOUD.session) return;
  var ids=[];
  recipes().forEach(function(r){ if(r.photo && ids.indexOf(r.photo)<0) ids.push(r.photo); });
  for(var i=0;i<ids.length;i++){
    var ref=state.photoRefs[ids[i]];
    if(ref && (ref.path || ref.url)) continue;
    try{ await uploadPhoto(ids[i], 'recipe'); }catch(e){}
  }
}
function recipePhotoRefs(){
  var out={};
  recipes().forEach(function(r){
    var id=r.photo;
    if(!id) return;
    var ref=state.photoRefs[id];
    if(ref && ref.path) out[id]={path:ref.path, storage:'supabase'};
    else if(ref && ref.url) out[id]={url:ref.url, storage:'url'};
  });
  return out;
}
function memoPhotoRefs(){
  var out={}, ids={};
  memos().forEach(function(m){ (m.photos||[]).forEach(function(id){ ids[id]=1; }); });
  Object.keys(ids).forEach(function(id){
    var ref=state.photoRefs[id];
    if(!ref) return;
    if(ref.path) out[id]={path:ref.path, storage:'supabase'};
    else if(ref.url) out[id]={url:ref.url, storage:'url'};
  });
  return out;
}
function memoDelete(id){
  var m=memoById(id);
  if(!m) return;
  if(!window.confirm('‘'+m.title+'’ 메모를 지울까요?\n\n메모에 붙인 사진도 함께 지워져요.')) return;
  (m.photos||[]).forEach(function(pid){
    var used=false;
    Object.keys(state.entries||{}).forEach(function(ds){
      var secs=sectionsOf(ds);
      Object.keys(secs).forEach(function(cid){ if((secs[cid].p||[]).indexOf(pid)>=0) used=true; });
    });
    if(used) return;
    PhotoStore.del(pid);
    Cloud.deletePhoto(pid);
  });
  state.settings.memos=memos().filter(function(x){ return x.id!==id; });
  memoTouch(); scheduleSave(); Cloud.pushProfile();
  if(memoOpenId===id){ memoOpenId=''; if(!HIST.restoring) histReplaceNav(); }
  renderMemo();
  toast('메모를 지웠어요');
}

/* ── 🍳 음식 · 레시피 (폴더별 분류 + 링크 바로 보기) ── */
var RECIPE_FOLDERS=['국·찌개','밥·덮밥','반찬','아이 메뉴','초간단'];
var recipeFold='';
function recipes(){ return (state.settings.recipes||[]); }
function recipeById(id){ var l=recipes(); for(var i=0;i<l.length;i++){ if(l[i].id===id) return l[i]; } return null; }
function recipeTouch(){ if(state.settings) state.settings.recipeAt=Date.now(); }
function recipeFolders(){
  var seen={}, out=[];
  (state.settings.recipeFolders||[]).forEach(function(f){ var s=String(f||'').trim(); if(s && !seen[s]){ seen[s]=1; out.push(s); } });
  recipes().forEach(function(r){ var f=String(r.folder||'').trim(); if(f && !seen[f]){ seen[f]=1; out.push(f); } });
  return out;
}
function recipeHost(u){
  var t=String(u||'').trim();
  var m=t.match(/^https?:\/\/([^\/]+)/i);
  return m? m[1].replace(/^www\./i,'') : '';
}
/* 대표 사진(직접 올린 사진) > 유튜브 썸네일 > 외부 썸네일 주소 순서 */
function recipeThumb(r){
  if(r && r.photo){
    var u=photoUrl(r.photo);
    if(u) return {src:u, yt:false, own:true};
  }
  var yt=ytVideoId(r&&r.url);
  if(yt) return {src:ytThumbUrl(yt), yt:true};
  if(r && r.thumb && /^https?:\/\//i.test(r.thumb)) return {src:r.thumb, yt:false};
  return {src:'', yt:false};
}
function recipeCookDates(r){
  var l=(r&&r.cookedDates)||[];
  if(!Array.isArray(l)) return [];
  var seen={}, out=[];
  l.forEach(function(d){ d=String(d||''); if(/^\d{4}-\d{2}-\d{2}$/.test(d) && !seen[d]){ seen[d]=1; out.push(d); } });
  return out.sort();
}
function recipeCookCount(r){ return recipeCookDates(r).length; }
function recipeLastCook(r){ var l=recipeCookDates(r); return l.length? l[l.length-1] : ''; }
function recipeTouchCook(id){
  var r=recipeById(id);
  if(!r) return null;
  var list=recipes().slice(), i=list.indexOf(r);
  r.cookedDates=recipeCookDates(r);
  list[i]=r;
  state.settings.recipes=normRecipes(list);
  recipeTouch(); scheduleSave(); Cloud.pushProfile();
  return r;
}
function recipeCookToday(id){
  var r=recipeById(id);
  if(!r){ toast('레시피를 찾지 못했어요'); return; }
  var t=todayStr(), ds=recipeCookDates(r);
  if(ds.indexOf(t)>=0){ toast('오늘은 이미 기록했어요 · '+ds.length+'회', 2000); return; }
  r.cookedDates=ds.concat([t]);
  recipeTouchCook(r.id);
  renderFood();
  if(openRecipeId===r.id) openRecipeSheet(r.id);   /* 상세 창이 열려 있으면 숫자를 바로 갱신 */
  toast('🍳 오늘 요리 +1 · 총 '+r.cookedDates.length+'회');
}
function recipeUncook(id, date){
  var r=recipeById(id);
  if(!r) return;
  var ds=recipeCookDates(r).filter(function(d){ return d!==date; });
  r.cookedDates=ds;
  recipeTouchCook(r.id);
  renderFood();
  openRecipeSheet(r.id);
  toast('그 날짜 기록을 지웠어요 · '+ds.length+'회');
}
var RECIPE_SORTS={new:'최신순', count:'많이 해본 순', recent:'최근 만든 순', never:'아직 안 해본 것'};
function recipeSortMode(){
  var m=String((state.settings||{}).recipeSort||'new');
  return RECIPE_SORTS[m]? m : 'new';
}
function setRecipeSort(m){
  state.settings.recipeSort=RECIPE_SORTS[m]? m : 'new';
  var sel=$('recipeSort'); if(sel) sel.value=state.settings.recipeSort;
  scheduleSave(); renderFood();
}
function sortRecipes(list, mode){
  mode=recipeSortMode();
  var out=list.slice();
  out.sort(function(a,b){
    if(mode==='count'){
      var d=recipeCookCount(b)-recipeCookCount(a);
      if(d) return d;
      return (Number(b.createdAt)||0)-(Number(a.createdAt)||0);
    }
    if(mode==='recent'){
      var ar=recipeLastCook(a)||'', br=recipeLastCook(b)||'';
      if(ar!==br) return br.localeCompare(ar);
      return (Number(b.createdAt)||0)-(Number(a.createdAt)||0);
    }
    return (Number(b.createdAt)||0)-(Number(a.createdAt)||0);
  });
  if(mode==='never') out=out.filter(function(r){ return recipeCookCount(r)===0; });
  return out;
}
function recipeCardHTML(r){
  var th=recipeThumb(r), host=recipeHost(r.url), href=safeHttpUrl(r.url);
  var n=recipeCookCount(r), last=recipeLastCook(r);
  return '<div class="rc-card" data-rcard="'+esc(r.id)+'">'
    +'<div class="rc-cv">'
      +'<button class="rc-cvim" type="button" data-ropen="'+esc(r.id)+'" aria-label="'+esc(r.title+' 자세히 보기')+'">'
        +(th.src? '<img src="'+esc(th.src)+'" alt="'+esc(r.title)+'" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '<span class="ph" aria-hidden="true">🍲</span>')
      +'</button>'
      +'<span class="k" aria-hidden="true">'+(th.own? '📷 사진' : (th.yt? '▶️ 유튜브' : (href? '🔗 링크' : '📝 메모')))+'</span>'
      +(n? '<span class="k2" aria-hidden="true">🍳 '+n+'회'+(last? ' · '+esc(fmtMD(last)):'')+'</span>':'')
      +'<button class="rc-plus" type="button" data-rcook="'+esc(r.id)+'" title="오늘 요리했다고 기록" aria-label="'+esc(r.title+' 오늘 요리 +1')+'"'+(n&&last===todayStr()?' style="opacity:.55"':'')+'>🍳 +1</button>'
    +'</div>'
    +'<div class="rc-row">'
      +'<button class="rc-tb" type="button" data-ropen="'+esc(r.id)+'" aria-label="'+esc(r.title+' 자세히 보기')+'">'
        +'<span class="rc-t">'+esc(r.title)+'</span>'
        +'<span class="rc-fd'+(r.folder?'':' none')+'">'+esc(r.folder||'폴더 없음')+'</span>'
        +(host? '<span class="rc-s">'+esc(host)+'</span>' : (r.ing? '<span class="rc-s">'+esc(String(r.ing).split('\n')[0].slice(0,40))+'</span>':''))
      +'</button>'
      +(href? '<a class="rc-go" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" data-rlink="1" title="링크 열기" aria-label="'+esc(r.title+' 링크 열기')+'">▶️</a>' : '')
    +'</div>'
  +'</div>';
}
function renderFood(){
  var body=$('recipeBody'), folds=$('recipeFolds'), sum=$('recipeSum');
  if(!body) return;
  var all=recipes();
  var counts={}, cookedTotal=0;
  all.forEach(function(r){ var f=r.folder||''; counts[f]=(counts[f]||0)+1; cookedTotal+=recipeCookCount(r); });
  if(recipeFold && recipeFold!=='__none' && !counts[recipeFold]) recipeFold='';
  if(sum) sum.innerHTML='<b>🍳 '+all.length+'개</b><span>'+(cookedTotal? '누적 '+cookedTotal+'번 요리했어요' : (all.length? '폴더별 레시피를 모아 뒀어요' : '레시피를 모아 두면 초보도 바로 따라 해요'))+'</span>';
  var rsel=$('recipeSort');
  if(rsel) rsel.value=recipeSortMode();
  if(folds){
    if(all.length){
      var chips=[{f:'',label:'전체',n:all.length}];
      recipeFolders().forEach(function(f){ if(counts[f]) chips.push({f:f,label:f,n:counts[f]}); });
      if(counts['']) chips.push({f:'__none',label:'폴더 없음',n:counts['']});
      folds.innerHTML=chips.map(function(c){
        var on=(recipeFold===(c.f||''));
        return '<button class="lchip'+(on?' on':'')+'" type="button" data-refold="'+esc(c.f)+'" aria-pressed="'+(on?'true':'false')+'">'+esc(c.label)+' <b style="font-weight:900;opacity:.6">'+c.n+'</b></button>';
      }).join('');
      folds.hidden=false;
    } else { folds.innerHTML=''; folds.hidden=true; }
  }
  var shown=all.filter(function(r){
    if(recipeFold==='__none') return !r.folder;
    if(recipeFold) return (r.folder||'')===recipeFold;
    return true;
  });
  shown=sortRecipes(shown, recipeSortMode());
  if(!all.length){
    body.innerHTML='<div class="card rc-empty"><b>아직 레시피가 없어요</b>‘＋ 레시피’를 눌러 유튜브·블로그 링크와 재료를 저장해 두면, 요리할 때 한 번에 열어 볼 수 있어요.</div>';
    return;
  }
  if(!shown.length){
    body.innerHTML='<div class="card rc-empty"><b>'+(recipeSortMode()==='never'? '아직 안 해본 레시피가 없어요' : '이 폴더에는 레시피가 없어요')+'</b>'
      +(recipeSortMode()==='never'? '위의 정렬을 <b>최신순</b>으로 바꿔 보세요.' : '위의 <b>전체</b>를 눌러 보세요.')+'</div>';
    return;
  }
  body.innerHTML='<div class="rc-grid">'+shown.map(recipeCardHTML).join('')+'</div>';
}
var openRecipeId='';
function recipeDetailHTML(r){
  var th=recipeThumb(r), href=safeHttpUrl(r.url);
  var n=recipeCookCount(r), ds=recipeCookDates(r).slice().reverse();
  return '<div class="grab"></div>'
    +'<div class="sheet-head"><h2>🍳 '+esc(r.title)+'</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +(th.src? '<div class="rc-cv rc-fit" style="border-radius:10px;margin-bottom:8px">'+'<img src="'+esc(th.src)+'" alt="'+esc(r.title)+'" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">'+'</div>' : '')
      +'<div class="rc-head">'
        +'<span class="rc-chip">'+esc(r.folder||'폴더 없음')+'</span>'
        +(recipeHost(r.url)? '<span class="rc-fd" style="font-size:10px">🔗 '+esc(recipeHost(r.url))+'</span>':'')
      +'</div>'
      +'<div class="rc-cook-row">'
        +'<span class="rc-cook">🍳 '+(n? n+'회 · 최근 '+esc(fmtMD(recipeLastCook(r))) : '아직 안 해봤어요')+'</span>'
        +'<button class="rc-cook-btn" type="button" data-rccook="'+esc(r.id)+'">🍳 +1 오늘</button>'
      +'</div>'
      +(ds.length? '<div class="rc-dates">'+ds.map(function(d){
          return '<span class="rc-date">'+esc(fmtMD(d))+' <button type="button" data-rcuncook="'+esc(d)+'" aria-label="'+esc(fmtMD(d)+' 기록 지우기')+'">✕</button></span>';
        }).join('')+'</div>' : '')
      +(href? '<a class="rc-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">▶️ 링크 열어 보기</a>' : '')
      +(r.ing? '<div class="rc-ing">'+esc(r.ing)+'</div>' : '')
      +(r.note? '<div class="rc-note">'+esc(r.note)+'</div>' : '')
      +((r.ing||r.note)? '' : '<p class="hint">재료·메모가 비어 있어요. ✏️ 수정으로 적어 두세요.</p>')
    +'</div>'
    +'<div class="two-btns">'
      +'<button class="btn-line teal" type="button" data-rcedit="'+esc(r.id)+'">✏️ 수정</button>'
      +'<button class="btn-line danger" type="button" data-rcdel="'+esc(r.id)+'">🗑️ 삭제</button>'
    +'</div>';
}
function openRecipeSheet(id){
  var r=recipeById(id);
  if(!r){ toast('레시피를 찾지 못했어요'); return; }
  openRecipeId=id;
  openSheet(recipeDetailHTML(r), function(root){
    root.addEventListener('click', function(e){
      var ck=e.target.closest('[data-rccook]');
      if(ck){ e.preventDefault(); recipeCookToday(ck.getAttribute('data-rccook')); return; }
      var un=e.target.closest('[data-rcuncook]');
      if(un){ e.preventDefault(); recipeUncook(id, un.getAttribute('data-rcuncook')); return; }
      var ed=e.target.closest('[data-rcedit]');
      if(ed){ e.preventDefault(); var rid=ed.getAttribute('data-rcedit'); closeSheet(true); openRecipeEditor(rid); return; }
      var del=e.target.closest('[data-rcdel]');
      if(del){ e.preventDefault(); recipeDelete(del.getAttribute('data-rcdel')); return; }
    });
  }, 'recipe-view');
}
function recipeDelete(id){
  var r=recipeById(id);
  if(!r) return;
  if(!window.confirm('‘'+r.title+'’ 레시피를 지울까요?')) return;
  state.settings.recipes=recipes().filter(function(x){ return x.id!==id; });
  recipeTouch(); scheduleSave(); Cloud.pushProfile();
  closeSheet(true); renderFood();
  toast('레시피를 지웠어요');
}
/* 📷 대표 사진 — 일기·메모 사진과 같은 방식(압축 → IndexedDB → 클라우드) */
var recipeEditPhoto='', recipePhotoPick=false;
async function handleRecipePhoto(files){
  recipePhotoPick=false;
  if(!sheetEl || !files || !files.length) return;
  try{
    var blob=await compressImage(files[0], 1400, 0.84);
    var id='rph'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
    await PhotoStore.put(id, blob);
    var old=recipeEditPhoto;
    recipeEditPhoto=id;
    drawRecipePhoto();
    if(old && old!==id && !recipePhotoUsedElsewhere(old)){ try{ await PhotoStore.del(old); }catch(e){} }
  }catch(err){
    console.warn('recipe photo fail', err);
    toast('사진을 넣지 못했어요. 다른 사진으로 해보세요');
  }
}
function recipePhotoUsedElsewhere(pid){
  var used=false;
  recipes().forEach(function(r){ if(r.photo===pid) used=true; });
  return used;
}
function drawRecipePhoto(){
  if(!sheetEl) return;
  var box=sheetEl.querySelector('#rcPhotoPrev');
  if(!box) return;
  var u=recipeEditPhoto? photoUrl(recipeEditPhoto):'';
  box.innerHTML = u
    ? '<img src="'+esc(u)+'" alt="대표 사진 미리보기">'
    : '<span class="none">아직 사진이 없어요 — 유튜브 링크는 자동 썸네일이 보여요.</span>';
  var delBtn=sheetEl.querySelector('[data-rcphotodel]');
  if(delBtn) delBtn.hidden=!recipeEditPhoto;
  var rotBtn=sheetEl.querySelector('[data-rcphotrot]');
  if(rotBtn) rotBtn.hidden=!recipeEditPhoto;
}
function openRecipeEditor(id){
  var src=id? recipeById(id) : null;
  var d= src? {title:src.title, folder:src.folder||'', url:src.url||'', ing:src.ing||'', note:src.note||''}
            : {title:'', folder:(recipeFold && recipeFold!=='__none')? recipeFold:'', url:'', ing:'', note:''};
  recipeEditPhoto = src? (src.photo||'') : '';
  var chips=recipeFolders().map(function(f){ return f; });
  RECIPE_FOLDERS.forEach(function(f){ if(chips.indexOf(f)<0) chips.push(f); });
  var foldChips=chips.map(function(f){
    return '<button class="lchip'+(d.folder===f?' on':'')+'" type="button" data-rpickfold="'+esc(f)+'">'+esc(f)+'</button>';
  }).join('');
  var html='<div class="grab"></div>'
    +'<div class="sheet-head"><h2>'+(src? '✏️ 레시피 고치기':'🍳 새 레시피')+'</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +'<div class="field"><label>레시피 이름</label><input class="inp" id="rcTitle" maxlength="80" value="'+esc(d.title)+'" placeholder="예: 참치마요 없이 만드는 아이 불고기"></div>'
      +'<div class="field"><label>폴더</label><input class="inp" id="rcFolder" maxlength="30" value="'+esc(d.folder)+'" placeholder="폴더 이름 (비워도 돼요)">'
        +'<div class="wish-folds" style="margin-top:2px">'+foldChips+'</div></div>'
      +'<div class="field"><label>링크 (유튜브·블로그)</label><input class="inp" id="rcUrl" type="text" inputmode="url" maxlength="400" value="'+esc(d.url)+'" placeholder="https://youtu.be/… 또는 블로그 주소">'
        +'<div class="hint" style="font-size:10px">유튜브 링크는 카드에 영상 썸네일이 자동으로 보여서 바로 열 수 있어요.</div></div>'
      +'<div class="field"><label>📷 대표 사진 (인스타·블로그 사진도 OK)</label>'
        +'<div class="rc-ph"><div class="rc-ph-prev" id="rcPhotoPrev"></div>'
        +'<div class="rc-ph-btns">'
          +'<button class="btn-line teal" type="button" data-rcphoto>📷 대표 사진 올리기</button>'
          +'<button class="btn-line" type="button" data-rcphotrot hidden>↺ 회전</button>'
          +'<button class="btn-line" type="button" data-rcphotodel hidden>✕ 사진 빼기</button>'
        +'</div></div>'
        +'<div class="hint" style="font-size:10px">인스타·블로그는 자동 썸네일이 안 뜨기도 해요. 내가 찍은 사진·캡처를 올리면 카드에 그 사진이 먼저 보여요.</div>'
      +'</div>'
      +'<div class="field"><label>재료</label><textarea class="inp" id="rcIng" maxlength="4000" rows="4" style="height:auto;min-height:86px;padding:9px 11px;line-height:1.6" placeholder="예: 다진 소고기 200g · 양파 반 개 · 간장 2큰술"></textarea></div>'
      +'<div class="field"><label>메모 (순서·팁)</label><textarea class="inp" id="rcNote" maxlength="4000" rows="4" style="height:auto;min-height:76px;padding:9px 11px;line-height:1.6" placeholder="예: 양파는 채 썰고, 센 불 3분 → 약불 5분"></textarea></div>'
      +'<div class="two-btns" style="margin-top:4px">'
        +'<button class="btn-line teal" type="button" data-rcsave>저장</button>'
        +'<button class="btn-line" type="button" data-close>취소</button>'
      +'</div>'
    +'</div>';
  openSheet(html, function(root){
    var ing=root.querySelector('#rcIng'), note=root.querySelector('#rcNote');
    if(ing) ing.value=d.ing;
    if(note) note.value=d.note;
    drawRecipePhoto();
    root.addEventListener('click', function(e){
      var pf=e.target.closest('[data-rpickfold]');
      if(pf){
        e.preventDefault();
        var f=pf.getAttribute('data-rpickfold')||'';
        var inp=root.querySelector('#rcFolder');
        var cur=(inp&&inp.value.trim())||'';
        var nv=(cur===f)? '':f;
        if(inp) inp.value=nv;
        Array.prototype.forEach.call(root.querySelectorAll('[data-rpickfold]'), function(x){
          x.classList.toggle('on', x.getAttribute('data-rpickfold')===nv);
        });
        return;
      }
      if(e.target.closest('[data-rcphoto]')){
        e.preventDefault();
        recipePhotoPick=true;
        $('photoInput').value='';
        $('photoInput').click();
        return;
      }
      if(e.target.closest('[data-rcphotrot]')){
        e.preventDefault();
        var rb=e.target.closest('[data-rcphotrot]');
        var rp=recipeEditPhoto;
        if(!rp || rb.disabled) return;
        rb.disabled=true;
        rotatePhoto(rp, {folder:'recipe'}).then(function(ok){
          rb.disabled=false;
          if(ok){ drawRecipePhoto(); toast('대표 사진을 90도 돌렸어요 ↺ · 저장을 눌러 주세요', 2800); }
        });
        return;
      }
      if(e.target.closest('[data-rcphotodel]')){
        e.preventDefault();
        recipeEditPhoto='';
        drawRecipePhoto();
        toast('대표 사진을 뺐어요 · 저장을 눌러 주세요');
        return;
      }
      if(e.target.closest('[data-rcsave]')){
        e.preventDefault();
        saveRecipeDraft(root, id||'');
        return;
      }
    });
  }, 'recipe-edit');
}
function saveRecipeDraft(root, id){
  root=root||sheetEl;
  var g=function(i){ var el=root? root.querySelector(i) : null; return el? String(el.value||'') : ''; };
  var prev= id? recipeById(id) : null;
  var it=normRecipe({
    id:id||('r'+Date.now().toString(36)+Math.random().toString(36).slice(2,5)),
    title:g('#rcTitle'), folder:g('#rcFolder'), url:g('#rcUrl'),
    ing:g('#rcIng'), note:g('#rcNote'),
    photo: recipeEditPhoto||'',
    cookedDates: prev? recipeCookDates(prev) : [],
    createdAt: id? (Number((recipeById(id)||{}).createdAt)||Date.now()) : Date.now()
  });
  if(!it){ toast('레시피 이름을 넣어 주세요'); return; }
  var list=recipes().slice(), idx=-1;
  for(var i=0;i<list.length;i++){ if(list[i].id===it.id) idx=i; }
  if(idx>=0) list[idx]=it; else list.unshift(it);
  state.settings.recipes=normRecipes(list);
  if(it.photo && !state.photoRefs[it.photo]) state.photoRefs[it.photo]={local:true};
  recipeTouch(); scheduleSave(); Cloud.pushProfile();
  closeSheet(true); renderFood();
  toast(id? '레시피를 고쳤어요' : '🍳 레시피를 저장했어요');
}
/* ══════════════════════════ 🧭 체험 (#48) ══════════════════════════
   잠수네 체험 PDF 62개를 카드로 정리한 목록. 데이터는 exp-data.json 을 탭을 처음 열 때 읽는다. */
var EXP={items:null, loading:false, fail:false, seeded:false};
var EXP_CATS=['견학','체험','여행','캠프','봉사'];
var EXP_REGIONS=['서울','경기','인천','강원','충북','충남','세종','대전','전북','전남','경북','경남','부산','대구','광주','울산','제주'];
var EXP_C={};   /* 표지 서명 URL 캐시 */
var EXPCAT_SORT={cat:1,name:1,region:1,star:1};

function normExpIds(v, max){
  var out=[], seen={};
  (Array.isArray(v)? v:[]).forEach(function(x){
    var s=String(x||'').slice(0,20);
    if(!s || seen[s]) return;
    seen[s]=1; out.push(s);
  });
  return out.slice(0, max||800);
}
function normExpVisit(v){
  var out={};
  if(v && typeof v==='object' && !Array.isArray(v)){
    Object.keys(v).forEach(function(k){
      var d=String(v[k]||'');
      if(/^\d{4}-\d{2}-\d{2}$/.test(d)) out[String(k).slice(0,20)]=d;
    });
  }
  return out;
}
function normExpPhotos(v){
  var out={};
  if(v && typeof v==='object' && !Array.isArray(v)){
    Object.keys(v).forEach(function(k){
      var r=v[k];
      if(r && typeof r==='object' && typeof r.path==='string' && r.path) out[String(k).slice(0,20)]={path:r.path.slice(0,200)};
    });
  }
  return out;
}
function expStarList(){ return normExpIds(state.settings.expStar); }
function expVisitMap(){ return normExpVisit(state.settings.expVisit); }
function expPhotos(){ return normExpPhotos(state.settings.expPhotos); }
function expIsStar(id){ return expStarList().indexOf(id)>=0; }
function expIsVisit(id){ return !!expVisitMap()[id]; }
function expTouch(){ if(state.settings) state.settings.expAt=Date.now(); }

function expLoad(cb){
  if(EXP.items){ if(cb) cb(); return; }
  if(EXP.loading) return;
  EXP.loading=true; EXP.fail=false;
  var done=function(list){
    EXP.loading=false;
    if(Array.isArray(list) && list.length){ EXP.items=list; EXP.fail=false; }
    else EXP.fail=true;
    if(cb) cb();
  };
  try{
    fetch('exp-data.json', {cache:'no-cache'}).then(function(r){   /* 데이터 목록은 cache-control 로 다시 확인 — force-cache 면 기기에 남은 옛 목록(57곳)이 계속 보인다 */
      if(!r.ok) throw new Error('HTTP '+r.status);
      return r.json();
    }).then(function(json){
      var list=(json && (json.items || json)) || null;
      done(list);
    }).catch(function(){ done(null); });
  }catch(e){ done(null); }
}
function expById(id){
  var l=EXP.items||[];
  for(var i=0;i<l.length;i++){ if(l[i].id===id) return l[i]; }
  return null;
}
function expCoverURL(it){
  if(!it) return '';
  var c=EXP_C[it.id];
  if(c && c.url && Date.now()<c.exp-300000) return c.url;
  return it.cover || '';
}
function expSignCover(id){
  var ref=expPhotos()[id];
  if(!ref || !ref.path || !CLOUD.session || EXP_C[id]) return;
  var c=EXP_C[id]={url:'', exp:Date.now()+120000};
  var enc=String(ref.path).split('/').map(encodeURIComponent).join('/');
  sbApi('/storage/v1/object/sign/diary-photos/'+enc,{method:'POST',body:{expiresIn:3600}}).then(function(r){
    if(r.ok && r.data && r.data.signedURL){
      EXP_C[id]={url:SB_URL+'/storage/v1'+r.data.signedURL, exp:Date.now()+3300*1000};
      var im=document.querySelector('[data-eid="'+id+'"] img');
      if(im) im.src=EXP_C[id].url;
    } else delete EXP_C[id];
  }).catch(function(){ delete EXP_C[id]; });
}
/* 로그인 상태면 표지 사진을 diary-photos/{uid}/exp/ 에 한 번 올려 둔다 */
async function expSeedPhotos(){
  if(!CLOUD.session || !EXP.items || EXP.loading) return;
  var ph=expPhotos(), todo=[];
  EXP.items.forEach(function(it){ if(it.cover && !ph[it.id]) todo.push(it); });
  if(!todo.length) return;
  var done=0;
  for(var i=0;i<todo.length;i++){
    var it=todo[i];
    try{
      var r=await fetch(it.cover,{cache:'force-cache'});
      if(!r.ok) continue;
      var blob=await r.blob();
      if(!/^image\//.test(blob.type||'')) continue;
      var small=await compressImage(new File([blob], it.id+'.jpg', {type:'image/jpeg'}), 480, 0.82);
      var path=CLOUD.uid+'/exp/'+it.id+'.jpg';
      var put=await sbPutPhotoBlob(path, small);
      if(put){
        if(!state.settings.expPhotos) state.settings.expPhotos={};
        state.settings.expPhotos[it.id]={path:path};
        done++;
      }
    }catch(e){}
  }
  if(done){ expTouch(); scheduleSave(); Cloud.pushProfile(); }
}
function expFeeShort(f){
  var s=String(f||'').replace(/\s+/g,' ').trim();
  if(!s) return '';
  if(/무료/.test(s) && s.length<=12) return s;
  var m=s.match(/(\d[\d,]*)\s*원/);
  if(m) return (s.indexOf('무료')>=0 && !/\d/.test(s.replace(m[0],'')))? '무료' : m[1]+'원'+(/[｜|]/.test(s)? '~':'');
  if(s.indexOf('무료')>=0) return '무료';
  if(s.length<=14) return s;
  return s.slice(0,13)+'…';
}
function expSortList(list, mode){
  mode=EXPCAT_SORT[mode]? mode : 'cat';
  var arr=list.slice();
  if(mode==='name'){
    arr.sort(function(a,b){ return String(a.t).localeCompare(String(b.t),'ko'); });
  } else if(mode==='region'){
    arr.sort(function(a,b){
      var ia=EXP_REGIONS.indexOf(a.region), ib=EXP_REGIONS.indexOf(b.region);
      if(ia<0) ia=99; if(ib<0) ib=99;
      if(ia!==ib) return ia-ib;
      return String(a.t).localeCompare(String(b.t),'ko');
    });
  } else if(mode==='star'){
    arr.sort(function(a,b){
      var sa=expIsStar(a.id)? 0:1, sb=expIsStar(b.id)? 0:1;
      if(sa!==sb) return sa-sb;
      return String(a.t).localeCompare(String(b.t),'ko');
    });
  }
  return arr;
}
function expCardHTML(it){
  var star=expIsStar(it.id), vis=expIsVisit(it.id);
  var src=expCoverURL(it);
  return '<div class="xcard" data-eid="'+esc(it.id)+'">'
    +'<button class="xcv" type="button" data-eopen="'+esc(it.id)+'" aria-label="'+esc(it.t+' 자세히 보기')+'">'
      +(src? '<img src="'+esc(src)+'" alt="'+esc(it.t)+'" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;expCoverFail(\''+esc(it.id)+'\',this)">' : '<span class="ph" aria-hidden="true">🧭</span>')
      +'<span class="k2">'+esc(it.cat)+' · '+esc(it.region)+'</span>'
    +'</button>'
    +'<div class="xbadges">'
      +'<button class="xb'+(star?' on':'')+'" type="button" data-estar="'+esc(it.id)+'" aria-pressed="'+(star?'true':'false')+'" aria-label="'+esc(it.t)+' 찜" title="찜">'+(star?'★':'☆')+'</button>'
      +'<button class="xb done'+(vis?' on':'')+'" type="button" data-evisit="'+esc(it.id)+'" aria-pressed="'+(vis?'true':'false')+'" aria-label="'+esc(it.t)+' 다녀옴" title="다녀옴">✓</button>'
    +'</div>'
    +'<div class="xrow">'
      +'<button class="xt" type="button" data-eopen="'+esc(it.id)+'">'+esc(it.t)+'</button>'
      +'<span class="xm">'+(vis? '<i>다녀옴</i> · ':'')+(it.fee? esc(expFeeShort(it.fee)) : esc(it.region))+'</span>'
    +'</div>'
  +'</div>';
}
function expCoverFail(id, img){
  var ref=expPhotos()[id];
  if(ref && ref.path && !img.__signed){ img.__signed=true; expSignCover(id); }
  else img.remove();
}
function renderExp(){
  var body=$('expBody'); if(!body) return;
  if(!EXP.items){
    if(EXP.fail){
      body.innerHTML='<div class="card x-empty"><b>체험 목록을 불러오지 못했어요</b>인터넷에 연결한 뒤 <button class="mini-btn" id="expRetry" type="button">다시 불러오기</button>를 눌러 주세요.</div>';
      var rb=$('expRetry');
      if(rb) rb.addEventListener('click', function(){ EXP.fail=false; renderExp(); });
      return;
    }
    if(!EXP.loading && kidOpen && kidTab==='exp'){
      body.innerHTML='<div class="card x-empty"><b>체험 목록을 불러오는 중…</b></div>';
      expLoad(function(){ renderExp(); if(EXP.items) expSeedPhotos(); });
    }
    return;
  }
  var all=EXP.items;
  var cat=state.settings.expCat||'', reg=state.settings.expRegion||'', only=!!state.settings.expStarOnly;
  var sort=state.settings.expSort||'cat';
  var counts={}, rcounts={}, starN=0;
  all.forEach(function(it){
    counts[it.cat]=(counts[it.cat]||0)+1;
    rcounts[it.region]=(rcounts[it.region]||0)+1;
    if(expIsStar(it.id)) starN++;
  });
  if(cat && !counts[cat]) cat='';
  if(reg && !rcounts[reg]) reg='';
  var sum=$('expSum');
  if(sum) sum.innerHTML='<b>🧭 '+all.length+'곳</b><span>'+(starN? '찜 '+starN+' · ':'')+'잠수네 체험 PDF '+all.reduce(function(n,it){ return n+(it.pdfs? it.pdfs.length:0); },0)+'개를 정리했어요</span>';
  var stb=$('expStarOnly');
  if(stb){ stb.classList.toggle('on', only); stb.setAttribute('aria-pressed', only?'true':'false'); }
  var cEl=$('expCat');
  if(cEl){
    var ch='<button class="lchip'+(cat?'':' on')+'" type="button" data-ecat="" aria-pressed="'+(cat?'false':'true')+'">전체 <b>'+all.length+'</b></button>';
    EXP_CATS.forEach(function(c){
      if(!counts[c]) return;
      ch+='<button class="lchip'+(cat===c?' on':'')+'" type="button" data-ecat="'+esc(c)+'" aria-pressed="'+(cat===c?'true':'false')+'">'+esc(c)+' <b>'+counts[c]+'</b></button>';
    });
    cEl.innerHTML=ch;
  }
  var rEl=$('expRegion');
  if(rEl){
    var rh='<button class="lchip'+(reg?'':' on')+'" type="button" data-eregion="" aria-pressed="'+(reg?'false':'true')+'">지역 전체</button>';
    EXP_REGIONS.forEach(function(r){
      if(!rcounts[r]) return;
      rh+='<button class="lchip'+(reg===r?' on':'')+'" type="button" data-eregion="'+esc(r)+'" aria-pressed="'+(reg===r?'true':'false')+'">'+esc(r)+' <b>'+rcounts[r]+'</b></button>';
    });
    rEl.innerHTML=rh;
  }
  var sel=$('expSort'); if(sel) sel.value=sort;
  var shown=all.filter(function(it){
    if(cat && it.cat!==cat) return false;
    if(reg && it.region!==reg) return false;
    if(only && !expIsStar(it.id)) return false;
    return true;
  });
  shown=expSortList(shown, sort);
  if(!shown.length){
    body.innerHTML='<div class="card x-empty"><b>'+(only? '찜한 체험이 아직 없어요' : '조건에 맞는 체험이 없어요')+'</b>'+(only? '카드 오른쪽 위 ☆를 눌러 찜해 두면 여기에 모여요.' : '다른 종류·지역을 골라 보세요.')+'</div>';
    return;
  }
  body.innerHTML='<div class="xg">'+shown.map(expCardHTML).join('')+'</div>';
}
function expToggleStar(id){
  var list=expStarList(), at=list.indexOf(id);
  if(at>=0) list.splice(at,1); else list.push(id);
  state.settings.expStar=list;
  expTouch(); scheduleSave(); Cloud.pushProfile(); renderExp();
  return at<0;
}
function expToggleVisit(id){
  var map=expVisitMap(), on=!map[id];
  if(on) map[id]=todayStr(); else delete map[id];
  state.settings.expVisit=map;
  expTouch(); scheduleSave(); Cloud.pushProfile(); renderExp();
  return on;
}
function expSyncBtn(id){
  Array.prototype.forEach.call(document.querySelectorAll('[data-estar="'+id+'"]'), function(b){
    var on=expIsStar(id);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on?'true':'false');
    b.textContent=on? '★':'☆';
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-evisit="'+id+'"]'), function(b){
    var on=expIsVisit(id);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on?'true':'false');
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-exstar="'+id+'"]'), function(b){
    var on=expIsStar(id);
    b.classList.toggle('on', on);
    b.textContent=on? '★ 찜함':'☆ 찜';
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-exvisit="'+id+'"]'), function(b){
    var on=expIsVisit(id);
    b.classList.toggle('on', on);
    b.textContent=on? '✅ 다녀옴':'✓ 다녀옴';
  });
}
function expSheetHTML(it){
  var star=expIsStar(it.id), vis=expIsVisit(it.id);
  var src=expCoverURL(it);
  var tags='<span class="xd-tag">'+esc(it.cat)+'</span><span class="xd-tag gray">'+esc(it.region)+'</span>';
  if(it.fee) tags+='<span class="xd-tag gray">'+esc(expFeeShort(it.fee))+'</span>';
  var pdfs=(it.pdfs||[]);
  return '<div class="grab"></div>'
    +'<div class="sheet-head"><h2>🧭 '+esc(it.t)+'</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    +'<div class="sheet-block">'
      +(src? '<div class="xd-cv"><img src="'+esc(src)+'" alt="'+esc(it.t)+'" referrerpolicy="no-referrer" onerror="this.onerror=null;expCoverFail(\''+esc(it.id)+'\',this)"></div>' : '')
      +'<div class="xd-tags">'+tags+'</div>'
      +'<div class="xd-act">'
        +(it.site? '<a class="site" href="'+esc(it.site)+'" target="_blank" rel="noopener noreferrer">▶️ 링크 열기</a>' : '')
        +(pdfs.length? '<a class="pdf" href="https://drive.google.com/file/d/'+esc(pdfs[0].id)+'/view" target="_blank" rel="noopener noreferrer">📄 원본 PDF</a>' : '')
      +'</div>'
      +'<div class="xd-act">'
        +'<button type="button" class="'+(star?'on':'')+'" data-exstar="'+esc(it.id)+'">'+(star?'★ 찜함':'☆ 찜')+'</button>'
        +'<button type="button" class="done '+(vis?'on':'')+'" data-exvisit="'+esc(it.id)+'">'+(vis?'✅ 다녀옴':'✓ 다녀옴')+'</button>'
      +'</div>'
      +((pdfs.length>1)? '<div class="xd-pdfs">원본 PDF '+pdfs.length+'개: '+pdfs.map(function(p,i){
          return '<a href="https://drive.google.com/file/d/'+esc(p.id)+'/view" target="_blank" rel="noopener noreferrer">'+(i+1)+'부</a>';
        }).join(' · ')+'</div>' : '')
      +'<div class="xd-body">'+memoBodyHTML(it.body||'', {id:'exp-'+it.id, photos:[]}, {openTitles:['기본 정보','어떤 곳인가요','핵심 꿀팁']})+'</div>'
    +'</div>';
}
function openExpSheet(id){
  var it=expById(id);
  if(!it){ toast('체험을 찾지 못했어요'); return; }
  openSheet(expSheetHTML(it), function(root){
    root.addEventListener('click', function(e){
      var st=e.target.closest('[data-exstar]');
      if(st){ e.preventDefault(); expToggleStar(st.getAttribute('data-exstar')); expSyncBtn(st.getAttribute('data-exstar')); return; }
      var vs=e.target.closest('[data-exvisit]');
      if(vs){ e.preventDefault(); expToggleVisit(vs.getAttribute('data-exvisit')); expSyncBtn(vs.getAttribute('data-exvisit')); return; }
    });
  }, 'exp-view');
}
function bindExp(){
  var cat=$('expCat');
  if(cat) cat.addEventListener('click', function(e){
    var b=e.target.closest('[data-ecat]'); if(!b) return;
    state.settings.expCat=b.getAttribute('data-ecat')||'';
    scheduleSave(); renderExp();
  });
  var reg=$('expRegion');
  if(reg) reg.addEventListener('click', function(e){
    var b=e.target.closest('[data-eregion]'); if(!b) return;
    state.settings.expRegion=b.getAttribute('data-eregion')||'';
    scheduleSave(); renderExp();
  });
  var only=$('expStarOnly');
  if(only) only.addEventListener('click', function(){
    state.settings.expStarOnly=!state.settings.expStarOnly;
    scheduleSave(); renderExp();
  });
  var sel=$('expSort');
  if(sel) sel.addEventListener('change', function(){
    state.settings.expSort=sel.value; scheduleSave(); renderExp();
  });
  var body=$('expBody');
  if(body) body.addEventListener('click', function(e){
    var st=e.target.closest('[data-estar]');
    if(st){ e.preventDefault(); expToggleStar(st.getAttribute('data-estar')); return; }
    var vs=e.target.closest('[data-evisit]');
    if(vs){ e.preventDefault(); expToggleVisit(vs.getAttribute('data-evisit')); return; }
    var op=e.target.closest('[data-eopen]');
    if(op){ e.preventDefault(); openExpSheet(op.getAttribute('data-eopen')); return; }
  });
}

function bindShelf(){
  var form=$('shelfForm');
  if(form) form.addEventListener('submit', function(e){ e.preventDefault(); });
  var tabs=$('shTabs');
  if(tabs) tabs.addEventListener('click', function(e){
    var b=e.target.closest('[data-sh]');
    if(!b) return;
    e.preventDefault();
    setShelfTab(b.getAttribute('data-sh'));
  });
  var subs=$('shSubTabs');
  if(subs) subs.addEventListener('click', function(e){
    var b=e.target.closest('[data-sub]');
    if(!b) return;
    e.preventDefault();
    setShelfSub(b.getAttribute('data-sub'));
  });
  var qi=$('shelfQuery');
  if(qi) qi.addEventListener('input', function(){ shelfQuery=qi.value||''; renderShelf(); });
  var add=$('shelfAdd');
  if(add) add.addEventListener('click', function(){ openCoverSearch(null, {shelf:true}); });
  var lang=$('shelfLang');
  if(lang) lang.addEventListener('click', function(e){
    var l=e.target.closest('[data-lang]');
    if(!l) return;
    e.preventDefault();
    state.settings.shelfLang=l.getAttribute('data-lang');
    shelfTouch(); renderShelf(); scheduleSave();
  });
  /* 🎬 영상 거르기 — 전체 / 유튜브 / 영화·시리즈 / 채널별 */
  var vfilter=$('shVideoFilter');
  if(vfilter) vfilter.addEventListener('click', function(e){
    var ch=e.target.closest('[data-vfilter]');
    if(!ch) return;
    e.preventDefault();
    var v=ch.getAttribute('data-vfilter');
    if(!/^(all|yt|movie|channel)$/.test(v)) return;
    state.settings.videoFilter=v;
    state.settings.videoGroup=(v==='channel')? 'channel':'title';
    shelfSel={}; shelfSelectMode=false;
    document.body.classList.remove('shelf-sel','sel-mode');
    shelfTouch(); renderShelf(); scheduleSave();
  });
  var sortSel=$('shelfSort');
  if(sortSel) sortSel.addEventListener('change', function(){
    state.settings.shelfSort=SHELF_SORTS[sortSel.value]? sortSel.value:'new';
    shelfTouch(); renderShelf(); scheduleSave();
  });
  var selBtn=$('shelfSelBtn');
  if(selBtn) selBtn.addEventListener('click', function(){
    if(shelfSelectMode){ shelfSelectMode=false; shelfSel={}; document.body.classList.remove('shelf-sel','sel-mode'); renderShelf(); return; }
    toggleShelfSelect();
  });
  var bar=$('shelfSelBar');
  if(bar) bar.addEventListener('click', function(e){
    var b=e.target.closest('[data-selact]');
    if(!b) return;
    e.preventDefault();
    var a=b.getAttribute('data-selact');
    if(a==='cancel'){ shelfSelectMode=false; shelfSel={}; document.body.classList.remove('shelf-sel','sel-mode'); renderShelf(); return; }
    if(a==='merge'){ openMergeSheet(); return; }
    if(a==='del'){
      var keys=selKeys();
      if(!keys.length){ toast('지울 카드를 먼저 골라 주세요'); return; }
      if(!window.confirm(keys.length+'개를 책장에서 지울까요?\n\n다이어리 기록과 사진은 그대로 남아요.')) return;
      var items=keys.map(findShelfItem).filter(Boolean);
      shelfDeleteItems(items);
      toast(items.length+'개를 책장에서 지웠어요', 2600);
      return;
    }
  });
  var body=$('shelfBody');
  /* #24 카드를 450ms 길게 누르면 맨 위로 올라가지 않고 그 자리에서 다중 선택 시작 */
  var lpTimer=null, lpKey='', lpX=0, lpY=0, lpFired=false;
  function lpStop(){ if(lpTimer){ clearTimeout(lpTimer); lpTimer=null; } }
  function lpClearPress(){ Array.prototype.forEach.call(document.querySelectorAll('.lp-on'), function(c){ c.classList.remove('lp-on'); }); }
  function lpFire(){
    lpTimer=null;
    lpClearPress();
    if(wishTypeOfSub()) return;
    if(shelfTab==='video' && state.settings.videoGroup==='channel'){
      toast('채널로 묶은 보기를 끄면 여러 개를 고를 수 있어요', 2600);
      return;
    }
    if(!lpKey) return;
    lpFired=true;
    if(!shelfSelectMode){
      shelfSelectMode=true;
      document.body.classList.add('shelf-sel','sel-mode');
      toast('길게 눌러 선택을 시작했어요 · 다른 카드도 눌러 보세요', 2400);
    }
    shelfSel[lpKey]=1;
    var y=window.scrollY||window.pageYOffset||0;
    renderShelf();
    window.scrollTo(0,y);
    try{ if(navigator.vibrate) navigator.vibrate(12); }catch(_e){}
    setTimeout(function(){ lpFired=false; }, 500);
  }
  if(body){
    body.addEventListener('pointerdown', function(e){
      if(e.target.closest('#shelfSelBar')) return;
      var card=e.target.closest('[data-bcard],[data-vidcard]');
      if(!card || shelfSelectMode) return;
      if(e.pointerType==='mouse' && e.button!==0) return;
      var key=card.getAttribute('data-bcard')||card.getAttribute('data-vidcard')||'';
      if(!key) return;
      lpStop();
      lpKey=key; lpX=e.clientX||0; lpY=e.clientY||0;
      card.classList.add('lp-on');
      lpTimer=setTimeout(lpFire, 450);
    }, {passive:true});
    body.addEventListener('pointermove', function(e){
      if(!lpTimer) return;
      if(Math.abs((e.clientX||0)-lpX)>9 || Math.abs((e.clientY||0)-lpY)>9){ lpStop(); lpClearPress(); }
    }, {passive:true});
    ['pointerup','pointercancel','pointerleave','dragstart'].forEach(function(t){
      body.addEventListener(t, function(){ lpStop(); lpClearPress(); }, {passive:true});
    });
    window.addEventListener('scroll', function(){ if(lpTimer){ lpStop(); lpClearPress(); } }, {passive:true});
    body.addEventListener('click', function(e){
      if(lpFired){ lpFired=false; e.preventDefault(); e.stopPropagation(); return; }
      var card=e.target.closest('[data-bcard],[data-vidcard]');
      var key=card? (card.getAttribute('data-bcard')||card.getAttribute('data-vidcard')) : '';
      if(card && shelfSelectMode){ e.preventDefault(); toggleSelKey(key); return; }
      var open=e.target.closest('[data-itemopen]');
      if(open){
        e.preventDefault();
        openItemSheet(open.getAttribute('data-itemopen'));
        return;
      }
      if(card){ e.preventDefault(); openItemSheet(key); }
    });
  }
  /* 카드 길게 누를 때 브라우저 메뉴(콜아웃) 막기 */
  if(!window.__shelfLpCtx){
    window.__shelfLpCtx=1;
    document.addEventListener('contextmenu', function(e){
      if(e.target.closest('[data-bcard],[data-vidcard],.rc-card,.memo-item')) e.preventDefault();
    });
  }
  /* 📌 위시리스트 — 버튼 줄이 카드 안으로 올라가 #view-shelf에서 한 번에 받는다 */
  var wb=$('view-shelf');
  if(wb) wb.addEventListener('click', function(e){
    if(e.target.closest('[data-wlink]')) return;    /* 바깥 링크는 새 탭으로 그대로 연다 */
    if(e.target.closest('[data-wishadd]')){ e.preventDefault(); openWishEditor(null); return; }
    if(e.target.closest('[data-wishsel]')){
      e.preventDefault();
      wishSelectMode=!wishSelectMode; wishSel={};
      document.body.classList.toggle('wish-sel', wishSelectMode);
      renderShelfWish();
      if(wishSelectMode) toast('카드를 눌러 여러 개를 고른 뒤 아래 버튼을 눌러 주세요', 2600);
      return;
    }
    if(e.target.closest('[data-wishjson]')){
      e.preventDefault();
      $('importInput').value='';
      $('importInput').click();
      toast('위시리스트 JSON 파일을 고르면 새 항목만 더해요', 3200);
      return;
    }
    var fo=e.target.closest('[data-wfold]');
    if(fo){ e.preventDefault(); wishFold=fo.getAttribute('data-wfold')||''; renderShelfWish(); return; }
    var act=e.target.closest('[data-wishact]');
    if(act){
      e.preventDefault();
      var a=act.getAttribute('data-wishact');
      if(a==='cancel'){ wishSelectMode=false; wishSel={}; document.body.classList.remove('wish-sel'); renderShelfWish(); return; }
      var ids=wishSelectedIds();
      if(!ids.length){ toast('카드를 먼저 골라 주세요'); return; }
      if(a==='del'){
        if(!window.confirm(ids.length+'개를 위시리스트에서 지울까요?')) return;
        var n=wishRemove(ids);
        renderShelfWish();
        toast(n+'개를 지웠어요', 2400);
        return;
      }
      if(a==='move'){ openWishMove(ids); return; }
      return;
    }
    var card=e.target.closest('[data-wcard]');
    var open=e.target.closest('[data-wopen]');
    var id=open? open.getAttribute('data-wopen') : (card? card.getAttribute('data-wcard'):'');
    if(card && wishSelectMode){
      e.preventDefault();
      if(wishSel[id]) delete wishSel[id]; else wishSel[id]=1;
      renderShelfWish();
      return;
    }
    if(id){ e.preventDefault(); openWishSheet(id); }
  });
  /* 📝 메모장 — 목록 → 메모 페이지 */
  /* #27 메모 카드를 450ms 길게 누르면 그 자리에서 순서 바꾸기 모드 */
  var mlpTimer=null, mlpId='', mlpX=0, mlpY=0, mlpFired=false;
  function mlpStop(){ if(mlpTimer){ clearTimeout(mlpTimer); mlpTimer=null; } }
  function mlpClear(){ Array.prototype.forEach.call(document.querySelectorAll('.memo-item.lp-on'), function(c){ c.classList.remove('lp-on'); }); }
  var mb=$('view-memo');
  if(mb){
    mb.addEventListener('pointerdown', function(e){
      if(e.target.closest('.mi-pin,.mi-ord,.mp-pin,button[data-memomove],button[data-memoorderdone]')) return;
      var card=e.target.closest('[data-memocard]');
      if(!card || memoOrderMode || memoOpenId) return;
      if(e.pointerType==='mouse' && e.button!==0) return;
      var id=card.getAttribute('data-memocard')||'';
      if(!id) return;
      mlpStop();
      mlpId=id; mlpX=e.clientX||0; mlpY=e.clientY||0;
      card.classList.add('lp-on');
      mlpTimer=setTimeout(function(){
        mlpTimer=null;
        mlpClear();
        mlpFired=true;
        try{ if(navigator.vibrate) navigator.vibrate(12); }catch(_e){}
        memoOrderEnter();
        setTimeout(function(){ mlpFired=false; }, 500);
      }, 450);
    }, {passive:true});
    mb.addEventListener('pointermove', function(e){
      if(!mlpTimer) return;
      if(Math.abs((e.clientX||0)-mlpX)>9 || Math.abs((e.clientY||0)-mlpY)>9){ mlpStop(); mlpClear(); }
    }, {passive:true});
    ['pointerup','pointercancel','pointerleave','dragstart'].forEach(function(t){
      mb.addEventListener(t, function(){ mlpStop(); mlpClear(); }, {passive:true});
    });
  }
  if(mb) mb.addEventListener('click', function(e){
    if(mlpFired){ mlpFired=false; e.preventDefault(); e.stopPropagation(); return; }
    if(e.target.closest('[data-memoorderdone]')){ e.preventDefault(); memoOrderExit(); return; }
    var mv=e.target.closest('[data-memomove]');
    if(mv){ e.preventDefault(); memoMove(mv.getAttribute('data-id')||'', mv.getAttribute('data-memomove')||'up'); return; }
    var pn=e.target.closest('[data-memopin]');
    if(pn){
      e.preventDefault();
      var pid2=pn.getAttribute('data-memopin')||'';
      var pm=memoById(pid2);
      if(pm) memoSetPinned(pid2, !pm.pinned);
      return;
    }
    var mo=e.target.closest('[data-memophoto]');
    if(mo){
      e.preventDefault();
      var mp=memoById(mo.getAttribute('data-memophoto'));
      if(!mp) return;
      openLightbox((mp.photos||[]).slice(), parseInt(mo.getAttribute('data-idx'),10)||0);
      return;
    }
    var fold=e.target.closest('[data-mefold]');
    if(fold){ e.preventDefault(); memoFold=fold.getAttribute('data-mefold')||''; renderMemo(); return; }
    if(e.target.closest('[data-memoback]')){ e.preventDefault(); closeMemoPage(); return; }
    var op=e.target.closest('[data-memoopen]');
    if(op){
      e.preventDefault();
      if(memoOrderMode){ toast('순서를 바꾸는 중이에요 · ✓ 순서 저장을 눌러 주세요', 2200); return; }
      openMemoPage(op.getAttribute('data-memoopen'));
      return;
    }
    var ed=e.target.closest('[data-memoedit]');
    if(ed){ e.preventDefault(); openMemoEditor(ed.getAttribute('data-memoedit')); return; }
    var pc=e.target.closest('[data-memopic]');
    if(pc){ e.preventDefault(); openMemoEditor(pc.getAttribute('data-memopic'), {pickPhoto:true}); return; }
    var dl=e.target.closest('[data-memodel]');
    if(dl){ e.preventDefault(); memoDelete(dl.getAttribute('data-memodel')); return; }
  });
  var memoAddBtn=$('memoAdd');
  if(memoAddBtn) memoAddBtn.addEventListener('click', function(){ openMemoEditor(null); });
}

/* ────────────────────────────── events ────────────────────────────── */
function bindEvents(){
  bindHistory();
  bindKeyboardFix();
  bindHeaderCollapse();
  /* 달력 */
  $('calGrid').addEventListener('click', function(e){
    var b=e.target.closest('[data-date]');
    if(!b) return;
    selectDate(b.getAttribute('data-date'));
  });
  Array.prototype.forEach.call(document.querySelectorAll('.cal-nav'), function(btn){
    btn.addEventListener('click', function(){
      var n=parseInt(btn.getAttribute('data-nav'),10)||0;
      shiftMonth(n);
    });
  });
  $('calToggle').addEventListener('click', function(){
    state.settings.calCollapsed=!state.settings.calCollapsed;
    renderCalendar();
    saveNow();
  });
  $('btnToday').addEventListener('click', function(){
    selectDate(todayStr());
    toast('오늘로 이동했어요');
  });

  /* 탭 */
  var recTab=$('tabRecord');
  if(recTab) recTab.addEventListener('click', function(){
    if(activeTab==='write' || activeTab==='read'){ switchTab(activeTab==='write'? 'read':'write'); return; }
    switchTab(recordLast||'write');
  });
  if($('tabShelf')) $('tabShelf').addEventListener('click', function(){ switchTab('shelf'); });
  if($('tabMemo')) $('tabMemo').addEventListener('click', function(){ switchTab('memo'); });
  if($('tabFood')) $('tabFood').addEventListener('click', function(){ switchTab('food'); });
  bindExp();
  bindShelf();

  /* 🧒 래니😚 — 성장·메모장 페이지 */
  var pbtn=$('profileBtn');
  if(pbtn) pbtn.addEventListener('click', function(){ showKidPage('growth'); });
  var kidTabs=document.querySelector('.kid-tabs');
  if(kidTabs) kidTabs.addEventListener('click', function(e){
    var b=e.target.closest('[data-kid]');
    if(!b) return;
    var t=kidTabName(b.getAttribute('data-kid'));
    if(kidOpen && t===kidTab) return;
    kidTab=t;
    if(t==='memo' || t==='exp') memoOpenId='';
    renderKid();
    histReplaceNav();
    kidScrollTop();
  });
  var kback=$('kidBack');
  if(kback) kback.addEventListener('click', function(){ closeKidPage(); });
  var gpane=$('kidPaneGrowth');
  if(gpane) gpane.addEventListener('click', function(e){
    var k=e.target.closest('[data-gkind]');
    if(k){ growthKind=(k.getAttribute('data-gkind')==='w')?'w':'h'; renderGrowth(); return; }
    var ed=e.target.closest('[data-gedit]');
    if(ed){ openGrowthEditor(ed.getAttribute('data-gedit')); return; }
    var dl=e.target.closest('[data-gdel]');
    if(dl){ deleteGrowth(dl.getAttribute('data-gdel')); return; }
  });
  var gadd=$('growthAdd');
  if(gadd) gadd.addEventListener('click', function(){ openGrowthEditor(''); });
  var gchart=$('growthChart');
  if(gchart) gchart.addEventListener('click', growthChartClick);

  /* 보기·쓰기 상단 미니 달력 (+ #59 초기화, #61 PC 사이드바) */
  var miniCalClick=function(e){
    var d=e.target.closest('[data-mcdate]');
    if(d){ selectDate(d.getAttribute('data-mcdate')); return; }
    var n=e.target.closest('[data-mc]');
    if(n){ shiftMonth(parseInt(n.getAttribute('data-mc'),10)||0); return; }
    if(e.target.closest('[data-mcreset]')){ return; }   /* #86 초기화 버튼 없어짐 */
    if(e.target.closest('[data-pcprev]')){ selectDate(addDays(selected,-1)); return; }
    if(e.target.closest('[data-pcnext]')){ selectDate(addDays(selected,1)); return; }
    if(e.target.closest('[data-pcstar]')){ toggleDayStar(selected); if(activeTab==='read') renderRead(); else renderWrite(); renderPcSide(); return; }
    if(e.target.closest('[data-pctoday]')){ selectDate(todayStr()); toast('오늘로 이동했어요'); return; }
  };
  var vcal=$('vtCal'); if(vcal) vcal.addEventListener('click', miniCalClick);
  var wcal=$('wtCal'); if(wcal) wcal.addEventListener('click', miniCalClick);
  var pcal=$('pcSide'); if(pcal) pcal.addEventListener('click', miniCalClick);
  var todayW=$('btnTodayW');
  if(todayW) todayW.addEventListener('click', function(){ selectDate(todayStr()); toast('오늘로 이동했어요'); });

  /* 🍳 음식 · 레시피 */
  var foodView=$('view-food');
  if(foodView) foodView.addEventListener('click', function(e){
    var cookNow=e.target.closest('[data-rcook]');
    if(cookNow){ e.preventDefault(); e.stopPropagation(); recipeCookToday(cookNow.getAttribute('data-rcook')); return; }
    if(e.target.closest('[data-rlink]')) return;   /* 링크는 새 탭으로 */
    var fo=e.target.closest('[data-refold]');
    if(fo){ e.preventDefault(); recipeFold=fo.getAttribute('data-refold')||''; renderFood(); return; }
    var op=e.target.closest('[data-ropen]');
    if(op){ e.preventDefault(); openRecipeSheet(op.getAttribute('data-ropen')); return; }
  });
  var foodAdd=$('recipeAdd');
  if(foodAdd) foodAdd.addEventListener('click', function(){ openRecipeEditor(null); });
  var rsort=$('recipeSort');
  if(rsort){
    rsort.value=recipeSortMode();
    rsort.addEventListener('change', function(){ setRecipeSort(rsort.value); });
  }

  /* 날짜 이동 */
  if($('prevDay')) $('prevDay').addEventListener('click', function(){ selectDate(addDays(selected,-1)); });
  if($('nextDay')) $('nextDay').addEventListener('click', function(){ selectDate(addDays(selected,1)); });
  var vtPrev=$('vtPrevDay'), vtNext=$('vtNextDay'), todayR=$('btnTodayR');
  if(vtPrev) vtPrev.addEventListener('click', function(){ selectDate(addDays(selected,-1)); });
  if(vtNext) vtNext.addEventListener('click', function(){ selectDate(addDays(selected,1)); });
  if(todayR) todayR.addEventListener('click', function(){ selectDate(todayStr()); toast('오늘로 이동했어요'); });

  /* 섹션 입력 */
  $('sections').addEventListener('input', function(e){
    var t=e.target;
    var art=t.closest ? t.closest('[data-cat]') : null;
    if(!art || !current) return;
    var cid=art.getAttribute('data-cat');
    if(t.classList && t.classList.contains('sec-text')){
      t.__edited=true;     /* #130 아직 저장 글자로 안 넘어간 편집이 있는 편집창 */
      var secCb=ensureSec(cid);
      if(secCb) checklistConvert(t, secCb.p);
      dividerConvert(t);
      syncSectionText(t);
      return;
    }
    if(t.classList && t.classList.contains('tin')){
      var sec2=ensureSec(cid); if(!sec2) return;
      var hIn=art.querySelector('[data-field="h"]');
      var mIn=art.querySelector('[data-field="m"]');
      var h=parseInt(hIn.value,10); if(isNaN(h)||h<0) h=0; if(h>99) h=99;
      var mm=parseInt(mIn.value,10); if(isNaN(mm)||mm<0) mm=0; if(mm>59) mm=59;
      if(hIn.value!=='' && String(h)!==hIn.value && parseInt(hIn.value,10)>99) hIn.value=h;
      if(mIn.value!=='' && parseInt(mIn.value,10)>59) mIn.value=mm;
      sec2.m=h*60+mm;
      Array.prototype.forEach.call(art.querySelectorAll('.chip[data-min]'), function(ch){
        ch.classList.toggle('on', (parseInt(ch.getAttribute('data-min'),10)||0)===sec2.m);
      });
      art.classList.toggle('is-filled', hasContent(sec2));
      markEdited();
    }
  });

  /* #40 리치 편집기 — 한글 조합·줄바꿈·사진 코드 보호 · 붙여넣기 */
  $('sections').addEventListener('keydown', function(e){
    var ed=e.target.closest? e.target.closest('.sec-text') : null;
    if(!ed) return;
    richEditorKey(e, ed, 'section');
  });
  $('sections').addEventListener('paste', function(e){
    var ed=e.target.closest? e.target.closest('.sec-text') : null;
    if(!ed) return;
    var cd=e.clipboardData||window.clipboardData;
    var imgs=clipboardImages(cd);
    if(imgs.length){ e.preventDefault(); pastePhotosToSection(ed, imgs); return; }
    var txt=cd? String(cd.getData('text/plain')||'') : '';
    var html=cd? String(cd.getData('text/html')||'') : '';
    e.preventDefault();
    /* #66 HTML 클립보드면 굵게·밑줄·글자색만 골라 그대로 넣는다(배경·글꼴은 버림) */
    if(html && /<(b|strong|u|ins|span|font|p|div|li|h[1-6]|br)\b/i.test(html)){
      var base='';
      try{ base=rgbToHex6(window.getComputedStyle(ed).color)||''; }catch(_){}
      var made=diaryPasteFrag(html, base);
      if(made && !made.empty && richInsertFrag(ed, made.frag)){ syncSectionText(ed); return; }
    }
    if(txt) richInsertText(ed, txt);
    syncSectionText(ed);
  });
  ['compositionstart','compositionend'].forEach(function(ev){
    $('sections').addEventListener(ev, function(e){
      var ed=e.target.closest? e.target.closest('.sec-text') : null;
      if(!ed) return;
      ed.__composing=(ev==='compositionstart');
      if(ev==='compositionend') setTimeout(function(){ if(ed.isConnected) syncSectionText(ed); }, 0);
    }, true);
  });
  /* #92 안드로이드 한글 키보드 — 조합 중 Enter 는 keydown 이 229 로 와서 우리가 잡지 못한다.
     그래서 beforeinput 의 줄바꿈도 같은 richInsertText 로 보내 <br> 을 하나만 만든다.
     (조합 중(e.isComposing)이면 브라우저에 맡기고, 조합이 끝난 뒤 세는 규칙이 filler <br> 을 건너뛴다) */
  function richBeforeInput(e){
    var ed=e.target.closest? e.target.closest('.sec-text') : null;
    if(!ed) return;
    var it=String(e.inputType||'');
    if(it!=='insertLineBreak' && it!=='insertParagraph') return;
    if(e.isComposing || ed.__composing) return;
    e.preventDefault();
    if(bxEnterEscape(ed)){ syncSectionText(ed); return; }   /* #167 네모칸 맨 끝 빈 줄 → 상자 밖 */
    richEnterBreakOut(ed);   /* #149 취소선 안쪽에서 줄이 바뀌지 않게 */
    richInsertText(ed, '\n');
    syncSectionText(ed);
  }
  $('sections').addEventListener('beforeinput', richBeforeInput);
  /* 서식 버튼을 눌러도 편집창 선택이 풀리지 않게 + #119 선택을 누르기 전에 기억 */
  $('sections').addEventListener('mousedown', function(e){
    var row=e.target.closest? e.target.closest('.fmt-row') : null;
    if(!row) return;
    try{
      richRememberRange();
      var s0=window.getSelection();
      var art0=row.closest('[data-cat]');
      var ed0=art0? art0.querySelector('.sec-text') : null;
      if(s0 && s0.rangeCount && ed0){
        var r0=s0.getRangeAt(0);
        if(!r0.collapsed && ed0.contains(r0.commonAncestorContainer)) lastRichRange=r0.cloneRange();
      }
    }catch(_){}
    e.preventDefault();
  }, true);
  /* #121 양식·루틴 — 짧게 누르면 바로 넣기, 길게 누르면 설정 */
  $('sections').addEventListener('pointerdown', qTapStart, true);
  document.addEventListener('pointermove', qTapMove, true);
  document.addEventListener('pointerup', qTapEnd, true);
  document.addEventListener('pointercancel', function(){ qTapCancel(); }, true);
  /* #132 스크롤이 시작되면(페이지·안쪽 상자 어디든) 바로 취소 — 스크롤하다 루틴이 눌리는 일을 막는다 */
  document.addEventListener('scroll', function(){ if(qTap.btn) qTapCancel(); }, true);
  window.addEventListener('scroll', function(){ if(qTap.btn) qTapCancel(); }, {passive:true});
  document.addEventListener('touchstart', function(e){
    qTapTouch=(qTap.btn && e.touches && e.touches.length===1)? {x:e.touches[0].clientX, y:e.touches[0].clientY} : null;
  }, {passive:true, capture:true});
  document.addEventListener('touchmove', function(e){
    if(!qTap.btn || !qTapTouch || !e.touches || !e.touches[0]) return;
    if(Math.abs(e.touches[0].clientX-qTapTouch.x)>6 || Math.abs(e.touches[0].clientY-qTapTouch.y)>6) qTapCancel();
  }, {passive:true, capture:true});
  $('sections').addEventListener('contextmenu', function(e){
    var b=e.target.closest? e.target.closest('[data-act="routine"],[data-act="template"]') : null;
    if(!b) return;
    e.preventDefault();
    qTapSuppress=Date.now();
    qTapOpenSettings(b);
  });

  /* 빈 영역 카드 — 누르거나 포커스하면 그 카드만 펼친다 */
  $('sections').addEventListener('pointerdown', function(e){
    var art=e.target.closest? e.target.closest('.sec.slim') : null;
    if(art) openSlimCard(art);
  }, true);
  $('sections').addEventListener('focusin', function(e){
    var art=e.target.closest? e.target.closest('.sec.slim') : null;
    if(art) openSlimCard(art);
  });
  /* #62·#63 본문 사진 끌어서 옮기기 · 모서리 크기 조절 */
  bindPhotoDragDrop();
  /* #167 네모칸 바깥 커서·잡아서 옮기기 */
  bindBoxDrag();

  /* #163 체크 상자 — 누르는 순간의 커서·스크롤을 먼저 기억해 둔다.
     contenteditable 안의 contenteditable=false 상자를 탭하면 크롬이 커서를 편집장 맨 앞으로 옮기기 때문에,
     click 단계에서 읽으면 이미 0 번이다. pointerdown(기본 동작 전)에서 잡아야 한다. */
  window.__cbTap=null;
  function cbChipOf(e){ return (e.target && e.target.closest)? e.target.closest('.sec-text .cb-g') : null; }
  function cbMemoTake(e){
    var chip=cbChipOf(e);
    if(!chip) return;
    if(window.__cbTap && window.__cbTap.chip===chip && Date.now()-window.__cbTap.at<700) return;   /* 첫 이벤트(기본 동작 전) 값만 쓴다 */
    var ed=chip.closest('.sec-text');
    if(!ed) return;
    var sc=ed.closest('.sec-scroll');
    var off=null;
    try{
      var sel=window.getSelection();
      var r=(sel && sel.rangeCount)? sel.getRangeAt(0) : null;
      if(r && ed.contains(r.startContainer)) off=richCaretOffset(ed);
    }catch(err){ off=null; }
    if(off==null){
      /* 커서가 이 편집장에 없었으면 방금 누른 상자 바로 뒤에 두는 게 자연스럽다 */
      try{
        var p=chip.parentNode, idx=0;
        for(var i=0;i<p.childNodes.length;i++){ if(p.childNodes[i]===chip){ idx=i; break; } }
        var res=richTextFromEl(ed, {caret:{node:p, off:idx+1}});
        off=(res && res.caretAt!=null)? res.caretAt : null;
      }catch(err2){ off=null; }
    }
    window.__cbTap={chip:chip, ed:ed, off:off, y:(window.scrollY||0), sc:(sc? sc.scrollTop:0), at:Date.now()};
    window.__cbTapAt=Date.now();   /* 체크 상자 탭 — 자판용 `가운데로 스크롤`은 건너뛴다 */
  }
  $('sections').addEventListener('pointerdown', cbMemoTake, true);
  $('sections').addEventListener('touchstart', cbMemoTake, true);
  $('sections').addEventListener('mousedown', cbMemoTake, true);

  /* 섹션 클릭 */
  $('sections').addEventListener('click', function(e){
    /* #50 체크 상자를 눌러 체크/해제 */
    var cbx=e.target.closest? e.target.closest('.sec-text .cb-g') : null;
    if(cbx){
      e.preventDefault(); e.stopPropagation();
      window.__cbTapAt=Date.now();   /* #163 — 이 탭으로 생긴 focusin 의 자판 스크롤을 건너뛴다 */
      var edCb=cbx.closest('.sec-text');
      if(edCb){
        var artCb=edCb.closest('[data-cat]');
        var cidCb=artCb? artCb.getAttribute('data-cat') : '';
        var nCb=Array.prototype.indexOf.call(edCb.querySelectorAll('.cb-g'), cbx)+1;
        var tapCb=(window.__cbTap && window.__cbTap.chip===cbx && Date.now()-window.__cbTap.at<2500)? window.__cbTap : null;
        var yTap=tapCb? tapCb.y : (window.scrollY||0);
        var scTap=edCb.closest('.sec-scroll'), topTap=tapCb? tapCb.sc : (scTap? scTap.scrollTop : 0);
        var offTap=tapCb? tapCb.off : null;
        checklistToggleChip(cbx, edCb, function(ed, next, chipCb){
          syncSectionText(ed);
          var secCb=cidCb? ensureSec(cidCb) : null;
          if(next===2 && secCb && current) carryOverSkip(current.date, cidCb, String(secCb.t||''), nCb);
          /* #147·#163 편집장을 통째로 다시 그리지 않는다. ✕ 줄의 취소선도 그 줄에서만 바꾸고,
             커서는 누르기 직전(또는 그 상자 바로 뒤)으로, 스크롤은 누르기 직전 자리로 돌려 둔다. */
          var didInPlace=cbSetSkipVisual(ed, chipCb||cbx, next===2);
          if(!didInPlace && secCb){
            ed.innerHTML=richHTML(secCb.t, secCb.p, {layout:secLayout(secCb), phzoom:true});
            autoGrow(ed);
          }
          /* 커서 되돌리기 — 먼저 기억한 자리로, 그것도 안 되면 방금 누른 상자 바로 뒤로 */
          var restored=false;
          if(offTap!=null && offTap>0){ try{ restored=richSetCaretByOffset(ed, offTap); }catch(err){ restored=false; } }
          if(!restored){
            var chipNow=ed.querySelectorAll('.cb-g')[nCb-1];
            if(chipNow){
              try{
                var nrCb=document.createRange(); nrCb.setStartAfter(chipNow); nrCb.collapse(true);
                var selCb=window.getSelection(); selCb.removeAllRanges(); selCb.addRange(nrCb);
              }catch(err2){}
            }
          }
          try{ autoGrow(ed); markScrollable(); }catch(err3){}
          if(scTap){ scTap.scrollTop=topTap; }
          if((window.scrollY||0)!==yTap) window.scrollTo(0, yTap);
          var reScroll=function(){
            if(scTap) scTap.scrollTop=topTap;
            if((window.scrollY||0)!==yTap) window.scrollTo(0, yTap);
          };
          try{ requestAnimationFrame(reScroll); }catch(errR){} 
          setTimeout(reScroll, 70);
        });
        window.__cbTap=null;
      }
      return;
    }
    /* #42 본문 안 사진 칩의 조작 버튼 (회전·삭제·제목) */
    var ph=e.target.closest? e.target.closest('[data-phact]') : null;
    if(ph){
      e.preventDefault(); e.stopPropagation();
      var artP=ph.closest('[data-cat]'), cidP=artP? artP.getAttribute('data-cat') : null;
      var nP=parseInt(ph.getAttribute('data-n'),10)||0;
      var secP=(current && cidP && current.sections[cidP]) || null;
      var pidP=(secP && nP)? (secP.p||[])[nP-1] : '';
      var aP=ph.getAttribute('data-phact');
      if(!cidP || !pidP) return;
      if(aP==='rot'){
        if(ph.disabled) return;
        ph.disabled=true;
        rotatePhoto(pidP, {folder:'entry'}).then(function(ok){
          if(ok){ refreshAfterRotate(pidP); toast('사진을 90도 돌렸어요 ↺'); }
          else if(ph) ph.disabled=false;
        });
        return;
      }
      if(aP==='del'){ removePhoto(cidP, pidP); return; }
      if(aP==='crop'){ openCropSheet(cidP, pidP); return; }
      if(aP==='title'){ editVideoTitle(cidP, pidP); return; }
      if(aP==='zoom'){
        /* #100·#101 칩에서 바로 크게 보기 → 좌우 스와이프로 영역의 다른 사진 */
        var allP=(secP.p||[]).filter(function(id){ return PhotoCache.has(id); });
        var zi=allP.indexOf(pidP);
        if(allP.length) openLightbox(allP, zi<0? 0 : zi);
        return;
      }
      return;
    }
    var act=e.target.closest('[data-act]');
    if(!act) return;
    var art=act.closest('[data-cat]');
    var cid=art? art.getAttribute('data-cat') : null;
    var a=act.getAttribute('data-act');
    if(a==='photo'){
      e.preventDefault();
      pendingPhotoCat=cid;
      $('photoInput').value='';
      $('photoInput').click();
      return;
    }
    if(a==='secstar'){ e.preventDefault(); toggleSecStar(current? current.date : selected, cid, act); return; }
    if(a==='cropphoto'){ e.preventDefault(); openCropSheet(cid, act.getAttribute('data-pid')); return; }
    if(a==='book'){
      e.preventDefault();
      openCoverSearch(cid, {});
      return;
    }
    if(a==='poster'){
      e.preventDefault();
      openCoverSearch(cid, {mode:'movie'});
      return;
    }
    if(a==='youtube'){
      e.preventDefault();
      openYouTube(cid);
      return;
    }
    if(a==='pgset'){ e.preventDefault(); setSectionPg(cid, act.getAttribute('data-pgmode')); return; }
    if(a==='pgpin'){ e.preventDefault(); setSectionPin(cid, act.getAttribute('aria-pressed')!=='true'); return; }
    if(a==='swapmode'){
      e.preventDefault();
      if(!cid) return;
      if(swapOpen[cid]){ swapOpen[cid]=false; delete swapPick[cid]; }
      else swapOpen[cid]=true;
      renderSectionsKeepY();
      return;
    }
    if(a==='swapsel'){
      e.preventDefault();
      if(!cid) return;
      var pickIdx=parseInt(act.getAttribute('data-idx'),10);
      if(!(pickIdx>=0)) return;
      var was=swapPick[cid];
      if(was==null || was===pickIdx){ if(was===pickIdx) delete swapPick[cid]; else swapPick[cid]=pickIdx; renderSectionsKeepY(); }
      else swapPhotos(cid, was, pickIdx);
      return;
    }
    if(a==='swapdone'){
      e.preventDefault();
      if(cid){ delete swapPick[cid]; swapOpen[cid]=false; }
      renderSectionsKeepY();
      return;
    }
    if(a==='fmt'){
      e.preventDefault();
      applyFmt(art, cid, act.getAttribute('data-fmt'), act.getAttribute('data-color')||'');
      syncAaChips(art.querySelector('.sec-text'), act.closest('.fmt-row'));
      return;
    }
    if(a==='color'){
      e.preventDefault();
      openColorPop(act, false);
      return;
    }
    if(a==='callout'){
      e.preventDefault();
      var edC=art.querySelector('.sec-text');
      if(!edC) return;
      insertCallout(edC);
      syncSectionText(edC);
      return;
    }
    if(a==='template'){
      e.preventDefault();
      if(Date.now()-qTapSuppress<700) return;   /* #121 방금 짧게/길게 눌러 처리했다 */
      openTemplateSheet(cid);
      return;
    }
    if(a==='routine'){
      e.preventDefault();
      if(Date.now()-qTapSuppress<700) return;
      openRoutineSheet(cid);
      return;
    }
    if(a==='addtime'){
      e.preventDefault();
      var add=parseInt(act.getAttribute('data-add'),10)||0;
      var sAdd=ensureSec(cid);
      if(!sAdd || !add) return;
      var cap=99*60+59;
      sAdd.m=Math.min((Number(sAdd.m)||0)+add, cap);
      updateTimeUI(art, sAdd.m);
      act.classList.add('tap');
      setTimeout(function(){ act.classList.remove('tap'); }, 180);
      markEdited();
      return;
    }
    if(a==='preset'){
      var m=parseInt(act.getAttribute('data-min'),10)||0;
      var sec=ensureSec(cid);
      if(!sec) return;
      sec.m=m;
      updateTimeUI(art, m);
      markEdited();
      return;
    }
    if(a==='rotphoto'){
      e.preventDefault();
      var rpid=act.getAttribute('data-pid');
      if(!rpid || act.disabled) return;
      act.disabled=true;
      rotatePhoto(rpid, {folder:'entry'}).then(function(ok){
        if(ok){ refreshAfterRotate(rpid); toast('사진을 90도 돌렸어요 ↺'); }
        else if(act) act.disabled=false;
      });
      return;
    }
    if(a==='delphoto'){
      e.preventDefault();
      removePhoto(cid, act.getAttribute('data-pid'));
      return;
    }
    if(a==='markphoto'){
      e.preventDefault();
      var pn=parseInt(act.getAttribute('data-n'),10)||0;
      var psec=ensureSec(cid);
      if(!psec || !pn) return;
      var ppos=markPositionFor(cid, psec);
      var pafter=insertPhotoMark(cid, pn, ppos);
      markEdited();
      renderSections();
      if(pafter!=null) focusEditorCaret(cid, pafter, pn);
      return;
    }
    if(a==='unmarkphoto'){
      e.preventDefault();
      removePhotoMarkText(cid, parseInt(act.getAttribute('data-n'),10)||0);
      return;
    }
    if(a==='edittitle'){
      e.preventDefault();
      editVideoTitle(cid, act.getAttribute('data-pid'));
      return;
    }
    if(a==='viewphoto'){
      var pids=String(act.getAttribute('data-pids')||'').split(',').filter(Boolean);
      openLightbox(pids, parseInt(act.getAttribute('data-idx'),10)||0);
      return;
    }
  });

  /* 사진 선택 */
  $('photoInput').addEventListener('change', function(e){
    var files=Array.prototype.slice.call(e.target.files||[]);
    e.target.value='';
    if(recipePhotoPick && sheetEl && sheetEl.querySelector('[data-rcphoto]')){ handleRecipePhoto(files); return; }
    if(memoDraft && sheetEl && sheetEl.querySelector('#memoBodyIn')){ handleMemoPhotoFiles(files); return; }
    handlePhotoFiles(files);
  });

  /* 글 커서 위치 기억 — 사진·표지를 커서 자리에 넣기 위해 */
  ['keyup','mouseup','select','focusin','click','input'].forEach(function(ev){
    $('sections').addEventListener(ev, function(e){ noteCaretFrom(e.target); }, true);
  });
  /* #53 사진·표지·포스터·유튜브 버튼을 누르는 순간의 커서를 얼려 둔다 */
  ['pointerdown','mousedown','touchstart'].forEach(function(ev){
    $('sections').addEventListener(ev, function(e){
      var t0=e.target;
      if(!t0 || !t0.closest) return;
      /* #52 삭제 버튼을 누르기 전에 편집창에 커서가 있었는지 기억 */
      var d0=t0.closest('[data-phact="del"],[data-act="delphoto"],[data-act="unmarkphoto"]');
      if(d0){
        var artD=d0.closest('[data-cat]');
        if(artD){
          var edD=artD.querySelector('.sec-text');
          delFocus[artD.getAttribute('data-cat')]=!!(edD && document.activeElement===edD);
        }
        return;
      }
      var b=t0.closest('[data-act="photo"],[data-act="book"],[data-act="poster"],[data-act="youtube"],[data-act="markphoto"]');
      if(!b) return;
      var art=b.closest('[data-cat]');
      if(art) freezeCaretFor(art.getAttribute('data-cat'), art);
    }, true);
  });
  /* 커서가 움직이는 동안에도 마지막 자리를 계속 기억한다 (모달·파일 선택기 뒤에도 남도록) */
  document.addEventListener('selectionchange', function(){
    clearTimeout(caretTrackTimer);
    caretTrackTimer=setTimeout(function(){
      var ae=document.activeElement;
      if(!ae || !ae.classList || !ae.classList.contains('sec-text')) return;
      if(!$('appRoot') || $('appRoot').hidden) return;
      noteCaretFrom(ae);
    }, 140);
  });

  /* 하단 버튼 */
  $('btnAddCat').addEventListener('click', openCatManager);
  $('btnSettings').addEventListener('click', openSettings);
  /* #60 하단 바의 `📖 보기` ↔ 보기 화면의 `📝 기록` */
  if($('btnToRead')) $('btnToRead').addEventListener('click', function(){ switchTab('read'); });
  if($('btnToWrite')) $('btnToWrite').addEventListener('click', function(){ switchTab('write'); });
  /* #130 저장 버튼 */
  if($('btnSaveW')) $('btnSaveW').addEventListener('click', function(e){ e.preventDefault(); doSaveUser(); });
  /* #61 PC 단축키 — Ctrl/⌘+S 저장 */
  document.addEventListener('keydown', function(e){
    if(!(e.ctrlKey || e.metaKey) || e.altKey) return;
    var k=String(e.key||'').toLowerCase();
    if(k!=='s') return;
    var inMemo=!!(memoDraft && sheetEl && sheetEl.querySelector('#memoBodyIn'));
    if(!inMemo && activeTab!=='write') return;
    e.preventDefault();
    if(inMemo){ saveMemoDraft(); return; }
    doSaveUser();
  });

  /* 팁 배너 */
  $('tipClose').addEventListener('click', function(){
    state.settings.tipDismissed=true;
    applyTip();
    saveNow();
  });

  /* 검색 */
  $('searchInput').addEventListener('input', function(e){
    searchQuery=e.target.value;
    $('searchClear').hidden=!searchQuery;
    clearTimeout(searchTimer);
    searchTimer=setTimeout(runSearch, 160);
  });
  $('searchInput').addEventListener('search', function(e){
    searchQuery=e.target.value;
    $('searchClear').hidden=!searchQuery;
    runSearch();
  });
  $('searchClear').addEventListener('click', function(){
    searchQuery='';
    $('searchInput').value='';
    $('searchClear').hidden=true;
    runSearch();
    $('searchInput').focus();
  });

  /* #144 보기 상단 `🔍 검색·필터` — 검색·기간·⭐·복사/PDF·영역 필터를 아래로 펼친다 */
  var rvBtn=$('rvFoldBtn');
  if(rvBtn) rvBtn.addEventListener('click', function(e){
    e.preventDefault();
    rvFoldOpen=!rvFoldOpen;
    syncVtFold();
    if(rvFoldOpen) renderPcSide();
  });
  /* #144 날짜 ⭐ — 보기 상단·PC 사이드바 */
  var rvStarBtn=$('rvStar');
  if(rvStarBtn) rvStarBtn.addEventListener('click', function(e){
    e.preventDefault();
    toggleDayStar(selected);
    renderRead();
  });

  /* #81 쓰기 화면 `🔍 검색·필터` — 펼치기 · 영역 필터 · 검색은 보기 검색으로 */
  var wFold=$('wtFoldBtn');
  if(wFold) wFold.addEventListener('click', function(e){
    e.preventDefault();
    wtFoldOpen=!wtFoldOpen;
    syncWtFold();
    if(wtFoldOpen) renderWriteCatChips();
  });
  var wChips=$('writeCatChips');
  if(wChips) wChips.addEventListener('click', function(e){
    var b=e.target.closest('[data-wcat]');
    if(!b) return;
    e.preventDefault();
    setWriteCat(b.getAttribute('data-wcat'));
  });
  var wInp=$('wSearchInput');
  if(wInp){
    wInp.addEventListener('input', function(){
      if($('wSearchClear')) $('wSearchClear').hidden=!String(wInp.value||'').length;
    });
    wInp.addEventListener('search', function(){
      if(!String(wInp.value||'').trim()){ if($('wSearchClear')) $('wSearchClear').hidden=true; return; }
      writeSearchGo();
    });
    wInp.addEventListener('keydown', function(e){
      if(e.key!=='Enter') return;
      e.preventDefault();
      writeSearchGo();
    });
  }
  var wClr=$('wSearchClear');
  if(wClr) wClr.addEventListener('click', function(){
    if($('wSearchInput')){ $('wSearchInput').value=''; $('wSearchInput').focus(); }
    wClr.hidden=true;
  });

  /* #82·#88 쓰기·보기 좌우 스와이프 — 오른쪽→왼쪽은 다음날, 왼쪽→오른쪽은 전날
     입력 칸(`.sec-text`) 안에서도 빠르게 휙 밀면 날짜가 넘어간다.
     단, 글자 선택(비어 있지 않은 selection)이나 느린 글자 드래그는 날짜를 건드리지 않는다 */
  (function(){
    var sw=null;
    /* #88 기록 칸 안은 '빠른 플릭'만 인정 — 천천히 글자를 고르는 동작과 섞이지 않게 */
    var SEC_MAX_MS=450, SEC_MIN_DX=75;
    function selInfo(){
      var s=null;
      try{ s=window.getSelection(); }catch(e){}
      if(!s || s.rangeCount===0 || s.isCollapsed) return {ne:false, key:''};
      var k='';
      try{ k=String(s.anchorOffset)+'/'+String(s.focusOffset); }catch(e){}
      return {ne:true, key:k};
    }
    function swBlocked(t){
      if(!t || !t.closest) return true;
      /* #88 기록 칸(.sec-text)은 허용 — 그 안의 사진 칩·체크 상자·버튼은 제외 */
      if(t.closest('.re-ph,.cb-g,.crop,.sheet,.lightbox,.lb,.modal,.kidpage,#kidPage,.cal-grid,.wt-tools .search-box')) return true;
      if(t.closest('input,textarea,select,[contenteditable]:not(.sec-text)')) return true;
      if(t.closest('button,a,label,summary,[role="checkbox"],[data-act],.rchip,.cchip,.cat-chips,.range-chips,.tabs,.cv-tabs,.sh-subtabs')) return true;
      if(t.closest('[data-noswipe]')) return true;
      var el=t;
      while(el && el.nodeType===1 && el!==document.documentElement){
        var ox='';
        try{ ox=String(window.getComputedStyle(el).overflowX||''); }catch(e){}
        if((ox==='auto'||ox==='scroll') && el.scrollWidth>el.clientWidth+4) return true;   /* 가로 스크롤 영역 */
        el=el.parentElement;
      }
      return false;
    }
    function swGo(dx){
      var ds=addDays(selected, dx<0 ? 1 : -1);
      var ae=document.activeElement;
      if(ae && ae.classList && ae.classList.contains('sec-text')){ try{ syncSectionText(ae); }catch(e){} }
      selectDate(ds);
      var d=parseYmd(ds);
      toast((dx<0? '다음날 · ' : '전날 · ')+fmtMD(ds)+' ('+DOW[d.getDay()]+')', 1200);
    }
    document.addEventListener('touchstart', function(e){
      sw=null;
      if(activeTab!=='write' && activeTab!=='read') return;
      if(kidOpen) return;
      if(sheetEl) return;
      if($('lightbox') && !$('lightbox').hidden) return;
      if(!e.touches || e.touches.length!==1) return;
      var sel=selInfo();
      if(sel.ne) return;                                   /* 글자를 고르는 중이면 시작하지 않는다 */
      if(swBlocked(e.target)) return;
      var p=e.touches[0];
      var inSec=!!(e.target.closest && e.target.closest('.sec-text'));
      sw={x:p.clientX, y:p.clientY, t0:Date.now(), done:false, sec:inSec, selKey:sel.key, ne:sel.ne};
    }, {passive:true});
    document.addEventListener('touchmove', function(e){
      if(!sw || sw.done) return;
      if(!e.touches || !e.touches.length){ sw=null; return; }
      if(e.touches.length>1){ sw=null; return; }
      var p=e.touches[0], dx=p.clientX-sw.x, dy=p.clientY-sw.y;
      if(Math.abs(dy)>26 && Math.abs(dy)>Math.abs(dx)){ sw=null; return; }   /* 세로 스크롤 */
      if(sw.sec) return;                 /* #88 기록 칸 안은 손을 뗄 때 한 번에 판정(느린 드래그는 절대 넘어가지 않게) */
      if(Math.abs(dx)<12) return;
      var sel=selInfo();
      if(sel.ne){ sw=null; return; }                        /* 글자 선택 중 */
      if(Math.abs(dx)>=70 && Math.abs(dx)>Math.abs(dy)*1.8){
        sw.done=true;
        if(e.cancelable) e.preventDefault();
        swGo(dx);
      }
    }, {passive:false});
    document.addEventListener('touchend', function(e){
      if(sw && !sw.done && sw.sec){
        var t=(e.changedTouches && e.changedTouches[0]) || null;
        if(t){
          var dx=t.clientX-sw.x, dy=t.clientY-sw.y, dt=Date.now()-sw.t0;
          var now=selInfo();
          var ok = !sw.ne && !now.ne && now.key===sw.selKey
                && dt<=SEC_MAX_MS && Math.abs(dx)>=SEC_MIN_DX && Math.abs(dx)>Math.abs(dy)*1.8;
          if(ok){ sw.done=true; swGo(dx); }
        }
      }
      sw=null;
    }, {passive:true});
    document.addEventListener('touchcancel', function(){ sw=null; }, {passive:true});
  })();

  /* 기간 · 영역 칩 */
  $('rangeChips').addEventListener('click', function(e){
    var b=e.target.closest('[data-range]');
    if(!b) return;
    setRange(b.getAttribute('data-range'));
  });
  var wstarBtn=$('wtStar');
  if(wstarBtn) wstarBtn.addEventListener('click', function(e){
    e.preventDefault();
    toggleDayStar(selected);
    renderWrite();
    if(activeTab==='read') renderRead();
  });
  var rfBtn=$('resetViewFilterBtn');
  if(rfBtn) rfBtn.addEventListener('click', function(e){
    e.preventDefault();
    resetViewFilters();
  });
  $('rangeApply').addEventListener('click', applyCustomRange);
  $('rangeFrom').addEventListener('change', applyCustomRange);
  $('rangeTo').addEventListener('change', applyCustomRange);
  $('viewCatChips').addEventListener('click', function(e){
    var sb=e.target.closest('[data-star-only]');
    if(sb){ e.preventDefault(); setStarOnly(!viewStarOnly); return; }
    var b=e.target.closest('[data-vcat]');
    if(!b) return;
    setViewCat(b.getAttribute('data-vcat'));
  });

  /* 보기 도구의 복사 · PDF — #129로 도구가 카드↔PC 사이드바를 오가므로 문서에서 받는다 */
  document.addEventListener('click', function(e){
    var b=e.target.closest? e.target.closest('.vt-acts [data-act]') : null;
    if(!b) return;
    var a=b.getAttribute('data-act');
    if(a==='copyall'){ copyText(buildViewText(viewModel())); }
    else if(a==='printview'){ doPrintView(); }
  });

  /* #127 가로 구분선을 탭/클릭하면 바로 지울 수 있는 작은 ✕ 버튼이 뜬다 */
  document.addEventListener('click', function(e){
    var chip=e.target.closest? e.target.closest('.hr-g') : null;
    if(chip && hrEditorOf(chip)){ e.preventDefault(); hrSelect(chip); return; }
    if(e.target.closest && e.target.closest('#hrXBtn')) return;
    if(hrSelChip) hrDeselect();
  });
  document.addEventListener('scroll', function(){ if(hrSelChip) hrDeselect(); }, true);
  window.addEventListener('resize', function(){ if(hrSelChip) hrDeselect(); });
  document.addEventListener('keydown', function(e){
    if(hrSelChip && e.key!=='Backspace' && e.key!=='Delete') hrDeselect();
  });

  /* 검색 결과 → 그 날 보기 */
  $('searchResults').addEventListener('click', function(e){
    var b=e.target.closest('.res-item');
    if(!b) return;
    var ds=b.getAttribute('data-date');
    searchQuery='';
    $('searchInput').value=''; $('searchClear').hidden=true;
    $('searchResults').hidden=true;
    $('readContent').hidden=false;
    viewRange='day'; saveView(); syncRangeUI();
    selectDate(ds);
    window.scrollTo(0,0);
    toast('그 날 기록으로 이동했어요');
  });

  /* 누적 통계 카드 */
  var cumEl=$('cumStats');
  if(cumEl) cumEl.addEventListener('click', function(e){
    var b=e.target.closest('[data-cumact]');
    if(!b) return;
    e.preventDefault();
    openMonthlyStats();
  });

  /* 보기 탭 안 버튼 */
  $('readContent').addEventListener('click', function(e){
    var act=e.target.closest('[data-act]');
    if(!act) return;    var a=act.getAttribute('data-act');
    if(a==='openday'){
      var ds=act.getAttribute('data-date');
      if(viewStarOnly){ viewStarOnly=false; saveView(); syncRangeUI(); }
      viewRange='day'; saveView(); syncRangeUI();
      selectDate(ds);
      window.scrollTo(0,0);
      return;
    }
    if(a==='starday'){ e.preventDefault(); toggleDayStar(act.getAttribute('data-date')); renderRead(); return; }
    if(a==='secstar'){ e.preventDefault(); toggleSecStar(act.getAttribute('data-date')||selected, act.getAttribute('data-cat'), act); return; }
    if(a==='wktoggle'){
      e.preventDefault();
      wkOpen=!wkOpen;
      var wc=document.getElementById('wkCard');
      if(wc){ wc.classList.toggle('fold', !wkOpen); var wh=wc.querySelector('.wk-head'); if(wh) wh.setAttribute('aria-expanded', wkOpen?'true':'false'); }
      return;
    }
    if(a==='gowrite'){ switchTab('write'); return; }
    if(a==='resetfilter'){ e.preventDefault(); resetViewFilters(); return; }
    if(a==='togcb'){
      toggleEntryCheckbox(act.getAttribute('data-cbdate'), act.getAttribute('data-cbcid'), parseInt(act.getAttribute('data-cbn'),10)||0, act);
      return;
    }
    if(a==='pgmode'){
      setSectionPgDate(act.getAttribute('data-pgdate'), act.getAttribute('data-pgcat'), act.getAttribute('data-pgmode'));
      return;
    }
    if(a==='viewphoto'){
      var pids=String(act.getAttribute('data-pids')||'').split(',').filter(Boolean);
      openLightbox(pids, parseInt(act.getAttribute('data-idx'),10)||0);
      return;
    }
    if(a==='copyall'){ copyText(buildViewText(viewModel())); }
    else if(a==='printview'){ doPrintView(); }
  });

  /* #74 보기 화면 영역 카드를 두 번 두드리면 기록 화면으로 */
  $('readContent').addEventListener('click', readSecTapHandler);

  /* #73 왼쪽 `이 날 N개 영역` 즐 → 그 영역 카드로 */
  ['wtMini','vtMini','pcSide'].forEach(function(id){
    var el=$(id); if(!el) return;
    el.addEventListener('click', function(e){
      var row=e.target.closest('[data-tdmcat]');
      if(!row) return;
      e.preventDefault();
      goToSection(row.getAttribute('data-tdmcat'));
    });
    el.addEventListener('keydown', function(e){
      if(e.key!=='Enter' && e.key!==' ') return;
      var row=e.target.closest('[data-tdmcat]');
      if(!row) return;
      e.preventDefault();
      goToSection(row.getAttribute('data-tdmcat'));
    });
  });

  /* 라이트박스 */
  $('lbClose').addEventListener('click', closeLightbox);
  $('lbPrev').addEventListener('click', function(){ lbStep(-1); });
  $('lbNext').addEventListener('click', function(){ lbStep(1); });
  $('lbRot').addEventListener('click', function(e){
    e.preventDefault();
    var rid=lbPids[lbIdx];
    if(!rid || this.disabled) return;
    var btn=this;
    btn.disabled=true;
    rotatePhoto(rid, {}).then(function(ok){
      btn.disabled=false;
      if(ok){ renderLightbox(); toast('사진을 90도 돌렸어요 ↺'); }
    });
  });
  $('lightbox').addEventListener('click', function(e){
    if(Date.now()-lbSwipedAt<450) return;   /* 방금 스와이프했으면 닫지 않는다 */
    if(e.target===$('lightbox')) closeLightbox();
  });
  /* #101 좌우 스와이프 · #114 핀치 확대·한 손가락 팬 (터치·마우스) */
  $('lightbox').addEventListener('pointerdown', lbPtrDown);
  window.addEventListener('pointermove', lbPtrMove, true);
  window.addEventListener('pointerup', function(e){ lbPtrUp(e, false); }, true);
  window.addEventListener('pointercancel', function(e){ lbPtrUp(e, true); }, true);
  $('lightbox').addEventListener('touchmove', function(e){
    if(lbSw && lbSw.horiz && e.cancelable) e.preventDefault();   /* 브라우저 뒤로가기 손짓으로 새지 않게 */
  }, {passive:false});
  $('lightbox').addEventListener('dragstart', function(e){ e.preventDefault(); });
  /* #114 더블클릭(PC)·확대 버튼·휠·창 크기 변경 */
  $('lightbox').addEventListener('dblclick', function(e){
    if(Date.now()-lbTouchAt<700) return;                    /* 터치 더블탭은 위에서 처리 */
    if(e.target && e.target.closest && e.target.closest('button')) return;
    e.preventDefault(); lbToggleZoom(e.clientX, e.clientY);
  });
  $('lbZoom').addEventListener('click', function(e){ e.preventDefault(); lbToggleZoom(); });
  $('lightbox').addEventListener('wheel', function(e){
    if($('lightbox').hidden) return;
    e.preventDefault();
    lbZoomTo(lbZ.s*(e.deltaY<0? 1.14 : (1/1.14)), e.clientX, e.clientY, false);
  }, {passive:false});
  window.addEventListener('resize', function(){
    if($('lightbox') && !$('lightbox').hidden){ lbZClamp(); lbZApply(false); }
  });

  /* 백업 파일 */
  $('importInput').addEventListener('change', function(e){
    var f=e.target.files && e.target.files[0];
    e.target.value='';
    importBackupFile(f);
  });

  /* 키보드 */
  document.addEventListener('keydown', function(e){
    if(e.key==='Escape'){
      if(!$('lightbox').hidden){ closeLightbox(); return; }
      if(sheetEl){ closeSheetUI(); return; }
    }
    if(!$('lightbox').hidden){
      if(lbZoomed()){                       /* #114 확대 중에는 화살표가 화면 안에서 사진을 움직인다 */
        if(e.key==='ArrowLeft'){ lbZ.tx-=60; lbZClamp(); lbZApply(true); }
        if(e.key==='ArrowRight'){ lbZ.tx+=60; lbZClamp(); lbZApply(true); }
        if(e.key==='ArrowUp'){ lbZ.ty-=60; lbZClamp(); lbZApply(true); }
        if(e.key==='ArrowDown'){ lbZ.ty+=60; lbZClamp(); lbZApply(true); }
      } else {
        if(e.key==='ArrowLeft') lbStep(-1);
        if(e.key==='ArrowRight') lbStep(1);
      }
      if(e.key==='+' || e.key==='=') lbZoomTo(lbZ.s*1.3, null, null, true);
      if(e.key==='-' || e.key==='_') lbZoomTo(lbZ.s/1.3, null, null, true);
      if(e.key==='0') lbZoomTo(1, null, null, true);
    }
  });

  /* 인쇄( PDF 저장) 가 끝나면 화면을 되돌린다 */
  window.addEventListener('afterprint', endPrint);
  if(window.matchMedia){
    try{
      var printMq=window.matchMedia('print');
      var mqChange=function(){ if(!printMq.matches) endPrint(); };
      if(printMq.addEventListener) printMq.addEventListener('change', mqChange);
      else if(printMq.addListener) printMq.addListener(mqChange);
    }catch(e){}
  }

  /* 페이지 이탈 시 사본만 남긴다 (#163 — 자동으로 기록에 넣지 않는다) */
  function flushBeforeLeave(){
    try{ syncEditorsQuiet(); }catch(e){}
    try{ if(autoDirty) hotDraftWrite(); }catch(e){}   /* 아직 저장 안 한 편집이 있을 때만 사본 */
    try{ stashUnsavedQuiet(); }catch(e){}
    uiPersistNow();
    try{ localStorage.setItem(LS_STATE, JSON.stringify(state)); }catch(e){}
  }
  window.addEventListener('beforeunload', flushBeforeLeave);
  window.addEventListener('pagehide', flushBeforeLeave);
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState==='hidden'){
      try{ syncEditorsQuiet(); }catch(e){}
      try{ stashUnsavedQuiet(); }catch(e){}
      uiPersistNow(); saveNow();
    }
  });
}

/* ────────────────────────────── sticky top ────────────────────────────── */
/* ── 자판(가상 키보드) 올라올 때 입력창을 가리지 않게 ── */
var KB={h:0, timer:null};
function kbMeasure(){
  var vv=window.visualViewport, h=0;
  if(vv){
    h=Math.round(window.innerHeight - vv.height - (vv.offsetTop||0));
    if(h<80) h=0;                 /* 주소창 접힘 같은 작은 변화는 무시 */
    var cap=Math.round(window.innerHeight*0.7);
    if(cap>0 && h>cap) h=cap;
  }
  if(h===KB.h) return;
  KB.h=h;
  try{
    document.documentElement.style.setProperty('--kb', h+'px');
    document.body.classList.toggle('kb-open', h>0);
  }catch(e){}
  syncHeaderCollapse();
}
function kbScrollIntoView(el){
  if(!el || !el.scrollIntoView) return;
  try{ el.scrollIntoView({block:'center', behavior:'smooth'}); }
  catch(e){ try{ el.scrollIntoView(); }catch(_){} }
}
function kbScrollTarget(el){
  /* 영역 카드 안의 긴 입력창은 입력창 자체보다 '카드 내용 상자'를 올려야 자판 위로 온다 */
  try{
    var box=el.closest? el.closest('.sec-scroll') : null;
    if(box && box.clientHeight>0) return box;
    var sheet=el.closest? el.closest('.sheet') : null;
    if(sheet) return el;
  }catch(e){}
  return el;
}
function bindKeyboardFix(){
  var vv=window.visualViewport;
  if(vv){
    vv.addEventListener('resize', kbMeasure);
    vv.addEventListener('scroll', kbMeasure);
  }
  window.addEventListener('resize', kbMeasure);
  window.addEventListener('orientationchange', function(){ setTimeout(kbMeasure, 250); });
  document.addEventListener('focusin', function(e){
    var el=e.target;
    if(!el || !el.tagName) return;
    var tag=el.tagName;
    var ce=!!(el.isContentEditable);
    if(tag!=='INPUT' && tag!=='TEXTAREA' && !ce) return;
    var ty=String(el.type||'');
    if(ty==='file' || ty==='checkbox' || ty==='radio') return;
    clearTimeout(KB.timer);
    KB.timer=setTimeout(function(){
      kbMeasure();
      if(!el.isConnected) return;
      if(tag==='INPUT' && ty==='date') return;   /* 날짜 선택기는 자체 창이 뜬다 */
      /* #163 체크 상자를 탭해 편집창에 초점이 간 것이면 화면을 천천히 다시 스크롤하지 않는다 */
      if(window.__cbTapAt && Date.now()-window.__cbTapAt<1600) return;
      kbScrollIntoView(kbScrollTarget(el));
    }, 240);
  }, true);
  document.addEventListener('focusout', function(e){
    var el=e.target;
    if(!el || !el.tagName) return;
    if(el.tagName!=='INPUT' && el.tagName!=='TEXTAREA' && !el.isContentEditable) return;
    setTimeout(kbMeasure, 320);
  }, true);
}
document.addEventListener('selectionchange', function(){ richRememberRange(); bxSyncSwatchSoon(); });
/* #145 상자 색 버튼은 스크롤·화면 다시 그리기를 따라간다(상자가 사라지면 숨긴다) */
window.addEventListener('scroll', function(){
  if(!bxSelBox) return;
  if(bxSelBox.isConnected) bxSwatchShow(bxSelBox); else bxSwatchHide();
}, {passive:true});
/* #107 사진이 로드될 때마다 비율을 기억한다 (capture — load 는 버블하지 않는다) */
document.addEventListener('load', function(e){
  var t=e.target;
  if(t && t.tagName==='IMG' && t.hasAttribute && t.hasAttribute('data-pid')) notePhotoImgAR(t);
}, true);
function syncStickyTop(){
  var head=document.querySelector('.topbar'), bar=document.querySelector('.datebar');
  if(head && bar && head.offsetHeight){
    bar.style.top=(head.offsetHeight-2)+'px';
  }
  /* #61 PC 사이드바는 헤더 높이만큼 아래에 고정된다 */
  if(head && head.offsetHeight){
    document.documentElement.style.setProperty('--pc-hdr', Math.round(head.offsetHeight)+'px');
  }
}
/* 상단 초록 헤더 접기 — 아래로 80px 넘게 스크롤하면 접고, 20px 위로 올라와야 편다.
   접힐 때 화면 높이가 52px 줄어 스크롤 위치가 흔들리므로 두 기준 사이를 60px 띄워
   경계에서 접혔다 펴졌다 반복(떨림)하지 않게 한다. */
var hdrCollapsed=false, hdrLockT=0;
function syncHeaderCollapse(force){
  var head=document.querySelector('.topbar');
  if(!head) return;
  var y=window.pageYOffset || document.documentElement.scrollTop || 0;
  var kb=document.body.classList.contains('kb-open');
  var on;
  if(kb) on=true;
  else if(hdrCollapsed) on=(y>20);   /* 펴는 기준 */
  else on=(y>80);                    /* 접는 기준 */
  if(on===hdrCollapsed){ syncHdrDate(); return; }
  var now=Date.now();
  if(!force && now-hdrLockT<200) return;   /* 한 번 바뀐 뒤 0.2초 안의 흔들림은 무시 */
  hdrLockT=now;
  hdrCollapsed=on;
  head.classList.toggle('hdr-min', on);
  syncHdrDate();
  syncStickyTop();
  setTimeout(syncStickyTop, 280);
}
/* #116 접힌 상단 바 — 가려진 탭 대신 지금 보고 있는 다이어리 날짜를 보여 준다.
   기록·보기 화면에서만 날짜로 바꾸고, 책장·음식 화면은 탭을 그대로 둔다(탭 없이는 못 옮기므로). */
function syncHdrDate(){
  var head=document.querySelector('.topbar');
  if(!head) return;
  var can=(activeTab==='write' || activeTab==='read');
  head.classList.toggle('hdr-can-date', can);
  var md=$('hdrDateMD'), wd=$('hdrDateWD'), ic=$('hdrDateIc');
  if(md) md.textContent=fmtMD(selected);
  if(wd) wd.textContent='('+DOW[parseYmd(selected).getDay()]+')';
  if(ic) ic.textContent=(activeTab==='read')? '📖' : '📝';
}
function bindHeaderCollapse(){
  var raf=false;
  function queue(){
    if(raf) return;
    raf=true;
    (window.requestAnimationFrame||function(f){ setTimeout(f,16); })(function(){ raf=false; syncHeaderCollapse(); });
  }
  window.addEventListener('scroll', queue, {passive:true});
  window.addEventListener('resize', queue);
  window.addEventListener('orientationchange', function(){ setTimeout(syncHeaderCollapse, 260); });
  var hb=$('hdrDate');
  if(hb) hb.addEventListener('click', function(){ try{ window.scrollTo({top:0, behavior:'smooth'}); }catch(e){ window.scrollTo(0,0); } });
  /* #142 접힌 상단 바 날짜 양옆 화살표 — 전날 / 다음날로 바로 */
  var hp=$('hdrPrev'), hn=$('hdrNext');
  if(hp) hp.addEventListener('click', function(e){ e.preventDefault(); e.stopPropagation(); selectDate(addDays(selected,-1)); syncHeaderCollapse(true); });
  if(hn) hn.addEventListener('click', function(e){ e.preventDefault(); e.stopPropagation(); selectDate(addDays(selected,1)); syncHeaderCollapse(true); });
  syncHeaderCollapse();
  syncHdrDate();
}
