/* Resipi text parser: turns pasted or scanned text into name / servings / time / ingredients / steps,
   and scales ingredient amounts. */
(function (root) {
  const CATS = ["Ulam", "Soup", "Noodles & Rice", "Breakfast", "Merienda", "Dessert", "Drinks", "Others"];
  const KEYS = [
    ["Soup", /sinigang|nilaga|bulalo|tinola|sopas|lomi|\bsoup|sabaw|arroz caldo|lugaw|goto\b|batchoy|\bmami\b|bulanglang/i],
    ["Drinks", /juice|shake|smoothie|\btea\b|coffee|kape|gulaman|lemonade|calamansi drink|tsokolate|\bdrink/i],
    ["Dessert", /leche flan|halo.?halo|cake|ice cream|salad.*(fruit|macaroni|buko)|buko pandan|maja|dessert|cookie|brownie|pudding|\bpie\b|mango float|graham|pastillas|polvoron/i],
    ["Merienda", /turon|banana ?cue|bibingka|puto|kutsinta|suman|biko|palitaw|kakanin|empanada|siomai|lumpia|fish ?ball|okoy|camote|ginataang bilo|sandwich|merienda|snack/i],
    ["Noodles & Rice", /pancit|pansit|palabok|spaghetti|pasta|noodle|carbonara|lasagna|fried rice|sinangag|java rice|paella|bihon|canton|sotanghon/i],
    ["Breakfast", /tapa\b|tapsilog|silog|longganisa|tocino|pancake|omelet|champorado|breakfast|torta\b|french toast/i],
    ["Ulam", /adobo|kare.?kare|menudo|mechado|kaldereta|caldereta|afritada|sisig|lechon|bicol express|pinakbet|laing|paksiw|inihaw|bistek|steak|chicken|manok|pork|baboy|beef|baka|fish|isda|bangus|tilapia|hipon|shrimp|gulay|tofu|tokwa|giniling|curry/i]
  ];
  const guessCategory = t => { for (const [c, rx] of KEYS) if (rx.test(t)) return c; return "Others"; };

  /* ---------- amounts ---------- */
  const UF = { "¼": .25, "½": .5, "¾": .75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": .125, "⅜": .375, "⅝": .625, "⅞": .875, "⅕": .2, "⅙": 1 / 6 };
  const UC = Object.keys(UF).join("");
  const N = "(?:\\d+\\s*[" + UC + "]|[" + UC + "]|\\d+\\s+\\d+\\s*[\\/⁄]\\s*\\d+|\\d+\\s*[\\/⁄]\\s*\\d+|\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?|\\.\\d+)";
  const LEAD = new RegExp("^(" + N + ")(?:\\s*(-|–|—|to)\\s*(" + N + "))?(?![\\d\\/⁄])");
  function num(s) {
    s = s.trim().replace(/⁄/g, "/");
    let m;
    if ((m = s.match(new RegExp("^(\\d*)\\s*([" + UC + "])$")))) return (+m[1] || 0) + UF[m[2]];
    if ((m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/))) return +m[3] ? +m[1] + m[2] / m[3] : NaN;
    if ((m = s.match(/^(\d+)\s*\/\s*(\d+)$/))) return +m[2] ? m[1] / m[2] : NaN;
    return parseFloat(s.replace(/,/g, ""));
  }
  const FR = [[0, ""], [1 / 8, "⅛"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"], [1 / 2, "½"], [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [7 / 8, "⅞"], [1, ""]];
  function fmt(n, metric) {
    if (metric) return String(n >= 20 ? Math.round(n) : Math.round(n * 10) / 10 || Math.round(n * 100) / 100);
    if (n >= 20) return String(Math.round(n));
    let w = Math.floor(n + 1e-6), f = n - w, best = FR[0];
    for (const x of FR) if (Math.abs(x[0] - f) < Math.abs(best[0] - f)) best = x;
    if (best[0] === 1) return String(w + 1);
    if (!w && !best[1]) return String(Math.round(n * 100) / 100);
    return (w || "") + best[1];
  }
  const METRIC = /^\s*(g|gm|gms|grams?|kg|kgs|kilos?|ml|mls|l|liters?|litres?|cl)\b/i;
  /* splits "2 cups rice" into the amount to show and the rest, multiplied by k */
  function scaleLine(line, k) {
    const m = line.match(LEAD);
    if (!m) return ["", line];
    const rest = line.slice(m[0].length), a = num(m[1]), b = m[3] ? num(m[3]) : null;
    if (!isFinite(a) || (b !== null && !isFinite(b)) || /^\s*%/.test(rest)) return ["", line];
    if (k === 1) return [m[0].trim(), rest];
    const mt = METRIC.test(rest);
    return [fmt(a * k, mt) + (b !== null ? "–" + fmt(b * k, mt) : ""), rest];
  }

  /* ---------- minutes written inside a step ---------- */
  function timers(step) {
    const out = [], rx = /(\d+(?:\.\d+)?|half an)(?:\s*(?:-|–|to|or)\s*(\d+(?:\.\d+)?))?[\s-]*(hours?|hrs?|oras|minutes?|mins?|minuto|seconds?|secs?)\b/gi;
    let m;
    while ((m = rx.exec(step))) {
      const n = /half/i.test(m[1]) ? .5 : parseFloat(m[2] || m[1]);
      const s = Math.round(n * (/^(h|o)/i.test(m[3]) ? 3600 : /^m/i.test(m[3]) ? 60 : 1));
      if (s >= 5 && s <= 86400 && !out.some(t => t.s === s)) out.push({ s, label: m[0].trim() });
    }
    return out;
  }

  /* ---------- text to recipe ---------- */
  const H_ING = /^(?:mga\s+)?(ingredients?|sangkap|rekado|what you(?:'|’)?ll need|you will need)\b/i;
  const H_STEP = /^(?:cooking\s+)?(instructions?|directions?|procedures?|methods?|steps?|preparations?|how to (?:cook|make|prepare)|paraan(?: ng pagluluto)?|pagluluto|hakbang)\b(?!\s*\d)/i;
  const H_NOTE = /^(notes?|tips?|cook'?s notes?|paalala)\s*:?/i;
  const SERV = /(?:serves|servings?|good for|yields?|makes|para sa)\s*[:\-]?\s*(?:about\s*)?(\d{1,3})|(\d{1,3})(?:\s*(?:-|–|to)\s*\d{1,3})?\s*(?:servings?|persons?|people|pax|katao)/i;
  const TIME = /((?:prep|cook|cooking|preparation|total|bake|baking)(?:aration)?\s*time|\btime\b|oras ng pagluluto)\s*[:\-]?\s*(.+)/i;
  const BUL = /^[\s•●○▪▫◦·*☐☑✓✔➤►»–—-]+/;
  function mins(s) {
    let t = 0, m; const rx = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h\b|minutes?|mins?|m\b)/gi;
    while ((m = rx.exec(s))) t += m[1] * (/^h/i.test(m[2]) ? 60 : 1);
    return Math.round(t);
  }
  const isHead = (l, rx) => l.length < 48 && rx.test(l) && !LEAD.test(l);
  function parseRecipe(text) {
    let lines = String(text || "").replace(/\r/g, "").split("\n").map(l => l.replace(/\s+/g, " ").trim()).filter(l => l && !/^#\w/.test(l) && !/^(https?:|www\.)/i.test(l));
    const r = { name: "", servings: 0, minutes: 0, ingredients: [], steps: [], notes: "", category: "Others" };
    const hasIng = lines.some(l => isHead(l.replace(BUL, ""), H_ING)), hasStep = lines.some(l => isHead(l.replace(BUL, ""), H_STEP));
    let mode = "top", times = {}, notes = [], raw = [], intro = [];
    for (let l of lines) {
      const bul = /^[•●○▪▫◦·*☐☑✓✔➤►»–—-]\s*\S/.test(l);
      const c = l.replace(BUL, "").trim(); if (!c) continue;
      if (isHead(c, H_ING)) { mode = "ing"; const a = c.split(":").slice(1).join(":").trim(); if (a) r.ingredients.push(...a.split(/,\s*/)); continue; }
      if (isHead(c, H_STEP)) { mode = "step"; const a = c.split(":").slice(1).join(":").trim(); if (a) raw.push(a); continue; }
      if (H_NOTE.test(c) && (hasIng || hasStep) && mode !== "top" && (c.length < 14 || /^\w+['’\w ]*:/.test(c))) { mode = "note"; const a = c.replace(H_NOTE, "").trim(); if (a) notes.push(a); continue; }
      if (mode !== "step" && mode !== "note" && c.length < 90) {
        let used = false; const s = c.match(SERV), t = c.match(TIME);
        if (s && !r.servings && (mode === "top" || !LEAD.test(c) || /serving|pax|person|people/i.test(c))) { r.servings = +(s[1] || s[2]); used = true; }
        if (t && mins(t[2])) { times[/total/i.test(t[1]) ? "total" : t[1].toLowerCase()] = mins(t[2]); used = true; }
        if (used) continue;
      }
      if (mode === "top") {
        const qty = LEAD.test(c) && !/^\d+\s*[.)]\s/.test(c);
        if (!r.name && !qty && !bul && /[A-Za-zÀ-ÿ]{3}/.test(c)) { r.name = c.replace(/\s*[-–|]?\s*\brecipe\b\s*:?$/i, "").replace(/[:*_]+$/g, "").trim().slice(0, 80) || c; continue; }
        if (hasIng) { intro.push(c); continue; }
        if (/^\d+\s*[.)]\s/.test(c) || (r.ingredients.length && c.length > 60)) { mode = hasStep ? "top" : "step"; raw.push(c); continue; }
        if (qty || bul || r.ingredients.length) r.ingredients.push(c); else if (c.length > 60) raw.push(c); else intro.push(c);
        continue;
      }
      if (mode === "ing") {
        if (!hasStep && r.ingredients.length && (/^(\d+\s*[.)]|step\s*\d+)\s*[:.]?\s*[A-Za-z]/i.test(c) || c.length > 90)) { mode = "step"; raw.push(c); continue; }
        const x = c.replace(/^\d+\s*[.)]\s+(?=\D)/, ""), last = r.ingredients[r.ingredients.length - 1];
        if (last && !bul && (/[,(]$/.test(last) || (last.split("(").length > last.split(")").length))) r.ingredients[r.ingredients.length - 1] = last + " " + x;
        else r.ingredients.push(x);
      } else if (mode === "step") raw.push(bul ? "\u0001" + c : c);
      else notes.push(c);
    }
    // steps: numbered lines start a step; otherwise join lines that were only wrapped
    const NUMD = /^(?:\u0001)?(?:step\s*)?\d{1,2}\s*[.):]\s*(?!\d)/i, numbered = raw.filter(l => NUMD.test(l)).length >= 2;
    for (const l of raw) {
      const starts = NUMD.test(l) || l[0] === "\u0001", t = l.replace("\u0001", "").replace(NUMD, "").trim(); if (!t) continue;
      const last = r.steps[r.steps.length - 1];
      if (last !== undefined && !starts && (numbered || !/[.!?)]$/.test(last))) r.steps[r.steps.length - 1] = last + " " + t;
      else r.steps.push(t);
    }
    if (r.steps.length === 1 && r.steps[0].length > 160) r.steps = r.steps[0].split(/(?<=[.!?])\s+(?=[A-Z])/);
    r.minutes = times.total || Object.values(times).reduce((a, b) => a + b, 0);
    r.notes = [...intro, ...notes].join("\n").slice(0, 2000);
    r.category = guessCategory(r.name) !== "Others" ? guessCategory(r.name) : guessCategory(lines.slice(0, 25).join(" "));
    return r;
  }
  /* ---------- Ref inventory: amounts, units and names ---------- */
  const UNITS = ["pc", "kg", "g", "L", "ml", "pack", "can", "bottle", "bundle", "head", "clove", "cup", "tbsp", "tsp", "slice", "tray", "sack", "jar"];
  const UW = [["kg", /^(kgs?|kilos?|kilograms?)$/], ["g", /^(g|gms?|grams?|grm)$/], ["ml", /^(mls?|milliliters?)$/], ["L", /^(l|lt|ltr|liters?|litres?)$/], ["lb", /^(lbs?|pounds?)$/], ["oz", /^(oz|ounces?)$/],
    ["cup", /^(cups?|tasa)$/], ["tbsp", /^(tbsps?|tablespoons?|kutsara)$/], ["tsp", /^(tsps?|teaspoons?|kutsarita)$/], ["pack", /^(packs?|packets?|pkts?|pck|sachets?|pouch(es)?|box(es)?|bags?|tubs?|supot|pakete)$/], ["can", /^(cans?|tins?|lata)$/],
    ["bottle", /^(bottles?|btls?|bote)$/], ["bundle", /^(bundles?|bunch(es)?|tali|stalks?)$/], ["head", /^(heads?|bulbs?|ulo)$/], ["clove", /^(cloves?|butil)$/], ["slice", /^(slices?)$/], ["tray", /^trays?$/], ["sack", /^(sacks?|sako)$/], ["jar", /^jars?$/],
    ["pc", /^(pcs?|pieces?|piraso|pirasong|s)$/]];
  const unitOf = w => { w = String(w || "").toLowerCase().replace(/\.$/, ""); const u = UW.find(x => x[1].test(w)); return u ? u[0] : ""; };
  const FAM = { g: ["m", 1], kg: ["m", 1000], lb: ["m", 453.6], oz: ["m", 28.35], ml: ["v", 1], L: ["v", 1000], cup: ["v", 240], tbsp: ["v", 15], tsp: ["v", 5], clove: ["c", 1], head: ["c", 10] };
  /* amount in another unit, or null when it can't be worked out (cups of sugar to kilos) */
  function conv(q, a, b) { if (a === b) return q; const x = FAM[a], y = FAM[b]; return x && y && x[0] === y[0] ? q * x[1] / y[1] : null; }
  const qtyText = (q, u) => { const r = q >= 100 ? Math.round(q) : Math.round(q * 100) / 100; return r.toLocaleString("en-US") + " " + u + (r > 1 && !/^(kg|g|L|ml|tbsp|tsp)$/.test(u) ? "s" : ""); };
  const nice = (q, u) => u === "g" && q >= 1000 ? [q / 1000, "kg"] : u === "ml" && q >= 1000 ? [q / 1000, "L"] : u === "kg" && q < 1 ? [q * 1000, "g"] : u === "L" && q < 1 ? [q * 1000, "ml"] : [q, u];
  /* "1 kg chicken, cut into pieces" -> {qty:1, unit:"kg", name:"chicken"} */
  function parseItem(line) {
    let s = String(line || "").replace(BUL, "").trim(), qty = null, unit = "";
    const m = s.match(LEAD);
    if (m) { qty = num(m[3] || m[1]); s = s.slice(m[0].length).trim(); const p = s.match(/^\((\d+(?:\.\d+)?)\s*(kg|g|ml|l)\b[^)]*\)\s*/i); if (p) s = s.slice(p[0].length);
      const w = s.match(/^([A-Za-z]+)\.?(?=\s|$)/), u = w && unitOf(w[1]); if (u) { unit = u; s = s.slice(w[0].length).replace(/^\s*(of|na|ng)\s+/i, "").trim(); } }
    s = s.replace(/\([^)]*\)/g, " ").split(/[,;]|\s+(?:or|for|to taste|as needed|plus)\b/i)[0].replace(/\s+/g, " ").trim();
    if (qty !== null && (!isFinite(qty) || qty <= 0)) qty = null;
    return { qty, unit: unit || (qty !== null ? "pc" : ""), name: s };
  }
  const PHR = [[/\b(bell|red|green) peppers?\b/g, "capsicum"], [/\bwhole pepper ?corns?\b|\bpepper ?corns?\b|\bpaminta\b/g, "pepper"], [/\bcoconut (milk|cream)\b/g, "gata"], [/\bcooking oil\b|\bvegetable oil\b|\bmantika\b/g, "oil"], [/\bfish sauce\b/g, "patis"], [/\bsoy sauce\b/g, "toyo"], [/\bspring onions?\b|\bgreen onions?\b/g, "scallion"]];
  const SYN = { manok: "chicken", baboy: "pork", baka: "beef", bawang: "garlic", sibuyas: "onion", kamatis: "tomato", suka: "vinegar", asin: "salt", asukal: "sugar", itlog: "egg", bigas: "rice", luya: "ginger", hipon: "shrimp", tokwa: "tofu", patatas: "potato", isda: "fish", talong: "eggplant", labanos: "radish", saging: "banana", gatas: "milk", harina: "flour", repolyo: "cabbage", karot: "carrot", mais: "corn", keso: "cheese" };
  const DESC = new Set("fresh chopped minced sliced diced crushed peeled large medium small ripe whole ground giniling boneless skinless dried frozen cooked uncooked ribs rib belly thigh leg breast wing drumstick fillet sirloin shank loin liempo pigue kasim cut piece strip a of the and na ng sa extra virgin".split(" "));
  const sing = w => /(ss|us|is)$/.test(w) || w.length < 4 ? w : w.replace(/eaves$/, "eaf").replace(/ies$/, "y").replace(/(tomato|potato|mango)es$/, "$1").replace(/(ch|sh|x)es$/, "$1").replace(/s$/, "");
  function toks(n) { let s = String(n).toLowerCase(); for (const [a, b] of PHR) s = s.replace(a, b); const all = s.split(/[^a-zñ]+/).filter(w => w.length > 1).map(sing).map(w => SYN[w] || w), k = all.filter(w => !DESC.has(w)); return k.length ? k : all; }
  /* same food? the main word must agree, and one name must contain the other */
  function match(a, b) { const x = toks(a), y = toks(b); if (!x.length || !y.length || x[x.length - 1] !== y[y.length - 1]) return 0; const [s, l] = x.length <= y.length ? [x, y] : [y, x]; return s.every(w => l.includes(w)) ? s.length / l.length : 0; }
  const isWater = n => /^(hot |cold |warm |boiling |tap )?(water|tubig|ice)$/i.test(String(n).trim());

  const NOTFOOD = /total|change|cash|tender|vat\b|vatable|amount|discount|balance|subtotal|payment|card|gcash|invoice|receipt|tin\b|min\b|serial|cashier|customer|items?\s*(sold|purchased|:)|qty\b|tel\b|phone|date|time|thank|address|points|zero.?rated|exempt|less\b|senior|acknowledg|permit|accred|bag\b/i;
  function parseGrocery(text) {
    const out = [], ls = String(text || "").split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
    for (const l of ls) {
      const mult = l.match(/^(\d{1,3}(?:\.\d+)?)\s*(kg)?\s*[x@×]\s*(?:p|php|₱)?\s*[\d,.]+/i);
      if (mult && out.length && !/[a-z]{3}/i.test(l.replace(mult[0], ""))) { const o = out[out.length - 1]; if (mult[2]) { o.qty = +mult[1]; o.unit = "kg"; } else if (+mult[1] > 1) o.qty = Math.round(o.qty * mult[1] * 1000) / 1000; continue; }
      if (NOTFOOD.test(l) || !/\d[.,]\s?\d{2}\s*[A-Za-z*]{0,2}$/.test(l)) continue;
      let s = l.replace(/(?:p|php|₱)?\s*-?[\d,]*\d[.,]\s?\d{2}\s*[A-Za-z*]{0,2}$/i, "").replace(/\b\d{6,}\b/g, " ").trim(), n = 1, q = null, u = "";
      s = s.replace(/^(\d{1,2})\s*x?\s+(?=[A-Za-z])/i, (m, a) => { n = +a || 1; return ""; }).replace(/\s*[x@]\s*[\d.,]+$/i, "");
      s = s.replace(/(\d+(?:\.\d+)?)\s*(kgs?|gms?|g|mls?|ltr?|l|pcs?|'?s)(?![a-z])/i, (m, a, b) => { q = +a; u = unitOf(b.replace("'", "")); return " "; });
      s = s.replace(/[^A-Za-zÀ-ÿ&'\- ]/g, " ").replace(/\s+/g, " ").trim();
      if ((s.match(/[A-Za-z]/g) || []).length < 3) continue;
      out.push({ name: s.charAt(0) + s.slice(1).toLowerCase(), qty: q ? Math.round(q * n * 1000) / 1000 : n, unit: q && u ? u : "pack" });
    }
    return out.slice(0, 80);
  }

  root.ResipiParse = { UNITS, unitOf, conv, qtyText, nice, parseItem, match, isWater, parseGrocery, num, CATS, parseRecipe, scaleLine, timers, guessCategory, fmt };
  if (typeof module !== "undefined") module.exports = root.ResipiParse;
})(typeof window !== "undefined" ? window : globalThis);
