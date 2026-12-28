// الواجهة بس: كل الحسابات والحفظ في core.py. الفلوس بتوصل بالقرش.
const $ = (s) => document.querySelector(s),
  modal = $("dialog"),
  token = location.hash.slice(1);
let s, // آخر حالة من البرنامج
  page = "home",
  view, // بيانات الشاشة المفتوحة، لو محتاجة أكتر من s
  ask = { query: "", limit: 100, day: "", kind: "", wallet_id: "", cat_id: "", month: "" }, // البحث والفلاتر والشهر
  wallet, // المحفظة المختارة
  usdMode = false, // الإدخال السريع بالدولار
  privacy = sessionStorage.getItem("fekka_privacy") === "1", // إخفاء الأرقام
  showLanding = true,
  viewingAbout = false,
  undo, // اللي هيحصل لو ضغطت تراجع
  timer,
  busy = false,
  failed; // طلب ما عرفناش اتحفظ ولا لأ

// ---------- الكلام مع البرنامج ----------
async function api(name, body = {}) {
  if (window.FEKKA_LOCAL || demoEngine) {
    const params={ ...body, view: { page, ...ask } };
    const v=demoEngine?await demoEngine.call(name,params):await window.FEKKA_LOCAL(name,params);

    if (!["state","check","health","fetch_rates","export","export_json","dark"].includes(name))Drive.queue();
    s = v.state;
    view = v.view;
    return v;
  }
  let r;
  try {
    r = await fetch("/api/" + name, {
      method: "POST",
      headers: { "X-Fekka": token },
      body: JSON.stringify({ ...body, view: { page, ...ask } }),
    });
  } catch {
    throw Error("البرنامج مش بيرد. اقفل النافذة وافتحه تاني");
  }
  const v = await r.json();
  if (!r.ok) throw Object.assign(Error(v.error), { answered: true });
  if (!["state","check","health","fetch_rates","export","export_json","dark"].includes(name))Drive.queue();
  s = v.state;
  view = v.view;
  return v;
}

// يحفظ عملية برقم فريد. لو الرد ضاع، المحاولة الجاية بنفس الرقم عشان ما تتكررش.
async function save(name, body) {
  if (busy) return;
  busy = true;
  const key = name + JSON.stringify(body),
    id = failed?.key === key ? failed.id : crypto.randomUUID();
  try {
    const v = await api(name, { ...body, id });
    document.body.classList.remove("save-error");failed = null;
    if(!demoEngine)try{sessionStorage.setItem('fekka_saved',new Date().toLocaleTimeString('ar-EG-u-nu-latn',{hour:'2-digit',minute:'2-digit'}))}catch{}
    return { ...v, id };
  } catch (e) {
    failed = e.answered ? null : { key, id };
    throw e;
  } finally {
    busy = false;
  }
}

// ---------- أدوات العرض ----------
const esc = (x) =>
    String(x).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"),
  num = (n) =>
    `<bdi dir="ltr">${(n / 100).toLocaleString("en-US", { minimumFractionDigits: n % 100 ? 2 : 0 })}</bdi>`,
  money = (n) => num(n) + " ج.م",
  icon = (n) => "<svg" + icons[n],
  tile = (n, t) => `<i class="t${t}">${icon(n)}</i>`,
  btn = (text, act, cls = "", value = "") =>
    `<button type="button" class="${cls}" data-do="${act}" data-v="${value}">${text}</button>`,
  row = (a, b = "") => `<div class="row">${a}${b}</div>`,
  line = (i, a, b = "", cls = "") =>
    `<div class="line${cls ? " " + cls : ""}">${i}<div class="grow">${a}</div>${b}</div>`,
  card = (title, body, extra = "") =>
    `<section>${row(`<h2>${title}</h2>`, extra)}${body}</section>`,
  options = (list, v, text = (x) => x.name) =>
    list
      .map(
        (x) =>
          `<option value="${x.id}" ${x.id === v ? "selected" : ""}>${esc(text(x))}</option>`,
      )
      .join(""),
  plain = (n) => (n / 100).toLocaleString("en-US"),
  days = (n) =>
    n === 1 ? "يوم" : n === 2 ? "يومين" : n + (n <= 10 ? " أيام" : " يوم"),
  usd = (egp) =>
    `<bdi dir="ltr">$${(egp / (s.usd_rate || 5000)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</bdi>`,
  barSvg = (val, max, cls = "") => {
    const pct = Math.max(0, Math.min(100, max > 0 ? Math.round((val / max) * 100) : 0));
    return `<progress class="pbar${cls ? " " + cls : ""}" value="${pct}" max="100" aria-label="${pct}%"></progress>`;
  },
  heroBar = (passed, total) => {
    const pct = Math.max(0, Math.min(100, total > 0 ? Math.round((passed / total) * 100) : 0));
    return `<progress class="hero-pbar" value="${pct}" max="100" aria-label="${pct}%"></progress>`;
  };

const brandMark =
  `<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true">` +
  `<defs><linearGradient id="fkBrandG" x1="0" y1="0" x2="1" y2="1">` +
  `<stop offset="0%" stop-color="#1e293b"/><stop offset="55%" stop-color="#0f172a"/><stop offset="100%" stop-color="#059669"/>` +
  `</linearGradient></defs>` +
  `<rect width="64" height="64" rx="16" fill="url(#fkBrandG)"/>` +
  `<circle cx="30" cy="34" r="15" fill="none" stroke="#ffffff" stroke-width="5"/>` +
  `<circle cx="30" cy="34" r="7" fill="#34d399"/>` +
  `<path d="M47 11l2.2 6.8L56 20l-6.8 2.2L47 29l-2.2-6.8L38 20l6.8-2.2Z" fill="#6ee7b7"/>` +
  `</svg>`;

const isProtected = (id) => {
    const wid = +id;
    if ((s?.protected_wallets || []).includes(wid)) return true;
    const w = s?.wallets?.find((x) => x.id === wid);
    return w?.type === "savings";
  },
  isSavingsDefault = (id) => Boolean(s?.savings_wallet_id && s.savings_wallet_id === +id),
  walletLabel = (w) => (isProtected(w.id) ? "🔒 " : "") + w.name,
  // القوايم ما ينفعش تتموّه زي باقي الأرقام، فالرصيد بيتشال منها خالص وقت الإخفاء
  walletOption = (w) => walletLabel(w) + (privacy ? "" : " · " + plain(w.balance));

function guardProtected(walletId, summaryHtml, onConfirm) {
  if (!isProtected(walletId)) return onConfirm();
  const w = s.wallets.find((x) => x.id === +walletId);
  form(
    "🔒 حساب محمي — متأكد؟",
    `<div class="guard-box"><strong>الحساب «${esc(w?.name || "")}» مقفول وممنوع اللمس.</strong><span>${summaryHtml}</span></div>` +
      `<label class="check"><input type="checkbox" name="confirm_vault" required><span>متأكد إني مضطر ألمس فلوس التحويش دي</span></label>`,
    "أيوه، كمّل على مسؤوليتي",
    () => onConfirm(),
    btn("لأ، خلاص", "close"),
  );
}

