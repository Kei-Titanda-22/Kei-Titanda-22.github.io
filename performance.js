"use strict";
const query=new URLSearchParams(location.search);
const analysis=location.pathname.replace(/\/$/,"")==="/performance/analysis";
const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo"}).format(new Date());
const lengths={day:8,month:6,year:4,all:0};
const minimumClass=$("minimum-class");
const venueFilters=new Map();
let report=null, generation=0, requested="";

function periodInput(raw) {
  const kind=$("period").value, input=$("value");
  $("value-label").hidden=kind==="all";
  if(kind==="all")return;
  const digits=raw?.length===lengths[kind] && /^\d+$/.test(raw)?raw:today.replaceAll("-","").slice(0,lengths[kind]);
  input.type={day:"date",month:"month",year:"number"}[kind];
  $("value-title").textContent={day:"開催日",month:"年月",year:"年"}[kind];
  input.min={day:"2026-12-05",month:"2026-12",year:"2026"}[kind];
  input.max={day:today,month:today.slice(0,7),year:today.slice(0,4)}[kind];
  input.value=[digits.slice(0,4),digits.slice(4,6),digits.slice(6,8)].filter(Boolean).join("-");
}
function modelPerformance() {
  const el=$("performance"), row=report?.model?.[$("horizon").value];
  el.replaceChildren();
  if(!row){el.append(node("p","この期間の予測精度は夜間集計待ち、または記録がありません。","empty"));return;}
  el.append(node("p",report.model_days+"開催日　／　D固定 "+row.D_sealed+"件・E固定 "+row.E_sealed+
    "件　／　比較 "+row.compared+"競走・"+row.starters+"頭","note"));
  if(row.compared){
    const t=node("table"), body=headRow(t,["指標","D","E"]);
    for(const [k,label] of [["win_logloss","勝利 Log Loss"],["top3_logloss","3着以内 Log Loss"],["win_brier","勝利 Brier"],
        ["top3_brier","3着以内 Brier"],["pick_win","◎ 勝率"],["pick_top3","◎ 3着以内率"]]){
      const tr=body.insertRow();cell(tr,label);
      for(const m of ["D","E"])cell(tr,k.startsWith("pick")?pct(row[m][k]):row[m][k].toFixed(4));
    }
    el.append(t);
  }
  const p=row.pace;
  el.append(node("p",p?.n?"Eの展開的中率 "+pct(p.accuracy)+"（"+p.hits+"/"+p.n+"競走） ／ 3分類 Log Loss "+p.logloss.toFixed(4):"Eの展開予測の評価対象は0競走です。","note"));
}
function venueReport(venue) {
  const detail=node("details",null,"course-venue");
  const state=venueFilters.get(venue.venue) ?? {open:false,surface:"",distance:""};
  venueFilters.set(venue.venue,state);
  detail.append(node("summary",venue.venue+"　"+venue.scores.market.races+"競走"));
  detail.open=state.open;
  detail.addEventListener("toggle",()=>{
    if(!detail.isConnected)return;
    state.open=detail.open;
    if(!detail.open || detail.querySelector("select"))return;
    const filters=box("report-filters"), result=box("");
    function picker(label,all){
      const field=node("label",label), select=node("select");
      select.add(new Option(all,"")); field.append(select);filters.append(field);
      return select;
    }
    const surface=picker("走路","全走路"), distance=picker("距離","全距離");
    const order=["芝","ダート","障害"];
    for(const name of [...new Set([...order,...Object.keys(venue.surfaces)])])
      if(Object.hasOwn(venue.surfaces,name))surface.add(new Option(name,name));
    if(Object.hasOwn(venue.surfaces,state.surface))surface.value=state.surface;
    function show(){
      const track=venue.surfaces[surface.value];
      result.replaceChildren();
      strategyTable(result,track?.distances[distance.value] ?? track?.scores ?? venue.scores);
    }
    function setTrack(){
      distance.length=1;
      const track=venue.surfaces[surface.value];
      for(const m of Object.keys(track?.distances || {}).sort((a,b)=>a-b))
        distance.add(new Option(Number(m)>0 ? m+"m" : "距離未収録",m));
      distance.disabled=!track;
      if(Object.hasOwn(track?.distances || {},state.distance))distance.value=state.distance;
      show();
    }
    surface.onchange=()=>{state.surface=surface.value;state.distance="";setTrack();};
    distance.onchange=()=>{state.distance=distance.value;show();};
    detail.append(filters,result);setTrack();
  });
  return detail;
}
function draw() {
  const el=$("wide-performance");el.replaceChildren();
  const venues=analysis ? [] : (report?.venues || []);
  $("course-report").hidden=!venues.length;
  $("course-venues").replaceChildren(...venues.map(venueReport));
  if(analysis) modelPerformance();
  if(!report)return;
  const {dates,scores}=report;
  const format=d=>d.slice(0,4)+"/"+d.slice(4,6)+"/"+d.slice(6);
  const coverage=dates.length?dates.length+"開催日　"+format(dates[0])+(dates.length>1?" ～ "+format(dates.at(-1)):""):"この期間の開催記録はありません";
  $("coverage").textContent=coverage+(analysis?"　／　全方式共通 "+scores.market.races+"競走":"");
  if(dates.length)strategyTable(el,scores);
  else el.append(node("p",minimumClass && minimumClass.value!=="all" ?
    "選んだ期間・クラスに該当する成績はありません。" : "この期間に該当する成績はありません。","empty"));
}
async function loadPeriod() {
  const period=$("period").value, input=$("value");
  const value=period==="all"?"":input.value.replaceAll("-","");
  const params=new URLSearchParams({period,value});
  const analysisLinkQuery=params.toString();
  if(minimumClass && minimumClass.value!=="all")params.set("min_class",minimumClass.value);
  if(requested===params.toString())return;
  const token=++generation;
  report=null;draw();
  requested="";
  if(period!=="all" && (!input.checkValidity() || value.length!==lengths[period])){
    $("coverage").textContent="集計する期間を入力してください。";return;
  }
  requested=params.toString();
  $("race-link").href=period==="day"?"/?day="+value+"#result":"/#result";
  $("analysis-link").href=(analysis?"/performance":"/performance/analysis")+"?"+analysisLinkQuery;
  history.replaceState(null,"",location.pathname+"?"+params);
  if(analysis)params.set("view","analysis");
  $("coverage").textContent="保存記録を集計中…";
  try{
    const response=await fetch("/api/performance?"+params,{cache:"no-store"});
    if(!response.ok)throw Error("集計を取得できません。ページを再読み込みしてください。");
    const data=await response.json();
    if(token!==generation)return;
    report=data;
    draw();
  }catch(error){if(token===generation){requested="";$("coverage").textContent=error.message;}}
}
if(Object.hasOwn(lengths,query.get("period")))$("period").value=query.get("period");
if(minimumClass && Array.from(minimumClass.options).some(option=>option.value===query.get("min_class"))){
  minimumClass.value=query.get("min_class");
}
if(analysis){
  document.title="詳細分析｜競馬AI観戦室";
  document.querySelector("h1").textContent="詳細分析";
  $("wide-title").textContent="共通対象のワイド成績";
  $("analysis-link").textContent="累積成績へ戻る →";
  $("model-analysis").hidden=false;
}
periodInput(query.get("value"));
$("period").onchange=()=>{periodInput();loadPeriod();};
$("value").oninput=$("value").onchange=loadPeriod;
if(minimumClass)minimumClass.onchange=loadPeriod;
$("horizon").onchange=modelPerformance;
loadPeriod();
