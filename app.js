"use strict";
const stamp = (s, seconds = false) => s ? new Intl.DateTimeFormat("ja-JP", {
  timeZone:"Asia/Tokyo", hour:"2-digit", minute:"2-digit", ...(seconds ? {second:"2-digit"} : {})
}).format(new Date(s)) : "—";
const labels = {pending:"固定待ち", fixed:"固定済み", failed:"取得・処理失敗", late:"締切超過",
  invalid:"証跡不整合", unsealed:"未固定", await_D:"D固定待ち", no_D:"D未固定", unavailable:"取得不能"};
const reasons = {late_at_input:"入力を確認した時点で締切超過", late_inference:"推論中に締切超過",
  late_forecast_write:"予測の書き込みが締切超過", late_seal_write:"保存完了の確認が締切超過",
  unwitnessed_write:"保存完了証跡なし", missed_deadline:"固定締切までに取得できず",
  commit_outside_window:"書き込み完了が締切超過", no_valid_seal_by_deadline:"締切内の固定を確認できず",
  no_preoff_lock:"発走前固定なし", no_D_seal:"Dの完了証跡なし", no_preoff_lock_by_deadline:"期限内の予測なし",
  roster_mismatch:"馬番・馬IDの不一致", starter_mismatch:"出走集合の不一致", post_mismatch:"発走時刻の不一致",
  invalid_result_record:"結果の保存記録を検証できず", result_time_outside_window:"結果の受信時刻が照合範囲外",
  low_memory:"メモリ不足", sustained_cpu_load:"CPU高負荷", manual_load_stop:"負荷抑制で停止",
  D_seal_or_roster:"Dの固定証跡・馬群を検証できず", E_seal_or_roster:"Eの固定証跡・馬群を検証できず",
  reader_busy:"台帳使用中です。少し待って更新してください。", ledger_unavailable:"予測台帳を読み取れません。",
  record_unavailable:"保存記録を検証できません。", not_found:"選択した競走の記録が見つかりません。"};
const human = key => reasons[key] || key || "";
const featureNames = {form:"近走成績",margin:"着差",opponents:"相手関係",early_position:"前半位置",
  late_gain:"終盤の順位上昇",closing_speed:"上がり性能",course:"コース適性",distance:"距離適性",going:"馬場適性",
  high_form:"ハイペース成績",slow_form:"スロー成績",rest_days:"休養間隔",after_break:"休養明け",
  class_rise:"昇級",experience:"過去走数",changing_lap_form:"ラップ変化への対応",
  venue:"競馬場",meters:"距離",surface:"走路",route:"コース形状",direction:"回り",version:"改修区分",
  grade:"階級",age_rule:"年齢条件",weight_rule:"斤量条件",cushion:"クッション値",moisture_goal:"含水率（ゴール）",moisture_turn4:"含水率（4角）"};