// حساب تقريبي آمن للمعادلات البسيطة في الواجهة بدون eval
function evalPreview(raw) {
  const norm = String(raw || "")
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/[\s,]/g, "");
  if (!norm || !/^[\d.+\-*/()]+$/.test(norm)) return null;
  let i = 0;
  const peek = () => norm[i];
  const parseExpr = () => {
    let v = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = norm[i++];
      const r = parseTerm();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const parseTerm = () => {
    let v = parseFactor();
    while (peek() === "*" || peek() === "/") {
      const op = norm[i++];
      const r = parseFactor();
      if (op === "/" && r === 0) throw Error("div0");
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const parseFactor = () => {
    if (peek() === "(") {
      i++;
      const v = parseExpr();
      if (norm[i++] !== ")") throw Error("paren");
      return v;
    }
    const m = /^\d+(\.\d+)?/.exec(norm.slice(i));
    if (!m) throw Error("num");
    i += m[0].length;
    return Number(m[0]);
  };
  try {
    const val = parseExpr();
    if (i !== norm.length || !Number.isFinite(val) || val < 0) return null;
    return { val, hasOp: /[+\-*/]/.test(norm), norm };
  } catch {
    return null;
  }
}

const catBy = (id) => (s.all_cats || s.cats).find((c) => c.id === id),
  catIcon = (c) => c?.icon || catIcons[(c?.id || 1) - 1] || "coins",
  catColor = (c) => (c?.color ?? ((c?.id || 1) - 1) % 5);

const types = {
    cash: ["كاش", "banknote", 3],
    card: ["فيزا أو كارت", "credit-card", 1],
    wallet: ["محفظة إلكترونية", "smartphone", 2],
    bank: ["حساب بنك", "wallet", 0],
    savings: ["ادخار", "target", 4],
  },
  typeOf = (t) => types[t] || [t || "حدد النوع", "coins", 0];

// قايمة الأنواع. «نوع تاني» بيبدّلها بخانة كتابة.
function typeField(t) {
  if (t && !types[t]) return typeInput(t);
  const list = Object.entries(types).map(([id, [name]]) => ({ id, name }));
  return `<select name="type" aria-label="النوع">${options(list, t || "card")}<option value="other">نوع تاني…</option></select>`;
}
const typeInput = (v = "") =>
  `<input name="type" value="${esc(v)}" placeholder="اكتب النوع" aria-label="النوع" maxlength="30">`;

const catIcons =
  "utensils car clapperboard receipt shopping-bag heart-pulse wifi graduation-cap ellipsis".split(
    " ",
  );

function toast(html, back, ms = 8000) {
  clearTimeout(timer);
  undo = back;
  $("#toast").innerHTML = html + (back ? btn("تراجع", "undo") : "");
  timer = setTimeout(() => {
    $("#toast").innerHTML = "";
    undo = null;
  }, ms);
}

function complain(e) {
  if(e.storage){toast(esc(e.message),null,20000);document.body.classList.add("save-error")}
  const el = modal.open ? $("dialog .bad") : $("#hint");
  if (!el) return toast(esc(e.message), null);
  el.textContent = e.message;
  el.classList.add("bad");
}

// ---------- الشاشات ----------
function render() {
  document.body.classList.toggle("dark", s.dark);
  document.body.classList.toggle("privacy", privacy);

  const first = !s.wallets.length;
  const landing = (first && showLanding) || viewingAbout;
  $("aside").hidden = first || landing;
  $("main").classList.toggle("start", first && !landing);
  $("main").classList.toggle("landing-main", landing);
  if (landing) return renderLanding(first);
  if (first) return renderStart();
  if (!s.wallets.some((w) => w.id === wallet)) {
    const firstSafe = s.wallets.find((w) => !isProtected(w.id));
    wallet =
      (s.last_wallet && !isProtected(s.last_wallet) && s.wallets.some((w) => w.id === s.last_wallet)
        ? s.last_wallet
        : firstSafe?.id) || s.wallets[0].id;
  }
  $("aside").innerHTML =
    `<div class="brand">${brandMark}فكّة</div>` +
    nav
      .map(([id, name, ic]) =>
        btn(icon(ic) + name, "go", id === page ? "active" : "", id),
      )
      .join("")+mobileBar();
  const typed = $("#amount")?.value || ""; // اللي مكتوب ما يضيعش مع تحديث الشاشة
  const keptShare = $("#myShare")?.value || "";
  const keptPerson = $("#splitPerson")?.value || "";
  const keptSplitOpen = $("#splitBox") ? !$("#splitBox").hidden : false;
  const day = new Date(s.today + "T12:00").toLocaleDateString(
    "ar-EG-u-nu-latn",
    { weekday: "long", day: "numeric", month: "long", year: "numeric" },
  );
  $("main").innerHTML =
    (demoEngine?'<div class="demo-flag">بيانات تجريبية · مش بتتحفظ '+btn("إنهاء التجربة","exitDemo")+'</div>':'')+    `<header><div><h1>${nav.find((n) => n[0] === page)[1]}</h1><small>${day}</small></div><div class="actions">` +
    Drive.badge()+
    `<button type="button" data-do="privacy" aria-label="إخفاء أو إظهار الأرقام (Ctrl+H)">${icon(privacy ? "eye-off" : "eye")}</button>` +
    `<button type="button" data-do="dark" aria-label="الوضع الغامق أو الفاتح">${icon(s.dark ? "sun" : "moon")}</button>` +
    btn(icon("plus") + " سجّل دخل", "income", "soft") +
    btn("مصروف سريع <kbd>F2</kbd>", "focus", "primary") +
    `</div></header>` +
    (page === "home"
      ? `<div class="grid"><div class="stack">${hero()}${quick()}</div><div class="stack">${wallets()}${upcoming()}${recentCard()}</div></div>`
      : pages[page]());
  if (page !== "home") return;
  $("#amount").value = typed;
  if (keptSplitOpen) {
    $("#splitBox").hidden = false;
    $("#myShare").value = keptShare;
    $("#splitPerson").value = keptPerson;
  }
  updateHint();
  updateSplitHint();
  if(!mobileLayout.matches)$("#amount").focus({ preventScroll: true });
}

function updateSplitHint() {
  const el = $("#splitHint");
  if (!el || $("#splitBox")?.hidden) return;
  const rawTotal = $("#amount")?.value.trim() || "";
  const rawShare = $("#myShare")?.value.trim() || "";
  const person = $("#splitPerson")?.value.trim() || "الشخص";
  const pt = evalPreview(rawTotal);
  const ps = evalPreview(rawShare);
  if (!pt || !ps) {
    el.textContent = "اكتب الإجمالي ونصيبك والباقي هيتسجّل «ليّ عند حد» تلقائيًا";
    return;
  }
  const totalEgp = usdMode ? Math.round(pt.val * s.usd_rate) : Math.round(pt.val * 100);
  const shareEgp = Math.round(ps.val * 100);
  if (shareEgp <= 0 || shareEgp >= totalEgp) {
    el.textContent = "نصيبك لازم يكون أكبر من صفر وأقل من الإجمالي";
    return;
  }
  el.innerHTML = `مصروفك ${money(shareEgp)} · والباقي ${money(totalEgp - shareEgp)} هيتسجّل «ليّ عند ${esc(person)}»`;
}

function updateHint() {
  const el = $("#hint");
  if (!el) return;
  el.classList.remove("bad");
  const raw = $("#amount")?.value.trim() || "";
  if (!raw) {
    el.textContent = usdMode
      ? `اكتب المبلغ بالدولار (السعر ${(s.usd_rate / 100).toLocaleString("en-US")} ج.م)`
      : "اكتب المبلغ (أو معادلة زي 40+25) واضغط على النوع";
    return;
  }
  const p = evalPreview(raw);
  if (!p) {
    el.textContent = "اكتب رقم أو عملية حسابية صحيحة";
    return;
  }
  if (usdMode) {
    const egp = Math.round(p.val * s.usd_rate);
    el.innerHTML = `= ${money(egp)} (${usd(egp)})`;
  } else if (p.hasOp) {
    el.innerHTML = `= ${money(Math.round(p.val * 100))}`;
  } else {
    el.textContent = "اضغط على النوع للتسجيل";
  }
}

function hero() {
  const f = s.summary,
    isNeg = f.free < 0,
    text = isNeg
      ? f.free_before_goals >= 0
        ? "الرصيد مكفّي مصاريفك والتزاماتك، لكن أقل من تحويش الأهداف كامل"
      : "ناقصك "+money(-f.free_before_goals)+" للأساسيات قبل تحويش الأهداف"
      : s.planned
        ? "بعد الالتزامات والتحويش" + (f.held ? " والأمانات" : "")
        : (s.summary.saved ? "ده اللي في حساباتك من غير الادخار" : "ده كل اللي في حساباتك") +
          "، لأن الالتزامات والتحويش لسه ما اتسجلوش",
    pills =
      isNeg && f.free_before_goals >= 0
        ? `<b class="hi">قبل الأهداف: ${money(f.free_before_goals)} (${money(f.per_day_before_goals)}/يوم)</b>` +
          `<b>باقي ${days(f.days_left)}</b>`
        : `<b>${money(f.per_day)} في اليوم</b>` +
          `<b>باقي ${days(f.days_left)}</b>`;
  return (
    `<section class="hero${isNeg ? f.free_before_goals>=0 ? " caution" : " warn" : ""}"><div>المتاح للصرف لآخر الشهر ` +
    `<button type="button" class="plain" data-do="details" aria-label="اتحسب إزاي؟">التفاصيل ←</button>` +
    `<br><span class="big" id="free">${num(f.free)}</span> <strong>ج.م</strong><p>${text}</p>` +
    `<div class="pills">${pills}</div>` +

    `</div></section>`
  );
}

function quick() {
  return (
    `<section class="quick">` +
    row(
      "<h2>سجّل مصروف</h2>",
      `<select id="wallet" aria-label="الحساب">${options(s.wallets, wallet, walletOption)}</select>`,
    ) +
    `<div class="amount"><input id="amount" placeholder="0" aria-label="المبلغ" inputmode="decimal" autocomplete="off">` +
    `<button type="button" class="usd-btn${usdMode?" on":""}" data-do="toggleUsd" aria-label="تغيير العملة">${usdMode?"USD":"ج.م"} ▾</button></div>` +

    row(
      `<small id="hint" role="alert">اكتب المبلغ واضغط على النوع</small>`,
      `<div class="quick-toggles">${btn("+ قسمة مع حد", "splitToggle", "plain")}${btn("+ ملاحظة وتاريخ", "extra", "plain")}</div>`,
    ) +
    `<div id="splitBox" class="split-box" hidden>` +
    `<input id="myShare" placeholder="نصيبي أنا (ج.م)" aria-label="نصيبي أنا" inputmode="decimal" autocomplete="off">` +
    `<input id="splitPerson" placeholder="اسم الشخص / الشلة" aria-label="اسم الشخص" maxlength="40" autocomplete="off">` +
    `<small id="splitHint">اكتب الإجمالي ونصيبك والباقي هيتسجّل «ليّ عند حد» تلقائيًا</small>` +
    `</div>` +
    `<div id="extra" hidden><input id="note" placeholder="ملاحظة" maxlength="200" autocomplete="off"> <input type="date" id="day" aria-label="التاريخ" value="${s.today}" max="${s.today}"></div>` +
    `<div class="cats">${orderedCats().map((c, i) => btn((i < 9 ? `<kbd class="cat-key">${i + 1}</kbd>` : "") + tile(catIcon(c), catColor(c)) + esc(c.name), "spend", "", c.id)).join("")}</div><hr>` +
    row("<b>بضغطة واحدة</b>", btn("+ اختصار", "shortcuts", "plain")) +
    `<div class="actions">${s.shortcuts.map((q) => btn(esc(q.name) + " " + num(q.amount), "instant", "", q.id)).join("") || "<small>ضيف المصاريف اللي بتتكرر، زي المترو والقهوة</small>"}</div>` +
    `<hr>` +
    row("<b>مشواري (فكّة المواصلات)</b>", btn("+ مشوار", "commuteForm", "plain")) +
    ((s.commutes || []).length
      ? s.commutes
          .map(
            (m) =>
              `<div class="commute-row">` +
              `<div class="grow"><strong dir="auto">${esc(m.name)}</strong> <span class="fekka-pill">${fekkaHint(m.fare, m.trips)}</span></div>` +
              `<div class="actions">${btn("سجّل " + num(m.fare * m.trips), "logCommute", "soft", m.id)}${btn("عدّل", "commuteForm", "plain", m.id)}</div>` +
              `</div>`,
          )
          .join("")
      : `<small>مثلاً: مشوار بـ 11 رايح وجاي ← يطلعلك جهّز 2 ج.م فكّة.</small>`) +
    `</section>`
  );
}

function fekkaHint(farePiasters, trips) {
  const fare = farePiasters / 100;
  const rem5 = Math.round((fare % 5) * 100) / 100;
  const rem10 = Math.round((fare % 10) * 100) / 100;
  if (rem5 > 0) {
    const fakka = Math.round(rem5 * trips * 100) / 100;
    const base = Math.floor(fare / 5) * 5;
    return `جهّز ${fakka} ج.م فكّة${base > 0 ? ` + ${trips}×${base}` : ""}`;
  }
  if (rem10 > 0) {
    return `${trips}×${fare} ج.م (فئة 5)`;
  }
  return `مظبوط (${fare * trips} ج.م)`;
}

function wallets() {
  return card(
    "فلوسي فين",
    s.wallets
      .map((w) => {
        const prot = isProtected(w.id),
          defSav = isSavingsDefault(w.id);
        return line(
          tile(...typeOf(w.type).slice(1)),
          btn(`<span dir="auto">${esc(w.name)}</span>`, "wallet", "plain", w.id) +
            (typeOf(w.type)[0] === w.name
              ? ""
              : ` <small dir="auto">${esc(typeOf(w.type)[0])}</small>`) +
            (prot ? ' <span class="badge warn">🔒 محمية</span>' : "") +
            (defSav ? ' <span class="badge ok">⭐ للتحويش</span>' : "") +
            (w.currency === "USD" ? `<small class="usd-tag">≈ ${usd(w.balance)}</small>` : ""),
          `<span class="${w.balance < 0 ? "bad" : ""}">${money(w.balance)}</span>` +
            `<button type="button" class="plain" data-do="editWallet" data-v="${w.id}" aria-label="عدّل ${esc(w.name)}">${icon("pencil")}</button>`,
          prot ? "vault-row" : "",
        );
      })
      .join("") +
      "<hr>" +
      row("إجمالي الرصيد", `<strong>${money(s.summary.wallets)}</strong>`),
    btn(icon("arrow-left-right") + "تحويل", "transfer", "plain") +
      btn("+ حساب", "editWallet", "plain"),
  );
}

const miniSigns = { expense: "−", income: "+", opening: "+", refund: "+" };
function txMiniRow(r) {
  const c = r.cat_id ? catBy(r.cat_id) : null;
  const ic =
    r.kind === "expense"
      ? [catIcon(c), catColor(c)]
      : r.kind === "refund"
        ? ["undo-2", 3]
        : r.kind === "debt"
          ? ["users", 1]
          : r.kind === "save"
            ? ["target", 2]
            : r.kind === "transfer"
              ? ["arrow-left-right", 1]
              : r.kind === "paid"
                ? ["check", 3]
                : ["plus", 3];
  const title = r.kind === "expense" ? r.cat : r.kind === "paid" ? r.bill : r.label;
  const sign = r.kind === "adjust" || r.kind === "debt" ? (r.amount < 0 ? "−" : "+") : miniSigns[r.kind] || "";
  return line(
    tile(...ic),
    `${esc(title)}<br><small>${[r.kind === "paid" ? r.label : "", r.note && r.note !== r.bill ? esc(r.note) : "", r.wallet ? esc(r.wallet) : ""].filter(Boolean).join(" · ") || esc(r.day)}</small>`,
    `<strong><bdi dir="ltr">${sign}${num(Math.abs(r.amount))}</bdi> ج.م</strong>`,
  );
}

function recentCard() {
  const rows = s.recent || [];
  return card(
    "آخر العمليات",
    rows.map(txMiniRow).join("") || "<small>لسه مفيش عمليات متسجلة</small>",
    `<small>النهارده: ${money(s.today_spent || 0)}</small>` + btn("الكل", "go", "plain", "history"),
  );
}

function when(due) {
  const n = Math.round((Date.parse(due) - Date.parse(s.today)) / 864e5);
  if (n < 0) return `<small class="bad">متأخر ${days(-n)}</small>`;
  if (n > 45) {
    const mo = Math.round(n / 30);
    return `<small>بعد ${mo === 2 ? "شهرين" : mo <= 10 ? mo + " شهور" : mo + " شهر"}</small>`;
  }
  return `<small>${["النهارده", "بكرة"][n] || "بعد " + days(n)}</small>`;
}

const dueLine = (b) =>
  line(
    tile("calendar-days", b.due < s.today ? 4 : 1),
    `<span dir="auto">${esc(b.name)}</span><br>${when(b.due)}` +
      (b.due > s.summary.end
        ? " <small>· الشهر الجاي، مش مخصوم من المتاح</small>"
        : ""),
    money(b.amount) + btn("دفعت", "pay", "soft", b.id + " " + b.due),
  );

function upcoming() {
  const cd = s.countdown;
  const sumLine =
    cd && cd.due_30 > 0
      ? `<hr><small>خلال 7 أيام: <strong>${money(cd.due_7)}</strong> · خلال 30 يوم: <strong>${money(cd.due_30)}</strong></small>`
      : "";
  return card(
    "أقرب المواعيد",
    (s.unpaid.slice(0, 3).map(dueLine).join("") || "<small>مفيش التزامات قريبة</small>") + sumLine,
    btn("+ التزام", "bill", "plain") + btn("الكل", "go", "plain", "bills"),
  );
}

// ---------- أول تشغيل ----------
const startRow = ([name, type]) =>
  `<div class="line"><input name="name" dir="auto" value="${name}" placeholder="الاسم، عربي أو English" aria-label="اسم الحساب" maxlength="40" autocomplete="off">` +
  `<span class="type">${typeField(type)}</span>` +
  `<input name="balance" class="money" placeholder="0" aria-label="الرصيد" inputmode="decimal" autocomplete="off">` +
  `<button type="button" data-do="dropRow" aria-label="شيل الحساب">${icon("x")}</button></div>`;

const startWallets = [
  ["كاش", "cash"],
  ["فيزا سهولة", "card"],
  ["ميزة أولى", "card"],
  ["ميزة تانية", "card"],
  ["محفظة أولى", "wallet"],
  ["محفظة تانية", "wallet"],
];

const landFeatures = [
  ["wallet", 3, "المتاح للصرف فعليًا", "يحسبلك الباقي الحقيقي لآخر الشهر وبادجت اليوم بعد خصم الالتزامات والتحويش والأمانات."],
  ["lock", 0, "خزنة تحويش محمية 🔒", "اقفل فيزا أو حساب للتحويش بتحذير إجباري «متأكد؟» قبل أي صرف أو تحويل منه."],
  ["target", 3, "الأهداف وخطة «هتحوش إزاي؟»", "لو الشهر مضغوط، بيقترحلك تقلّل إيه، تحوّش كام بأمان، وتزوّد كام الشهر الجاي عشان تلحق ميعادك."],
  ["credit-card", 1, "كل محافظك + قسمة ومرتجع", "كاش، فيزا، محافظ إلكترونية، ودولار؛ مع تسجيل سريع وقسمة الخروجات والمرتجعات المربوطة بالمصروف."],
  ["calendar-days", 0, "الالتزامات والديون والأمانات", "عدّاد لمواعيد الفواتير والمحجوز للشهر الجاي، وسجل مستقل للأمانات والفلوس اللي ليك أو عليك."],
  ["coins", 2, "مشواري، الدهب، والزكاة", "حاسبة فكّة المواصلات اليومية، متابعة جرامات الدهب والربح/الخسارة، وحاسبة الزكاة التقديرية بالتقويم الهجري."],
];

function renderLanding(isFirst) {
  const navCta = isFirst
    ? btn("ابدأ الآن", "enterSetup", "primary")
    : btn("رجوع للتطبيق", "closeAbout", "primary");
  const heroCta = isFirst
    ? btn("ابدأ الآن " + icon("arrow-left"), "enterSetup", "primary")
    : btn("رجوع للتطبيق " + icon("arrow-left"), "closeAbout", "primary");
  const importCta =
    s.pwa && isFirst
      ? btn("استيراد نسخة JSON", "pickImportJson", "land-sec") +
        `<input type="file" id="importJsonFile" accept=".json,application/json" hidden>`
      : "";
  $("main").innerHTML =
    `<div class="land-nav">` +
    `<div class="land-brand">${brandMark}<span>فكّة</span></div>` +
    `<div class="land-nav-actions">` +
    `<button type="button" data-do="dark" aria-label="الوضع الغامق أو الفاتح">${icon(s.dark ? "sun" : "moon")}</button>` +
    navCta +
    `</div></div>` +
    `<section class="land-hero"><div class="intro-text">` +
    `<span class="land-pill">مجاني · يشتغل أوفلاين بعد التحميل · بدون حساب</span>` +
    `<h1>فكّة — عارف تقدر تصرف كام النهاردة؟</h1>` +
    `<p class="land-sub">بدل ما تتوه بين الكاش والفيزا والمحافظ الإلكترونية، فكّة بيجمع حساباتك في مكان واحد ويحسبلك المتاح للصرف فعليًا بعد الالتزامات والتحويش والأمانات.</p>` +
    `<div class="land-ctas">${heroCta}${isFirst?btn("سجّل بحساب Google","driveLogin","soft"):""}${isFirst?btn("جرّب ببيانات وهمية","startDemo","soft"):""}${importCta}</div>` +
    `<div class="sample">مثال · ٥٬٠٠٠ رصيد − ١٬٥٠٠ التزامات − ٥٠٠ تحويش <strong>٣٬٠٠٠ ج.م متاح</strong></div>`+
    (s.pwa?'<p>للتثبيت على الآيفون من Safari اختار مشاركة ثم إضافة إلى الشاشة الرئيسية.</p>':'')+
    `</div><div class="phone-preview"><img src="./preview.png" alt="لقطة تجريبية للمتاح والإضافة السريعة"></div></section>` +
    `<div class="land-features"><h2>أهم مميزات فكّة</h2><div class="land-grid">` +
    landFeatures
      .map(
        ([ic, col, title, desc]) =>
          `<article class="land-card"><div class="land-card-head">${tile(ic, col)}<h3>${title}</h3></div><p>${desc}</p></article>`,
      )
      .join("") +
    `</div></div>` +
    `<div class="land-privacy">${icon("lock")}<p>بياناتك المالية محفوظة على جهازك. تحديث أسعار العملات والدهب بيحتاج إنترنت. ربط Google Drive اختياري وبينقل البيانات المالية لمساحة التطبيق على حسابك. احتفظ بنسخة JSON منفصلة. الاستيراد بيستبدل البيانات.</p></div>`;
}

function renderStart() {
  $("main").innerHTML =
    `<section>${row(`<h1>أهلًا بيك في فكّة</h1>`, btn("← رجوع للتعريف بالبرنامج", "backToLanding", "plain"))}<p>اكتب رصيد الكاش وابدأ. ضيف باقي الحسابات وقت ما تحب.</p><small>فلوس «ادخار» بتظهر في الإجمالي، بس مش بتتحسب من المتاح للصرف.</small>` +
    `<form autocomplete="off"><div id="rows">${startWallets.slice(0,1).map(startRow).join("")}</div>` +
    btn("+ حساب", "addRow", "plain") +btn("ضيف كروتي ومحافظي الخمسة","addDefaults","plain")+
    `<span id="hint" role="alert"></span><button class="primary">ابدأ</button>` +
    (s.pwa
      ? btn("عندك نسخة من اللابتوب؟ استوردها (JSON)", "pickImportJson", "soft") +
        `<input type="file" id="importJsonFile" accept=".json,application/json" hidden>`
      : "") +
    `</form></section>`;
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const list = [...document.querySelectorAll("#rows .line")].map((r) => ({
      name: r.querySelector("[name=name]").value,
      type: r.querySelector("[name=type]").value,
      balance: r.querySelector("[name=balance]").value.trim(),
    }));
    try {
      await api("setup", { wallets: list });
      render();
    } catch (err) {
      complain(err);
    }
  };
  $("#rows [name=balance]").focus();
}

// ---------- النوافذ الصغيرة ----------
function popup(title, body) {
  modal.innerHTML =
    row(
      `<h2>${title}</h2>`,
      `<button type="button" class="plain" data-do="close" aria-label="إقفال">${icon("x")}</button>`,
    ) + body;
  if (!modal.open) modal.showModal();
}

function form(title, fields, submit, onSave, after = "") {
  popup(
    title,
    `<form autocomplete="off">${fields}<span class="bad" role="alert"></span><button class="primary">${submit}</button></form>${after}`,
  );
  const f = $("dialog form");
  let sending = false; // Enter مرتين ورا بعض = طلب واحد
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (sending) return;
    sending = true;
    try {
      await onSave(Object.fromEntries(new FormData(f)));
    } catch (err) {
      complain(err);
    } finally {
      sending = false;
    }
  };
  f.querySelector("input, button").focus(); // من غير خانات، Enter بيأكد
}

