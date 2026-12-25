import { createRidge } from "/static/ridge.js";
import { terrain } from "/static/terrain.js";

const token = localStorage.getItem("token");
if (!token) location.replace("/login");

const $ = (id) => document.getElementById(id);
const LOCALE = "en-US";
const CURRENCY = document.documentElement.dataset.currency || "USD";

/* ---------- words and numbers ---------- */
const formats = new Map();
function money(value, digits) {
  const cents = digits ?? undefined;
  if (!formats.has(cents)) {
    formats.set(cents, new Intl.NumberFormat(LOCALE, {
      style: "currency", currency: CURRENCY,
      ...(cents === undefined ? {} : { minimumFractionDigits: cents, maximumFractionDigits: cents }),
    }));
  }
  return formats.get(cents).format(value).replace("-", "\u2212");
}
const whole = (value) => money(Math.round(value), 0);

// Dates are plain YYYY-MM-DD strings, so they are read and written in UTC to never slip by a day.
const DAY = 86400000;
const asDate = (iso) => new Date(iso + "T00:00:00Z");
const iso = (date) => date.toISOString().slice(0, 10);
const shift = (day, n) => iso(new Date(+asDate(day) + n * DAY));
const between = (a, b) => Math.round((asDate(b) - asDate(a)) / DAY);
const words = (day, options) => asDate(day).toLocaleDateString(LOCALE, { timeZone: "UTC", ...options });
const longDay = (day) => words(day, { weekday: "long", month: "long", day: "numeric" });
const shortDay = (day) => words(day, { month: "short", day: "numeric" });
const today = () => {
  const now = new Date();
  return iso(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
};

function make(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/* ---------- server ---------- */
async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...(options.body ? { "Content-Type": "application/json" } : {}) },
  });
  if (response.status === 401 || (response.status === 404 && path === "/transactions/summary")) {
    localStorage.removeItem("token");
    location.replace("/login");
    return new Promise(() => {});
  }
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}
const range = (from, to) => "?" + new URLSearchParams({ ...(from && { start_date: from }), ...(to && { end_date: to }) });

/* ---------- period ---------- */
function monthOf(day) {
  const d = asDate(day), from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  return { unit: "month", from: iso(from), to: iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))) };
}
const yearOf = (day) => ({ unit: "year", from: day.slice(0, 4) + "-01-01", to: day.slice(0, 4) + "-12-31" });

function readPeriod() {
  const q = new URLSearchParams(location.search);
  const isDay = (v) => /^\d{4}-\d\d-\d\d$/.test(v || "") && !Number.isNaN(+asDate(v));
  if (/^\d{4}$/.test(q.get("year") || "")) return yearOf(q.get("year") + "-01-01");
  if (isDay(q.get("month") + "-01")) return monthOf(q.get("month") + "-01");
  if (isDay(q.get("from")) && isDay(q.get("to")) && q.get("from") <= q.get("to")) return { unit: "dates", from: q.get("from"), to: q.get("to") };
  return monthOf(today());
}
function periodQuery(p) {
  if (p.unit === "year") return "?year=" + p.from.slice(0, 4);
  if (p.unit === "month") return "?month=" + p.from.slice(0, 7);
  return "?" + new URLSearchParams({ from: p.from, to: p.to });
}
function step(p, way) {
  if (p.unit === "dates") {
    const size = between(p.from, p.to) + 1;
    return { unit: "dates", from: shift(p.from, way * size), to: shift(p.to, way * size) };
  }
  const near = way < 0 ? shift(p.from, -1) : shift(p.to, 1);
  return p.unit === "year" ? yearOf(near) : monthOf(near);
}
const monthName = (p) => words(p.from, { month: "long", ...(p.from.slice(0, 4) === today().slice(0, 4) ? {} : { year: "numeric" }) });
function nameOf(p) {
  if (p.unit === "year") return p.from.slice(0, 4);
  if (p.unit === "month") return words(p.from, { month: "long", year: "numeric" });
  return `${shortDay(p.from)} to ${words(p.to, { month: "short", day: "numeric", year: "numeric" })}`;
}
const inside = (p) => (p.unit === "dates" ? `between ${shortDay(p.from)} and ${shortDay(p.to)}` : `in ${p.unit === "year" ? nameOf(p) : monthName(p)}`);

