/* ══════════════════════════════════════════════════════════════
   래현 다이어리 · app.js
   탭 라우팅 · 이벤트 위임(퀘스트 탭 클릭/입력/드래그 · 탭 전환 · 주기 새로고침) · 초기화 · 부트스트랩
   ══════════════════════════════════════════════════════════════ */
'use strict';

/* ────────────────────────────── boot ────────────────────────────── */
/* 지금 탭의 화면을 실제로 그린다 (부트·복귀 공통) */
function restoreActiveView(){
  try{
    if(activeTab==='read') renderRead();
    else if(activeTab==='shelf') renderShelf();
    else if(activeTab==='food') renderFood();
    else if(activeTab==='quest') renderQuest();   /* #161 새로고침해도 퀘스트 탭 그대로 — 데이터는 cloudInit 뒤에 */
    else {
      var bar=document.querySelector('.actionbar'); if(bar) bar.style.display='flex';
      renderWrite();
    }
  }catch(e){}
}
async function boot(){
  await loadState();
  ensureGrowthSeed();
  shelfTab=(state.settings && state.settings.shelfTab==='video')? 'video' : 'book';
  /* #54 새로고침해도 보던 탭· 쓰기/보기·날짜 그대로 */
  var ui=uiRestore();
  var bootKid='';
  if(ui){
    selected=ui.date;
    /* 예전 버전에서 `🧭 체험`·`📚 책장`·`🍳 음식` 탭을 보던 상태면 래니😚 페이지 안 그 탭으로 이어서 열어 준다 (#71·#170) */
    if(ui.tab==='exp' || ui.tab==='shelf' || ui.tab==='food'){ bootKid=ui.tab; activeTab=(ui.mode==='read')? 'read':'write'; }
    else activeTab=ui.tab;
    recordLast=(activeTab==='read')? 'read' : ((activeTab==='write')? 'write' : (ui.mode==='read'? 'read':'write'));
  }
  /* #161 주소 해시(#quest)·localStorage 에 남긴 탭이 있으면 그 탭으로 — 없으면 기존처럼 기록(write) */
  var savedTab=lastTabGet();
  if(savedTab==='growth' || savedTab==='memo' || savedTab==='exp' || savedTab==='shelf' || savedTab==='food'){
    bootKid=savedTab; savedTab='';   /* #170 페이지 탭은 페이지로 열고, 뒤 화면은 기록 탭 */
  }
  if(savedTab){
    activeTab=savedTab;
    if(savedTab==='write' || savedTab==='read') recordLast=savedTab;
  }
  lastTabSave(bootKid || activeTab);
  var td=parseYmd(selected);
  viewY=td.getFullYear(); viewM=td.getMonth();
  loadView();
  loadEditor(selected);
  bindEvents();
  bindCloudEvents();
  renderHeader();
  syncTabUI(activeTab);
  renderCalendar();
  renderSections();
  updateTodayAnalysis();
  updateDraftBadge();
  renderCatChips();
  syncRangeUI();
  applyTip();
  renderCumStats();
  restoreActiveView();
  if(HOT_RESTORED){
    var hrD=HOT_RESTORED; HOT_RESTORED='';
    setTimeout(function(){
      toast(hrD===selected? '앱이 닫히기 직전에 쓰던 내용을 되살렸어요' : (fmtMD(hrD)+'에 쓰던 내용을 되살려 두었어요'), 3600);
    }, 700);
  }
  if(bootKid){ kidOpen=true; kidTab=kidTabName(bootKid); renderKid(); }
  if(!storageUsable()){
    var tb=$('tipBanner');
    tb.hidden=false;
    tb.querySelector('.tx').innerHTML='⚠️ <b>이 브라우저에서는 기록 저장이 막혀 있어요.</b> Chrome 앱에서 열어 주시고, 기록한 뒤에는 ⚙️ 설정에서 꼭 백업해 주세요.';
    var tx=tb.querySelector('#tipClose'); if(tx) tx.style.display='none';
  }
  syncStickyTop();
  window.addEventListener('resize', syncStickyTop);
  window.addEventListener('resize', function(){ syncReadToolsPlacement(); renderPcSide(); });
  window.addEventListener('orientationchange', function(){ setTimeout(syncStickyTop, 250); });
  if(!idb) console.info('IndexedDB unavailable — using localStorage');
  appRendered=true;
  await cloudInit();
  /* #163 기존 루틴을 영역별로 한 번 나눈다 — 영역 목록이 준비된 뒤(구름 설정 반영 후)에 */
  setTimeout(function(){ try{ migrateRoutines163(); }catch(e){} }, 1200);
  startCloudHeartbeat();
  qBadgeBoot();   /* #152 퀘스트 탭 N 배지 — 시작 직후 백그라운드로 아이 신청 확인 */
  if(activeTab==='quest'){ renderQuest(); qLoad(); }   /* #161 새로고침해도 퀘스트 탭 유지 — 로그인 확인 뒤 실제로 불러온다 */
  histBase();
  histSentinel();
}