const amountField = `<label>المبلغ بالجنيه<input name="amount" inputmode="decimal"></label>`;

function walletForm(id) {
  const w = s.wallets.find((x) => x.id === id);
  const prot = w ? (s.protected_wallets || []).includes(w.id) : false; // «ادخار» محمي من نوعه، فمش بيتعلّم هنا
  const defSav = w ? isSavingsDefault(w.id) : false;
  form(
    w ? "عدّل الحساب" : "حساب جديد",
    `<label>الاسم<input name="name" dir="auto" maxlength="40" value="${esc(w?.name || "")}"></label>` +
      `<label>النوع<span class="type">${typeField(w ? w.type : "card")}</span></label>` +
      `<label>العملة<select name="currency">${options(
        [
          { id: "EGP", name: "جنيه مصري (EGP)" },
          { id: "USD", name: "دولار أمريكي (USD) — عرض تقريبي" },
        ],
        w?.currency || "EGP",
      )}</select></label>` +
      (w
        ? ""
        : `<label>الرصيد دلوقتي (بالجنيه)<input name="balance" inputmode="decimal" placeholder="0"></label>`) +
      `<label class="check"><input type="checkbox" name="protected" ${prot ? "checked" : ""}><span>🔒 محفظة محمية (ممنوع اللمس — يسألك «متأكد؟» قبل أي صرف أو تحويل منها). حساب «ادخار» محمي لوحده</span></label>` +
      `<label class="check"><input type="checkbox" name="default_savings" ${defSav ? "checked" : ""}><span>⭐ خليها مكان التحويش الافتراضي</span></label>` +
      "<small>فلوس «ادخار» والحسابات المحمية مش بتتحسب من المتاح للصرف. حساب التحويش الافتراضي بيتجمّد منه المتحوّش بس. حسابات الدولار بيظهر جنبها ما يعادلها بالدولار.</small>",
    w ? "احفظ" : "ضيف",
    async (v) => {
      await api("wallet", {
        ...v,
        id: w?.id,
        protected: !!v.protected,
        default_savings: !!v.default_savings,
      });
      modal.close();
      render();
    },
  );
}