/* ---------- state ---------- */
let period = readPeriod();
let categories = [], ever = [], rows = [], view = null;
let picked = null, search = "", editing = null, asking = null, fresh = null, limit = 60, turn = 0;
const nameById = (id) => categories.find((c) => c.id === id)?.name ?? "No category";

const swatch = (type) => make("i", { className: type === "income" ? "in" : "out" });
const ridge = createRidge($("ridge"), {
  money, day: longDay,
  details(d) {
    const line = (type, text, value) => make("p", {}, swatch(type), make("span", { textContent: text }), make("b", { textContent: money(value) }));
    const mine = rows.filter((t) => t.date === d.date).sort((a, b) => b.amount - a.amount);
    const out = [make("strong", { textContent: words(d.date, { weekday: "short", month: "short", day: "numeric" }) }),
      make("p", { className: "total" }, make("span", { textContent: "Balance" }), make("b", { textContent: money(d.balance) }))];
    for (const t of mine.slice(0, 3)) out.push(line(t.type, t.description || nameById(t.category_id), t.amount));
    if (mine.length > 3) out.push(make("p", {}, make("span", { textContent: `and ${mine.length - 3} more` })));
    if (!mine.length) out.push(make("p", {}, make("span", { textContent: "Nothing written down" })));
    return out;
  },
});

/* ---------- loading ---------- */
async function load() {
  const mine = ++turn, p = period, now = today();
  const current = p.from <= now && now < p.to;
  const before = step(p, -1);
  if (current) before.to = [shift(before.from, between(p.from, now)), before.to].sort()[0];
  try {
    const [cats, all, list, sums, old, history] = await Promise.all([
      api("/categories"), api("/transactions/summary"), api("/transactions" + range(p.from, p.to)),
      api("/transactions/summary" + range(p.from, p.to)), api("/transactions/summary" + range(before.from, before.to)),
      api("/transactions/chart-data" + range("", p.to)),
    ]);
    if (mine !== turn) return;
    categories = cats;
    ever = all;
    rows = list.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    view = shapeOf(p, history, now);
    view.sums = sums;
    view.old = old;
    view.before = before;
    view.current = current;
    if (picked && !sums.some((s) => s.category_id === picked.id && s.type === picked.type)) picked = null;
    document.body.classList.add("ready");
    draw();
  } catch (error) {
    if (mine !== turn) return;
    console.warn(error);
    $("headline").textContent = "The numbers did not load";
    $("flows").replaceChildren("Check your connection. ", make("button", { type: "button", className: "link", textContent: "Try again", onclick: () => load() }));
  }
}

// Turns daily totals into a running balance for every day of the period.
function shapeOf(p, history, now) {
  const size = between(p.from, p.to) + 1;
  const days = Array.from({ length: size }, (_, i) => ({ date: shift(p.from, i), in: 0, out: 0, balance: 0 }));
  let opening = 0;
  for (const row of history) {
    const signed = row.type === "income" ? row.total : -row.total;
    if (row.date < p.from) opening += signed;
    else {
      const d = days[between(p.from, row.date)];
      if (d) d[row.type === "income" ? "in" : "out"] += row.total;
    }
  }
  let balance = opening;
  for (const d of days) d.balance = balance += d.in - d.out;
  const lastWritten = days.findLastIndex((d) => d.in || d.out);
  const last = p.to <= now ? size - 1 : Math.max(p.from <= now ? between(p.from, now) : -1, lastWritten);
  const labels = [];
  if (size > 92) days.forEach((d, i) => { if (d.date.endsWith("-01")) labels.push({ at: i, text: words(d.date, { month: "short" }) }); });
  else days.forEach((d, i) => {
    const n = +d.date.slice(8);
    if (size <= 12 || n === 1 || (n % 5 === 0 && n < 30)) labels.push({ at: i, text: n === 1 || i === 0 ? shortDay(d.date) : String(n) });
  });
  return { opening, days, last, labels, bars: [] };
}