document.addEventListener('click', function(e){
  var el = e.target && e.target.closest ? e.target.closest('[data-qact]') : null;
  if(!el) return;
  if(el.closest('#view-quest')){ e.preventDefault(); qAct(el.dataset.qact, el); }
});
/* #161 미션 이름 칸 — 옛 기본값 ‘새 미션’이 들어 있으면 누를 때 한 번에 선택해 바로 덮어쓸 수 있게 */
document.addEventListener('focusin', function(e){
  var el = e.target;
  if(!el || String(el.tagName||'').toUpperCase() !== 'INPUT') return;
  var idv = String(el.id||'');
  if(idv.indexOf('qmis-t-') !== 0) return;
  if(el.value !== '새 미션') return;
  try{ el.select(); }catch(err){}
  setTimeout(function(){ try{ if(document.activeElement === el && el.value === '새 미션') el.select(); }catch(err){} }, 30);
});
/* #161 미션 이름·포인트를 고치면 ‘저장 *’ 과 안내 문구로 저장이 필요하다고 알린다(다시 그려도 초점을 잃지 않게 DOM 만 바꿈) */
document.addEventListener('input', function(e){
  var el = e.target;
  if(!el || String(el.tagName||'').toUpperCase() !== 'INPUT') return;
  var idv = String(el.id||'');
  var isMisIn = idv.indexOf('qmis-t-') === 0 || idv.indexOf('qmis-p-') === 0;
  var isBinIn = idv.indexOf('qbin-t-') === 0 || idv.indexOf('qbin-p-') === 0;   /* #166 📦 보관함 */
  if(!isMisIn && !isBinIn) return;
  if(el.closest && !el.closest('#view-quest')) return;
  if(isBinIn){
    QST.binDirty = true;
    var bs = document.querySelector('#view-quest [data-qact="bin-save"]');
    if(bs && String(bs.textContent).indexOf('*') < 0) bs.textContent = '저장 *';
    return;
  }
  if(idv.indexOf('qmis-t-') === 0 && QST.draftVals) delete QST.draftVals[idv.slice(7)];   /* 새로 적은 값이 우선 */
  QST.misDirty = true;
  var sb = document.querySelector('#view-quest [data-qact="mis-save"]');
  if(sb && String(sb.textContent).indexOf('*') < 0) sb.textContent = '저장 *';
  var hint = document.getElementById('qMisDirtyHint');
  if(hint) hint.style.display = '';
});
/* ══ #166 ③ → #207 미션 줄 순서 바꾸기 — 터치·마우스 공통, ↑↓ 버튼 없이.
   ① ⠿ 손잡이는 ‘잡는 즉시’ 들려서 바로 위아래로 끌 수 있다(터치 영역 32×36).
      마우스는 줄의 빈 곳을 6px 넘게 끌어도 바로, 터치는 줄을 0.35초 길게 눌러서도 잡힌다.
   ② 끄는 동안 줄이 손가락을 따라 떠오르고(.qmis-float 고정 사본), 비어 있는 원래 자리가
      점선 홈(.qmis-dragging)으로 놓일 자리를 보여 준다 — 그 홈이 다른 줄 사이를 지날 때마다
      순서가 바뀐다.
   ③ 손을 떼면 화면 순서를 QST.misOrder 에 담고 ‘저장 *’ — 저장을 누르면 서버·아이 앱 순서.
   이미 쓰고 있는 입력칸(포커스)은 글자 선택을 위해 건드리지 않는다. */
