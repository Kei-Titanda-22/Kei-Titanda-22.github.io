"use strict";
const $ = id => document.getElementById(id);
const node = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = String(text);
  if (cls) el.className = cls;
  return el;
};
function box(cls, ...children) {
  const el = node("div", null, cls);
  el.append(...children);
  return el;
}
const pct = v => Number.isFinite(v) ? (v * 100).toFixed(1) + "%" : "—";

function cell(tr, text, cls, tag = "td") {
  const c = node(tag, text, cls); tr.append(c); return c;
}
function columns(tr, titles) { for (const t of titles) cell(tr, t, "", "th"); }
function headRow(table, titles) {
  const tr = table.createTHead().insertRow(); columns(tr, titles);
  return table.createTBody();
}

const money = n => Number.isFinite(n) ? n.toLocaleString("ja-JP")+"円" : "未精算";
const boxStrategies = [["market","人気5頭BOX・無条件"],["D","D順位5頭BOX・無条件"],["E","E順位5頭BOX・無条件"]];
const strategies = [["rank_nine_D","D順位9点・期待値選別"],["rank_nine_E","E順位9点・期待値選別"],
  ["rank_ten_D","D順位10点・期待値選別"],["rank_ten_E","E順位10点・期待値選別"],
  ["nine_D","人気9点・期待値選別 D"],["nine_E","人気9点・期待値選別 E"],
  ["ten_D","人気BOX10組・期待値選別 D"],["ten_E","人気BOX10組・期待値選別 E"],...boxStrategies];
function strategyTable(el, stats) {
  const table=node("table",null,"strategy-table");
  const scope=stats.market?.roi;
  const locked=Object.hasOwn(stats.market??{},"graded");
  const labels=["方式","対象競走","購入点数","的中点数","購入額","払戻額","損益","回収率"];
  if(locked){
    el.append(node("p","発走前に購入判断を固定し、精算が確定した競走を集計。事前に定めたルールと発走前の上位5頭から買い目が一意に決まる無条件BOXを含む。新馬戦除外。全見送りも対象。払戻額は返還・特払を含み、的中率は通常判定の買い目で算出。","note"));
    labels.splice(4,0,"的中率");
    labels.splice(7,0,"返還額");
  }
  if(scope){
    const excluded=scope.unknown_condition?"・競走条件不明 "+scope.unknown_condition+"競走を保留":"";
    el.append(node("p","回収率は新馬戦除外（"+scope.excluded_debut+"競走）"+excluded+
      "。購入額・払戻額・損益は同じ範囲。購入点数・的中点数は全競走。","note"));
    labels.splice(4,0,"回収率対象");
  }
  const body=headRow(table,labels);
  const notes=[];
  for(const [k,title] of strategies) {
    if (!stats[k]) continue;
    const s=stats[k], tr=body.insertRow();
    const ok=s.eligible>0;
    const amounts=s.roi??s, hasAmounts=amounts.eligible>0;
    const values=[title,s.eligible+"/"+s.races,ok||s.tickets?s.tickets+"点":"—",ok?s.hits+"点":"—"];
    if(locked)values.push(s.graded?pct(s.hits/s.graded):"算出不可");
    if(scope)values.push(amounts.eligible+"/"+amounts.races);
    values.push(hasAmounts||(!scope&&s.tickets)?money(amounts.stake):"—",hasAmounts?money(amounts.gross):"—",
      hasAmounts?money(amounts.gross-amounts.stake):"—",hasAmounts&&amounts.stake?pct(amounts.gross/amounts.stake):"算出不可");
    if(locked)values.splice(7,0,ok?money(s.refund_yen):"—");
    values.forEach((x,i)=>{cell(tr,x).dataset.label=labels[i];});
    const reasons=s.reasons||{};
    if(s.fixed_input_races)notes.push(title+"　発走前の上位5頭と事前ルールで買い目確定 "+s.fixed_input_races+"競走");
    if(Object.keys(reasons).length) notes.push(title+"　"+Object.entries(reasons).map(([r,n])=>r+" "+n+"競走").join("、"));
  }
  el.append(table);
  if(notes.length) {
    const details=node("details");details.append(node("summary","対象外・欠測理由"),...notes.map(s=>node("p",s,"note")));el.append(details);
  }
}