function shortcutsForm() {
  const walletList = [{ id: "", name: "الحساب المختار وقتها" }, ...s.wallets];
  form(
    "اختصار جديد",
    `<label>الاسم<input name="name" maxlength="30"></label>${amountField}` +
      `<label>النوع<select name="cat">${options(s.cats)}</select></label>` +
      `<label>الحساب الافتراضي<select name="wallet_id">${options(walletList, "")}</select></label>`,
    "ضيف",
    async (v) => {
      await api("add_shortcut", {
        name: v.name,
        amount: v.amount,
        cat_id: +v.cat,
        wallet_id: v.wallet_id ? +v.wallet_id : null,
      });
      modal.close();
      render();
    },
    s.shortcuts
      .map((q) => {
        const qw = s.wallets.find((w) => w.id === q.wallet_id);
        return line(
          "",
          esc(q.name) + " " + num(q.amount) + (qw ? ` <small>· ${esc(qw.name)}</small>` : ""),
          btn("شيل", "dropShortcut", "plain", q.id),
        );
      })
      .join(""),
  );
}

// ---------- الأزرار ----------
async function spend(body, typed) {
  const { wallet_id, ...rest } = body;
  const v = await save("expense", { wallet_id: wallet_id || wallet, ...rest });
  if (!v) return;
  modal.close();
  if (typed) $("#amount").value = "";
  render();
  const b = v.suggest;
  toast(
    "اتسجّل " +
      money(v.amount) +
      (b ? ` · دي دفعة «${esc(b.name)}»؟ ` + btn("أيوه", "link") : ""),
    () => api("undo", { id: v.id }),
    b ? 15000 : 8000,
  );
  if (b) actions.link = () => linkBill(v.id, b);
}

