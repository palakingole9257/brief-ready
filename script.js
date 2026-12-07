/* ===== BriefReady frontend =====
   Change API only if your teammate's server runs somewhere else.
   NEVER put an AI key in this file: it stays on the backend. */
const API = "http://localhost:8000";

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LABEL = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" };
const WEIGHT = { high: 3, medium: 2, low: 1 };

const SAMPLES = {
  Website: "Build a modern website quickly for my bakery. It should look clean and simple, with a menu and online ordering. I will send the photos later. Launch ASAP.",
  "Mobile app": "We need a simple mobile app for our gym members to book classes. It should be user-friendly and work on iPhone. Budget is affordable. We want it in a few weeks.",
  Software: "Create a dashboard for our sales team that shows reports. It must be fast and scalable, and connect to our CRM. Some admin features are needed. Deadline is 30 March.",
  Marketing: "Plan a social media campaign for our new cafe. We want high-quality posts, a few reels and some ads. Our budget is 50,000 rupees. Start soon."
};

let S = { data: null, items: [], approved: {}, dirty: false, first: 0, filter: "all", t: null };

/* ---------- helpers ---------- */
const effStatus = i => (i.answer && i.answer.trim()) ? "confirmed" : i.status;
const isOpen = i => effStatus(i) !== "confirmed" || !i.verified && !(i.answer && i.answer.trim());
function risk(items) {
  let total = 0, open = 0;
  items.forEach(i => { const w = WEIGHT[i.impact] || 2; total += w; if (isOpen(i)) open += w; });
  return total ? Math.round(100 * open / total) : 0;
}
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.id); toast.id = setTimeout(() => t.classList.remove("show"), 2000);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied"); }
  catch { toast("Copy failed. Select the text and press Ctrl+C."); }
}
function download(name, mime, content) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
async function post(path, body) {
  const r = await fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : "The server rejected this request.");
  return d;
}

/* ---------- input ---------- */
const input = $("#requestInput");
$("#templates").insertAdjacentHTML("beforeend", Object.keys(SAMPLES).map(k => `<button class="chip" data-s="${k}">${k}</button>`).join(""));
$("#templates").addEventListener("click", e => {
  const k = e.target.dataset.s; if (!k) return;
  input.value = SAMPLES[k]; $("#ptype").value = k; input.dispatchEvent(new Event("input"));
});
try { input.value = localStorage.getItem("br_draft") || ""; } catch { }
input.addEventListener("input", () => {
  const n = input.value.length;
  $("#count").textContent = n + " / 8000";
  $("#analyseBtn").disabled = n > 8000;
  try { localStorage.setItem("br_draft", input.value); } catch { }
});
input.dispatchEvent(new Event("input"));

async function analyse() {
  const text = input.value.trim(), btn = $("#analyseBtn");
  $("#error").textContent = "";
  if (text.length < 20) { $("#error").textContent = "Write at least 20 characters."; return; }
  btn.disabled = true; btn.textContent = "Analysing...";
  try {
    const d = await post("/api/analyze", { text });
    S = { data: d, items: d.items, approved: {}, dirty: false, first: risk(d.items), filter: "all", t: null, orig: JSON.stringify(d.items) };
    document.body.classList.add("has");
    renderAll(); view("overview");
  } catch (e) {
    $("#error").textContent = e.message === "Failed to fetch"
      ? "Cannot reach the server. Start the backend and check the API address in script.js."
      : e.message;
  } finally { btn.disabled = false; btn.textContent = "Analyse request"; }
}
$("#analyseBtn").onclick = analyse;


/* ---------- rendering ---------- */
function renderAll() { renderRisk(); renderText(); renderItems(); renderQuestions(); renderBrief(); renderChecklist(); renderWarn(); renderSug(); renderEst(); }