function barsOf() {
  const mine = (from, to) => (picked?.type === "expense" ? rows.filter((t) => t.date >= from && t.date <= to && t.type === "expense" && t.category_id === picked.id).reduce((a, t) => a + t.amount, 0) : 0);
  const monthly = view.days.length > 92, bars = [];
  view.days.forEach((d, i) => {
    if (monthly && bars.length && d.date.slice(0, 7) === view.days[bars.at(-1).from].date.slice(0, 7)) {
      bars.at(-1).to = i;
      bars.at(-1).out += d.out;
    } else bars.push({ from: i, to: i, out: d.out });
  });
  if (picked) for (const b of bars) b.picked = mine(view.days[b.from].date, view.days[b.to].date);
  return bars;
}
function marksOf() {
  const found = new Map();
  if (picked) for (const t of rows) if (t.type === picked.type && t.category_id === picked.id) found.set(between(period.from, t.date), true);
  return found;
}

/* ---------- drawing ---------- */
function draw() {
  drawPeriod();
  drawStory();
  view.bars = barsOf();
  ridge.show(view, marksOf());
  drawSummary();
  drawList();
  drawChoices();
}

function drawPeriod() {
  $("periodName").textContent = nameOf(period);
  for (const b of document.querySelectorAll("[data-unit]")) b.setAttribute("aria-pressed", b.dataset.unit === period.unit);
  $("later").disabled = period.to >= today();
  document.title = `${nameOf(period)}, Finance Tracker`;
}

function drawStory() {
  const total = (type) => view.sums.filter((s) => s.type === type).reduce((a, s) => a + s.total, 0);
  const came = total("income"), went = total("expense"), kept = came - went;
  const place = inside(period), sofar = view.current ? "so far " : "";
  $("headline").textContent = !came && !went ? `Nothing written down ${place} yet`
    : kept >= 0 ? `You kept ${whole(kept)} ${sofar}${place}`
    : `You spent ${whole(-kept)} more than came in ${place}`;
  if (!came && !went) return $("flows").replaceChildren(ever.length ? "Choose another period, or add the first transaction here." : "Add your first transaction and the profile starts to grow.");
  $("flows").replaceChildren(swatch("income"), make("b", { textContent: money(came) }), " came in", swatch("expense"), make("b", { textContent: money(went) }), " went out");
}

function drawSummary() {
  const p = view.before, compared = view.old.length > 0;
  $("compared").replaceChildren(...(compared ? [make("i", { className: "was" }), p.unit === "dates" ? "the same days before" : view.current ? `the same days ${inside(p)}` : p.unit === "year" ? nameOf(p) : monthName(p)] : []));
  for (const [type, box] of [["expense", $("summaryList")], ["income", $("incomeList")]]) {
    const list = view.sums.filter((s) => s.type === type).sort((a, b) => b.total - a.total);
    const was = (id) => view.old.find((s) => s.type === type && s.category_id === id)?.total ?? 0;
    const top = Math.max(1, ...list.map((s) => Math.max(s.total, was(s.category_id))));
    box.replaceChildren(...list.map((s) => {
      const before = was(s.category_id), gap = s.total - before;
      const bar = make("span", { className: "gauge" }, make("i", { className: type === "income" ? "in" : "out" }));
      bar.firstChild.style.width = (100 * s.total) / top + "%";
      if (compared && before) {
        const m = make("i", { className: "was" });
        m.style.left = (100 * before) / top + "%";
        bar.append(m);
      }
      const change = !compared ? "" : !before ? "new" : Math.abs(gap) < 1 ? "same" : `${whole(Math.abs(gap))} ${gap > 0 ? "more" : "less"}`;
      const on = picked?.id === s.category_id && picked.type === type;
      const button = make("button", { type: "button", className: "slice" },
        make("span", { className: "name", textContent: nameById(s.category_id) }), make("span", { className: "change", textContent: change }),
        make("b", { textContent: money(s.total) }), bar);
      button.setAttribute("aria-pressed", on);
      button.addEventListener("click", () => pick(on ? null : { id: s.category_id, type }));
      return make("li", {}, button);
    }));
  }
  if (!$("summaryList").children.length) $("summaryList").append(make("li", { className: "empty", textContent: "No expenses here." }));
  $("sources").hidden = !$("incomeList").children.length;
}