const finishes = {FINISHED:"完走", DNF:"競走中止", DQ:"失格", SCRATCHED:"取消", EXCLUDED:"除外", scratched:"取消", excluded:"除外"};
const finish = row => row ? (row.rank ? row.rank + "着" : finishes[row.status] || "着順未記録") : "—";
const marks = ["", "◎", "○", "▲", "△", "△"];
let dayData = null, raceData = null, lead = "60", selectedHorse = null, generation = 0, failure = "", busy = false;
const selection = {day:"", venue:"", number:null};
let pendingRead = Promise.resolve();
let requestedDay = "";
let resultView = location.hash === "#result";
function resultLead(m) {
  return ["10","60"].find(l => raceData?.slots[l][m].state === "fixed");
}
function options(id, items, chosen) {
  const target = $(id);
  target.replaceChildren();
  for (const [value, label] of items) target.add(new Option(label, value));
  target.disabled = !items.length;
  if (!items.length) target.add(new Option(failure ? "取得不能" : "開催情報待ち", ""));
  if (chosen && items.some(([v]) => v === chosen)) target.value = chosen;
}
function selectRaces() {
  const list = dayData.races.filter(r => r.venue === selection.venue);
  const match = selection.number === null ? list[0] : list.find(r => r.number === selection.number);
  options("race", list.map(r => [r.key, r.number + "R" + (r.post ? "　" + stamp(r.post) : "")]), match?.key);
  if (match) selection.number = match.number;
  else if (list.length) {
    const placeholder = new Option(selection.number + "Rは未登録", "");
    placeholder.disabled = true;
    $("race").add(placeholder, 0);
    $("race").value = "";
  }
}
async function get(url) {
  const res = await fetch(url, {cache:"no-store"});
  const body = await res.json();
  if (!res.ok) throw Error(human(body.error));
  return body;
}
function readLatest(url, token) {
  // The local server admits one reader. Skip superseded selections before opening the next request.
  pendingRead = pendingRead.catch(()=>{}).then(()=>token === generation ? get(url) : null);
  return pendingRead;
}
async function update(readDay) {
  const token = ++generation, day = $("day").value.replaceAll("-","");
  busy = true;
  failure = "";
  raceData = null;
  if (readDay) {
    requestedDay = $("day").value;
    dayData = null;
    options("venue", []); options("race", []);
  }
  render();
  try {
    if (readDay) {
      const data = await readLatest("/api/day?view=card&day=" + day, token);
      if (token !== generation) return;
      dayData = data;
      let venue = selection.venue;
      if (day !== selection.day && !data.races.some(r=>r.venue === venue && r.number === selection.number)) {
        venue = data.races.find(r=>r.number === selection.number)?.venue ?? venue;
      }
      options("venue", [...new Set(data.races.map(r => r.venue))].map(v => [v, v]), venue);
      if ($("venue").value) {
        selection.venue = $("venue").value;
        selection.day = day;
        selectRaces();
      }
    }
    const key = $("race").value;
    if (key) {
      const data = await readLatest("/api/race?key=" + key, token);
      if (token !== generation) return;
      raceData = data;
    }
  } catch (err) {
    if (token === generation) failure = err.message || "読み取りに失敗しました。";
  } finally {
    if (token === generation) { busy = false; render(); }
  }
}
function modelCard(m) {
  const horizon = resultView ? resultLead(m) : lead;
  const s = raceData?.slots[horizon]?.[m] || {state: failure ? "unavailable" : "pending"};
  const warn = ["late","failed","invalid","unavailable","no_D"].includes(s.state);
  const title = box("model-title", node("span", m, "monogram"), node("strong", "モデル" + m),
    node("span", resultView && !horizon ? "固定記録なし" : labels[s.state], "tag " + (warn ? "warn" : s.state)));
  let desc = s.at ? "固定 " + stamp(s.at,true) : human(s.reason);
  if (s.last_attempt) desc += " / 最終試行 " + human(s.last_attempt);
  if (resultView) desc = horizon ? horizon+"分前　"+desc : "参照できる固定予測はありません";
  return box("model-" + m.toLowerCase(), title, node("p", desc || (m === "D" ? "ML-2 本番予測" : "類似条件・出走馬構成"), "model-meta"));
}
function signed(v, precision = 1) {
  const rounded = Number(v.toFixed(precision));
  return (rounded > 0 ? "+" : "") + rounded.toFixed(precision);
}
function predictionCells(tr, p, old) {
  cell(tr, p ? marks[p.rank] || "" : "—", "center divider mark");
  for (const type of ["rank","win","top3"]) {
    const value = !p ? "—" : type === "rank" ? p.rank + "位" : pct(p[type]);
    const c = cell(tr, value);
    if (!resultView && lead === "10" && p && old) {
      const rank=type==="rank";
      const before=rank ? old.rank : parseFloat(pct(old[type]));
      const after=rank ? p.rank : parseFloat(value);
      if (Number.isFinite(before) && Number.isFinite(after) && before!==after) {
        const up=rank ? after<before : after>before;
        c.className=up?"trend-up":"trend-down";
        c.title="60分前 "+(rank?before+"位":pct(old[type]))+" → 10分前 "+value;
        c.setAttribute("aria-label",c.title);
      }
    }
  }
}
function numberBadge(number, frame) {
  const badge=node("span",number,"number-badge");
  const known=Number.isInteger(frame) && frame>=1 && frame<=8;
  if(known) badge.dataset.frame=frame;
  badge.title=known ? frame+"枠" : "枠番未収録";
  badge.setAttribute("aria-label",badge.title+"・"+number+"番");
  return badge;
}
function predictions() {
  const target = $("comparison"), board = box("board");
  target.replaceChildren(board);
  const slot = raceData?.slots[lead];
  const result = raceData?.result;
  if (resultView && result?.state !== "confirmed") {
    board.append(node("p", failure ? "記録を取得できません。" : result?.state === "held" ?
      "結果照合を保留　" + human(result.reason) : "確定結果の受信待ちです。", "empty"));
    return;
  }
  if (!resultView && (!slot || !Object.keys(slot.entries).length)) {
    const msg = failure ? "記録を取得できません。" : busy ? "読み取り中…" : "固定済みの出走馬・確率が届くと表示します。";
    board.append(box("duo", modelCard("D"), modelCard("E")),
      box("duo empty-grid", node("div", msg), node("div", "Eの保存完了証跡を確認後、同じ馬番で並べます。")));
    return;
  }
  const table = node("table", null, resultView ? "forecast-table outcome-table" : "forecast-table");
  const thead = table.createTHead(), groups = thead.insertRow(), labels = thead.insertRow();
  const modelColumns = [["印","pick","center divider"],["順位","rank"],["勝率","win"],["3着以内率","place"]];
  const sections = [["出走馬", [["馬番","number","center"],["馬名","horse","left divider"]]]];
  if (resultView) sections.push(["確定結果", [["着順","finish","divider"],["最終人気","pop"],["最終単勝オッズ","odds"]]]);
  sections.push([modelCard("D"), modelColumns], [modelCard("E"), modelColumns]);
  if (!resultView) sections.push(["照合", [["勝率差 E−D","gap","divider"]]]);
  for (const [heading, fields] of sections) {
    const cols = node("colgroup");
    table.insertBefore(cols, thead);
    const group = cell(groups, null, "center", "th");
    group.scope = "colgroup";
    group.colSpan = fields.length;
    group.append(heading);
    for (const [label, width, align] of fields) {
      cols.append(node("col", null, "col-" + width));
      cell(labels, label, align, "th").scope = "col";
    }
  }
  const tbody = table.createTBody();
  const roster = Object.entries(resultView ? result.entries : slot.entries);
  roster.sort(([a,x],[b,y]) => (resultView ? (x.rank??99)-(y.rank??99) : 0) || Number(a)-Number(b));
  for (const [n, horse] of roster) {
    const fixed = (m, l) => {
      const source = raceData.slots[l];
      return source?.entries[n]?.horse === horse.horse ? source[m].rows?.[n] : null;
    };
    const d = fixed("D", resultView ? resultLead("D") : lead), e = fixed("E", resultView ? resultLead("E") : lead);
    const flagged = !resultView && d && e && (Math.abs(e.rank-d.rank)>=3 || Math.abs(e.win-d.win)>=.05-1e-12 || Math.abs(e.top3-d.top3)>=.1-1e-12);
    const tr = tbody.insertRow();
    if (flagged) tr.className = "row-diff";
    cell(tr,null,"num center").append(numberBadge(n,horse.frame));
    const title = box("entry-name");
    cell(tr,null,"name divider").append(title);
    const retained = resultView && ["10","60"].map(l => raceData.slots[l].entries[n]).find(row => row?.horse === horse.horse);
    const link = e && !resultView;
    const name = node(link ? "button" : "span", horse.name || retained?.name || "馬名未収録", link ? "horse-link" : "");
    name.title = name.textContent;
    title.append(name);
    if (link) {
      name.onclick = () => { selectedHorse=n; evidence(); $("evidence").scrollIntoView(); $("horse").focus({preventScroll:true}); };
    }
    if (!resultView && horse.status !== "declared") title.append(node("small", " " + (finishes[horse.status] || horse.status)));
    if (flagged) title.append(node("span","差大","flag"));
    if (resultView) {
      cell(tr, finish(horse), "divider");
      const popularity = horse.final_popularity;
      const popularityCell = cell(tr, popularity ? popularity+"番人気" : "—");
      if (marks[popularity]) popularityCell.prepend(node("span",marks[popularity],"mark")," ");
      cell(tr, Number.isFinite(horse.final_win_odds) ? horse.final_win_odds.toFixed(1)+"倍" : "—");
    }
    predictionCells(tr, d, fixed("D","60"));
    predictionCells(tr, e, fixed("E","60"));
    if (!resultView) cell(tr,d && e ? signed((e.win-d.win)*100) + "pt" : "—","divider");
  }
  const scroll = box("scroll",table);
  scroll.tabIndex = 0;
  scroll.setAttribute("role","region");
  scroll.setAttribute("aria-label",(resultView ? "確定結果と固定予測" : "予想比較表")+"（横スクロール可）");
  board.append(node("p","左右にスクロールして比較 ↔","scroll-note"),scroll,
    box("legend",node("span","◎1位　○2位　▲3位　△4・5位"+(resultView ? "　6位以下は無印（最終人気は人気順、D・Eは予測勝率順）" : "（勝率順）")),
    resultView ? node("span","最終人気・単勝は確定時の保存記録。— は欠測。") :
    box("",node("i"),node("span","差大：順位3位差、勝率5pt差、3着内率10pt差のいずれか"))));
  if (!resultView && lead === "10") board.append(box("legend",node("span","60分前比"),
    node("span","青：上昇","trend-up"),node("span","赤：低下","trend-down")));
}
function points(gap) {
  if (!Number.isFinite(gap)) return "算出不可";
  if (Math.abs(gap) < 1e-12) return "0.0pt";
  if (Math.abs(gap) < .0005) return (gap > 0 ? "+" : "−") + "0.1pt未満";
  return signed(100 * gap) + "pt";
}
function cohortBand(group, weighted, compareD) {
  const rates = group?.rates || {};
  const actual = weighted ? rates.weighted_actual : rates.actual;
  const expected = weighted ? rates.weighted_expected : rates.expected;
  const gap = weighted ? rates.weighted_gap : rates.gap;
  const band = node("section", null, "cohort-band");
  band.append(node("h4", weighted ? "類似度による重み付き集計" : "単純集計"));
  const metrics = box("cohort-metrics");
  const metric = (label, value) => box("cohort-metric", node("span",label), node("strong",value));
  const rate = v => Number.isFinite(v) ? pct(v) : "算出不可";
  const result = metric("実際の3着以内率",rate(actual));
  if (!weighted && Number.isFinite(actual)) {
    result.lastChild.append(node("small","（"+group.placed+"/"+group.distinct_horses+"頭）"));
  }
  metrics.append(result);
  if (compareD) {
    const difference = metric("実績 − D予測", points(gap));
    if (Number.isFinite(gap)) {
      difference.append(node("small", Math.abs(gap)<1e-12 ? "一致" : gap>0 ? "Dが過小評価" : "Dが過大評価"));
    }
    metrics.append(metric("当時のD平均予測3着以内率",rate(expected)), difference);
  }
  band.append(metrics);
  return band;
}
function cohort(group, compareD = false, modelGap = null) {
  const area = node("section", null, "cohort");
  area.append(node("h3",compareD ? "過去のD予測誤差を参照した比較集合" : "通常の類似事例検索"),
    cohortBand(group,false,compareD));
  if (!group) { area.append(node("p","比較母数・事例は未保存です。","empty")); return area; }
  const stat = node("dl",null,"cohort-counts");
  for (const [key,label] of [["candidate_races","候補競走"],["candidate_starts","候補出走行"],["selected_races","採用競走"],["distinct_horses","採用馬"]]) {
    stat.append(box("",node("dt",label),node("dd",group[key] ?? "—")));
  }
  area.append(stat,node("p","好走（3着以内） " + (group.placed ?? "—") + "頭 ／ 凡走 " + (group.unplaced ?? "—") + "頭","sub"));
  const details = node("details");
  const summary = node("summary","参照した全事例を表示");
  summary.append(node("small","（重み付き集計を含む）","sub"));
  details.append(summary,cohortBand(group,true,compareD));
  area.append(details);
  if (compareD) {
    const input = Number.isFinite(group.rates?.weighted_gap) ? modelGap : null;
    details.append(node("p","重み付きの差は縮小前。Eの入力に使った縮小後の差："+points(input)+"。","sub"));
  } else {
    details.append(node("p","近い事例ほど大きな重みで集計します。Eは加重実績率を出走頭数に応じた基準率へ縮めて使います。","sub"));
  }
  if (!group.cases?.length) {details.append(node("p","参照事例なし","empty")); return area;}
  const t = node("table"), body = headRow(t,["過去競走・馬番","過去馬ID","条件","結果","類似距離","出典・結果の参照基準日"]);
  for (const c of group.cases) {
    const tr=body.insertRow();
    const officialKey = /^[0-9]{16}$/.test(c.race);
    const raceLabel = officialKey ? c.race.slice(0,4)+"/"+c.race.slice(4,6)+"/"+c.race.slice(6,8)+" "+(c.venue || "")+Number(c.race.slice(-2))+"R" : c.race;
    const raceCell = cell(tr,raceLabel+" / "+c.number+"番","left");
    if (officialKey) raceCell.append(node("small",c.race,"delta"));
    cell(tr,c.horse);
    cell(tr,[c.venue,c.meters ? c.meters+"m" : "",c.going].filter(Boolean).join(" ") || "未収録");
    cell(tr,(typeof c.placed === "boolean" ? (c.placed ? "好走" : "凡走") : "実績未収録") + (c.rank ? "・"+c.rank+"着" : "・着順未収録"));
    cell(tr,Number.isFinite(c.distance) ? c.distance.toFixed(3) : "—");
    cell(tr,[c.source,c.available_after].filter(Boolean).join(" / ") || "未記録");
  }
  details.append(node("p","類似距離が小さい順。結果の参照基準日より後の予測で使用します。","sub"),box("cases",t));
  return area;
}
function evidence() {
  const el=$("evidence-body"), slot=raceData?.slots[lead], e=slot?.E;
  const ids=Object.keys(e?.evidence || {}).sort((a,b)=>Number(a)-Number(b));
  $("horse-select").hidden=!ids.length;
  el.replaceChildren();
  if (!ids.length) {
    const message = failure ? "記録を取得できません。" : e && !["pending","await_D","unsealed"].includes(e.state)
      ? "この時点に表示できる固定済みの根拠はありません。" : "選択時点の固定済み根拠を待っています。";
    el.append(node("p",message,"empty")); return;
  }
  if (!ids.includes(selectedHorse)) selectedHorse=ids[0];
  const sel=$("horse"); sel.replaceChildren();
  for (const n of ids) sel.add(new Option(n+"番　"+(slot.entries[n].name || "馬名未収録"),n));
  sel.value=selectedHorse; sel.onchange=()=>{selectedHorse=sel.value;evidence();$("horse").focus();};
  const info=e.evidence[selectedHorse];
  el.append(box("cohort-grid",cohort(info.retrieval),cohort(info.residual,true,info.signed_OOF_offset?.[1])));
  const missing=info.missing_features?.map(k=>featureNames[k]||k);
  const cond=Object.entries(e.context || {}).filter(([,v])=>v==null||v==="unknown").map(([k])=>k==="going" ? "馬場状態" : featureNames[k]||k);
  const notes=node("details",null,"missing-notes");
  notes.append(node("summary","欠測情報　走行特徴の欠測率 "+pct(info.profile_missing_rate)),
    node("p","走行特徴の欠測項目："+(missing ? missing.join("・")||"なし" : "未記録"),"sub"),
    node("p","コース条件の欠測・不明："+(Object.keys(e.context || {}).length ? cond.join("・") || "なし" : "未記録"),"sub"));
  el.append(notes);
}
function pace() {
  const el=$("pace"), p=raceData?.slots[lead].E.pace;
  $("pace-lead").textContent="モデルE · "+lead+"分前";
  el.replaceChildren();
  if (!p) {el.append(node("p",failure ? "記録を取得できません。" : "この時点に表示できる展開確率はありません。","empty"));return;}
  const highest = Math.max(...p);
  paceNames.forEach((s,i)=>{
    const isLeading = p[i] === highest;
    const bar=node("progress"); bar.max=1;bar.value=p[i];bar.setAttribute("aria-label",isLeading ? s+"（最有力）" : s);
    el.append(box(isLeading ? "pace-row is-leading" : "pace-row",node("span",s),bar,node("strong",pct(p[i]))));
  });
  el.append(node("small","各馬の着順確率は別に算出","pace-note"));
}
const paceKeys = ["slow","average","high"], paceNames = ["スロー","平均","ハイ"];
const lapSeconds = v => Number.isFinite(v) ? signed(v,2) + "秒" : "—";
function paceReview() {
  const el = $("pace-review");
  el.hidden = !resultView;
  el.replaceChildren();
  if (!resultView) return;
  const actual = raceData?.result.pace, index = paceKeys.indexOf(actual?.label);
  el.append(node("h3","モデルEの展開答え合わせ"));
  el.append(node("p",index < 0 ? "実際の展開　判定待ち・判定不能" :
    "実際の展開　"+paceNames[index]+"　／　前後半差 "+lapSeconds(actual.lap_delta),"pace-actual"));
  const grid = box("grade-grid");
  for (const horizon of ["60","10"]) {
    const slot = raceData?.slots[horizon], e = slot?.E;
    const probs = e?.state === "fixed" ? e.pace : null;
    const panel = node("section");
    panel.append(node("h4",horizon+"分前"));
    const top = probs ? probs.indexOf(Math.max(...probs)) : -1;
    if (probs) {
      const tied = probs.filter(p=>p===probs[top]).length > 1;
      panel.append(node("strong","Eの予想　"+paceNames[top]+(tied ? "（同率首位）" : "")));
      paceNames.forEach((s,i)=>{
        const bar = node("progress"); bar.max=1; bar.value=probs[i]; bar.setAttribute("aria-label",s);
        panel.append(box("pace-row",node("span",s),bar,node("strong",pct(probs[i]))));
      });
    }
    const reason = !probs ? "固定済みの展開予測なし" : slot.exclusion ? human(slot.exclusion) :
      index < 0 ? (raceData.result.state === "confirmed" ? "判定可能な確定ラップなし" : "結果の確定待ち・保留") : null;
    if (reason) panel.append(node("p","評価対象外　"+reason,"note"));
    else panel.append(box("pace-verdict",node("strong",top===index ? "的中" : "不的中",top===index ? "" : "miss"),
      node("span","実際の「"+paceNames[index]+"」への予測確率 "+pct(probs[index]))));
    panel.append(node("p","前後半差の予測 "+lapSeconds(e?.lap_delta)+"　／　誤差 "+
      lapSeconds(!reason && Number.isFinite(e?.lap_delta) ? e.lap_delta-actual.lap_delta : null),"note"));
    grid.append(panel);
  }
  el.append(grid,node("p","前後半差は200m当たりの前半タイム − 後半タイム。誤差は予測 − 実測。","note"));
}
function results() {
  const el=$("result-body"), result=raceData?.result, slot=raceData?.slots[lead];
  el.replaceChildren();
  if(slot?.exclusion) el.append(node("p","モデル評価の対象外　"+human(slot.exclusion),"alert"));
  if(result?.state!=="confirmed") {
    el.append(node("p",failure ? "記録を取得できません。" : result?.state==="held" ? "結果照合を保留　"+human(result.reason) : "確定結果の受信待ちです。","empty"));return;
  }
  el.append(node("p","結果受信 "+stamp(result.at,true),"meta-line"));
  const grid=box("grade-grid");
  for (const m of ["D","E"]) {
    const horizon=resultLead(m);
    const grading=raceData.slots[horizon], g=grading?.grades[m], panel=node("section");
    panel.append(node("h3","モデル"+m+(horizon ? "　"+horizon+"分前" : "")));
    if (!g) panel.append(node("p",slot.exclusion ? "照合対象外" : "固定予測がなく評価対象外","empty"));
    else {
      panel.append(node("p","◎ "+g.pick+"番 "+(grading.entries[g.pick].name || "")+"　"+finish(result.entries[g.pick]),"note"));
      const t=node("table"), body=headRow(t,["全出走馬","Log Loss","Brier"]);
      for(const [k,s] of [["win","勝利"],["top3","3着以内"]]) {
        const tr=body.insertRow();cell(tr,s,"left");cell(tr,g[k].logloss.toFixed(4));cell(tr,g[k].brier.toFixed(4));
      }
      panel.append(t);
    }
    grid.append(panel);
  }
  el.append(grid);
  const list=node("details");list.append(node("summary","全馬の確定着順"));
  const table=node("table"), body=headRow(table,["着順","馬番","馬名 / 馬ID"]);
  table.tHead.rows[0].cells[1].className="center";
  table.tHead.rows[0].cells[2].className="name divider";
  for(const [n,row] of Object.entries(result.entries).sort((a,b)=>(a[1].rank??99)-(b[1].rank??99)||Number(a[0])-Number(b[0]))) {
    const tr=body.insertRow(), horse=slot.entries[n];cell(tr,finish(row));
    cell(tr,null,"center").append(numberBadge(n,row.frame));
    cell(tr,row.name||(horse?.horse===row.horse && horse.name)||row.horse,"name divider");
  }
  list.append(table);el.append(list);
}
function boxDetails(el, boxes, sources) {
  for (const [m,title] of boxStrategies) {
    const b=boxes[m], detail=node("details");detail.append(node("summary",title+"　買い目と公式払戻"));
    detail.append(node("p",sources[m],"note"));
    if(!b.rows.length) detail.append(node("p",Object.keys(b.summary.reasons).join("、"),"note"));
    else {
      const t=node("table",null,"wide-tickets"), labels=["選択順位","馬番・馬名","公式判定","払戻／100円"], body=headRow(t,labels);
      for(const r of b.rows) {
        const tr=body.insertRow();
        const values=[r.ranks.join("－")+"位",r.numbers.map((n,i)=>n+"番 "+(r.names[i]||"馬名欠測")).join(" ／ "),r.status,money(r.payout)];
        values.forEach((x,i)=>{cell(tr,x).dataset.label=labels[i];});
      }
      detail.append(t);
    }
    el.append(detail);
  }
}
function modelTicketTable(el,m,view,settled=false) {
  const title="モデル"+m+"のワイド購入判断";
  const panel=node(settled?"details":"section",null,"model-tickets");
  panel.append(node(settled?"summary":"h3",title));el.append(panel);
  const replay=settled && view?.replay;
  if(!view?.times[m] && !replay){
    const reason=view?.reasons?.[m] || Object.keys(view?.summary?.[m]?.reasons || {})[0];
    const excluded=settled || raceData?.wide_preoff?.phase==="closed";
    panel.append(node("p",reason || (excluded?"購入判断の固定記録なし":"購入判断未固定"),"empty"));return;
  }
  const source=replay?.odds_source==="first_day_final_O3"?"初日確定ワイド":"10分前ワイド";
  panel.append(node("p",replay
    ? "事後再構成 "+stamp(replay.calculated_at,true)+"　／　"+source+"・固定予測 "+stamp(replay.forecast_at,true)
    : "購入判断固定 "+stamp(view.times[m],true)+"　／　中間ワイド受信 "+stamp(view.market_time.wide,true),"meta-line"));
  const table=node("table",null,"preoff-table");
  const heads=["予想順位","馬番・馬名","ワイドオッズ","推定的中率","期待回収率","購入判断"];
  if(settled)heads.push("公式判定・払戻／100円");
  const body=headRow(table,heads);
  for(const r of view.rows){
    const tr=body.insertRow(),d=r.models[m];
    const rank=cell(tr,r.ranks.join("–"));
    if(!r.in_nine)rank.append(node("small","10点のみ"));
    const horses=cell(tr,null);
    r.numbers.forEach((n,i)=>horses.append(node("span",n?n+"番 "+(r.names[i]||"馬名未収録"):"—")));
    const range=(values,percent)=>values?values.map((v,i)=>{
      const shown=percent?pct(v):v.toFixed(1);
      return shown+(percent && i===0 && d.buy && shown==="100.0%"?"超":"")+(r.odds[i]===9999.9?"以上":"");
    }).join("–")+(percent?"":"倍"):"—";
    cell(tr,range(r.odds,false));cell(tr,pct(d.p));cell(tr,range(d.expected,true));
    const action=cell(tr,null);
    action.append(node("span",d.buy?"購入":"見送り","ticket-choice"+(d.buy?" ticket-buy":"")));
    if(d.reason)action.append(node("small",d.reason));
    if(settled)cell(tr,r.status+" ／ "+money(r.payout));
  }
  const scroll=box("scroll",table);
  scroll.tabIndex=0;scroll.setAttribute("role","region");scroll.setAttribute("aria-label",title+"（横スクロール可）");
  panel.append(node("p","左右にスクロールして比較 ↔","scroll-note"),scroll);
}
function preoffTickets() {
  const section=$("wide-preoff"), el=$("wide-pre-body");
  section.hidden=resultView || lead!=="10";el.replaceChildren();
  if(section.hidden)return;
  const view=raceData?.wide_preoff;
  if(!view || view.phase==="waiting"){
    el.append(node("p",busy?"読み取り中…":failure?"記録を取得できません。":view?"10分前の固定待ちです。":"購入固定記録はまだ取得できません。","empty"));return;
  }
  el.append(node("p","各モデルの固定勝率順位1～5位から選定。先頭9組が基本で、4–5位は10点方式のみです。的中率は同じモデルの3着以内率の単純積で近似し、期待回収率の下限が100%を超えた組を購入します。","note"));
  for(const m of ["D","E"])modelTicketTable(el,m,view.model_ranked?.[m]);
}
function wideRace() {
  const el=$("wide-body"), wide=raceData?.wide;
  el.replaceChildren();
  if(!wide) {
    el.append(node("p","確定結果の受信後に表示します。","empty"));return;
  }
  const ref=wide.first_day_reference;
  el.append(node("h3","この競走の成績"),node("p","1点100円","meta-line"));
  strategyTable(el,wide.strategies);
  if(wide.locked_wagers)el.append(node("p","以下の買い目・払戻明細は保存済みの記録です。","note"));
  el.append(node("p","人気上位5頭の9組に、4番人気－5番人気を加えたのが10組選別です。各モデルの2頭の3着以内率の単純積で的中確率を近似し、ワイドオッズ下限を掛けた期待回収率が100%を超えた組を購入します。","note"));
  for(const m of ["D","E"])modelTicketTable(el,m,wide.model_ranked?.[m],true);
  ticketDetails(el,ref?{...ref,rows:ref.rows.slice(0,9)}:wide.ten,"人気基準9組選別",!!ref);
  ticketDetails(el,ref||wide.box_ev,"人気基準10組BOX選別",!!ref);
  boxDetails(el,wide.boxes,wide.box_sources);
}
function ticketDetails(el, v, title, retro=false) {
  const detail=node("details");
  detail.append(node("summary",title+"の買い目・購入判断・公式払戻"));
  if(!retro) detail.append(node("p",v.rule,"note"));
  if(v.market_time) detail.append(node("p","単勝人気 公表 "+stamp(v.market_time.win_published,true)+"／受信 "+stamp(v.market_time.win,true)
    +"　ワイド 公表 "+stamp(v.market_time.wide_published,true)+"／受信 "+stamp(v.market_time.wide,true),"note"));
  if(!v.rows.length) {
    detail.append(node("p","算出不可　"+Object.keys(retro?v.strategies.ten_D.reasons:v.summary.D.reasons).join("、"),"empty"));
  } else {
    detail.append(node("p",["D","E"].map(m=>m+" 予測固定 "+stamp(v.forecast_times[m],true)+
      (retro?"":"・購入判断 "+(v.times[m]?stamp(v.times[m],true):"未固定"))).join(" ／ "),"note"));
    const t=node("table",null,"wide-tickets"), heads=[retro?"最終人気・馬番／馬名":"10分前人気・馬番／馬名",retro?"確定ワイド":"10分前ワイド","モデルD","モデルE","公式払戻／100円"];
    const body=headRow(t,heads);
    for(const r of v.rows) {
      const tr=body.insertRow(), add=i=>{const c=cell(tr,null);c.dataset.label=heads[i];return c;};
      add(0).append(node("strong",r.ranks.join("－")+"番人気"),...r.numbers.map((n,i)=>node("span",n?n+"番 "+(r.names[i]||"馬名欠測"):"馬番欠測")));
      add(1).append(node("strong",r.odds?r.odds.map(o=>o.toFixed(1)+(o===9999.9?"以上":"")).join("–")+"倍":"欠測"));
      for(const [i,m] of ["D","E"].entries()){
        const s=r.models[m], c=add(2+i);
        c.append(node("strong",!retro && !v.times[m]?"判断未固定":s.buy?"仮想購入":"見送り",s.buy?"wide-buy":""),
          node("span","的中確率（近似） "+pct(s.p)),node("span","期待回収率 "+(s.expected?s.expected.map((p,j)=>pct(p)+(r.odds[j]===9999.9?"以上":"")).join("–"):"算出不可")));
        if(s.reason)c.append(node("small",s.reason));
      }
      add(4).append(node("strong",r.status),node("span",money(r.payout)));
    }
    detail.append(t);
  }
  el.append(detail);
}
function render() {
  if (resultView) lead = resultLead("E") || resultLead("D") || "10";
  const day=$("day").value.replaceAll("-",""), date=day.slice(0,4)+"年"+Number(day.slice(4,6))+"月"+Number(day.slice(6))+"日";
  const slot=raceData?.slots[lead], race=raceData;
  const program=(resultView && race?.result.program) || slot?.program || race?.schedule_program;
  const course=slot?.course || program;
  const missingNumber = dayData && !failure && !dayData.discovery_error && selection.number !== null && !$("race").value;
  $("hero-date").textContent=date+"　/　JRA";
  $("race-title").textContent=race ? race.venue+"　"+race.number+"R" : failure ? "開催情報を取得できません" : busy ? "開催情報を確認中" : missingNumber && $("venue").value ? "レース未選択" : "開催情報待ち";
  const meta = $("race-meta");
  const raceName=$("race-name");
  raceName.textContent=[program?.name,program?.grade ? "（"+program.grade+"）" : ""].filter(Boolean).join("");
  raceName.title=program?.name_source || "";
  raceName.hidden=!raceName.textContent;
  meta.textContent=race ? [slot.post ? "発走 "+stamp(slot.post) : "発走時刻未収録",course?.surface==="jump"?"障害":course?.surface,course?.meters ? course.meters+"m" : "",course?.going].filter(Boolean).join("　·　")
    : failure ? "更新ボタンで再取得できます。" : busy ? "本人PC内の固定記録を読み取っています。" : missingNumber ? "" : "公式の開催予定が台帳に届くと、競馬場とレースを選べます。";
  if (slot?.as_of) meta.append(node("span","入力取得 "+stamp(slot.as_of,true),"input-time"));
  $("updated").textContent=busy ? "読み取り中" : failure ? "取得失敗" : dayData ? "最終読取 "+stamp(race?.read_at || dayData.read_at,true) : "";
  $("feedback").replaceChildren();
  if (failure || dayData?.discovery_error) $("feedback").append(node("p",failure || "開催情報の取得失敗　"+human(dayData.discovery_error),"alert"));
  if (missingNumber) $("feedback").append(node("p",$("venue").value
    ? selection.venue+"には"+selection.number+"Rの登録がありません。別のレース番号を選べます。"
    : "この開催日の競走は未登録です。"+selection.number+"Rの選択を保持しています。","note"));
  $("refresh").disabled=busy;
  for(const l of ["60","10","Result"]) $("lead"+l).setAttribute("aria-pressed",String((resultView ? "Result" : lead)===l));
  $("evidence").hidden = resultView;
  $("hero-pace").hidden = resultView;
  $("result").hidden = !resultView;
  $("wide").hidden = !resultView;
  predictions();
  preoffTickets();
  paceReview();
  if (resultView) {
    results();
    wideRace();
  } else {
    evidence();
    pace();
  }
}
$("day").oninput=$("day").onchange=event=>{
  const input=event.currentTarget;
  if (!input.checkValidity()) {
    if (event.type==="change") input.reportValidity();
    return;
  }
  if (input.value!==requestedDay) { selectedHorse=null;update(true); }
};
$("venue").onchange=()=>{selection.venue=$("venue").value;selectedHorse=null;selectRaces();update(false);};
$("race").onchange=()=>{selection.number=dayData.races.find(r=>r.key===$("race").value).number;selectedHorse=null;update(false);};
$("refresh").onclick=()=>update(true);
for(const l of ["60","10","Result"]) $("lead"+l).onclick=()=>{resultView=l==="Result"; if (!resultView) lead=l; render();};
function revealSection(hash) {
  if ((hash === "#result" || hash === "#evidence") && resultView !== (hash === "#result")) {
    resultView = hash === "#result";
    render();
    document.getElementById(hash.slice(1)).scrollIntoView();
  }
}
for (const link of document.querySelectorAll("nav a")) link.onclick = () => revealSection(link.hash);
window.addEventListener("hashchange", () => revealSection(location.hash));
const japanDay=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo"}).format(new Date());
if (japanDay >= "2026-12-06") $("day").value = japanDay;
const linkedDay=new URLSearchParams(location.search).get("day");
if(/^\d{8}$/.test(linkedDay||"")) {
  const iso=linkedDay.slice(0,4)+"-"+linkedDay.slice(4,6)+"-"+linkedDay.slice(6);
  if(iso >= $("day").min && iso <= japanDay) $("day").value=iso;
}
update(true);