async function linkBill(id, b) {
  await api("link", { id, bill_id: b.bill_id, due: b.due });
  render();
  toast(`اتحسبت دفعة «${esc(b.name)}» `, () =>
    api("link", { id, bill_id: null, due: null }),
  );
}

// يسأل قبل التسجيل لو الحساب محمي (ممنوع اللمس) أو لو المبلغ فوق حد التأكيد.
async function confirmSpend(body) {
  const { amount } = await api("check", { amount: body.amount });
  const from = s.wallets.find((w) => w.id === (body.wallet_id || wallet)),
    cat = catBy(body.cat_id),
    left = from.balance - amount;
  if (isProtected(from.id)) {
    return guardProtected(
      from.id,
      `هتسحب <strong>${money(amount)}</strong> في «${esc(cat.name)}»${body.day && body.day !== s.today ? " بتاريخ " + date(body.day) : ""}. هيتبقى في الحساب ${money(left)}.`,
      () => spend(body, true),
    );
  }
  if (s.confirm_min < 0 || (s.confirm_min > 0 && amount < s.confirm_min)) {
    return spend(body, true);
  }
  form(
    "متأكد؟",
    `<p>هتسجّل <strong>${money(amount)}</strong> في «${esc(cat.name)}» من «${esc(from.name)}»${body.day && body.day !== s.today ? " بتاريخ " + date(body.day) : ""}.</p>` +
      `<small class="${left < 0 ? "bad" : ""}">هيتبقى في الحساب ${money(left)}</small>`,
    "أيوه، سجّل",
    () => spend(body, true),
    btn("لأ", "close"),
  );
}