function pick(next) {
  const back = document.activeElement?.closest?.(".slice")?.querySelector(".name").textContent;
  picked = next;
  limit = 60;
  view.bars = barsOf();
  ridge.pick(marksOf(), view.bars);
  drawSummary();
  drawList();
  if (back) [...document.querySelectorAll(".slice")].find((b) => b.querySelector(".name").textContent === back)?.focus();
}

function drawList() {
  const wanted = search.trim().toLowerCase();
  const list = rows.filter((t) => (!picked || (t.category_id === picked.id && t.type === picked.type))
    && (!wanted || (t.description + " " + nameById(t.category_id)).toLowerCase().includes(wanted)));
  $("listTitle").textContent = picked ? nameById(picked.id) : "Transactions";
  $("clearPick").hidden = !picked;
  const box = $("transactionsList"), days = new Map();
  for (const t of list.slice(0, limit)) days.set(t.date, [...(days.get(t.date) ?? []), t]);
  box.replaceChildren(...[...days].map(([day, items]) => make("section", { className: "day" },
    make("h3", { textContent: day === today() ? "Today" : day === shift(today(), -1) ? "Yesterday" : words(day, { weekday: "short", month: "short", day: "numeric" }) }),
    make("ul", {}, ...items.map(entry)))));
  if (!list.length) {
    box.append(make("p", { className: "empty", textContent: wanted ? `Nothing matches "${search.trim()}".` : `Nothing written down ${inside(period)} yet.` }));
  }
  $("more").hidden = list.length <= limit;
  $("more").textContent = `Show all ${list.length}`;
}

function entry(t) {
  const row = make("li", { className: "entry" });
  row.dataset.id = t.id;
  row.classList.toggle("editing", editing === t.id);
  row.classList.toggle("fresh", fresh === t.id);
  if (asking === t.id) {
    row.classList.add("asking");
    const yes = make("button", { type: "button", className: "quiet strong yes", textContent: "Delete" });
    const no = make("button", { type: "button", className: "quiet", textContent: "Keep" });
    yes.addEventListener("click", () => remove(t));
    no.addEventListener("click", () => { asking = null; drawList(); focusRow(t.id, ".delete"); });
    row.append(make("span", { className: "note", textContent: `Delete "${t.description || nameById(t.category_id)}"?` }), yes, no);
    return row;
  }
  const edit = make("button", { type: "button", className: "quiet edit", textContent: "Edit" });
  const drop = make("button", { type: "button", className: "quiet delete", textContent: "Delete" });
  const about = t.description || nameById(t.category_id);
  edit.setAttribute("aria-label", `Edit ${about}`);
  drop.setAttribute("aria-label", `Delete ${about}`);
  edit.addEventListener("click", () => startEdit(t));
  drop.addEventListener("click", () => { asking = t.id; drawList(); focusRow(t.id, ".yes"); });
  row.append(swatch(t.type), make("span", { className: "note", textContent: about }),
    make("span", { className: "category", textContent: t.description ? nameById(t.category_id) : "" }),
    make("b", { textContent: (t.type === "income" ? "+" : "") + money(t.amount) }), make("span", { className: "acts" }, edit, drop));
  return row;
}
const focusRow = (id, part) => document.querySelector(`.entry[data-id="${id}"] ${part}`)?.focus();

/* ---------- adding and editing ---------- */
const form = $("entryForm");
const typeNow = () => form.elements.type.value;
let choice = null, everyChoice = false;

function drawChoices() {
  const type = typeNow();
  const used = (id, kind) => ever.find((s) => s.category_id === id && s.type === kind)?.total ?? 0;
  const other = type === "income" ? "expense" : "income";
  const rank = (c) => (used(c.id, type) ? 0 : used(c.id, other) ? 2 : 1);
  const sorted = [...categories].sort((a, b) => rank(a) - rank(b) || used(b.id, type) - used(a.id, type) || a.name.localeCompare(b.name));
  const near = sorted.filter((c, i) => everyChoice || c.id === choice || (rank(c) < 2 && i < 12));
  const chips = near.map((c) => {
    const input = make("input", { type: "radio", name: "category", value: c.id, checked: c.id === choice });
    input.addEventListener("change", () => { choice = c.id; $("entryError").textContent = ""; });
    return make("label", {}, input, make("span", { textContent: c.name }));
  });
  if (near.length < sorted.length) {
    chips.push(make("button", { type: "button", className: "chip", textContent: "More", onclick: () => { everyChoice = true; drawChoices(); } }));
  }
  const add = make("button", { type: "button", className: "chip", id: "openCategory", textContent: "New category" });
  add.addEventListener("click", () => { $("newCategory").hidden = false; $("categoryNameInput").focus(); });
  $("categoryChoices").replaceChildren(...chips, add);
  $("save").textContent = editing ? "Save changes" : type === "income" ? "Add income" : "Add expense";
}