function renderRisk() {
  const r = risk(S.items), c = { confirmed: 0, unclear: 0, missing: 0 }, n = S.items.length || 1;
  S.items.forEach(i => c[effStatus(i)]++);
  const done = S.items.filter(i => S.approved[i.id]).length;
  $("#riskNum").textContent = r;
  const g = $("#riskFill"); g.style.strokeDashoffset = 100 - r;
  g.setAttribute("class", "g-fill " + (r >= 60 ? "" : r >= 30 ? "mid" : "low"));
  $("#riskLabel").textContent = r >= 60 ? "High risk" : r >= 30 ? "Some gaps to close" : "Clear enough to start";
  $("#riskDelta").textContent = r !== S.first ? "Started at " + S.first : "Lower is better";
  $("#cOk").textContent = c.confirmed; $("#cUn").textContent = c.unclear; $("#cMi").textContent = c.missing;
  $("#sOk").style.width = 100 * c.confirmed / n + "%";
  $("#sUn").style.width = 100 * c.unclear / n + "%";
  $("#sMi").style.width = 100 * c.missing / n + "%";
  $("#appr").textContent = `${done} of ${S.items.length} points approved`;
}

function renderText() {
  const t = S.data.original_text;
  const segs = S.items.filter(i => i.evidence)
    .map(i => ({ s: i.evidence.start, e: i.evidence.end, id: i.id, st: effStatus(i) }))
    .sort((a, b) => a.s - b.s);
  let out = "", pos = 0, n = 0;
  for (const g of segs) {
    if (g.s < pos) continue; // skip overlaps
    out += esc(t.slice(pos, g.s)) + `<mark class="m-${g.st}" data-id="${g.id}" style="--d:${n++ * 90}ms" tabindex="0">${esc(t.slice(g.s, g.e))}</mark>`;
    pos = g.e;
  }
  $("#original").innerHTML = out + esc(t.slice(pos));
}

function renderItems() {
  const all = S.items, f = S.filter;
  const count = k => all.filter(i => effStatus(i) === k).length;
  const done = all.filter(i => S.approved[i.id]).length;
  $("#filters").innerHTML = [["all", "All " + all.length], ["confirmed", "Confirmed " + count("confirmed")],
    ["unclear", "Unclear " + count("unclear")], ["missing", "Missing " + count("missing")]]
    .map(([k, l]) => `<button class="chip ${f === k ? "on" : ""}" data-f="${k}">${l}</button>`).join("")
    + `<span class="hint">Approved ${done}/${all.length}</span>`;
  const list = all.filter(i => f === "all" || effStatus(i) === f);
  $("#items").innerHTML = list.map(i => {
    const st = effStatus(i);
    return `<article class="item ${st}" id="item-${i.id}" data-id="${i.id}">
      <div class="ihead"><span class="pill ${st}">${LABEL[st]}</span><span class="imp">${i.impact} impact</span>${i.verified ? "" : '<span class="warn">Quote not verified</span>'}</div>
      <h3>${esc(i.title)}</h3>
      ${i.evidence ? `<blockquote>${esc(i.evidence.quote)}</blockquote>` : ""}
      <p class="why">${esc(i.explanation)}</p>
      <div class="irow">
        <label>Status <select data-act="status">${Object.keys(LABEL).map(k => `<option value="${k}" ${k === st ? "selected" : ""}>${LABEL[k]}</option>`).join("")}</select></label>
        <label class="ans">Client's answer <input data-act="answer" value="${esc(i.answer || "")}" placeholder="Paste the answer here"></label>
        <label class="ok"><input type="checkbox" data-act="approve" ${S.approved[i.id] ? "checked" : ""}> Approved${S.approved[i.id] ? " by " + esc(S.approved[i.id]) : ""}</label>
      </div></article>`;
  }).join("") || `<p class="empty">Nothing in this group.</p>`;
}

function renderQuestions() {
  const qs = S.data.questions;
  $("#qList").innerHTML = qs.map(q => `<li data-item="${q.item_id}"><span class="pill ${q.impact}">${q.impact} priority</span>
    <p>${esc(q.text)}</p><input placeholder="Client's reply" aria-label="Client's reply"></li>`).join("")
    || `<p class="empty">Every question is answered. The brief is complete.</p>`;
  $("#copyQ").hidden = !qs.length;
  $("#topQ").innerHTML = qs.slice(0, 3).map(q => `<li><span class="pill ${q.impact}">${q.impact}</span> ${esc(q.text)}</li>`).join("")
    || `<li class="empty">No open questions.</li>`;
  $("#navQ").textContent = qs.length || "";
}

