"use strict";
// GitHub Pages serves the existing watchboard assets unchanged. Translate its three
// read-only API requests to the small, explicitly exported static JSON collection.
const pagesFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  if (typeof input !== "string" || !input.startsWith("/api/")) return pagesFetch(input, init);
  const request = new URL(input, location.origin);
  let path;
  if (request.pathname === "/api/day") {
    const day = request.searchParams.get("day") || "";
    if (/^20\d{6}$/.test(day)) path = "/data/day/" + day + ".json";
  } else if (request.pathname === "/api/race") {
    const key = request.searchParams.get("key") || "";
    if (/^20\d{14}$/.test(key)) path = "/data/race/" + key + ".json";
  } else if (request.pathname === "/api/performance") {
    const period = request.searchParams.get("period") || "all";
    const value = request.searchParams.get("value") || "";
    const lengths = {all: 0, day: 8, month: 6, year: 4};
    if (Object.hasOwn(lengths, period) && value.length === lengths[period] && /^\d*$/.test(value)) {
      path = "/data/performance/" + period + (value ? "-" + value : "") +
        (request.searchParams.get("view") === "analysis" ? "-analysis" : "") + ".json";
    }
  }
  return path ? pagesFetch(path, init) : Promise.resolve(new Response(JSON.stringify({error:"not_found"}),
    {status:404, headers:{"Content-Type":"application/json"}}));
};