function readAmount() {
  const text = $("amountInput").value.replace(/[\s$€£₩]/g, "");
  // "1,250.50" and "12,5" are both fine: a comma is a decimal sign only when it stands for one.
  const plain = /,\d{1,2}$/.test(text) && !text.includes(".") ? text.replace(",", ".") : text.replaceAll(",", "");
  return /^\d*\.?\d+$|^\d+\.$/.test(plain) ? Math.round(parseFloat(plain) * 100) / 100 : NaN;
}

function problem(text, field) {
  $("entryError").textContent = text;
  field?.setAttribute("aria-invalid", "true");
  field?.focus();
}

form.addEventListener("input", (e) => { e.target.removeAttribute("aria-invalid"); $("entryError").textContent = ""; });
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if ($("save").disabled) return;
  const amount = readAmount(), date = $("dateInput").value;
  if (!(amount > 0)) return problem("Enter an amount above zero.", $("amountInput"));
  if (!choice) return problem("Choose a category.", $("categoryChoices").querySelector("input, button"));
  if (!date) return problem("Choose a date.", $("dateInput"));
  const id = editing, type = typeNow();
  $("save").disabled = true;
  try {
    const saved = await api(`/transactions${id ? "/" + id : ""}?category_id=${choice}`, {
      method: id ? "PATCH" : "POST",
      body: JSON.stringify({ amount, type, date, description: $("descriptionInput").value.trim() }),
    });
    say(id ? "Changes saved" : type === "income" ? "Income added" : "Expense added");
    resetForm();
    toggleEntry(false);
    fresh = saved.id;
    setTimeout(() => { if (fresh === saved.id) { fresh = null; document.querySelector(".entry.fresh")?.classList.remove("fresh"); } }, 2600);
    if (date < period.from || date > period.to) go(period.unit === "year" ? yearOf(date) : monthOf(date));
    else await load();
  } catch {
    problem("This was not saved. Check your connection and try again.");
  } finally {
    $("save").disabled = false;
  }
});
for (const radio of form.querySelectorAll("[name=type]")) radio.addEventListener("change", () => { everyChoice = false; choice = editing ? choice : null; drawChoices(); });

function startEdit(t) {
  editing = t.id;
  choice = t.category_id;
  form.elements.type.value = t.type;
  $("amountInput").value = t.amount.toFixed(2);
  $("descriptionInput").value = t.description;
  $("dateInput").value = t.date;
  $("entryTitle").textContent = "Edit the transaction";
  $("cancelEdit").hidden = $("deleteEdit").hidden = false;
  $("entryError").textContent = "";
  drawChoices();
  drawList();
  toggleEntry(true);
  $("amountInput").focus();
  $("amountInput").select();
}
function resetForm() {
  editing = null;
  choice = null;
  everyChoice = false;
  form.reset();
  $("dateInput").value = today();
  $("entryTitle").textContent = "Add a transaction";
  $("cancelEdit").hidden = $("deleteEdit").hidden = true;
  $("newCategory").hidden = true;
  $("entryError").textContent = "";
  for (const f of form.querySelectorAll("[aria-invalid]")) f.removeAttribute("aria-invalid");
}
$("cancelEdit").addEventListener("click", () => {
  const id = editing;
  resetForm();
  drawChoices();
  drawList();
  toggleEntry(false);
  focusRow(id, ".edit");
});

// Deleting from the form asks in the list, the same way as the button in the row.
$("deleteEdit").addEventListener("click", () => {
  asking = editing;
  resetForm();
  drawChoices();
  drawList();
  toggleEntry(false);
  focusRow(asking, ".yes");
});