function renderBrief() {
  if (!S.dirty) $("#briefText").value = S.data.brief_markdown;
  $("#briefNote").hidden = !S.dirty;
  buildMsg();
}

function renderChecklist() {
  $("#checkList").innerHTML = S.data.checklist.map(c => `<li class="${c.state}"><label>
    <input type="checkbox" ${c.state === "ready" ? "" : "disabled"}> ${esc(c.text)}</label></li>`).join("")
    || `<p class="empty">No deliverables found yet.</p>`;
}

function renderWarn() {
  $("#warn").innerHTML = (S.data.warnings || []).map(w => `<div class="note">${esc(w)}</div>`).join("");
}

/* ---------- editing and the reply loop ---------- */
function update() { renderRisk(); renderText(); renderItems(); renderSug(); renderEst(); sync(); }
function sync() { // rebuild brief, questions and checklist from edited items (no AI call)
  clearTimeout(S.t);
  S.t = setTimeout(async () => {
    try {
      Object.assign(S.data, await post("/api/render", { items: S.items }));
      renderQuestions(); renderBrief(); renderChecklist();
    } catch { toast("Could not update the brief. Is the server running?"); }
  }, 350);
}

$("#items").addEventListener("change", e => {
  const act = e.target.dataset.act, id = e.target.closest(".item")?.dataset.id;
  if (!act || !id) return;
  const it = S.items.find(i => i.id === id);
  if (act === "approve") { S.approved[id] = e.target.checked ? ($("#reviewer").value.trim() || "a reviewer") : false; renderItems(); renderRisk(); return; }
  if (act === "status") { it.status = e.target.value; if (it.status === "confirmed") it.verified = true; }
  if (act === "answer") it.answer = e.target.value.trim() || null;
  update();
});
$("#filters").addEventListener("click", e => { if (e.target.dataset.f) { S.filter = e.target.dataset.f; renderItems(); } });
$("#qList").addEventListener("change", e => {
  const it = S.items.find(i => i.id === e.target.closest("li").dataset.item);
  if (it && e.target.value.trim()) { it.answer = e.target.value.trim(); update(); }
});

function jumpTo(e) {
  const m = e.target.closest("mark"); if (!m || (e.type === "keydown" && e.key !== "Enter")) return;
  S.filter = "all"; view("review"); renderItems();
  const el = $("#item-" + m.dataset.id); if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1400);
}
$("#original").addEventListener("click", jumpTo);
$("#original").addEventListener("keydown", jumpTo);

/* ---------- navigation ---------- */
const TITLES = {
  analyse: ["Analyse a request", "Paste what the client sent."],
  overview: ["Overview", "How clear is this request?"],
  review: ["Review", "Every point, with the client's own words."],
  questions: ["Questions", "Send these to the client, most important first."],
  brief: ["Project brief", "Only confirmed details. The rest says To be confirmed."],
  checklist: ["Checklist", "What to deliver."],
  compare: ["Compare", "See what changed in the new request."],
  suggestions: ["Suggestions", "Extra checks for this project type."],
  assistant: ["Assistant", "Ask questions about this brief."]
};
function view(name) {
  document.querySelectorAll(".nav button").forEach(b => b.classList.toggle("on", b.dataset.view === name));
  document.querySelectorAll(".view").forEach(v => v.hidden = v.id !== "view-" + name);
  $("#pageTitle").textContent = TITLES[name][0]; $("#pageSub").textContent = TITLES[name][1];
  if (name === "review") { const v = $("#view-review"); v.classList.add("reveal"); setTimeout(() => v.classList.remove("reveal"), 2500); }
  window.scrollTo({ top: 0 });
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-view]"); if (b) { view(b.dataset.view); return; }
  const g = e.target.closest("[data-go]");
  if (g) { S.filter = g.dataset.go; renderItems(); view("review"); }
});
document.querySelector(".nav").addEventListener("click", e => { if (e.target.closest("button[data-view=analyse]")) input.focus(); });
view("analyse");

