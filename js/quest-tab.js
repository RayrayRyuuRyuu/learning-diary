/* ══════════════════════════════════════════════════════════════
   래현 다이어리 · quest-tab.js
   👾 퀘스트 탭 — 👛 지갑 · 📊 오늘 · 💌 편지함 · ✅ 오늘 완료 · 📋 오늘의 미션 · 📦 미션 임시보관함 · 📤 오늘 기록으로 보내기 · 단어장/한자
   ══════════════════════════════════════════════════════════════ */
'use strict';

/* ══════════════════════════ 👾 퀘스트 (엄마 관리) ══════════════════════════
   - 아이 폰의 「퀘스트」와 Supabase public.raehyun_quest_state 한 행을 함께 씁니다.
   - 아이 앱은 비로그인이라 토큰 RPC, 여기(로그인한 엄마)는 quest_mom_* RPC만 씁니다.
   - 포인트·내역·신청 승인·단어장·미션은 모두 서버에서 바로 반영돼요.
*/
/* 한자 150자 기본 목록 — raehyun-quest/index.html의 HANJA_DATA와 같습니다(엄마가 고치면 goal.hanja에 저장).
   여기서 고치거나 지운 것만 서버로 보내요. quest 쪽 기본 목록을 바꾸면 이 블록도 맞춰 주세요. */
const Q_HANJA_BASE = [
  {c:"校",h:"학교 교",u:"학교",e:"교",g:"8급"},
  {c:"敎",h:"가르칠 교",u:"가르칠",e:"교",g:"8급"},
  {c:"九",h:"아홉 구",u:"아홉",e:"구",g:"8급"},
  {c:"國",h:"나라 국",u:"나라",e:"국",g:"8급"},
  {c:"軍",h:"군사 군",u:"군사",e:"군",g:"8급"},
  {c:"金",h:"쇠 금",u:"쇠",e:"금",g:"8급"},
  {c:"南",h:"남녘 남",u:"남녘",e:"남",g:"8급"},
  {c:"女",h:"계집 녀",u:"계집",e:"녀",g:"8급"},
  {c:"年",h:"해 년",u:"해",e:"년",g:"8급"},
  {c:"大",h:"큰 대",u:"큰",e:"대",g:"8급"},
  {c:"東",h:"동녘 동",u:"동녘",e:"동",g:"8급"},
  {c:"六",h:"여섯 륙",u:"여섯",e:"륙",g:"8급"},
  {c:"萬",h:"일만 만",u:"일만",e:"만",g:"8급"},
  {c:"母",h:"어미 모",u:"어미",e:"모",g:"8급"},
  {c:"木",h:"나무 목",u:"나무",e:"목",g:"8급"},
  {c:"門",h:"문 문",u:"문",e:"문",g:"8급"},
  {c:"民",h:"백성 민",u:"백성",e:"민",g:"8급"},
  {c:"白",h:"흰 백",u:"흰",e:"백",g:"8급"},
  {c:"父",h:"아비 부",u:"아비",e:"부",g:"8급"},
  {c:"北",h:"북녘 북",u:"북녘",e:"북",g:"8급"},
  {c:"四",h:"넉 사",u:"넉",e:"사",g:"8급"},
  {c:"山",h:"메 산",u:"메",e:"산",g:"8급"},
  {c:"三",h:"석 삼",u:"석",e:"삼",g:"8급"},
  {c:"生",h:"날 생",u:"날",e:"생",g:"8급"},
  {c:"西",h:"서녘 서",u:"서녘",e:"서",g:"8급"},
  {c:"先",h:"먼저 선",u:"먼저",e:"선",g:"8급"},
  {c:"小",h:"작을 소",u:"작을",e:"소",g:"8급"},
  {c:"水",h:"물 수",u:"물",e:"수",g:"8급"},
  {c:"室",h:"집 실",u:"집",e:"실",g:"8급"},
  {c:"十",h:"열 십",u:"열",e:"십",g:"8급"},
  {c:"五",h:"다섯 오",u:"다섯",e:"오",g:"8급"},
  {c:"王",h:"임금 왕",u:"임금",e:"왕",g:"8급"},
  {c:"外",h:"바깥 외",u:"바깥",e:"외",g:"8급"},
  {c:"月",h:"달 월",u:"달",e:"월",g:"8급"},
  {c:"二",h:"두 이",u:"두",e:"이",g:"8급"},
  {c:"人",h:"사람 인",u:"사람",e:"인",g:"8급"},
  {c:"一",h:"한 일",u:"한",e:"일",g:"8급"},
  {c:"日",h:"날 일",u:"날",e:"일",g:"8급"},
  {c:"長",h:"긴 장",u:"긴",e:"장",g:"8급"},
  {c:"弟",h:"아우 제",u:"아우",e:"제",g:"8급"},
  {c:"中",h:"가운데 중",u:"가운데",e:"중",g:"8급"},
  {c:"靑",h:"푸를 청",u:"푸를",e:"청",g:"8급"},
  {c:"寸",h:"마디 촌",u:"마디",e:"촌",g:"8급"},
  {c:"七",h:"일곱 칠",u:"일곱",e:"칠",g:"8급"},
  {c:"土",h:"흙 토",u:"흙",e:"토",g:"8급"},
  {c:"八",h:"여덟 팔",u:"여덟",e:"팔",g:"8급"},
  {c:"學",h:"배울 학",u:"배울",e:"학",g:"8급"},
  {c:"韓",h:"한국 한",u:"한국",e:"한",g:"8급"},
  {c:"兄",h:"형 형",u:"형",e:"형",g:"8급"},
  {c:"火",h:"불 화",u:"불",e:"화",g:"8급"},
  {c:"家",h:"집 가",u:"집",e:"가",g:"7급Ⅱ"},
  {c:"間",h:"사이 간",u:"사이",e:"간",g:"7급Ⅱ"},
  {c:"江",h:"강 강",u:"강",e:"강",g:"7급Ⅱ"},
  {c:"車",h:"수레 거",u:"수레",e:"거",g:"7급Ⅱ"},
  {c:"工",h:"장인 공",u:"장인",e:"공",g:"7급Ⅱ"},
  {c:"空",h:"빌 공",u:"빌",e:"공",g:"7급Ⅱ"},
  {c:"氣",h:"기운 기",u:"기운",e:"기",g:"7급Ⅱ"},
  {c:"記",h:"기록할 기",u:"기록할",e:"기",g:"7급Ⅱ"},
  {c:"男",h:"사내 남",u:"사내",e:"남",g:"7급Ⅱ"},
  {c:"內",h:"안 내",u:"안",e:"내",g:"7급Ⅱ"},
  {c:"農",h:"농사 농",u:"농사",e:"농",g:"7급Ⅱ"},
  {c:"答",h:"대답 답",u:"대답",e:"답",g:"7급Ⅱ"},
  {c:"道",h:"길 도",u:"길",e:"도",g:"7급Ⅱ"},
  {c:"動",h:"움직일 동",u:"움직일",e:"동",g:"7급Ⅱ"},
  {c:"力",h:"힘 력",u:"힘",e:"력",g:"7급Ⅱ"},
  {c:"立",h:"설 립",u:"설",e:"립",g:"7급Ⅱ"},
  {c:"每",h:"매양 매",u:"매양",e:"매",g:"7급Ⅱ"},
  {c:"名",h:"이름 명",u:"이름",e:"명",g:"7급Ⅱ"},
  {c:"物",h:"물건 물",u:"물건",e:"물",g:"7급Ⅱ"},
  {c:"方",h:"모 방",u:"모",e:"방",g:"7급Ⅱ"},
  {c:"不",h:"아닐 불",u:"아닐",e:"불",g:"7급Ⅱ"},
  {c:"事",h:"일 사",u:"일",e:"사",g:"7급Ⅱ"},
  {c:"上",h:"윗 상",u:"윗",e:"상",g:"7급Ⅱ"},
  {c:"姓",h:"성 성",u:"성",e:"성",g:"7급Ⅱ"},
  {c:"世",h:"인간 세",u:"인간",e:"세",g:"7급Ⅱ"},
  {c:"手",h:"손 수",u:"손",e:"수",g:"7급Ⅱ"},
  {c:"時",h:"때 시",u:"때",e:"시",g:"7급Ⅱ"},
  {c:"市",h:"저자 시",u:"저자",e:"시",g:"7급Ⅱ"},
  {c:"食",h:"먹을 식",u:"먹을",e:"식",g:"7급Ⅱ"},
  {c:"安",h:"편안 안",u:"편안",e:"안",g:"7급Ⅱ"},
  {c:"午",h:"낮 오",u:"낮",e:"오",g:"7급Ⅱ"},
  {c:"右",h:"오른 우",u:"오른",e:"우",g:"7급Ⅱ"},
  {c:"子",h:"아들 자",u:"아들",e:"자",g:"7급Ⅱ"},
  {c:"自",h:"스스로 자",u:"스스로",e:"자",g:"7급Ⅱ"},
  {c:"場",h:"마당 장",u:"마당",e:"장",g:"7급Ⅱ"},
  {c:"電",h:"번개 전",u:"번개",e:"전",g:"7급Ⅱ"},
  {c:"前",h:"앞 전",u:"앞",e:"전",g:"7급Ⅱ"},
  {c:"全",h:"온전 전",u:"온전",e:"전",g:"7급Ⅱ"},
  {c:"正",h:"바를 정",u:"바를",e:"정",g:"7급Ⅱ"},
  {c:"足",h:"발 족",u:"발",e:"족",g:"7급Ⅱ"},
  {c:"左",h:"왼 좌",u:"왼",e:"좌",g:"7급Ⅱ"},
  {c:"直",h:"곧을 직",u:"곧을",e:"직",g:"7급Ⅱ"},
  {c:"平",h:"평평할 평",u:"평평할",e:"평",g:"7급Ⅱ"},
  {c:"下",h:"아래 하",u:"아래",e:"하",g:"7급Ⅱ"},
  {c:"漢",h:"한나라 한",u:"한나라",e:"한",g:"7급Ⅱ"},
  {c:"海",h:"바다 해",u:"바다",e:"해",g:"7급Ⅱ"},
  {c:"話",h:"말씀 화",u:"말씀",e:"화",g:"7급Ⅱ"},
  {c:"活",h:"살 활",u:"살",e:"활",g:"7급Ⅱ"},
  {c:"孝",h:"효도 효",u:"효도",e:"효",g:"7급Ⅱ"},
  {c:"後",h:"뒤 후",u:"뒤",e:"후",g:"7급Ⅱ"},
  {c:"歌",h:"노래 가",u:"노래",e:"가",g:"7급"},
  {c:"口",h:"입 구",u:"입",e:"구",g:"7급"},
  {c:"旗",h:"깃발 기",u:"깃발",e:"기",g:"7급"},
  {c:"同",h:"한가지 동",u:"한가지",e:"동",g:"7급"},
  {c:"洞",h:"골 동",u:"골",e:"동",g:"7급"},
  {c:"冬",h:"겨울 동",u:"겨울",e:"동",g:"7급"},
  {c:"登",h:"오를 등",u:"오를",e:"등",g:"7급"},
  {c:"來",h:"올 래",u:"올",e:"래",g:"7급"},
  {c:"老",h:"늙을 로",u:"늙을",e:"로",g:"7급"},
  {c:"里",h:"마을 리",u:"마을",e:"리",g:"7급"},
  {c:"林",h:"수풀 림",u:"수풀",e:"림",g:"7급"},
  {c:"面",h:"낯 면",u:"낯",e:"면",g:"7급"},
  {c:"命",h:"목숨 명",u:"목숨",e:"명",g:"7급"},
  {c:"文",h:"글월 문",u:"글월",e:"문",g:"7급"},
  {c:"問",h:"물을 문",u:"물을",e:"문",g:"7급"},
  {c:"百",h:"일백 백",u:"일백",e:"백",g:"7급"},
  {c:"夫",h:"지아비 부",u:"지아비",e:"부",g:"7급"},
  {c:"算",h:"셈 산",u:"셈",e:"산",g:"7급"},
  {c:"色",h:"빛 색",u:"빛",e:"색",g:"7급"},
  {c:"夕",h:"저녁 석",u:"저녁",e:"석",g:"7급"},
  {c:"少",h:"적을 소",u:"적을",e:"소",g:"7급"},
  {c:"所",h:"바 소",u:"바",e:"소",g:"7급"},
  {c:"數",h:"셈 수",u:"셈",e:"수",g:"7급"},
  {c:"植",h:"심을 식",u:"심을",e:"식",g:"7급"},
  {c:"心",h:"마음 심",u:"마음",e:"심",g:"7급"},
  {c:"語",h:"말씀 어",u:"말씀",e:"어",g:"7급"},
  {c:"然",h:"그럴 연",u:"그럴",e:"연",g:"7급"},
  {c:"有",h:"있을 유",u:"있을",e:"유",g:"7급"},
  {c:"育",h:"기를 육",u:"기를",e:"육",g:"7급"},
  {c:"邑",h:"고을 읍",u:"고을",e:"읍",g:"7급"},
  {c:"入",h:"들 입",u:"들",e:"입",g:"7급"},
  {c:"字",h:"글자 자",u:"글자",e:"자",g:"7급"},
  {c:"祖",h:"할아비 조",u:"할아비",e:"조",g:"7급"},
  {c:"住",h:"살 주",u:"살",e:"주",g:"7급"},
  {c:"主",h:"주인 주",u:"주인",e:"주",g:"7급"},
  {c:"重",h:"무거울 중",u:"무거울",e:"중",g:"7급"},
  {c:"紙",h:"종이 지",u:"종이",e:"지",g:"7급"},
  {c:"地",h:"땅 지",u:"땅",e:"지",g:"7급"},
  {c:"千",h:"일천 천",u:"일천",e:"천",g:"7급"},
  {c:"天",h:"하늘 천",u:"하늘",e:"천",g:"7급"},
  {c:"川",h:"내 천",u:"내",e:"천",g:"7급"},
  {c:"草",h:"풀 초",u:"풀",e:"초",g:"7급"},
  {c:"村",h:"마을 촌",u:"마을",e:"촌",g:"7급"},
  {c:"秋",h:"가을 추",u:"가을",e:"추",g:"7급"},
  {c:"春",h:"봄 춘",u:"봄",e:"춘",g:"7급"},
  {c:"出",h:"날 출",u:"날",e:"출",g:"7급"},
  {c:"便",h:"편할 편",u:"편할",e:"편",g:"7급"},
  {c:"夏",h:"여름 하",u:"여름",e:"하",g:"7급"},
  {c:"花",h:"꽃 화",u:"꽃",e:"화",g:"7급"},
  {c:"休",h:"쉴 휴",u:"쉴",e:"휴",g:"7급"}
];

/* ══ #180 🎨 미션별 6색 — 영역 이름 없이 색만. 줄 왼쪽의 작은 동그라미를 누르면 색이 한 칸씩 바뀐다.
   저장: 다이어리의 오늘의 미션은 `goal.misColors = {미션id:색}`(설정 저장이 goal 을 통째로 받는다) +
   미션 객체의 `color`, 보관함은 `goal.misBin[i].color`.
   ⚠ `quest_mom_apply('missions')` 는 미션 객체에서 아는 필드만 골라 저장해 `color` 가 떨어질 수 있어
   아이 앱이 읽을 값은 goal.misColors 에 함께 실어 보낸다(SQL 변경 없음).
   아이 앱(raehyun-quest)은 `m.color → goal.misColors[m.id] → 보라` 순으로 읽는다. */
var Q_MIS_COLORS = ['purple','blue','orange','teal','pink','yellow'];   /* 누를 때마다 이 순서로 */
var Q_MIS_COLHEX = {purple:'#6f4be8', blue:'#2b7fff', orange:'#f58220', teal:'#0fa3b1', pink:'#eb4d8a', yellow:'#f2c230'};
var Q_MIS_COLNAME = {purple:'보라', blue:'파랑', orange:'주황', teal:'청록', pink:'분홍', yellow:'노랑'};
/* ══ #202 🎨 영역 이름 — 색 동그라미(팝오버) 아래에 작게 보여 주는 이름. “색 고를때 영역 이름 써줘 헷갈려 ㅜ”
   사용자 확정: 여섯 영역은 영어·학교·학원·집·보스·일반 — 청록=영어 · 파랑=학교 · 분홍=학원 · 주황=일반.
   ⚠ 보라/노랑 중 어느 쪽이 집·보스인지는 사용자 답을 기다리는 중 — 잠정으로 보라=집 · 노랑=보스.
   바꿀 때는 아래 한 줄만 고치면 팝오버 라벨·aria/title·토스트가 모두 따라 바뀐다. */
var Q_MIS_COLAREA = {teal:'영어', blue:'학교', pink:'학원', orange:'일반', purple:'집', yellow:'보스'};
function qMisAreaName(c){ c = qMisColNorm(c) || 'purple'; return Q_MIS_COLAREA[c] || '일반'; }
function qMisColNorm(c){ c = String(c || '').toLowerCase(); return Q_MIS_COLHEX[c] ? c : ''; }
function qMisColorKey(m, idx){ return String((m && m.id) || ('idx' + ((idx || 0) < 0 ? 0 : (idx || 0)))); }
/* 그 줄의 지금 색 — ① 저장 전에 고른 색 ② 서버 goal.misColors ③ 그 객체의 color ④ 보라(기본) */
function qColorOfKey(k, obj){
  k = String(k || '');
  var ov = QST.colorOv || {};
  if(ov[k]) return qMisColNorm(ov[k]) || 'purple';
  var bv = QST.binColOv || {};   /* 보관함에서 아직 저장 전에 고른 색 */
  if(bv[k]) return qMisColNorm(bv[k]) || 'purple';
  var g = (QST.state && QST.state.goal) || {};
  var map = (g && g.misColors && typeof g.misColors === 'object') ? g.misColors : {};
  if(qMisColNorm(map[k])) return qMisColNorm(map[k]);
  if(qMisColNorm(obj && obj.color)) return qMisColNorm(obj.color);
  return 'purple';
}
function qMisColor(m, idx){ return qColorOfKey(qMisColorKey(m, idx), m); }
function qBinColor(x){ return qColorOfKey(String((x && x.id) || ''), x); }
function qMisColorNext(c){ return Q_MIS_COLORS[(Q_MIS_COLORS.indexOf(qMisColNorm(c) || 'purple') + 1) % Q_MIS_COLORS.length]; }
/* 동그라미 버튼 — 화면에는 색 이름을 쓰지 않고 aria-label · title 로만 알려 준다(요청: 이름 없이 색만) */
function qMisColDotHTML(key, color, act, attrs){
  var c = qMisColNorm(color) || 'purple';
  return '<button type="button" class="qmiscol c-' + c + '" data-qact="' + act + '" data-colkey="' + esc(String(key || '')) + '" data-col="' + c + '"'
    + (attrs || '') + ' aria-label="색깔 ' + Q_MIS_COLNAME[c] + ' (' + qMisAreaName(c) + ') — 누르면 색 고르기" title="색깔: ' + Q_MIS_COLNAME[c] + ' · ' + qMisAreaName(c) + ' 영역 · 누르면 6색 중에서 골라요"></button>';
}

/* ══ #181 🎨 동그라미를 누르면 6색 팔레트 팝오버 (#58859)
   전에는 누를 때마다 보라→파랑→… 으로 한 칸씩 바뀌었는데, 이제 그 줄 옆에 6색 동그라미가
   담긴 크림색 알약이 뜨고 하나를 누르면 그 색으로 바로 바뀐다.
   - 카드 안이 아니라 화면(body)에 fixed 로 붙어(기존 글자색 팝오버 .cpop 과 같은 방식)
     좁은 화면에서도 잘리지 않고, 좌우를 6px~ 안으로 당겨 가로로 넘치지 않는다.
   - 팝오버 밖을 누르거나 Escape 를 누르면 색을 바꾸지 않고 닫힌다.
   - 고른 색은 바로 QST.colorOv·binColOv 에 담아 두고(저장 전) 화면만 다시 그린다 —
     적던 이름·포인트는 renderQuest 의 qKeepIn 이 그대로 살린다. */
var qColPopEl = null;
function qColPopClose(){
  if(!qColPopEl) return;
  var e = qColPopEl; qColPopEl = null;
  try{ e.remove(); }catch(err){}
  document.removeEventListener('pointerdown', qColPopOutside, true);
  document.removeEventListener('keydown', qColPopKey, true);
}
function qColPopOutside(e){ if(qColPopEl && !qColPopEl.contains(e.target)) qColPopClose(); }
function qColPopKey(e){ if(e.key === 'Escape' || e.key === 'Esc' || e.keyCode === 27) qColPopClose(); }
function qColApply(key, act, color){
  key = String(key || '');
  color = qMisColNorm(color) || 'purple';
  if(!key){ qColPopClose(); return; }
  if(act === 'bin-color'){
    QST.binColOv = QST.binColOv || {};
    QST.binColOv[key] = color;
    QST.binDirty = true;
  }else{
    QST.colorOv = QST.colorOv || {};
    QST.colorOv[key] = color;
    QST.misDirty = true;
  }
  qColPopClose();
  renderQuest();          /* 적던 이름·포인트는 qKeepIn 이 그대로 되살린다 */
  toast('색깔 ' + qMisAreaName(color));   /* #202 색 이름 대신 영역 이름으로 — “색깔 영어” */
}
function qColPopOpen(btn){
  if(!btn) return;
  var key = String(btn.dataset ? (btn.dataset.colkey || '') : '');
  var act = String(btn.dataset ? (btn.dataset.qact || '') : '');
  if(qColPopEl && qColPopEl.__btn === btn){ qColPopClose(); return; }   /* 같은 동그라미를 다시 누르면 닫기 */
  qColPopClose();
  var cur = '';
  var mm = /(?:^|\s)c-([a-z]+)(?:\s|$)/.exec(String(btn.className || ''));
  if(mm && Q_MIS_COLHEX[mm[1]]) cur = mm[1];
  if(!cur) cur = qMisColNorm(btn.getAttribute('data-col')) || 'purple';
  var pop = document.createElement('div');
  pop.className = 'qcolpop';
  pop.__btn = btn;
  pop.__key = key;
  pop.__act = act;
  pop.setAttribute('role', 'group');
  pop.setAttribute('aria-label', '미션 색깔 고르기 — 색마다 영역 이름이 있어요');
  var h = '<span class="qcolpop-lab">색깔</span>';
  Q_MIS_COLORS.forEach(function(c){
    var area = qMisAreaName(c);   /* #202 동그라미 아래 한 단어 영역 이름(영어·학교·학원·집·보스·일반) */
    h += '<div class="qcolpop-it' + (c === cur ? ' on' : '') + '" data-colpick="' + c + '" style="--c:' + Q_MIS_COLHEX[c] + '">'
       + '<button type="button" class="qcolpop-dot' + (c === cur ? ' on' : '') + '" style="--c:' + Q_MIS_COLHEX[c] + '"'
       + ' aria-label="' + esc(area + ' — ' + Q_MIS_COLNAME[c]) + (c === cur ? ' (지금 색)' : '') + '"'
       + ' title="' + esc(area + ' — ' + Q_MIS_COLNAME[c]) + '"' + (c === cur ? ' aria-pressed="true"' : ' aria-pressed="false"') + '></button>'
       + '<span class="qcolpop-area" aria-hidden="true">' + esc(area) + '</span>'
       + '</div>';
  });
  pop.innerHTML = h;
  pop.addEventListener('click', function(e){
    var d = e.target && e.target.closest ? e.target.closest('[data-colpick]') : null;
    if(!d) return;
    var want = qMisColNorm(d.getAttribute('data-colpick')) || 'purple';
    if(want === cur){ qColPopClose(); return; }   /* 지금 색을 그대로 고르면 저장 표시를 켜지 않는다 */
    qColApply(pop.__key, pop.__act, want);
  });
  document.body.appendChild(pop);
  /* 동그라미 바로 아래(자리가 없으면 위)에 띄우고, 화면 밖으로는 넘기지 않는다 */
  var r = btn.getBoundingClientRect(), w = pop.offsetWidth, hh = pop.offsetHeight;
  var vw = window.innerWidth || document.documentElement.clientWidth;
  var vh = window.innerHeight || document.documentElement.clientHeight;
  var left = Math.min(Math.max(6, r.left - 4), Math.max(6, vw - w - 6));
  var top = r.bottom + 7;
  if(top + hh > vh - 6) top = Math.max(6, r.top - hh - 7);
  pop.style.left = Math.round(left) + 'px';
  pop.style.top = Math.round(top) + 'px';
  qColPopEl = pop;
  document.addEventListener('pointerdown', qColPopOutside, true);
  document.addEventListener('keydown', qColPopKey, true);
}
/* 미션 목록 → goal.misColors (보라 기본값은 넣지 않는다) */
function qMisColorsFrom(list){
  var map = {};
  (list || []).forEach(function(m){
    if(!m || !m.id) return;
    var c = qMisColNorm(m.color) || 'purple';
    if(c !== 'purple') map[String(m.id)] = c;
  });
  return map;
}

/* ══ #181 🎨 새 미션은 ‘그 색 영역의 맨 위’로 (#58804 "내 다이어리에 넣을때 해당 영역 맨위로 가게해주랑")
   새 줄의 색과 같은 색 미션이 이미 있으면 그 첫 줄 **바로 앞**에, 없으면 맨 끝에 넣는다.
   - savedOnly 를 주면 그 안에 있는(저장돼 있던) 줄만 기준으로 본다 → 같은 색 새 줄을 여러 개
     넣어도 색 안에서의 순서는 적은 순서 그대로다.
   - missions 배열 순서가 곧 저장·아이 앱 순서라서(qMisOrdered → quest_mom_apply 'missions'),
     저장 전에 바꿔 둔 순서(QST.misOrder)도 함께 지키려고 부르는 쪽은 qMisOrdered 결과에 넣는다. */
function qInsByColor(list, item, color, savedOnly){
  var arr = list || [];
  var c = qMisColNorm(color) || 'purple';
  for(var i = 0; i < arr.length; i++){
    if(savedOnly && savedOnly.indexOf(arr[i]) < 0) continue;
    if((qMisColNorm(arr[i] && arr[i].color) || 'purple') === c){ arr.splice(i, 0, item); return arr; }
  }
  arr.push(item);
  return arr;
}

function qToday(){
  var d = new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
/* #175+ 📋 오늘의 미션 카드의 오늘 날짜 — ‘12월 11일 금요일’ (한국 시간, 0 패딩 없이)
   #178 — 퀘스트 하루 경계를 새벽 2시로 옮겨(+7h) 자정~1:59 에도 어제 미션 날짜가 그대로 보인다. */
function qTodayLabel(){
  var d = new Date(Date.now() + 7 * 3600 * 1000);
  var w = ['일','월','화','수','목','금','토'][d.getUTCDay()];
  return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 ' + w + '요일';
}
/* 서버가 주는 시각(UTC ISO)을 ‘퀘스트 하루’ 날짜로 바꾼다.
   #161 새벽 3시 50분 기준 → KST 자정(UTC+9) 기준 → **#178 새벽 2시(02:00 KST) 기준**.
   류류님(2026-12-13 22:57): “기록 리셋 새벽 2시로 바꿔주라 ㅜㅜ 오늘꺼 아직못보냈어 ㅜㅜ”
   · 시각(ISO 문자열·ms·Date) → +7시간(= KST +9h 에서 2시간 뺀 값) 해서 02:00 에 날짜가 바뀐다.
     예: 12/14 01:30 KST(= 12/13T16:30Z) → 12-13 · 12/14 02:00 KST(= 12/13T17:00Z) → 12-14
   · 날짜만 오는 값('2026-12-13' — 미션 clearedAt · st.day 등)은 그대로 돌려준다.
     Date.parse('2026-12-13') 은 UTC 00:00 이라 +7h 하면 12-12 로 밀리기 때문! */
var Q_DAY_OFFSET_MS = 7 * 3600 * 1000;   /* 02:00 KST 하루 경계 */
function qIsoDay(s){
  try{
    if(typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.trim())) return s.trim();
    var ms = (s instanceof Date) ? s.getTime() : (typeof s === 'number' ? s : Date.parse(String(s)));
    if(!isFinite(ms)) return '';
    return new Date(ms + Q_DAY_OFFSET_MS).toISOString().slice(0, 10);
  }catch(e){ return ''; }
}
/* ══ #194 🔄 오늘 기록 리셋 — 오늘 02:00 KST 시작과 goal.todayResetAt · goal.manualResetAt(엄마 🔄 완료 리셋 #197) 중
   가장 늦은 시각(cutoff) 이후의 기록만 ‘오늘’로 센다 ══
   · 지갑 총 포인트(points)·📜 포인트 내역·✅ 오늘 완료는 todayResetAt(🔄 오늘 기록 리셋)으로는 건드리지 않는다.
     다만 🔄 완료 리셋(manualResetAt) 때는 생활 루틴·오늘 N개·오늘 완료·오늘 기록 보내기도 그 시각 이후만 센다(#197).
   · cutoff 는 📊 오늘 4개 숫자 · 상세 시트 · 오늘 +NP(qTodayEarn) · 📤 오늘 기록으로 보내기가 함께 쓴다. */
function qDayStartMs(today){
  var t = today || qIsoDay(Date.now());
  var ms = Date.parse(String(t) + 'T00:00:00Z');
  return isFinite(ms) ? ms - Q_DAY_OFFSET_MS : 0;   /* 그 퀘스트 하루의 02:00 KST = 전날 17:00 UTC */
}
/* #197 — 엄마 🔄 완료 리셋(goal.manualResetAt · goal.manualResetSeq) — 다이어리·아이 앱 공용 기준 */
function qManualResetMs(){
  var g = (QST.state && QST.state.goal) || {};
  var ms = g.manualResetAt ? Date.parse(String(g.manualResetAt)) : 0;
  return isFinite(ms) ? ms : 0;
}
function qManualResetSeq(){
  var g = (QST.state && QST.state.goal) || {};
  var n = Number(g.manualResetSeq);
  return (isFinite(n) && n > 0) ? Math.floor(n) : 0;
}
function qAfterManualReset(at){
  var rst = qManualResetMs();
  if(!rst) return true;
  if(at === null || at === undefined || at === '') return false;
  var ms = (typeof at === 'number') ? at : Date.parse(String(at));
  return isFinite(ms) && ms >= rst;
}
function qTodayResetMs(){
  var g = (QST.state && QST.state.goal) || {};
  var a = g.todayResetAt ? Date.parse(String(g.todayResetAt)) : 0;
  var b = g.manualResetAt ? Date.parse(String(g.manualResetAt)) : 0;
  var ms = Math.max(isFinite(a) ? a : 0, isFinite(b) ? b : 0);   /* #197 — 🔄 완료 리셋도 같은 기준(더 늦은 시각) */
  return isFinite(ms) ? ms : 0;
}
function qTodayCutoff(today){
  var t = today || qIsoDay(Date.now());
  return Math.max(qDayStartMs(t), qTodayResetMs());
}
function qTodayResetActive(today){
  var t = today || qIsoDay(Date.now());
  var rst = qTodayResetMs();
  return rst > qDayStartMs(t) && qIsoDay(rst) === t;
}
function qTodayResetHM(today){
  var rst = qTodayResetMs();
  if(!rst || !qTodayResetActive(today)) return '';
  var d = new Date(rst + 9 * 3600 * 1000);   /* KST */
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}
function qAfterCutoff(at, today){
  if(at === null || at === undefined || at === '') return false;
  var ms = (typeof at === 'number') ? at : Date.parse(String(at));
  if(!isFinite(ms)) return false;
  return ms >= qTodayCutoff(today);
}
function qNum(v){ return Math.round(Number(v)||0).toLocaleString('ko-KR'); }
function qWhen(s){
  try{
    var d = new Date(s); if(isNaN(d.getTime())) return '';
    return (d.getMonth()+1)+'/'+d.getDate()+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  }catch(e){ return ''; }
}
function qVal(id){ var el = $(id); return el ? String(el.value||'') : ''; }
function qNumVal(id){ var el = $(id); var n = Number(el ? el.value : 0); return isFinite(n) ? Math.round(n) : 0; }
function qNewId(){ return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2,6); }
function qNorm(w){ return String(w||'').toLowerCase().replace(/[^a-z0-9]/g,''); }

/* ══ #196 🔧 단어장 동기화 & 삭제된 유닛 부활 방지 ════════════════════════════════
   2026-12-19 류류님 (#70614 · #70663 · #70716 · #70742)
   ① 엄마가 묶음/단어를 지우면 goal.delUnits("책|묶음") · goal.delWords("책|단어")에 톰스톤을 남겨
      아이 앱(raehyun-quest v3.6.48+)이 내장 기본 단어를 되살리지 않게 합니다.
   ② "그냥 그 자료는 삭제해줭"(#70742) — Unit 03-1 · Unit 03-2 · Unit 04-2는 기본 목록에서 삭제한 자료.
      다이어리 단어장(서버 words)에 남아 있으면 한 번 깔끔히 정리하고 goal.delUnits 에 기록합니다.
   ③ v3.6.44 새 유닛 Alaska · Race 24단어만, 아직 시드하지 않았고(!goal.deckSync196) 지운 적(delUnits)이
      없으면 quest_mom_get 로드 때 한 번 자동으로 시드합니다(Race 는 hidden:true로 시작 · goal.deckSync196=true).
   SQL 변경 0 — 모두 quest_mom_apply('settings' {goal}) · quest_mom_apply('words' {words}) 로 저장합니다. */
var Q_DECK_RETIRED_RP = ['Unit 03-1', 'Unit 03-2', 'Unit 04-2'];
var Q_DECK_RP_ALASKA = [
  {w:'significantly', d:'in a way that is important enough to have an effect on something or to be noticed', hint:'상당히, 크게 · 눈에 띄게 차이가 날 만큼 아주 많이'},
  {w:'slightly',      d:'a little', hint:'약간, 조금 · 큰 차이는 아니고 아주 살짝, 조금만'},
  {w:'outrageous',    d:'very surprising and shocking', hint:'터무니없는 · 상식에 어긋나고 너무 지나쳐서 어이가 없는'},
  {w:'exploit',       d:'to make use of something, sometimes without care or attention', hint:'개발하다, 활용하다 · 땅속이나 자연에 있는 자원을 캐내어 쓸모 있게 쓰다'},
  {w:'aside',         d:'apart from or not included', hint:'~을 제쳐두고 · 어떤 문제나 생각을 잠깐 옆으로 치워 두고'},
  {w:'wage',          d:'the money you get for working', hint:'임금, 급여 · 일을 한 대가로 받는 돈 (월급)'},
  {w:'astounded',     d:'amazed or surprised', hint:'몹시 놀란 · 믿기지 않을 만큼 대단한 것을 보고 깜짝 놀란'},
  {w:'compensate',    d:'to do something, that makes up for a loss or a wrong; to pay for something', hint:'보상하다, 보충하다 · 물가가 비싸서 힘든 만큼 월급을 더 주어 부족함을 채워 주다'},
  {w:'frontier',      d:'the boundary between two places; the edge of land where people live, beyond that is wild and unknown land', hint:'개척지, 경계 · 사람들이 아직 많이 가 보지 않은 새로운 땅의 끝자락'},
  {w:'territory',     d:'land', hint:'영토, 지역 · 한 나라가 주인으로 다스리는 땅이나 넓은 구역'},
  {w:'obvious',       d:'very easy to see, notice, or understand', hint:'명백한, 분명한 · 누가 봐도 금방 알 수 있을 만큼 뚜렷한'},
  {w:'weakness',      d:'a weak point; a disadvantage', hint:'약점, 단점 · 부족하거나 불편해서 아쉬운 점'}
];
var Q_DECK_RP_RACE = [
  {w:'settlement',   d:'a town or village', hint:'정착지, 마을 · 사람들이 새로 모여 살면서 이룬 작은 마을'},
  {w:'frigid',       d:'extremely cold', hint:'몹시 추운, 얼어붙은 · 살을 에는 듯이 뼈가 시릴 정도로 아주 추운'},
  {w:'guard',        d:'to protect and defend', hint:'지키다, 보호하다 · 위험이나 해로운 것으로부터 안전하게 막아 주다'},
  {w:'protective',   d:'able to protect', hint:'보호하는 · 다치거나 위험하지 않게 안전하게 감싸 지켜 주는'},
  {w:'awareness',    d:'the state of knowing or realizing that something is present or happening', hint:'인식, 관심 · 어떤 일이나 가치를 제대로 알고 신경 쓰는 마음'},
  {w:'absolute',     d:'total and complete', hint:'절대적인, 완전한 · 조금의 예외도 없이 가장 끝까지 줄이거나 채운'},
  {w:'trail',        d:'a path or track through a wild area', hint:'길, 오솔길, 코스 · 산이나 눈밭을 따라 이어진 길이나 경주 코스'},
  {w:'howling',      d:'describing a loud high sound that is similar to the sound made by the wind or a wolf', hint:'울부짖는, 거센 · 바람이나 눈보라가 늑대 울음소리처럼 세차게 몰아치는'},
  {w:'resource',     d:'something that can be used to help achieve something', hint:'자원, 자산 · 생활이나 일에 꼭 필요하고 도움이 되는 소중한 것'},
  {w:'obstacle',     d:'an event or situation that makes it difficult to achieve something', hint:'장애물 · 앞으로 나아가는 길을 막아 방해하는 물건이나 어려움'},
  {w:'hardship',     d:'difficulties', hint:'고난, 어려움 · 견디기 힘들 만큼 몹시 괴롭고 고생스러운 일'},
  {w:'blizzard',     d:'a very strong winter storm', hint:'눈보라 · 강한 바람과 함께 눈이 앞을 가릴 정도로 쏟아지는 현상'}
];
function qDeckUnitKey(book, unit){ return String(book || 'pathways') + '|' + String(unit == null ? '' : unit).trim(); }
function qDeckWordKey(book, word){ return String(book || 'pathways') + '|' + qNorm(word); }
function qDeckUnitRetired(w){
  if(!w || (w.book || 'pathways') !== 'reading_planet') return false;
  var u = String(w.unit || '').trim();
  for(var i = 0; i < Q_DECK_RETIRED_RP.length; i++){
    if(u.indexOf(Q_DECK_RETIRED_RP[i]) === 0) return true;
  }
  return false;
}
function qGoalDelUnits(g){
  g = g || (QST.state && QST.state.goal) || {};
  return Array.isArray(g.delUnits) ? g.delUnits.map(function(x){ return String(x == null ? '' : x).trim(); }).filter(function(x){ return !!x; }) : [];
}
function qGoalDelWords(g){
  g = g || (QST.state && QST.state.goal) || {};
  return Array.isArray(g.delWords) ? g.delWords.map(function(x){ return String(x == null ? '' : x).trim(); }).filter(function(x){ return !!x; }) : [];
}
function qDeckUnitPresent(list, book, unit){
  return (list || []).some(function(w){
    return w && (w.book || 'pathways') === book && String(w.unit || '').trim() === String(unit || '').trim();
  });
}
/* #196 — 서버 words 와 goal 을 함께 저장할 때: settings(goal) 먼저 → words 순서.
   톰스톤을 먼저 남겨 두어야 중간에 끊겨도 아이 앱이 삭제된 단어를 되살리지 않습니다.
   #198 — 화면에 먼저 낙관적으로 반영하고, 서버 저장은 직렬 큐로 뒤에서 합니다. */
function qDeckSave196(goal, words, okMsg, wordsChanged){
  var stRef = QST.state;
  var seq = 0;
  if(stRef){
    if(goal) stRef.goal = qCloneJSON(goal);
    if(wordsChanged) qOptWords(stRef, {words: words});
    seq = qNextMutSeq();
    renderQuest();
  }
  if(okMsg) toast(okMsg);
  return qQueueTask(function(){
    if(!CLOUD.session) return null;
    var chain = Promise.resolve();
    if(goal) chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'settings', p_payload:{goal:goal}}); });
    if(wordsChanged) chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'words', p_payload:{words:words}}); });
    return chain.then(function(j){
      if(j && j.state && seq && seq === (QST.mutSeq || 0) && QST.state === stRef){
        QST.state = j.state; QST.rev = j.rev || 0; QST.at = Date.now(); QST.err = '';
        qRenderAdopt();
      }
      return j;
    }, function(e){ qErrToast(e); });
  });
}
/* #196 — quest_mom_get 로 받아 온 뒤 한 번만(#196 시드) 단어장을 정리·동기화:
   ① Unit 03-1 · 03-2 · 04-2 가 서버 words 에 남아 있으면 지우고 delUnits 에 기록
   ② Alaska · Race 가 없고(톰스톤 아닌 유닛) 아직 deckSync196 전이면 24단어 시드 → goal.deckSync196=true */
async function qDeckSeed196(){
  var st = QST.state;
  if(!st || !CLOUD.session) return false;
  if(qSaving()) return false;                /* #198 저장 중이면 이번 로드는 건너뛴다 */
  var g0 = (st.goal && typeof st.goal === 'object') ? st.goal : {};
  if(g0.deckSync196) return false;
  var words = Array.isArray(st.words) ? st.words : [];
  if(!words.length) return false;          /* 서버 단어장이 아직 비어 있으면 손대지 않는다 */
  if(QST.deckSyncBusy) return false;
  QST.deckSyncBusy = true;
  try{
    var delU = qGoalDelUnits(g0).slice();
    var delW = qGoalDelWords(g0).slice();
    var out = [], changedWords = false;
    words.forEach(function(w){
      if(qDeckUnitRetired(w)){
        changedWords = true;
        var uk = qDeckUnitKey(w.book, w.unit);
        if(delU.indexOf(uk) < 0) delU.push(uk);
        return;
      }
      out.push(w);
    });
    var have = {};
    out.forEach(function(w){ have[qDeckWordKey(w.book, w.w)] = 1; });
    function seedUnit(list, unit, src, hidden){
      if(delU.indexOf(qDeckUnitKey('reading_planet', unit)) >= 0) return;
      list.forEach(function(u){
        var wk = qDeckWordKey('reading_planet', u.w);
        if(have[wk]) return;
        if(delW.indexOf(wk) >= 0) return;
        have[wk] = 1;
        var nw = {id:qNewId(), w:u.w, p:'', d:u.d || '', e:'', book:'reading_planet', unit:unit, src:src,
                  doneAt:null, spokeAt:null, wroteAt:null};
        if(u.hint) nw.hint = u.hint;
        if(hidden) nw.hidden = true;
        out.push(nw);
        changedWords = true;
      });
    }
    seedUnit(Q_DECK_RP_ALASKA, 'Alaska', 'Reading Planet · Alaska', false);
    seedUnit(Q_DECK_RP_RACE, 'Race', 'Reading Planet · Race', true);
    if(changedWords){
      var j1 = await qRpc('quest_mom_apply', {p_op:'words', p_payload:{words: out}});
      if(j1 && j1.state){ QST.state = j1.state; QST.rev = j1.rev || 0; QST.at = Date.now(); QST.err = ''; }
    }
    var gBase = (QST.state && QST.state.goal && typeof QST.state.goal === 'object') ? QST.state.goal : g0;
    var g1 = Object.assign({}, gBase);
    g1.delUnits = delU; g1.delWords = delW; g1.deckSync196 = true;
    var j2 = await qRpc('quest_mom_apply', {p_op:'settings', p_payload:{goal: g1}});
    if(j2 && j2.state){ QST.state = j2.state; QST.rev = j2.rev || 0; QST.at = Date.now(); QST.err = ''; }
    return true;
  }catch(e){
    return false;                          /* 실패하면 deckSync196 이 아직 안 찍혀 다음 불러오기 때 다시 */
  }finally{
    QST.deckSyncBusy = false;
  }
}

async function qRpc(fn, body){
  var r = await sbApi('/rest/v1/rpc/'+fn, {method:'POST', body:body||{}});
  if(!r.ok) throw new Error((r.data && (r.data.message||r.data.msg||r.data.hint)) || ('HTTP '+r.status));
  return r.data;
}
/* ── #158 퀘스트 탭에서 입력 중이면 폴링이 화면을 다시 그리지 않는다 ──
   25초 폴링이 renderQuest()로 #view-quest 전체를 갈아 끼우면 적던 글자가 사라졌다.
   ① 입력 중(포커스가 퀘스트 탭의 INPUT·TEXTAREA·SELECT)이면 qLoad 를 건너뛴다.
   ② 서버 값이 이전과 같으면 renderQuest 를 부르지 않는다(qDrawnSig 비교). */
function qTyping(){
  var box = $('view-quest');
  if(!box) return false;
  var ae = document.activeElement;
  if(!ae || ae === document.body || ae === document.documentElement) return false;
  var tag = String(ae.tagName || '').toUpperCase();
  if(tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return false;
  return box.contains(ae);
}
function qSig(st, err){
  try{ return JSON.stringify(st === undefined ? null : st) + '|' + String(err || ''); }
  catch(e){ return 'x' + Date.now(); }
}
var qDrawnSig = null;   /* 마지막으로 그린 화면의 상태 서명 */
function qSyncAtLabel(){
  var n = $('qSyncAt');
  if(!n) return;
  n.textContent = qSaving() ? '⏳ 저장 중…' : (QST.at ? '☁️ ' + qWhen(QST.at) : '');
}

/* ══ #198 ⚡ 낙관적 화면 반영 + 백그라운드 직렬 저장 큐 ═══════════════════════════
   2026-12-21 류류님 — 👾 퀘스트 탭에서 ✕(mis-del)·📦(mis-bin) 등 버튼을 누를 때 “지금 왜이렇게 버벅거리지?”
   · qApply 는 이제 서버 응답을 기다리지 않고 QST.state 를 먼저 바꿔 renderQuest() 로 바로 반영한다(낙관적).
   · 서버 저장(quest_mom_apply)은 Q_SAVE.chain 직렬 큐로 하나씩 보낸다 — 연타해도 요청이 겹치지 않고,
     앞선 응답이 최신 화면을 덮지 않는다(seq === QST.mutSeq 이고 같은 state 일 때만 서버 상태를 채택).
   · 저장 중/완료는 우상단 ☁️ 알약(⏳ 저장 중 → ✓ 저장됨)과 카드의 #qSyncAt 에 자연스럽게 보인다(조작은 막지 않음).
   · 백그라운드 저장이 실패하면 토스트로 알리고, 큐가 빈 뒤 quest_mom_get 으로 서버 상태를 다시 불러 복구한다.
   SQL 변경 0 — 기존 quest_mom_apply 그대로. */
var Q_SAVE = {chain: Promise.resolve(), pending: 0, needRefresh: false};
var qPillTimer = null;
function qSaving(){ return Q_SAVE.pending > 0; }
function qCloneJSON(v){ try{ return JSON.parse(JSON.stringify(v)); }catch(e){ return v; } }
function qKstDateStr(){ try{ return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }catch(e){ return ''; } }
function qNextMutSeq(){ QST.mutSeq = (QST.mutSeq || 0) + 1; return QST.mutSeq; }
/* 우상단 동기화 알약 + 카드의 ☁️ 시각 — 저장 중/완료만 자연스럽게 보여 주고 화면 조작은 막지 않는다 */
function qSavePill(kind){
  var el = $('cloudPill');
  if(el && CLOUD.session){
    if(kind === 'saving'){
      el.textContent = '⏳ 저장 중'; el.className = 'cloud-pill syncing'; el.title = '퀘스트를 클라우드에 저장하는 중';
      if(qPillTimer){ clearTimeout(qPillTimer); qPillTimer = null; }
    }else if(kind === 'saved'){
      el.textContent = '✓ 저장됨'; el.className = 'cloud-pill saved'; el.title = '퀘스트를 클라우드에 저장했어요';
      if(qPillTimer) clearTimeout(qPillTimer);
      qPillTimer = setTimeout(function(){
        qPillTimer = null;
        if(qSaving()) return;
        try{ if(typeof restoreSavePill === 'function') restoreSavePill(); else if(typeof setPill === 'function') setPill('synced'); }catch(e){}
      }, 1700);
    }else{
      if(qPillTimer){ clearTimeout(qPillTimer); qPillTimer = null; }
      try{ if(typeof restoreSavePill === 'function') restoreSavePill(); else if(typeof setPill === 'function') setPill('synced'); }catch(e){}
    }
  }
  qSyncAtLabel();
}
/* 직렬 저장 큐 — job 은 Promise 를 돌려주는 함수. 하나가 끝나야 다음이 시작된다. */
function qQueueTask(job){
  Q_SAVE.pending++;
  if(Q_SAVE.pending === 1) qSavePill('saving');
  else qSyncAtLabel();
  var run = Q_SAVE.chain.then(function(){ return job(); });
  Q_SAVE.chain = run.then(function(){}, function(){});
  run.then(qQueueSettle, qQueueSettle);
  return run;
}
function qQueueSettle(){
  Q_SAVE.pending = Math.max(0, Q_SAVE.pending - 1);
  if(Q_SAVE.pending > 0) return;
  if(Q_SAVE.needRefresh){
    Q_SAVE.needRefresh = false;
    if(CLOUD.session){
      qSavePill('saving');
      var pr = null;
      try{ pr = qLoad(true); }catch(e){}
      if(pr && pr.then) pr.then(function(){ if(!qSaving()){ qSavePill('saved'); try{ toast('서버 상태로 되돌렸어요', 2400); }catch(e){} } });
    }else qSavePill('synced');
    return;
  }
  qSavePill('saved');
}
/* 서버 응답을 받았을 때 — 최신 상태일 때만 채택하고, 그린 화면과 달라졌을 때만 다시 그린다 */
function qRenderAdopt(){
  if(qDrawnSig !== qSig(QST.state, QST.err)) renderQuest();
  else { qSyncAtLabel(); syncQuestBadge(); }
}
function qErrToast(e){
  var msg = (e && e.message) || '저장하지 못했어요';
  QST.err = msg; Q_SAVE.needRefresh = true;
  if(CLOUD.session) toast('저장 실패 · ' + QST.err, 3200);
  return msg;
}
/* ── 낙관적 상태 반영 — quest_mom_apply 의 머지 규칙을 브라우저에서 그대로 흉내 낸다 ── */
function qOptAward(st, delta, label, idv){
  delta = Math.round(Number(delta) || 0);
  if(!delta) return;
  st.points = Math.max(0, Math.round(Number(st.points) || 0) + delta);
  st.earned = Math.round(Number(st.earned) || 0) + Math.max(delta, 0);
  st.redeemed = Math.round(Number(st.redeemed) || 0) + Math.max(-delta, 0);
  var hid = String(idv || '') || ('hopt' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  var hist = Array.isArray(st.history) ? st.history : (st.history = []);
  hist.unshift({id: hid, at: new Date().toISOString(), delta: delta, label: String(label || '')});
}
function qOptMissions(st, pl){
  var src = (pl && Array.isArray(pl.missions)) ? pl.missions : [];
  var cur = Array.isArray(st.missions) ? st.missions : [];
  var by = {};
  cur.forEach(function(m){ if(m && m.id != null) by[String(m.id)] = m; });
  st.missions = src.map(function(i){
    var s = (i && i.id != null) ? by[String(i.id)] : null;
    var o = {};
    if(s) for(var k in s) if(Object.prototype.hasOwnProperty.call(s, k)) o[k] = qCloneJSON(s[k]);
    for(var k2 in i) if(Object.prototype.hasOwnProperty.call(i, k2)) o[k2] = qCloneJSON(i[k2]);
    if(s){
      if(!Object.prototype.hasOwnProperty.call(i, 'clearedAt')) o.clearedAt = s.clearedAt;
      if(o.openAt === undefined) o.openAt = s.openAt;
      if(!Object.prototype.hasOwnProperty.call(i, 'pendingAt')){ o.pendingAt = s.pendingAt; o.pendingTs = s.pendingTs; }
      if(o.cancelTs === undefined) o.cancelTs = s.cancelTs;
    }
    return o;
  });
}
function qOptWords(st, pl){
  var src = (pl && Array.isArray(pl.words)) ? pl.words : [];
  var cur = Array.isArray(st.words) ? st.words : [];
  var by = {};
  cur.forEach(function(w){ if(w && w.id != null) by[String(w.id)] = w; });
  st.words = src.map(function(i){
    var s = (i && i.id != null) ? by[String(i.id)] : null;
    var o = qCloneJSON(i) || {};
    if(s){
      ['doneAt','boss','spokeAt','speakCount','wroteAt','writeCount'].forEach(function(k){
        if(s[k] !== undefined && s[k] !== null && (o[k] === undefined || o[k] === null)) o[k] = qCloneJSON(s[k]);
      });
    }
    return o;
  });
}
function qOptRequest(st, pl){
  var reqid = String((pl && pl.id) || ''), status = (pl && pl.status) || 'no';
  var list = Array.isArray(st.pointRequests) ? st.pointRequests : [];
  list.forEach(function(r){
    if(!r || String(r.id) !== reqid) return;
    r.status = status;
    r.decidedAt = new Date().toISOString();
    r.award = (status === 'ok') ? Math.round(Number(pl.award) || 0) : 0;
    if(pl.say != null) r.say = String(pl.say);
  });
  if(status === 'ok'){
    var d = Math.max(0, Math.round(Number(pl.award) || 0));
    if(d) qOptAward(st, d, '💌 포인트 신청 승인 · ' + String(pl.memo || ''), '');
  }
}
function qOptMissionOk(st, pl){
  var id = String((pl && pl.id) || '');
  var mis = null;
  (Array.isArray(st.missions) ? st.missions : []).forEach(function(m){ if(!mis && m && String(m.id || '') === id) mis = m; });
  if(!mis) return false;
  mis.clearedAt = qKstDateStr();   /* 서버 _q_day() — KST 날짜 문자열 */
  mis.pendingAt = null; mis.pendingTs = null;
  var d = Math.round(Number(mis.pts) || 0);
  if(d > 0) qOptAward(st, d, '✉️ 비밀미션 · ' + String(mis.title || ''), pl.historyId || '');
  return true;
}
function qOptAppeal(st, pl){
  var id = String((pl && pl.id) || ''), status = (pl && pl.status) || 'retry';
  (Array.isArray(st.appeals) ? st.appeals : []).forEach(function(a){
    if(a && String(a.id) === id){ a.status = status; a.decidedAt = new Date().toISOString(); if(pl.note != null) a.note = pl.note; }
  });
  if(status === 'ok'){
    var d = Math.round(Number(pl.delta) || 0);
    if(d) qOptAward(st, d, '🛡️ 항의 인정 · ' + String(pl.word || ''), '');
  }
}
/* QST.state 에 낙관적으로 반영 — 반영했으면 true. (mutSeq 증가는 호출한 쪽에서) */
function qOptimistic(op, payload){
  var st = QST.state;
  if(!st) return false;
  payload = payload || {};
  if(op === 'settings'){
    if(Object.prototype.hasOwnProperty.call(payload, 'goal')) st.goal = qCloneJSON(payload.goal);
    if(Object.prototype.hasOwnProperty.call(payload, 'momNote')) st.momNote = payload.momNote;
    if(Object.prototype.hasOwnProperty.call(payload, 'wordPts')) st.wordPts = payload.wordPts;
    return true;
  }
  if(op === 'missions'){ qOptMissions(st, payload); return true; }
  if(op === 'words'){ qOptWords(st, payload); return true; }
  if(op === 'award'){ qOptAward(st, payload.delta, payload.label, payload.id); return true; }
  if(op === 'request'){ qOptRequest(st, payload); return true; }
  if(op === 'mission_ok'){ return qOptMissionOk(st, payload); }
  if(op === 'appeal'){ qOptAppeal(st, payload); return true; }
  return false;
}
function qApply(op, payload, okMsg){
  if(!QST.state) return Promise.resolve(null);
  var handled = qOptimistic(op, payload);
  var seq = qNextMutSeq();
  var stRef = QST.state;
  if(handled) renderQuest();
  if(okMsg) toast(okMsg);
  return qQueueTask(function(){
    if(!CLOUD.session) return null;
    return qRpc('quest_mom_apply', {p_op:op, p_payload:payload||{}}).then(function(j){
      if(j && j.state && seq === (QST.mutSeq || 0) && QST.state === stRef){
        QST.state = j.state; QST.rev = j.rev||0; QST.at = Date.now(); QST.err = '';
        qRenderAdopt();
      }else if(QST.state === stRef){ QST.err = ''; }
      return j;
    }, function(e){ qErrToast(e); });
  });
}
async function qLoad(force){
  if(!force && qTyping()) return;   /* #158 입력 중엔 건너뛴다 — 직접 누른 ↻ 만 예외 */
  /* #166 길게 눌러 순서를 옮기는 중에 15초 폴링이 화면을 다시 그리면 잡고 있던 줄이 사라진다 */
  if(!force && typeof QDRAG !== 'undefined' && QDRAG && (QDRAG.active || QDRAG.row)) return;
  /* #198 백그라운드 저장 중이면 폴링은 건너뛰고, 직접 누른 ↻ 는 큐가 빈 뒤에 새로 읽는다 */
  if(qSaving()){
    if(!force) return;
    while(qSaving()){ try{ await Q_SAVE.chain; }catch(e){ break; } }
  }
  if(!CLOUD.session){
    /* #193 비로그인 — 남아 있던 퀘스트 상태를 비우고 로그인 안내만 보여 준다 */
    QST.state = null; QST.at = 0; QST.rev = 0;
    QST.err = '로그인하면 퀘스트를 불러올 수 있어요';
    if(!force && qDrawnSig === qSig(null, 'login')) return;
    renderQuest(); return;
  }
  QST.busy = true; QST.err = '';
  try{
    var j = await qRpc('quest_mom_get');
    if(qSaving()){ QST.busy = false; return; }   /* 받아 오는 사이 새 저장이 시작됐으면 덮지 않는다 */
    if(j && j.state && Object.keys(j.state).length){
      if(QST.state && QST.rev && typeof j.rev === 'number' && j.rev < QST.rev){ QST.busy = false; return; }
      QST.state = j.state; QST.rev = j.rev||0; QST.at = Date.now();
      try{ await qDeckSeed196(); }catch(e){}   /* #196 — 처음 한 번만 단어장 정리·Alaska/Race 시드 */
      try{ await qBinAutoMigrate(); }catch(e){}   /* #200 — 처음 한 번만 📦 보관함을 제목의 요일로 폴더에 나눔 */
    }else if(!QST.state){
      QST.err = '아이 폰에서 한 번 열면 기록이 올라와요';
    }
  }catch(e){ QST.err = (e && e.message) || '불러오지 못했어요'; }
  QST.busy = false;
  if(qSaving()) return;
  /* #158 받아 온 값이 이전과 같으면 다시 그리지 않는다(동기화 시각만 갱신) */
  if(force || qDrawnSig !== qSig(QST.state, QST.err)) renderQuest();
  else { qSyncAtLabel(); syncQuestBadge(); }
}
function qReqMemo(id){
  var list = (QST.state && QST.state.pointRequests) || [];
  for(var i=0;i<list.length;i++) if(list[i].id === id) return list[i].memo || '';
  return '';
}
/* ── #156 🛡️ 항의는 대기가 0이면 접힌 채로 — 대기가 생기면 펼쳐서 보여 준다(직접 누른 기억이 있으면 그쪽을 따른다) ── */
function qAppealsOpen(){
  var a = (QST.state && Array.isArray(QST.state.appeals)) ? QST.state.appeals : [];
  var pend = a.filter(function(x){ return x && x.status === 'pending'; }).length;
  return QST.open.appeals === null ? pend > 0 : !!QST.open.appeals;
}
/* ── #156 ⭐ 포인트 즐겨찾기 — 이 기기에 저장(localStorage['ld_quest_favs']), 처음엔 ⭐ 리드인 +300P 하나 ── */
var Q_FAV_KEY = 'ld_quest_favs';
var Q_FAV_SEED = [{label:'리드인', pts:300}];
function qFavsWrite(list){
  try{ localStorage.setItem(Q_FAV_KEY, JSON.stringify(list)); }catch(e){}
}
function qFavs(){
  var list = null;
  try{
    var raw = localStorage.getItem(Q_FAV_KEY);
    if(raw !== null){ var a = JSON.parse(raw); list = Array.isArray(a) ? a : []; }
  }catch(e){ list = []; }
  if(list === null){ list = Q_FAV_SEED.slice(); qFavsWrite(list); }
  var out = [];
  list.forEach(function(f){
    if(!f) return;
    var lab = String(f.label || '').trim().slice(0,30);
    var p = Math.round(Number(f.pts) || 0);
    if(!lab || p < 1) return;
    out.push({label:lab, pts:Math.min(9999, p)});
  });
  return out;
}
function qFavHTML(){
  var favs = qFavs();
  var pills = favs.map(function(f, i){
    return '<span class="qfav-pill">'
      + '<button type="button" class="qfav-use" data-qact="fav-use" data-i="' + i + '" title="' + esc(f.label) + ' ' + qNum(f.pts) + 'P 채우기">⭐ ' + esc(f.label) + ' <b>+' + qNum(f.pts) + 'P</b></button>'
      + '<button type="button" class="qfav-x" data-qact="fav-del" data-i="' + i + '" aria-label="' + esc(f.label) + ' 즐겨찾기 빼기">×</button>'
      + '</span>';
  }).join('');
  return '<div class="qfav">'
    + '<div class="qrow" style="justify-content:space-between"><span class="qfav-t">⭐ 즐겨찾기</span>'
    + '<button type="button" class="qbtn sm" data-qact="fav-add" aria-label="지금 적은 P와 이유를 즐겨찾기에 추가">＋ 추가</button></div>'
    + (favs.length
        ? '<div class="qfav-list">' + pills + '</div>'
        : '<div class="qsub" style="margin-top:4px">지금 적은 P와 이유를 담아 두면 한 번에 채울 수 있어요.</div>')
    + '</div>';
}

/* ── #159 📋 오늘의 미션 확인 대기 — 아이가 '미션 클리어'를 누르면 pendingAt 이 찍히고,
   엄마가 ✅ 확인하면 clearedAt 이 같아져 대기가 끝난다. 대기 중이면 목록·배지에 함께 센다. ── */
function qMisPend(m){
  if(!m || !m.pendingAt) return false;
  /* #161 서버가 미션을 지우지 않고 clearedAt 만 찍는 경우(ISO·날짜 문자열 섞임)에도
     같은 날이면 ‘이미 확인’으로 본다. */
  return qIsoDay(m.pendingAt) !== qIsoDay(m.clearedAt);
}
function qMisPendList(){
  var ms = (QST.state && Array.isArray(QST.state.missions)) ? QST.state.missions : [];
  return ms.filter(qMisPend);
}

/* ══ #165 ① 미션 순서 바꾸기 ══════════════════════════════════════════
   ↑/↓ 로 바꾼 순서는 저장을 누르기 전까지 이 기기(QST.misOrder)에만 담아 둔다.
   저장하면 missions 배열을 그 순서 그대로 서버에 보내고, quest_mom_apply('missions')는
   payload 의 순서(ordinality)대로 저장한다 → 아이 앱(raehyun-quest)도 같은 순서로 보여 준다. */
function qMisKey(m, i){ return String((m && m.id) || ('#' + i)); }
function qMisOrdered(list){
  var arr = (list || []).slice();
  var ord = QST.misOrder;
  if(!Array.isArray(ord) || !ord.length) return arr;
  var pos = {};
  ord.forEach(function(id, i){ pos[String(id)] = i; });
  var picked = [], rest = [];
  arr.forEach(function(m, i){
    var k = qMisKey(m, i);
    if(pos[k] === undefined) rest.push({m:m, p:1e6 + i});
    else picked.push({m:m, p:pos[k]});
  });
  picked.sort(function(a, b){ return a.p - b.p; });
  return picked.concat(rest).map(function(x){ return x.m; });
}
function qMisOrderIds(list){ return (list || []).map(function(m, i){ return qMisKey(m, i); }); }
function qMisOrderMove(id, step){
  var cur = qMisOrdered((QST.state && QST.state.missions) || []);
  var ids = qMisOrderIds(cur);
  var i = ids.indexOf(String(id));
  var j = i + step;
  if(i < 0 || j < 0 || j >= ids.length) return false;
  var t = ids[i]; ids[i] = ids[j]; ids[j] = t;
  QST.misOrder = ids;
  QST.misDirty = true;
  return true;
}

/* ══ #165 ② 잘못 누른 확인 취소 — 지급한 포인트까지 되돌린다 ═══════════
   확인할 때 mission_ok 에 historyId = 'mok' + (k|d) + 미션id + 시각 을 보내 두면
   서버가 그 id 로 지급 내역을 남긴다 → 나중에 그 줄을 찾아 '지급한 만큼' 정확히 뺄 수 있다. */
function qMisPaidRow(m){
  var hist = (QST.state && Array.isArray(QST.state.history)) ? QST.state.history : [];
  var id = String((m && m.id) || '');
  var best = null;
  if(id){
    hist.forEach(function(h){
      if(!h) return;
      var hid = String(h.id || '');
      /* #190 — 'mok?' 다음에 바로 미션 id 가 오는 것만 (m1 이 m10 의 지급 줄을 잘못 찾지 않게) */
      if(hid.indexOf('mok') !== 0 || hid.slice(4).indexOf(id) !== 0) return;
      if(!best || String(h.at || '') > String(best.at || '')) best = h;
    });
    if(best) return best;
  }
  /* #165 이전에 확인한 미션 — 이름과 클리어 날짜로 찾는다(같은 날 지급분 중 가장 최근) */
  var cl = qIsoDay(m && m.clearedAt);
  var title = String((m && m.title) || '').trim();
  if(!title) return null;
  var tail = '· ' + title;
  hist.forEach(function(h){
    if(!h) return;
    var lb = String(h.label || '');
    if(!qIsMisLabel(lb) || lb.slice(-tail.length) !== tail) return;
    if(cl && qIsoDay(h.at) !== cl) return;
    if(!best || String(h.at || '') > String(best.at || '')) best = h;
  });
  return best;
}
function qMisJustPaid(idv){
  var list = (QST.justPaid || []).filter(function(x){ return String(x) !== String(idv); });
  list.unshift(String(idv));
  QST.justPaid = list.slice(0, 5);
}
function qMisPaidInfo(m){
  var row = qMisPaidRow(m);
  var pts = row ? Math.round(Number(row.delta) || 0)
                : Math.round(Number(m && (m.paidPts != null ? m.paidPts : m.pts)) || 0);
  var kid = row ? String(row.id || '').charAt(3) === 'k' : String((m && m.paidFrom) || '') === 'k';
  return {row:row, pts:Math.max(0, pts), fromKid:kid};
}
/* ══ #191 완료 해제 예정(저장 전) 미션 — 📋 오늘의 미션에서 초록 체크를 풀어 둔 미션.
   저장(mis-save)을 누를 때 완료 해제(clearedAt null) + 지급 포인트 회수(award -pts · undo id 중복 방지).
   🔄 완료 리셋은 이 값을 쓰지 않고 포인트도 건드리지 않는다. ══ */
function qMisUnArr(){
  var un = (QST.misUn && typeof QST.misUn === 'object') ? QST.misUn : {};
  var ms = (QST.state && Array.isArray(QST.state.missions)) ? QST.state.missions : [];
  var out = [];
  ms.forEach(function(m){
    if(!m || !m.id || !m.clearedAt || qMisPend(m)) return;
    if(un[String(m.id)]) out.push(m);
  });
  return out;
}
function qMisUnCount(){ return qMisUnArr().length; }
function qMisUnToday(m){ return qIsoDay((m && m.clearedAt) || '') === qIsoDay(Date.now()); }
/* 오늘 완료한 미션을 풀 때만 지급 포인트를 회수한다 — 어제 이전 완료는 완료 표시만 풀고 포인트는 그대로 */
function qMisUnPts(){
  var s = 0;
  qMisUnArr().forEach(function(m){ if(qMisUnToday(m)) s += qMisPaidInfo(m).pts; });
  return s;
}
function qMisUnOldCount(){
  var n = 0;
  qMisUnArr().forEach(function(m){ if(!qMisUnToday(m)) n++; });
  return n;
}
async function qMisUndo(id){
  var st = QST.state || {};
  var list = Array.isArray(st.missions) ? st.missions : [];
  var m = null;
  list.forEach(function(x){ if(String((x && x.id) || '') === String(id)) m = x; });
  if(!m){ toast('미션을 찾지 못했어요 — ↻ 로 새로 받아 볼게요'); return qLoad(true); }
  if(!m.clearedAt){ toast('아직 확인하지 않은 미션이에요'); return qLoad(true); }
  if(QST.misBusy) return;
  var info = qMisPaidInfo(m);
  var pts = info.pts;
  var cur = Math.round(Number(st.points) || 0);
  var after = Math.max(0, cur - pts);
  /* #190 — 아이 앱에서 '완료!'를 누르면 clearedAt 이 **시각(ISO)** 으로 들어옵니다(즉시 완료).
     이 경우 취소하면 '확인 대기(⏳)'로 돌리지 않고 아직 안 한 상태로 돌아가요.
     날짜만 있는 옛 clearedAt(엄마 확인·엄마 직접 완료)은 예전 규칙 그대로입니다. */
  var kidNow = /T\d{2}:\d{2}/.test(String(m.clearedAt || ''));
  var backPend = (info.fromKid && !kidNow) ? (qIsoDay(m.paidPend) || qIsoDay(info.row && info.row.at) || qIsoDay(Date.now())) : '';
  var title = m.title || '미션';
  var msg = '‘' + title + '’ 확인을 취소할까요?\n\n'
    + '· 포인트 −' + qNum(pts) + 'P  (' + qNum(cur) + 'P → ' + qNum(after) + 'P)'
    + (cur < pts ? '\n  (잔액이 모자라 0P에서 멈춰요)' : '') + '\n'
    + '· 미션은 ' + (backPend ? '다시 ‘확인 대기(⏳)’로 돌아가요.' : '아직 안 한 상태로 돌아가요.');
  if(!window.confirm(msg)) return;
  QST.misBusy = true;
  try{
    var undoId = 'undo' + (info.row && info.row.id ? String(info.row.id)
                : (String(m.id || '') + String(m.clearedAt || '')));
    var already = false;
    (Array.isArray(st.history) ? st.history : []).forEach(function(h){ if(h && String(h.id || '') === undoId) already = true; });
    var doAward = pts > 0 && !already;
    var upd = (Array.isArray(QST.state.missions) ? QST.state.missions : []).map(function(x){
      if(String((x && x.id) || '') !== String(id)) return x;
      var c = {}; for(var k in x) if(Object.prototype.hasOwnProperty.call(x, k)) c[k] = x[k];
      c.clearedAt = null;
      c.pendingAt = backPend || null;
      c.pendingTs = backPend ? (Date.parse((info.row && info.row.at) || '') || Date.now()) : null;
      delete c.paidPts; delete c.paidFrom; delete c.paidPend;
      return c;
    });
    var msUpd = qMisOrdered(upd);
    QST.justPaid = (QST.justPaid || []).filter(function(x){ return String(x) !== String(id); });
    QST.noKeep = true;
    /* #198 낙관적 반영 — 화면에 바로 되돌리고 저장은 뒤에서(직렬 큐) */
    var stRef = QST.state;
    var awPayload = doAward ? {delta:-pts, label:'↩️ 확인 취소 · ' + title, id:undoId} : null;
    if(awPayload) qOptAward(stRef, awPayload.delta, awPayload.label, awPayload.id);
    qOptMissions(stRef, {missions: msUpd});
    var seq = qNextMutSeq();
    renderQuest();
    toast('↩️ ' + title + ' — 확인을 취소했어요' + (pts > 0 ? (' · 포인트 −' + qNum(pts) + 'P') : ''));
    await qQueueTask(function(){
      if(!CLOUD.session) return null;
      var chain = Promise.resolve();
      if(awPayload) chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'award', p_payload:awPayload}); });
      chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'missions', p_payload:{missions:msUpd}}); });
      return chain.then(function(j){
        if(j && j.state && seq === (QST.mutSeq || 0) && QST.state === stRef){
          QST.state = j.state; QST.rev = j.rev || 0; QST.at = Date.now(); QST.err = '';
          qRenderAdopt();
        }
        return j;
      }, function(e){ qErrToast(e); });
    });
  } finally { QST.misBusy = false; }
}

/* ══ #165 ③ 📊 오늘 집계 — 오늘 실제로 한 활동을 기록(history)에서 읽는다 ══════
   단어의 spokeAt·wroteAt 은 ‘처음 끝낸 날’만 남기므로, 이미 한 단어를 다시 연습한 날은
   0 으로 보였다(2026-12-10 화면: Pathways 0/20 · Reading 0/24 인데 오늘 +1,229P).
   → ① 오늘 처음 끝낸 단어 ② 오늘 🎤·✍️ 내역에 나온 단어(반복 포함) 를 함께 센다. */
var Q_LABEL_NOTES = ['반복', '정답 본 뒤', '말하기'];
function qWordOfLabel(lb, byText){
  var s = String(lb || '').replace(/^(🎤|✍️)\s*/, '');
  var low = s.toLowerCase();
  var cand = [low];
  var m = low.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  if(m && Q_LABEL_NOTES.indexOf(String(m[2]).trim()) >= 0) cand.push(m[1]);
  for(var i = 0; i < cand.length; i++){
    var t = cand[i];
    for(var k in byText){
      if(!Object.prototype.hasOwnProperty.call(byText, k) || !k) continue;
      if(t.slice(-(' · ' + k).length) === (' · ' + k)) return byText[k];
    }
  }
  return null;
}
function qTodayWordAct(book){
  var st = QST.state || {};
  var today = qIsoDay(Date.now());
  var words = (Array.isArray(st.words) ? st.words : []).filter(function(w){ return w && (w.book || 'pathways') === book; });
  var byText = {};
  words.forEach(function(w){
    var k = String(w.w || '').toLowerCase().trim();
    if(k && !byText[k]) byText[k] = w;
  });
  var seen = {}, list = [];
  function pick(w){
    var k = String(w.id || w.w);
    if(!seen[k]){ seen[k] = {w:w, say:0, write:0, reps:0, rows:0, pts:0, first:false}; list.push(seen[k]); }
    return seen[k];
  }
  (Array.isArray(st.history) ? st.history : []).forEach(function(h){
    if(!h || qIsoDay(h.at) !== today || !qAfterCutoff(h.at, today)) return;   /* #194 리셋 이후 기록만 */
    var lb = String(h.label || '');
    if(lb.indexOf('🎤') !== 0 && lb.indexOf('✍️') !== 0) return;
    var w = qWordOfLabel(lb, byText);
    if(!w) return;
    var e = pick(w);
    if(lb.indexOf('🎤') === 0) e.say++; else e.write++;
    if(lb.indexOf('(반복)') >= 0) e.reps++;
    /* #169 포인트 내역 라벨에 적힌 세트 — 단어장에서 지운 단어도 라벨로 남는다 */
    if(!e.lset && book === 'pathways'){ var sl = qPathSetOfLabel(lb); if(sl) e.lset = sl; }
    e.rows++;
    e.pts += Math.round(Number(h.delta) || 0);
  });
  words.forEach(function(w){
    /* #194 spokeAt·wroteAt 도 리셋 이후(cutoff 이후)만 오늘로 센다 */
    var spOn = !!w.spokeAt && qAfterCutoff(w.spokeAt, today);
    var wrOn = !!w.wroteAt && qAfterCutoff(w.wroteAt, today);
    if(spOn || wrOn){
      var e = pick(w);
      e.first = true;
      if(spOn && !e.say) e.say++;
      if(wrOn && !e.write) e.write++;
    }
  });
  /* 🛡️ 오늘 엄마가 '오케이'한 항의도 그 자리에서 통과로 센다 (2026-12-12 류류님
     "영어도 그렇고~~ 모든거 항의하고 오케이나면 통과로 해줘")
     아이 앱이 다음에 열려 진도를 올리기 전에도 오늘 목록에 바로 보이게. */
  function qWordKey(t){ return String(t || '').toLowerCase().trim(); }
  function addApproved(w, mode, pts){
    if(!w) return;
    var key = String(w.id || w.w);
    var e = seen[key];
    if(e){                                   /* 이미 오늘 센 단어 — 두 번 세지 않는다 */
      if(mode === 'say' && !e.say) e.say++;
      else if(mode === 'write' && !e.write) e.write++;
      e.appeal = true;
      return;
    }
    var r = pick(w);
    if(mode === 'say') r.say++; else r.write++;
    r.reps = (r.reps || 0) + 1;              /* #177 — 승인 건도 '한 번 더'로 센다 */
    r.appeal = true;                         /* 줄에 🛡️ 인정 표시 */
    r.pts += Math.round(Number(pts) || 0);
  }
  var rePath = /^\[이의제기·Pathways\]\s*([\s\S]+?)\s*·/;
  var reRead = /^\[이의제기·Reading\]\s*([\s\S]+?)\s*·/;
  (Array.isArray(st.pointRequests) ? st.pointRequests : []).forEach(function(r){
    if(!r || String(r.status) !== 'ok' || qIsoDay(r.at) !== today || !qAfterCutoff(r.at, today)) return;   /* #194 */
    var memo = String(r.memo || '');
    var pts = (Number(r.award) || Number(r.want) || 0);
    if(book === 'pathways'){
      var mp = rePath.exec(memo);
      if(mp) addApproved(byText[qWordKey(mp[1])], 'say', pts);
    }else if(book === 'reading_planet'){
      var mr = reRead.exec(memo);
      if(mr) addApproved(byText[qWordKey(mr[1])], (Number(r.want) || 0) > 5 ? 'write' : 'say', pts);
    }
  });
  if(book === 'pathways'){
    (Array.isArray(st.appeals) ? st.appeals : []).forEach(function(a){
      if(!a || String(a.status) !== 'ok' || qIsoDay(a.at) !== today || !qAfterCutoff(a.at, today)) return;   /* #194 */
      addApproved(byText[qWordKey(a.word)], 'say', Number(st.wordPts) || 10);
    });
  }
  var order = {};
  words.forEach(function(w, i){ order[String(w.id || w.w)] = i; });
  list.sort(function(a, b){ return (order[String(a.w.id || a.w.w)] || 0) - (order[String(b.w.id || b.w.w)] || 0); });
  var units = [], uMap = {};
  list.forEach(function(e){
    var u = String(e.w.unit || '').trim() || '묶음 없음';
    if(!uMap[u]){ uMap[u] = {unit:u, items:[], n:0}; units.push(uMap[u]); }
    uMap[u].items.push(e); uMap[u].n++;
  });
  var pts = 0, rows = 0, firstN = 0, reps = 0;
  list.forEach(function(e){ pts += e.pts; rows += e.rows; reps += e.reps; if(e.first) firstN++; });
  return {book:book, words:words, n:list.length, total:words.length, list:list, units:units,
          pts:pts, rows:rows, firstN:firstN, reps:reps, today:today,
          cutoff:qTodayCutoff(today), resetActive:qTodayResetActive(today)};   /* #194 */
}
/* ══ #168 오늘 한자 — 어디서 받은 포인트인지(익힘·풀기)를 배지로 나눈다 ══════════
   류류님 요청(2026-12-11): “이거 음성 인식 했는지 문제 푼 건지 알 수가 없어서” · “한자 익힘 이랑 한자 풀기랑 구분해주라”
   · 익힘(한자 카드로 배우기): 🌱 새 한자 읽기(🎤 3번 읽기) · 🌱 새 한자 쓰기(✍️ 글자 쓰기)
   · 풀기(문제로 확인):      🎯 새 한자 퀴즈(20문제) · 🀄 한자 …(7급 고르기 복습) · ✍️ 한자 쓰기(훈음 쓰기) · ⚡ 한자 복습
   · 보너스:                 🎉 한자 N세트 완료 보너스 */
var Q_HJ_KINDS = {
  learnRead:  {badge:'🎤 익힘(읽기)', tone:'learn', grp:'learn'},
  learnWrite: {badge:'✍️ 익힘(쓰기)', tone:'learn', grp:'learn'},
  quiz:       {badge:'🎯 한자 풀기',  tone:'solve', grp:'solve'},
  pick:       {badge:'🔄 복습 풀기',  tone:'solve', grp:'solve'},
  writeReview:{badge:'✍️ 복습 풀기',  tone:'solve', grp:'solve'},
  quickReview:{badge:'🔄 복습 풀기',  tone:'solve', grp:'solve'},
  bonus:      {badge:'🎉 세트 완료',  tone:'bonus', grp:'bonus'}
};
var Q_HJ_ORDER = ['learnRead', 'learnWrite', 'quiz', 'pick', 'writeReview', 'quickReview', 'bonus'];
/* 아이 앱(addPoints)이 남기는 라벨을 그대로 읽는다 — 라벨 꼴이 바뀌면 여기만 고치면 된다 */
function qHanjaActOf(lb, delta, at){
  var s = String(lb || '').trim(), kind = '', m, ch = '', hun = '';
  if(s.indexOf('🌱 새 한자 읽기') === 0) kind = 'learnRead';
  else if(s.indexOf('🌱 새 한자 쓰기') === 0) kind = 'learnWrite';
  else if(s.indexOf('🎯 새 한자 퀴즈') === 0) kind = 'quiz';
  else if(s.indexOf('✍️ 한자 쓰기') === 0) kind = 'writeReview';
  else if(s.indexOf('⚡ 한자 복습') === 0) kind = 'quickReview';
  else if(s.indexOf('🀄 한자') === 0) kind = 'pick';
  else if(s.indexOf('🎉') === 0 && s.indexOf('한자') >= 0 && s.indexOf('보너스') >= 0) kind = 'bonus';
  else return null;
  if(kind === 'quickReview'){                 /* ⚡ 한자 복습 모양 — 글자 없이 훈음만 */
    m = s.match(/^⚡ 한자 복습\s*(.+)$/);
    hun = m ? String(m[1]).trim() : '';
  }else if(kind === 'pick'){                  /* 🀄 한자 形 (모양) 첫 정답 · 🀄 한자 모양 (첫 정답) 두 꼴 */
    var t = s.replace(/^🀄 한자\s*/, '')
             .replace(/\s*\(?첫 정답\)?\s*$/, '')
             .replace(/\s*\(?복습\)?\s*$/, '').trim();
    m = t.match(/^(\S+)\s*\(([^()]*)\)\s*$/);
    if(m){ ch = m[1]; hun = m[2]; } else { hun = t; }
  }else if(kind === 'bonus'){                 /* 🎉 한자 15세트 완료 보너스 +30P · 🎉 새 한자 4세트 완성 · … */
    hun = s.replace(/^🎉\s*/, '').replace(/\s*\+\s*\d+\s*P\s*$/, '').trim();
  }else{                                      /* · 形 (모양) 꼴 — 읽기·쓰기·퀴즈·훈음 쓰기 */
    m = s.match(/·\s*(\S+)\s*\(([^()]*)\)/);
    if(m){ ch = m[1]; hun = m[2]; }
  }
  return {kind:kind, ch:ch, hun:hun, pts:Math.round(Number(delta) || 0), at:at};
}
function qTodayHanja(today){
  var st = QST.state || {};
  /* #194 오늘 기록 리셋 뒤에는 앱의 하루 집계(day·dayOk)를 쓰지 않고 리셋 이후 포인트 내역만 센다 */
  var resetOn = qTodayResetActive(today);
  var same = String(st.day || '') === today && !resetOn;
  var hist = (Array.isArray(st.history) ? st.history : []).filter(function(h){ return h && qIsoDay(h.at) === today && qAfterCutoff(h.at, today); });
  var acts = [];
  hist.forEach(function(h){ var a = qHanjaActOf(h.label, h.delta, h.at); if(a) acts.push(a); });
  acts.sort(function(a, b){ return (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0); });   /* 오늘 한 순서대로 */
  var byKind = {};
  acts.forEach(function(a){ byKind[a.kind] = (byKind[a.kind] || 0) + 1; });
  var chars = acts.filter(function(a){ return a.kind === 'quiz'; });
  var nh = (st.hanjaRound && st.hanjaRound.nh) ? st.hanjaRound.nh : {};
  function cnt(o){ return o ? Object.keys(o).length : 0; }
  /* #178 — 아이 앱이 날짜를 넘기며 dayOk 를 0 으로 덮어도(예: 자정에 새로 열었을 때) 오늘 실제로 맞힌
     한자가 0 으로 보이지 않게, 오늘 포인트 내역에서 센 정답 수(풀기 4종)와 dayOk 중 큰 값을 쓴다. */
  var okApp = same ? Math.round(Number(st.dayOk) || 0) : 0;
  var okHist = acts.filter(function(a){ return a.kind === 'quiz' || a.kind === 'pick' || a.kind === 'writeReview' || a.kind === 'quickReview'; }).length;
  return {same:same, day:String(st.day || ''), ok:Math.max(okApp, okHist), okApp:okApp, okHist:okHist,
          reset:resetOn, resetHM:resetOn ? qTodayResetHM(today) : '',   /* #194 */
          no:same ? Math.round(Number(st.dayNo) || 0) : 0, review:same ? Math.round(Number(st.dayReview) || 0) : 0,
          acts:acts, byKind:byKind, chars:chars, master:cnt(nh.master), seen:cnt(nh.seen), wrong:cnt(nh.wrong),
          pts:acts.reduce(function(a, x){ return a + Math.round(Number(x.pts) || 0); }, 0)};
}
function qTodayMisRows(today){
  var st = QST.state || {};
  var mis = Array.isArray(st.missions) ? st.missions : [];
  var out = [];
  mis.forEach(function(m){
    if(m && m.clearedAt && qIsoDay(m.clearedAt) === today && qAfterCutoff(m.clearedAt, today)){   /* #194 */
      var info = qMisPaidInfo(m);
      out.push({title:String(m.title || '미션'), pts:info.pts, id:String(m.id || ''), at:m.clearedAt, live:true});
    }
  });
  (Array.isArray(st.history) ? st.history : []).forEach(function(h){
    if(!h || qIsoDay(h.at) !== today || !qAfterCutoff(h.at, today)) return;   /* #194 */
    var lb = String(h.label || '');
    if(!qIsMisLabel(lb)) return;
    var t = lb;
    for(var i = 0; i < Q_MIS_PREFIXES.length; i++){
      if(t.indexOf(Q_MIS_PREFIXES[i]) === 0){ t = t.slice(Q_MIS_PREFIXES[i].length); break; }
    }
    t = String(t).replace(/^\s*·\s*/, '').trim();
    var hit = null;
    out.forEach(function(x){ if(!hit && !x.hist && x.title === t) hit = x; });
    if(hit){ hit.hist = true; hit.histPts = Math.round(Number(h.delta) || 0); hit.histAt = h.at; return; }
    out.push({title:t || '미션', pts:Math.round(Number(h.delta) || 0), id:'', at:h.at, live:false, hist:true, histPts:Math.round(Number(h.delta) || 0)});
  });
  return out;
}
function qTodayStats(){
  var today = qIsoDay(Date.now());
  return {today:today, path:qTodayWordAct('pathways'), rp:qTodayWordAct('reading_planet'),
          hanja:qTodayHanja(today), mis:qTodayMisRows(today)};
}

/* ══ #169 Pathways A세트·B세트 — 오늘 한 단어가 어느 세트인지 ═══════════════
   류류님(2026-12-11): “요것도 a세트인지 전체인지 모르겠엉 ㅠ” (📊 오늘 → 📘 Pathways)
   · 퀘스트 pathScope() 와 같은 나눔 — 한 묶음의 단어를 순서대로
     앞 10개 = A세트, 그 뒤 = B세트 (10개 이하 묶음은 나누지 않고 ‘전체’ 하나).
   · 위치는 words 배열 안 순서(아이 앱과 같은 배열). 포인트 내역 라벨에도
     ‘Pathways (UNIT 7 · A세트)’처럼 적혀 오므로 그게 있으면 그것을 먼저 믿는다. */
var Q_PATH_SET_N = 10;
function qPathSetOfLabel(lb){
  var s = String(lb || '');
  if(s.indexOf('Pathways') < 0) return '';
  if(s.indexOf('A세트') >= 0) return 'A';
  if(s.indexOf('B세트') >= 0) return 'B';
  return '';
}
function qPathUnitWords(unit){
  var st = QST.state || {};
  var words = Array.isArray(st.words) ? st.words : [];
  var u = String(unit || '').trim();
  return words.filter(function(w){
    return w && (w.book || 'pathways') === 'pathways' && !w.hidden
        && String(w.unit || '').trim() === u;
  });
}
function qPathSetOf(w){
  var base = qPathUnitWords(w && w.unit), idx = -1;
  for(var i = 0; i < base.length; i++){
    if(w && w.id && base[i].id === w.id){ idx = i; break; }
  }
  if(idx < 0){
    var t = qNorm(w && w.w);
    for(var j = 0; j < base.length && t; j++){ if(qNorm(base[j].w) === t){ idx = j; break; } }
  }
  var split = base.length > Q_PATH_SET_N;
  var set = (split && idx >= 0) ? (idx < Q_PATH_SET_N ? 'A' : 'B') : '';
  var size = !split ? base.length
           : (idx >= 0 && idx >= Q_PATH_SET_N ? base.length - Q_PATH_SET_N : Q_PATH_SET_N);
  return {set:set, idx:idx, size:size, total:base.length, split:split};
}
/* 오늘 받은 Pathways 세트 완주 보너스 — 🎉 Pathways A세트 완료 보너스 +30P · 🎉 Pathways 전체 완료 보너스 +30P */
function qPathBonusActs(today){
  var st = QST.state || {};
  var out = [];
  (Array.isArray(st.history) ? st.history : []).forEach(function(h){
    if(!h || qIsoDay(h.at) !== today || !qAfterCutoff(h.at, today)) return;   /* #194 */
    var s = String(h.label || '');
    if(s.indexOf('🎉') !== 0 || s.indexOf('Pathways') < 0 || s.indexOf('보너스') < 0) return;
    var name = s.replace(/^🎉\s*/, '').replace(/\s*완료\s*보너스.*$/, '').trim();   /* ‘Pathways A세트’ */
    var scope = '';
    if(name.indexOf('A세트') >= 0) scope = 'A';
    else if(name.indexOf('B세트') >= 0) scope = 'B';
    else if(name.indexOf('전체') >= 0) scope = 'all';
    else scope = name.replace(/^Pathways\s*/, '').trim();                          /* ‘UNIT 7’ */
    out.push({scope:scope, name:name, pts:Math.round(Number(h.delta) || 0), at:h.at});
  });
  out.sort(function(a, b){ return (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0); });
  return out;
}
function qPathBonusText(b){
  var t = b.scope === 'A' ? 'A세트' : b.scope === 'B' ? 'B세트'
        : (b.scope === 'all' ? 'Pathways 전체' : (b.scope || '세트'));
  return '🎉 ' + t + ' 완주' + (b.pts ? ' +' + qNum(b.pts) + 'P' : '');
}
/* 한 묶음 안에서 오늘 A·B·전체를 몇 개 했는지 — 묶음 이름은 그 줄의 단어에서 직접 읽는다 */
function qPathUnitStat(u){
  var items = u.items || [];
  var unitKey = items.length && items[0].w ? (items[0].w.unit || '') : (u.unit || '');
  var total = qPathUnitWords(unitKey).length, a = 0, b = 0, none = 0;
  items.forEach(function(e){
    var k = e.lset || qPathSetOf(e.w).set || '';
    if(k === 'A') a++; else if(k === 'B') b++; else none++;
  });
  return {total:total, split:total > Q_PATH_SET_N, a:a, b:b, none:none, n:u.n};
}

/* ── #160 미션 이름을 '📋 오늘의 미션'으로 (2026-12-09) · 오늘 숙제장처럼 최대 10개 ──
   서버 history 는 예전 그대로 '✉️ 비밀미션 · 제목'으로 남으므로(quest_mom_apply 'mission_ok'),
   완료 수 집계와 📜 내역 표시는 옛 접두어·새 접두어를 모두 알아본다. */
/* #172 (2026-12-11) 오늘의 미션 개수 제한을 없앴다 — 예전 MIS_MAX=10 / QBIN_MAX=30 을 지우고
   화면 제목도 ‘(6/10)’ 대신 ‘(6개)’ 로 보여 준다.  아이 앱(raehyun-quest)의 MISSION_MAX 도 함께 풀었다. */
/* #162 새 미션 기본 포인트 — ‘＋ 미션’으로 새 줄을 넣으면 포인트 칸이 100 으로 채워진다(2026-12-09 사용자 요청) */
var MIS_PTS_DEFAULT = 100;
var Q_MIS_PREFIXES = ['✉️ 비밀미션', '✉️ 오늘의 미션', '📋 오늘의 미션', '✅ 미션 완료'];   /* #190 — 아이가 '완료!'로 바로 끝낸 미션의 내역 라벨 */
function qIsMisLabel(lb){
  lb = String(lb || '');
  for(var i = 0; i < Q_MIS_PREFIXES.length; i++){ if(lb.indexOf(Q_MIS_PREFIXES[i]) === 0) return true; }
  return false;
}
/* 옛 기록도 새 이름으로 보이게 (저장된 값은 건드리지 않는다) */
function qMisLabel(lb){
  lb = String(lb || '');
  for(var i = 0; i < Q_MIS_PREFIXES.length; i++){
    if(lb.indexOf(Q_MIS_PREFIXES[i]) === 0){
      var rest = lb.slice(Q_MIS_PREFIXES[i].length);
      if(rest.indexOf(' · ') !== 0) rest = ' · ' + String(rest).replace(/^\s*·?\s*/, '');
      return '📋 오늘의 미션' + rest;
    }
  }
  return lb;
}
/* ══ #206 (2026-12-29) 📜 포인트 내역은 최신 줄이 맨 위 — 화면에 그릴 때만 시간 내림차순으로 정렬한다 ══
   서버 quest_kid_push 는 history 를 _q_union(합집합)으로 합치며, 아이 폰이 새로 올린 줄을
   배열 **끝**에 이어 붙인다(ord = 100000 + 위치). 그래서 서버 history 배열은 시간 순서가 아니다.
   · 라이브 12/29 읽기 확인: 1689줄 중 맨 앞 = 12/29 22:51 엄마 승인 1줄 → 그 뒤 12/27·12/25… 옛 줄 →
     오늘 생활 루틴 +P·취소 줄은 1655~1688번째(맨 아래)라, 📜 포인트 내역을 펼쳐도 위에는 옛 줄만 보였다.
     (아이 앱 raehyun-quest 는 applyServer 에서 시간 내림차순으로 sort 해서 자기 내역은 바로 보인다.)
   · 저장 데이터(st.history)는 건드리지 않고 표시용 복사본만 정렬한다 — 같은 시각이면 원래 순서(안정 정렬).
     at 은 '…Z'(아이 폰) 와 '…+00:00'(서버 award, 마이크로초) 두 형식이 섞여 있어 Date.parse 로 시각을 견준다. */
function qHistNewestFirst(list){
  return (Array.isArray(list) ? list : []).map(function(x, i){
    var ms = Date.parse(String((x && x.at) || ''));
    return {x:x, i:i, t:isFinite(ms) ? ms : 0};
  }).sort(function(a, b){ return (b.t - a.t) || (a.i - b.i); }).map(function(o){ return o.x; });
}

/* ── #152 퀘스트 탭 N 배지 — 아이 보낸 신청·항의(#159 부터는 확인 대기 미션까지)가 기다리면 👾 퀘스트 글자 옆에 작은 빨간 N ── */
function questPending(){
  var st = QST.state || {};
  var reqs = Array.isArray(st.pointRequests) ? st.pointRequests : [];
  var apps = Array.isArray(st.appeals) ? st.appeals : [];
  var req = qReqWait(reqs.filter(function(r){ return r && r.status === 'pending'; })).length;   /* #182 — 아이가 취소한 생활 신청은 안 셀기 */
  var app = apps.filter(function(a){ return a && a.status === 'pending'; }).length;
  var mis = qMisPendList().length;
  return {req:req, app:app, mis:mis, total:req + app + mis};
}
function questBadgeText(n){ return n > 99 ? '99+' : String(n); }
function syncQuestBadge(){
  var n = questPending().total;
  var box = $('tabQuestN');
  if(box){
    box.textContent = n > 0 ? questBadgeText(n) : '';
    box.classList.toggle('on', n > 0);
  }
  var btn = $('tabQuest');
  if(btn){
    var lab = n > 0 ? '👾 퀘스트 · 새 소식 ' + n + '개' : '👾 퀘스트';
    if(btn.getAttribute('aria-label') !== lab) btn.setAttribute('aria-label', lab);
    var tip = n > 0 ? '아이가 보낸 신청·항의·미션 ' + n + '개가 기다려요' : '퀘스트';
    if(btn.title !== tip) btn.title = tip;
  }
}
/* 다이어리를 열면 곧바로 퀘스트 상태를 조용히 받아 N 배지를 채운다 (탭을 열지 않아도) */
function qBadgeRefreshSoon(ms){
  setTimeout(function(){ if(CLOUD.session && !QST.busy) qLoad(); }, ms || 900);
}
function qBadgeBoot(){
  qBadgeRefreshSoon(900);
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState !== 'visible') return;
    if(!CLOUD.session || QST.busy || activeTab === 'quest') return;
    if(Date.now() - (QST.at || 0) < 60000) return;
    qBadgeRefreshSoon(300);
  });
  /* 다이어리를 켜 둔 채 아이가 보내도 2분 안에 N이 뜨도록 (퀘스트 탭은 위 25초 폴링이 맡는다) */
  setInterval(function(){
    if(document.visibilityState !== 'visible') return;
    if(!CLOUD.session || QST.busy || activeTab === 'quest') return;
    qLoad();
  }, 120000);
}

/* 📋 오늘의 미션은 엄마가 직접 넣고 지운다 — 기본 미션 5개를 한 번에 넣는 버튼은 2026-12-09 에 뺐다
   (잘못 누르면 아이 앱에 5개가 한꺼번에 생기고, 다 지우면 그 버튼이 또 나타나 ‘안 사라지는 것’처럼 보였다) */

/* ══ #200 (2026-12-24) 📦 미션 임시보관함 요일별 폴더 — “이거 요일별 정리해주라 ㅜ 내가 뭘 썼는지 복잡해” · “요일별 폴더 만들수있을까? 이동도 자유롭고” · “폴더 추가도 가능하구” · “삭제도 물론 ㅎ”
   · 기본 폴더: 월~일(mon…sun) 7개 + 📥 미정(etc) + 사용자가 만든 폴더(goal.misFolders)
   · 항목마다 goal.misBin[i].folder = 폴더 id(mon…sun · etc · f_xxx) · 폴더 목록 goal.misFolders = [{id,name}] · 숨긴 요일 goal.misDaysOff = ['sun']
   · 처음 한 번만(goal.misFoldMig) 제목 앞쪽의 (숫자+요일) · 숫자+요일 로 요일 폴더에 나누고, 그 뒤에는 사용자가 옮긴 위치를 그대로 지킨다(제목 글자는 건드리지 않는다).
   · 옮기기·폴더 추가·삭제는 화면에 먼저 반영(QST.binFoldOv · QST.binFoldEdit · QST.binFoldOpen)하고 ‘저장’을 누르면 goal 통째로 quest_mom_apply('settings') 로 보낸다(기존 goal 키는 그대로 남는다 · 아이 앱은 goal 을 읽기만 함). */
var Q_BIN_DAYS = ['mon','tue','wed','thu','fri','sat','sun'];
var Q_BIN_DAYNAME = {mon:'월요일', tue:'화요일', wed:'수요일', thu:'목요일', fri:'금요일', sat:'토요일', sun:'일요일'};
var Q_BIN_DAYCHAR = {월:'mon', 화:'tue', 수:'wed', 목:'thu', 금:'fri', 토:'sat', 일:'sun'};
var Q_BIN_FSTYLE = {
  mon:{c:'#c92a42', bg:'#fff1f3', bd:'#f3c7ce'},
  tue:{c:'#b8570a', bg:'#fff5ec', bd:'#f6d8bd'},
  wed:{c:'#9a6e00', bg:'#fff9e6', bd:'#f0e0ae'},
  thu:{c:'#1f7f52', bg:'#eefaf4', bd:'#c4e7d5'},
  fri:{c:'#1f6ae0', bg:'#eff5ff', bd:'#c6daf7'},
  sat:{c:'#5f41d8', bg:'#f4f1ff', bd:'#d7cdf7', tc:'#1f6ae0'},   /* #201 토요일 글씨는 파랑(띠·배경·알약은 그대로) */
  sun:{c:'#c62a3c', bg:'#fff1f2', bd:'#f5c9cd', tc:'#d02a3a'},   /* #201 일요일 글씨는 빨강 */
  etc:{c:'#74644f', bg:'#f7f3ec', bd:'#e4d9c6'}
};
var Q_BIN_CSTYLE = [
  {c:'#0a7a86', bg:'#eefafb', bd:'#c2e7ea'},
  {c:'#a83a82', bg:'#fdf1f8', bd:'#f0cfe2'},
  {c:'#5f41d8', bg:'#f3f0ff', bd:'#d9d0f8'},
  {c:'#2477ad', bg:'#eef7fd', bd:'#c4def2'}
];
var Q_BIN_MAX_FOLDERS = 20;
function qBinNormFolderName(n){ return String(n == null ? '' : n).replace(/\s+/g, ' ').trim().slice(0, 10); }
function qBinNormFolders(arr){
  var out = [], seen = {};
  (Array.isArray(arr) ? arr : []).forEach(function(x){
    if(!x || typeof x !== 'object') return;
    var id = String(x.id || '');
    var name = qBinNormFolderName(x.name);
    if(!id || !name || seen[id] || Q_BIN_DAYS.indexOf(id) >= 0 || id === 'etc') return;
    seen[id] = 1;
    out.push({id:id, name:name});
  });
  return out;
}
function qBinNormDaysOff(arr){
  var out = [];
  (Array.isArray(arr) ? arr : []).forEach(function(d){
    d = String(d || '');
    if(Q_BIN_DAYS.indexOf(d) >= 0 && out.indexOf(d) < 0) out.push(d);
  });
  return out;
}
/* 지금 화면의 폴더 목록 — 저장 전 추가·삭제는 QST.binFoldEdit 에 담아 두고(서버 값은 건드리지 않는다) */
function qBinFoldersState(){
  if(QST.binFoldEdit) return QST.binFoldEdit;
  var g = (QST.state && QST.state.goal) || {};
  return {custom: qBinNormFolders(g.misFolders), daysOff: qBinNormDaysOff(g.misDaysOff)};
}
/* #202 ↕ 폴더 순서 — “이거 순서도 조정할수있게해죠”
   goal.misFolderOrder = ['mon','tue',...,'sun','etc', 사용자폴더id...] (저장 전에는 QST.binFoldOrderEdit).
   저장된 순서에 없는 폴더(새 폴더·꺼 둔 요일 뒤에 생긴 것 등)는 기본 순서 그대로 뒤에 붙인다. */
function qBinNormFolderOrder(arr){
  var out = [], seen = {};
  (Array.isArray(arr) ? arr : []).forEach(function(id){
    id = String(id == null ? '' : id).trim();
    if(!id || seen[id]) return;
    seen[id] = 1; out.push(id);
  });
  return out;
}
function qBinFolderOrderState(){
  if(Array.isArray(QST.binFoldOrderEdit)) return QST.binFoldOrderEdit;
  var g = (QST.state && QST.state.goal) || {};
  return qBinNormFolderOrder(g.misFolderOrder);
}
/* 기본 순서: 월~일(꺼 둔 요일 빼고) → 사용자 폴더 → 미정 */
function qBinFoldersDefaultList(){
  var fs = qBinFoldersState();
  var out = [];
  Q_BIN_DAYS.forEach(function(d){
    if(fs.daysOff.indexOf(d) >= 0) return;
    out.push({id:d, name:Q_BIN_DAYNAME[d], emoji:'📅', kind:'day', style:Q_BIN_FSTYLE[d]});
  });
  fs.custom.forEach(function(f, i){
    out.push({id:f.id, name:f.name, emoji:'📂', kind:'custom', style:Q_BIN_CSTYLE[i % Q_BIN_CSTYLE.length]});
  });
  out.push({id:'etc', name:'미정', emoji:'📥', kind:'etc', style:Q_BIN_FSTYLE.etc});
  return out;
}
function qBinFoldersList(){
  var out = qBinFoldersDefaultList();
  var ord = qBinFolderOrderState();
  if(!ord.length) return out;
  var idx = {};
  ord.forEach(function(id, i){ if(idx[id] === undefined) idx[id] = i; });
  var base = ord.length;
  return out.map(function(f, i){ return {f:f, k:(idx[f.id] !== undefined ? idx[f.id] : base + i)}; })
    .sort(function(a, b){ return a.k - b.k; })
    .map(function(x){ return x.f; });
}
function qBinFolderById(fid){
  var l = qBinFoldersList(); fid = String(fid || '');
  for(var i = 0; i < l.length; i++) if(l[i].id === fid) return l[i];
  return null;
}
function qBinCleanFolder(fid, folders, daysOff){
  fid = String(fid || '');
  if(fid === 'etc') return 'etc';
  if(Q_BIN_DAYS.indexOf(fid) >= 0) return (daysOff || []).indexOf(fid) >= 0 ? 'etc' : fid;
  for(var i = 0; i < (folders || []).length; i++) if(String(folders[i].id) === fid) return fid;
  return 'etc';
}
function qBinEffFolder(id, savedFolder){
  id = String(id || '');
  var ov = QST.binFoldOv || {};
  var f = Object.prototype.hasOwnProperty.call(ov, id) ? ov[id] : String(savedFolder || '');
  var fs = qBinFoldersState();
  return qBinCleanFolder(f, fs.custom, fs.daysOff);
}
function qBinDraftFolder(d){
  var fs = qBinFoldersState();
  return qBinCleanFolder(d && d.folder, fs.custom, fs.daysOff);
}
/* #200 제목 → 요일 폴더: 앞쪽 30자 안의 ① (31목) · [1금] 괄호 패턴 ② 30수 · 28월 같은 숫자+요일
   ‘1일1독’·‘3일차’ 같은 말은 요일로 보지 않는다(‘일’은 뒤에 숫자·한글이 오면 제외) */
function qBinGuessDay(title){
  var t = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 30);
  if(!t) return '';
  var m = /[\(\[\{]\s*\d{1,2}\s*([월화수목금토일])\s*[\)\]\}]/.exec(t);
  if(m) return Q_BIN_DAYCHAR[m[1]] || '';
  m = /(?:^|[\s,·\-\/])\d{1,2}\s*([월화수목금토])(?=\s|$|[\)\],.:~\-A-Za-z가-힣])/.exec(t);
  if(m) return Q_BIN_DAYCHAR[m[1]] || '';
  m = /(?:^|[\s,·\-\/])\d{1,2}\s*(일)(?=\s|$|[\)\],.:~\-A-Za-z])/.exec(t);
  if(m) return Q_BIN_DAYCHAR[m[1]] || '';
  return '';
}
function qBinItems(){
  var g = (QST.state && QST.state.goal) || {};
  var a = Array.isArray(g.misBin) ? g.misBin : [];
  var out = [];
  a.forEach(function(x, i){
    if(!x || typeof x !== 'object') return;
    var t = String(x.title || '').replace(/\s+/g, ' ').trim();
    if(!t) return;
    out.push({id:String(x.id || ('b' + i)), title:t.slice(0, 60),
              pts:Math.max(1, Math.min(999, Math.round(Number(x.pts) || MIS_PTS_DEFAULT))),
              color:qMisColNorm(x.color) || 'purple',   /* #180 보관함 미션도 색을 기억한다 */
              folder:String(x.folder || '')});          /* #200 폴더 id(없으면 미정으로) */
  });
  return out;
}
function qBinDrafts(){ if(!Array.isArray(QST.binDrafts)) QST.binDrafts = []; return QST.binDrafts; }
/* 화면에 지금 적혀 있는 값 그대로 모은다 — 저장·지우기·올리기가 서로 덮어쓰지 않게 */
function qBinCollect(){
  var out = [];
  qBinItems().forEach(function(it){
    var tEl = document.getElementById('qbin-t-' + it.id), pEl = document.getElementById('qbin-p-' + it.id);
    var t = (tEl ? String(tEl.value || '') : it.title).replace(/\s+/g, ' ').trim().slice(0, 60);
    if(!t) return;
    var p = Math.round(Number(pEl ? pEl.value : it.pts) || it.pts || MIS_PTS_DEFAULT);
    out.push({id:it.id, title:t, pts:Math.max(1, Math.min(999, p)), color:qBinColor(it),
              folder:qBinEffFolder(it.id, it.folder)});
  });
  var savedBin = out.slice();   /* #181 저장돼 있던 보관함 줄 — 새 줄 색의 기준으로만 본다 */
  qBinDrafts().forEach(function(d){
    var tEl = document.getElementById('qbin-t-' + d.id), pEl = document.getElementById('qbin-p-' + d.id);
    var t = (tEl ? String(tEl.value || '') : '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if(!t) return;
    var p = Math.round(Number(pEl ? pEl.value : d.pts) || d.pts || MIS_PTS_DEFAULT);
    var dColor2 = qBinColor(d);
    /* #181 새 보관 미션도 그 색 영역의 맨 위로(같은 색이 없으면 맨 끝) — 폴더(#200)도 함께 담는다 */
    qInsByColor(out, {id:String(d.id), title:t, pts:Math.max(1, Math.min(999, p)), color:dColor2,
                      folder:qBinDraftFolder(d)}, dColor2, savedBin);
  });
  return out;
}
/* goal 에 지금 화면의 폴더 목록·숨긴 요일·마이그레이션 완료 표시를 실어 준다 */
function qBinApplyFoldersToGoal(g){
  var fs = qBinFoldersState();
  g.misFolders = fs.custom.map(function(x){ return {id:String(x.id), name:qBinNormFolderName(x.name)}; })
    .filter(function(x){ return !!x.id && !!x.name; });
  if(fs.daysOff.length) g.misDaysOff = fs.daysOff.slice(); else delete g.misDaysOff;
  g.misFoldMig = 1;
  /* #202 ↕ 지금 화면의 폴더 순서를 그대로 저장한다(새 폴더·꺼 둔 요일·미정 포함) */
  g.misFolderOrder = qBinFoldersList().map(function(x){ return x.id; });
  return g;
}
function qBinSave(list, okMsg, keepTyped, goalExtra){
  var g = Object.assign({}, (QST.state && QST.state.goal) || {});
  qBinApplyFoldersToGoal(g);
  g.misBin = (list || []).map(function(x){
    return {id:String(x.id), title:String(x.title || '').slice(0, 60),
            pts:Math.max(1, Math.min(999, Math.round(Number(x.pts) || MIS_PTS_DEFAULT))),
            color:qMisColNorm(x.color) || 'purple',
            folder:qBinCleanFolder(x.folder, g.misFolders, g.misDaysOff || [])};
  });
  /* #180 — 오늘로 올리거나 내릴 때 goal.misColors 도 같은 저장에 함께 실어 보낸다 */
  if(goalExtra) for(var gk in goalExtra) if(Object.prototype.hasOwnProperty.call(goalExtra, gk)) g[gk] = goalExtra[gk];
  QST.binDrafts = [];
  QST.binDirty = false;
  QST.binFoldOv = {};
  QST.binFoldEdit = null;
  QST.binFoldOrderEdit = null;
  if(!keepTyped) QST.noKeep = true;   /* 저장한 값은 서버 값 그대로 보여 준다 */
  return qApply('settings', {goal:g}, okMsg || '보관함을 저장했어요').then(function(){
    if(!QST.err) QST.binColOv = {};   /* 저장된 색은 서버 값으로 보여 준다 */
  });
}
/* 처음 한 번만: 폴더가 없던 기존 보관함 항목을 제목에서 요일을 찾아 옮긴다(goal.misFoldMig) */
async function qBinAutoMigrate(){
  var st = QST.state;
  if(!st || !CLOUD.session) return false;
  var g = st.goal;
  if(!g || typeof g !== 'object') return false;
  if(g.misFoldMig) return false;
  var a = Array.isArray(g.misBin) ? g.misBin : [];
  if(!a.length) return false;
  if(QST.binDirty || (QST.binDrafts && QST.binDrafts.length)) return false;
  if(qSaving() || QST.binMigBusy) return false;
  QST.binMigBusy = true;
  try{
    var changed = false;
    var nb = a.map(function(x){
      if(!x || typeof x !== 'object') return x;
      var o = {};
      for(var k in x) if(Object.prototype.hasOwnProperty.call(x, k)) o[k] = x[k];
      if(!o.folder){ o.folder = qBinGuessDay(o.title) || 'etc'; changed = true; }
      return o;
    });
    if(!changed) return false;
    var ng = Object.assign({}, g);
    ng.misBin = nb;
    ng.misFoldMig = 1;
    var j = await qRpc('quest_mom_apply', {p_op:'settings', p_payload:{goal:ng}});
    if(j && j.state && QST.state === st && !qSaving()){
      QST.state = j.state; QST.rev = j.rev || 0; QST.at = Date.now(); QST.err = '';
    }
    return true;
  }catch(e){
    return false;   /* 실패하면 다음 불러오기 때 다시 — 그 사이 ‘저장’한 폴더는 goal.misFoldMig 로 지킨다 */
  }finally{ QST.binMigBusy = false; }
}
function qBinFolderNameTaken(name){
  var l = qBinFoldersList();
  for(var i = 0; i < l.length; i++) if(l[i].name === name) return true;
  return false;
}
function qBinFolderAdd(name){
  name = qBinNormFolderName(name);
  if(!name || qBinFolderNameTaken(name)) return null;
  var fs = qBinFoldersState();
  if(fs.custom.length >= Q_BIN_MAX_FOLDERS) return null;
  var cur = {custom: fs.custom.map(function(x){ return {id:x.id, name:x.name}; }), daysOff: fs.daysOff.slice()};
  var id = 'f_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
  cur.custom.push({id:id, name:name});
  QST.binFoldEdit = cur;
  QST.binDirty = true;
  return {id:id, name:name};
}
/* 한 줄을 다른 폴더로 옮긴다 — 화면에 바로 반영하고 저장 대상(✏️)으로 잡는다 */
function qBinSetFolder(id, fid){
  id = String(id || ''); fid = String(fid || '');
  var f = qBinFolderById(fid);
  if(!f) fid = 'etc';
  var d = null;
  (QST.binDrafts || []).forEach(function(x){ if(String(x.id) === id) d = x; });
  var title = '';
  if(d){
    title = String(qVal('qbin-t-' + id) || d.title || '').trim();
    if(qBinDraftFolder(d) === fid){ toast('이미 ' + qBinFolderById(fid).name + ' 폴더에 있어요'); return; }
    d.folder = fid;
  }else{
    var it = qBinItems().filter(function(x){ return String(x.id) === id; })[0];
    if(!it) return;
    if(qBinEffFolder(it.id, it.folder) === fid){ toast('이미 ' + qBinFolderById(fid).name + ' 폴더에 있어요'); return; }
    title = String(qVal('qbin-t-' + id) || it.title || '').trim();
    QST.binFoldOv = QST.binFoldOv || {};
    QST.binFoldOv[id] = fid;
  }
  QST.binDirty = true;
  QST.binFoldOpen = QST.binFoldOpen || {};
  QST.binFoldOpen[fid] = true;   /* 옮긴 폴더는 펼쳐서 확인되게 */
  qBinUiWrite();   /* #205 펼쳐진 상태도 최근에 본 상태로 기억 */
  renderQuest();
  toast('📁 ‘' + (title || '미션') + '’ → ' + qBinFolderById(fid).name + ' 폴더로 옮겼어요 · 저장을 누르면 남아요', 2600);
}
/* 폴더 삭제 — 안의 미션은 지우지 않고 📥 미정으로 옮긴다(요일 폴더도 같은 규칙) */
function qBinFolderDelete(fid){
  fid = String(fid || '');
  var f = qBinFolderById(fid);
  if(!f || f.kind === 'etc') return;
  var moveIds = [];
  qBinItems().forEach(function(it){ if(qBinEffFolder(it.id, it.folder) === fid) moveIds.push(String(it.id)); });
  var draftHits = 0;
  (QST.binDrafts || []).forEach(function(d){ if(qBinDraftFolder(d) === fid) draftHits++; });
  var draftIn = (QST.binDrafts || []).filter(function(d){ return qBinDraftFolder(d) === fid; });
  var cnt = moveIds.length + draftHits;
  var msg = '‘' + f.name + '’ 폴더를 지울까요?\n\n'
    + (cnt ? ('안의 미션 ' + cnt + '개는 📥 미정 폴더로 옮겨져요.\n미션은 지워지지 않아요.') : '안의 미션이 없어요.');
  if(!window.confirm(msg)) return;
  var fs = qBinFoldersState();
  var cur = {custom: fs.custom.map(function(x){ return {id:x.id, name:x.name}; }), daysOff: fs.daysOff.slice()};
  if(f.kind === 'day'){ if(cur.daysOff.indexOf(fid) < 0) cur.daysOff.push(fid); }
  else cur.custom = cur.custom.filter(function(c){ return c.id !== fid; });
  QST.binFoldEdit = cur;
  QST.binFoldOv = QST.binFoldOv || {};
  moveIds.forEach(function(id){ QST.binFoldOv[id] = 'etc'; });
  draftIn.forEach(function(d){ d.folder = 'etc'; });
  QST.binDirty = true;
  renderQuest();
  toast('🗑 ‘' + f.name + '’ 폴더를 지웠어요' + (cnt ? ' · 미션 ' + cnt + '개는 📥 미정으로 옮겼어요' : ''), 2800);
}
/* #202 📋 폴더째 오늘의 미션으로 옮기기 — “폴더에서 보낼때 복사말고 이동으로 해줘라앙”
   · #201 은 복사(보관함에 그대로 남김)였는데, 이제 그 폴더의 미션을 📋 오늘의 미션으로 옮기고 **보관함에서는 뺀다**.
     개별 ‘⬆ 오늘로’(bin-move)와 같은 결과를 한 번에 하는 것.
   · 폴더 머리글의 ⬆⬆ 버튼 → 확인 시트(실수 방지) → 옮기기. 오늘의 미션에 새 id 로 추가(색·점수 유지, goal.misColors 반영).
   · 이미 오늘의 미션에 같은 제목(공백 정리·대소문자 무시)이 있으면 그 항목은 옮기지 않고 보관함에 그대로 둔다(중복을 만들지 않음).
   · #201 폴더 옮기기 시트(📁 칩)는 없애고 드래그앤드롭(qBinSetFolder)이 메인이 됐다.
   · #202 폴더 순서 바꾸기(goal.misFolderOrder)는 이 함수들과 별개다. */
function qBinTitleKey(t){ return String(t == null ? '' : t).replace(/\s+/g, ' ').trim().toLowerCase(); }
/* 화면에 적힌 값 그대로의 오늘의 미션 목록(bin-move 와 같은 규칙) */
function qMisScreenList(){
  var curMis = QST.state.missions || [];
  return qMisOrdered(curMis).map(function(m, i){
    var mid = m.id || ('m' + Date.now().toString(36) + i);
    var kidB = m.id || ('idx' + (curMis.indexOf(m) < 0 ? i : curMis.indexOf(m)));
    var ti = qVal('qmis-t-' + kidB), pp = qNumVal('qmis-p-' + kidB);
    var o = {}; for(var k in m) if(Object.prototype.hasOwnProperty.call(m, k)) o[k] = m[k];
    o.id = mid;
    o.title = (ti || m.title || '새 미션').slice(0, 60);
    o.pts = Math.max(1, Math.min(999, pp || m.pts || 20));
    o.color = qMisColor(m, curMis.indexOf(m));
    if(o.openAt === undefined) o.openAt = null;
    if(o.clearedAt === undefined) o.clearedAt = null;
    if(o.pendingAt === undefined) o.pendingAt = null;
    return o;
  });
}
/* 오늘의 미션(저장 전 새 줄 포함)에 이미 있는 제목 키 */
function qBinTitleKeys(msList){
  var seen = {};
  (msList || []).forEach(function(m){ var k = qBinTitleKey(m.title); if(k) seen[k] = 1; });
  (QST.draftMissions || []).forEach(function(d){
    var dv = String(qVal('qmis-t-' + d.id) || ((QST.draftVals || {})[d.id]) || '').trim();
    var k = qBinTitleKey(dv); if(k) seen[k] = 1;
  });
  return seen;
}
/* 그 폴더에서 옮길 것(새 제목)과 이미 있어 보관함에 남길 것(중복) 가르기 */
function qBinMovePlan(fid){
  var all = qBinCollect();
  var picks = all.filter(function(x){ return qBinEffFolder(x.id, x.folder) === fid; });
  var seen = qBinTitleKeys(qMisScreenList());
  var add = [], dup = [];
  picks.forEach(function(x){
    var k = qBinTitleKey(x.title);
    if(!k) return;
    if(seen[k]){ dup.push(x); return; }
    seen[k] = 1; add.push(x);
  });
  return {all:all, picks:picks, add:add, dup:dup};
}
function qBinFolderMoveSheet(fid){
  fid = String(fid || '');
  var f = qBinFolderById(fid);
  if(!f || QST.misBusy) return;
  var plan = qBinMovePlan(fid);
  if(!plan.picks.length){ toast('이 폴더에 미션이 없어요'); return; }
  if(!plan.add.length){ toast('이미 오늘의 미션에 다 있어요'); return; }
  var dupKeys = {};
  plan.dup.forEach(function(x){ dupKeys[String(x.id)] = 1; });
  var rows = plan.picks.map(function(x){
    var isDup = !!dupKeys[String(x.id)];
    return '<div class="qbinfcp-row' + (isDup ? ' dup' : '') + '">'
      + '<span class="qbinfcp-t">' + esc(x.title) + '</span>'
      + '<span class="qbinfcp-p">' + qNum(x.pts) + 'P</span>'
      + '<span class="qbinfcp-tag' + (isDup ? '' : ' new') + '">' + (isDup ? '이미 있음' : '옮김') + '</span>'
      + '</div>';
  }).join('');
  var html = '<div class="grab"></div>'
    + '<div class="sheet-head"><h2>📋 오늘의 미션으로 옮기기</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    + '<div class="sheet-block">'
    +   '<div class="qbinpick-title">‘' + esc(f.name) + '’ 폴더 미션 ' + plan.picks.length + '개를 오늘의 미션으로 옮길까요?</div>'
    +   '<div class="qbinpick-sub">보관함에서는 빠져요'
    +     (plan.dup.length ? ' · 이미 오늘의 미션에 있는 ' + plan.dup.length + '개는 빼고 ' + plan.add.length + '개만 옮겨요' : '') + '</div>'
    +   '<div class="qbinfcp-list">' + rows + '</div>'
    + '</div>'
    + '<div class="qrow"><button type="button" class="qbtn" data-close>취소</button>'
    + '<button type="button" class="qbtn pri" data-fmove-ok>옮기기 (' + plan.add.length + '개)</button></div>';
  openSheet(html, function(b){
    b.addEventListener('click', function(e){
      var ok = e.target && e.target.closest ? e.target.closest('[data-fmove-ok]') : null;
      if(!ok) return;
      e.preventDefault();
      closeSheet(true);
      qBinFolderMoveDo(fid);
    });
  }, 'binfmove');
}
function qBinFolderMoveDo(fid){
  fid = String(fid || '');
  var f = qBinFolderById(fid);
  if(!f || QST.misBusy) return;
  var plan = qBinMovePlan(fid);
  if(!plan.picks.length){ toast('이 폴더에 미션이 없어요'); return; }
  if(!plan.add.length){ toast('이미 오늘의 미션에 다 있어요'); return; }
  QST.misBusy = true;
  try{
    var msC = qMisScreenList();
    /* #181 색 영역 맨 위로 — 폴더에 보이던 순서를 지키려고 뒤에서부터 넣는다 */
    for(var i = plan.add.length - 1; i >= 0; i--){
      var x = plan.add[i];
      var col = qMisColNorm(x.color) || 'purple';
      qInsByColor(msC, {id:'m' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) + i,
                title:x.title, pts:Math.max(1, Math.min(999, Math.round(Number(x.pts) || MIS_PTS_DEFAULT))), color:col,
                openAt:null, clearedAt:null, pendingAt:null}, col);
    }
    QST.misOrder = null;
    QST.open.mis = true;
    /* 옮긴 항목은 보관함에서 빼고, 중복(dup)은 보관함에 그대로 남긴다 */
    var moved = {};
    plan.add.forEach(function(x){ moved[String(x.id)] = 1; });
    var restBin = (plan.all || []).filter(function(x){ return !moved[String(x.id)]; });
    /* #198 낙관적 반영 — 화면에 바로 옮기고 저장은 뒤에서(직렬 큐: missions → settings) */
    var cGoal = Object.assign({}, (QST.state && QST.state.goal) || {});
    qBinApplyFoldersToGoal(cGoal);
    cGoal.misBin = (restBin || []).map(function(x){
      return {id:String(x.id), title:String(x.title || '').slice(0, 60),
              pts:Math.max(1, Math.min(999, Math.round(Number(x.pts) || MIS_PTS_DEFAULT))),
              color:qMisColNorm(x.color) || 'purple',
              folder:qBinCleanFolder(x.folder, cGoal.misFolders, cGoal.misDaysOff || [])};
    });
    cGoal.misColors = qMisColorsFrom(msC);   /* 옮긴 미션의 색까지 아이 앱으로 */
    var cStRef = QST.state;
    qOptMissions(cStRef, {missions: msC});
    cStRef.goal = qCloneJSON(cGoal);
    QST.binDrafts = []; QST.binDirty = false; QST.binColOv = {}; QST.binFoldOv = {}; QST.binFoldEdit = null; QST.binFoldOrderEdit = null;
    var cSeq = qNextMutSeq();
    renderQuest();
    toast('📋 ' + f.name + ' ' + (plan.dup.length ? '· 이미 오늘의 미션에 있는 ' + plan.dup.length + '개는 빼고 ' + plan.add.length + '개만' : '미션 ' + plan.add.length + '개를')
      + ' 오늘의 미션으로 옮겼어요 · 보관함에서 뺐어요', 3200);
    qQueueTask(function(){
      if(!CLOUD.session) return null;
      return qRpc('quest_mom_apply', {p_op:'missions', p_payload:{missions:msC}})
        .then(function(){ return qRpc('quest_mom_apply', {p_op:'settings', p_payload:{goal:cGoal}}); })
        .then(function(j){
          if(j && j.state && cSeq === (QST.mutSeq || 0) && QST.state === cStRef){
            QST.state = j.state; QST.rev = j.rev || 0; QST.at = Date.now(); QST.err = '';
            qRenderAdopt();
          }
          return j;
        }, function(e){ qErrToast(e); });
    });
  } finally { QST.misBusy = false; }
}
/* ＋ 폴더 추가 시트 */
function qBinFolderAddSheet(){
  var html = '<div class="grab"></div>'
    + '<div class="sheet-head"><h2>📂 새 폴더 만들기</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    + '<div class="sheet-block">'
    +   '<div class="qbinpick-sub">폴더 이름 (10자까지) — 예: 주말, 시험기간, 방학</div>'
    +   '<input class="qin qbinfaddin" id="qBinNewFolderName" maxlength="10" placeholder="폴더 이름" autocomplete="off" aria-label="새 폴더 이름">'
    +   '<div class="qbinpick-sugg">' + ['주말', '시험기간', '방학', '매일'].map(function(s){
          return '<button type="button" class="qbinpick-sg" data-fsg="' + s + '">' + s + '</button>';
        }).join('') + '</div>'
    +   '<div class="qrow" style="margin-top:10px"><button type="button" class="qbtn pri" data-fmk>만들기</button>'
    +   '<span class="qhint2" id="qBinNewFolderErr"></span></div>'
    + '</div>';
  openSheet(html, function(b){
    var inp = b.querySelector('#qBinNewFolderName');
    var err = b.querySelector('#qBinNewFolderErr');
    function submit(){
      var name = qBinNormFolderName(inp ? inp.value : '');
      if(!name){ if(err) err.textContent = '폴더 이름을 먼저 적어 주세요'; try{ inp.focus(); }catch(e){} return; }
      if(qBinFolderNameTaken(name)){ if(err) err.textContent = '같은 이름의 폴더가 이미 있어요'; try{ inp.focus(); }catch(e){} return; }
      if(qBinFoldersState().custom.length >= Q_BIN_MAX_FOLDERS){ if(err) err.textContent = '폴더는 ' + Q_BIN_MAX_FOLDERS + '개까지 만들 수 있어요'; return; }
      var nf = qBinFolderAdd(name);
      if(!nf) return;
      closeSheet(true);
      QST.binFoldOpen = QST.binFoldOpen || {};
      QST.binFoldOpen[nf.id] = true;
      qBinUiWrite();   /* #205 새 폴더가 펼쳐진 상태를 기억 */
      renderQuest();
      toast('📂 ‘' + name + '’ 폴더를 만들었어요 · 저장을 누르면 남아요', 2600);
    }
    b.addEventListener('click', function(e){
      var sg = e.target && e.target.closest ? e.target.closest('[data-fsg]') : null;
      if(sg){ e.preventDefault(); if(inp){ inp.value = sg.getAttribute('data-fsg'); if(err) err.textContent = ''; try{ inp.focus(); }catch(x){} } return; }
      if(e.target && e.target.closest && e.target.closest('[data-fmk]')){ e.preventDefault(); submit(); return; }
    });
    if(inp){
      inp.addEventListener('input', function(){ if(err) err.textContent = ''; });
      inp.addEventListener('keydown', function(e){ if(e.key === 'Enter'){ e.preventDefault(); submit(); } });
      try{ setTimeout(function(){ inp.focus(); }, 60); }catch(e){}
    }
  }, 'binfadd');
}
/* #205 (2026-12-28) 📦 미션 임시보관함 접힘 상태 기억 — “이거 기본 접힌 상태나, 내가 최근에 본 상태가 기본이 되게 해줘”
   · 박스(📦 미션 임시보관함)와 안의 폴더(월요일…·사용자 폴더·미정) 모두 저장된 값이 없으면 **접힘**으로 시작한다.
     (예전에는 항목이 있는 폴더가 기본 펼침이었다)
   · 사용자가 펼치거나 접으면(또는 ＋·📦 내리기·드래그로 옮겨 펼쳐지면) 그 상태를 이 기기의 localStorage['ld_quest_bin_ui'] 에 남긴다
     — 새로고침·다시 열기에서도 최근에 본 그대로 연다. {box:true|false, f:{폴더id:true|false}}
   · 로그아웃·캐시 정리(qClearCache) 때 ld_quest* 키와 함께 지워진다. */
var Q_BIN_UI_KEY = 'ld_quest_bin_ui';
function qBinUiRead(){
  var o = null;
  try{ o = JSON.parse(localStorage.getItem(Q_BIN_UI_KEY) || 'null'); }catch(e){ o = null; }
  if(!o || typeof o !== 'object') o = {};
  var f = {};
  if(o.f && typeof o.f === 'object'){
    for(var k in o.f) if(Object.prototype.hasOwnProperty.call(o.f, k)) f[String(k)] = !!o.f[k];
  }
  return {box:(typeof o.box === 'boolean' ? o.box : null), f:f};
}
function qBinUiWrite(){
  var ov = QST.binFoldOpen || {}, f = {}, valid = {};
  try{ qBinFoldersList().forEach(function(x){ valid[x.id] = 1; }); }catch(e){}
  for(var k in ov){
    if(!Object.prototype.hasOwnProperty.call(ov, k)) continue;
    if(valid[k]) f[k] = !!ov[k];   /* 지운 폴더의 예전 값은 남기지 않는다 */
  }
  try{ localStorage.setItem(Q_BIN_UI_KEY, JSON.stringify({box:!!QST.open.bin, f:f})); }catch(e){}
}
/* 저장된 최근 상태를 메모리(QST)에 되살린다 — 저장된 값이 없으면 박스·폴더 모두 접힘 */
function qBinUiRestore(){
  var u = qBinUiRead();
  QST.open.bin = (u.box === true);
  QST.binFoldOpen = {};
  for(var k in u.f) if(Object.prototype.hasOwnProperty.call(u.f, k)) QST.binFoldOpen[k] = !!u.f[k];
  return u;
}
function qBinFoldIsOpen(fid, count){
  var ov = QST.binFoldOpen || {};
  if(Object.prototype.hasOwnProperty.call(ov, fid)) return !!ov[fid];
  return false;   /* #205 기본은 접힘 — 펼친 적·펼쳐 본 상태는 qBinUiWrite()로 기억해 둔다 */
}
function qBinRowHTML(x){
  var bid = esc(x.id);
  var f = qBinFolderById(x.folder) || qBinFolderById('etc');
  /* #201 — 📁 폴더 칩·이동 시트를 없앴다. 줄을 길게(0.35초) 누르거나 왼쪽 ⠿ 손잡이를 잡고 다른 폴더 위에 놓으면 옮겨진다 */
  return '<div class="qbinrow" data-binrow="1" data-key="' + bid + '" data-folder="' + esc(f.id) + '">'
    + '<div class="qbinline">'
    +   '<button type="button" class="qbingrip" data-bingrip="1" aria-label="' + esc(x.title + ' 길게 눌러 다른 폴더로 옮기기') + '" title="길게(0.35초) 누르거나 잡고 다른 폴더 위에 놓으면 옮겨요">⠿</button>'
    +   qMisColDotHTML(x.id, qBinColor(x), 'bin-color')
    +   '<input class="qin" id="qbin-t-' + bid + '" maxlength="60" value="' + esc(x.title) + '" placeholder="미션 내용 입력" aria-label="보관함 미션 이름">'
    +   '<input class="qin qnum" id="qbin-p-' + bid + '" type="number" min="1" max="999" step="5" value="' + x.pts + '" aria-label="보관함 미션 포인트">'
    +   '<button type="button" class="qbtn sm dn qmisx" data-qact="bin-del" data-id="' + bid + '" aria-label="' + esc(x.title + ' 보관함에서 지우기') + '">✕</button>'
    + '</div>'
    + '<div class="qbinline2">'
    +   '<span class="qbin-grow"></span>'
    +   '<button type="button" class="qbtn sm" data-qact="bin-move" data-id="' + bid + '" aria-label="' + esc(x.title + ' 오늘의 미션으로 올리기') + '" title="오늘의 미션으로 올리기">⬆ 오늘로</button>'
    + '</div>'
    + '</div>';
}
function qBinDraftRowHTML(d){
  var did = esc(d.id);
  var f = qBinFolderById(qBinDraftFolder(d)) || qBinFolderById('etc');
  return '<div class="qbinrow qbindraft" data-binrow="1" data-key="' + did + '" data-draft="1" data-folder="' + esc(f.id) + '">'
    + '<div class="qbinline">'
    +   '<button type="button" class="qbingrip" data-bingrip="1" aria-label="새 보관 미션 길게 눌러 다른 폴더로 옮기기" title="길게(0.35초) 누르거나 잡고 다른 폴더 위에 놓으면 옮겨요">⠿</button>'
    +   qMisColDotHTML(d.id, qBinColor(d), 'bin-color')
    +   '<input class="qin" id="qbin-t-' + did + '" maxlength="60" value="" placeholder="미션 내용 입력" aria-label="새 보관 미션 이름" data-bindraft="1">'
    +   '<input class="qin qnum" id="qbin-p-' + did + '" type="number" min="1" max="999" step="5" value="' + (Number(d.pts) || MIS_PTS_DEFAULT) + '" aria-label="새 보관 미션 포인트" data-bindraft="1">'
    +   '<button type="button" class="qbtn sm dn qmisx" data-qact="bin-del" data-id="' + did + '" aria-label="새 보관 미션 지우기">✕</button>'
    + '</div>'
    + '<div class="qbinline2">'
    +   '<span class="qbin-grow"></span>'
    +   '<button type="button" class="qbtn sm" data-qact="bin-move" data-id="' + did + '" aria-label="새 보관 미션을 오늘의 미션으로 올리기" title="오늘의 미션으로 올리기">⬆ 오늘로</button>'
    + '</div>'
    + '</div>';
}
function qBinHTML(){
  var bin = qBinItems();
  var drafts = qBinDrafts();
  var n = bin.length + drafts.length;
  var open = !!QST.open.bin;
  var dirty = drafts.length > 0 || !!QST.binDirty;
  var h = '<div class="qcard qbincard"><button class="qfold" data-qact="toggle" data-k="bin" aria-expanded="' + (open ? 'true' : 'false') + '">'
    + '<span>📦 미션 임시보관함 (' + n + ')' + (dirty && !open ? '<span class="qnew" style="margin-left:5px">✏️</span>' : '') + '</span>'
    + '<span>' + (open ? '▴' : '▾') + '</span></button>';
  if(!open){
    /* #176 — 접힘 상태에서는 미리보기 칩과 ‘펼쳐서 ⬆ 오늘로…’ 안내를 보여 주지 않는다 */
    return h + '</div>';
  }
  var fl = qBinFoldersList();
  h += '<div class="qbinfolders">';
  fl.forEach(function(f){
    var draftsF = drafts.filter(function(d){ return qBinDraftFolder(d) === f.id; });
    var savedF = bin.filter(function(x){ return qBinEffFolder(x.id, x.folder) === f.id; });
    var count = draftsF.length + savedF.length;
    var fopen = qBinFoldIsOpen(f.id, count);
    h += '<div class="qbinfolder qbinf-' + f.kind + '" data-binfolder="' + esc(f.id) + '" style="--fc:' + f.style.c + ';--fbg:' + f.style.bg + ';--fbd:' + f.style.bd + ';--ftc:' + (f.style.tc || '#3f3423') + '">'
      + '<div class="qbinfhd">'
      +   '<button type="button" class="qbinfgrip" data-fingrip="1" aria-label="' + esc(f.name + ' 폴더 순서 바꾸기 — 길게 누르거나 잡고 위아래로 끌어요') + '" title="길게(0.35초) 누르거나 잡고 위아래로 끌어 폴더 순서를 바꿔요">↕</button>'
      +   '<button type="button" class="qbinftog" data-qact="bin-tfold" data-f="' + esc(f.id) + '" aria-expanded="' + (fopen ? 'true' : 'false') + '"'
      +     ' aria-label="' + esc(f.name + ' 폴더 ' + (fopen ? '접기' : '펼치기') + ' · ' + count + '개') + '">'
      +     '<span class="qbinfname">' + f.emoji + ' <span class="qbinfday">' + esc(f.name) + '</span> <b class="qbinfn">(' + count + ')</b></span>'
      +     '<span class="qbinfarr">' + (fopen ? '▾' : '▸') + '</span>'
      +   '</button>'
      +   '<button type="button" class="qbinfic qbinfmove" data-qact="bin-fmove" data-f="' + esc(f.id) + '" aria-label="' + esc(f.name + ' 폴더 미션 모두 오늘의 미션으로 옮기기') + '" title="' + esc(f.name + ' 폴더 미션 모두 📋 오늘의 미션으로 옮기기 — 보관함에서는 빠져요') + '">⬆⬆</button>'
      +   '<button type="button" class="qbinfic qbinfadd" data-qact="bin-add" data-f="' + esc(f.id) + '" aria-label="' + esc(f.name + ' 폴더에 미션 추가') + '" title="' + esc(f.name + ' 폴더에 추가') + '">＋</button>'
      +   (f.kind !== 'etc' ? '<button type="button" class="qbinfic qbinfdel" data-qact="bin-fdel" data-f="' + esc(f.id) + '" aria-label="' + esc(f.name + ' 폴더 삭제') + '" title="' + esc(f.name + ' 폴더 삭제') + '">🗑</button>' : '')
      + '</div>';
    if(fopen){
      h += '<div class="qbinfbody">'
        + (count ? (draftsF.map(qBinDraftRowHTML).join('') + savedF.map(function(x){ return qBinRowHTML({id:x.id, title:x.title, pts:x.pts, color:x.color, folder:f.id}); }).join(''))
                 : '<div class="qbinempty">아직 없어요</div>')
        + '</div>';
    }
    h += '</div>';
  });
  h += '</div>';
  h += '<div class="qrow" style="margin-top:10px"><button type="button" class="qbtn" data-qact="bin-add">＋ 보관함에 추가</button>'
    + '<button type="button" class="qbtn" data-qact="bin-fadd-open">＋ 폴더 추가</button>'
    + '<button type="button" class="qbtn pri" data-qact="bin-save">' + (dirty ? '저장 *' : '저장') + '</button></div>'
    + (dirty ? '<div class="qhint qbindirty">✏️ 아직 저장 안 됐어요 — <b>저장</b>을 눌러야 위치·순서가 남아요</div>' : '');
  return h + '</div>';
}
/* #201 드래그앤드롭으로 폴더 옮기기 — 줄을 길게(0.35초) 누르거나 왼쪽 ⠿ 손잡이를 잡고 끌어
   다른 폴더(머리글·블록) 위에 놓으면 그 폴더로 옮긴다(터치·마우스 공통 · #200 의 📁 칩 시트는 없앴다).
   ① 누르고 0.35초 안에 8px 넘게 움직이면 롱프레스 취소(그대로 스크롤)
   ② 발동하면 줄이 들리고(그림자·살짝 확대) body 글자 선택·스크롤을 잠근다 · 지나가는 폴더가 하이라이트
   ③ 손을 떼면 그 폴더로 이동(즉시 화면 반영 + 미저장 ✏️) · 같은 폴더/폴더 밖이면 원래대로(취소)
   ⠿ 손잡이는 기다리지 않고 바로 잡히고, 마우스는 줄을 바로 끌어도 된다. */
var QBDRAG = {id:'', from:'', row:null, timer:null, x0:0, y0:0, lastX:0, lastY:0, active:false, over:null, moved:false, suppress:0, raf:0};
function qBDragClear(){
  if(QBDRAG.timer){ clearTimeout(QBDRAG.timer); QBDRAG.timer = null; }
  if(QBDRAG.raf){ try{ cancelAnimationFrame(QBDRAG.raf); }catch(e){} QBDRAG.raf = 0; }
  if(QBDRAG.row) QBDRAG.row.classList.remove('qbin-dragging');
  var old = document.querySelector('#view-quest .qbinfolder.qbin-dropon'); if(old) old.classList.remove('qbin-dropon');
  document.body.classList.remove('qbind-dragmode');
  QBDRAG.id = ''; QBDRAG.from = ''; QBDRAG.row = null; QBDRAG.active = false; QBDRAG.over = null; QBDRAG.moved = false;
}
function qBDragStart(){
  if(!QBDRAG.row) return;
  QBDRAG.active = true;
  QBDRAG.row.classList.add('qbin-dragging');
  document.body.classList.add('qbind-dragmode');
  try{ var sel = window.getSelection(); if(sel && sel.removeAllRanges) sel.removeAllRanges(); }catch(e){}
  try{ if(navigator.vibrate) navigator.vibrate(12); }catch(e){}
  qBDragScrollTick();
}
function qBDragOver(x, y){
  var el = document.elementFromPoint(x, y);
  var f = el && el.closest ? el.closest('#view-quest .qbinfolder') : null;
  var fid = f ? f.getAttribute('data-binfolder') : '';
  if(fid === QBDRAG.from) fid = '';   /* 지금 있는 폴더는 놓을 곳이 아니다 */
  if(fid === QBDRAG.over) return;
  var old = document.querySelector('#view-quest .qbinfolder.qbin-dropon'); if(old) old.classList.remove('qbin-dropon');
  QBDRAG.over = fid || null;
  if(f && fid) f.classList.add('qbin-dropon');
}
function qBDragScrollTick(){
  if(!QBDRAG.active){ QBDRAG.raf = 0; return; }
  var y = QBDRAG.lastY, vh = window.innerHeight, moved = false;
  if(y > vh - 56){ window.scrollBy(0, 8); moved = true; }
  else if(y && y < 62){ window.scrollBy(0, -8); moved = true; }
  if(moved) qBDragOver(QBDRAG.lastX, QBDRAG.lastY);
  QBDRAG.raf = requestAnimationFrame(qBDragScrollTick);
}
function qBDragFinish(cancel){
  var wasActive = QBDRAG.active, id = QBDRAG.id, from = QBDRAG.from, over = QBDRAG.over, wasMoved = QBDRAG.moved;
  qBDragClear();
  if(!wasActive) return;
  QBDRAG.suppress = Date.now() + 450;
  if(cancel) return;
  if(over && over !== from && id){
    qBinSetFolder(id, over);
  }else{
    renderQuest();   /* 들린 모습·하이라이트를 원래대로 */
    if(wasMoved) toast('옮기기를 취소했어요 — 다른 폴더 위에 놓아야 옮겨져요', 2400);
  }
}
document.addEventListener('pointerdown', function(e){
  if(QBDRAG.id || QBDRAG.active) return;
  if(e.pointerType === 'mouse' && e.button !== 0) return;
  var row = e.target && e.target.closest ? e.target.closest('#view-quest .qbinrow') : null;
  if(!row) return;
  var grip = e.target.closest ? e.target.closest('.qbingrip') : null;
  var btn = e.target.closest ? e.target.closest('button') : null;
  if(btn && !grip) return;                       /* ✕ · ⬆ 오늘로 · 색 동그라미는 누르는 동작 그대로 */
  var field = e.target.closest ? e.target.closest('input,textarea,select') : null;
  if(field && document.activeElement === field && !grip) return;   /* 이미 쓰던 칸은 글자 선택 */
  var id = row.getAttribute('data-key') || '';
  if(!id) return;
  var quick = !!grip || (e.pointerType === 'mouse' && !field && !btn);   /* 손잡이·마우스 빈 곳은 바로 */
  QBDRAG.id = id;
  QBDRAG.from = row.getAttribute('data-folder') || '';
  QBDRAG.row = row;
  QBDRAG.x0 = e.clientX; QBDRAG.y0 = e.clientY; QBDRAG.lastX = e.clientX; QBDRAG.lastY = e.clientY;
  if(QBDRAG.timer){ clearTimeout(QBDRAG.timer); QBDRAG.timer = null; }
  if(quick){
    qBDragStart();
  }else{
    QBDRAG.timer = setTimeout(function(){ QBDRAG.timer = null; qBDragStart(); }, 350);
  }
}, true);
document.addEventListener('pointermove', function(e){
  if(!QBDRAG.id) return;
  if(!QBDRAG.active){
    if(Math.abs(e.clientY - QBDRAG.y0) > 8 || Math.abs(e.clientX - QBDRAG.x0) > 8){
      qBDragClear();   /* 스크롤하려는 손 — 롱프레스 취소 */
    }
    return;
  }
  if(!QBDRAG.moved){ QBDRAG.moved = true; toast('다른 폴더 위에 놓으면 옮겨져요', 1800); }
  QBDRAG.lastX = e.clientX; QBDRAG.lastY = e.clientY;
  if(e.cancelable) e.preventDefault();
  qBDragOver(e.clientX, e.clientY);
}, {passive:false});
document.addEventListener('touchmove', function(e){
  if(QBDRAG.active && e.cancelable) e.preventDefault();   /* 드래그 중 페이지 스크롤 잠금 */
}, {passive:false});
document.addEventListener('pointerup', function(){
  if(!QBDRAG.id) return;
  if(!QBDRAG.active){ qBDragClear(); return; }   /* 그냥 누르기 — 원래 동작 그대로 */
  qBDragFinish(false);
}, true);
document.addEventListener('pointercancel', function(){ if(QBDRAG.id || QBDRAG.active) qBDragFinish(true); }, true);
window.addEventListener('blur', function(){ if(QBDRAG.id || QBDRAG.active) qBDragFinish(true); });
/* 길게 누를 때 브라우저의 ‘복사·선택’ 메뉴가 드래그를 가로채지 않게 */
document.addEventListener('contextmenu', function(e){
  if(e.target && e.target.closest && (e.target.closest('#view-quest .qbinrow') || e.target.closest('#view-quest .qbinfhd'))) e.preventDefault();
}, true);
document.addEventListener('click', function(e){
  if(!QBDRAG.suppress || Date.now() > QBDRAG.suppress) return;
  var inRow = e.target && e.target.closest ? e.target.closest('#view-quest .qbinrow') : null;
  if(!inRow) return;
  QBDRAG.suppress = 0;
  e.preventDefault(); e.stopPropagation();
}, true);


/* ══ #202 ↕ 폴더 순서 바꾸기 — “이거 순서도 조정할수있게해죠”
   머리글 왼쪽 ↕ 손잡이를 잡고(마우스는 바로 · 터치는 손잡이 바로/머리글은 0.35초 길게 눌러)
   위아래로 끌어 다른 폴더 위·아래에 놓으면 순서가 바뀐다.
   · 줄(미션)을 끌면 지금처럼 다른 폴더로 옮기기(qBinSetFolder), 머리글을 끌면 폴더 순서(qBinFolderReorder) — 서로 다른 끌기.
   · 끌고 있는 폴더는 .qbin-fdragging, 놓일 자리 폴더에 .qbin-fdrop-before / .qbin-fdrop-after 삽입선.
   · 놓으면 goal.misFolderOrder(QST.binFoldOrderEdit)에 담고 미저장(저장 *) — 저장을 눌러야 남는다.
   · ⬆⬆ · ＋ · 🗑 버튼은 누르는 동작 그대로(끌기에서 뺀다). 마우스로 머리글을 그냥 누르면 접기/펼치기. */
var QFDRAG = {fid:'', fold:null, over:'', overEl:null, pos:'', timer:null, x0:0, y0:0, lastX:0, lastY:0, active:false, armedMouse:false, moved:false, suppress:0, raf:0};
function qFDragMark(fid, el, pos){
  if(fid === QFDRAG.over && pos === QFDRAG.pos) return;
  if(QFDRAG.overEl){ QFDRAG.overEl.classList.remove('qbin-fdrop-before'); QFDRAG.overEl.classList.remove('qbin-fdrop-after'); }
  QFDRAG.over = fid || ''; QFDRAG.overEl = el || null; QFDRAG.pos = pos || '';
  if(el && pos) el.classList.add(pos === 'before' ? 'qbin-fdrop-before' : 'qbin-fdrop-after');
}
function qFDragClear(){
  if(QFDRAG.timer){ clearTimeout(QFDRAG.timer); QFDRAG.timer = null; }
  if(QFDRAG.raf){ try{ cancelAnimationFrame(QFDRAG.raf); }catch(e){} QFDRAG.raf = 0; }
  if(QFDRAG.fold) QFDRAG.fold.classList.remove('qbin-fdragging');
  if(QFDRAG.overEl){ QFDRAG.overEl.classList.remove('qbin-fdrop-before'); QFDRAG.overEl.classList.remove('qbin-fdrop-after'); }
  document.body.classList.remove('qbind-fdragmode');
  QFDRAG.fid = ''; QFDRAG.fold = null; QFDRAG.over = ''; QFDRAG.overEl = null; QFDRAG.pos = '';
  QFDRAG.active = false; QFDRAG.armedMouse = false; QFDRAG.moved = false;
}
function qFDragStart(){
  if(!QFDRAG.fold || QFDRAG.active) return;
  QFDRAG.active = true;
  QFDRAG.fold.classList.add('qbin-fdragging');
  document.body.classList.add('qbind-fdragmode');
  try{ var sel = window.getSelection(); if(sel && sel.removeAllRanges) sel.removeAllRanges(); }catch(e){}
  try{ if(navigator.vibrate) navigator.vibrate(12); }catch(e){}
  qFDragScrollTick();
}
function qFDragOver(x, y){
  var el = document.elementFromPoint(x, y);
  var f = el && el.closest ? el.closest('#view-quest .qbinfolder') : null;
  if(!f || f === QFDRAG.fold){ qFDragMark('', null, ''); return; }
  var fid = f.getAttribute('data-binfolder') || '';
  if(!fid || fid === QFDRAG.fid){ qFDragMark('', null, ''); return; }
  var hd = f.querySelector('.qbinfhd');
  var r = (hd || f).getBoundingClientRect();
  var pos = (y < r.top + r.height / 2) ? 'before' : 'after';
  qFDragMark(fid, f, pos);
}
function qFDragScrollTick(){
  if(!QFDRAG.active){ QFDRAG.raf = 0; return; }
  var y = QFDRAG.lastY, vh = window.innerHeight, moved = false;
  if(y > vh - 56){ window.scrollBy(0, 8); moved = true; }
  else if(y && y < 62){ window.scrollBy(0, -8); moved = true; }
  if(moved) qFDragOver(QFDRAG.lastX, QFDRAG.lastY);
  QFDRAG.raf = requestAnimationFrame(qFDragScrollTick);
}
/* 드래그를 마치고 새 순서를 화면에 반영한다(저장 전 — 저장을 눌러야 goal.misFolderOrder 로 남는다) */
function qBinFolderReorder(dragId, overId, pos){
  var cur = qBinFoldersList().map(function(x){ return x.id; });
  var from = cur.indexOf(String(dragId)), to = cur.indexOf(String(overId));
  if(from < 0 || to < 0 || String(dragId) === String(overId)) return false;
  var ids = cur.slice();
  ids.splice(from, 1);
  to = ids.indexOf(String(overId));
  if(to < 0) return false;
  ids.splice(pos === 'after' ? to + 1 : to, 0, String(dragId));
  if(ids.join('|') === cur.join('|')) return false;   /* 같은 자리 = 바뀐 것 없음 */
  var fd = qBinFolderById(dragId), fo = qBinFolderById(overId);
  QST.binFoldOrderEdit = ids;
  QST.binDirty = true;
  renderQuest();
  toast('↕ ‘' + (fd ? fd.name : '폴더') + '’ 폴더를 ' + (fo ? fo.name : '') + ' ' + (pos === 'before' ? '위' : '아래') + '로 옮겼어요 · 저장을 누르면 남아요', 2600);
  return true;
}
function qFDragFinish(cancel){
  var wasActive = QFDRAG.active, fid = QFDRAG.fid, over = QFDRAG.over, pos = QFDRAG.pos, wasMoved = QFDRAG.moved;
  qFDragClear();
  if(!wasActive) return;
  QFDRAG.suppress = Date.now() + 450;
  if(cancel) return;
  if(!over || over === fid){
    renderQuest();   /* 들린 모습·삽입선을 원래대로 */
    if(wasMoved) toast('폴더 순서 옮기기를 취소했어요 — 다른 폴더 위/아래에 놓아야 바뀌어요', 2400);
    return;
  }
  if(!qBinFolderReorder(fid, over, pos)) renderQuest();
}
document.addEventListener('pointerdown', function(e){
  if(QFDRAG.fid || QFDRAG.active || QBDRAG.id || QBDRAG.active) return;
  if(e.pointerType === 'mouse' && e.button !== 0) return;
  var hd = e.target && e.target.closest ? e.target.closest('#view-quest .qbinfhd') : null;
  if(!hd) return;
  var fold = hd.closest ? hd.closest('.qbinfolder') : null;
  if(!fold) return;
  var grip = e.target.closest ? e.target.closest('.qbinfgrip') : null;
  var btn = e.target.closest ? e.target.closest('button') : null;
  var isTog = !!(btn && btn.classList && btn.classList.contains('qbinftog'));
  if(btn && !grip && !isTog) return;             /* ⬆⬆ · ＋ · 🗑 버튼은 누르는 동작 그대로 */
  var fid = fold.getAttribute('data-binfolder') || '';
  if(!fid) return;
  QFDRAG.fid = fid; QFDRAG.fold = fold; QFDRAG.over = ''; QFDRAG.overEl = null; QFDRAG.pos = '';
  QFDRAG.x0 = e.clientX; QFDRAG.y0 = e.clientY; QFDRAG.lastX = e.clientX; QFDRAG.lastY = e.clientY;
  if(grip){
    qFDragStart();                               /* ↕ 손잡이는 기다리지 않고 바로 잡힌다 */
  }else if(e.pointerType === 'mouse'){
    QFDRAG.armedMouse = true;                    /* 마우스는 머리글(접기 버튼 포함)을 6px 넘게 끌면 시작 — 그냥 누르면 접기/펼치기 */
  }else{
    QFDRAG.timer = setTimeout(function(){ QFDRAG.timer = null; if(!QFDRAG.active) qFDragStart(); }, 350);   /* 터치는 0.35초 길게 */
  }
}, true);
document.addEventListener('pointermove', function(e){
  if(!QFDRAG.fid) return;
  if(!QFDRAG.active){
    var dx = Math.abs(e.clientX - QFDRAG.x0), dy = Math.abs(e.clientY - QFDRAG.y0);
    if(QFDRAG.armedMouse){
      if(dx > 6 || dy > 6){ QFDRAG.armedMouse = false; qFDragStart(); }
      else return;
    }else{
      if(dx > 8 || dy > 8){ qFDragClear(); return; }   /* 스크롤하려는 손 — 롱프레스 취소 */
      return;
    }
  }
  if(!QFDRAG.moved){ QFDRAG.moved = true; toast('위아래 다른 폴더 위/아래에 놓으면 폴더 순서가 바뀌어요', 1800); }
  QFDRAG.lastX = e.clientX; QFDRAG.lastY = e.clientY;
  if(e.cancelable) e.preventDefault();
  qFDragOver(e.clientX, e.clientY);
}, {passive:false});
document.addEventListener('touchmove', function(e){
  if(QFDRAG.active && e.cancelable) e.preventDefault();
}, {passive:false});
document.addEventListener('pointerup', function(){
  if(!QFDRAG.fid) return;
  if(!QFDRAG.active){ qFDragClear(); return; }   /* 그냥 누르기 — 접기/펼치기 원래 동작 그대로 */
  qFDragFinish(false);
}, true);
document.addEventListener('pointercancel', function(){ if(QFDRAG.fid || QFDRAG.active) qFDragFinish(true); }, true);
window.addEventListener('blur', function(){ if(QFDRAG.fid || QFDRAG.active) qFDragFinish(true); });
document.addEventListener('click', function(e){
  if(!QFDRAG.suppress || Date.now() > QFDRAG.suppress) return;
  var inHd = e.target && e.target.closest ? e.target.closest('#view-quest .qbinfhd') : null;
  if(!inHd) return;
  QFDRAG.suppress = 0;
  e.preventDefault(); e.stopPropagation();
}, true);

/* ══ #175 🌿 매일 생활 루틴 · 🌙 취침 기록 — 아이 앱(raehyun-quest)에서 누른 생활 타일은
   기존 승인 대기 목록(pointRequests)에 status:'pending' · life:'bag|hands|meal|tidy|praise|brush|wash|lotion|pajama|sleep' 로 올라온다.
   엄마는 💌 편지함에서 누른 날짜·시각(예: 12/12 21:04)을 보고 ✅ 확인(+P) 또는 ↩ 넘기기를 고른다.
   🌙 자러가요를 확인하면 goal.sleepLog 에 {date,time,pts} 로 날짜별 취침 시각을 남긴다
   (quest_mom_apply('settings') 가 goal 을 통째로 받으므로 SQL 변경 없이 보존된다). */
var Q_LIFE_NAMES = {bag:'🎒 가방', hands:'🧼 손씻기', meal:'🍚 밥', tidy:'🧸 정리', praise:'🌟 칭찬',
                    brush:'🪥 양치', wash:'🚿 씻기', lotion:'🧴 로션', pajama:'👕 잠옷', sleep:'🌙 자러가요'};
var Q_LIFE_ORDER = ['bag','hands','meal','tidy','praise','brush','wash','lotion','pajama','sleep'];
/* #188 — 🍚 밥은 아이가 고른 점수(50·100·150)로 오고, 엄마가 확인 단계에서 다시 골라 바꿀 수 있다 */
var Q_MEAL_PTS = [50, 100, 150];
function qLifeKind(r){ return String((r && r.life) || ''); }
/* ══ #182 (2026-12-14) — 아이가 생활 타일을 **길게 눌러 취소한** 신청은 확인 대기에서 빼기
   아이 앱(raehyun-quest)은 취소할 때 기록을 지우지 않고 id 를 `S.reqCancel` 에 남깁니다
   (서버 quest_kid_push 의 pointRequests 는 합집합이라 지운 건이 다시 돌아오기 때문에 '무덤돌'로 기억).
   서버 파일에는 그 목록이 `hanjaRound.rc` 미러로 실려 오고, 정식 키 `reqCancel` 이 생기면 그쪽도 함께 봅니다.
   이걸 읽지 않으면 아이가 취소한 건이 엄마 💌 편지함에 ⏳ 확인 대기로 남아,
   엄마가 모르고 ✅ 확인(+P)을 눌러 없던 포인트를 주게 됩니다. */
function qCancelSet(st){
  st = st || QST.state || {};
  var out = [], seen = {};
  function put(v){
    v = String(v == null ? '' : v).trim();
    if(!v || seen[v]) return;
    seen[v] = 1; out.push(v);
  }
  (Array.isArray(st.reqCancel) ? st.reqCancel : []).forEach(put);
  ((st.hanjaRound && Array.isArray(st.hanjaRound.rc)) ? st.hanjaRound.rc : []).forEach(put);
  return out;
}
function qReqCanceled(r, set){
  var id = String((r && r.id) || '');
  if(!id) return false;
  return (set || qCancelSet()).indexOf(id) >= 0;
}
/* 취소한 건만 뺴기 — 엄마가 그 뒤에 이미 승인(ok)한 건은 포인트가 들어갔으니 그대로 보입니다(아이 앱과 같은 규칙) */
function qReqWait(list, set){
  set = set || qCancelSet();
  return (list || []).filter(function(r){ return !(r && r.status !== 'ok' && qReqCanceled(r, set)); });
}
/* ══ #190 — 생활 루틴 즉시 완료(아이 앱 v3.6.42) ═══════════════════════════
   아이가 타일을 누르면 pointRequests 에 status:'ok' · auto:true · award:pts 로 바로 들어오고
   포인트는 아이 앱 addPoints(+pts) 로 이미 들어가 있습니다(엄마 승인 대기 없음).
   · 취소한 auto 완료 → qReqCanceled 로 숨김(포인트도 아이가 회수함)
   · 옛 pending 취소 뒤 엄마가 승인한 ok 는 그대로 보임(포인트가 들어왔으니) */
function qLifeHidden(r, set){
  if(!r) return true;
  if(!qReqCanceled(r, set)) return false;
  return !(r.status === 'ok' && !r.auto);
}
function qLifeDayOf(r){
  var d = String((r && r.lifeDate) || '').slice(0, 10);
  if(/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  return qIsoDay(r && r.at);
}
function qLifeAward(r){
  return Math.max(0, Math.round(Number(r && (r.award != null ? r.award : r.want)) || 0));
}
function qLifeLabel(r){
  var k = qLifeKind(r);
  return Q_LIFE_NAMES[k] || String((r && r.memo) || '생활 루틴');
}
/* 눌린 시각 — 아이 앱이 적어 준 ‘12/11 21:04’(lifeAt)를 먼저 쓰고, 없으면 at 에서 계산 */
function qLifeWhenText(r){
  var a = String((r && r.lifeAt) || '').trim();
  if(a) return a;
  return qWhen(r && r.at);
}
function qHHMM(s){
  var a = qWhen(s).split(' ');
  return a.length > 1 ? a[1] : '';
}
/* 같은 생활 타일을 여러 번 누른 것은 한 묶음으로 보여 준다(✅ 모두 확인 한 번)
   #188 — 🍚 밥은 누를 때마다 고른 포인트가 달라(50·100·150) 1건씩 따로 보여 준다 */
function qLifeGroups(list){
  var map = {}, out = [];
  (list || []).forEach(function(r){
    var k = qLifeKind(r); if(!k) return;
    if(!map[k] || k === 'meal'){ map[k] = {kind:k, items:[], pts:0}; out.push(map[k]); }
    map[k].items.push(r);
    map[k].pts += Math.max(0, Math.round(Number(r.want) || 0));
  });
  out.sort(function(a, b){ return Q_LIFE_ORDER.indexOf(a.kind) - Q_LIFE_ORDER.indexOf(b.kind); });
  out.forEach(function(g){
    g.items.sort(function(a, b){ return String(a.at || '').localeCompare(String(b.at || '')); });
  });
  return out;
}
function qSleepLog(){
  var g = (QST.state && QST.state.goal) || {};
  var a = Array.isArray(g.sleepLog) ? g.sleepLog : [];
  var out = [];
  var have = {};
  a.forEach(function(x){
    if(!x || !x.date) return;
    var d0 = String(x.date).slice(0, 10);
    have[d0] = 1;
    out.push({date:d0, time:String(x.time || '').slice(0, 5),
              pts:Math.max(0, Math.round(Number(x.pts) || 0))});
  });
  /* #190 — 아이 앱에서 바로 완료한 🌙 자러가요(status ok · life sleep)도 날짜별로 합칩니다.
     (sleepLog 에 같은 날짜가 없을 때만 · 취소한 완료는 뺌) */
  var set = qCancelSet();
  var reqs = Array.isArray(QST.state && QST.state.pointRequests) ? QST.state.pointRequests : [];
  reqs.forEach(function(r){
    if(!r || qLifeKind(r) !== 'sleep' || r.status !== 'ok' || qLifeHidden(r, set)) return;
    var d0 = qLifeDayOf(r);
    if(!d0 || have[d0]) return;
    have[d0] = 1;
    out.push({date:d0, time:String(r.lifeHM || qHHMM(r.at) || '').slice(0, 5), pts:qLifeAward(r)});
  });
  out.sort(function(a, b){ return String(b.date).localeCompare(String(a.date)); });
  return out;
}
function qSleepDayLabel(date){
  var ds = String(date || '').slice(0, 10);
  var w = '';
  try{
    var d = new Date(ds + 'T00:00:00+09:00');
    if(!isNaN(d.getTime())) w = ' (' + ['일','월','화','수','목','금','토'][d.getDay()] + ')';
  }catch(e){}
  return ds ? (Number(ds.slice(5, 7)) + '/' + Number(ds.slice(8, 10)) + w) : '';
}
function qSleepAdd(date, time, pts){
  var ds = String(date || '').slice(0, 10), hm = String(time || '').slice(0, 5);
  if(!ds || !hm) return Promise.resolve();
  var g = Object.assign({}, (QST.state && QST.state.goal) || {});
  var log = qSleepLog().filter(function(x){ return x.date !== ds; });
  log.push({date:ds, time:hm, pts:Math.max(0, Math.round(Number(pts) || 0))});
  log.sort(function(a, b){ return String(a.date).localeCompare(String(b.date)); });
  if(log.length > 400) log = log.slice(log.length - 400);
  g.sleepLog = log;
  return qApply('settings', {goal:g});
}

/* ══ #182 (2026-12-14) — 💬 오늘의 한 마디 고르기
   아이 앱은 50문장(5주제 × 10)을 매일 한 문장씩 저절로 돌려 보여 주고,
   엄마가 고른 문장이 있으면 그것을 먼저 보여 줍니다(raehyun-quest affirmMomPick → S.goal.affirm = {day, text}).
   다이어리는 quest_mom_apply('settings') 로 goal 을 통째로 보내므로 SQL 변경 없이 이 칸을 실어 보냅니다.
   날짜(day)가 오늘이 아니면 아이 앱은 다시 자동 순환으로 돌아갑니다. */
var Q_AFFIRM_THEMES = [
  ['💛 사랑', [
    '넌 언제나 사람들의 사랑을 받고 있어.',
    '잘할 때나 못할 때나 넌 늘 소중한 존재야.',
    '세상의 모든 예쁜 것들이 다 널 닮았어.',
    '네가 옆에 있으면 늘 마음이 행복해져.',
    '시작은 누구나 다 조금씩 서툴러.',
    '걱정 마, 너는 그냥 네가 되면 되는 거야.',
    '엄마가 이불처럼 따뜻하게 안아줄게.',
    '너무 애쓰지 않아도 넌 그대로 이미 멋져.',
    '네가 있어서 오늘도 정말 감사해.',
    '실수해도 괜찮아, 그게 배우는 과정이니까!']],
  ['💪 용기', [
    '자신을 움직일 수 있는 사람이 가장 강한 사람이야.',
    '내가 커지면 모든 문제가 작아지는 거야.',
    '눈물이 없는 눈에는 무지개가 뜨지 않아.',
    '의지를 가진 한 사람이 의지 없는 100명보다 강해.',
    '오직 너만 너를 바꿀 수 있어.',
    '어려운 문제 앞에서도 멈추지 않는 네가 대단해!',
    '두려워도 한 걸음만 내디뎌 보자.',
    '오늘의 작은 용기가 내일의 큰 힘이 돼.',
    '할 수 있다고 믿는 순간 이미 반은 해낸 거야.',
    '흔들려도 괜찮아, 뿌리가 튼튼한 나무처럼 다시 서면 돼.']],
  ['🌱 꾸준함', [
    '꾸준히 하면 결과는 부록처럼 따라오는 거야.',
    '잘하는 것보다 일단 시작하는 게 중요해.',
    '실천으로 보여주는 사람이 진짜 멋진 거야.',
    '내일보다는 오늘에 집중해서 살아 보자.',
    '매일 조금씩 쌓인 노력이 너를 빛나게 해.',
    '끝까지 해내는 힘은 아이만의 멋진 재능이야.',
    '어제보다 한 걸음만 더 나아가도 충분해.',
    '작은 약속을 지키는 사람이 큰 꿈도 이뤄.',
    '포기하지 않고 다시 도전하는 네 모습이 최고야!',
    '오늘 해낸 작은 일들이 쌓여 큰 보물이 될 거야.']],
  ['🌈 긍정', [
    '미워할 것보다는 사랑할 게 더 많아.',
    '사랑하면 세상이 더 밝아져.',
    '좋은 것을 보면 기분도 좋아져.',
    '자꾸 웃는 사람에게 웃을 일이 생기는 거야.',
    '오늘 하루도 즐거운 일이 꼭 기다리고 있을 거야.',
    '고맙다고 말하면 마음이 따뜻해져.',
    '웃는 얼굴이 너를 가장 빛나게 해.',
    '좋은 생각을 하면 좋은 일이 자석처럼 따라와.',
    '내일을 기대하는 마음으로 오늘을 즐기자!',
    '네가 웃으면 온 집안이 환해져.']],
  ['✨ 지혜', [
    '말은 우리를 원하는 곳으로 데려다줘.',
    '세 번 생각하고 따뜻하게 말해 보자.',
    '침묵보다 가치 있는 말을 하려고 노력하자.',
    '아는 만큼 보이고, 배울수록 세상이 넓어져.',
    '남 탓 대신 내가 할 수 있는 걸 찾아보자.',
    '친구의 좋은 점을 먼저 찾아보는 멋진 눈을 가지자.',
    '기다릴 줄 아는 사람이 진짜 멋진 승자야.',
    '승부보다 중요한 건 오늘도 최선을 다한 내 마음이야.',
    '스스로에게 부끄럽지 않은 오늘을 만들자.',
    '오늘도 아이만의 멋진 하루를 응원해!']]
];
/* 아이 앱과 같은 고정 씨앗 셔플 — 주제가 바뀌어 나오는 고정 순서(50문장) */
function qAffirmBuildOrder(){
  var out = [], seed = 20261212, lastTheme = -1;
  function rnd(){ seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
  for(var r = 0; r < 10; r++){
    var idx = [0, 1, 2, 3, 4], tries = 0;
    do{
      for(var i = idx.length - 1; i > 0; i--){ var j = Math.floor(rnd() * (i + 1)); var t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
      tries++;
    }while(tries < 40 && idx[0] === lastTheme);
    for(var k = 0; k < idx.length; k++) out.push(Q_AFFIRM_THEMES[idx[k]][1][r]);
    lastTheme = idx[idx.length - 1];
  }
  return out;
}
var Q_AFFIRM_ORDER = qAffirmBuildOrder();
function qAffirmDayNo(day){
  var p = String(day || '').split('-');
  if(p.length !== 3) return 0;
  return Math.floor(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) / 86400000);
}
function qAffirmAuto(){
  /* #197 — 새벽 2시 자동 리셋 삭제: 문장은 날짜가 아니라 엄마 🔄 완료 리셋 횟수(goal.manualResetSeq)로 회전한다(아이 앱과 같은 식) */
  var d = qAffirmDayNo('2026-12-19') + qManualResetSeq();
  return Q_AFFIRM_ORDER[((d % 50) + 50) % 50];
}
function qAffirmPicked(){   /* 엄마가 고른 오늘 문장(있으면) */
  var g = (QST.state && QST.state.goal) || {};
  var a = g.affirm;
  if(!a || !String(a.text || '').trim()) return '';
  if(String(a.day || '').slice(0, 10) !== qIsoDay(Date.now())) return '';
  return String(a.text).trim();
}
function qAffirmPickHTML(){
  var th = Math.max(0, Math.min(Q_AFFIRM_THEMES.length - 1, Number(QST.affTheme) || 0));
  var pick = String(QST.affPick || '');
  var sent = qAffirmPicked();
  var now = sent || qAffirmAuto();
  var h = '<div class="qsub">아이 홈 카드에 뜰 문장이에요. 고른 문장은 서버로 가서 아이 앱에 바로 떠요.</div>'
    + '<div class="qaf-now">' + (sent ? '📤 오늘 보낸 문장: ' : '🔄 지금은 자동 순환(오늘 문장): ') + '<b>“' + esc(now) + '”</b></div>'
    + '<div class="qaf-themes">' + Q_AFFIRM_THEMES.map(function(t, i){
        return '<button type="button" class="qaf-chip' + (i === th ? ' on' : '') + '" data-qact="aff-theme" data-i="' + i + '"'
          + ' aria-pressed="' + (i === th ? 'true' : 'false') + '">' + t[0] + '</button>';
      }).join('') + '</div>'
    + '<div class="qaf-list">' + Q_AFFIRM_THEMES[th][1].map(function(tx){
        return '<button type="button" class="qaf-item' + (tx === pick ? ' on' : '') + '" data-qact="aff-pick" data-tx="' + esc(tx) + '"'
          + (tx === pick ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>' + esc(tx) + '</button>';
      }).join('') + '</div>'
    + '<div class="qrow" style="margin-top:7px">'
    +   '<button class="qbtn pri" data-qact="aff-send">' + (pick ? '오늘 문장으로 보내기' : '문장을 골라 주세요') + '</button>'
    +   (sent || pick ? '<button class="qbtn" data-qact="aff-clear">' + (sent ? '자동 순환으로' : '고른 것 지우기') + '</button>' : '')
    + '</div>';
  return h;
}

function renderQuest(){
  syncQuestBadge();
  /* #181 다시 그리면 동그라미가 새로 생기니 열려 있던 색 팝오버는 닫는다(죽은 버튼에 매달리지 않게) */
  if(qColPopEl) qColPopClose();

  var el = $('qBody');
  if(!el) return;
  /* #158 25초 새로고침이 와도 적던 글자를 지우지 않는다 —
     #view-quest 안의 모든 input[id]·textarea[id]·select[id] 값을 담아 두었다가 그대로 되돌린다.
     저장·추가·초기화처럼 일부러 비우는 동작은 QST.noKeep 로 표시해 되살리지 않는다. */
  var qKeepIn = {}, qKeepFocus = null, qKeepSel = null;
  if(QST.noKeep){ QST.noKeep = false; }
  else{
    var qBox = $('view-quest') || el;
    var qAe = document.activeElement;
    [].slice.call(qBox.querySelectorAll('input[id],textarea[id],select[id]')).forEach(function(f){
      var ty = String(f.type || '').toLowerCase();
      if(ty === 'checkbox' || ty === 'radio' || ty === 'file' || ty === 'submit' || ty === 'button') return;
      if(f.value) qKeepIn[f.id] = f.value;
      if(f === qAe){
        qKeepFocus = f.id;
        try{ qKeepSel = [f.selectionStart, f.selectionEnd]; }catch(e){ qKeepSel = null; }
      }
    });
  }
  /* #193 비로그인 — 로그인 전에는 퀘스트 데이터를 절대 보여 주지 않는다.
     저장된 세션이 아직 안 읽힌 첫 화면(부트)이면 메모리만 비우고, 정말 비로그인이면 로컬 캐시도 함께 지운다. */
  if(!CLOUD.session){
    var qSavedSess = false; try{ qSavedSess = !!sbLoadSession(); }catch(e){}
    if(qSavedSess) qResetMem(); else qClearCache();
    el.innerHTML = '<div class="qcard qloginneed"><div class="qtitle">☁️ 로그인하면 퀘스트를 불러올 수 있어요</div>'
      + '<div class="qsub">로그인하면 오늘의 미션과 포인트, 단어장을 여기서 볼 수 있어요.</div>'
      + '<div class="qrow" style="margin-top:8px"><button type="button" class="qbtn pri" data-qact="login">로그인하기</button></div></div>';
    qDrawnSig = qSig(null, 'login');
    return;
  }
  var st = QST.state;
  if(!st){
    el.innerHTML = '<div class="qcard"><div class="qtitle">👾 퀘스트</div>'
      + '<div class="qsub">' + (QST.busy ? '불러오는 중…' : '아이 폰의 퀘스트와 실시간으로 이어져요') + '</div>'
      + (QST.err ? '<div class="qerr">' + esc(QST.err) + '</div>' : '')
      + '<div class="qrow" style="margin-top:8px"><button class="qbtn pri" data-qact="refresh">' + (QST.err ? '다시 불러오기' : '불러오기') + '</button></div></div>';
    qDrawnSig = qSig(QST.state, QST.err);
    return;
  }

  var goal = st.goal || {};
  var gtitle = qGoalTitleText(goal.title);
  var target = Number(goal.target) || 300;
  var pts = Number(st.points) || 0;
  var left = Math.max(0, target - pts);
  var pct = target > 0 ? Math.min(100, Math.round(pts / target * 1000) / 10) : 0;
  var today = qIsoDay(Date.now());
  var hist = Array.isArray(st.history) ? st.history : [];
  var reqs = (Array.isArray(st.pointRequests) ? st.pointRequests : []).slice().sort(function(a,b){ return String(b.at||'').localeCompare(String(a.at||'')); });
  /* #182 — 아이가 길게 눌러 취소한 생활 신청은 확인 대기에서 뺍니다(qCancelSet = 서버 reqCancel + hanjaRound.rc) */
  var cancelSet = qCancelSet(st);
  var pendAll = qReqWait(reqs.filter(function(r){ return r.status === 'pending'; }), cancelSet);
  var pendLife = pendAll.filter(function(r){ return !!qLifeKind(r); });
  var pend = pendAll.filter(function(r){ return !qLifeKind(r); });
  var decided = reqs.filter(function(r){ return r.status !== 'pending'; });
  var words = Array.isArray(st.words) ? st.words : [];
  var missions = Array.isArray(st.missions) ? st.missions : [];
  /* #190 — 오늘 완료한 것(생활 루틴 + 미션) — 엄마가 보고 바로 ↩ 취소할 수 있게 ✅ 카드에 보여 줍니다.
     · 생활 루틴: 아이가 바로 완료한 것(status ok · auto)을 포함해 오늘(status ok · 취소 안 한 것)
     · 미션: clearedAt 이 오늘인 미션(아이 즉시 완료 · 엄마 확인 모두) */
  var todayLifeDone = reqs.filter(function(r){
    return r && r.status === 'ok' && qLifeKind(r) && !qLifeHidden(r, cancelSet) && qLifeDayOf(r) === today
      && qAfterManualReset(r.at || r.ts);   /* #197 — 🔄 완료 리셋 이후 완료한 생활 루틴만 */
  }).sort(function(a, b){ return String(b.at || '').localeCompare(String(a.at || '')); });
  /* #191 — ✅ 오늘 완료 카드는 생활 루틴만 보여 줍니다. 미션 완료 취소는 📋 오늘의 미션에서 초록 체크를 풀고 저장 */
  var appeals = (Array.isArray(st.appeals) ? st.appeals : []).slice().sort(function(a,b){ return (b.at||0)-(a.at||0); });
  var pendAppeals = appeals.filter(function(a){ return a.status === 'pending'; });

  var wp = words.filter(function(w){ return w.book === 'pathways'; });
  var rpw = words.filter(function(w){ return w.book !== 'pathways'; });
  /* #165 오늘 한 활동을 기록(history)과 단어의 오늘 마지막 활동으로 함께 센다 —
     전에는 UTC 문자열을 그대로 잘라 밤 시간대가 하루 밀렸고, 이미 한 단어의 반복 연습은
     빠져 오늘 한 일이 0 으로 보였다. */
  var qStat = qTodayStats();
  /* #177 (2026-12-12 류류님) — '오늘 몇 개 했나'는 중복 포함 총 횟수로 (10단어 13회 → 13) */
  var todayPath = Math.max(qStat.path.n, qStat.path.reps);
  var todayRp = Math.max(qStat.rp.n, qStat.rp.reps);
  /* #194 (#69531·#69542·#69562) 📊 오늘 4칸 — 영어(Pathways + Reading 합산) · 한자 맞힘 · 타자 · 미션 완료 */
  var todayEng = todayPath + todayRp;
  var todayTyping = qTodayTyping(today);
  /* #159 미션은 엄마가 확인하면 오늘 클리어(회색)로 남으므로, 오늘 완료 수는 📜 내역의 미션 줄로 센다
     #160 이름을 바꾼 뒤에도 옛 '✉️ 비밀미션' 기록과 새 '📋 오늘의 미션' 기록을 함께 센다 */
  var todayMisOk = hist.filter(function(x){ return qIsoDay(x.at) === today && qAfterCutoff(x.at, today) && qIsMisLabel(x.label); }).length;   /* #194 */
  var misPend = missions.filter(qMisPend);
  var misDone = missions.filter(function(m){ return !!m.clearedAt && !qMisPend(m); });
  /* #165 방금(이번에) 확인한 미션 — 잘못 눌렀을 때 미션을 펼치지 않아도 💌 편지함에서 바로 ↩️ */
  var justPaid = (QST.justPaid || []).map(function(id){
    var found = null;
    missions.forEach(function(m){ if(!found && String((m && m.id) || '') === String(id)) found = m; });
    return found;
  }).filter(function(m){ return !!(m && m.clearedAt); }).slice(0, 3);
  var misDrafts = Array.isArray(QST.draftMissions) ? QST.draftMissions : [];   /* #161 저장 전 초안 */
  var misTotal = missions.length + misDrafts.length;
  var misUnCount = qMisUnCount();   /* #191 저장 전 완료 해제 예정 미션 수 */
  var misUnPts = misUnCount ? qMisUnPts() : 0;   /* 오늘 완료한 미션 몫만 */
  var misUnOld = misUnCount ? qMisUnOldCount() : 0;   /* 어제 이전 완료 — 포인트는 그대로 */
  var misDirty = misDrafts.length > 0 || !!QST.misDirty || misUnCount > 0;   /* #161 저장 안 된 변경이 있으면 ‘저장 *’ */
  var todayEarn = qTodayEarn(today);   /* #179 — 포인트 카드도 📤 와 같은 함수를 쓴다 */
  /* #194 🔄 오늘 기록 리셋이 오늘(02:00 KST 이후)에 눌린 상태면 안내를 띄운다 */
  var rstActive = qTodayResetActive(today);
  var rstHM = rstActive ? qTodayResetHM(today) : '';

  var h = '';

  /* ── 포인트 ── (카드를 누르면 💬 엄마의 한마디 · 🎯 목표 설정이 이 안에서 펼쳐진다 · 기본 접힘) ── */
  var goalMore = !!QST.open.goalMore;
  var goalMoreAttr = ' data-qact="toggle" data-k="goalMore" aria-expanded="' + (goalMore ? 'true' : 'false') + '" aria-controls="qGoalMore"';
  h += '<div class="qcard qgoalcard">'
    + '<div class="qtop"><button type="button" class="qgoalhead"' + goalMoreAttr + ' title="한마디 · 목표 설정 ' + (goalMore ? '접기' : '열기') + '">'
    +   '<span class="qtitle">' + esc(gtitle) + '</span>'
    +   '<span class="qsub">목표 ' + qNum(target) + 'P · ' + (left > 0 ? '남은 ' + qNum(left) + 'P' : '목표 달성! 🎉') + '</span>'
    + '</button>'
    + '<div class="qpts">' + qNum(pts) + '<small>P</small></div></div>'
    + '<div class="qbar"><i style="width:' + pct + '%"></i></div>'
    + '<div class="qrow"><span class="qchip">' + pct + '%</span><span class="qchip ok">오늘 +' + qNum(todayEarn) + 'P</span>'
    + '<span style="flex:1"></span><span class="qsub" id="qSyncAt">' + (qSaving() ? '⏳ 저장 중…' : (QST.at ? '☁️ ' + qWhen(QST.at) : '')) + '</span>'
    + '<button type="button" class="qgm"' + goalMoreAttr + '>⚙️ 한마디 · 목표 ' + (goalMore ? '▴' : '▾') + '</button>'
    + '<button class="qbtn sm" data-qact="refresh" aria-label="새로고침">↻</button></div>'
    + (QST.err ? '<div class="qerr">' + esc(QST.err) + '</div>' : '')
    + (goalMore
        ? '<div class="qgm-body" id="qGoalMore">'
          + '<div class="qgm-sec"><div class="qgm-lbl">💬 엄마의 한마디</div>'
          +   '<div class="qsub">아이 홈 화면 흰 칸에 그대로 보여요. 비우면 칸이 사라져요.</div>'
          +   '<textarea class="qin" id="qnote" rows="2" maxlength="70" placeholder="오늘도 끝까지 해내는 멋진 아이!" style="margin-top:8px">' + esc(st.momNote||'') + '</textarea>'
          +   '<div class="qrow" style="margin-top:6px"><button class="qbtn pri" data-qact="note-save">저장</button>'
          +   '<button class="qbtn" data-qact="note-clear">비우기</button></div></div>'
          + '<div class="qgm-sec"><div class="qgm-lbl">🎯 목표 · 단어 포인트</div>'
          +   '<div class="qrow" style="margin-top:8px"><span class="qsub">목표 이름</span><input class="qin" id="qgt" maxlength="20" value="' + esc(gtitle) + '" style="flex:1;min-width:120px"></div>'
          +   '<div class="qrow" style="margin-top:6px"><span class="qsub">목표</span><input class="qin qnum" id="qgoal" type="number" min="10" max="10000000" step="1000" value="' + target + '"><span class="qsub">P</span>'
          +   '<span class="qsub" style="margin-left:8px">단어 1개</span><input class="qin qnum" id="qwp" type="number" min="1" max="100" step="1" value="' + (Number(st.wordPts)||10) + '"><span class="qsub">P</span></div>'
          +   '<div class="qrow" style="margin-top:6px"><button class="qbtn pri" data-qact="settings-save">저장</button></div>'
          +   '<div class="qhint">말하기 통과 · 쓰기 정답 모두 이 포인트(힌트를 쓰면 절반)예요.</div></div>'
          + '<div class="qgm-sec"><div class="qgm-lbl">💬 오늘의 한 마디</div>'
          +   qAffirmPickHTML()
          + '</div>'
          + '</div>'
        : '')
    + '</div>';

  /* ── 오늘 ── (#165 칸을 누르면 그 영역의 오늘 활동을 상세 시트로 펼친다) */
  h += '<div class="qcard qstatcard"><div class="qtitle">📊 오늘</div>'
    + '<div class="qstat">'
    + '<button type="button" class="qstatbtn' + (todayEng ? '' : ' is-zero') + '" data-qact="stat" data-k="eng" title="Pathways ' + todayPath + '개 · Reading ' + todayRp + '개" aria-label="영어 오늘 활동 자세히 — Pathways ' + todayPath + ' · Reading ' + todayRp + '"><b>' + qNum(todayEng) + '</b><span>영어</span>'
    + (todayEng ? '<em class="qstat-brk">P ' + qNum(todayPath) + ' · R ' + qNum(todayRp) + '</em>' : '') + '</button>'
    + '<button type="button" class="qstatbtn' + (qStat.hanja.ok ? '' : ' is-zero') + '" data-qact="stat" data-k="hanja" aria-label="한자 맞힘 자세히"><b>' + qNum(qStat.hanja.ok) + '</b><span>한자 맞힘</span></button>'
    + '<button type="button" class="qstatbtn' + (todayTyping.n ? '' : ' is-zero') + '" data-qact="stat" data-k="typing" title="한국어 ' + todayTyping.ko + '단어 · 영어 ' + todayTyping.en + '단어" aria-label="타자 연습 오늘 활동 자세히 — 한국어 ' + todayTyping.ko + ' · 영어 ' + todayTyping.en + '"><b>' + qNum(todayTyping.n) + '</b><span>타자</span>'
    + (todayTyping.n ? '<em class="qstat-brk">🇰🇷 ' + todayTyping.ko + ' · 🇺🇸 ' + todayTyping.en + '</em>' : '') + '</button>'
    + '<button type="button" class="qstatbtn' + (todayMisOk ? '' : ' is-zero') + '" data-qact="stat" data-k="mis" aria-label="미션 완료 자세히"><b>' + todayMisOk + '</b><span>미션 완료</span></button>'
    + '</div>'
    + (rstActive ? '<div class="qresetnote" id="qResetNote">🕒 ' + esc(rstHM) + ' 이후 기록만 집계 중</div>' : '')
    + '<div class="qhint2">칸을 누르면 오늘 어떤 단어·한자·타자 연습·미션을 했는지 자세히 보여 줘요</div>'
    /* #162 오늘 완료한 미션·학습 요약을 📝 기록(오늘)로 옮기는 버튼 — 누르면 확인·수정 시트가 먼저 뜨다 */
    /* #194 🔄 오늘 기록 리셋 — 지갑·포인트 내역·오늘 완료는 그대로 두고 지금 시각 이후 기록만 ‘오늘’로 센다 */
    + '<div class="qrow" style="margin-top:9px"><button class="qbtn pri" data-qact="mis-to-diary" title="오늘 완료한 미션과 Pathways·Reading·한자 요약을 📝 기록 오늘 날짜에 넣어요">📤 오늘 기록으로 보내기</button>'
    + '<button type="button" class="qbtn qresetbtn" data-qact="today-reset" title="지금 시각 이후에 새로 쌓이는 기록만 오늘로 세요 — 지갑 포인트·포인트 내역·오늘 완료는 그대로">🔄 오늘 기록 리셋</button></div>'
    + '<div class="qhint2">누르면 넣을 항목과 영역을 먼저 보여 줘요 · 두 번 보내도 겹치지 않아요</div>'
    + '</div>';

  /* ── 💌 편지함 (#161 이름 변경 — 전 ‘포인트 신청’ / #159 확인 대기 미션도 이 카드에서 함께 처리한다) */
  var waitN = pend.length + pendLife.length + misPend.length;
  h += '<div class="qcard qreqcard' + (waitN ? ' waiting' : ' compact') + '"><div class="qtop"><div class="qtitle">💌 편지함'
    + (waitN ? '<span class="qnew">' + questBadgeText(waitN) + '</span>' : '') + '</div>'
    + '<span class="qchip' + (waitN ? ' wait' : '') + '">대기 ' + waitN + '</span></div>';
  if(!reqs.length && !misPend.length){
    h += '<div class="qsub" style="margin-top:6px">아직 편지가 없어요. 아이가 보내면 여기 바로 떠요.</div>';  }else{
    if(waitN){
    h += '<div class="qlist">';
    misPend.forEach(function(m){
      var mp = Math.round(Number(m.pts)||0);
      h += '<div class="qitem qmis-wait">'
        + '<div class="qrow" style="justify-content:space-between"><span class="qmeta">📋 오늘의 미션</span><span class="qchip wait">⏳ 확인 대기</span></div>'
        + '<div class="qmemo">' + esc(m.title||'미션') + '</div>'
        + '<div class="qrow" style="margin-top:6px">'
        +   '<button class="qbtn pri" data-qact="mis-ok" data-id="' + esc(m.id||'') + '">✅ 확인 · +' + qNum(mp) + 'P 주기</button>'
        +   '<button class="qbtn sm qskip" data-qact="mis-no" data-id="' + esc(m.id||'') + '" aria-label="다시 하기로 보내기" title="다시 하기로 보내기">↩</button>'
        + '</div></div>';
    });
    /* #175 🌿 매일 생활 루틴 · 🌙 자러가요 — 누른 시각을 또렷하게 보여 주고 한 번에 확인
       #176 — 설명줄은 빼고 시각만. 묶인 건은 시각 줄마다 작은 ✕ 로 그 1건만 넘길 수 있다. */
    qLifeGroups(pendLife).forEach(function(g){
      var isSleep = g.kind === 'sleep';
      var multi = g.items.length > 1;
      /* #188 🍚 밥 — 아이가 고른 점수가 기본 선택된 50 / 100 / 150P 칩. 탭해 바꾸고 ✅ 누르면 그 점수로 지급.
         (다른 생활 루틴은 50P 고정 그대로 — 이 가지는 밥 한 건일 때만) */
      if(g.kind === 'meal' && g.items.length === 1){
        var mr = g.items[0];
        var mw = Math.round(Number(mr.want) || 0);
        if(Q_MEAL_PTS.indexOf(mw) < 0) mw = 100;
        /* #188 엄마가 고른 칩은 다시 그려도 유지(동기화 폴링이 화면을 다시 그려도 선택이 풀리지 않는다) */
        var mPick = Math.round(Number((QST.mealPick || {})[mr.id]) || 0);
        if(Q_MEAL_PTS.indexOf(mPick) >= 0) mw = mPick;
        var mwhen = String(mr.lifeAt || '').trim() || qLifeWhenText(mr);
        h += '<div class="qitem qlife-wait qmeal-wait" data-meal="' + esc(mr.id) + '">'
          + '<div class="qrow" style="justify-content:space-between"><span class="qmeta">🌿 매일 생활 루틴</span><span class="qchip wait">⏳ 확인 대기</span></div>'
          + '<div class="qmemo">🍚 밥 · 아이가 고른 ' + qNum(mw) + 'P</div>'
          + '<div class="qlife-times"><div class="qlife-line"><span>🕒 ' + esc(mwhen) + '</span></div></div>'
          + '<div class="qrow qmeal-chips" role="group" aria-label="밥 포인트 고르기">'
          + Q_MEAL_PTS.map(function(p){
              return '<button type="button" class="qbtn sm qmeal-chip' + (p === mw ? ' on' : '') + '"'
                + ' data-qact="meal-pick" data-id="' + esc(mr.id) + '" data-pts="' + p + '"'
                + ' aria-pressed="' + (p === mw ? 'true' : 'false') + '">' + p + 'P</button>';
            }).join('')
          + '</div>'
          + '<div class="qrow" style="margin-top:6px">'
          +   '<button class="qbtn pri qmeal-ok" data-qact="meal-ok" data-id="' + esc(mr.id) + '" data-pts="' + mw + '">✅ 확인 · +' + qNum(mw) + 'P</button>'
          +   '<button class="qbtn sm qskip" data-qact="life-skip" data-id="' + esc(mr.id) + '" aria-label="이 밥 1건 넘기기" title="이 1건만 넘기기">↩</button>'
          + '</div></div>';
        return;
      }
      var lines = g.items.map(function(r){
        var when = String(r.lifeAt || '').trim() || qLifeWhenText(r);
        return '<div class="qlife-line"><span>🕒 ' + esc(when) + '</span>'
          + (multi ? '<button type="button" class="x" data-qact="life-skip" data-id="' + esc(r.id) + '" data-life="' + esc(g.kind) + '"'
              + ' aria-label="' + esc(when + ' ' + qLifeLabel(r) + ' 1건 넘기기') + '" title="이 1건만 넘기기">✕</button>' : '')
          + '</div>';
      }).join('');
      h += '<div class="qitem qlife-wait">'
        + '<div class="qrow" style="justify-content:space-between"><span class="qmeta">' + (isSleep ? '🌙 자러가요' : '🌿 매일 생활 루틴') + '</span><span class="qchip wait">⏳ 확인 대기</span></div>'
        + '<div class="qmemo">' + (isSleep
            ? (g.pts > 0 ? '+' + qNum(g.pts) + 'P' : '포인트 없음')
            : esc(qLifeLabel(g.items[0])) + (g.items.length > 1 ? ' · ' + g.items.length + '번' : '') + ' · ' + (g.pts > 0 ? '+' + qNum(g.pts) + 'P' : '포인트 없음')) + '</div>'
        + '<div class="qlife-times">' + lines + '</div>'
        + '<div class="qrow" style="margin-top:6px">'
        +   '<button class="qbtn pri" data-qact="life-ok" data-life="' + esc(g.kind) + '">✅ ' + (g.items.length > 1 ? '모두 확인' : '확인') + ' · ' + (g.pts > 0 ? '+' + qNum(g.pts) + 'P' : '기록만') + '</button>'
        +   '<button class="qbtn sm qskip" data-qact="life-no" data-life="' + esc(g.kind) + '" aria-label="넘기기" title="넘기기">↩</button>'
        + '</div></div>';
    });
    pend.forEach(function(r){
      var rw = Math.round(Number(r.want) || 0);
      h += '<div class="qitem">'
        + '<div class="qrow" style="justify-content:space-between"><span class="qmeta">' + qWhen(r.at) + '</span><span class="qchip wait">⏳ 대기</span></div>'
        + '<div class="qmemo">' + esc(r.memo||'') + (rw ? ' · ' + qNum(rw) + 'P' : '') + '</div>'
        + '<input class="qin" id="qsay-' + esc(r.id) + '" maxlength="40" placeholder="한마디 (선택)" style="margin-top:6px">'
        + '<div class="qrow" style="margin-top:6px">'
        +   [10,20,30].map(function(p){ return '<button class="qbtn sm pri" data-qact="req-ok" data-id="' + esc(r.id) + '" data-pts="' + p + '">+' + p + 'P</button>'; }).join('')
        +   '<input class="qin qnum" id="qreqp-' + esc(r.id) + '" type="number" min="1" max="999" step="10" value="' + (Number(r.want)||20) + '">'
        +   '<button class="qbtn sm pri" data-qact="req-custom" data-id="' + esc(r.id) + '">직접</button>'
        +   '<button class="qbtn sm qskip" data-qact="req-no" data-id="' + esc(r.id) + '" aria-label="거절" title="거절">↩</button>'
        + '</div></div>';
    });
    h += '</div>';
    }else{
      h += '<div class="qsub" id="qReqNone" style="margin-top:6px">대기 중인 편지가 없어요</div>';
    }
    /* #161 처리한 지난 편지는 여기서 접어 보여 주지 않는다(사용자 요청) — 아래 📜 포인트 내역에서 보인다 */
  }
  /* #165 방금 확인한 미션 — 잘못 눌렀을 때 여기서 바로 ↩️ 확인 취소 */
  if(justPaid.length){
    h += '<div class="qlist" style="margin-top:7px">' + justPaid.map(function(m){
      var info = qMisPaidInfo(m);
      return '<div class="qitem qmis-recent">'
        + '<div class="qrow" style="justify-content:space-between"><span class="qmeta">📋 오늘의 미션</span><span class="qchip ok">✅ 확인함</span></div>'
        + '<div class="qmemo">' + esc(m.title||'미션') + '</div>'
        + '<div class="qmeta">잘못 찍었으면 아래 버튼으로 미션을 되돌리고 +' + qNum(info.pts) + 'P도 뺄 수 있어요</div>'
        + '<div class="qrow" style="margin-top:6px"><button class="qbtn sm undo" data-qact="mis-undo" data-id="' + esc(m.id||'') + '">↩️ 확인 취소</button></div>'
        + '</div>';
    }).join('') + '</div>';
  }
  h += '</div>';

  /* ── 포인트 주기 ── (기본 접힘 · 안에 ⭐ 즐겨찾기) */
  var awardOpen = !!QST.open.award;
  h += '<div class="qcard"><button type="button" class="qfold" data-qact="toggle" data-k="award" aria-expanded="' + (awardOpen ? 'true' : 'false') + '" aria-controls="qAwardBody"><span>💸 포인트 주기</span><span>' + (awardOpen ? '▴' : '▾') + '</span></button>';
  if(awardOpen){
    h += '<div id="qAwardBody">'
      + qFavHTML()
      + '<div class="qrow" style="margin-top:8px">'
      + [5,10,20,30,50,100].map(function(p){ return '<button class="qbtn sm" data-qact="fill" data-v="' + p + '">' + p + 'P</button>'; }).join('')
      + '</div>'
      + '<div class="qrow" style="margin-top:6px"><input class="qin qnum" id="qawardP" type="number" step="5" placeholder="P" aria-label="포인트 — 차감은 -300 처럼 마이너스로">'
      + '<button type="button" class="qbtn sm" data-qact="award-sign" aria-label="마이너스로 바꾸기" title="누르면 마이너스로 바뀌어요 (차감)">±</button>'
      + '<input class="qin" id="qawardWhy" maxlength="30" placeholder="이유 (예: 방 정리)" style="flex:1;min-width:96px"></div>'
      + '<div class="qrow" style="margin-top:6px"><button class="qbtn" data-qact="award-reset" aria-label="포인트와 이유 칸 비우기">↩️ 초기화</button>'
      + '<span style="flex:1"></span>'
      + '<button class="qbtn pri" data-qact="award" data-sign="1" title="적은 포인트를 보내요 — 마이너스면 차감">보내기</button></div>'
      + '</div>';
  }
  h += '</div>';

  /* ── ✅ 오늘 완료 (#190 · #191 · #192) — 오늘 완료한 생활 루틴을 보고 바로 ↩ 취소(완료 해제 + 포인트 회수)
     #191 — 다른 카드와 같은 qfold 로 접기/펼치기(기본 접힘) · 헤더에 개수 배지 유지
     #191 — 미션 목록은 뺐다(미션 완료 취소는 📋 오늘의 미션에서 초록 체크를 풀고 저장으로 일원화)
     #192 (#68906) — 카드 순서: ✅ 오늘 완료 → 📋 오늘의 미션 → 📦 미션 임시보관함 ── */
  var doneOpen = !!QST.open.done;
  var todayDoneN = todayLifeDone.length;
  h += '<div class="qcard qdonecard"><button type="button" class="qfold" data-qact="toggle" data-k="done" aria-expanded="' + (doneOpen ? 'true' : 'false') + '" aria-controls="qDoneBody">'
    + '<span class="qdone-hd"><span class="qtitle">✅ 오늘 완료</span>'
    + (todayDoneN ? '<span class="qchip ok">' + todayDoneN + '개</span>' : '') + '</span>'
    + '<span>' + (doneOpen ? '▴' : '▾') + '</span></button>';
  if(doneOpen){
    h += '<div id="qDoneBody">';
  if(!todayDoneN){
    h += '<div class="qsub" style="margin-top:6px">오늘 완료한 생활 루틴이 아직 없어요.</div>';
  }else{
    if(todayLifeDone.length){
      h += '<div class="qdone-sec">🌿 생활 루틴 <span class="qmeta">' + todayLifeDone.length + '개</span></div><div class="qlist">';
      h += todayLifeDone.map(function(r){
        var lab = qLifeLabel(r);
        var when = String(r.lifeAt || '').trim() || qLifeWhenText(r);
        var p = qLifeAward(r);
        return '<div class="qdone-row" data-donelife="' + esc(r.id || '') + '">'
          + '<span class="dn">' + esc(lab) + '</span>'
          + '<span class="dw">🕒 ' + esc(when) + '</span>'
          + '<span class="qchip' + (p > 0 ? ' ok' : '') + '">' + (p > 0 ? '+' + qNum(p) + 'P' : '포인트 없음') + '</span>'
          + '<button type="button" class="qbtn sm undo" data-qact="life-undo" data-id="' + esc(r.id || '') + '"'
          + ' aria-label="' + esc(lab + ' 완료 취소 — +' + qNum(p) + 'P 회수') + '" title="완료를 풀고 지급한 포인트를 돌려받아요">↩ 취소</button>'
          + '</div>';
      }).join('');
      h += '</div>';
    }
    h += '<div class="qhint">잘못 완료됐다 싶으면 ↩ 취소 — 완료를 풀고 지급한 포인트도 함께 돌려받아요 (아이 앱도 함께)</div>';
  }
    h += '</div>';
  }
  h += '</div>';



  /* ── 📋 오늘의 미션 ── (#160 이름 변경·최대 10개 / #159 엄마 최종 승인 — 대기 중이면 접힌 채로도 눈에 띄게) */
  var misEmpty = misTotal === 0;
  h += '<div class="qcard qmiscard"><button class="qfold" data-qact="toggle" data-k="mis" aria-expanded="' + (QST.open.mis ? 'true' : 'false') + '"><span>📋 오늘의 미션 (' + misTotal + '개)'
    + (misPend.length ? '<span class="qnew" style="margin-left:5px">' + questBadgeText(misPend.length) + '</span>' : '')
    + '</span><span>' + (QST.open.mis ? '▴' : '▾') + '</span></button>'
    /* #175+ 오늘 날짜 — 접혀 있어도 ‘12월 11일 금요일’ 이 보이게 */
    + '<div class="qmis-date">📅 ' + qTodayLabel() + '</div>';
  if(misPend.length && !QST.open.mis){
    /* 접혀 있어도 대기 중인 미션은 바로 보이게 — 처리는 위 💌 편지함 카드에서 */
    h += '<div class="qmis-alert">⏳ 확인 대기 ' + misPend.length + '개 — 위 <b>💌 편지함</b>에서 ✅ 확인할 수 있어요</div>';
  }
  if(!QST.open.mis && misTotal){
    /* #176 — 접힘 상태에서는 제목과 날짜만 (미리보기 칩 삭제) */
  }
  if(misEmpty && !QST.open.mis){
    /* 미션이 하나도 없으면 접힌 채로도 바로 넣을 수 있게 (아이 앱도 0개로 똑같이 보여요) */
    h += '<div class="qrow" style="margin-top:8px">'
      + '<button class="qbtn pri" data-qact="mis-add">＋ 미션</button>'
      + '<span class="qsub">펼쳐서 이름·포인트를 적고 저장해요</span></div>';
  }else if(misEmpty){
    h += '<div class="qsub" style="margin-top:6px">아직 미션이 없어요. 아이 앱에도 미션이 하나도 안 보여요.</div>'
      + '<div class="qrow" style="margin-top:8px">'
      + '<button class="qbtn pri" data-qact="mis-add">＋ 미션</button></div>'
      + '<div class="qhint">‘＋ 미션’을 누르면 새 줄이 생겨요. 이름과 포인트를 적고 저장하세요.</div>';
  }else if(QST.open.mis){
    /* #161 아이가 완료를 누른 미션(⏳ 확인 대기 · ✅ 클리어)은 줄 전체를 회색으로 낮춘다
       #165 줄마다 ↑/↓ 로 순서를 바꾸고(저장을 눌러야 서버·아이 앱에 반영), 잘못 확인한 미션은 ↩️ 확인 취소 */
    /* #166 미션 1개 = 한 줄 — 왼쪽 체크박스로 완료·확인·취소, ⠿ 를 길게 눌러 순서 바꾸기.
       체크박스: 빈 칸 = 아직 · ⏳ = 아이 확인 대기(누르면 승인) · 초록 ✓ = 클리어(다시 누르면 확인 취소) */
    var misShown = qMisOrdered(missions);
    h += '<div class="qlist">' + misShown.map(function(m, mi){
      var sIdx = missions.indexOf(m);
      if(sIdx < 0) sIdx = mi;
      var kid = esc(m.id || ('idx' + sIdx));   /* id 없는 옛 미션도 입력칸을 가질 수 있게 */
      var mkey = esc(String(m.id || ('#' + sIdx)));   /* #165 순서 이동용 키(qMisKey 와 같은 규칙) */
      var mp = Math.round(Number(m.pts)||0);
      var mpending = qMisPend(m);
      var mtitle = m.title || '미션';
      var mid0 = String(m.id || '');
      /* #191 — 초록 체크를 누르면 바로 취소하지 않고 ‘저장 전 완료 해제 예정’(mun)으로 표시만 한다.
         저장을 누를 때 완료 해제 + 지급 포인트 회수(award -pts)를 함께 한다(🔄 완료 리셋은 포인트 그대로). */
      var mun = !!(mid0 && m.clearedAt && !mpending && QST.misUn && QST.misUn[mid0]);
      var mdone = mpending || (!!m.clearedAt && !mun);   /* #161 완료 표시 — 확인 대기 포함 · 해제 예정 줄은 회색 아님 */
      var ck;
      if(mpending){
        ck = '<button type="button" class="qmisck pend" data-qact="mis-ok" data-id="' + esc(mid0) + '"'
           + ' aria-label="' + esc(mtitle + ' 확인 — +' + qNum(mp) + 'P') + '" title="확인 대기 — 누르면 확인하고 +' + qNum(mp) + 'P">⏳</button>';
      }else if(mun){
        ck = '<button type="button" class="qmisck unpend" data-qact="mis-uncheck" data-id="' + esc(mid0) + '"'
           + ' aria-label="' + esc(mtitle + ' 완료 해제 예정 — 누르면 완료로 되돌리기') + '" title="저장하면 완료가 풀리고 +' + qNum(mp) + 'P도 돌려받아요 — 누르면 되돌리기">↩</button>';
      }else if(m.clearedAt && mid0){
        ck = '<button type="button" class="qmisck on" data-qact="mis-uncheck" data-id="' + esc(mid0) + '"'
           + ' aria-label="' + esc(mtitle + ' 완료 해제 — 저장하면 완료가 풀려요') + '" title="누르면 완료 해제 예정 — 저장을 누르면 완료가 풀리고 +' + qNum(mp) + 'P도 돌려받아요">✓</button>';
      }else if(mid0){
        ck = '<button type="button" class="qmisck" data-qact="mis-done" data-id="' + esc(mid0) + '"'
           + ' aria-label="' + esc(mtitle + ' 완료 — +' + qNum(mp) + 'P') + '" title="누르면 완료 · +' + qNum(mp) + 'P">✓</button>';
      }else{
        ck = '<span class="qmisck dis" aria-hidden="true" title="저장하면 체크할 수 있어요"></span>';
      }
      return '<div class="qmisrow' + (mdone ? ' qmidone' : '') + (mpending ? ' qmispend' : '') + (mun ? ' qmiunpend' : '') + '" data-misrow="1" data-key="' + mkey + '">'
        + '<div class="qmisline">'
        + qMisColDotHTML(qMisColorKey(m, sIdx), qMisColor(m, sIdx), 'mis-color')
        + ck
        + '<input class="qin" id="qmis-t-' + kid + '" maxlength="60" value="' + esc(m.title||'') + '" placeholder="미션 내용 입력" aria-label="미션 이름">'
        + '<input class="qin qnum" id="qmis-p-' + kid + '" type="number" min="1" max="999" step="5" value="' + (Number(m.pts)||20) + '" aria-label="미션 포인트">'
        + '<button type="button" class="qmisgrip" data-misgrip="1" aria-label="' + esc(mtitle + ' 길게 눌러 순서 바꾸기') + '" title="길게(0.35초) 누른 채 위아래로 옮기기">⠿</button>'
        /* #171 📦 — 오늘의 미션을 미션 임시보관함으로 내린다(내일·주말로 미룰 때) */
        + '<button type="button" class="qbtn sm qmisbin" data-qact="mis-bin" data-id="' + esc(mid0) + '" data-ord="' + sIdx + '" aria-label="' + esc(mtitle + ' 보관함으로 내리기') + '" title="📦 미션 임시보관함으로 내리기">📦</button>'
        + '<button class="qbtn sm dn qmisx" data-qact="mis-del" data-id="' + esc(mid0) + '" data-ord="' + sIdx + '" aria-label="' + esc(mtitle + ' 지우기') + '">✕</button>'
        + '</div></div>';
    }).join('')
    + misDrafts.map(function(d){
      /* #161 저장 전 초안 — 빈칸으로 시작하고 placeholder 로 바로 타이핑 */
      var did = esc(d.id);
      return '<div class="qmisrow qmidraft" data-misdrow="1">'
        + '<div class="qmisline">'
        + qMisColDotHTML(d.id, qMisColor({id:d.id}, -1), 'mis-color')
        + '<span class="qmisck dis" style="color:#c79a3d" aria-hidden="true" title="저장 전">✏️</span>'
        + '<input class="qin" id="qmis-t-' + did + '" maxlength="60" value="' + esc((QST.draftVals || {})[d.id] || '') + '" placeholder="미션 내용 입력" aria-label="새 미션 이름" data-misdraft="1">'
        + '<input class="qin qnum" id="qmis-p-' + did + '" type="number" min="1" max="999" step="5" value="' + (Number(d.pts)||MIS_PTS_DEFAULT) + '" data-misdraft="1" aria-label="새 미션 포인트">'
        + '<button type="button" class="qbtn sm qmisbin" data-qact="mis-bin" data-draft-id="' + did + '" aria-label="새 미션 보관함으로 내리기" title="📦 미션 임시보관함으로 내리기">📦</button>'
        + '<button class="qbtn sm dn qmisx" data-qact="mis-del" data-draft-id="' + did + '" aria-label="새 미션 지우기">✕</button>'
        + '</div></div>';
    }).join('')
    + '</div>'
    + '<div class="qrow" style="margin-top:8px"><button class="qbtn" data-qact="mis-add" title="새 미션 줄 넣기">＋ 미션</button>'
    + '<button class="qbtn pri" data-qact="mis-save">' + (misDirty ? '저장 *' : '저장') + '</button>'
    + (missions.length ? '<button class="qbtn" data-qact="mis-reset" title="미션 완료 표시를 지우고 생활 루틴·오늘 N개·오늘의 한 마디도 함께 새로 시작해요(아이 앱도 함께 · 포인트는 그대로)">🔄 완료 리셋</button>' : '')
    + (misDone.length ? '<button class="qbtn dn" data-qact="mis-clean">🧹 완료 정리 (' + misDone.length + ')</button>' : '')
    + '</div>'
    + (misUnCount ? '<div class="qhint" id="qMisUnHint" style="color:#8a4d09;font-weight:800">'
        + (misUnCount - misUnOld > 0 ? '↩ 완료 해제 예정 ' + (misUnCount - misUnOld) + '개 — <b>저장</b>을 누르면 완료가 풀리고 +' + qNum(misUnPts) + 'P도 함께 회수돼요 (아이 앱도 함께)' : '')
        + (misUnCount - misUnOld > 0 && misUnOld > 0 ? '<br>' : '')
        + (misUnOld > 0 ? '↩ 예전 완료 ' + misUnOld + '개 — <b>저장</b>을 누르면 완료만 풀려요 (포인트는 그대로)' : '')
        + '</div>' : '')
    + '<div class="qhint" id="qMisDirtyHint"' + (misDirty ? '' : ' style="display:none"') + '>저장 버튼을 눌러야 아이에게 보여요</div>'
    /* #186 — 완료는 하루가 지나도 그대로. 초기화는 엄마의 🔄 완료 리셋 하나뿐 */
    + '<div class="qhint">✓ 완료는 새벽 2시에 저절로 풀리지 않아요 · 🔄 완료 리셋을 누를 때만 다시 도전해요</div>';
  }else if(misDone.length){
    /* #186 — 접힌 채로도 지금 몇 개가 클리어인지 보이고, 🔄 완료 리셋을 바로 누를 수 있게.
       (완료는 새벽 2시에 저절로 풀리지 않으므로 초기화는 이 버튼 하나로만 합니다) */
    h += '<div class="qrow" style="margin-top:8px">'
      + '<span class="qsub">✓ ' + misDone.length + '개 클리어 · 직접 리셋할 때까지 유지</span>'
      + '<span style="flex:1"></span>'
      + '<button class="qbtn" data-qact="mis-reset" title="미션 완료 표시를 지우고 생활 루틴·오늘 N개·오늘의 한 마디도 함께 새로 시작해요(아이 앱도 함께 · 포인트는 그대로)">🔄 완료 리셋</button>'
      + '<button class="qbtn dn" data-qact="mis-clean">🧹 완료 정리 (' + misDone.length + ')</button></div>';
  }
  h += '</div>';
  /* ── #166 📦 미션 임시보관함 — 다다음날·예약 미션을 담아 두는 곳 ── */
  h += qBinHTML();
  /* ── #175 🌙 취침 기록 — 🌙 자러가요를 확인한 날마다 날짜별 취침 시각이 쌓인다 ── */
  var sl = qSleepLog();
  var sleepOpen = !!QST.open.sleep;
  h += '<div class="qcard qsleepcard"><button class="qfold" data-qact="toggle" data-k="sleep" aria-expanded="' + (sleepOpen ? 'true' : 'false') + '">'
    + '<span>🌙 취침 기록 (' + sl.length + ')</span><span>' + (sleepOpen ? '▴' : '▾') + '</span></button>';
  if(!sleepOpen){
    if(sl.length){
      h += '<div class="qbin-prev">' + sl.slice(0, 3).map(function(x){
        return '<span>' + qSleepDayLabel(x.date) + ' · ' + esc(x.time || '--:--') + '</span>';
      }).join('') + (sl.length > 3 ? '<span class="more">외 ' + (sl.length - 3) + '일</span>' : '') + '</div>';
    }
    /* #176 — 접혔을 때 안내 문구는 보여 주지 않는다 */
  }else{
    h += '<div class="qsub" style="margin-top:6px">🌙 자러가요를 확인한 날의 취침 시각 · 21:00 전 +200P / 21:30 전 +100P / 22:00 전 +50P</div>';
    if(!sl.length){
      h += '<div class="qsub" style="margin-top:6px">아직 기록이 없어요.</div>';
    }else{
      h += '<div class="qlist qsleeplist">' + sl.slice(0, 40).map(function(x){
        return '<div class="qsleeprow"><b>' + qSleepDayLabel(x.date) + '</b>'
          + '<span class="qsl-time">' + esc(x.time || '--:--') + '</span>'
          + '<span class="qchip' + (x.pts > 0 ? ' ok' : '') + '">' + (x.pts > 0 ? '+' + qNum(x.pts) + 'P' : '포인트 없음') + '</span></div>';
      }).join('') + '</div>'
      + (sl.length > 40 ? '<div class="qhint2">최근 40일만 보여요 · 모두 ' + sl.length + '일</div>' : '');
    }
  }
  h += '</div>';
  /* ── 포인트 내역 ── */
  h += '<div class="qcard qhistcard"><button class="qfold" data-qact="toggle" data-k="hist"><span>📜 포인트 내역 (' + hist.length + ')</span><span>' + (QST.open.hist ? '▴' : '▾') + '</span></button>';
  if(QST.open.hist){
    /* #161 전체 내역을 다 보여 준다 — 전에는 60건에서 잘려 밑이 안 보였다 */
    /* #206 최신 줄이 맨 위 — 서버 history 배열 순서는 시간 순서가 아니다(표시용 복사본만 정렬) */
    var histShow = qHistNewestFirst(hist);
    h += '<div class="qlist qhistlist">' + (histShow.length ? histShow.map(function(x){
      var d = Number(x.delta)||0;
      return '<div class="qhist">'
        + '<span class="qhp ' + (d>0 ? 'plus' : 'minus') + '">' + (d>0?'+':'−') + Math.abs(d) + 'P</span>'
        + '<span class="qhl">' + esc(qMisLabel(x.label||'')) + '</span>'
        + '<span class="qprog">' + qWhen(x.at) + '</span></div>';
    }).join('') : '<div class="qsub">아직 내역이 없어요</div>') + '</div>'
    + '<div class="qhint">포인트 내역은 지우지 않고 그대로 남겨 둬요.</div>';   /* #161 삭제 버튼 없음 */
  }
  h += '</div>';

  /* ── 항의 ── */
  var appOpen = qAppealsOpen();
  h += '<div class="qcard"><button class="qfold" data-qact="toggle" data-k="appeals"><span>🛡️ 항의 (' + pendAppeals.length + ')'
    + (pendAppeals.length ? '<span class="qnew" style="margin-left:5px">' + questBadgeText(pendAppeals.length) + '</span>' : '') + '</span><span>' + (appOpen ? '▴' : '▾') + '</span></button>';
  if(appOpen){
    if(!appeals.length) h += '<div class="qsub" style="margin-top:6px">아직 항의가 없어요</div>';
    else h += '<div class="qlist">' + appeals.slice(0,8).map(function(a){
      var chip = a.status === 'ok' ? '<span class="qchip ok">✅ 인정</span>' : a.status === 'retry' ? '<span class="qchip no">💬 다시 도전</span>' : '<span class="qchip wait">⏳ 대기</span>';
      return '<div class="qitem' + (a.status === 'pending' ? '' : ' dim') + '">'
        + '<div class="qrow" style="justify-content:space-between"><b style="font-size:12.5px">' + esc(a.word||'') + '</b>' + chip + '</div>'
        + '<div class="qmeta">뜻: ' + esc(a.def||'') + ' · 들은 말: ' + esc(a.heard||'(인식 안 됨)') + '</div>'
        + '<div class="qmeta">' + qWhen(a.at) + '</div>'
        + (a.status === 'pending'
            ? '<div class="qrow" style="margin-top:6px"><button class="qbtn sm pri" data-qact="app-ok" data-id="' + esc(a.id) + '">✅ OK 인정 (+' + (Number(st.wordPts)||10) + 'P)</button>'
              + '<button class="qbtn sm" data-qact="app-no" data-id="' + esc(a.id) + '">💬 다시 도전</button></div>'
            : '')
        + '</div>';
    }).join('') + '</div>'
    + '<div class="qhint">녹음은 아이 폰에만 있어요(여기서는 무엇을 말했는지·뜻·시각만 보여요).</div>';
  }
  h += '</div>';

  /* ── 단어장 ── */
  /* #192 💡 Reading Planet 한글 힌트 ON/OFF — goal.rpHintOff (없음/false = 켜짐 · true = 꺼짐).
     엄마가 끄고 켜면 quest_mom_apply('settings', {goal}) 로 저장되고(SQL 변경 0),
     아이 앱(raehyun-quest) 쓰기 화면의 💡 한글 힌트 버튼이 함께 사라지거나 나타난다. */
  var rpOff = !!(goal.rpHintOff);
  h += '<div class="qcard qdeckcard"><button class="qfold" data-qact="toggle" data-k="deck"><span>👾 단어장 (Pathways ' + wp.length + ' · Reading ' + rpw.length + ')'
    + (rpOff ? '<span class="qchip no" style="margin-left:5px">💡 힌트 꺼짐</span>' : '') + '</span><span>' + (QST.open.deck ? '▴' : '▾') + '</span></button>';
  if(QST.open.deck){
    h += '<div class="qrphint' + (rpOff ? ' off' : '') + '">'
      + '<div class="qrphint-txt"><b>💡 Reading Planet 한글 힌트</b>'
      + '<span class="qrphint-sub">' + (rpOff ? '꺼짐 — 아이 쓰기 화면에 힌트 버튼이 안 보여요' : '켜짐 — 아이 쓰기 화면에 힌트 버튼이 보여요 · 몇 번을 봐도 점수는 그대로') + '</span></div>'
      + '<button type="button" class="qsw' + (rpOff ? '' : ' on') + '" role="switch" aria-checked="' + (rpOff ? 'false' : 'true') + '"'
      + ' data-qact="rp-hint" aria-label="Reading Planet 한글 힌트 ' + (rpOff ? '켜기' : '끄기') + '" title="' + (rpOff ? '누르면 한글 힌트를 다시 켜요' : '누르면 한글 힌트를 꺼요') + '">'
      + '<span class="qsw-knob" aria-hidden="true"></span></button></div>';
    [['pathways','📘 Pathways'],['reading_planet','📗 Reading Planet']].forEach(function(pair){
      var book = pair[0], label = pair[1];
      var list = words.filter(function(w){ return (w.book||'pathways') === (book === 'pathways' ? 'pathways' : w.book) && (book === 'pathways' ? (w.book||'pathways') === 'pathways' : w.book === 'reading_planet'); });
      var units = [];
      list.forEach(function(w){ var u = w.unit||''; if(units.indexOf(u) < 0) units.push(u); });
      var hidN = units.filter(function(u){
        var ul = list.filter(function(w){ return (w.unit||'') === u; });
        return ul.length > 0 && ul.every(function(w){ return !!w.hidden; });
      }).length;
      h += '<div class="qunit"><b>' + label + '</b><span class="qprog">' + list.length + '개' + (hidN ? ' · 🙈 숨김 ' + hidN : '') + '</span></div>';
      if(!list.length){
        h += '<div class="qsub">비어 있어요 — 아래에 단어를 넣어 주세요</div>';
      }else{
        units.forEach(function(u){
          var ul = list.filter(function(w){ return (w.unit||'') === u; });
          var ukey = book + '|' + (u||'');
          var uopen = !!QST.open.units[ukey];
          var uh = ul.length > 0 && ul.every(function(w){ return !!w.hidden; });
          h += '<div class="qur' + (uh ? ' hid' : '') + '">'
            + '<div class="qur-head">'
            +   '<button class="qur-main" data-qact="unit-toggle" data-k="' + esc(ukey) + '" aria-expanded="' + (uopen ? 'true' : 'false') + '">'
            +     '<span class="qur-arrow">' + (uopen ? '▾' : '▸') + '</span>'
            +     '<b>' + esc(u || '(묶음 없음)') + '</b>'
            +     '<span class="qur-cnt">' + ul.length + '개</span>'
            +     (uh ? '<span class="qur-hb">🙈 숨김</span>' : '')
            +   '</button>'
            +   '<button class="qbtn sm" data-qact="unit-hide" data-book="' + book + '" data-unit="' + esc(u) + '" data-hidden="' + (uh ? '1' : '0') + '">' + (uh ? '👁️ 보이기' : '👁️ 숨기기') + '</button>'
            +   '<button class="qbtn sm dn" data-qact="unit-del" data-book="' + book + '" data-unit="' + esc(u) + '">🗑 삭제</button>'
            + '</div>';
          if(uopen){
            h += '<div class="qur-body">';
            ul.forEach(function(w){
              var done = w.doneAt || w.wroteAt;
              h += '<div class="qword"><b>' + esc(w.w) + '</b><span class="qprog' + (done?' on':'') + '">' + (done ? '✅' : '') + (w.wroteAt ? ' ✍️' : '') + '</span>'
                + '<button class="qbtn sm dn" data-qact="word-del" data-id="' + esc(w.id) + '">✕</button></div>';
            });
            h += '</div>';
          }
          h += '</div>';
        });
      }
      h += '<div class="qrow" style="margin-top:8px"><input class="qin" id="qunit-' + book + '" maxlength="24" placeholder="묶음 이름 (예: UNIT 8)" style="flex:0 0 42%;min-width:96px"></div>'
        + '<textarea class="qin" id="qdeck-' + book + '" rows="3" placeholder="한 줄에 한 단어 — 단어 | 품사 | 영영 뜻 | 예문" style="margin-top:6px;font-size:12px"></textarea>'
        + '<div class="qrow" style="margin-top:6px"><button class="qbtn pri" data-qact="word-add" data-book="' + book + '">＋ 넣기</button></div>';
    });
    h += '<div class="qhint">같은 책에 이미 있는 단어는 건너뛰어요. 넣으면 아이 폰에 바로 나타나요.</div>'
      + '<div class="qhint2">묶음 이름을 누르면 단어가 펼쳐져요 · 숨긴 묶음은 아이 앱에서 빠지고 기록은 그대로 남아요</div>';
  }
  h += '</div>';

  /* ── 🀄 한자 목록 ── */
  h += qHanjaCardHTML();



  el.innerHTML = h;
  Object.keys(qKeepIn).forEach(function(k){ var n = document.getElementById(k); if(n) n.value = qKeepIn[k]; });
  /* 커서가 있던 칸은 그 자리에 다시 세운다(글자만 살리고 포커스가 튀면 자판이 닫힌다) */
  if(qKeepFocus){
    var nf = document.getElementById(qKeepFocus);
    if(nf){
      try{ nf.focus({preventScroll:true}); }catch(e){ try{ nf.focus(); }catch(e2){} }
      if(qKeepSel && typeof nf.setSelectionRange === 'function'){
        try{ nf.setSelectionRange(qKeepSel[0], qKeepSel[1]); }catch(e){}
      }
    }
  }
  qDrawnSig = qSig(QST.state, QST.err);
}


/* ══════════════════════ 🀄 한자 목록 (수정·삭제·추가) ══════════════════════
   퀘스트의 한자 150자(8급·7급Ⅱ·7급)를 여기서 보고 고칩니다.
   고친 것은 서버 상태의 goal.hanja = {over, del, add} 로만 저장하고,
   아이 앱은 읽기만 해서 🎯 고르기 · ✍️ 훈음 쓰기에 그대로 씁니다(아이 기록은 건드리지 않음).
*/
var Q_HJ_GRADES = ['8급','7급Ⅱ','7급'];
function qHanjaCustom(){
  var g = (QST.state && QST.state.goal) || {};
  var c = (g.hanja && typeof g.hanja === 'object') ? g.hanja : {};
  return {
    over: (c.over && typeof c.over === 'object') ? c.over : {},
    del: Array.isArray(c.del) ? c.del.map(String) : [],
    add: Array.isArray(c.add) ? c.add.slice() : []
  };
}
function qHanjaMerged(){
  var cu = qHanjaCustom();
  var rows = [];
  Q_HANJA_BASE.forEach(function(b){
    if(cu.del.indexOf(b.c) >= 0) return;
    var o = cu.over[b.c];
    if(o && typeof o === 'object'){
      rows.push({c:b.c, h:(o.h||b.h), u:(typeof o.u === 'string' ? o.u : b.u), e:(o.e||b.e), g:(o.g||b.g), base:true, edited:true});
    }else{
      rows.push({c:b.c, h:b.h, u:b.u, e:b.e, g:b.g, base:true, edited:false});
    }
  });
  cu.add.forEach(function(a){
    if(!a || !a.c) return;
    var c = String(a.c);
    if(rows.some(function(r){ return r.c === c; })) return;
    rows.push({c:c, h:a.h||'', u:a.u||'', e:a.e||'', g:a.g||'추가', base:false, edited:true});
  });
  return {rows:rows, cu:cu};
}
function qHanjaSave(cu, msg){
  var g = Object.assign({}, (QST.state && QST.state.goal) || {});
  g.hanja = {v:1, over:cu.over||{}, del:cu.del||[], add:cu.add||[]};
  return qApply('settings', {goal:g}, msg);
}
function qHjSplitCe(h){
  var parts = String(h||'').trim().split(/\s+/).filter(function(x){ return x; });
  if(parts.length <= 1) return {u:String(h||'').trim(), e:''};
  return {u:parts.slice(0,parts.length-1).join(' '), e:parts[parts.length-1]};
}
function qHjRowHTML(r, hideG){
  if(QST.open.hjEdit === r.c){
    var opts = Q_HJ_GRADES.map(function(g){ return '<option' + ((r.g||'')===g?' selected':'') + '>' + g + '</option>'; }).join('');
    return '<div class="qhj-edit">'
      + '<div class="qrow" style="gap:6px"><b class="qhj-c">' + esc(r.c) + '</b>'
      + '<input class="qin" id="qhjEditH" maxlength="20" value="' + esc(r.h) + '" placeholder="훈음 (예: 먹을 식)" style="flex:1;min-width:96px">'
      + '<select class="qin" id="qhjEditG" style="flex:0 0 84px">' + opts + '</select></div>'
      + '<div class="qrow" style="margin-top:6px"><button class="qbtn pri" data-qact="hj-save" data-c="' + esc(r.c) + '">저장</button>'
      + '<button class="qbtn" data-qact="hj-cancel">취소</button></div></div>';
  }
  return '<div class="qword qhj-row">'
    + '<b class="qhj-c">' + esc(r.c) + '</b>'
    + '<span class="qhj-h">' + esc(r.h) + (r.edited && r.base ? ' <i class="qhj-e">고침</i>' : '') + '</span>'
    + (hideG ? '' : '<span class="qhj-g">' + esc(r.g || '') + '</span>')
    + '<button class="qbtn sm" data-qact="hj-edit" data-c="' + esc(r.c) + '" aria-label="' + esc(r.h) + ' 수정">✏️</button>'
    + '<button class="qbtn sm dn" data-qact="hj-del" data-c="' + esc(r.c) + '" aria-label="' + esc(r.h) + ' 삭제">🗑</button>'
    + '</div>';
}
function qHjGroupHTML(key, label, list, extra){
  var g = QST.open.hjGroups || (QST.open.hjGroups = {});
  var open = !!g[key];
  var h = '<div class="qur">'
    + '<div class="qur-head">'
    +   '<button class="qur-main" data-qact="hjgroup" data-k="' + esc(key) + '" aria-expanded="' + (open?'true':'false') + '">'
    +     '<span class="qur-arrow">' + (open?'▾':'▸') + '</span><b>' + label + '</b>'
    +     '<span class="qur-cnt">' + list.length + '자</span></button>'
    +   (extra || '')
    + '</div>';
  if(open){
    var hideG = (label === key && Q_HJ_GRADES.indexOf(key) >= 0);   /* 같은 급수 묶음 안에서는 급수 칩 생략 */
    h += '<div class="qur-body">' + (list.length ? list.map(function(r){ return qHjRowHTML(r, hideG); }).join('') : '<div class="qsub">없어요</div>') + '</div>';
  }
  return h + '</div>';
}
function qHanjaCardHTML(){
  var mg = qHanjaMerged(), rows = mg.rows, cu = mg.cu;
  var total = rows.length;
  var h = '<div class="qcard"><button class="qfold" data-qact="toggle" data-k="hj"><span>🀄 한자 목록 (' + total + '자)</span><span>' + (QST.open.hj ? '▴' : '▾') + '</span></button>';
  if(!QST.open.hj) return h + '</div>';

  var edited = rows.filter(function(r){ return r.base && r.edited; }).length;
  var added = rows.filter(function(r){ return !r.base; });
  var dels = cu.del;
  h += '<div class="qsub" style="margin-top:5px">✏️ 고치거나 🗑 지우면 아이 앱의 🎯 고르기 · ✍️ 훈음 쓰기에 바로 반영돼요.</div>';
  h += '<div class="qrow" style="margin-top:6px;flex-wrap:wrap;gap:5px">'
    + '<span class="qchip">' + total + '자</span>'
    + (edited ? '<span class="qchip ok">고침 ' + edited + '</span>' : '')
    + (added.length ? '<span class="qchip ok">추가 ' + added.length + '</span>' : '')
    + (dels.length ? '<span class="qchip no">지움 ' + dels.length + '</span>' : '')
    + '<span style="flex:1"></span>'
    + (edited || added.length || dels.length ? '<button class="qbtn sm" data-qact="hj-reset">↺ 처음으로</button>' : '')
    + '</div>';

  Q_HJ_GRADES.forEach(function(g){
    var list = rows.filter(function(r){ return r.base && (r.g || '') === g; });
    h += qHjGroupHTML(g, g, list);
  });
  var others = rows.filter(function(r){ return r.base && Q_HJ_GRADES.indexOf(r.g || '') < 0; });
  if(others.length) h += qHjGroupHTML('기타', '기타', others);
  h += qHjGroupHTML('add', '➕ 추가한 한자', added);

  if(QST.open.hjAdd){
    var gopts = Q_HJ_GRADES.map(function(g){ return '<option>' + g + '</option>'; }).join('');
    h += '<div class="qhj-add"><div class="qrow" style="gap:6px">'
      + '<input class="qin" id="qhjNewC" maxlength="2" placeholder="한자 1글자" style="flex:0 0 84px;text-align:center">'
      + '<input class="qin" id="qhjNewH" maxlength="20" placeholder="훈음 (예: 먹을 식)" style="flex:1;min-width:96px">'
      + '<select class="qin" id="qhjNewG" style="flex:0 0 84px">' + gopts + '</select></div>'
      + '<div class="qrow" style="margin-top:6px"><button class="qbtn pri" data-qact="hj-add-save">➕ 추가</button>'
      + '<button class="qbtn" data-qact="hj-add-cancel">취소</button></div></div>';
  }else{
    h += '<div class="qrow" style="margin-top:8px"><button class="qbtn" data-qact="hj-add-open">➕ 한자 추가</button></div>';
  }

  if(dels.length){
    var g2 = QST.open.hjGroups || {};
    var open = !!g2['__del'];
    h += '<div class="qur"><div class="qur-head">'
      + '<button class="qur-main" data-qact="hjgroup" data-k="__del" aria-expanded="' + (open?'true':'false') + '">'
      + '<span class="qur-arrow">' + (open?'▾':'▸') + '</span><b>🗑 지운 한자</b><span class="qur-cnt">' + dels.length + '자</span></button></div>';
    if(open){
      h += '<div class="qur-body">' + dels.map(function(c){
        var b = Q_HANJA_BASE.filter(function(x){ return x.c === c; })[0] || {h:''};
        return '<div class="qword"><b class="qhj-c">' + esc(c) + '</b><span class="qhj-h">' + esc(b.h) + '</span>'
          + '<button class="qbtn sm" data-qact="hj-restore" data-c="' + esc(c) + '">↺ 되살리기</button></div>';
      }).join('') + '</div>';
    }
    h += '</div>';
  }
  h += '<div class="qhint">한자 칸에 글자를 직접 넣으려면 폰 키보드의 한자(漢) 키나 중국어 키보드를 쓰면 돼요.</div>';
  return h + '</div>';
}

/* 지난 신청 하나에 포인트를 더 주는 작은 폼 (+10P·+20P·+50P 는 누를 때마다 누적) */
function qPastFormHTML(r){
  var rid = esc(r.id);
  return '<div class="qpast-form">'
    + '<div class="qrow" style="margin-top:6px">'
    +   [10,20,50].map(function(p){ return '<button type="button" class="qbtn sm pri" data-qact="past-fill" data-id="' + rid + '" data-v="' + p + '">+' + p + 'P</button>'; }).join('')
    +   '<input class="qin qnum" id="qpastp-' + rid + '" type="number" min="1" max="999" step="10" placeholder="P">'
    + '</div>'
    + '<input class="qin" id="qbasis-' + rid + '" maxlength="30" placeholder="한마디 (예: 어제도 끝까지 했어)" style="margin-top:6px">'
    + '<div class="qrow" style="margin-top:6px">'
    +   '<button type="button" class="qbtn pri" data-qact="past-give" data-id="' + rid + '">🌟 포인트 주기</button>'
    +   '<button type="button" class="qbtn" data-qact="past-cancel" data-id="' + rid + '">취소</button>'
    + '</div>'
    + '<div class="qhint">1P = 1원. 📜 포인트 내역에 ‘🌟 엄마 칭찬 · 지난 신청’으로 남아요.</div>'
    + '</div>';
}

/* ── #162 📤 오늘 기록으로 보내기 ──────────────────────────────────────
   오늘(KST) 끝낸 📋 오늘의 미션과 Pathways·Reading Planet·한자 요약을 모아
   확인·수정 시트로 보여 주고, 엄마가 고른 영역에만 📝 기록(오늘 날짜)으로 옮긴다.
   기본값은 자동 분류 — 영어 관련은 영어 영역, 그 밖은 학습 영역.
   #187 (2026-12-18) — 미션 색으로 우선 분류: 청록(⚔️ 영어 퀘스트) → 영어학습,
   파랑(🛡️ 학교 퀘스트) → 학습. 색이 정해 주지 않는 미션(분홍 · 보라 · 주황 · 노랑 · 색 없음)은
   기존 키워드(Q_SEND_EN_RE) 그대로.
   #189 (2026-12-18) — 제목에 ‘리드인’(대소문자 무시 ‘readin’ 포함 · ‘reading’ 제외)이 있으면 색보다 우선해 책읽기 영역으로.
   책읽기 영역이 없거나 숨김이면 기존 fallback(pick.st || pick.en). */
var Q_SEND_EN_RE = /pathway|reading|english|영어|보아즈림|리드인|단어|voca|vaca|rewrite|word|리딩|파닉스|unit/i;

/* #187 미션 색 찾기 — 아이 앱(raehyun-quest)의 missionColor 와 같은 순서(미션 color → goal.misColors[id] → 보라).
   현재 오늘의 미션(st.missions)에 없으면 📦 임시보관함(goal.misBin)에서 제목으로 찾는다. */
function qSendMisColorOfTitle(title){
  var k = normKey(String(title || '').replace(/\s+/g, ' ').trim());
  if(!k) return '';
  var st = QST.state || {};
  var mis = Array.isArray(st.missions) ? st.missions : [];
  for(var i = 0; i < mis.length; i++){
    if(mis[i] && normKey(String(mis[i].title || '').replace(/\s+/g, ' ').trim()) === k) return qMisColor(mis[i], i);
  }
  var bin = (st.goal && Array.isArray(st.goal.misBin)) ? st.goal.misBin : [];
  for(var j = 0; j < bin.length; j++){
    if(bin[j] && normKey(String(bin[j].title || '').replace(/\s+/g, ' ').trim()) === k) return qBinColor(bin[j]);
  }
  return '';
}
/* #187 미션 자동 분류 — 색이 우선, 색이 정해 주지 않으면 기존 키워드 규칙 */
function qSendMisIsEn(color, title){
  var c = qMisColNorm(color);
  if(c === 'teal') return true;     /* ⚔️ 영어 퀘스트 → 영어학습 */
  if(c === 'blue') return false;    /* 🛡️ 학교 퀘스트 → 학습 */
  return Q_SEND_EN_RE.test(String(title || ''));
}
/* #189 리드인 미션 — 제목에 ‘리드인’(대소문자 무시 ‘readin’ 포함, ‘reading’ 제외)이 있으면 책읽기 영역 */
var Q_SEND_READIN_RE = /리드인|readin(?!g)/i;
function qSendMisIsReadin(title){ return Q_SEND_READIN_RE.test(String(title || '')); }

/* 오늘 완료한 미션 — 목록에 남은 미션(클리어·확인 대기) + 📜 내역(이미 지운 미션까지) */
function qSendMissionsToday(){
  var st = QST.state || {};
  var today = qIsoDay(Date.now());
  var mis = Array.isArray(st.missions) ? st.missions : [];
  var hist = Array.isArray(st.history) ? st.history : [];
  var out = [], seen = {};
  function add(title, pts, wait, color){
    title = String(title || '').replace(/\s+/g, ' ').trim();
    if(!title) return;
    var k = normKey(title);
    if(!k || seen[k]) return;
    seen[k] = 1;
    out.push({t:title, p:Math.round(Number(pts)||0), wait:!!wait, color:qMisColNorm(color) || ''});
  }
  mis.forEach(function(m, i){
    if(!m) return;
    /* #194 리셋 이후(cutoff 이후)에 클리어·대기한 미션만 오늘로 센다 */
    var pend = qMisPend(m) && qIsoDay(m.pendingAt) === today && qAfterCutoff(m.pendingAt, today);
    if((qIsoDay(m.clearedAt) === today && qAfterCutoff(m.clearedAt, today)) || pend) add(m.title, m.pts, pend, qMisColor(m, i));
  });
  hist.forEach(function(x){
    if(!x || qIsoDay(x.at) !== today || !qAfterCutoff(x.at, today)) return;
    var lb = String(x.label || '');
    if(!qIsMisLabel(lb)) return;
    var t = lb;
    for(var i=0;i<Q_MIS_PREFIXES.length;i++){
      if(t.indexOf(Q_MIS_PREFIXES[i]) === 0){ t = t.slice(Q_MIS_PREFIXES[i].length); break; }
    }
    var tt = String(t).replace(/^\s*·\s*/, '');
    add(tt, x.delta, false, qSendMisColorOfTitle(tt));
  });
  return out;
}

/* #179 오늘 쌓인 포인트 — 포인트 카드의 `오늘 +NP` · 📤 오늘 기록으로 보내기 요약의 `🪙 오늘 획득 포인트` 와 같은 기준.
   류류님(2026-12-13): “하루 포인트 얼마쌓였는지고 기록에 같이 들어가면 잼나겠다 ㅎㅎ”
   #206 (2026-12-29) — 전에는 `Number(h.delta) > 0` 인 줄만 더해 취소(↩️ 생활 루틴 취소 · ↩️ 미션 완료 취소 = delta 음수)를
   건너뛰었다. 그래서 완료→취소를 반복하면 오늘 +NP 가 부풀었다(라이브 12/29: 양수 합 1,725P 인데 취소 −50×3 을 빼면 순증 1,575P).
   오늘(cutoff 이후) 기록의 delta 를 **부호 그대로 합산(순증)** 하고 0 아래로는 내려가지 않게 Math.max(0, …) 로 자른다.
   지갑 총 포인트(st.points) · 누적 earned · 뱃지는 그대로(여기서는 state 를 바꾸지 않는다). */
function qTodayEarn(today){
  var st = QST.state || {};
  var t = today || qIsoDay(Date.now());
  var sum = (Array.isArray(st.history) ? st.history : []).reduce(function(a, h){
    /* #194 오늘 기록 리셋(cutoff) 이후 기록만 · #206 취소(delta<0)도 그대로 더한다(순증) */
    return (h && qIsoDay(h.at) === t && qAfterCutoff(h.at, t)) ? a + Math.round(Number(h.delta) || 0) : a;
  }, 0);
  return Math.max(0, sum);
}
/* 오늘 학습 수치 — Pathways 말하기 통과 · Reading Planet 쓰기 · 한자 맞힘/틀림 (📊 오늘과 같은 기준)
   #165 — 단어의 spokeAt·wroteAt 만 보면 반복 연습이 빠져 0 으로 보이므로 📊 오늘과 같은 집계를 쓴다. */
/* ══ #194 (#69519) ⌨️ 타자 연습 — 아이 앱(raehyun-quest v3.6.38~)은 맞힌 단어마다
   `⌨️ 타자 연습 · 한글 도서 +4P` / `⌨️ 타자 연습 · 영단어 apple +5P` 라벨과 delta 로 history에 남긴다.
   오늘 기록 리셋(cutoff) 이후의 기록만 센다. ══ */
var Q_TYPE_PREFIX = '⌨️ 타자 연습 · ';
function qTodayTyping(today){
  var st = QST.state || {};
  var t = today || qIsoDay(Date.now());
  var ko = 0, en = 0, pts = 0, items = [];
  (Array.isArray(st.history) ? st.history : []).forEach(function(h){
    if(!h) return;
    var lb = String(h.label || '');
    if(lb.indexOf(Q_TYPE_PREFIX) !== 0) return;
    /* #194 오늘 기록 리셋(cutoff) 이후 기록만 */
    if(qIsoDay(h.at) !== t || !qAfterCutoff(h.at, t)) return;
    var rest = lb.slice(Q_TYPE_PREFIX.length), mode = '';
    if(rest.indexOf('한글 ') === 0){ mode = 'ko'; ko++; }            /* ⌨️ 타자 연습 · 한글 도서 +4P */
    else if(rest.indexOf('영단어 ') === 0){ mode = 'en'; en++; }     /* ⌨️ 타자 연습 · 영단어 apple +5P */
    else return;
    var w = rest.replace(/^한글\s*|^영단어\s*/, '').replace(/\s*\+\s*\d+\s*P\s*$/, '').trim();
    var p = Math.max(0, Math.round(Number(h.delta) || 0));
    pts += p;
    items.push({mode:mode, w:w, pts:p, at:h.at});
  });
  return {ko:ko, en:en, n:ko + en, pts:pts, items:items};
}
function qSendSummaryToday(){
  var st = QST.state || {};
  var today = qIsoDay(Date.now());
  var pa = qTodayWordAct('pathways'), ra = qTodayWordAct('reading_planet');
  var hj = qTodayHanja(today);
  /* #177 — 단어 수와 함께 '총 몇 회'도 (중복 연습 포함) */
  return {pathways:pa.n, pathwaysAll:pa.total, pathwaysReps:pa.reps, pathwaysTotal:Math.max(pa.n, pa.reps),
          reading:ra.n, readingAll:ra.total, readingReps:ra.reps, readingTotal:Math.max(ra.n, ra.reps),
          hanjaOk:hj.ok, hanjaNo:hj.no, earn:qTodayEarn(today),
          typing:qTodayTyping(today)};   /* #194 (#69531 기본 영역은 학습) */
}

/* 기록 탭의 실제 영역에서 ‘영어’·‘학습’·‘메모’에 해당하는 곳을 찾는다.
   #162 엄마의 실제 설정(영어책읽기는 숨김 · 영어학습이 보임)을 그대로 따른다 —
   영어: 이름/기본이름 ‘영어학습’(보임 우선) → 보임 영어 묶음 중 ‘영어’ 포함 → 보임 영어 묶음 → ‘c_eng’
   학습: 이름 ‘학습’(보임 우선) → ‘c_st’ → 보임 그 밖 묶음 중 ‘학습’ 포함
   메모: 이름 ‘MEMO’(보임 우선) → ‘c_memo’ → 보임 ‘메모’(비공개 제외) */
function qSendCatPick(){
  var all = (state.categories || []).filter(function(c){ return !!c; });
  var vis = all.filter(function(c){ return !c.hidden; });
  function find(list, fn){ for(var i=0;i<list.length;i++){ if(fn(list[i])) return list[i]; } return null; }
  function base(c){ return String(catBase(c) || '').replace(/\s+/g, ''); }
  var en = find(vis, function(c){ return base(c) === '영어학습'; })
        || find(all, function(c){ return base(c) === '영어학습'; })
        || find(vis, function(c){ return c.group === 'english' && base(c).indexOf('영어') >= 0; })
        || find(vis, function(c){ return c.group === 'english'; })
        || find(all, function(c){ return c.id === 'c_eng'; })
        || find(all, function(c){ return base(c).indexOf('영어') >= 0; })
        || null;
  var st = find(vis, function(c){ return base(c) === '학습'; })
        || find(all, function(c){ return base(c) === '학습'; })
        || find(all, function(c){ return c.id === 'c_st'; })
        || find(vis, function(c){ return c.group !== 'english' && base(c).indexOf('학습') >= 0; })
        || find(all, function(c){ return base(c).indexOf('학습') >= 0; })
        || null;
  var mm = find(vis, function(c){ return base(c).toUpperCase() === 'MEMO'; })
        || find(all, function(c){ return base(c).toUpperCase() === 'MEMO'; })
        || find(all, function(c){ return c.id === 'c_memo'; })
        || find(vis, function(c){ return base(c).indexOf('메모') >= 0 && base(c).indexOf('비공개') < 0; })
        || null;
  /* #189 책읽기: 이름에 ‘책읽기’(‘영어책읽기’ 제외) 또는 ‘독서’ 포함(보임 우선) → ‘c_kr’. 숨김이면 null */
  var rd = find(vis, function(c){ var b = base(c); return b.indexOf('영어') < 0 && (b.indexOf('책읽기') >= 0 || b.indexOf('독서') >= 0); })
        || find(vis, function(c){ return c.id === 'c_kr'; })
        || null;
  return {en:en, st:st, mm:mm, rd:rd, cats:vis, all:all};
}

function qSendSecsText(secs){
  var out = [];
  Object.keys(secs || {}).forEach(function(k){ var s = secs[k]; if(s && s.t) out.push(stripFmt(s.t)); });
  return out.join('\n');
}
/* 오늘 기록에 이미 들어 있는 글자(모든 영역) — 겹쳐 넣지 않기 위한 비교용 */
function qSendExisting(ds){
  var parts = [];
  if(current && current.date === ds) parts.push(qSendSecsText(current.sections));
  if(state.drafts[ds] && state.drafts[ds].sections) parts.push(qSendSecsText(state.drafts[ds].sections));
  var en = state.entries[ds];
  if(en && en.sections) parts.push(qSendSecsText(en.sections));
  return normKey(parts.join('\n'));
}

/* ══ #165 ③ 📊 오늘 — 칸을 누르면 그 영역의 오늘 활동을 상세 시트로 ══════
   엄마가 물은 것: “어떤 영역/유닛/모드에서 몇 개를 했는지, 오늘 푼 단어·뜻, 오늘 맞힌 한자” */
function qStatChips(arr){
  return '<div class="qdet-meta">' + arr.map(function(x){
    return '<span class="qchip' + (x[1] ? ' ' + x[1] : '') + '">' + x[0] + '</span>';
  }).join('') + '</div>';
}
/* #168 한자 한 줄 — 形 모양 [🎤 익힘(읽기)] +3P */
function qHjActRow(a){
  var K = Q_HJ_KINDS[a.kind] || {};
  var head = a.ch
    ? esc(a.ch) + (a.hun ? ' <span class="wem">' + esc(a.hun) + '</span>' : '')
    : esc(a.hun || (K.badge || '한자'));
  return '<div class="qdet-row"><span class="w">' + head + '</span>'
    + '<span class="hjsrc ' + (K.tone || '') + '">' + (K.badge || '') + '</span>'
    + '<span class="pp">' + (a.pts ? '+' + qNum(a.pts) + 'P' : '') + '</span></div>';
}
var Q_HJ_SHOW = 12;   /* #168 한 그룹에 처음 보여 줄 줄 수 — 나머지는 ‘더 보기’ */
function qHjPts(arr){
  return (arr || []).reduce(function(a, x){ return a + Math.round(Number(x.pts) || 0); }, 0);
}
function qStatSheet(kind){
  if(!QST.state){ toast('퀘스트를 아직 못 불러왔어요 — 잠시 뒤 다시 눌러 주세요'); try{ qLoad(); }catch(e){} return; }
  var s = qTodayStats();
  var names = {eng:'📘📗 영어', path:'📘 Pathways', rp:'📗 Reading Planet', typing:'⌨️ 타자 연습', hanja:'🀄 오늘 한자', mis:'📋 미션 완료'};
  var sub = {eng:'오늘 한 Pathways · Reading Planet 단어', path:'오늘 말한 단어', rp:'오늘 쓴·말한 단어', typing:'오늘 맞힌 타자 연습 단어', hanja:'오늘 익힌 한자 · 푼 한자', mis:'오늘 확인한 미션'};
  var body = '';

  /* #194 (#69542) 영어 칸은 Pathways(wk='path')와 Reading Planet(wk='rp') 상세를 함께 보여 준다 */
  var wordKinds = (kind === 'eng') ? ['path', 'rp'] : ((kind === 'path' || kind === 'rp') ? [kind] : []);
  wordKinds.forEach(function(wk){
    var d = (wk === 'path') ? s.path : s.rp;
    var d0 = (wk === 'path') ? s.path : s.rp;
    var pBonus = (wk === 'path') ? qPathBonusActs(s.today) : [];
    var splitUnit = false;
    if(wk === 'path'){ d.units.forEach(function(u){ if(qPathUnitStat(u).split) splitUnit = true; }); }
    /* #177 — 중복 포함 총 횟수를 맨 앞에 (예: 10단어를 13번 → 13회) */
    var totalN = Math.max(d0.n, d0.reps || 0);
    var chipsArr = [['오늘 ' + totalN + '회', 'ok'], ['오늘 ' + d0.n + '개', '']];
    if(d0.firstN) chipsArr.push(['처음 ' + d0.firstN + '개', '']);
    if(d0.reps) chipsArr.push(['반복 연습 ' + d0.reps + '회', '']);
    if(d0.pts) chipsArr.push(['+' + qNum(d0.pts) + 'P', '']);
    body += '<div class="sheet-block">'
      + (kind === 'eng' ? '<h3>' + (wk === 'path' ? '📘 Pathways — 오늘 말한 단어' : '📗 Reading Planet — 오늘 쓴·말한 단어') + '</h3>' : '')
      + qStatChips(chipsArr)
      + ((pBonus.length)
          ? '<div class="qdet-meta" style="margin-top:6px">' + pBonus.map(function(b){
              return '<span class="qchip pbonus">' + esc(qPathBonusText(b)) + '</span>';
            }).join('') + '</div>'
          : '')
      + '<div class="qhint2" style="margin-top:6px">' + (wk === 'path' ? '말하기 통과' : '쓰기·말하기 통과')
      + '한 단어를 세요 — 처음 통과한 단어도, 다시 연습한 단어도, 엄마가 인정한 항의도 함께 들어가요.'
      + (splitUnit ? '<br><b>A세트</b> = 묶음 앞 10개, <b>B세트</b> = 그 뒤 · 숫자는 오늘 한 단어 수예요.' : '')
      + '</div></div>';
    if(!d.n){
      body += '<div class="sheet-block"><div class="qdet-empty">오늘 ' + names[wk] + ' 기록이 아직 없어요.<br>아이가 앱에서 하면 바로 여기 보여요.</div></div>';
    }else{
      d.units.forEach(function(u){
        var ustat = qPathUnitStat(u);
        body += '<div class="sheet-block"><h3>' + esc(u.unit) + ' · ' + u.n + '개</h3>';
        /* #169 이 묶음에서 오늘 A세트·B세트·전체를 몇 개 했는지 한 줄로 */
        if(wk === 'path' && ustat.total){
          var ucs = [];
          if(ustat.split){
            var bsz = ustat.total - Q_PATH_SET_N;
            ucs.push([(ustat.a >= Q_PATH_SET_N ? '🎉 ' : '') + '오늘 A세트 ' + ustat.a + '/' + Q_PATH_SET_N, 'pset-a' + (ustat.a >= Q_PATH_SET_N ? ' pset-done' : '')]);
            ucs.push([(ustat.b >= bsz ? '🎉 ' : '') + '오늘 B세트 ' + ustat.b + '/' + bsz, 'pset-b' + (ustat.b >= bsz ? ' pset-done' : '')]);
          }
          ucs.push([(u.n >= ustat.total ? '🎉 ' : '') + '오늘 전체 ' + u.n + '/' + ustat.total, 'pset-all' + (u.n >= ustat.total ? ' pset-done' : '')]);
          body += qStatChips(ucs);
        }
        u.items.forEach(function(e){
          var modes = [];
          if(e.say) modes.push('🎤 ' + e.say);
          if(e.write) modes.push('✍️ ' + e.write);
          var sk = (wk === 'path') ? (e.lset || qPathSetOf(e.w).set || '') : '';
          body += '<div class="qdet-row">'
            + '<span class="w">' + esc(e.w.w || '')
            + ((e.w.p || e.w.d) ? ' <span class="wem">' + esc([e.w.p, e.w.d].filter(function(x){ return !!x; }).join(' · ')) + '</span>' : '') + '</span>'
            + (sk ? '<span class="mchip2 pset' + (sk === 'B' ? ' pset-b' : '') + '">' + sk + '세트</span>' : '')
            + (e.appeal && (e.reps || 0) <= 1 ? '<span class="mchip2 rep">🛡️ 인정</span>'
               : (e.reps ? '<span class="mchip2 rep">반복 ' + e.reps + '</span>'
               : '<span class="mchip2">처음</span>'))
            + '<span class="mchip2 rep">' + (modes.join(' · ') || '—') + '</span>'
            + '<span class="pp">' + (e.pts ? '+' + qNum(e.pts) + 'P' : '') + '</span></div>';
        });
        body += '</div>';
      });
    }
  });
  if(kind === 'typing'){
    /* #194 (#69542·#69519) ⌨️ 타자 연습 상세 — cutoff 이후 맞힌 단어 내역(한국어·영어) */
    var tyS = qTodayTyping(s.today);
    body += '<div class="sheet-block">'
      + qStatChips([['오늘 ' + tyS.n + '단어', tyS.n ? 'ok' : ''], ['🇰🇷 한국어 ' + tyS.ko + '단어', ''], ['🇺🇸 영어 ' + tyS.en + '단어', ''], ['+' + qNum(tyS.pts) + 'P', '']])
      + '<div class="qhint2" style="margin-top:6px">⌨️ 타자 연습에서 맞힌 단어를 한 번에 +1P씩 받아요(한글은 자모·타수 수, 영단어는 글자 수). 아래는 오늘 친 순서대로예요.</div></div>';
    if(!tyS.n){
      body += '<div class="sheet-block"><div class="qdet-empty">오늘 타자 연습 기록이 아직 없어요.<br>아이가 ⌨️ 타자 연습을 하면 바로 여기 보여요.</div></div>';
    }else{
      [['ko', '🇰🇷 한국어'], ['en', '🇺🇸 영어']].forEach(function(g){
        var arr = tyS.items.filter(function(it){ return it.mode === g[0]; });
        if(!arr.length) return;
        var gp = arr.reduce(function(a, it){ return a + it.pts; }, 0);
        body += '<div class="sheet-block"><h3>' + g[1] + ' (' + arr.length + '단어 · +' + qNum(gp) + 'P)</h3>'
          + arr.map(function(it){
              return '<div class="qdet-row"><span class="w">' + esc(it.w) + '</span>'
                + '<span class="mchip2">' + g[1] + '</span>'
                + '<span class="pp">' + (it.pts ? '+' + qNum(it.pts) + 'P' : '') + '</span></div>';
            }).join('') + '</div>';
      });
    }
  }else if(kind === 'hanja'){
    var hj = s.hanja;
    var learnActs = hj.acts.filter(function(a){ return (Q_HJ_KINDS[a.kind] || {}).grp === 'learn'; });
    var solveActs = hj.acts.filter(function(a){ return (Q_HJ_KINDS[a.kind] || {}).grp === 'solve'; });
    body += '<div class="sheet-block">'
      + qStatChips([['오늘 맞힘 ' + hj.ok, hj.ok ? 'ok' : ''], ['틀림 ' + hj.no, ''], ['한자 +' + qNum(hj.pts) + 'P', '']])
      + '<div class="qhint2" style="margin-top:6px">한 줄마다 <b>어디서 받은 포인트</b>인지 배지로 보여 줘요 — <b>🎤·✍️ 익힘</b>은 한자 카드로 배운 것, <b>🎯·🔄 풀기</b>는 문제로 확인한 것이에요. 위의 <b>맞힘·틀림</b>은 아이 앱이 센 오늘 정답 수(앱 집계가 비면 오늘 포인트 내역에서 센 수)예요.</div></div>';
    if(hj.reset){
      body += '<div class="qdet-note">🕒 ' + esc(hj.resetHM || qTodayResetHM(s.today))
        + ' 이후 기록만 집계하고 있어요 — 리셋 전에 맞힌 한자는 뺐어요. 리셋 뒤에는 앱의 오늘 정답 집계 대신 리셋 이후 포인트 내역에서 센 수로 보여 줘요.</div>';
    }else if(!hj.same){
      body += (hj.okHist > 0)
        ? '<div class="qdet-note">아이 앱의 오늘 정답 집계가 비어 있어(마지막 앱 기록 '
          + (hj.day ? esc(hj.day.slice(5)) : '없음') + ') 오늘 포인트 내역에서 센 <b>' + hj.okHist + '개</b>로 맞힘 수를 채웠어요.</div>'
        : '<div class="qdet-note">아이 앱을 오늘 아직 안 열어서 오늘 맞힘 수는 비어 있어요(마지막 기록 '
          + (hj.day ? esc(hj.day.slice(5)) : '없음') + '). 앱을 열면 바로 맞춰져요.</div>';
    }else if(hj.okHist > hj.okApp){
      body += '<div class="qdet-note">앱이 센 정답 수(' + hj.okApp + ')보다 오늘 포인트 내역의 풀기 기록(' + hj.okHist + ')이 많아 큰 쪽으로 보여 줘요.</div>';
    }
    body += '<div class="sheet-block"><h3>🀄 오늘 한자 — 익힘 ' + learnActs.length + ' · 풀기 ' + solveActs.length + '</h3>';
    if(!hj.acts.length){
      body += '<div class="qdet-empty">오늘 한자 포인트 기록이 없어요. 아이가 한자 카드를 읽거나 퀴즈를 풀면 여기 바로 보여요.</div>';
    }else{
      /* 모드별 개수 — 한눈에 “읽기 했나 · 퀴즈 풀었나” (🔄 복습 풀기는 고르기·빠른 복습을 합쳐 하나로) */
      var cntChips = [], agg = [];
      Q_HJ_ORDER.forEach(function(k){
        var n = hj.byKind[k] || 0; if(!n || k === 'bonus') return;   /* 보너스는 아래 전용 칸에 따로 */
        var bd = Q_HJ_KINDS[k].badge, hit = null;
        agg.forEach(function(x){ if(x.badge === bd) hit = x; });
        if(hit) hit.n += n; else agg.push({badge:bd, n:n, tone:Q_HJ_KINDS[k].tone});
      });
      agg.forEach(function(x){ cntChips.push([x.badge + ' ' + x.n, 'hjk-' + x.tone]); });
      body += qStatChips(cntChips);
      body += '<div class="qhint2" style="margin-top:6px">아래는 오늘 한 순서대로예요.</div>';
    }
    body += '</div>';
    /* #168 오늘 90줄이 넘을 수 있으니 그룹마다 앞 12줄만 두고 ‘더 보기’로 펼친다 */
    function hjRows(acts, grp){
      var out = acts.map(function(a, i){
        var row = qHjActRow(a);
        return i >= Q_HJ_SHOW ? row.replace('class="qdet-row"', 'class="qdet-row hj-hide"') : row;
      });
      if(acts.length > Q_HJ_SHOW){
        out.push('<button type="button" class="qbtn sm hjmore" data-hjmore="' + esc(grp) + '">'
          + '＋ ' + (acts.length - Q_HJ_SHOW) + '개 더 보기</button>');
      }
      return out.join('');
    }
    if(learnActs.length){
      body += '<div class="sheet-block" data-hjgrp="learn"><h3>🎤 익힘 — 카드로 배우기 (' + learnActs.length
        + ' · +' + qNum(qHjPts(learnActs)) + 'P)</h3>' + hjRows(learnActs, 'learn') + '</div>';
    }
    if(solveActs.length){
      body += '<div class="sheet-block" data-hjgrp="solve"><h3>🎯 풀기 — 문제로 확인 (' + solveActs.length
        + ' · +' + qNum(qHjPts(solveActs)) + 'P)</h3>' + hjRows(solveActs, 'solve') + '</div>';
    }
    var bonusActs = hj.acts.filter(function(a){ return (Q_HJ_KINDS[a.kind] || {}).grp === 'bonus'; });
    if(bonusActs.length){
      body += '<div class="sheet-block"><h3>🎉 보너스 (' + bonusActs.length + ' · +' + qNum(qHjPts(bonusActs)) + 'P)</h3>'
        + bonusActs.map(qHjActRow).join('') + '</div>';
    }
    body += '<div class="sheet-block"><h3>🌱 준6급 새 한자 진도</h3>'
      + qStatChips([['외운 글자 ' + hj.master, 'ok'], ['본 글자 ' + hj.seen, ''], ['다시 볼 글자 ' + hj.wrong, '']])
      + '<div class="qhint2" style="margin-top:6px">한자 카드에서 바로 외운 글자 수예요.</div></div>';
  }else if(kind === 'mis'){
    var mpts = 0;
    s.mis.forEach(function(x){ mpts += Math.round(Number(x.pts) || 0); });
    body += '<div class="sheet-block">'
      + qStatChips([['오늘 ' + s.mis.length + '개 완료', s.mis.length ? 'ok' : ''], ['+' + qNum(mpts) + 'P', '']])
      + '<div class="qhint2" style="margin-top:6px">오늘 엄마가 ✅ 확인한 미션이에요. 잘못 눌렀으면 ↩️ 취소로 포인트까지 되돌릴 수 있어요.</div></div>';
    body += '<div class="sheet-block"><h3>✅ 오늘 확인한 미션</h3>';
    if(!s.mis.length){
      body += '<div class="qdet-empty">오늘 확인한 미션이 없어요.</div>';
    }else{
      s.mis.forEach(function(x){
        body += '<div class="qdet-row"><span class="w">' + esc(x.title) + '</span>'
          + '<span class="pp">+' + qNum(x.pts) + 'P</span>'
          + (x.live && x.id ? '<button type="button" class="qbtn sm undo" data-misundo="' + esc(x.id) + '">↩️ 취소</button>' : '')
          + '</div>';
      });
    }
    body += '</div>';
  }

  var html = '<div class="grab"></div>'
    + '<div class="sheet-head"><h2>' + (names[kind] || '📊 오늘') + '</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    + '<div class="sheet-block" style="padding-top:0"><div class="qhint2">' + (sub[kind] || '') + ' · 오늘(' + esc(fmtMD(s.today)) + ') 기준'
    + (qTodayResetActive(s.today) ? ' · 🕒 ' + esc(qTodayResetHM(s.today)) + ' 이후' : '') + '</div></div>'
    + body;
  openSheet(html, function(b){
    b.addEventListener('click', function(e){
      /* #168 한자 시트 — ‘＋ N개 더 보기’ */
      var more = (e.target && e.target.closest) ? e.target.closest('[data-hjmore]') : null;
      if(more){
        e.preventDefault();
        var grp = more.getAttribute('data-hjmore');
        Array.prototype.forEach.call(b.querySelectorAll('[data-hjgrp="' + grp + '"] .qdet-row.hj-hide'), function(r){ r.classList.remove('hj-hide'); });
        more.remove();
        return;
      }
      var u = (e.target && e.target.closest) ? e.target.closest('[data-misundo]') : null;
      if(!u) return;
      e.preventDefault();
      var mid = u.getAttribute('data-misundo') || '';
      closeSheet(true);
      qMisUndo(mid);
    });
  }, 'qstat');
}

/* 1) 📤 버튼 → 확인·수정 시트 */
function qSendOpenSheet(){
  if(!QST.state){ toast('퀘스트를 아직 못 불러왔어요 — 잠시 뒤 다시 눌러 주세요'); try{ qLoad(); }catch(e){} return; }
  var ds = qIsoDay(Date.now());
  var mis = qSendMissionsToday();
  var sum = qSendSummaryToday();
  var pick = qSendCatPick();
  if(!pick.en && !pick.st){ toast('📝 기록에 넣을 영역이 없어요 — 영역을 하나 보이게 해 주세요'); return; }
  var exist = qSendExisting(ds);
  var items = [];
  function mk(t, p, cid, line, key, kind, wait){
    items.push({t:t, p:p, cid:cid || '', line:line, key:key || normKey(t), kind:kind, wait:!!wait,
                here: !!(key || normKey(t)) && exist.indexOf(key || normKey(t)) >= 0});
  }
  mis.forEach(function(m){
    /* #189 리드인 → 책읽기(색보다 우선) · 책읽기 영역이 없으면 pick.st || pick.en */
    var c = qSendMisIsReadin(m.t)
          ? (pick.rd || pick.st || pick.en)
          : (qSendMisIsEn(m.color, m.t) ? (pick.en || pick.st) : (pick.st || pick.en));
    mk(m.t, m.p, c ? c.id : '', '☑ ' + m.t + (m.p ? ' · ' + qNum(m.p) + 'P' : ''), normKey(m.t), 'mis', m.wait);
  });
  var sumItems = [];
  var enCat = (pick.en || pick.st), stCat = (pick.st || pick.en);
  if(sum.pathways > 0){
    var t1 = '📘 Pathways 단어 ' + sum.pathways + '개 통과'
           + (sum.pathwaysReps > sum.pathways ? ' · 총 ' + sum.pathwaysReps + '회' : '')
           + (sum.pathwaysAll > sum.pathways ? ' (전체 ' + sum.pathwaysAll + '개)' : '');
    sumItems.push({t:t1, p:0, cid:enCat.id, line:t1, key:normKey('📘 Pathways 단어'), kind:'sum', wait:false, here:exist.indexOf(normKey('📘 Pathways 단어')) >= 0});
  }
  if(sum.reading > 0){
    var t2 = '📗 Reading Planet 쓰기 ' + sum.reading + '개 통과'
           + (sum.readingReps > sum.reading ? ' · 총 ' + sum.readingReps + '회' : '')
           + (sum.readingAll > sum.reading ? ' (전체 ' + sum.readingAll + '개)' : '');
    sumItems.push({t:t2, p:0, cid:enCat.id, line:t2, key:normKey('📗 Reading Planet 쓰기'), kind:'sum', wait:false, here:exist.indexOf(normKey('📗 Reading Planet 쓰기')) >= 0});
  }
  if(sum.hanjaOk > 0 || sum.hanjaNo > 0){
    var t3 = '🀄 한자 맞힘 ' + sum.hanjaOk + (sum.hanjaNo ? ' · 틀림 ' + sum.hanjaNo : '');
    sumItems.push({t:t3, p:0, cid:stCat.id, line:t3, key:normKey('🀄 한자 맞힘'), kind:'sum', wait:false, here:exist.indexOf(normKey('🀄 한자 맞힘')) >= 0});
  }
  /* #194 (#69519) ⌨️ 타자 연습 요약 — cutoff 이후 기록만 · 기본 영역은 학습(stCat), 시트에서 바꿀 수 있다 */
  var ty = sum.typing || qTodayTyping(ds);
  if(ty && ty.n > 0){
    var tyParts = [];
    if(ty.ko > 0) tyParts.push('한국어 ' + ty.ko + '단어');
    if(ty.en > 0) tyParts.push('영어 ' + ty.en + '단어');
    var t5 = '⌨️ 타자 연습 · ' + tyParts.join(' · ') + (ty.pts > 0 ? ' (+' + qNum(ty.pts) + 'P)' : '');
    sumItems.push({t:t5, p:0, cid:stCat ? stCat.id : '', line:t5, key:normKey('⌨️ 타자 연습'), kind:'sum', wait:false, here:exist.indexOf(normKey('⌨️ 타자 연습')) >= 0});
  }
  /* #179 오늘 쌓인 포인트도 기록으로 — #194(#69469·#69486) 기본 영역은 메모:
     메모 영역이 있으면 무조건 메모, 없을 때만 학습 → 영어로 대신한다. 시트에서 바꿀 수 있다. */
  if(sum.earn > 0){
    var t4 = '🪙 오늘 획득 포인트 +' + qNum(sum.earn) + 'P';
    var coinCat = pick.mm || stCat || enCat;
    sumItems.push({t:t4, p:0, cid:coinCat ? coinCat.id : '', line:t4, key:normKey('🪙 오늘 획득 포인트'), kind:'sum', wait:false, coin:true, here:exist.indexOf(normKey('🪙 오늘 획득 포인트')) >= 0});
  }
  if(!items.length && !sumItems.length){ toast('오늘 완료한 퀘스트가 아직 없어요'); return; }
  var all = items.concat(sumItems);

  /* 기본값 — 자동 분류된 영역이 미리 눌려 있고, 이미 기록에 있는 줄은 ‘제외’로 둔다 */
  all.forEach(function(it){
    if(it.here){ it.pick = 'off'; return; }
    /* #194 🪙 오늘 획득 포인트는 메모 영역이 있으면 무조건 메모 */
    if(it.coin && pick.mm){ it.pick = 'mm'; return; }
    it.pick = (pick.rd && it.cid === pick.rd.id) ? 'rd'
            : (pick.en && it.cid === pick.en.id) ? 'en'
            : ((pick.st && it.cid === pick.st.id) ? 'st'
            : ((pick.mm && it.cid === pick.mm.id) ? 'mm' : 'off'));
  });
  function pillHTML(i, kind, label, on){
    return '<button type="button" class="qpill' + (kind === 'off' ? ' off' : '') + (on ? ' on' : '') + '"'
      + ' data-qsend-set="' + i + ':' + kind + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + label + '</button>';
  }
  function rowHTML(it, i){
    return '<div class="qsend-row' + (it.here ? ' is-here' : '') + (it.pick === 'off' ? ' is-out' : '') + '" data-qsendrow="' + i + '">'
      + '<div class="qt">' + esc(it.t)
        + (it.p ? ' <span class="qp">' + qNum(it.p) + 'P</span>' : '')
        + (it.wait ? ' <span class="qchip wait">확인 대기</span>' : '')
        + (it.here ? ' <span class="qchip">이미 있음</span>' : '') + '</div>'
      + '<div class="qsend-pills" role="group" aria-label="' + esc(it.t) + ' 넣을 곳">'
        + (pick.en ? pillHTML(i, 'en', '영어', it.pick === 'en') : '')
        + (pick.st ? pillHTML(i, 'st', '학습', it.pick === 'st') : '')
        + (pick.rd ? pillHTML(i, 'rd', '책읽기', it.pick === 'rd') : '')
        + (pick.mm ? pillHTML(i, 'mm', '메모', it.pick === 'mm') : '')
        + pillHTML(i, 'off', '제외', it.pick === 'off')
      + '</div></div>';
  }
  var missHTML = items.length
    ? items.map(function(it){ return rowHTML(it, all.indexOf(it)); }).join('')
    : '<div class="qsub">오늘 클리어한 미션이 없어요</div>';
  var sumHTML = sumItems.length
    ? sumItems.map(function(it){ return rowHTML(it, all.indexOf(it)); }).join('')
    : '<div class="qsub">오늘 Pathways·Reading Planet·한자·타자 연습 기록이 없어요</div>';

  var html = '<div class="grab"></div>'
    + '<div class="sheet-head"><h2>📤 오늘 기록으로 보내기</h2><button class="x" data-close aria-label="닫기">✕</button></div>'
    + '<div class="sheet-block"><h3>📊 오늘</h3>'
      + '<div class="qsend-meta">'
        + '<span class="qchip">Pathways ' + sum.pathways + '/' + sum.pathwaysAll + '</span>'
        + '<span class="qchip">Reading ' + sum.reading + '/' + sum.readingAll + '</span>'
        + '<span class="qchip">한자 맞힘 ' + sum.hanjaOk + '</span>'
        + (sum.earn > 0 ? '<span class="qchip ok">오늘 +' + qNum(sum.earn) + 'P</span>' : '')
        + '<span class="qchip ok">미션 ' + mis.length + '개 완료</span>'
        + (qTodayResetActive(ds) ? '<span class="qchip qresetnote" style="margin:0">🕒 ' + esc(qTodayResetHM(ds)) + ' 이후</span>' : '')
      + '</div>'
      + '<div class="qhint2" style="margin-top:6px">영어 → ' + esc(catBase(pick.en || pick.st)) + ' · 학습 → ' + esc(catBase(pick.st || pick.en))
        + (pick.rd ? (' · 책읽기 → ' + esc(catBase(pick.rd))) : '')
        + (pick.mm ? (' · 메모 → ' + esc(catBase(pick.mm))) : '')
        + ' · 기본은 자동 분류예요(' + (pick.rd ? '리드인 미션 → 책읽기 · ' : '') + '청록 미션 → 영어, 파랑 미션 → 학습' + (pick.mm ? ', 🪙 오늘 획득 포인트 → 메모' : '') + '). 틀린 것만 톡 바꾸거나 ‘제외’를 고르세요.</div>'
      /* #194 🔄 오늘 기록 리셋 — 시트 안에서도 누를 수 있다 */
      + '<div class="qrow" style="margin-top:8px"><button type="button" class="qbtn sm qresetbtn" data-qsendreset title="지금 시각 이후 기록만 모아요 — 지갑 포인트·포인트 내역·오늘 완료는 그대로">🔄 오늘 기록 리셋</button>'
        + '<span class="qhint2">' + (qTodayResetActive(ds) ? ('🕒 ' + esc(qTodayResetHM(ds)) + ' 이후 기록만 모아요') : '누르면 지금 시각 이후 기록만 모아요') + ' · 리셋 전 기록은 지갑·포인트 내역에 그대로 남아요</span></div>'
    + '</div>'
    + '<div class="sheet-block"><h3>✅ 오늘 완료한 미션 (' + items.length + ')</h3>' + missHTML + '</div>'
    + '<div class="sheet-block"><h3>🧾 오늘 학습 요약 (' + sumItems.length + ')</h3>' + sumHTML + '</div>'
    + '<div class="qsend-foot">'
      + '<button class="qbtn pri qsend-go" data-qsendgo>✅ 기록에 넣기</button>'
      + '<div class="qhint2" id="qSendCnt" style="text-align:center;margin-top:6px"></div>'
      + '<div class="qhint2" style="text-align:center;margin-top:2px;font-size:10.5px">📝 기록(오늘 ' + esc(fmtMD(ds)) + ')에 넣고 그 화면이 열려요</div>'
    + '</div>';

  openSheet(html, function(b){
    function paint(){
      var n = 0;
      all.forEach(function(it, i){
        var row = b.querySelector('[data-qsendrow="' + i + '"]');
        if(row) row.classList.toggle('is-out', it.pick === 'off');
        Array.prototype.forEach.call(b.querySelectorAll('[data-qsend-set]'), function(btn){
          var parts = String(btn.getAttribute('data-qsend-set')).split(':');
          if(+parts[0] !== i) return;
          var on = parts[1] === it.pick;
          btn.classList.toggle('on', on);
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if(it.pick !== 'off') n++;
      });
      var cnt = b.querySelector('#qSendCnt');
      if(cnt) cnt.textContent = n ? (n + '개 항목을 넣어요') : '넣을 항목을 하나 이상 골라 주세요';
      var go = b.querySelector('[data-qsendgo]');
      if(go) go.disabled = !n;
    }
    b.addEventListener('click', function(e){
      /* #194 시트 안 🔄 오늘 기록 리셋 — 확인 후 저장되면 시트를 닫는다 */
      var rstb = e.target && e.target.closest ? e.target.closest('[data-qsendreset]') : null;
      if(rstb){
        e.preventDefault();
        if(!QST.resetBusy) qTodayReset().then(function(ok){ if(ok){ try{ closeSheet(true); }catch(x){} } });
        return;
      }
      var btn = e.target && e.target.closest ? e.target.closest('[data-qsend-set]') : null;
      if(!btn) return;
      e.preventDefault();
      var parts = String(btn.getAttribute('data-qsend-set')).split(':');
      var it = all[+parts[0]];
      if(!it) return;
      it.pick = parts[1];
      paint();
    });
    paint();
    var go = b.querySelector('[data-qsendgo]');
    if(go) go.addEventListener('click', function(){
      var chosen = [];
      all.forEach(function(it){
        if(it.pick === 'off') return;
        var cid = (it.pick === 'en') ? (pick.en || pick.st).id
                : (it.pick === 'rd') ? (pick.rd || pick.st || pick.en).id
                : (it.pick === 'mm') ? (pick.mm || pick.st || pick.en).id
                : (pick.st || pick.en).id;
        chosen.push({cid:cid, line:it.line, key:it.key});
      });
      if(!chosen.length){ toast('넣을 항목을 하나 이상 골라 주세요'); return; }
      var added = qSendApply(ds, chosen);
      closeSheet(true);
      if(!added){ toast('오늘 기록에 이미 다 들어 있어요'); return; }
      toast('📤 오늘 기록에 넣었어요! (' + added + '개)', 2600);
      qSendShowDiary(ds);
    });
  }, 'qsend');
}

/* 2) 고른 항목만 📝 기록(오늘)에 넣고 저장 — 이미 있는 줄은 건더뛰다 */
function qSendBaseSecs(ds){
  if(current && current.date === ds) return {secs: current.sections, from:'current'};
  if(state.drafts[ds] && state.drafts[ds].sections) return {secs: state.drafts[ds].sections, from:'draft'};
  var en = state.entries[ds];
  if(!en) en = state.entries[ds] = {sections:{}, savedAt:Date.now()};
  if(!en.sections) en.sections = {};
  return {secs: en.sections, from:'entry'};
}
function qSendApply(ds, chosen){
  var base = qSendBaseSecs(ds);
  var secs = base.secs;
  var have = normKey(qSendSecsText(secs));
  var added = 0;
  chosen.forEach(function(it){
    var cid = String(it.cid || '');
    if(!cid) return;
    var key = String(it.key || '');
    if(key && have.indexOf(key) >= 0) return;
    var line = String(it.line || '').trim();
    if(!line) return;
    var sec = secs[cid];
    if(!sec) sec = secs[cid] = {m:0, t:'', p:[]};
    var body = String(sec.t || '').replace(/\s+$/, '');
    sec.t = (body ? body + '\n' : '') + line;
    have += '\n' + normKey(line);
    added++;
  });
  if(!added) return 0;
  if(base.from === 'current'){
    markEdited();
    commitCurrentQuiet();
  } else if(base.from === 'draft'){
    var outSecs = normalizeSections(secs, true);
    state.entries[ds] = {sections:outSecs, savedAt:Date.now()};
    if(state.drafts[ds] && state.drafts[ds].star) state.entries[ds].star = 1;
    delete state.drafts[ds];
  } else {
    state.entries[ds].sections = normalizeSections(secs, true);
    state.entries[ds].savedAt = Date.now();
  }
  state.savedAt = Date.now();
  try{ saveNow(); }catch(e){}
  try{ Cloud.pushEntry(ds); }catch(e){}
  return added;
}
/* 3) 넣은 뒤 📝 기록 탭(오늘)을 바로 열어 눈으로 확인하게 */
function qSendShowDiary(ds){
  try{
    selected = ds;
    loadEditor(ds);
    switchTab('write');
    try{ renderWrite(); }catch(e){}
    window.scrollTo(0, 0);
  }catch(e){}
}

/* ══ #194 🔄 오늘 기록 리셋 — goal.todayResetAt = 지금 시각(ISO)만 바꿔 저장한다.
   · 지갑 총 포인트(points) · 📜 포인트 내역 · ✅ 오늘 완료 · 미션 완료 표시는 건드리지 않는다.
   · goal 을 통째로 복사해 보내므로 한자 목록·misBin·misColors·rpHintOff 등 다른 설정은 그대로 남는다. */
async function qTodayReset(){
  if(!QST.state){ toast('퀘스트를 아직 못 불러왔어요 — 잠시 뒤 다시 눌러 주세요'); return false; }
  if(QST.resetBusy) return false;
  var tot = qNum(Number(QST.state.points) || 0);
  if(!window.confirm('오늘 기록을 리셋할까요?\n\n지금 시각 이후에 새로 쌓이는 기록만 📊 오늘과 📤 오늘 기록으로 보내기에 모여요.\n지갑 포인트(' + tot + 'P) · 포인트 내역 · ✅ 오늘 완료는 그대로 남아요.')) return false;
  var now = new Date();
  var kd = new Date(now.getTime() + 9 * 3600 * 1000);
  var hm = String(kd.getUTCHours()).padStart(2, '0') + ':' + String(kd.getUTCMinutes()).padStart(2, '0');
  var g = Object.assign({}, (QST.state && QST.state.goal) || {});
  g.todayResetAt = now.toISOString();
  QST.resetBusy = true;
  try{
    /* #198 — 화면에는 바로 반영하고 서버 저장은 직렬 큐로 뒤에서 */
    qApply('settings', {goal:g}, '🔄 오늘 기록 리셋 — ' + hm + ' 이후 기록만 집계해요');
    return true;
  } finally { QST.resetBusy = false; }
}
/* ── 동작 ── */
async function qAct(act, el){
  var id = el.dataset.id || '';
  if(act === 'login'){ return openGate(true); }   /* #193 비로그인 안내 카드 → 로그인 화면 */
  if(act === 'refresh'){ return qLoad(true); }   /* #158 직접 누른 ↻ 는 입력 중이어도 새로 받아 온다 */
  /* #162 📤 오늘 기록으로 보내기 — 확인·수정 시트를 먼저 연다 */
  if(act === 'mis-to-diary'){ return qSendOpenSheet(); }
  /* #194 🔄 오늘 기록 리셋 — 지갑·포인트 내역·오늘 완료는 그대로, 지금 시각 이후 기록만 ‘오늘’로 */
  if(act === 'today-reset'){ return qTodayReset(); }
  if(act === 'toggle'){
    var k = el.dataset.k;
    if(k === 'appeals') QST.open.appeals = !qAppealsOpen();
    else QST.open[k] = !QST.open[k];
    if(k === 'bin') qBinUiWrite();   /* #205 📦 박스 접힘/펼침을 최근에 본 상태로 기억 */
    return renderQuest();
  }
  /* #192 💡 Reading Planet 한글 힌트 스위치 — goal.rpHintOff 를 뒤집어 저장한다(없음/false = 켜짐).
     goal 을 통째로 복사해 보내므로 한자 목록·misBin·misColors 등 다른 설정은 그대로 남는다. */
  if(act === 'rp-hint'){
    var rpWasOff = !!(QST.state && QST.state.goal && QST.state.goal.rpHintOff);
    var rpGoal = Object.assign({}, (QST.state && QST.state.goal) || {});
    rpGoal.rpHintOff = !rpWasOff;   /* true = 끔 · false = 켬 */
    return qApply('settings', {goal:rpGoal}, rpWasOff ? '힌트 켜짐' : '힌트 꺼짐');
  }
  /* 💌 지난 내역 접기/펼치기 — 화면만 바꾼다(다시 그리면 대기 중인 신청의 한마디 입력·스크롤이 날아간다) */
  if(act === 'req-past'){
    QST.open.reqPast = !QST.open.reqPast;
    var pOpen = !!QST.open.reqPast;
    var pBtn = $('qPastBtn'), pList = $('qPastList');
    if(pBtn){
      pBtn.setAttribute('aria-expanded', pOpen ? 'true' : 'false');
      var pIc = pBtn.querySelector('.qp-ic'); if(pIc) pIc.textContent = pOpen ? '▾' : '▸';
      var pX = pBtn.querySelector('.qp-x'); if(pX) pX.textContent = pOpen ? '접기' : '펼치기';
    }
    if(pList) pList.hidden = !pOpen;
    return;
  }
  /* 지난 신청에 포인트 더 주기 */
  if(act === 'past-add'){
    QST.open.reqPastGive = (QST.open.reqPastGive === id ? '' : id);
    if(QST.open.reqPastGive) QST.open.reqPast = true;
    return renderQuest();
  }
  if(act === 'past-cancel'){ QST.open.reqPastGive = ''; return renderQuest(); }
  if(act === 'past-fill'){
    var pv = Number(el.dataset.v) || 0;
    var pin = $('qpastp-' + id);
    if(pin){
      var pcur = Math.round(Number(String(pin.value).replace(/[^0-9]/g, '')) || 0);
      pin.value = Math.max(1, Math.min(999, pcur + pv));
      el.classList.add('tap'); setTimeout(function(){ el.classList.remove('tap'); }, 180);
    }
    return;
  }
  if(act === 'past-give'){
    var pPt = Math.min(999, Math.abs(qNumVal('qpastp-' + id)));
    if(!pPt){ toast('포인트를 적어 주세요'); return; }
    var pWhy = (qVal('qbasis-' + id) || '').trim().slice(0,30);
    QST.open.reqPastGive = '';
    return qApply('award', {delta:pPt, label:'🌟 엄마 칭찬 · 지난 신청' + (pWhy ? ' · ' + pWhy : '')}, '+' + pPt + 'P 더 줬어요');
  }
  /* ── 🀄 한자 목록 ── */
  if(act === 'hjgroup'){
    var hk = el.dataset.k || '';
    var hg = QST.open.hjGroups || (QST.open.hjGroups = {});
    hg[hk] = !hg[hk];
    return renderQuest();
  }
  if(act === 'hj-edit'){ QST.open.hjEdit = el.dataset.c || ''; return renderQuest(); }
  if(act === 'hj-cancel'){ QST.open.hjEdit = ''; return renderQuest(); }
  if(act === 'hj-save'){
    var hc = el.dataset.c || '';
    var hh = (qVal('qhjEditH') || '').trim();
    var hgr = qVal('qhjEditG') || '7급';
    if(!hh){ toast('훈음을 적어 주세요 (예: 먹을 식)'); return; }
    var hcu = qHanjaCustom();
    var isBase = Q_HANJA_BASE.some(function(b){ return b.c === hc; });
    if(!isBase){
      hcu.add = hcu.add.map(function(a){ return (a.c === hc) ? Object.assign({}, a, {h:hh, g:hgr}) : a; });
    }else{
      var jt = qHjSplitCe(hh);
      hcu.over = Object.assign({}, hcu.over);
      hcu.over[hc] = {h:hh, u:jt.u, e:jt.e, g:hgr};
    }
    QST.open.hjEdit = '';
    QST.noKeep = true;
    return qHanjaSave(hcu, '한자를 고쳤어요 — 아이 앱에 바로 반영돼요');
  }
  if(act === 'hj-del'){
    var dc = el.dataset.c || '';
    if(!window.confirm("'" + dc + "' 한자를 뺄까요?\n아이 앱의 한자 문제에서도 빠져요 (아래 🗑 지운 한자에서 되살릴 수 있어요)")) return;
    var dcu = qHanjaCustom();
    if(Q_HANJA_BASE.some(function(b){ return b.c === dc; })){
      if(dcu.del.indexOf(dc) < 0) dcu.del.push(dc);
      if(dcu.over[dc]){ var o2 = Object.assign({}, dcu.over); delete o2[dc]; dcu.over = o2; }
    }else{
      dcu.add = dcu.add.filter(function(a){ return a.c !== dc; });
    }
    QST.open.hjEdit = '';
    return qHanjaSave(dcu, '한자를 뺐어요');
  }
  if(act === 'hj-restore'){
    var rc = el.dataset.c || '';
    var rcu = qHanjaCustom();
    rcu.del = rcu.del.filter(function(x){ return x !== rc; });
    return qHanjaSave(rcu, '한자를 되살렸어요');
  }
  if(act === 'hj-add-open'){ QST.open.hjAdd = true; return renderQuest(); }
  if(act === 'hj-add-cancel'){ QST.open.hjAdd = false; return renderQuest(); }
  if(act === 'hj-add-save'){
    var nc = (qVal('qhjNewC') || '').trim();
    var nh = (qVal('qhjNewH') || '').trim();
    var ng = qVal('qhjNewG') || '7급';
    if(!nc){ toast('한자를 1글자 적어 주세요'); return; }
    nc = Array.from(nc)[0];
    if(!nh){ toast('훈음을 적어 주세요 (예: 먹을 식)'); return; }
    var acu = qHanjaCustom();
    var aBase = Q_HANJA_BASE.some(function(b){ return b.c === nc; });
    if(aBase){
      var jt2 = qHjSplitCe(nh);
      acu.over = Object.assign({}, acu.over);
      acu.over[nc] = {h:nh, u:jt2.u, e:jt2.e, g:ng};
      acu.del = acu.del.filter(function(x){ return x !== nc; });
    }else{
      if(acu.add.some(function(a){ return a.c === nc; })){ toast('이미 있는 한자예요'); return; }
      var jt3 = qHjSplitCe(nh);
      acu.add.push({c:nc, h:nh, u:jt3.u, e:jt3.e, g:ng});
    }
    QST.open.hjAdd = false;
    QST.open.hjGroups['add'] = true;
    QST.noKeep = true;
    return qHanjaSave(acu, '한자를 추가했어요 — 아이 앱에 바로 반영돼요');
  }
  if(act === 'hj-reset'){
    if(!window.confirm('한자 목록을 처음(150자)으로 되돌릴까요?\n고친 훈음·지운 한자·추가한 한자가 모두 없어져요.')) return;
    return qHanjaSave({over:{}, del:[], add:[]}, '한자 목록을 처음으로 되돌렸어요');
  }

  /* #153 보강 — 시간 버튼(+5m…)처럼 칭찬·차감 P 버튼도 지금 숫자에 더한다 (5P 두 번 = 10P, 50P+30P = 80P) */
  if(act === 'fill'){
    var t = $('qawardP');
    if(t){
      var add = Math.max(0, Number(el.dataset.v) || 0);
      var now = parseInt(String(t.value || '').replace(/[^0-9]/g, ''), 10);
      if(!isFinite(now)) now = 0;
      t.value = Math.min(9999, now + add);
      t.focus();
      try{ t.setSelectionRange(String(t.value).length, String(t.value).length); }catch(e){}
      el.classList.add('tap'); setTimeout(function(){ el.classList.remove('tap'); }, 180);
    }
    return;
  }

  /* #156 ⭐ 즐겨찾기 — 누르면 P·이유만 채운다(보내지 않음: ➕ 주기를 한 번 더 눌러야 실제로 들어간다) */
  if(act === 'fav-use'){
    var fu = qFavs()[Number(el.dataset.i) || 0];
    if(!fu) return;
    var fp = $('qawardP'), fw = $('qawardWhy');
    if(fp) fp.value = String(fu.pts);
    if(fw) fw.value = fu.label.slice(0,30);
    el.classList.add('tap'); setTimeout(function(){ el.classList.remove('tap'); }, 220);
    toast('⭐ ' + fu.label + ' ' + qNum(fu.pts) + 'P — ➕ 주기만 누르면 돼요');
    return;
  }
  if(act === 'fav-add'){
    var fpts = Math.abs(qNumVal('qawardP'));
    var flab = (qVal('qawardWhy')||'').trim().slice(0,30);
    if(!fpts){ toast('포인트(P)를 먼저 적어 주세요'); return; }
    if(!flab){ toast('이유를 적어 주세요 (예: 리드인)'); return; }
    var flist = qFavs().filter(function(f){ return !(f.label === flab && f.pts === fpts); });
    flist.push({label:flab, pts:Math.min(9999, fpts)});
    if(flist.length > 12) flist = flist.slice(flist.length - 12);
    qFavsWrite(flist);
    toast('⭐ ' + flab + ' ' + qNum(fpts) + 'P를 즐겨찾기에 담았어요');
    return renderQuest();
  }
  if(act === 'fav-del'){
    var fdi = Number(el.dataset.i) || 0;
    var fcur = qFavs();
    if(!fcur[fdi]) return;
    var fgone = fcur[fdi].label;
    fcur.splice(fdi, 1);
    qFavsWrite(fcur);
    toast('⭐ ' + fgone + ' 즐겨찾기에서 뺐어요');
    return renderQuest();
  }

  if(act === 'req-ok' || act === 'req-custom'){
    var pts = act === 'req-ok' ? Number(el.dataset.pts)||0 : qNumVal('qreqp-' + id);
    if(!pts){ toast('포인트를 적어 주세요'); return; }
    return qApply('request', {id:id, status:'ok', award:pts, say:qVal('qsay-' + id), memo:qReqMemo(id)}, '+' + pts + 'P 승인!');
  }
  if(act === 'req-no'){
    return qApply('request', {id:id, status:'no', award:0, say:qVal('qsay-' + id), memo:qReqMemo(id)}, '신청을 거절로 정리했어요');
  }
  /* #188 🍚 밥 — 50 / 100 / 150P 칩을 탭해 점수를 바꾸고 ✅ 로 그 점수만큼 지급한다.
     칩을 누를 때는 서버로 아무것도 보내지 않고(버튼 상태만), ✅ 를 누를 때 한 번만 승인한다. */
  if(act === 'meal-pick'){
    var mp = Math.round(Number(el.dataset.pts) || 0);
    if(Q_MEAL_PTS.indexOf(mp) < 0) return;
    var mcard = el.closest('[data-meal]');
    if(!mcard) return;
    [].forEach.call(mcard.querySelectorAll('.qmeal-chip'), function(b){
      var on = b === el;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var mok = mcard.querySelector('[data-qact="meal-ok"]');
    if(mok){ mok.dataset.pts = String(mp); mok.textContent = '✅ 확인 · +' + qNum(mp) + 'P'; }
    QST.mealPick = QST.mealPick || {};
    QST.mealPick[String(el.dataset.id || '')] = mp;
    return;
  }
  if(act === 'meal-ok'){
    var mId = String(el.dataset.id || '');
    var mPts = Math.round(Number(el.dataset.pts) || 0);
    if(Q_MEAL_PTS.indexOf(mPts) < 0) mPts = 100;
    var mList = ((QST.state && QST.state.pointRequests) || []).filter(function(r){ return r && String(r.id) === mId; });
    if(!mId || !mList.length){ toast('이미 처리된 요청이에요 — ↻ 로 새로 받아 볼게요'); return qLoad(true); }
    var mRow = mList[0];
    if(QST.mealPick) delete QST.mealPick[mId];
    return qApply('request', {id:mId, status:'ok', award:mPts, say:'', memo:mRow.memo || ('🍚 밥 ' + mPts + 'P')},
                 '✅ 밥 ' + mPts + 'P 확인!');
  }
  /* #175 🌿 생활 루틴 · 🌙 자러가요 확인 — 같은 타일을 여러 번 누른 것은 차례로 승인하고,
     🌙 은 승인 뒤 goal.sleepLog 에 날짜별 취침 시각을 남긴다. */
  if(act === 'life-ok' || act === 'life-no'){
    var lk = String(el.dataset.life || '');
    /* #182 — 아이가 취소한 건은 '모두 확인'에서도 빼기(엄마 몰래 +P 되지 않게) */
    var lpend = qReqWait(((QST.state && QST.state.pointRequests) || []).filter(function(r){
      return r && r.status === 'pending' && qLifeKind(r) === lk;
    }));
    if(!lpend.length){ toast('이미 처리된 요청이에요 — ↻ 로 새로 받아 볼게요'); return qLoad(true); }
    if(QST.lifeBusy) return;
    QST.lifeBusy = true;
    try{
      var totalP = 0, sleepInfo = null;
      var isOk = act === 'life-ok';
      var reqJobs = [];
      for(var li = 0; li < lpend.length; li++){
        var lr = lpend[li];
        var lp = Math.max(0, Math.round(Number(lr.want) || 0));
        reqJobs.push({id:lr.id, status:isOk ? 'ok' : 'no', award:isOk ? lp : 0,
                      say:'', memo:lr.memo || qLifeLabel(lr)});
        if(isOk){
          totalP += lp;
          if(qLifeKind(lr) === 'sleep'){
            sleepInfo = {date:String(lr.lifeDate || qIsoDay(lr.at) || '').slice(0, 10),
                         time:String(lr.lifeHM || '').slice(0, 5) || qHHMM(lr.at), pts:lp};
          }
        }
      }
      /* #198 낙관적 반영 — 누르는 즉시 목록에서 빠지고 포인트가 반영된다. 서버 저장은 뒤에서 직렬로. */
      var stRef = QST.state;
      reqJobs.forEach(function(pl){ qOptRequest(stRef, pl); });
      var sleepGoal = null;
      if(isOk && sleepInfo){
        var slog = qSleepLog().filter(function(x){ return x.date !== sleepInfo.date; });
        slog.push({date:sleepInfo.date, time:sleepInfo.time, pts:sleepInfo.pts});
        slog.sort(function(a, b){ return String(a.date).localeCompare(String(b.date)); });
        if(slog.length > 400) slog = slog.slice(slog.length - 400);
        sleepGoal = Object.assign({}, stRef.goal || {});
        sleepGoal.sleepLog = slog;
        stRef.goal = qCloneJSON(sleepGoal);
      }
      var lseq = qNextMutSeq();
      renderQuest();
      toast(isOk
        ? (totalP > 0 ? '✅ 생활 루틴 ' + reqJobs.length + '개 확인 · +' + qNum(totalP) + 'P'
                      : '✅ 생활 루틴 ' + reqJobs.length + '개를 기록했어요')
        : ('↩️ 생활 루틴 ' + reqJobs.length + '개를 넘겼어요 (포인트 없음)'));
      qQueueTask(function(){
        if(!CLOUD.session) return null;
        var chain = Promise.resolve();
        reqJobs.forEach(function(pl){
          chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'request', p_payload:pl}); });
        });
        if(sleepGoal) chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'settings', p_payload:{goal:sleepGoal}}); });
        return chain.then(function(j){
          if(j && j.state && lseq === (QST.mutSeq || 0) && QST.state === stRef){
            QST.state = j.state; QST.rev = j.rev || 0; QST.at = Date.now(); QST.err = '';
            qRenderAdopt();
          }
          return j;
        }, function(e){ qErrToast(e); });
      });
    } finally { QST.lifeBusy = false; }
    return;
  }
  /* #176 🌿 묶인 생활 루틴 — 누른 시각 1건만 넘기기(취소). 나머지 건은 그대로 남아 ✅ 모두 확인할 수 있다.
     아이 앱과도 같은 pointRequests 라서 여기서 넘기면 퀘스트의 ⏳ 배지에서도 함께 빠진다. */
  if(act === 'life-skip'){
    var skipId = String(el.dataset.id || '');
    var skList = ((QST.state && QST.state.pointRequests) || []).filter(function(r){ return r && String(r.id) === skipId; });
    if(!skipId || !skList.length){ toast('이미 처리된 요청이에요 — ↻ 로 새로 받아 볼게요'); return qLoad(true); }
    var sk = skList[0];
    return qApply('request', {id:skipId, status:'no', award:0, say:'', memo:sk.memo || qLifeLabel(sk)},
                 '↩ ' + qLifeLabel(sk) + ' 1건 넘겼어요');
  }
  /* ══ #190 ↩ 취소 — 오늘 완료한 생활 루틴(칭찬포인트 포함)을 바로 되돌리고 포인트도 회수 ══
     아이 앱(v3.6.42)에서 생활 루틴을 누르면 바로 완료(status:'ok' · auto)되고 포인트가 들어가므로,
     엄마가 '아니다' 싶을 때: ① 지급한 만큼 포인트 차감(quest_mom_apply 'award' 음수)
       ② 그 기록을 status:'no' 로 되돌리기(quest_mom_apply 'request' — 아이 타일도 다시 안 한 상태로) */
  if(act === 'life-undo'){
    var urid = String(id || '');
    var ulist = ((QST.state && QST.state.pointRequests) || []).filter(function(r){ return r && String(r.id) === urid; });
    if(!urid || !ulist.length || ulist[0].status !== 'ok'){ toast('이미 취소됐어요 — ↻ 로 새로 받아 볼게요'); return qLoad(true); }
    var ur = ulist[0];
    if(QST.lifeBusy) return;
    var ulab = qLifeLabel(ur);
    var uwhen = String(ur.lifeAt || '').trim() || qLifeWhenText(ur);
    var upts = qLifeAward(ur);
    var ucur = Math.round(Number((QST.state && QST.state.points) || 0));
    var uafter = Math.max(0, ucur - upts);
    var umsg = '‘' + ulab + (uwhen ? ' (' + uwhen + ')' : '') + '’ 완료를 취소할까요?\n\n'
      + '· 포인트 −' + qNum(upts) + 'P  (' + qNum(ucur) + 'P → ' + qNum(uafter) + 'P)'
      + (ucur < upts ? '\n  (잔액이 모자라 0P에서 멈춰요)' : '') + '\n'
      + '· 아이 앱 생활 루틴 타일도 다시 안 한 상태로 돌아가요.';
    if(!window.confirm(umsg)) return;
    QST.lifeBusy = true;
    try{
      var undoId = 'undolife' + urid;
      var alreadyU = false;
      (Array.isArray(QST.state.history) ? QST.state.history : []).forEach(function(h){ if(h && String(h.id || '') === undoId) alreadyU = true; });
      var doAw = upts > 0 && !alreadyU;
      var awJob = doAw ? {delta:-upts, label:'↩️ 생활 루틴 취소 · ' + ulab, id:undoId} : null;
      var reqJob = {id:urid, status:'no', award:0, say:'', memo:ur.memo || ulab};
      /* #198 낙관적 반영 — 화면에서 바로 빼고 포인트 차감, 저장은 뒤에서 직렬로 */
      var stRef = QST.state;
      if(awJob) qOptAward(stRef, awJob.delta, awJob.label, awJob.id);
      qOptRequest(stRef, reqJob);
      var useq = qNextMutSeq();
      renderQuest();
      toast('↩️ ' + ulab + ' 완료 취소' + (upts > 0 ? ' · 포인트 −' + qNum(upts) + 'P' : ''));
      qQueueTask(function(){
        if(!CLOUD.session) return null;
        var chain = Promise.resolve();
        if(awJob) chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'award', p_payload:awJob}); });
        chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'request', p_payload:reqJob}); });
        return chain.then(function(j){
          if(j && j.state && useq === (QST.mutSeq || 0) && QST.state === stRef){
            QST.state = j.state; QST.rev = j.rev || 0; QST.at = Date.now(); QST.err = '';
            qRenderAdopt();
          }
          return j;
        }, function(e){ qErrToast(e); });
      });
    } finally { QST.lifeBusy = false; }
    return;
  }
  /* ↩️ 초기화 — 칭찬·차감의 포인트 칸과 이유 칸을 함께 비웁니다 (아이도 다이어리도 같은 버튼) */
  if(act === 'award-reset'){
    var apr = $('qawardP'); if(apr) apr.value = '';
    var awr = $('qawardWhy'); if(awr) awr.value = '';
    QST.noKeep = true;   /* #158 일부러 비우는 칸은 다시 그려도 되살리지 않는다 */
    toast('칭찬·차감 칸을 비웠어요');
    return;
  }
  if(act === 'award-sign'){
    /* #174 ± — 모바일 키패드에 마이너스가 없어도 차감을 만들 수 있게 부호를 바꿔 준다 */
    var sp = $('qawardP');
    if(!sp) return;
    var sn = Math.round(Number(sp.value));
    if(!isFinite(sn) || sn === 0){ toast('포인트를 먼저 적어 주세요'); try{ sp.focus(); }catch(e){} return; }
    sp.value = String(-sn);
    return;
  }
  if(act === 'award'){
    /* #174 포인트 칸에 -300 처럼 마이너스를 적으면 차감 — ➖ 차감 버튼은 없앴다 */
    var raw = qNumVal('qawardP');
    if(!raw){ toast('포인트를 적어 주세요 (차감은 -300 처럼)'); return; }
    var sign = raw < 0 ? -1 : 1;
    var v = Math.min(9999, Math.abs(raw));
    var why = (qVal('qawardWhy')||'').trim();
    var label = (sign > 0 ? '🌟 엄마 칭찬' : '➖ 엄마 차감') + (why ? ' · ' + why : '');
    /* 폴링이 적던 값을 되살리므로, 보낸 뒤에는 칸을 직접 비운다(같은 포인트를 두 번 주는 사고 방지) */
    var ap0 = $('qawardP'), aw0 = $('qawardWhy');
    if(ap0) ap0.value = '';
    if(aw0) aw0.value = '';
    QST.noKeep = true;   /* #158 보낸 뒤에는 칸을 비운 채로 둔다(같은 포인트 두 번 주기 방지) */
    return qApply('award', {delta: sign * v, label: label}, (sign>0?'+':'−') + v + 'P 반영!');
  }
  /* #182 💬 오늘의 한 마디 — 주제 칩 · 문장 고르기 · 오늘 문장으로 보내기 · 자동 순환으로 */
  if(act === 'aff-theme'){
    QST.affTheme = Math.max(0, Math.min(Q_AFFIRM_THEMES.length - 1, Number(el.dataset.i) || 0));
    QST.noKeep = true;
    return renderQuest();
  }
  if(act === 'aff-pick'){
    QST.affPick = String(el.dataset.tx || '');
    QST.noKeep = true;
    return renderQuest();
  }
  if(act === 'aff-send'){
    var atxt = String(QST.affPick || '').trim();
    if(!atxt){ toast('문장을 먼저 골라 주세요'); return; }
    var ag = Object.assign({}, (QST.state && QST.state.goal) || {});
    ag.affirm = {day: qIsoDay(Date.now()), text: atxt};
    QST.affPick = ''; QST.noKeep = true;
    return qApply('settings', {goal:ag}, '💬 오늘 문장을 아이에게 보냈어요');
  }
  if(act === 'aff-clear'){
    var cg = Object.assign({}, (QST.state && QST.state.goal) || {});
    delete cg.affirm;
    QST.affPick = ''; QST.noKeep = true;
    return qApply('settings', {goal:cg}, '🔄 자동 순환으로 돌아갔어요');
  }
  if(act === 'note-save'){ QST.noKeep = true; return qApply('settings', {momNote: qVal('qnote').trim().slice(0,70)}, '엄마의 한마디를 저장했어요'); }
  if(act === 'note-clear'){
    var n0 = $('qnote'); if(n0) n0.value = '';
    QST.noKeep = true;
    return qApply('settings', {momNote: ''}, '한마디를 비웠어요');
  }
  if(act === 'settings-save'){
    var target = Math.max(10, Math.min(10000000, qNumVal('qgoal') || 300));
    var wp = Math.max(1, Math.min(100, qNumVal('qwp') || 10));
    var title = (qVal('qgt')||'').trim() || '🏝️ 오키나와 포인트';
    /* 🀄 한자 목록(goal.hanja)은 이 저장에서 지우지 않고 그대로 다시 보냅니다 */
    var gsave = Object.assign({}, (QST.state && QST.state.goal) || {});
    gsave.title = title; gsave.target = target;
    QST.noKeep = true;   /* #158 저장한 값(서버가 다듬은 값)을 그대로 보여 준다 */
    return qApply('settings', {goal:gsave, wordPts:wp}, '설정을 저장했어요');
  }
  /* #161 포인트 내역은 삭제하지 않는다(사용자 요청) — hist-del 동작을 두지 않음 */
  if(act === 'app-ok'){
    var wp2 = Number((QST.state && QST.state.wordPts) || 10);
    return qApply('appeal', {id:id, status:'ok', delta:wp2, word:(function(){ var l=QST.state.appeals||[]; for(var i=0;i<l.length;i++) if(l[i].id===id) return l[i].word||''; return ''; })()}, '항의를 인정했어요 (+' + wp2 + 'P)');
  }
  if(act === 'app-no'){ return qApply('appeal', {id:id, status:'retry', delta:0}, '다시 도전으로 정리했어요'); }

  if(act === 'unit-toggle'){
    var uk = el.dataset.k || '';
    QST.open.units[uk] = !QST.open.units[uk];
    return renderQuest();
  }
  if(act === 'unit-hide'){
    var hbook = el.dataset.book, hunit = el.dataset.unit || '';
    var toHide = el.dataset.hidden !== '1';
    var wl = (QST.state.words||[]).map(function(w){
      var b = w.book || 'pathways';
      if(b === hbook && (w.unit||'') === hunit){
        var c = {}; for(var k in w) if(Object.prototype.hasOwnProperty.call(w,k)) c[k] = w[k];
        if(toHide) c.hidden = true; else delete c.hidden;
        return c;
      }
      return w;
    });
    return qApply('words', {words:wl}, toHide ? "'" + (hunit || '묶음 없음') + "' 묶음을 숨겼어요 — 아이 앱에서 빠져요" : "'" + (hunit || '묶음 없음') + "' 묶음을 다시 보이게 했어요");
  }
  if(act === 'unit-del'){
    var book = el.dataset.book, unit = el.dataset.unit || '';
    var list = (QST.state.words||[]).filter(function(w){
      var b = w.book || 'pathways';
      return b === book && (w.unit||'') === unit;
    });
    if(!list.length) return;
    if(!window.confirm("'" + (unit || '묶음 없음') + "' 단어 " + list.length + "개를 지울까요?")) return;
    var keep = (QST.state.words||[]).filter(function(w){
      var b = w.book || 'pathways';
      return !(b === book && (w.unit||'') === unit);
    });
    /* #196 — 삭제한 묶음을 goal.delUnits("책|묶음")에 남긴다 — 아이 앱(v3.6.48+)이 내장 단위를 되살리지 않게 */
    var gU = Object.assign({}, (QST.state && QST.state.goal) || {});
    var duU = qGoalDelUnits(gU).slice();
    var ukU = qDeckUnitKey(book, unit);
    if(duU.indexOf(ukU) < 0) duU.push(ukU);
    gU.delUnits = duU;
    return qDeckSave196(gU, keep, '묶음을 지웠어요', true);
  }
  if(act === 'word-del'){
    var keep2 = (QST.state.words||[]).filter(function(w){ return w.id !== id; });
    var wdel = null;
    (QST.state.words||[]).forEach(function(w){ if(!wdel && w.id === id) wdel = w; });
    if(!wdel) return qApply('words', {words:keep2}, '단어를 지웠어요');
    /* #196 — 지운 단어를 goal.delWords("책|단어")에 남긴다 */
    var gW = Object.assign({}, (QST.state && QST.state.goal) || {});
    var dwW = qGoalDelWords(gW).slice();
    var wk = qDeckWordKey(wdel.book, wdel.w);
    if(dwW.indexOf(wk) < 0) dwW.push(wk);
    gW.delWords = dwW;
    return qDeckSave196(gW, keep2, '단어를 지웠어요', true);
  }
  if(act === 'word-add'){
    var book2 = el.dataset.book;
    var unit = (qVal('qunit-' + book2)||'').trim() || '새 묶음';
    var raw = qVal('qdeck-' + book2) || '';
    if(!raw.trim()){ toast('단어를 붙여넣어 주세요'); return; }
    var cur = (QST.state.words||[]).slice();
    var have = {};
    cur.forEach(function(w){ if((w.book||'pathways') === book2) have[qNorm(w.w)] = 1; });
    var added = 0, addedKeys = [];
    raw.split(/\r?\n/).forEach(function(line){
      if(!line.trim()) return;
      var parts = line.split('|').map(function(x){ return x.trim(); });
      if(!parts[0]) return;
      var key = qNorm(parts[0]);
      if(have[key]) return;
      have[key] = 1;
      var w = parts[0], p = '', d = '', e = '';
      if(parts.length >= 3){ p = parts[1]||''; d = parts[2]||''; e = parts[3]||''; }
      else { d = parts[1]||''; }
      cur.push({id:qNewId(), w:w, p:p, d:d, e:e, book:book2, unit:unit});
      addedKeys.push(qDeckWordKey(book2, w));
      added++;
    });
    if(!added){ toast('새 단어가 없어요 (이미 있는 단어)'); return; }
    QST.noKeep = true;   /* #158 넣은 단어 칸은 비운다 */
    /* #196 — 다시 넣는 묶음·단어는 톰스톤(delUnits · delWords)에서 뺀다 */
    var gA = Object.assign({}, (QST.state && QST.state.goal) || {});
    var duA0 = qGoalDelUnits(gA), dwA0 = qGoalDelWords(gA);
    var ukA = qDeckUnitKey(book2, unit);
    var duA = duA0.filter(function(k){ return k !== ukA; });
    var dwA = dwA0.filter(function(k){ return addedKeys.indexOf(k) < 0; });
    if(duA.length !== duA0.length || dwA.length !== dwA0.length){
      gA.delUnits = duA; gA.delWords = dwA;
      return qDeckSave196(gA, cur, added + '개 단어를 넣었어요', true);
    }
    return qApply('words', {words:cur}, added + '개 단어를 넣었어요');
  }
  /* #181 🎨 미션별 6색 — 줄 왼쪽의 작은 동그라미를 누르면 그 옆에 6색 팔레트 팝오버가 뜨고,
     고른 색으로 바로 바뀐다(전에는 누를 때마다 한 칸씩 순환). 저장 전에는 이 기기에만 담아 두고
     (QST.colorOv·binColOv), ‘저장’을 누를 때 서버로 보낸다. */
  if(act === 'mis-color' || act === 'bin-color'){
    qColPopOpen(el);
    return;
  }
  /* 📋 오늘의 미션 지우기 — 누르는 즉시 목록에서 빠지고 서버에 저장된다.
     id 없는 옛 미션도 지울 수 있게 화면에 그린 순서(data-ord)를 함께 본다. */
  if(act === 'mis-del'){
    /* #161 저장 전 초안 줄은 서버를 건드리지 않고 이 기기에서만 지운다 */
    var draftId = el.dataset.draftId || '';
    if(draftId){
      QST.draftMissions = (QST.draftMissions||[]).filter(function(d){ return String(d.id) !== String(draftId); });
      if(QST.draftVals) delete QST.draftVals[draftId];
      if(!QST.draftMissions.length) QST.misDirty = false;
      renderQuest();
      toast('새 미션 줄을 지웠어요 (저장 전)');
      return;
    }
    var msAll = (QST.state.missions||[]).slice();
    var ord = el.dataset.ord;
    var ms = msAll.filter(function(m, i){
      if(id) return String(m.id) !== String(id);
      return String(i) !== String(ord);
    });
    if(ms.length === msAll.length){
      toast('이 미션을 찾지 못했어요 — ↻ 새로고침 뒤 다시 지워 주세요');
      return qLoad(true);
    }
    if(id && QST.misUn && QST.misUn[String(id)]) delete QST.misUn[String(id)];
    return qApply('missions', {missions:qMisOrdered(ms)}, '미션을 지웠어요');
  }
  /* #171 📦 — 오늘의 미션을 📦 미션 임시보관함으로 내린다(내일·주말로 미룰 때).
     저장된 미션은 [미션 저장] → [보관함 저장] 두 번에 나눠 보내고,
     저장 전 초안 줄(✏️)은 이 기기에서만 보관함으로 옮긴다. */
  if(act === 'mis-bin'){
    var bDraftId = el.dataset.draftId || '';
    if(QST.misBusy) return;
    var bTitle = '', bPts = MIS_PTS_DEFAULT, bPick = null, bKid = '', bColor = 'purple';
    if(bDraftId){
      bTitle = (qVal('qmis-t-' + bDraftId) || '').replace(/\s+/g, ' ').trim();
      bPts = Math.max(1, Math.min(999, qNumVal('qmis-p-' + bDraftId) || MIS_PTS_DEFAULT));
      bColor = qColorOfKey(String(bDraftId));   /* #180 고른 색을 보관함에 그대로 가져간다 */
      if(!bTitle){
        toast('미션 이름을 먼저 적어 주세요');
        var bIn0 = $('qmis-t-' + bDraftId); if(bIn0){ try{ bIn0.focus(); }catch(e){} }
        return;
      }
    }else{
      var bArr = QST.state.missions || [];
      var bOrd = Number(el.dataset.ord);
      var bId = String(id || '');
      bPick = bArr.filter(function(m, i){
        if(bId) return String(m.id || '') === bId;
        return String(i) === String(bOrd);
      })[0];
      if(!bPick){ toast('미션을 찾지 못했어요 — ↻ 로 새로 받아 볼게요'); return qLoad(true); }
      if(bId && QST.misUn && QST.misUn[bId]) delete QST.misUn[bId];
      var bsIdx = bArr.indexOf(bPick);
      bKid = bPick.id || ('idx' + (bsIdx < 0 ? 0 : bsIdx));
      bTitle = (qVal('qmis-t-' + bKid) || bPick.title || '').replace(/\s+/g, ' ').trim();
      bPts = Math.max(1, Math.min(999, qNumVal('qmis-p-' + bKid) || Number(bPick.pts) || MIS_PTS_DEFAULT));
      bColor = qMisColor(bPick, bsIdx);
      if(!bTitle){ toast('미션 이름을 먼저 적어 주세요'); return; }
    }
    /* #181 내린 미션도 보관함에서 그 색 영역의 맨 위로(같은 색이 없으면 맨 끝) */
    var binNext = qBinCollect();
    qInsByColor(binNext, {
      id:'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), title:bTitle, pts:bPts, color:bColor, folder:'etc'
    }, bColor);
    QST.misBusy = true;
    var keepMs = null;
    try{
      if(bDraftId){
        QST.draftMissions = (QST.draftMissions || []).filter(function(d){ return String(d.id) !== String(bDraftId); });
        if(QST.draftVals) delete QST.draftVals[bDraftId];
        if(!QST.draftMissions.length && !QST.misOrder) QST.misDirty = false;
      }else{
        keepMs = [];
        qMisOrdered(QST.state.missions || []).forEach(function(m){
          if(m === bPick) return;
          var sIdx2 = (QST.state.missions || []).indexOf(m);
          var kid2 = m.id || ('idx' + (sIdx2 < 0 ? 0 : sIdx2));
          var ti2 = qVal('qmis-t-' + kid2);
          var pp2 = qNumVal('qmis-p-' + kid2);
          var o2 = {}; for(var k2 in m) if(Object.prototype.hasOwnProperty.call(m, k2)) o2[k2] = m[k2];
          o2.id = m.id || ('m' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4));
          o2.title = (ti2 || m.title || '새 미션').slice(0, 60);
          o2.pts = Math.max(1, Math.min(999, pp2 || m.pts || 20));
          o2.color = qMisColor(m, sIdx2);   /* #180 남은 미션의 색도 함께 보존 */
          if(o2.openAt === undefined) o2.openAt = null;
          if(o2.clearedAt === undefined) o2.clearedAt = null;
          if(o2.pendingAt === undefined) o2.pendingAt = null;
          keepMs.push(o2);
        });
        QST.misOrder = null;
      }
      QST.open.bin = true;   /* 내린 미션이 보관함에 보이게 */
      QST.binFoldOpen = QST.binFoldOpen || {}; QST.binFoldOpen.etc = true;   /* #205 기본 접힘이라 내린 미션이 들어간 📥 미정 폴더도 펼쳐 둔다 */
      qBinUiWrite();
      /* #198 낙관적 반영 — 화면에서 바로 옮기고 서버 저장은 뒤에서(직렬 큐: missions → settings) */
      var bGoal = Object.assign({}, (QST.state && QST.state.goal) || {});
      qBinApplyFoldersToGoal(bGoal);
      bGoal.misBin = (binNext || []).map(function(x){
        return {id:String(x.id), title:String(x.title || '').slice(0, 60),
                pts:Math.max(1, Math.min(999, Math.round(Number(x.pts) || MIS_PTS_DEFAULT))),
                color:qMisColNorm(x.color) || 'purple',
                folder:qBinCleanFolder(x.folder, bGoal.misFolders, bGoal.misDaysOff || [])};
      });
      /* #180 — 내린 미션은 misColors 에서도 빠지게 함께 보낸다(남은 미션 색은 그대로) */
      if(keepMs) bGoal.misColors = qMisColorsFrom(keepMs);
      var bStRef = QST.state;
      if(keepMs) qOptMissions(bStRef, {missions: keepMs});
      bStRef.goal = qCloneJSON(bGoal);
      QST.binDrafts = []; QST.binDirty = false; QST.binColOv = {}; QST.binFoldOv = {}; QST.binFoldEdit = null;
      var bSeq = qNextMutSeq();
      renderQuest();
      toast('📦 ‘' + bTitle + '’ — 미션 임시보관함으로 내렸어요');
      qQueueTask(function(){
        if(!CLOUD.session) return null;
        var chain = Promise.resolve();
        if(keepMs) chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'missions', p_payload:{missions:keepMs}}); });
        chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'settings', p_payload:{goal:bGoal}}); });
        return chain.then(function(j){
          if(j && j.state && bSeq === (QST.mutSeq || 0) && QST.state === bStRef){
            QST.state = j.state; QST.rev = j.rev || 0; QST.at = Date.now(); QST.err = '';
            qRenderAdopt();
          }
          return j;
        }, function(e){ qErrToast(e); });
      });
    } finally { QST.misBusy = false; }
    return;
  }
  /* ✅ 완료 — 엄마가 직접 미션을 완료 처리한다(아이 확인 대기를 기다리지 않음).
     서버 `mission_ok` + `direct:true` 가 포인트 지급 + '✉️ 비밀미션 · 제목' 내역 + clearedAt(오늘) 을 한 번에 한다.
     이미 clearedAt 이 있으면 서버가 'mission already cleared' 로 막아 포인트가 두 번 들어가지 않는다. */
  if(act === 'mis-done'){
    var mmDone = (QST.state.missions||[]).filter(function(m){ return String(m.id||'') === String(id); })[0];
    if(!mmDone){ toast('미션을 찾지 못했어요 — ↻ 로 새로 받아 볼게요'); return qLoad(true); }
    if(mmDone.clearedAt){ toast('이미 완료된 미션이에요'); return; }
    if(QST.misBusy) return;
    /* #165 historyId — 나중에 '↩️ 확인 취소'할 때 지급한 그 줄을 정확히 찾아 빼기 위한 표.
       'mok' + d(엄마 직접) + 미션id + 시각 */
    var hidDone = 'mokd' + String(mmDone.id || '') + Date.now().toString(36);
    /* #198 — 화면에 바로(낙관적) 반영하고 저장은 직렬 큐로. 응답 뒤 편지함 ‘확인함’ 줄만 붙인다 */
    var pDone = qApply('mission_ok', {id: mmDone.id, direct: true, historyId: hidDone},
      '✅ ' + (mmDone.title||'미션') + ' · +' + qNum(Math.round(Number(mmDone.pts)||0)) + 'P — 클리어(회색)로 남겼어요 · 🔄 완료 리셋 전까지 그대로');
    pDone && pDone.then && pDone.then(function(){ if(!QST.err){ qMisJustPaid(mmDone.id); renderQuest(); } });
    return;
  }
  /* ✅ 확인 — 아이가 누른 확인 대기 미션을 엄마가 최종 승인한다.
     서버(quest_mom_apply 'mission_ok')가 한 번에 ① 포인트 지급 + '✉️ 비밀미션 · 제목' 내역(#160 화면에선 '📋 오늘의 미션')
     ② 미션을 지우지 않고 clearedAt(오늘)로 남긴다(#161 — 엄마가 🔄 리셋·🧹 정리로 직접 비운다).
     #186 — 아이 앱은 clearedAt 이 있으면 날짜가 바뀌어도 계속 클리어로 보여 준다(자동 리셋 없음).
     그래서 다이어리·퀘스트 양쪽 📜 내역에 그대로 남고, 아이 앱에는 클리어로 보인다.
     버튼을 두 번 눌러도 이미 pendingAt 이 없어 포인트가 두 번 들어가지 않는다(QST.misBusy 로 한 번 더 막는다). */
  if(act === 'mis-ok'){
    var mmOk = (QST.state.missions||[]).filter(function(m){ return String(m.id||'') === String(id) && qMisPend(m); })[0];
    if(!mmOk){ toast('이미 처리된 미션이에요 — ↻ 로 새로 받아 볼게요'); return qLoad(true); }
    if(QST.misBusy) return;
    var hidOk = 'mokk' + String(mmOk.id || '') + Date.now().toString(36);   /* #165 k = 아이가 올린 확인 */
    /* #198 — 화면에 바로(낙관적) 반영하고 저장은 직렬 큐로. 응답 뒤 편지함 ‘확인함’ 줄만 붙인다 */
    var pOk = qApply('mission_ok', {id: mmOk.id, historyId: hidOk},
      '✅ ' + (mmOk.title||'미션') + ' · +' + qNum(Math.round(Number(mmOk.pts)||0)) + 'P — 클리어(회색)로 남겼어요 · 🔄 완료 리셋 전까지 그대로');
    pOk && pOk.then && pOk.then(function(){ if(!QST.err){ qMisJustPaid(mmOk.id); renderQuest(); } });
    return;
  }
  /* ══ #166 📦 미션 임시보관함 — 담아 두기·고치기·지우기·오늘로 올리기 ══ */
  if(act === 'bin-add'){
    QST.open.bin = true;
    var addF = String(el.dataset.f || 'etc');
    if(!qBinFolderById(addF)) addF = 'etc';
    var bl = qBinDrafts();
    var nbid = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
    bl.push({id:nbid, title:'', pts:MIS_PTS_DEFAULT, folder:addF});
    if(addF !== 'etc' || QST.binFoldOpen){ QST.binFoldOpen = QST.binFoldOpen || {}; QST.binFoldOpen[addF] = true; }
    qBinUiWrite();   /* #205 박스·폴더 펼침 상태를 최근에 본 상태로 기억 */
    renderQuest();
    var nb = $('qbin-t-' + nbid);
    if(nb){ try{ nb.focus(); nb.select(); }catch(e){} try{ nb.scrollIntoView({block:'center'}); }catch(e){} }
    return;
  }
  /* #200 📦 폴더 접기/펼치기 · 폴더 고르기 시트 · 폴더 삭제 · 폴더 추가 */
  if(act === 'bin-tfold'){
    var tf = String(el.dataset.f || '');
    if(!tf) return;
    QST.binFoldOpen = QST.binFoldOpen || {};
    QST.binFoldOpen[tf] = (el.getAttribute('aria-expanded') !== 'true');
    qBinUiWrite();   /* #205 폴더 접힘/펼침을 최근에 본 상태로 기억 */
    return renderQuest();
  }
  /* #202 📋 폴더째 오늘의 미션으로 옮기기(⬆⬆) · #201 📁 칩 시트(bin-fpick)는 없앴다 — 폴더 옮기기는 드래그앤드롭 */
  if(act === 'bin-fmove'){ qBinFolderMoveSheet(String(el.dataset.f || '')); return; }
  if(act === 'bin-fdel'){ qBinFolderDelete(String(el.dataset.f || '')); return; }
  if(act === 'bin-fadd-open'){ qBinFolderAddSheet(); return; }
  if(act === 'bin-del'){
    var bdel = String(id || '');
    var isDraftDel = (QST.binDrafts || []).some(function(d){ return String(d.id) === bdel; });
    if(isDraftDel){
      QST.binDrafts = (QST.binDrafts || []).filter(function(d){ return String(d.id) !== bdel; });
      if(!QST.binDrafts.length) QST.binDirty = false;
      renderQuest();
      toast('보관함 새 줄을 지웠어요 (저장 전)');
      return;
    }
    var restBin2 = qBinCollect().filter(function(x){ return String(x.id) !== bdel; });
    return qBinSave(restBin2, '보관함에서 지웠어요', true);
  }
  if(act === 'bin-save'){ return qBinSave(qBinCollect(), '보관함을 저장했어요'); }
  /* ⬆ 오늘로 — 보관함의 미션을 📋 오늘의 미션에 넣고 바로 저장(보관함에서는 빠짐).
     10개가 가득 차 있으면 넣지 않고 알려 준다. */
  if(act === 'bin-move'){
    var bmv = String(id || '');
    var allBin = qBinCollect();
    var pick = null;
    allBin.forEach(function(x){ if(!pick && String(x.id) === bmv) pick = x; });
    if(!pick){
      var emptyDraft = (QST.binDrafts || []).some(function(d){ return String(d.id) === bmv; });
      if(emptyDraft){
        toast('미션 이름을 먼저 적어 주세요');
        var ei = $('qbin-t-' + bmv);
        if(ei){ try{ ei.focus(); }catch(e){} }
      }else{
        toast('보관함에서 이 미션을 찾지 못했어요');
      }
      return;
    }
    var draftsNow = QST.draftMissions || [];
    if(QST.misBusy) return;
    QST.misBusy = true;
    try{
      var msB = qMisOrdered(QST.state.missions || []).map(function(m, i){
        var mid = m.id || ('m' + Date.now().toString(36) + i);
        var kidB = m.id || ('idx' + ((QST.state.missions || []).indexOf(m) < 0 ? i : (QST.state.missions || []).indexOf(m)));
        var ti = qVal('qmis-t-' + kidB), pp = qNumVal('qmis-p-' + kidB);
        var o = {}; for(var k in m) if(Object.prototype.hasOwnProperty.call(m, k)) o[k] = m[k];
        o.id = mid;
        o.title = (ti || m.title || '새 미션').slice(0, 60);
        o.pts = Math.max(1, Math.min(999, pp || m.pts || 20));
        o.color = qMisColor(m, (QST.state.missions || []).indexOf(m));   /* #180 색도 함께 */
        if(o.openAt === undefined) o.openAt = null;
        if(o.clearedAt === undefined) o.clearedAt = null;
        if(o.pendingAt === undefined) o.pendingAt = null;
        return o;
      });
      var pickColor = qMisColNorm(pick.color) || 'purple';
      /* #181 올린 미션은 그 색 영역의 맨 위로(같은 색이 없으면 맨 끝) */
      qInsByColor(msB, {id:'m' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4),
                title:pick.title, pts:pick.pts, color:pickColor,
                openAt:null, clearedAt:null, pendingAt:null}, pickColor);
      var restBin = allBin.filter(function(x){ return String(x.id) !== bmv; });
      QST.misOrder = null;
      QST.open.mis = true;
      /* #198 낙관적 반영 — 화면에서 바로 올리고 저장은 뒤에서(직렬 큐: missions → settings) */
      var mGoal = Object.assign({}, (QST.state && QST.state.goal) || {});
      qBinApplyFoldersToGoal(mGoal);
      mGoal.misBin = (restBin || []).map(function(x){
        return {id:String(x.id), title:String(x.title || '').slice(0, 60),
                pts:Math.max(1, Math.min(999, Math.round(Number(x.pts) || MIS_PTS_DEFAULT))),
                color:qMisColNorm(x.color) || 'purple',
                folder:qBinCleanFolder(x.folder, mGoal.misFolders, mGoal.misDaysOff || [])};
      });
      /* #180 — 올린 미션의 색을 goal.misColors 에 넣어 아이 앱까지 전달 */
      mGoal.misColors = qMisColorsFrom(msB);
      var mStRef = QST.state;
      qOptMissions(mStRef, {missions: msB});
      mStRef.goal = qCloneJSON(mGoal);
      QST.binDrafts = []; QST.binDirty = false; QST.binColOv = {}; QST.binFoldOv = {}; QST.binFoldEdit = null;
      var mSeq = qNextMutSeq();
      renderQuest();
      toast('📦 → 📋 ‘' + pick.title + '’ 오늘의 미션에 올렸어요');
      qQueueTask(function(){
        if(!CLOUD.session) return null;
        return qRpc('quest_mom_apply', {p_op:'missions', p_payload:{missions:msB}})
          .then(function(){ return qRpc('quest_mom_apply', {p_op:'settings', p_payload:{goal:mGoal}}); })
          .then(function(j){
            if(j && j.state && mSeq === (QST.mutSeq || 0) && QST.state === mStRef){
              QST.state = j.state; QST.rev = j.rev || 0; QST.at = Date.now(); QST.err = '';
              qRenderAdopt();
            }
            return j;
          }, function(e){ qErrToast(e); });
      });
    } finally { QST.misBusy = false; }
    return;
  }
  /* #165 ↑/↓ — 저장 전까지 이 기기에서만 순서를 바꾸고, 저장을 누르면 서버·아이 앱에 반영 */
  if(act === 'mis-up' || act === 'mis-down'){
    if(QST.misBusy) return;
    if(!qMisOrderMove(id, act === 'mis-up' ? -1 : 1)) return;
    renderQuest();
    toast(act === 'mis-up' ? '↑ 한 칸 위로 — 저장을 누르면 아이 앱도 이 순서로 보여요'
                           : '↓ 한 칸 아래로 — 저장을 누르면 아이 앱도 이 순서로 보여요');
    return;
  }
  /* #165 ↩️ 확인 취소 — 잘못 누른 확인을 되돌리고 지급했던 포인트도 뺀다 */
  if(act === 'mis-undo'){ return qMisUndo(id); }
  /* #191 ↩ 초록 체크 = ‘완료 해제 예정’(저장 전) — 누르는 즉시 서버로 보내지 않고,
     저장(mis-save)을 누를 때 완료 해제 + 지급 포인트 회수(award -pts · undo id 중복 방지)를 함께 한다.
     이미 해제 예정인 줄을 다시 누르면 완료로 되돌린다. */
  if(act === 'mis-uncheck'){
    var muId = String(id || '');
    var muM = (QST.state.missions || []).filter(function(m){ return String((m && m.id) || '') === muId; })[0];
    if(!muM || !muM.clearedAt || qMisPend(muM)){ toast('완료된 미션이 아니에요 — ↻ 로 새로 받아 볼게요'); return qLoad(true); }
    if(QST.misBusy) return;
    if(!QST.misUn || typeof QST.misUn !== 'object') QST.misUn = {};
    if(QST.misUn[muId]){
      delete QST.misUn[muId];
      toast('완료 해제를 되돌렸어요 — 그대로 완료예요');
    }else{
      QST.misUn[muId] = true;
      var muPts = qMisPaidInfo(muM).pts;
      if(qMisUnToday(muM)) toast('↩ ‘' + (muM.title || '미션') + '’ 완료를 풀 예정 — 저장을 누르면 완료가 풀리고 +' + qNum(muPts) + 'P도 돌려받아요', 3600);
      else toast('↩ ‘' + (muM.title || '미션') + '’ 예전 완료를 풀 예정 — 저장해도 포인트는 그대로예요', 3200);
    }
    QST.open.mis = true;
    renderQuest();
    return;
  }
  /* #165 📊 오늘 칸 → 상세 시트 */
  if(act === 'stat'){ return qStatSheet(el.dataset.k || ''); }
  /* ↩️ 다시 하기 — 포인트 없이 pendingAt 만 지워 아이가 다시 도전하게 한다 */
  if(act === 'mis-no'){
    var mmNo = (QST.state.missions||[]).filter(function(m){ return String(m.id||'') === String(id) && qMisPend(m); })[0];
    if(!mmNo){ toast('이미 처리된 미션이에요 — ↻ 로 새로 받아 볼게요'); return qLoad(true); }
    if(QST.misBusy) return;
    var nowTs = Date.now();
    var msNo = qMisOrdered(QST.state.missions||[]).map(function(m){
      if(String(m.id||'') !== String(id)) return m;
      var c = {}; for(var k in m) if(Object.prototype.hasOwnProperty.call(m,k)) c[k] = m[k];
      /* 확인 대기만 취소 — 클리어 기록은 그대로.
         #160 아이 폰이 아직 옛 pendingAt 을 들고 다시 올려도 되살아나지 않게
         되돌린 시각(rejectedAt)을 남긴다. 서버(quest_kid_push)는 아이의 pendingTs 가
         rejectedAt 보다 클 때만 새 대기를 받는다. */
      c.pendingAt = null;
      c.pendingTs = null;
      c.rejectedAt = nowTs;
      return c;
    });
    return qApply('missions', {missions:msNo}, '↩️ ' + (mmNo.title||'미션') + ' — 다시 하기로 보냈어요 (포인트 없음)');
  }
  /* 🔄 완료 리셋 — 같은 미션들을 아이와 함께 다시 도전하게. 서버·아이 앱까지 함께 풀린다.
     #186 — 아이 앱은 새벽 2시에 저절로 완료를 풀지 않으므로, 이 버튼(clearedAt:null · pendingAt:null)이
     완료를 초기화하는 유일한 길이다. 접힌 카드에서도 누를 수 있다.
     #197 (#71262·#71301·#71328·#71377) — 이 버튼 하나로 아이 앱의 생활 루틴 10칸 · Pathways/Reading Planet 오늘 N개 ·
     오늘의 한 마디(새 문구 + 확인 +10P 버튼 다시)까지 한꺼번에 새 회차로 돌린다.
     방법: goal.manualResetAt = 지금 시각(ISO) · goal.manualResetSeq = 리셋 횟수 +1 · 오늘 엄마가 고른 문장(goal.affirm)은 비운다.
     (아이 앱은 02:00 KST 자동 리셋을 쓰지 않고 이 manualResetAt 이후 기록만 현재 회차로 센다. 포인트·내역은 그대로) */
  if(act === 'mis-reset'){
    var msReset = (QST.state.missions||[]);
    if(!msReset.length){ toast('리셋할 미션이 없어요'); return; }
    if(!window.confirm('오늘의 완료를 모두 리셋할까요?\n\n· 📋 미션 완료 표시\n· 🌿 생활 루틴 10칸 (0/10)\n· 📘 Pathways · 📗 Reading Planet 오늘 N개\n· 💬 오늘의 한 마디 새 문구 (확인 +10P 버튼 다시)\n\n아이 앱도 함께 리셋돼요. 이미 받은 포인트·내역은 그대로 남아요.')) return;
    if(QST.misBusy) return;
    QST.misBusy = true;
    try{
      var resetList = qMisOrdered(msReset).map(function(m){
        var c = {}; for(var k in m) if(Object.prototype.hasOwnProperty.call(m,k)) c[k] = m[k];
        /* #161 완료·대기·되돌림 표시를 모두 비워 같은 미션을 다시 도전하게 */
        c.clearedAt = null; c.pendingAt = null; c.pendingTs = null; c.cancelTs = null; c.rejectedAt = null;
        delete c.paidPts; delete c.paidFrom; delete c.paidPend;   /* #165 지급 표시도 같이 지운다 */
        return c;
      });
      QST.noKeep = true;
      /* ① settings(goal) 먼저 — 아이 앱이 manualResetAt 을 받으면 생활 루틴·오늘 N개·한마디가 새 회차로 돈다 */
      var rG = Object.assign({}, (QST.state && QST.state.goal) || {});
      rG.manualResetAt = new Date().toISOString();
      rG.manualResetSeq = qManualResetSeq() + 1;
      delete rG.affirm;                           /* 오늘 골라 보낸 문장은 비워 자동 순환 다음 문구로 */
      /* #198 낙관적 반영 — 화면에 바로 리셋하고 저장은 뒤에서(직렬 큐: settings → missions) */
      var rStRef = QST.state;
      rStRef.goal = qCloneJSON(rG);
      qOptMissions(rStRef, {missions: resetList});
      if(QST.misUn) QST.misUn = {};   /* #191 🔄 완료 리셋은 포인트를 절대 건드리지 않는다 — 해제 예정 표시만 비운다 */
      var rSeq = qNextMutSeq();
      renderQuest();
      toast('🔄 완료 리셋 — 미션 · 생활 루틴 · 오늘 N개 · 오늘의 한 마디를 새로 시작해요');
      qQueueTask(function(){
        if(!CLOUD.session) return null;
        return qRpc('quest_mom_apply', {p_op:'settings', p_payload:{goal:rG}})
          .then(function(){ return qRpc('quest_mom_apply', {p_op:'missions', p_payload:{missions:resetList}}); })
          .then(function(j){
            if(j && j.state && rSeq === (QST.mutSeq || 0) && QST.state === rStRef){
              QST.state = j.state; QST.rev = j.rev || 0; QST.at = Date.now(); QST.err = '';
              qRenderAdopt();
            }
            return j;
          }, function(e){ qErrToast(e); });
      });
    } finally { QST.misBusy = false; }
    return;
  }
  /* 🧹 완료 정리 — 이미 클리어된(clearedAt 있는) 미션을 목록에서 지운다. 포인트 내역은 그대로 */
  if(act === 'mis-clean'){
    var doneMis = (QST.state.missions||[]).filter(function(m){ return !!m.clearedAt && !qMisPend(m); });
    if(!doneMis.length){ toast('정리할 완료 미션이 없어요'); return; }
    if(!window.confirm('완료된 미션 ' + doneMis.length + '개를 목록에서 지울까요?\n포인트 내역(📜)은 그대로 남아요.')) return;
    var keepMis = (QST.state.missions||[]).filter(function(m){ return !(!!m.clearedAt && !qMisPend(m)); });
    if(QST.misUn) QST.misUn = {};   /* #191 완료 정리는 포인트를 건드리지 않는다 */
    return qApply('missions', {missions:qMisOrdered(keepMis)}, doneMis.length + '개 완료된 미션을 지웠어요');
  }
  if(act === 'mis-add'){
    /* #161 ‘＋ 미션’은 서버로 안 보낸다 — 이 기기에 빈 초안 줄만 넣고, ‘저장’을 눌렀을 때 한 번에 보낸다. */
    QST.open.mis = true;
    var draftsAdd = QST.draftMissions || (QST.draftMissions = []);
    var nid = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2,4);
    draftsAdd.push({id:nid, title:'', pts:MIS_PTS_DEFAULT, _draft:true});   /* #162 기본 100P */
    if(QST.draftVals) delete QST.draftVals[nid];
    renderQuest();
    /* 새로 생긴 빈 칸에 바로 커서를 둔다 */
    var nin = $('qmis-t-' + nid);
    if(nin){
      try{ nin.focus(); nin.select(); }catch(e){}
      try{ nin.scrollIntoView({block:'center'}); }catch(e){}
    }
    return;
  }
  if(act === 'mis-save'){
    if(QST.misBusy) return;
    /* #161 저장 버튼을 눌러야 서버로 간다 — 기존 미션 + 저장 전 초안을 합쳐 한 번에.
       이름이 빈 초안 줄은 넣지 않고 알려 준다. */
    var draftsSv = QST.draftMissions || [];
    /* #191 — 저장 전에 초록 체크를 풀어 둔 ‘완료 해제 예정’ 미션. 저장할 때 완료 해제 + 지급 포인트 회수. */
    var unMapSv = (QST.misUn && typeof QST.misUn === 'object') ? QST.misUn : {};
    var unListSv = qMisUnArr();
    var keepUnSv = QST.misUn;
    QST.misBusy = true;
    try{
    /* #165 ↑↓ 로 바꾼 순서를 그대로 서버에 보낸다(그 순서가 아이 앱까지 간다).
       미션 객체는 통째로 복사해 clearedAt·pendingAt·pendingTs·rejectedAt·cancelTs 와
       #165 확인 표시(paidPts 등)를 저장해도 잃지 않는다. */
    var ms3 = qMisOrdered(QST.state.missions||[]).map(function(m, i){
      var mid = m.id || ('m' + Date.now().toString(36) + i);   /* id 없는 미션에도 이때 id를 붙여 준다 */
      var sIdx3 = (QST.state.missions || []).indexOf(m); if(sIdx3 < 0) sIdx3 = i;
      var kid3 = m.id || ('idx' + sIdx3);   /* 화면에 그린 입력칸 id */
      var ti = qVal('qmis-t-' + kid3); if(!ti && kid3 !== mid) ti = qVal('qmis-t-' + mid);
      var pp = qNumVal('qmis-p-' + kid3); if(!pp && kid3 !== mid) pp = qNumVal('qmis-p-' + mid);
      var o = {}; for(var k in m) if(Object.prototype.hasOwnProperty.call(m,k)) o[k] = m[k];
      o.id = mid;
      o.title = (ti||m.title||'새 미션').slice(0,60);
      o.pts = Math.max(1, Math.min(999, pp||m.pts||20));
      o.color = qMisColor(m, sIdx3);   /* #180 미션별 6색 */
      if(o.openAt === undefined) o.openAt = null;
      if(o.clearedAt === undefined) o.clearedAt = null;
      if(o.pendingAt === undefined) o.pendingAt = null;
      /* #191 완료 해제 예정 — 이번 저장에서 완료를 풀고(clearedAt null) 지급 표시도 지운다 */
      if(m.id && m.clearedAt && !qMisPend(m) && unMapSv[String(m.id)]){
        o.clearedAt = null;
        o.pendingAt = null;
        o.pendingTs = null;
        delete o.paidPts; delete o.paidFrom; delete o.paidPend;
      }
      return o;
    });
    var skippedDrafts = 0;
    var savedMs = ms3.slice();   /* #181 저장돼 있던 줄 — 새 줄 색의 기준으로만 본다 */
    draftsSv.forEach(function(d){
      var dt = (qVal('qmis-t-' + d.id) || '').replace(/\s+/g, ' ').trim();
      var dp = qNumVal('qmis-p-' + d.id);
      if(!dt){ skippedDrafts++; return; }
      var dColor = qColorOfKey(String(d.id), d);
      /* #181 새 미션은 그 색 영역의 맨 위로(같은 색이 없으면 맨 끝) */
      qInsByColor(ms3, {id:d.id, title:dt.slice(0,60), pts:Math.max(1, Math.min(999, dp||MIS_PTS_DEFAULT)),   /* #162 포인트 칸을 비우면 기본 100P */
                color:dColor,
                openAt:null, clearedAt:null, pendingAt:null}, dColor, savedMs);
    });
    /* #180 — 미션 객체의 color 는 서버가 떨어뜨릴 수 있으니 goal.misColors 로도 같이 보낸다.
       (지운 미션의 색은 목록에서 빠져 자동으로 정리된다) */
    var colMapNew = qMisColorsFrom(ms3);
    var colMapOld = (QST.state.goal && QST.state.goal.misColors && typeof QST.state.goal.misColors === 'object')
                    ? QST.state.goal.misColors : {};
    var colChanged = qSig(colMapNew) !== qSig(colMapOld);
    var keepDrafts = draftsSv.slice();
    var keepOrder = QST.misOrder;
    var typedVals = {};
    draftsSv.forEach(function(d){ typedVals[d.id] = qVal('qmis-t-' + d.id); });
    QST.draftMissions = [];
    QST.draftVals = {};
    QST.misDirty = false;
    QST.misOrder = null;   /* 순서도 서버에 들어갔으니 이제 서버 순서를 따른다 */
    QST.noKeep = true;   /* #158 저장한 미션 이름·포인트는 서버 값으로 보여 준다 */
    QST.err = '';
    /* #191 완료 해제 예정 미션 — 지급 포인트부터 회수(award -pts · undo id 가 이미 있으면 건너뜀) → 그다음 missions 저장 */
    var unUndo = [];
    var awardJobs = [];
    for(var ui = 0; ui < unListSv.length; ui++){
      var um = unListSv[ui];
      var uinfo = qMisPaidInfo(um);
      var upts = uinfo.pts;
      var uUndoId = 'undo' + (uinfo.row && uinfo.row.id ? String(uinfo.row.id)
                    : (String(um.id || '') + String(um.clearedAt || '')));
      var uAlready = false;
      (Array.isArray(QST.state.history) ? QST.state.history : []).forEach(function(h){ if(h && String(h.id || '') === uUndoId) uAlready = true; });
      /* 오늘 완료한 미션만 포인트를 회수한다 — 어제 이전 완료는 완료 표시만 풀고 포인트는 그대로 */
      var uToday = qMisUnToday(um);
      if(uToday && upts > 0 && !uAlready){
        awardJobs.push({delta:-upts, label:'↩️ 미션 완료 취소 · ' + (um.title || '미션'), id:uUndoId});
      }
      unUndo.push({id:um.id, title:um.title || '미션', pts:(uToday && !uAlready) ? upts : 0, old:!uToday});
    }
    var unPtsSv = 0;
    unUndo.forEach(function(x){ unPtsSv += x.pts; });
    var saveMsg = skippedDrafts ? ('미션을 저장했어요 · 빈 칸 ' + skippedDrafts + '개는 넣지 않았어요') : '미션을 저장했어요';
    if(unUndo.length){
      var unOldSv = 0; unUndo.forEach(function(x){ if(x.old) unOldSv++; });
      saveMsg = '미션을 저장했어요 · 완료 ' + unUndo.length + '개 해제'
              + (unPtsSv > 0 ? ' · 포인트 −' + qNum(unPtsSv) + 'P' : '')
              + (unOldSv > 0 ? ' · 예전 완료 ' + unOldSv + '개는 포인트 그대로' : '');
    }
    var gCol = null;
    if(colChanged){   /* #180 색이 바뀐 것이 있을 때만 설정도 한 번 더 저장 */
      gCol = Object.assign({}, (QST.state && QST.state.goal) || {});
      gCol.misColors = colMapNew;
    }
    /* #198 낙관적 반영 — 누르는 즉시 화면에 반영하고, 서버 저장은 뒤에서 직렬 큐로
       (award(들) → missions → 색이 바뀌었으면 settings) */
    var stRef = QST.state;
    awardJobs.forEach(function(a){ qOptAward(stRef, a.delta, a.label, a.id); });
    qOptMissions(stRef, {missions: ms3});
    if(gCol) stRef.goal = qCloneJSON(gCol);
    QST.misUn = {};
    QST.colorOv = {};   /* 저장한 색은 이제 서버 값(goal.misColors)으로 보여 준다 */
    var seq = qNextMutSeq();
    renderQuest();
    toast(saveMsg);
    qQueueTask(function(){
      if(!CLOUD.session) return null;
      var chain = Promise.resolve();
      awardJobs.forEach(function(a){
        chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'award', p_payload:a}); });
      });
      chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'missions', p_payload:{missions:ms3}}); });
      if(gCol) chain = chain.then(function(){ return qRpc('quest_mom_apply', {p_op:'settings', p_payload:{goal:gCol}}); });
      return chain.then(function(j){
        if(j && j.state && seq === (QST.mutSeq || 0) && QST.state === stRef){
          QST.state = j.state; QST.rev = j.rev || 0; QST.at = Date.now(); QST.err = '';
          qRenderAdopt();
        }
        return j;
      }, function(e){
        qErrToast(e);
        /* 저장 실패 — 적던 초안·순서·해제 예정을 잃지 않게 되돌린다 */
        QST.draftMissions = keepDrafts;
        QST.draftVals = typedVals;
        QST.misOrder = keepOrder;
        QST.misUn = keepUnSv || {};
        QST.misDirty = true;
        renderQuest();
      });
    });
    return;
    } finally { QST.misBusy = false; }
  }
}

/* #205 (2026-12-28) 📦 미션 임시보관함 접힘 상태 — 화면을 그리기 전에 이 기기에 저장한 최근 상태(없으면 접힘)를 되살린다 */
try{ qBinUiRestore(); }catch(e){}