async function confirmSplit(body) {
  const person = body.person.trim();
  if (!person) throw Error("اكتب اسم الشخص أو الشلة");
  const checked = await api("check", { amount: body.amount, my_share: body.my_share }),
    owed = checked.amount - checked.my_share,
    from = s.wallets.find((w) => w.id === (body.wallet_id || wallet)),
    cat = catBy(body.cat_id),
    left = from.balance - checked.amount,
    prot = isProtected(from.id),
    exp_id = crypto.randomUUID(), // ثابتين للنافذة دي: لو الرد ضاع، المحاولة التانية ما تكررش
    debt_tx_id = crypto.randomUUID();
  form(
    prot ? "🔒 تأكيد قسمة من حساب محمي" : "تأكيد قسمة المصروف",
    (prot
      ? `<div class="guard-box"><strong>الحساب «${esc(from.name)}» مقفول وممنوع اللمس.</strong><span>هيتخصم منه ${money(checked.amount)}.</span></div>`
      : "") +
      `<div class="split-summary">` +
      row(`هيتخصم من «${esc(from.name)}»`, `<strong>${money(checked.amount)}</strong>`) +
      row(`مصروفك الشخصي (${esc(cat.name)})`, `<strong>${money(checked.my_share)}</strong>`) +
      row(`ليّ عند «${esc(person)}»`, `<strong>${money(owed)}</strong>`) +
      `</div><small class="${left < 0 ? "bad" : ""}">هيتبقى في الحساب ${money(left)}</small>` +
      (prot
        ? `<label class="check"><input type="checkbox" name="confirm_vault" required><span>متأكد إني مضطر ألمس فلوس التحويش دي</span></label>`
        : ""),
    prot ? "أيوه، سجّل القسمة على مسؤوليتي" : "أيوه، سجّل القسمة",
    async () => {
      const v = await api("split", { ...body, id: exp_id, debt_tx_id, wallet_id: from.id });
      modal.close();
      $("#amount").value = "";
      $("#myShare").value = "";
      $("#splitPerson").value = "";
      $("#splitBox").hidden = true;
      render();
      toast(
        `اتقسم المصروف: عليك ${money(v.my_share)} وليك عند ${esc(person)} ${money(v.owed)} `,
        () => api("undo_split", { exp_id: v.exp_id, debt_tx_id: v.debt_tx_id, debt_id: v.debt_id }),
        12000,
      );
    },
    btn("لأ", "close"),
  );
}

function payYourselfFirst(openNeed, day, incomeAmount = 0) {
  const total = openNeed.reduce((a, g) => a + g.need, 0);
  const chPct = s.charity_pct || 0;
  const chAmt = chPct > 0 && incomeAmount > 0 ? Math.round((incomeAmount * chPct) / 100) : 0;
  const chBlock =
    chAmt > 0
      ? `<div class="charity-box"><div><strong>صدقة اختيارية (${chPct}%)</strong><br><small>اقتراح: ${money(chAmt)} (غير إجبارية تمامًا)</small></div>` +
        btn(`سجّل الصدقة`, "logCharity", "soft", `${chAmt}|${day}`) +
        `</div>`
      : "";
  if (!openNeed.length && chAmt > 0) {
    return popup(
      "اقتراح صدقة اختيارية",
      `<p>الدخل اتسجّل! تحب تخصّص صدقة من الدخل؟</p>${chBlock}<div class="actions">${btn("تخطي", "close")}</div>`,
    );
  }
  const ids = Object.fromEntries(openNeed.map((g) => [g.id, crypto.randomUUID()]));
  form(
    "حوّش قبل ما تصرف (Pay Yourself First)",
    `<p>الدخل اتسجّل! تحب تحجز تحويشة الشهر دلوقتي؟ (الإجمالي <strong>${money(total)}</strong>)</p>` +
      openNeed
        .map(
          (g) =>
            `<div class="pyf-row"><label class="check"><input type="checkbox" name="g_${g.id}" checked><span dir="auto">${esc(g.name)}</span></label><strong>${money(g.need)}</strong></div>`,
        )
        .join("") +
      chBlock +
      `<small>الفلوس هتتحجز من المتاح للصرف وتفضل في حسابك.</small>`,
    "حوّش المختار دلوقتي",
    async (f) => {
      const items = openNeed
        .filter((g) => f["g_" + g.id])
        .map((g) => ({ id: ids[g.id], goal_id: g.id, amount: String(g.need / 100) }));
      if (!items.length) throw Error("اختار هدف واحد على الأقل");
      const res = await api("save_batch", { items, day });
      modal.close();
      render();
      toast(
        `اتحوّش ${money(res.total)} على ${res.count} ${res.count === 1 ? "هدف" : "أهداف"} `,
        () => api("undo_batch", { ids: res.ids }),
        10000,
      );
    },
    btn("بعدين", "close"),
  );
}