/* ---------- copy and export ---------- */
$("#copyQ").onclick = () => copy("Hi! Before I start, I have a few quick questions:\n\n"
  + S.data.questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n") + "\n\nThank you!");
$("#briefText").addEventListener("input", () => { S.dirty = true; $("#briefNote").hidden = false; });
$("#resetBrief").onclick = () => { S.dirty = false; renderBrief(); };
$("#copyBrief").onclick = () => copy($("#briefText").value);
$("#dlMd").onclick = () => download("project-brief.md", "text/markdown", $("#briefText").value);

function mdToHtml(md) {
  let o = "", ul = false;
  for (const l of md.split("\n")) {
    if (l.startsWith("- ")) { if (!ul) { o += "<ul>"; ul = true; } o += `<li>${esc(l.slice(2))}</li>`; continue; }
    if (ul) { o += "</ul>"; ul = false; }
    if (l.startsWith("## ")) o += `<h2>${esc(l.slice(3))}</h2>`;
    else if (l.startsWith("# ")) o += `<h1>${esc(l.slice(2))}</h1>`;
    else if (l.trim()) o += `<p>${esc(l)}</p>`;
  }
  return o + (ul ? "</ul>" : "");
}
$("#dlDoc").onclick = () => download("project-brief.doc", "application/msword",
  `<html><head><meta charset="utf-8"></head><body style="font-family:Arial">${mdToHtml($("#briefText").value)}</body></html>`);
$("#dlPdf").onclick = () => { $("#printArea").innerHTML = mdToHtml($("#briefText").value); window.print(); };

/* ---------- compare: what changed in the new request ---------- */
function diffWords(a, b) {
  const x = a.split(/\s+/).filter(Boolean), y = b.split(/\s+/).filter(Boolean), m = x.length, n = y.length;
  if (m * n > 4e6) return null;
  const L = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--)
    L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0, out = "", add = 0, del = 0;
  while (i < m && j < n) {
    if (x[i] === y[j]) { out += esc(x[i]) + " "; i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { out += `<del>${esc(x[i++])}</del> `; del++; }
    else { out += `<ins>${esc(y[j++])}</ins> `; add++; }
  }
  while (i < m) { out += `<del>${esc(x[i++])}</del> `; del++; }
  while (j < n) { out += `<ins>${esc(y[j++])}</ins> `; add++; }
  return { out, add, del };
}
$("#compareBtn").onclick = () => {
  const nt = $("#newText").value.trim();
  if (!nt) { toast("Paste the updated request first."); return; }
  const d = diffWords(S.data.original_text, nt);
  $("#diffOut").innerHTML = d ? `<p class="hint">${d.add} words added, ${d.del} removed</p>${d.out}` : "Text is too long to compare.";
};

/* ---------- suggestions: type-based extra checks ---------- */
const SUGG = {
  Website: [["Number of pages and their names", "deliverable", "high", "How many pages do you need, and what are they called?"],
    ["Who writes and supplies the content", "content", "high", "Who will provide the text and images, and by when?"],
    ["Domain name and hosting", "technical", "medium", "Do you already have a domain and hosting?"],
    ["Contact form or other features", "feature", "medium", "Do you need a contact form, login, payments or anything else interactive?"],
    ["Who maintains the site after launch", "responsibility", "medium", "Who will update the site after it goes live?"]],
  "Mobile app": [["Platforms: iPhone, Android or both", "technical", "high", "Which phones must the app work on?"],
    ["Login and user accounts", "feature", "high", "Do users need to sign up or log in?"],
    ["Who publishes to the app stores", "responsibility", "medium", "Who will create and pay for the store accounts?"],
    ["Data storage and privacy", "technical", "medium", "What user data will the app store?"],
    ["Offline use", "feature", "low", "Should it work without internet?"]],
  Software: [["Who uses it and how many users", "audience", "high", "Who will use it, and how many people?"],
    ["Data sources and integrations", "technical", "high", "Which systems or data must it connect to?"],
    ["Hosting and security needs", "technical", "medium", "Where will it run, and are there security rules to follow?"],
    ["Reports or exports needed", "feature", "medium", "Which reports or file exports do you need?"],
    ["Support after delivery", "responsibility", "low", "Who supports it after handover?"]],
  Marketing: [["Target audience", "audience", "high", "Who exactly are we trying to reach?"],
    ["Channels and platforms", "deliverable", "high", "Which platforms should we use?"],
    ["Number of posts, reels or ads", "deliverable", "high", "How many of each do you want?"],
    ["Who approves content before posting", "responsibility", "medium", "Who approves each post, and how fast?"],
    ["How success is measured", "definition_of_done", "medium", "What result counts as success: reach, sales or followers?"]],
  Other: [["Final list of deliverables", "deliverable", "high", "What exactly should we hand over at the end?"],
    ["Exact deadline", "deadline", "high", "What is the final date?"],
    ["Budget range", "budget", "high", "What budget do you have in mind?"],
    ["Who gives feedback and approval", "responsibility", "medium", "Who approves the work?"],
    ["Definition of done", "definition_of_done", "medium", "How will we know the work is finished?"]]
};
function renderSug() {
  const list = SUGG[$("#ptype").value] || SUGG.Other;
  $("#sugList").innerHTML = list.map(([title, , imp], n) => {
    const added = S.items.some(i => i.title === title);
    return `<div class="sug"><div><b>${esc(title)}</b><div class="hint">${imp} impact</div></div><button class="btn ghost" data-n="${n}" ${added ? "disabled" : ""}>${added ? "Added" : "Add to questions"}</button></div>`;
  }).join("");
}
$("#sugList").addEventListener("click", e => {
  const n = e.target.dataset.n; if (n === undefined) return;
  const [title, category, impact, question] = (SUGG[$("#ptype").value] || SUGG.Other)[n];
  S.items.push({ id: "u" + Date.now(), category, title, status: "missing", impact, explanation: "Suggested check for this project type. The client has not mentioned it.", question, evidence: null, verified: true, source: "rule", answer: null });
  update();
});
$("#ptype").addEventListener("change", () => { if (S.data) renderSug(); });

/* ---------- message to the client ---------- */
let msgDirty = false;
function buildMsg() {
  if (!S.data) return;
  if (!msgDirty) {
    const k = $("#msgKind").value, f = $("#msgTone").value === "formal", d = $("#msgDate").value;
    const hi = f ? "Dear client," : "Hi!", bye = f ? "Thank you," : "Thanks!";
    const by = d ? (f ? ` Kindly reply by ${d}.` : ` Could you reply by ${d}?`) : "";
    const qs = S.data.questions;
    $("#msgText").value = k === "ask"
      ? (qs.length ? `${hi}\n\n${f ? "Before we begin, we need a few clarifications on your request:" : "Before I start, I have a few quick questions about your request:"}\n\n${qs.map((q, i) => `${i + 1}. ${q.text}`).join("\n")}\n\n${by.trim()}\n\n${bye}` : `${hi}\n\nYour request is clear, so we can start. ${bye}`)
      : `${hi}\n\n${f ? "Please review the project brief below. Confirm it or tell us what to change." : "Here is the brief I understood. Please confirm it or tell me what to change."}${by}\n\n${$("#briefText").value}\n\n${bye}`;
  }
  const m = $("#msgText").value, subj = $("#msgKind").value === "ask" ? "Questions about your project" : "Please confirm the project brief";
  $("#mailMsg").href = "mailto:?subject=" + encodeURIComponent(subj) + "&body=" + encodeURIComponent(m);
  $("#waMsg").href = "https://wa.me/?text=" + encodeURIComponent(m);
}
$("#msgText").addEventListener("input", () => { msgDirty = true; buildMsg(); });
["#msgKind", "#msgTone", "#msgDate"].forEach(id => $(id).addEventListener("change", () => { msgDirty = false; buildMsg(); }));
$("#copyMsg").onclick = () => copy($("#msgText").value);

/* ---------- rough estimate (your own hours, no AI) ---------- */
function renderEst() {
  if (!S.data) return;
  const hD = +$("#hD").value || 0, hF = +$("#hF").value || 0, r = risk(S.items);
  const n = c => S.items.filter(i => i.category === c && !isOpen(i)).length;
  const base = n("deliverable") * hD + n("feature") * hF, sp = 0.15 + r / 250;
  $("#estOut").innerHTML = base
    ? `<h3>${Math.round(base * (1 - sp))} to ${Math.round(base * (1 + sp))} hours</h3><p class="hint">${n("deliverable")} deliverables and ${n("feature")} features confirmed. The range is wider while risk is ${r}/100.</p>`
    : `<p class="hint">Confirm at least one deliverable or feature first.</p>`;
}
$("#hD").addEventListener("input", renderEst); $("#hF").addEventListener("input", renderEst);

/* ---------- reviewer name and reset ---------- */
try { $("#reviewer").value = localStorage.getItem("br_name") || ""; } catch { }
$("#reviewer").addEventListener("input", e => { try { localStorage.setItem("br_name", e.target.value); } catch { } });
$("#resetAll").onclick = () => {
  if (!S.data) return;
  S.items = JSON.parse(S.orig); S.data.items = S.items; S.approved = {}; S.dirty = false; msgDirty = false;
  renderAll(); sync(); toast("Edits reset");
};

/* ---------- assistant (uses POST /api/chat if the backend has it) ---------- */
const hist = [];
function bubble(role, text) {
  const d = document.createElement("div"); d.className = "bub " + role; d.textContent = text;
  $("#chatLog").append(d); d.scrollIntoView({ block: "nearest" });
}
function localAnswer(q) {
  const t = q.toLowerCase(), it = S.items;
  const list = a => a.map(i => "- " + i.title).join("\n") || "None.";
  if (/risk|score/.test(t)) return `Risk is ${risk(it)}/100. ${it.filter(isOpen).length} of ${it.length} points are still open.`;
  if (/ask|question|first|priorit/.test(t)) return S.data.questions.slice(0, 3).map((x, i) => `${i + 1}. ${x.text}`).join("\n") || "No open questions.";
  if (/unclear|vague/.test(t)) return list(it.filter(i => effStatus(i) === "unclear"));
  if (/missing/.test(t)) return list(it.filter(i => effStatus(i) === "missing"));
  if (/confirm/.test(t)) return list(it.filter(i => effStatus(i) === "confirmed"));
  for (const k of ["deadline", "budget", "design", "content", "feature", "deliverable"]) if (t.includes(k)) {
    const a = it.filter(i => i.category === k);
    return a.length ? a.map(i => `${i.title}: ${effStatus(i)}${i.evidence ? ` ("${i.evidence.quote}")` : ""}`).join("\n") : `No ${k} point was found in this request.`;
  }
  return "Try: What is unclear? What is missing? What should I ask first? What is the deadline?";
}
async function ask(q) {
  q = q.trim(); if (!q || !S.data) return;
  bubble("me", q); $("#chatInput").value = "";
  let reply = "";
  try { reply = (await post("/api/chat", { message: q, history: hist, brief: $("#briefText").value, items: S.items })).reply; $("#chatMode").textContent = ""; } catch { }
  if (!reply) { reply = localAnswer(q); $("#chatMode").textContent = "Basic mode: answers come from your brief, not an AI model."; }
  hist.push({ role: "user", content: q }, { role: "assistant", content: reply });
  bubble("bot", reply);
}
$("#chatSend").onclick = () => ask($("#chatInput").value);
$("#chatInput").addEventListener("keydown", e => { if (e.key === "Enter") ask(e.target.value); });
$("#chatChips").addEventListener("click", e => { if (e.target.classList.contains("chip")) ask(e.target.textContent); });