async function saveCategory() {
  const field = $("categoryNameInput"), name = field.value.trim();
  if (!name) return problem("Name the category first.", field);
  try {
    const same = categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
    const category = same ?? await api("/categories", { method: "POST", body: JSON.stringify({ name }) });
    if (!same) categories.push(category);
    choice = category.id;
    field.value = "";
    $("newCategory").hidden = true;
    drawChoices();
    $("categoryChoices").querySelector("input:checked")?.focus();
  } catch {
    problem("The category was not created. Try again.", field);
  }
}
$("saveCategory").addEventListener("click", saveCategory);
$("categoryNameInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); saveCategory(); }
  if (e.key === "Escape") { e.stopPropagation(); $("newCategory").hidden = true; $("openCategory").focus(); }
});

async function remove(t) {
  try {
    await api(`/transactions/${t.id}`, { method: "DELETE" });
  } catch {
    asking = null;
    drawList();
    return say("It was not deleted. Try again.");
  }
  asking = null;
  if (editing === t.id) resetForm();
  say("Transaction deleted");
  await load();
  $("list").focus({ preventScroll: true });
}

/* ---------- the rest of the page ---------- */
let hush;
function say(text) {
  $("toast").textContent = text;
  $("toast").classList.add("on");
  clearTimeout(hush);
  hush = setTimeout(() => $("toast").classList.remove("on"), 2600);
}
function toggleEntry(open) {
  const was = document.body.classList.contains("adding");
  document.body.classList.toggle("adding", open);
  if (was && !open && !editing) $("openEntry").focus({ preventScroll: true });
}
function go(next) {
  period = next;
  picked = null;
  limit = 60;
  $("datesForm").hidden = true;
  document.querySelector("[data-unit=dates]").setAttribute("aria-expanded", "false");
  history.replaceState(null, "", location.pathname + periodQuery(next));
  drawPeriod();
  return load();
}
$("earlier").addEventListener("click", () => go(step(period, -1)));
$("later").addEventListener("click", () => go(step(period, 1)));
for (const b of document.querySelectorAll("[data-unit]")) {
  b.addEventListener("click", () => {
    const anchor = period.to > today() && period.from <= today() ? today() : period.to;
    if (b.dataset.unit === "month") return go(monthOf(anchor));
    if (b.dataset.unit === "year") return go(yearOf(anchor));
    const open = $("datesForm").hidden;
    $("datesForm").hidden = !open;
    b.setAttribute("aria-expanded", open);
    if (!open) return;
    $("filterStartDate").value = period.from;
    $("filterEndDate").value = period.to;
    $("filterStartDate").focus();
  });
}
$("datesForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const from = $("filterStartDate").value, to = $("filterEndDate").value;
  $("datesError").textContent = !from || !to ? "Choose both dates." : from > to ? "The first date has to come before the second." : between(from, to) > 3660 ? "Choose ten years or less." : "";
  if (!$("datesError").textContent) go({ unit: "dates", from, to });
});
$("find").addEventListener("input", (e) => { search = e.target.value; limit = 60; if (view) drawList(); });
$("clearPick").addEventListener("click", () => pick(null));
$("more").addEventListener("click", () => { limit = Infinity; drawList(); });
$("openEntry").addEventListener("click", () => { toggleEntry(true); $("amountInput").focus(); });
$("closeEntry").addEventListener("click", () => { if (editing) $("cancelEdit").click(); else toggleEntry(false); });
$("logout").addEventListener("click", () => { localStorage.removeItem("token"); location.href = "/login"; });
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("datesForm").hidden) { $("datesForm").hidden = true; const b = document.querySelector("[data-unit=dates]"); b.setAttribute("aria-expanded", "false"); b.focus(); }
  else if (document.body.classList.contains("adding")) $("closeEntry").click();
});

if (innerWidth > 1100) terrain({ live: false, top: -9, bottom: 0.95 });
$("sign").textContent = new Intl.NumberFormat(LOCALE, { style: "currency", currency: CURRENCY }).formatToParts(0).find((p) => p.type === "currency").value;
resetForm();
if (token) load();