const actions = {
  go: async (v) => {
    modal.close(); page = v; window.scrollTo(0,0);
    // الشاشات دي بس محتاجة بيانات زيادة. الباقي يفتح فورًا عشان الكتابة بعد F2 ما تضيعش.
    if (["history", "report", "settings"].includes(v)) await api("state");
    render();
  },
  focus: () => {
    if (page !== "home") actions.go("home");
    $("#amount").focus(); $("#amount").select();centerEntry();
  },
  close: () => modal.close(),
  toggleUsd: () => {
    usdMode = !usdMode;
    render();
  },
  privacy: () => {
    privacy = !privacy;
    sessionStorage.setItem("fekka_privacy", privacy ? "1" : "0");
    render();
  },
  splitToggle: () => {
    $("#splitBox").hidden = !$("#splitBox").hidden;
    if (!$("#splitBox").hidden) {
      updateSplitHint();
      $("#myShare").focus();
    }
  },
  spend: (v) => {
    const raw = $("#amount").value.trim();
    const expr = usdMode && raw ? `(${raw.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/٫/g, ".").replace(/٬/g, ",")})*${s.usd_rate / 100}` : raw;
    const note = $("#note").value.trim() || (usdMode && raw ? `(${raw}$)` : "");
    const day = $("#extra").hidden ? "" : $("#day").value;
    if (!$("#splitBox").hidden && $("#myShare").value.trim()) {
      return confirmSplit({
        amount: expr,
        my_share: $("#myShare").value.trim(),
        person: $("#splitPerson").value.trim(),
        cat_id: +v,
        note,
        day,
      });
    }
    return confirmSpend({ amount: expr, cat_id: +v, note, day });
  },
  instant: (v) => {
    const q = s.shortcuts.find((x) => x.id === +v);
    const wid = q.wallet_id || wallet;
    return guardProtected(
      wid,
      `الاختصار «${esc(q.name)}» هيسحب <strong>${money(q.amount)}</strong>.`,
      () =>
        spend({
          amount: String(q.amount / 100),
          cat_id: q.cat_id,
          wallet_id: wid,
          note: q.name,
        }),
    );
  },
  undo: async () => {
    const back = undo;
    if (!back) return;
    undo = null;
    await back();
    render();
    toast("رجّعنا اللي حصل", null, 3000);
  },
  wallet: (v) => {
    wallet = +v;
    $("#wallet").value = v;
    $("#amount")?.focus();
  },
  extra: () => {
    $("#extra").hidden = !$("#extra").hidden;
    if (!$("#extra").hidden) $("#note").focus();
  },
  dark: async () => {
    await api("dark", { on: !s.dark });
    render();
  },
  details: () => {
    const f = s.summary;
    popup(
      "المتاح اتحسب إزاي؟",
      line("", "متوسط صرفك اليومي", money(f.daily_avg))+line("", "مصروف الشهر", money(f.spent_month))+heroBar(f.days_passed,f.days_total)+      line("", "كل الحسابات", money(f.wallets)) +
        line("", "ناقص: المتحوّش والادخار والحسابات المحمية", money(f.saved)) +
        (f.held ? line("", "ناقص: أمانات معايا", money(f.held)) : "") +
        line("", "ناقص: التزامات لسه ما اتدفعتش", money(f.bills)) +
        "<hr>" +
        row("المتاح قبل تحويش الأهداف", `<strong>${money(f.free_before_goals)}</strong>`) +
        line("", "ناقص: الباقي من تحويشة الشهر", money(f.need)) +
        "<hr>" +
        row("المتاح للصرف", `<strong class="${f.free < 0 ? "bad" : ""}">${money(f.free)}</strong>`),
    );
  },
  income: () =>
    form(
      "سجّل دخل",
      `${amountField}<label>هيدخل على<select name="wallet">${options(s.wallets, wallet)}</select></label>` +
        `<label>التاريخ<input name="day" type="date" value="${s.today}" max="${s.today}" required></label>` +
        `<label>ملاحظة (اختياري)<input name="note" maxlength="200"></label>`,
      "سجّل",
      async (v) => {
        const incCheck = evalPreview(v.amount);
        const incPiasters = incCheck ? Math.round(incCheck.val * 100) : 0;
        const done = await save("income", {
          amount: v.amount,
          wallet_id: +v.wallet,
          day: v.day,
          note: v.note,
        });
        if (!done) return;
        modal.close();
        render();
        toast("الدخل اتسجّل", () => api("undo", { id: done.id }));
        const openNeed = s.goals.filter((g) => g.need > 0 && !g.paused);
        if (openNeed.length || (s.charity_pct > 0 && incPiasters > 0)) {
          payYourselfFirst(openNeed, v.day, incPiasters);
        }
      },
    ),
  logCharity: async (v) => {
    const [amtStr, day] = String(v).split("|");
    const otherCat = (s.all_cats || s.cats).find((c) => c.name === "أخرى") || s.cats[0];
    const doLog = async () => {
      const done = await save("expense", {
        amount: String(Number(amtStr) / 100),
        wallet_id: wallet,
        cat_id: otherCat.id,
        day: day || s.today,
        note: "صدقة",
      });
      if (!done) return;
      modal.close();
      render();
      toast(`اتسجّلت صدقة ${money(done.amount)} `, () => api("undo", { id: done.id }));
    };
    return guardProtected(wallet, `هتتسجّل صدقة بمبلغ <strong>${money(Number(amtStr))}</strong>.`, doLog);
  },
  commuteForm: (id) => {
    const list = s.commutes || [];
    const cur = id ? list.find((m) => m.id === id) : null;
    const moveCat = (s.all_cats || s.cats).find((c) => c.name === "مواصلات") || s.cats[0];
    const wList = [{ id: "", name: "الحساب المختار وقتها" }, ...s.wallets];
    form(
      cur ? "عدّل المشوار" : "مشوار جديد (فكّة المواصلات)",
      `<label>اسم المشوار<input name="name" maxlength="30" value="${esc(cur?.name || "")}" placeholder="مثلاً: مشوار الشغل"></label>` +
        `<label>أجرة المشوار الواحد (ج.م)<input name="fare" inputmode="decimal" value="${cur ? cur.fare / 100 : "11"}"></label>` +
        `<label>عدد الرحلات (2 = رايح وجاي)<input name="trips" type="number" min="1" max="20" value="${cur?.trips || 2}"></label>` +
        `<label>الفئة<select name="cat_id">${options(s.cats, cur?.cat_id || moveCat.id)}</select></label>` +
        `<label>الحساب الافتراضي<select name="wallet_id">${options(wList, cur?.wallet_id || "")}</select></label>` +
        `<small>على الآيفون: اعمل Automation صباحي في تطبيق Shortcuts يفكّرك بفكّة المشوار كل يوم.</small>`,
      cur ? "احفظ" : "ضيف",
      async (f) => {
        const entry = {
          id: cur?.id || "",
          name: f.name,
          fare: f.fare,
          trips: +f.trips,
          cat_id: +f.cat_id,
          wallet_id: f.wallet_id ? +f.wallet_id : null,
        };
        const base = list.map((m) => ({ ...m, fare: String(m.fare / 100) }));
        const next = cur ? base.map((m) => (m.id === cur.id ? entry : m)) : [...base, entry];
        await api("save_commutes", { commutes: next });
        modal.close();
        render();
        toast("اتحفظ المشوار", null, 3000);
      },
      cur ? btn("امسح المشوار ده", "dropCommute", "plain", cur.id) : "",
    );
  },
  dropCommute: async (id) => {
    const next = (s.commutes || [])
      .filter((m) => m.id !== id)
      .map((m) => ({ ...m, fare: String(m.fare / 100) }));
    await api("save_commutes", { commutes: next });
    modal.close();
    render();
    toast("المشوار اتمسح", null, 3000);
  },
  logCommute: (id) => {
    const m = (s.commutes || []).find((x) => x.id === id);
    if (!m) return;
    const wid = m.wallet_id || wallet;
    const amt = m.fare * m.trips;
    return guardProtected(
      wid,
      `مشوار «${esc(m.name)}» هيسحب <strong>${money(amt)}</strong>.`,
      () =>
        spend({
          amount: String(amt / 100),
          cat_id: m.cat_id,
          wallet_id: wid,
          note: `${m.name} (${m.trips}×${m.fare / 100})`,
        }),
    );
  },
  editWallet: (v) => walletForm(+v),
  shortcuts: shortcutsForm,
  dropShortcut: async (v) => {
    await api("remove_shortcut", { id: +v });
    render();
    shortcutsForm();
  },
  addRow: () => {
    $("#rows").insertAdjacentHTML("beforeend", startRow(["", "card"]));
    $("#rows .line:last-child input").focus();
  },
  dropRow: (v, el) => el.closest(".line").remove(),
  enterSetup: () => {
    showLanding = false;
    render();
  },
  backToLanding: () => {
    showLanding = true;
    render();
  },
  openAbout: () => {
    viewingAbout = true;
    render();
  },
  closeAbout: () => {
    viewingAbout = false;
    render();
  },
};

async function run(name, v, el) {
  try {
    await actions[name](v, el);
  } catch (e) {
    complain(e);
  }
}

document.addEventListener("click", (e) => {
  // ونفس الضغطة التانية ما توافقش على نافذة لسه فاتحة تحت الماوس
  if (e.detail > 1 && e.target.closest("dialog .primary")) return e.preventDefault();
  const el = e.target.closest("[data-do]");
  if (!el) return;
  // الضغطة التانية من دبل كليك ما تسجلش مصروف تاني
  if (e.detail > 1 && ["spend", "instant", "pay", "paidBefore", "saveNow"].includes(el.dataset.do)) return;
  run(el.dataset.do, el.dataset.v, el);
});

document.addEventListener("input", (e) => {
  if (e.target.id === "amount") {
    updateHint();
    updateSplitHint();
  } else if (e.target.id === "myShare" || e.target.id === "splitPerson") {
    updateSplitHint();
  }
});

document.addEventListener("change", (e) => {
  if (e.target.id === "wallet") actions.wallet(e.target.value);
  if (e.target.name === "type" && e.target.value === "other") {
    const cell = e.target.closest(".type");
    cell.innerHTML = typeInput();
    cell.firstChild.focus();
  }
});

document.addEventListener("keydown", (e) => {
  if (modal.open || !s?.wallets.length || e.repeat) return;
  const cat = page === "home" && e.altKey && orderedCats()[e.code.replace("Digit", "") - 1];
  if (e.code === "F2") run("focus");
  else if (e.ctrlKey && e.code === "KeyH") run("privacy");
  else if (cat) run("spend", cat.id);
  else if (
    e.ctrlKey &&
    e.code === "KeyZ" &&
    undo &&
    !(e.target.matches("input") && e.target.value)
  )
    run("undo");
  else return;
  e.preventDefault();
});