var QDRAG = { row:null, pid:null, timer:null, x0:0, y0:0, lastY:0, grabDy:0, active:false, suppress:false,
              clone:null, raf:0, moved:false, armedMouse:false };
function qDragRows(){ return [].slice.call(document.querySelectorAll('#view-quest .qmisrow[data-misrow]')); }
function qDragClearTimer(){ if(QDRAG.timer){ clearTimeout(QDRAG.timer); QDRAG.timer = null; } }
function qDragRemoveClone(){
  if(QDRAG.clone && QDRAG.clone.parentNode) QDRAG.clone.parentNode.removeChild(QDRAG.clone);
  QDRAG.clone = null;
}
function qDragStart(){
  var row = QDRAG.row;
  if(!row || QDRAG.active) return;
  QDRAG.active = true; QDRAG.moved = false;
  qDragRemoveClone();
  var rect = row.getBoundingClientRect();
  QDRAG.grabDy = Math.max(4, Math.min(rect.height - 4, QDRAG.lastY - rect.top));
  var clone = row.cloneNode(true);
  clone.removeAttribute('data-misrow');
  clone.removeAttribute('data-key');
  clone.classList.add('qmis-float');
  clone.classList.remove('qmis-dragging');
  clone.setAttribute('aria-hidden', 'true');
  [].slice.call(clone.querySelectorAll('[id]')).forEach(function(n){ n.removeAttribute('id'); });
  [].slice.call(clone.querySelectorAll('[data-qact],[data-misgrip]')).forEach(function(n){ n.removeAttribute('data-qact'); n.removeAttribute('data-misgrip'); });
  [].slice.call(clone.querySelectorAll('input,button')).forEach(function(n){ n.setAttribute('tabindex', '-1'); });
  var oIn = row.querySelectorAll('input'), cIn = clone.querySelectorAll('input');
  for(var i = 0; i < cIn.length && i < oIn.length; i++){ try{ cIn[i].value = oIn[i].value; }catch(err){} }
  clone.style.left = rect.left + 'px';
  clone.style.top = rect.top + 'px';
  clone.style.width = rect.width + 'px';
  clone.style.height = rect.height + 'px';
  var host = document.getElementById('view-quest') || document.body;
  host.appendChild(clone);
  QDRAG.clone = clone;
  row.classList.add('qmis-dragging');
  document.body.classList.add('qmis-dragmode');
  try{ if(QDRAG.pid != null && row.setPointerCapture) row.setPointerCapture(QDRAG.pid); }catch(e){}
  try{ var sel = window.getSelection(); if(sel && sel.removeAllRanges) sel.removeAllRanges(); }catch(e){}
  try{ if(navigator.vibrate) navigator.vibrate(12); }catch(e){}
  if(!QDRAG.hinted){ QDRAG.hinted = true; toast('위아래로 옮겨 보세요'); }
  qDragScrollTick();
}
/* 손가락 위치에 맞춰 떠 있는 사본을 옮기고, 놓일 자리(홈)를 다른 줄 사이로 지나가게 한다 */
function qDragMoveTo(y){
  QDRAG.lastY = y;
  if(QDRAG.clone){ QDRAG.clone.style.top = (y - QDRAG.grabDy) + 'px'; }
  qDragOver(y);
}
function qDragOver(y){
  var row = QDRAG.row;
  if(!row) return;
  var rows = qDragRows(), last = null;
  for(var i = 0; i < rows.length; i++){
    var r = rows[i];
    if(r === row) continue;
    last = r;
    var b = r.getBoundingClientRect();
    if(y < b.top + b.height / 2){
      if(row.nextElementSibling !== r){
        r.parentNode.insertBefore(row, r);
        QDRAG.moved = true;
      }
      return;
    }
  }
  if(last && row.previousElementSibling !== last){
    last.parentNode.insertBefore(row, last.nextSibling);
    QDRAG.moved = true;
  }
}
function qDragScrollTick(){
  if(!QDRAG.active){ QDRAG.raf = 0; return; }
  var y = QDRAG.lastY, vh = window.innerHeight, moved = false;
  if(y > vh - 64){ window.scrollBy(0, 10); moved = true; }
  else if(y && y < 72){ window.scrollBy(0, -10); moved = true; }
  if(moved) qDragOver(y);
  QDRAG.raf = requestAnimationFrame(qDragScrollTick);
}
function qDragFinish(cancel){
  qDragClearTimer();
  if(QDRAG.raf){ try{ cancelAnimationFrame(QDRAG.raf); }catch(e){} QDRAG.raf = 0; }
  var row = QDRAG.row, wasActive = QDRAG.active;
  try{ if(row && QDRAG.pid != null && row.hasPointerCapture && row.hasPointerCapture(QDRAG.pid)) row.releasePointerCapture(QDRAG.pid); }catch(e){}
  QDRAG.active = false; QDRAG.row = null; QDRAG.pid = null; QDRAG.armedMouse = false;
  qDragRemoveClone();
  if(row) row.classList.remove('qmis-dragging');
  document.body.classList.remove('qmis-dragmode');
  if(!wasActive) return;
  QDRAG.suppress = true;
  setTimeout(function(){ QDRAG.suppress = false; }, 400);
  var keys = qDragRows().map(function(r){ return r.getAttribute('data-key') || ''; });
  var oldIds = qMisOrderIds(qMisOrdered((QST.state && QST.state.missions) || []));
  if(cancel){ renderQuest(); return; }                          /* 끊긴 끌기 — 원래 순서로 */
  if(keys.join('|') === oldIds.join('|')) return;              /* 그냥 눌렀다 뗀 것 — 바뀐 것 없음 */
  QST.misOrder = keys;
  QST.misDirty = true;
  renderQuest();
  toast('순서를 바꿨어요 — 저장을 누르면 아이 앱도 이 순서로 보여요');
}
document.addEventListener('pointerdown', function(e){
  if(QDRAG.row || QDRAG.active) return;
  if(e.pointerType === 'mouse' && e.button !== 0) return;
  var row = e.target && e.target.closest ? e.target.closest('#view-quest .qmisrow[data-misrow]') : null;
  if(!row) return;
  var grip = e.target.closest ? e.target.closest('.qmisgrip') : null;
  var btn = e.target.closest ? e.target.closest('button') : null;
  if(btn && !grip) return;                       /* 체크박스·✕ 는 누르는 동작 그대로 */
  var field = e.target.closest ? e.target.closest('input,textarea,select') : null;
  if(field && document.activeElement === field && !grip) return;   /* 이미 쓰던 칸은 글자 선택 */
  QDRAG.row = row; QDRAG.pid = (e.pointerId != null ? e.pointerId : null);
  QDRAG.x0 = e.clientX; QDRAG.y0 = e.clientY; QDRAG.lastY = e.clientY;
  QDRAG.armedMouse = (e.pointerType === 'mouse' && !field && !btn && !grip);
  qDragClearTimer();
  if(grip){
    qDragStart();                                 /* #207 ⠿ 손잡이는 기다리지 않고 바로 잡힌다 */
  }else if(e.pointerType === 'mouse'){
    /* 마우스: 입력칸 위에서는 글자 선택을 위해 드래그를 시작하지 않는다(빈 곳은 6px 넘게 끌면 시작) */
  }else{
    QDRAG.timer = setTimeout(function(){ QDRAG.timer = null; QDRAG.armedMouse = false; qDragStart(); }, 350);
  }
}, true);
document.addEventListener('pointermove', function(e){
  if(!QDRAG.row) return;
  if(QDRAG.pid != null && e.pointerId != null && e.pointerId !== QDRAG.pid) return;
  if(!QDRAG.active){
    var dx = Math.abs(e.clientX - QDRAG.x0), dy = Math.abs(e.clientY - QDRAG.y0);
    if(QDRAG.armedMouse){
      if(dx > 6 || dy > 6){ QDRAG.armedMouse = false; QDRAG.lastY = e.clientY; qDragStart(); }
      else return;
    }else if(QDRAG.timer){
      if(dy > 8 || dx > 8){ qDragClearTimer(); QDRAG.row = null; QDRAG.pid = null; }   /* 스크롤하려는 손 — 롱프레스 취소 */
      return;
    }else return;
  }
  if(e.cancelable) e.preventDefault();
  qDragMoveTo(e.clientY);
}, {passive:false});
document.addEventListener('touchmove', function(e){
  if(QDRAG.active && e.cancelable) e.preventDefault();   /* 드래그 중 페이지 스크롤 잠금 */
}, {passive:false});
document.addEventListener('pointerup', function(e){
  if(!QDRAG.row) return;
  if(QDRAG.pid != null && e.pointerId != null && e.pointerId !== QDRAG.pid) return;
  qDragFinish(false);
}, true);
document.addEventListener('pointercancel', function(e){
  if(!QDRAG.row && !QDRAG.active) return;
  if(QDRAG.pid != null && e.pointerId != null && e.pointerId !== QDRAG.pid) return;
  qDragFinish(true);
}, true);
/* 길게 누를 때 브라우저의 ‘복사·선택’ 메뉴가 드래그를 가로채지 않게 */
document.addEventListener('contextmenu', function(e){
  if((QDRAG.active || QDRAG.row) && e.target && e.target.closest && e.target.closest('#view-quest .qmisrow')) e.preventDefault();
}, true);
window.addEventListener('blur', function(){ if(QDRAG.row || QDRAG.active) qDragFinish(true); });
/* 드래그 끝에 손을 뗀 자리가 그 줄의 버튼·입력칸 위여도 ‘누르기’로 새지 않게 — 줄 안의 클릭만 한 번 막는다(저장 버튼은 그대로) */
document.addEventListener('click', function(e){
  if(!QDRAG.suppress) return;
  var inRow = e.target && e.target.closest ? e.target.closest('#view-quest .qmisrow') : null;
  if(!inRow) return;
  QDRAG.suppress = false;
  e.preventDefault(); e.stopPropagation();
}, true);
/* #161 저장을 끝내면 QST.misDirty 가 풀리므로 다시 그릴 때 ‘저장’ 으로 돌아간다 */
if($('tabQuest')) $('tabQuest').addEventListener('click', function(){ switchTab('quest'); });
/* 퀘스트 탭을 보고 있는 동안 15초마다 새로 (아이가 보낸 신청·오늘 푼 단어가 바로 뜨도록 — #165 25초 → 15초) */
setInterval(function(){
  if(activeTab === 'quest' && CLOUD.session && !QST.busy) qLoad();
}, 15000);
/* #165 퀘스트 탭으로 돌아오거나(앱 전환)·창에 다시 들어올 때 바로 새로 받기 — “지금 풀고 있는데 숫자가 그대로” 때문 */
function qQuickRefresh(){
  try{ if(activeTab === 'quest' && CLOUD.session && !QST.busy) qLoad(); }catch(e){}
}
document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible') qQuickRefresh(); });
window.addEventListener('focus', qQuickRefresh);


boot();
