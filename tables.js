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
  const labels=["方式","対象競走","購入点数","的中点数","購入額","払戻額","損益","回収率"];
  const body=headRow(table,labels);
  const notes=[];
  for(const [k,title] of strategies) {
    if (!stats[k]) continue;
    const s=stats[k], tr=body.insertRow();
    const ok=s.eligible>0;
    const values=[title,s.eligible+"/"+s.races,ok||s.tickets?s.tickets+"点":"—",ok?s.hits+"点":"—",ok||s.tickets?money(s.stake):"—",
      ok?money(s.gross):"—",ok?money(s.gross-s.stake):"—",ok&&s.stake?pct(s.gross/s.stake):"算出不可"];
    values.forEach((x,i)=>{cell(tr,x).dataset.label=labels[i];});
    const reasons=s.reasons||{};
    if(Object.keys(reasons).length) notes.push(title+"　"+Object.entries(reasons).map(([r,n])=>r+" "+n+"競走").join("、"));
  }
  el.append(table);
  if(notes.length) {
    const details=node("details");details.append(node("summary","対象外・欠測理由"),...notes.map(s=>node("p",s,"note")));el.append(details);
  }
}