// البرنامج فضل مفتوح ليوم جديد
window.addEventListener("focus", async () => {
  if (!s?.wallets.length || $("#amount")?.value || modal.open) return;
  const now = new Date(),
    today = new Date(now - now.getTimezoneOffset() * 6e4)
      .toISOString()
      .slice(0, 10);
  if (s.today !== today) await api("state").then(render, complain);
});

// Local release tools. Demo data never enters the user's engine.
let demoEngine=null, pendingImport=null;
const mobileLayout=matchMedia("(max-width:850px)");
function mobileBar(){
  return '<div class="phone-bar">'+btn(icon('layout-grid')+'الرئيسية','go',page==='home'?'active':'','home')+
    btn(icon('wallet')+'المحافظ','go',page==='wallets'?'active':'','wallets')+
    '<button class="phone-add" data-do="focus" aria-label="سجل مصروف">+</button>'+btn(icon('history')+'العمليات','go',page==='history'?'active':'','history')+
    btn('•••<span>المزيد</span>','phoneMore')+'</div>';
}
function orderedCats(){
  let ids=[];
  try{ids=JSON.parse(localStorage.getItem('fekka_favs')||'[]')}catch{}
  if(!Array.isArray(ids))ids=[];
  return [...s.cats].sort((a,b)=>Number(ids.includes(b.id))-Number(ids.includes(a.id)));
}
function favs(){
  return s.cats.map(c=>btn((favorite(c.id)?'✓ ':'')+esc(c.name),'pinCat',favorite(c.id)?'soft':'',c.id)).join('');
}
function favorite(id){
  try{return JSON.parse(localStorage.getItem('fekka_favs')||'[]').includes(id)}catch{return false}
}
function backupMessage(){
  let since;
  try{since=Number(localStorage.getItem("fekka_export_time"))}catch{}
  if(!s.pwa)since=view.last_export;
  const ago=since?Math.floor((Date.now()-since)/86400000):null;
  if(ago>=7)return "بقالك "+ago+" يوم من آخر تصدير. خد نسخة جديدة واحفظها خارج الجهاز.";
  return since ? "آخر طلب تصدير من "+Math.floor((Date.now()-since)/86400000)+" يوم. اتأكد إن الملف اتحفظ." : "لسه مفيش تصدير مسجّل على الجهاز. احتفظ بنسخة خارجية.";
}
function txSummary(t){
  const account=[...s.wallets,...s.gone].find(w=>w.id===t.wallet_id);
  const category=(s.all_cats||s.cats).find(c=>c.id===t.cat_id);
  return [esc(t.day),esc(account?.name||''),esc(category?.name||t.kind),money(t.amount),esc(t.note||'')].filter(Boolean).join(" · ");
}
Object.assign(actions,{
  phoneMore:()=>popup('المزيد','<div class="more-grid">'+nav.filter(n=>!['home','wallets','history'].includes(n[0])).map(([id,n,i])=>btn(icon(i)+n,'go','',id)).join('')+'</div>'),
  startDemo:async()=>{
    demoEngine=window.FEKKA_DEMO();
    await api('setup',{wallets:[{name:'كاش',type:'cash',balance:'3200'},{name:'فيزا',type:'card',balance:'15000'}]});
    await api('expense',{id:'demo-expense',cat_id:1,wallet_id:1,amount:'85',note:'غدا'});
    await api('bill',{name:'إنترنت',amount:'450',cat_id:7,every:'month',due:s.today,wallet_id:2});
    render();
  },
  exitDemo:()=>location.reload(),
  addDefaults:(_,el)=>{for(const item of startWallets.slice(1))$('#rows').insertAdjacentHTML('beforeend',startRow(item));el.remove()},
  pinCat:v=>{
    const ids=s.cats.filter(c=>favorite(c.id)).map(c=>c.id);
    if(demoEngine)return toast('التثبيت متاح في حسابك الحقيقي',null);
    localStorage.setItem('fekka_favs',JSON.stringify(ids.includes(+v)?ids.filter(id=>id!==+v):[...ids,+v]));
    $('#favorites').innerHTML=favs()
  },
  inspectChanges:()=>popup('آخر 100 تعديل',(view.edits||[]).map(e=>'<p>'+txSummary(e.before)+'<br>← '+txSummary(e.after)+'</p><hr>').join('')||'مفيش تعديلات من وقت التحديث.'),
  trash:()=>popup('المحذوفات',(view.trash||[]).map((t,i)=>line('',txSummary(t),btn('استرجاع','undelete','soft',i))).join('')||'السلة فاضية'),
  undelete:async i=>{const id=view.trash[i].id;await api('restore_tx',{id});modal.close();render();toast('رجّعنا العملية',null)},
  releaseInfo:()=>popup('فكّة · 7.0','<p>7.0 · مزامنة اختيارية عبر Google Drive وقفل الجهاز من الإعدادات.</p><p>6.7 · حفظ متزامن بين التبويبات على نفس المتصفح، معاينة قبل الاستبدال، سلة محذوفات، سجل تعديل، وتسجيل أسرع على الموبايل.</p><hr><p>6.6 · صفحة التعريف والخصوصية</p><p>6.5 · تحسين أول تشغيل على الموبايل</p>'),
  checkData:async()=>{
    const report=await api('health');
    popup('فحص البيانات',report.issues.map(esc).join('<br>')||'مفيش مشاكل في الفحوصات دي.'+'<br>عدد العمليات النشطة '+report.count+'<br>راجعنا تكرار المعرّفات وربط الحسابات والمبالغ والأرصدة السالبة.');
  },
  confirmImport:async()=>{
    if(!pendingImport||busy)return;
    Drive.stop();
    busy=true;
    try{
      await api('import_json',pendingImport);
      pendingImport=null; viewingAbout=false;wallet=null;undo=null;modal.close();page="home";render();
      toast('اتحمّلت النسخة على الجهاز ده',null)
    }finally{busy=false}
  }
});
async function previewImport(txt){
  const backup=JSON.parse(txt);
  if(backup?.format!=='fekka-backup'||!Array.isArray(backup.data?.tx)||!backup.data.wallets?.length)throw Error('ملف النسخة ناقص أو غير صالح');
  const current=await api('health');
  const count=backup.data.tx.filter(t=>!t.deleted).length;
  pendingImport={backup,expectedRevision:current.revision};
  popup("راجع قبل الاستبدال",line('','العمليات الحالية',current.count)+line('','عمليات الملف',count)+
    '<p>تاريخ النسخة: '+esc(backup.exported_at||'غير محدد')+'</p><p>الملف هيستبدل بيانات الجهاز، مش هيدمجها. لو عندك حسابات هنا هنحتفظ بنسخة محلية الأول.</p><p class="bad" role="alert"></p>'+
    btn('إلغاء','close')+btn('استبدال البيانات','confirmImport','primary'));
}
window.addEventListener("fekka-refresh",async()=>{
  if(!s||demoEngine||DeviceLock.locked()||modal.open||busy||$('#amount')?.value||document.activeElement?.matches('input,textarea,select')&&document.activeElement.id!=='amount')return;
  try{await api("state");render()}catch(e){complain(e)}
});
function centerEntry(){
  if(!mobileLayout.matches||document.activeElement?.id!=='amount')return;
  const top=$('.quick').getBoundingClientRect().top;
  window.scrollBy(0,top-(window.visualViewport?.offsetTop||0)-4);
}
window.addEventListener('focus',()=>{
  if(window.FEKKA_LOCAL&&!demoEngine&&s?.wallets?.length&&!$('#amount')?.value&&!modal.open&&!busy)
    window.dispatchEvent(new Event('fekka-refresh'));
});
document.addEventListener('focusin',e=>{if(e.target.id==='amount')requestAnimationFrame(centerEntry)});
window.visualViewport?.addEventListener('resize',centerEntry);
