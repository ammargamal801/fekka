/* فكّة v5 — محرك محلي أوفلاين مطابق تمامًا لـ core.py + app.py (بالقرش والمللي جرام). */
(function (root) {
  "use strict";

  const VERSION = 6;
  const KEEP_BACKUPS = 15;
  const DB_KEY = "fekka_pwa_v5_db";
  const IDB_NAME = "fekka_pwa_v5";
  const IDB_STORE = "kv";

  const DEFAULT_CATS = [
    { id: 1, name: "أكل", icon: "utensils", color: 0, hidden: 0 },
    { id: 2, name: "مواصلات", icon: "car", color: 1, hidden: 0 },
    { id: 3, name: "خروجات", icon: "clapperboard", color: 2, hidden: 0 },
    { id: 4, name: "اشتراكات", icon: "receipt", color: 3, hidden: 0 },
    { id: 5, name: "تسوّق", icon: "shopping-bag", color: 4, hidden: 0 },
    { id: 6, name: "صحة", icon: "heart-pulse", color: 0, hidden: 0 },
    { id: 7, name: "فواتير", icon: "wifi", color: 1, hidden: 0 },
    { id: 8, name: "كتب", icon: "graduation-cap", color: 2, hidden: 0 },
    { id: 9, name: "أخرى", icon: "ellipsis", color: 3, hidden: 0 },
  ];

  const DEFAULT_SETTINGS = {
    start_day: "1",
    usd_rate: "5000",
    confirm_min: "30000",
    backup_dir: "",
    dark: "0",
  };

  const CAT_ICONS_BY_NAME = Object.fromEntries(DEFAULT_CATS.map((c) => [c.name, [c.icon, c.color]]));

  const KINDS = {
    opening: [[], ["wallet_id", "goal_id"]],
    expense: [["wallet_id", "cat_id"], ["goal_id", "bill_id", "due"]],
    income: [["wallet_id"], []],
    transfer: [["wallet_id", "to_id"], []],
    adjust: [["wallet_id"], []],
    save: [["goal_id"], []],
    debt: [["wallet_id"], ["debt_id"]],
    refund: [["wallet_id", "cat_id", "ref_id"], []],
    paid: [["bill_id", "due"], []], // ميعاد اتدفع بره البرنامج: يتقفل من غير ما يلمس أي رصيد أو مصروف
  };

  const KIND_NAMES = {
    opening: "رصيد افتتاحي",
    expense: "مصروف",
    income: "دخل",
    transfer: "تحويل",
    adjust: "ظبط رصيد",
    save: "تحويش",
    debt: "أمانة / دين",
    refund: "مرتجع",
    paid: "اتدفع من غير خصم",
  };

  const DEBT_KINDS = {
    trust: "أمانة معايا",
    owe: "عليّ لحد",
    owed: "ليّ عند حد",
  };

  const MONTHS = [
    "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
  ];

  const LINKS = ["wallet_id", "to_id", "cat_id", "goal_id", "bill_id", "due", "ref_id", "debt_id"];
  const FIELDS = ["kind", "amount", "day", "note", ...LINKS];

  const clone = (x) => JSON.parse(JSON.stringify(x));
  const fail = (msg) => {
    const e = new Error(msg);
    e.answered = true;
    throw e;
  };

  function emptyDb() {
    return {
      version: VERSION,
      seq: { wallets: 0, cats: 9, goals: 0, bills: 0, shortcuts: 0, stored: 0, debts: 0 },
      wallets: [],
      cats: clone(DEFAULT_CATS),
      goals: [],
      bills: [],
      shortcuts: [],
      stored: [],
      debts: [],
      tx: [],
      settings: { ...DEFAULT_SETTINGS },
    };
  }

  // ---------- قراءة الأرقام والمعادلات (BigInt نسبي مطابق لـ Decimal) ----------
  const normDigits = (s) =>
    String(s ?? "")
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/٫/g, ".")
      .replace(/٬/g, ",");

  function parse(text, places = 2) {
    const s = normDigits(text).trim();
    const re = new RegExp(`^(\\d+|\\d{1,3}(,\\d{3})+)(\\.\\d{1,${places}})?$`);
    if (!re.test(s)) fail("اكتب رقم صحيح");
    const clean = s.replace(/,/g, "");
    const parts = clean.split(".");
    const frac = (parts[1] || "").padEnd(places, "0");
    const n = Number(BigInt(parts[0] + frac));
    if (!Number.isSafeInteger(n) || n > 1e12) fail("الرقم كبير جدًا");
    return n;
  }

  const gcd = (a, b) => {
    a = a < 0n ? -a : a;
    b = b < 0n ? -b : b;
    while (b !== 0n) {
      const t = a % b;
      a = b;
      b = t;
    }
    return a;
  };

  const rat = (n, d = 1n) => {
    if (d === 0n) fail("ما ينفعش القسمة على صفر");
    if (d < 0n) { n = -n; d = -d; }
    const g = gcd(n, d);
    return { n: n / g, d: d / g };
  };

  function parseExpr(text, places = 2) {
    const s = normDigits(text)
      .trim()
      .replace(/×/g, "*")
      .replace(/÷/g, "/")
      .replace(/−/g, "-")
      .replace(/\s+/g, "");
    if (!s) fail("اكتب رقم صحيح");
    if (!/[+\-*/]/.test(s)) return parse(text, places);
    if (!/^[\d.,+\-*/()]+$/.test(s)) fail("اكتب رقم أو عملية حسابية صحيحة");
    const expr = s.replace(/,/g, "");
    let i = 0;
    const peek = () => expr[i];

    const parseAdd = () => {
      let left = parseMul();
      while (peek() === "+" || peek() === "-") {
        const op = expr[i++];
        const right = parseMul();
        left = op === "+"
          ? rat(left.n * right.d + right.n * left.d, left.d * right.d)
          : rat(left.n * right.d - right.n * left.d, left.d * right.d);
      }
      return left;
    };

    const parseMul = () => {
      let left = parseAtom();
      while (peek() === "*" || peek() === "/") {
        const op = expr[i++];
        const right = parseAtom();
        left = op === "*"
          ? rat(left.n * right.n, left.d * right.d)
          : rat(left.n * right.d, left.d * right.n);
      }
      return left;
    };

    const parseAtom = () => {
      if (peek() === "(") {
        i++;
        const v = parseAdd();
        if (expr[i++] !== ")") fail("المعادلة مش مفهومة");
        return v;
      }
      const m = /^\d+(\.\d+)?/.exec(expr.slice(i));
      if (!m) fail("المعادلة مش مفهومة");
      i += m[0].length;
      const [intPart, fracPart = ""] = m[0].split(".");
      return rat(BigInt(intPart + fracPart), 10n ** BigInt(fracPart.length));
    };

    const val = parseAdd();
    if (i !== expr.length) fail("المعادلة مش مفهومة");
    if (val.n < 0n) fail("المبلغ لازم يكون أكبر من صفر");
    const scale = 10n ** BigInt(places);
    const num = val.n * scale;
    const q = num / val.d;
    const rem = num % val.d;
    const rounded = rem * 2n >= val.d ? q + 1n : q;
    const res = Number(rounded);
    if (!Number.isSafeInteger(res) || res > 1e12) fail("الرقم كبير جدًا");
    return res;
  }

  // ---------- التواريخ (UTC لتفادي مشاكل التوقيت الصيفي) ----------
  const pad2 = (n) => String(n).padStart(2, "0");

  function todayLocal() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function checkDay(text) {
    if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) fail("التاريخ غلط");
    const [y, m, d] = text.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
      fail("التاريخ غلط");
    }
    return text;
  }

  const dayToMs = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };

  const msToDay = (ms) => {
    const dt = new Date(ms);
    return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
  };

  const addDays = (iso, n) => msToDay(dayToMs(iso) + n * 86400000);
  const diffDays = (a, b) => Math.round((dayToMs(b) - dayToMs(a)) / 86400000);
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  function monthDay(year, month, day) {
    const y = year + Math.floor((month - 1) / 12);
    const m = (((month - 1) % 12) + 12) % 12 + 1;
    const d = Math.min(day, daysInMonth(y, m));
    return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  function period(db, dayIso) {
    const first = Number(db.settings.start_day || "1");
    const [y, m] = dayIso.split("-").map(Number);
    const startMonth = dayIso >= monthDay(y, m, first) ? m : m - 1;
    const start = monthDay(y, startMonth, first);
    const end = addDays(monthDay(y, startMonth + 1, first), -1);
    return [start, end];
  }

  function periodsUntil(db, dayIso, dueIso) {
    const [a] = period(db, dayIso);
    const [b] = period(db, dueIso);
    const [ay, am] = a.split("-").map(Number);
    const [by, bm] = b.split("-").map(Number);
    return Math.max(1, (by - ay) * 12 + (bm - am));
  }

  function dues(bill, untilIso) {
    const first = bill.due;
    const [fy, fm, fd] = first.split("-").map(Number);
    const limit = bill.ends && bill.ends < untilIso ? bill.ends : untilIso;
    const step = { month: 1, year: 12, once: 0 }[bill.every];
    const out = [];
    let n = 0;
    let cur = first;
    while (cur <= limit) {
      out.push(cur);
      if (!step) break;
      n += step;
      cur = monthDay(fy, fm + n, fd);
    }
    return out;
  }

  // ---------- التخزين ----------
  function idbOpen() {
    if (typeof indexedDB === "undefined") return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  function triggerDownload(filename, content, mime) {
    if (typeof document === "undefined" || typeof Blob === "undefined") return;
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function normalizeDb(raw) {
    const base = emptyDb();
    if (!raw || typeof raw !== "object") return base;
    const d = raw.data && raw.format === "fekka-backup" ? raw.data : raw;
    const settingsObj = Array.isArray(d.settings)
      ? Object.fromEntries(d.settings.map((r) => [r.key, String(r.value)]))
      : (d.settings || {});
    const settings = { ...DEFAULT_SETTINGS, ...settingsObj };
    const wallets = (d.wallets || []).map((w) => ({
      id: Number(w.id),
      name: String(w.name),
      type: String(w.type || ""),
      hidden: Number(w.hidden || 0),
      currency: String(w.currency || "EGP"),
    }));
    const cats = (d.cats && d.cats.length ? d.cats : DEFAULT_CATS).map((c) => {
      const fb = CAT_ICONS_BY_NAME[c.name] || ["coins", 0];
      return {
        id: Number(c.id),
        name: String(c.name),
        icon: c.icon ? String(c.icon) : fb[0],
        color: c.icon ? Number(c.color || 0) : fb[1],
        hidden: Number(c.hidden || 0),
      };
    });
    const goals = (d.goals || []).map((g) => ({
      id: Number(g.id),
      name: String(g.name),
      target: Number(g.target),
      monthly: g.monthly === null || g.monthly === undefined ? null : Number(g.monthly),
      due: g.due || null,
      closed: Number(g.closed || 0),
      paused: Number(g.paused || 0),
    }));
    const bills = (d.bills || []).map((b) => ({
      id: Number(b.id),
      name: String(b.name),
      amount: Number(b.amount),
      cat_id: Number(b.cat_id),
      every: String(b.every),
      due: String(b.due),
      ends: b.ends || null,
      wallet_id: b.wallet_id === null || b.wallet_id === undefined ? null : Number(b.wallet_id),
    }));
    const shortcuts = (d.shortcuts || []).map((q) => ({
      id: Number(q.id),
      name: String(q.name),
      amount: Number(q.amount),
      cat_id: Number(q.cat_id),
      wallet_id: q.wallet_id === null || q.wallet_id === undefined ? null : Number(q.wallet_id),
    }));
    const stored = (d.stored || []).map((g) => ({
      id: Number(g.id),
      name: String(g.name),
      mg: Number(g.mg),
      price: Number(g.price),
      priced_on: String(g.priced_on),
      buy_price: Number(g.buy_price || 0),
    }));
    const debts = (d.debts || []).map((x) => ({
      id: Number(x.id),
      person: String(x.person),
      kind: String(x.kind),
      amount: Number(x.amount),
      paid: Number(x.paid || 0),
      day: String(x.day),
      note: String(x.note || ""),
      closed: Number(x.closed || 0),
    }));
    const tx = (d.tx || []).map((t) => ({
      id: String(t.id),
      kind: String(t.kind),
      amount: Number(t.amount),
      day: String(t.day),
      note: String(t.note || ""),
      wallet_id: t.wallet_id === null || t.wallet_id === undefined ? null : Number(t.wallet_id),
      to_id: t.to_id === null || t.to_id === undefined ? null : Number(t.to_id),
      cat_id: t.cat_id === null || t.cat_id === undefined ? null : Number(t.cat_id),
      goal_id: t.goal_id === null || t.goal_id === undefined ? null : Number(t.goal_id),
      bill_id: t.bill_id === null || t.bill_id === undefined ? null : Number(t.bill_id),
      due: t.due || null,
      ref_id: t.ref_id || null,
      debt_id: t.debt_id === null || t.debt_id === undefined ? null : Number(t.debt_id),
      deleted: Number(t.deleted || 0),
    }));
    const maxId = (arr) => arr.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0);
    return {
      version: VERSION,
      seq: {
        wallets: maxId(wallets),
        cats: maxId(cats),
        goals: maxId(goals),
        bills: maxId(bills),
        shortcuts: maxId(shortcuts),
        stored: maxId(stored),
        debts: maxId(debts),
      },
      wallets, cats, goals, bills, shortcuts, stored, debts, tx, settings, driveAnchor:d.driveAnchor||null,
    };
  }

  // ---------- المحرك الرئيسي ----------
  function createEngine(opts = {}) {
    const getToday = opts.todayFn || todayLocal;
    const persistMode = opts.persist !== false;
    let db = opts.initial ? normalizeDb(opts.initial) : emptyDb();
    let backups = [];
    let idb = null;

    const nextId = (tbl) => {
      if(!db.driveAnchor)return ++db.seq[tbl];
      // Offline additions on the phone must not reuse the desktop row counter.
      let n;
      do {n=1_000_000+crypto.getRandomValues(new Uint32Array(1))[0]} while(db[tbl].some(row=>row.id===n));
      return n;
    };
    const dayNumber = (iso) => Number(iso.replace(/-/g, "")); // التأجيل متخزّن كآخر يوم فيه، عشان يخلص لوحده
    // تأجيل قديم من غير نهاية: ينتهي آخر الشهر ده
    const endOldPauses = () => {
      for (const g of db.goals) if (g.paused === 1) g.paused = dayNumber(period(db, getToday())[1]);
    };
    endOldPauses();
    const hasRow = (tbl, id) => db[tbl].some((x) => x.id === id);

    const getSetting = (k, def = "") =>
      Object.prototype.hasOwnProperty.call(db.settings, k) ? db.settings[k] : def;

    const setSetting = (k, v) => {
      if (k === "usd_rate") {
        if (typeof v !== "string" || !/^\d+$/.test(v) || Number(v) <= 0) {
          fail("سعر الدولار لازم يكون أكبر من صفر");
        }
      } else if (k === "confirm_min") {
        const n = Number(v);
        if (!Number.isInteger(n) || n < -1) fail("قيمة التأكيد غلط");
        v = String(n);
      } else if (k === "backup_dir") {
        v = String(v).trim();
      } else if (k === "commutes") {
        let parsed = v;
        if (typeof v === "string") {
          try { parsed = JSON.parse(v); } catch { fail("بيانات المشاوير غلط"); }
        }
        if (!Array.isArray(parsed)) fail("بيانات المشاوير غلط");
        v = JSON.stringify(parsed);
      } else if (k === "charity_pct") {
        const pct = Number(v);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) fail("نسبة الصدقة من 0 لـ 100");
        v = String(pct);
      } else if (k === "zakat_hawl_start") {
        v = String(v || "").trim();
        if (v) v = checkDay(v);
      } else if (k === "gold_24_price") {
        if (typeof v !== "string" || !/^\d+$/.test(v) || Number(v) < 0) fail("سعر عيار 24 غلط");
      } else if (k === "protected_wallets") {
        let parsed = v;
        if (typeof v === "string") {
          try { parsed = JSON.parse(v); } catch { fail("بيانات المحافظ المحمية غلط"); }
        }
        if (!Array.isArray(parsed) || !parsed.every((x) => Number.isInteger(x) && x > 0)) {
          fail("بيانات المحافظ المحمية غلط");
        }
        v = JSON.stringify([...new Set(parsed)]);
      } else if (k === "savings_wallet_id") {
        const raw = String(v || "").trim();
        if (raw && (!/^\d+$/.test(raw) || Number(raw) <= 0)) fail("حساب التحويش غلط");
        v = raw;
      } else if (k !== "dark" && k !== "start_day" && k !== "gold_goal") {
        fail("إعداد مش معروف");
      }
      db.settings[k] = String(v);
    };

    function balances() {
      const out = {};
      for (const w of db.wallets) out[w.id] = 0;
      for (const t of db.tx) {
        if (t.deleted || t.wallet_id === null) continue;
        out[t.wallet_id] += (t.kind === "expense" || t.kind === "transfer") ? -t.amount : t.amount;
        if (t.to_id !== null) out[t.to_id] += t.amount;
      }
      return out;
    }

    function stored() {
      return [...db.stored].sort((a, b) => a.id - b.id).map((r) => {
        const value = Math.floor((r.mg * r.price + 500) / 1000);
        const cost = r.buy_price ? Math.floor((r.mg * r.buy_price + 500) / 1000) : 0;
        return { ...r, value, cost, profit: r.buy_price ? value - cost : null };
      });
    }

    function goals(dayIso, closed = false) {
      const [start, end] = period(db, dayIso);
      const linked = db.settings.gold_goal ? Number(db.settings.gold_goal) : null;
      const goldTotal = stored().reduce((a, x) => a + x.value, 0);
      return [...db.goals]
        .filter((g) => !g.closed || closed)
        .sort((a, b) => a.id - b.id)
        .map((g) => {
          let saved = 0, spent = 0, month = 0;
          for (const t of db.tx) {
            if (t.deleted || t.goal_id !== g.id) continue;
            if (t.kind === "expense") spent += t.amount;
            else {
              saved += t.amount;
              if (t.kind === "save" && t.day >= start && t.day <= end) month += t.amount;
            }
          }
          saved -= spent;
          month = Math.max(0, month);
          let left = Math.max(0, g.target - saved - spent);
          const has_gold = linked !== null && linked === g.id;
          const gold = has_gold ? Math.min(left, goldTotal) : 0;
          left -= gold;
          let plan = g.monthly;
          let months_left = null;
          if (g.due) {
            months_left = periodsUntil(db, dayIso, g.due);
            plan = Math.ceil((left + month) / (months_left * 100)) * 100;
          }
          const paused = g.paused >= dayNumber(dayIso) ? 1 : 0;
          const need = paused ? 0 : Math.min(left, Math.max(0, plan - month));
          return { ...g, saved, spent, left, plan, gold, has_gold, months_left, month, paused, need };
        });
    }

    const debtSign = (kind) => (kind === "owed" ? -1 : 1);

    // المدفوع محسوب من الحركات المربوطة. paid المتخزّن للسداد اللي من غير حساب بس.
    function debtRows() {
      return db.debts.map((d) => {
        const sign = debtSign(d.kind), mine = db.tx.filter((t) => t.debt_id === d.id);
        const settled = mine
          .filter((t) => !t.deleted && t.amount * sign < 0)
          .reduce((a, t) => a + Math.abs(t.amount), 0);
        const left = d.amount - d.paid - settled;
        return {
          ...d, paid: d.paid + settled, left, closed: d.closed || left === 0 ? 1 : 0,
          linked: mine.length > 0, settled, gone: mine.some((t) => t.deleted && t.amount * sign > 0),
        };
      });
    }

    function debts(closed = false) {
      return debtRows()
        .filter((d) => !d.gone && (closed || !d.closed))
        .sort((a, b) => a.closed - b.closed || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.id - b.id));
    }

    function debtBy(id) {
      const d = debts(true).find((x) => x.id === id);
      if (!d) fail("السجل مش موجود");
      return d;
    }

    function paidSet() {
      const s = new Set();
      for (const t of db.tx) {
        if (!t.deleted && t.bill_id !== null) s.add(`${t.bill_id}|${t.due}`);
      }
      return s;
    }

    function bills(dayIso) {
      const paid = paidSet();
      const until = addDays(dayIso, 400);
      const out = [];
      for (const b of [...db.bills].sort((a, b) => a.id - b.id)) {
        const next = dues(b, until).find((d) => !paid.has(`${b.id}|${d}`));
        if (next) out.push({ ...b, next });
      }
      return out;
    }

    function billsCountdown(dayIso) {
      const due_7 = unpaid(addDays(dayIso, 7)).reduce((a, b) => a + b.amount, 0);
      const due_30 = unpaid(addDays(dayIso, 30)).reduce((a, b) => a + b.amount, 0);
      const items = bills(dayIso).map((b) => ({
        ...b,
        days_to_next: diffDays(dayIso, b.next),
        days_to_end: b.ends ? diffDays(dayIso, b.ends) : null,
      }));
      items.sort((a, b) => a.days_to_next - b.days_to_next || a.id - b.id);
      return { due_7, due_30, items };
    }

    function unpaid(untilIso) {
      const paid = paidSet();
      const out = [];
      for (const b of db.bills) {
        for (const d of dues(b, untilIso)) {
          if (!paid.has(`${b.id}|${d}`)) out.push({ ...b, bill_id: b.id, due: d });
        }
      }
      return out.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.id - b.id));
    }

    function nextMonthBills(dayIso) {
      const [, end] = period(db, dayIso);
      const nextStart = addDays(end, 1);
      const [, nextEnd] = period(db, nextStart);
      const paid = paidSet();
      const items = [];
      for (const b of db.bills) {
        for (const d of dues(b, nextEnd)) {
          if (d >= nextStart && d <= nextEnd && !paid.has(`${b.id}|${d}`)) {
            items.push({ ...b, bill_id: b.id, due: d });
          }
        }
      }
      items.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.id - b.id));
      return {
        start: nextStart,
        end: nextEnd,
        items,
        total: items.reduce((a, x) => a + x.amount, 0),
        count: items.length,
      };
    }

    function setAside(dayIso) {
      const money = balances();
      const locked = protectedIds();
      const star = String(getSetting("savings_wallet_id", ""));
      const goalsSaved = goals(dayIso).reduce((a, g) => a + g.saved, 0);
      // حساب التحويش الافتراضي (لو مش نوعه ادخار) بيتجمّد منه المتحوّش بس، والباقي فيه للصرف
      const frozen = db.wallets
        .filter((w) => w.type === "savings" || locked.includes(w.id))
        .reduce((a, w) => a + (w.type !== "savings" && String(w.id) === star ? Math.min(money[w.id], goalsSaved) : money[w.id]), 0);
      return Math.max(frozen, goalsSaved);
    }

    function report(dayIso, untilIso = null) {
      const [start, end] = period(db, dayIso);
      const upper = untilIso && untilIso < end ? untilIso : end;
      const inSpan = (t) => !t.deleted && t.day >= start && t.day <= upper;
      // المرتجع بيتخصم من المصروف الأصلي نفسه، في شهره ونوعه
      const back = {};
      for (const t of db.tx) if (!t.deleted && t.kind === "refund") back[t.ref_id] = (back[t.ref_id] || 0) + t.amount;
      const expByCat = {};
      let refundsTotal = 0, fromGoals = 0, adjustSum = 0, incomeSum = 0;

      for (const t of db.tx) {
        if (!inSpan(t)) continue;
        if (t.kind === "expense" && t.goal_id === null) {
          const net = t.amount - (back[t.id] || 0);
          if (!expByCat[t.cat_id]) expByCat[t.cat_id] = { total: 0, count: 0 };
          expByCat[t.cat_id].total += net;
          expByCat[t.cat_id].count += 1;
          refundsTotal += t.amount - net;
        } else if (t.kind === "expense" && t.goal_id !== null) {
          fromGoals += t.amount;
        } else if (t.kind === "adjust") {
          adjustSum += t.amount;
        } else if (t.kind === "income") {
          incomeSum += t.amount;
        }
      }

      const cats = Object.entries(expByCat)
        .map(([cid, info]) => {
          const cat = db.cats.find((c) => c.id === Number(cid));
          const net = info.total;
          return {
            id: Number(cid),
            name: cat ? cat.name : "",
            total: net,
            count: info.count,
            average: Math.floor(net / info.count),
          };
        })
        .sort((a, b) => b.total - a.total || a.id - b.id);

      return {
        cats,
        total: cats.reduce((a, c) => a + c.total, 0),
        refunds: refundsTotal,
        from_goals: fromGoals,
        unknown: adjustSum === 0 ? 0 : -adjustSum,
        income: incomeSum,
      };
    }

    function compare(dayIso, todayIso) {
      const [start, end] = period(db, dayIso);
      const before = addDays(start, -1);
      const running = start <= todayIso && todayIso < end;
      const [bStart] = period(db, before);
      const until = running ? addDays(bStart, diffDays(start, todayIso)) : null;
      return {
        start,
        end,
        running,
        previous: before,
        next: end < todayIso ? addDays(end, 1) : null,
        now: report(dayIso),
        before: report(before, until),
      };
    }

    function trend(dayIso, months = 6) {
      const out = [];
      let cur = dayIso;
      for (let k = 0; k < months; k++) {
        const [start, end] = period(db, cur);
        const r = report(cur);
        const m = Number(start.split("-")[1]);
        out.push({ start, end, label: MONTHS[m - 1], expense: r.total, income: r.income, from_goals: r.from_goals });
        cur = addDays(start, -1);
      }
      return out.reverse();
    }

    function monthlyReview(dayIso) {
      const [start, end] = period(db, dayIso);
      const r = report(dayIso);
      let savedMonth = 0, debtsRecovered = 0;
      for (const t of db.tx) {
        if (t.deleted || t.day < start || t.day > end) continue;
        if (t.kind === "save") savedMonth += t.amount;
        if (t.kind === "debt" && t.amount > 0 && t.note.startsWith("سداد:")) debtsRecovered += t.amount;
      }
      const activeBills = bills(dayIso);
      const monthlyBillsTotal = activeBills
        .filter((b) => b.every === "month")
        .reduce((a, b) => a + b.amount, 0);
      const savingsRate = r.income > 0 ? Math.round((savedMonth * 100) / r.income) : null;
      return {
        top_cats: r.cats.slice(0, 3),
        saved_month: savedMonth,
        debts_recovered: debtsRecovered,
        refunds: r.refunds,
        active_bills_count: activeBills.length,
        monthly_bills_total: monthlyBillsTotal,
        savings_rate: savingsRate,
      };
    }

    function summary(dayIso) {
      const [start, end] = period(db, dayIso);
      const money = balances();
      const openDebts = debts(false);
      const held = openDebts.filter((d) => d.kind === "trust").reduce((a, d) => a + d.left, 0);
      const owe = openDebts.filter((d) => d.kind === "owe").reduce((a, d) => a + d.left, 0);
      const owed = openDebts.filter((d) => d.kind === "owed").reduce((a, d) => a + d.left, 0);
      const walletsSum = Object.values(money).reduce((a, v) => a + v, 0);
      const saved = setAside(dayIso);
      const billsSum = unpaid(end).reduce((a, b) => a + b.amount, 0);
      const need = goals(dayIso).reduce((a, g) => a + g.need, 0);
      const storedSum = stored().reduce((a, x) => a + x.value, 0);
      const free_before_goals = walletsSum - saved - held - billsSum;
      const free = free_before_goals - need;
      const days_total = diffDays(start, end) + 1;
      const days_passed = Math.max(1, Math.min(days_total, diffDays(start, dayIso) + 1));
      const days_left = diffDays(dayIso, end) + 1;
      const spent_month = report(dayIso).total;
      // الالتزامات المدفوعة بره المعدل: بتتدفع مرة، ومخصومة لوحدها في «التزامات متبقية»
      const billTx = new Set(db.tx
        .filter((t) => !t.deleted && t.kind === "expense" && t.bill_id !== null && t.day >= start && t.day <= end)
        .map((t) => t.id));
      const bills_paid = db.tx.reduce((a, t) => a + (t.deleted ? 0
        : billTx.has(t.id) ? t.amount : t.kind === "refund" && billTx.has(t.ref_id) ? -t.amount : 0), 0);
      const daily_avg = Math.floor(Math.max(0, spent_month - bills_paid) / days_passed);
      const projected_spend = daily_avg * Math.max(0, days_left - 1);
      return {
        wallets: walletsSum,
        saved,
        held,
        owe,
        owed,
        bills: billsSum,
        need,
        stored: storedSum,
        free_before_goals,
        free,
        all: walletsSum + storedSum,
        start,
        end,
        days_total,
        days_passed,
        days_left,
        per_day: Math.floor(Math.max(0, free) / days_left),
        per_day_before_goals: Math.floor(Math.max(0, free_before_goals) / days_left),
        spent_month,
        daily_avg,
        net_worth: walletsSum + storedSum + owed - owe - held,
        projected_spend,
        projected_end_balance: walletsSum - billsSum - projected_spend,
        projected_end_free: free_before_goals - projected_spend,
      };
    }

    const plain = (text) =>
      String(text)
        .toLowerCase()
        .replace(/[\u064b-\u0652\u0640]/g, "")
        .replace(/[أإآ]/g, "ا")
        .replace(/ة/g, "ه")
        .replace(/ى/g, "ي")
        .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
        .replace(/٫/g, ".");

    function isAmountWord(word, amount) {
      try {
        return parse(word) === Math.abs(amount);
      } catch {
        return false;
      }
    }

    function history(query = "", limit = 100, kind = "", walletId = null, catId = null, month = "") {
      const refundedMap = {};
      for (const t of db.tx) {
        if (!t.deleted && t.kind === "refund" && t.ref_id) {
          refundedMap[t.ref_id] = (refundedMap[t.ref_id] || 0) + t.amount;
        }
      }
      const words = plain(query).split(/\s+/).filter(Boolean);
      const wMap = Object.fromEntries(db.wallets.map((w) => [w.id, w.name]));
      const cMap = Object.fromEntries(db.cats.map((c) => [c.id, c.name]));
      const gMap = Object.fromEntries(db.goals.map((g) => [g.id, g.name]));
      const bMap = Object.fromEntries(db.bills.map((b) => [b.id, b.name]));

      const active = db.tx
        .map((t, idx) => ({ t, idx }))
        .filter(({ t }) => !t.deleted)
        .sort((a, b) => (a.t.day > b.t.day ? -1 : a.t.day < b.t.day ? 1 : b.idx - a.idx));

      const found = [];
      for (const { t } of active) {
        if (kind && t.kind !== kind) continue;
        if (walletId !== null && t.wallet_id !== walletId && t.to_id !== walletId) continue;
        if (catId !== null && t.cat_id !== catId) continue;
        if (month && !t.day.startsWith(month)) continue;
        const r = {
          ...t,
          label: KIND_NAMES[t.kind],
          wallet: t.wallet_id ? wMap[t.wallet_id] || null : null,
          to_wallet: t.to_id ? wMap[t.to_id] || null : null,
          cat: t.cat_id ? cMap[t.cat_id] || null : null,
          goal: t.goal_id ? gMap[t.goal_id] || null : null,
          bill: t.bill_id ? bMap[t.bill_id] || null : null,
          refunded: refundedMap[t.id] || 0,
        };
        const [y, m, d] = r.day.split("-").map(Number);
        const names = plain([r.label, r.wallet, r.to_wallet, r.cat, r.goal, r.bill, r.note].filter(Boolean).join(" "));
        const dates = plain(`${r.day} ${d}/${m}/${y} ${MONTHS[m - 1]}`);
        const match = words.every((w) =>
          names.includes(w) ||
          (/^\d/.test(w) && !w.includes("/") && !w.includes("-") ? isAmountWord(w, r.amount) : dates.includes(w))
        );
        if (match) found.push(r);
      }
      const grossExp = found.filter((r) => r.kind === "expense").reduce((a, r) => a + r.amount, 0);
      const totRef = found.filter((r) => r.kind === "refund").reduce((a, r) => a + r.amount, 0);
      const totInc = found.filter((r) => r.kind === "income").reduce((a, r) => a + r.amount, 0);
      return {
        rows: limit === null ? found : found.slice(0, limit),
        count: found.length,
        total_expense: Math.max(0, grossExp - totRef),
        total_refunds: totRef,
        total_income: totInc,
      };
    }

    // ---------- التحقق والحفظ ----------
    function validateTx(t, txId = null) {
      if (!KINDS[t.kind]) fail("نوع العملية غلط");
      const [need, extra] = KINDS[t.kind];
      const have = LINKS.filter((k) => t[k] !== null && t[k] !== undefined);
      if (!need.every((k) => have.includes(k))) fail("بيانات العملية ناقصة أو زيادة");
      if (have.some((k) => !need.includes(k) && !extra.includes(k))) fail("بيانات العملية ناقصة أو زيادة");
      if (t.kind === "opening" && have.length !== 1) fail("الرصيد الافتتاحي لحساب واحد أو هدف واحد");
      if (!Number.isInteger(t.amount) || t.amount === 0 || (t.amount < 0 && !["adjust", "save", "debt"].includes(t.kind))) {
        if (t.amount === 0) fail("المبلغ لازم يكون أكبر من صفر — لو عايز تصفرها امسح العملية");
        fail("المبلغ لازم يكون أكبر من صفر");
      }
      if (t.to_id !== null && t.to_id === t.wallet_id) fail("اختار حسابين مختلفين");
      t.day = checkDay(t.day);
      if (t.day > getToday()) fail("التاريخ لسه ما جاش");
      if ((t.wallet_id !== null && !hasRow("wallets", t.wallet_id)) ||
          (t.to_id !== null && !hasRow("wallets", t.to_id)) ||
          (t.cat_id !== null && !hasRow("cats", t.cat_id)) ||
          (t.goal_id !== null && !hasRow("goals", t.goal_id))) {
        fail("الحساب أو النوع أو الهدف مش موجود");
      }
      if ((t.bill_id !== null) !== (t.due !== null) || (t.bill_id !== null && t.goal_id !== null)) {
        fail("ربط الالتزام غلط");
      }
      if (t.bill_id !== null) {
        const b = db.bills.find((x) => x.id === t.bill_id);
        if (!b || !dues(b, checkDay(t.due)).includes(t.due)) fail("الالتزام أو ميعاده مش موجود");
        if (db.tx.some((x) => !x.deleted && x.bill_id === t.bill_id && x.due === t.due && x.id !== txId)) {
          fail("الالتزام ده مدفوع قبل كده");
        }
      }
      if (t.kind === "refund") {
        const orig = db.tx.find((x) => x.id === t.ref_id && !x.deleted);
        if (!orig || orig.kind !== "expense" || orig.goal_id !== null) {
          fail("المصروف الأصلي مش موجود أو ما ينفعش يتعمله مرتجع");
        }
        if (t.cat_id !== orig.cat_id) fail("فئة المرتجع لازم تطابق فئة المصروف الأصلي");
        if (t.day < orig.day) fail("تاريخ المرتجع ما ينفعش يكون قبل المصروف الأصلي");
        const already = db.tx
          .filter((x) => !x.deleted && x.kind === "refund" && x.ref_id === t.ref_id && x.id !== txId)
          .reduce((a, x) => a + x.amount, 0);
        if (t.amount > orig.amount - already) fail("مبلغ المرتجع أكبر من المتبقي في المصروف الأصلي");
      } else if (txId && t.kind === "expense") {
        const backs = db.tx.filter((x) => !x.deleted && x.kind === "refund" && x.ref_id === txId);
        if (backs.length && t.amount < backs.reduce((a, x) => a + x.amount, 0)) fail("فيه مرتجع مسجّل أكبر من المبلغ الجديد");
        if (backs.some((x) => x.day < t.day)) fail("فيه مرتجع بتاريخ قبل التاريخ الجديد");
      }
    }

    function atomic(fn) {
      const snap = clone(db);
      try {
        const out = fn();
        if (goals(getToday(), true).some((g) => g.saved < 0)) fail("المتحوّش في الهدف مش مكفّي");
        for (const d of debtRows()) {
          if (d.gone && d.settled) fail("فيه سداد مربوط بالدين ده. امسح السداد الأول، أو رجّع الدين الأول");
          if (d.left < 0) fail("المبلغ أقل من اللي اتسدّد");
        }
        return out;
      } catch (e) {
        db = snap;
        throw e;
      }
    }

    function getTx(id) {
      const r = db.tx.find((t) => t.id === id);
      if (!r) fail("العملية مش موجودة");
      return r;
    }

    function recordTx(txId, kind, amount, day, note = "", links = {}) {
      if (typeof txId !== "string" || !txId) fail("رقم العملية ناقص");
      const base = Object.fromEntries(LINKS.map((k) => [k, null]));
      const t = { ...base, ...links, id: txId, kind, amount, day, note: String(note || "").trim(), deleted: 0 };
      validateTx(t, txId);
      const old = db.tx.find((x) => x.id === txId);
      if (old) {
        if (FIELDS.some((k) => old[k] !== t[k])) fail("نفس رقم العملية ببيانات مختلفة");
        return false;
      }
      atomic(() => db.tx.push(t));
      return true;
    }

    function saveWallet(name, type, walletId = null, amount = 0, day = null, currency = "EGP") {
      name = String(name || "").trim();
      type = String(type || "").trim();
      currency = String(currency || "EGP").toUpperCase();
      if (!name || !type) fail("اكتب اسم الحساب ونوعه");
      if (currency !== "EGP" && currency !== "USD") fail("العملة مش مدعومة");
      if (db.wallets.some((w) => w.name === name && w.id !== walletId)) fail(`اسم «${name}» متكرر`);
      if (walletId !== null && walletId !== undefined) {
        const w = db.wallets.find((x) => x.id === walletId);
        if (!w) fail("الحساب مش موجود");
        w.name = name;
        w.type = type;
        w.currency = currency;
        return;
      }
      const id = nextId("wallets");
      db.wallets.push({ id, name, type, hidden: 0, currency });
      if (amount) {
        db.tx.push({
          id: `opening-${id}`, kind: "opening", amount, day, note: "",
          wallet_id: id, to_id: null, cat_id: null, goal_id: null, bill_id: null, due: null, ref_id: null, deleted: 0,
        });
      }
    }

    function setDeleted(txId, deleted) {
      const old = getTx(txId);
      if (deleted) {
        if (db.tx.some((t) => !t.deleted && t.kind === "refund" && t.ref_id === txId)) {
          fail("امسح المرتجع المرتبط بالمصروف ده الأول");
        }
      } else if (old.kind === "refund") {
        validateTx({ ...old }, txId);
      }
      atomic(() => { old.deleted = deleted ? 1 : 0; });
    }

    function suggestBill(txId) {
      const t = getTx(txId);
      if (t.deleted || t.kind !== "expense" || t.bill_id || t.goal_id) return null;
      const [, end] = period(db, t.day);
      const near = unpaid(end).filter((b) => Math.abs(b.amount - t.amount) * 10 <= b.amount);
      near.sort((a, b) => Math.abs(a.amount - t.amount) - Math.abs(b.amount - t.amount) || (a.due < b.due ? -1 : 1));
      return near[0] || null;
    }

    function takeSnapshot(beforeRestore = false) {
      if (!db.wallets.length) return;
      const now = new Date();
      const iso = `${getToday()}T${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
      const name = beforeRestore
        ? `fekka-before-restore-${getToday()}-${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}-${backups.length}-${Date.now()}.json`
        : `fekka-${getToday()}.json`;
      const count = db.tx.filter((t) => !t.deleted).length;
      const payload = clone(db);
      const idx = backups.findIndex((b) => b.name === name);
      const entry = { name, time: iso, count, before_restore: beforeRestore, data: payload };
      if (idx >= 0) backups[idx] = entry;
      else backups.unshift(entry);
      backups.sort((a, b) => (a.time < b.time ? 1 : -1));
      if (backups.length > KEEP_BACKUPS) backups = backups.slice(0, KEEP_BACKUPS);
    }

    function protectedIds() {
      try {
        const arr = JSON.parse(getSetting("protected_wallets", "[]"));
        return Array.isArray(arr) ? arr.filter((x) => Number.isInteger(x) && x > 0) : [];
      } catch {
        return [];
      }
    }

    function savingsWalletId() {
      const raw = String(getSetting("savings_wallet_id", "")).trim();
      if (!raw || !/^\d+$/.test(raw)) return null;
      const wid = Number(raw);
      const w = db.wallets.find((x) => x.id === wid);
      // حساب اتشال من الشاشات ما ينفعش يستقبل تحويش. لو رجع، بيرجع افتراضي لوحده
      return w && (!w.hidden || balances()[wid]) ? wid : null;
    }

    function buildState() {
      const today = getToday();
      const money = balances();
      const s = summary(today);
      const [, end] = period(db, today);
      const pIds = protectedIds();
      const savId = savingsWalletId();
      const skipIds = new Set(pIds);
      const visibleIds = new Set(
        db.wallets.filter((w) => !w.hidden && w.type !== "savings" && !skipIds.has(w.id)).map((w) => w.id)
      );
      let lastWallet = null;
      for (let i = db.tx.length - 1; i >= 0; i--) {
        const t = db.tx[i];
        if (!t.deleted && t.kind === "expense" && visibleIds.has(t.wallet_id)) {
          lastWallet = t.wallet_id;
          break;
        }
      }
      const bMap = Object.fromEntries(db.bills.map((b) => [b.id, b.name]));
      const paid = db.tx
        .filter((t) => !t.deleted && t.bill_id !== null && ((t.day >= s.start && t.day <= s.end) || (t.due >= s.start && t.due <= s.end)))
        .sort((a, b) => (a.day > b.day ? -1 : 1))
        .map((t) => ({ id: t.id, amount: t.amount, day: t.day, due: t.due, wallet_id: t.wallet_id, name: bMap[t.bill_id] || "" }));
      const todaySpent = db.tx
        .filter((t) => !t.deleted && t.kind === "expense" && t.day === today)
        .reduce((a, t) => a + t.amount, 0);
      const until = addDays(today, 7) > end ? addDays(today, 7) : end;
      return {
        today,
        summary: s,
        wallets: db.wallets.filter((w) => money[w.id] || !w.hidden).map((w) => ({ ...w, balance: money[w.id] })),
        gone: db.wallets.filter((w) => w.hidden && !money[w.id]).map((w) => ({ id: w.id, name: w.name })),
        protected_wallets: pIds,
        savings_wallet_id: savId,
        start_day: Number(getSetting("start_day", "1")),
        usd_rate: Number(getSetting("usd_rate", "5000")),
        confirm_min: Number(getSetting("confirm_min", "30000")),
        backup_dir: "",
        onedrive_suggestion: "",
        cats: db.cats.filter((c) => !c.hidden).sort((a, b) => a.id - b.id),
        all_cats: [...db.cats].sort((a, b) => a.id - b.id),
        shortcuts: [...db.shortcuts].sort((a, b) => a.id - b.id),
        unpaid: unpaid(until),
        paid,
        bills: bills(today),
        goals: goals(today),
        stored: stored(),
        countdown: billsCountdown(today),
        commutes: (() => {
          try { return JSON.parse(getSetting("commutes", "[]")); } catch { return []; }
        })(),
        charity_pct: Number(getSetting("charity_pct", "0")) || 0,
        zakat_hawl_start: getSetting("zakat_hawl_start", ""),
        gold_24_price: Number(getSetting("gold_24_price", "0")) || 0,
        next_month: nextMonthBills(today),
        debts: debts(false),
        closed_debts: debts(true).filter((d) => d.closed),
        recent: history("", 5).rows,
        month_cats: report(today).cats,
        today_spent: todaySpent,
        last_wallet: lastWallet,
        planned: db.bills.length > 0 || db.goals.length > 0,
        dark: getSetting("dark", "0") === "1",
        pwa: true,
      };
    }

    function buildView(v = {}) {
      if (v.page === "history") {
        const kind = v.kind || "";
        const wid = v.wallet_id ? Number(v.wallet_id) : null;
        const cid = v.cat_id ? Number(v.cat_id) : null;
        const month = v.month || "";
        return {trash:db.tx.filter(t=>t.deleted).reverse(), edits:JSON.parse(db.settings.edit_log||"[]"), ...history(v.query || "", v.limit || 100, kind, wid, cid, month), query: v.query || "", kind, wallet_id: wid, cat_id: cid, month };
      }
      if (v.page === "report") {
        const day = v.day ? checkDay(v.day) : getToday();
        return { ...compare(day, getToday()), trend: trend(day, 6), review: monthlyReview(day) };
      }
      if (v.page === "settings") {
        return {
          backups: backups.map((b) => ({ name: b.name, time: b.time, count: b.count, before_restore: b.before_restore })),
          folder: "متصفح الجهاز (IndexedDB)",
        };
      }
      return undefined;
    }

    const ACTIONS = {
      sync_read: () => ({
        data:Object.fromEntries(["wallets","cats","bills","goals","tx","debts","stored","shortcuts","settings"].map(k=>
          [k,k==="settings"?Object.entries(db.settings).map(([key,value])=>({key,value:String(value)})):clone(db[k])])),
        anchor:db.driveAnchor||null
      }),
      sync_check: v => {
        const incoming=normalizeDb(v.data);
        if(!incoming.wallets.length)fail("مفيش حسابات في النسخة دي");
        atomic(()=>{
          db=incoming;
          for(const table of [db.wallets,db.cats])if(new Set(table.map(x=>x.name)).size!==table.length)fail("في اسم حساب أو نوع متكرر على الجهازين");
          for(const t of db.tx)if(!t.deleted)validateTx(t,t.id);
          buildState();
        });
      },
      sync_apply: v=>{
        if(db.driveAnchor&&db.driveAnchor.account!==v.anchor.account)fail("الجهاز مرتبط بإيميل تاني");
        if(v.data){
          takeSnapshot(true);
          ACTIONS.sync_check(v);
        }
        db.driveAnchor=v.anchor;
      },
      state: () => ({}),
      health: () => {
        const rows=db.tx.filter(t=>!t.deleted), ids=new Set(db.wallets.map(w=>w.id)), issues=[];
        if(new Set(db.tx.map(t=>t.id)).size!==db.tx.length)issues.push("معرّفات مكررة");
        if(rows.some(t=>!Number.isSafeInteger(t.amount)||[t.wallet_id,t.to_id].some(id=>id!=null&&!ids.has(id))))issues.push("مبلغ أو حساب غير سليم");
        if(Object.values(balances()).some(n=>n<0))issues.push("راجع الأرصدة السالبة");
        return {count:rows.length,issues};
      },
      setup: (v) => {
        if (!v.wallets || !v.wallets.length) fail("ضيف حساب واحد على الأقل");
        if (db.wallets.length) fail("الحسابات متسجلة قبل كده");
        const day = getToday();
        atomic(() => {
          for (const w of v.wallets) saveWallet(w.name, w.type, null, parse(w.balance || "0"), day, w.currency || "EGP");
        });
      },
      wallet: (v) => {
        atomic(() => saveWallet(v.name, v.type, v.id ?? null, parse(v.balance || "0"), getToday(), v.currency || "EGP"));
        if ("protected" in v || "default_savings" in v) {
          let wid = v.id ?? null;
          if (wid === null) {
            const w = db.wallets.find((x) => x.name === String(v.name || "").trim());
            wid = w ? w.id : null;
          }
          if (wid !== null) {
            let prot = protectedIds();
            const wantSav = "default_savings" in v ? Boolean(v.default_savings) : null;
            const wantProt = "protected" in v ? Boolean(v.protected) : null;
            if (wantSav === true) {
              setSetting("savings_wallet_id", String(wid));
              if (!prot.includes(wid)) prot.push(wid);
            } else if (wantSav === false && savingsWalletId() === wid) {
              setSetting("savings_wallet_id", "");
            }
            if (wantProt === true && !prot.includes(wid)) prot.push(wid);
            else if (wantProt === false && !wantSav) prot = prot.filter((x) => x !== wid);
            setSetting("protected_wallets", prot);
          }
        }
      },
      wallet_protection: (v) => {
        let prot = protectedIds();
        let changed = false;
        if ("savings_wallet_id" in v) {
          const raw = v.savings_wallet_id;
          const sid = (raw !== null && raw !== undefined && raw !== "" && raw !== 0 && raw !== "0") ? Number(raw) : null;
          if (sid !== null && !hasRow("wallets", sid)) fail("الحساب مش موجود");
          setSetting("savings_wallet_id", sid ? String(sid) : "");
          if (sid !== null && v.protect_savings && !prot.includes(sid)) {
            prot.push(sid);
            changed = true;
          }
        }
        if ("wallet_id" in v && "protected" in v) {
          const wid = Number(v.wallet_id);
          if (!hasRow("wallets", wid)) fail("الحساب مش موجود");
          if (v.protected && !prot.includes(wid)) {
            prot.push(wid);
            changed = true;
          } else if (!v.protected && prot.includes(wid)) {
            prot = prot.filter((x) => x !== wid);
            changed = true;
          }
        }
        if (changed) setSetting("protected_wallets", prot);
      },
      hide_wallet: (v) => {
        const w = db.wallets.find((x) => x.id === v.id);
        if (!w) fail("الحساب مش موجود");
        if (v.hidden && balances()[v.id]) fail("لازم رصيده يبقى صفر الأول");
        if (v.hidden && db.wallets.filter((x) => !x.hidden).length < 2) fail("لازم يفضل حساب واحد على الأقل");
        w.hidden = v.hidden ? 1 : 0;
      },
      check: (v) => {
        const amount = parseExpr(String(v.amount || "").trim() || "0");
        if (!amount) fail("اكتب المبلغ الأول");
        const out = { amount };
        if (v.my_share !== undefined) {
          const share = parseExpr(String(v.my_share || "").trim() || "0");
          if (!(share > 0 && share < amount)) fail("نصيبك لازم يكون أكبر من صفر وأقل من الإجمالي");
          out.my_share = share;
        }
        return out;
      },
      expense: (v) => {
        const amount = parseExpr(v.amount);
        recordTx(v.id, "expense", amount, v.day || getToday(), v.note || "", { wallet_id: v.wallet_id, cat_id: v.cat_id });
        return { amount, suggest: suggestBill(v.id) };
      },
      split: (v) => {
        const total = parseExpr(v.amount);
        const myShare = parseExpr(v.my_share);
        const person = String(v.person || "").trim();
        const note = String(v.note || "").trim();
        const day = checkDay(v.day || getToday());
        if (!person) fail("اكتب اسم الشخص أو الشلة");
        if (!v.id || !v.debt_tx_id || v.id === v.debt_tx_id) fail("رقم العملية ناقص");
        if (!(total > 0) || !(myShare > 0 && myShare < total)) fail("نصيبك لازم يكون أكبر من صفر وأقل من الإجمالي");
        if (day > getToday()) fail("التاريخ لسه ما جاش");
        if (!hasRow("wallets", v.wallet_id)) fail("الحساب مش موجود");
        if (!hasRow("cats", v.cat_id)) fail("الفئة مش موجودة");
        if (db.tx.some((t) => t.id === v.id)) {
          const old = getTx(v.debt_tx_id);
          return { exp_id: v.id, debt_tx_id: v.debt_tx_id, debt_id: old.debt_id, my_share: getTx(v.id).amount, owed: -old.amount };
        }
        const owed = total - myShare;
        return atomic(() => {
          db.tx.push({ id: v.id, kind: "expense", amount: myShare, day, note: note || `قسمة مع ${person}`, wallet_id: v.wallet_id, to_id: null, cat_id: v.cat_id, goal_id: null, bill_id: null, due: null, ref_id: null, deleted: 0 });
          const debt_id = nextId("debts");
          db.debts.push({ id: debt_id, person, kind: "owed", amount: owed, paid: 0, day, note: note ? `قسمة: ${note}` : "قسمة مصروف", closed: 0 });
          db.tx.push({ id: v.debt_tx_id, kind: "debt", amount: -owed, day, note: `ليّ عند حد: ${person}` + (note ? ` · ${note}` : ""), wallet_id: v.wallet_id, to_id: null, cat_id: null, goal_id: null, bill_id: null, due: null, ref_id: null, debt_id, deleted: 0 });
          return { exp_id: v.id, debt_tx_id: v.debt_tx_id, debt_id, my_share: myShare, owed };
        });
      },
      undo_split: (v) => {
        if (debtBy(v.debt_id).paid > 0) fail("ما ينفعش التراجع بعد سداد جزء من المستحق");
        atomic(() => {
          for (const t of db.tx) {
            if (t.id === v.exp_id || t.id === v.debt_tx_id) t.deleted = 1;
          }
        });
      },
      refund: (v) => {
        const orig = db.tx.find((t) => t.id === v.ref_id && !t.deleted);
        if (!orig || orig.kind !== "expense") fail("المصروف الأصلي مش موجود");
        const amount = parseExpr(v.amount);
        const wid = v.wallet_id ? Number(v.wallet_id) : orig.wallet_id;
        const note = String(v.note || "").trim() || (orig.note ? `مرتجع: ${orig.note}` : "مرتجع");
        recordTx(v.id, "refund", amount, v.day || getToday(), note, { wallet_id: wid, cat_id: orig.cat_id, ref_id: v.ref_id });
        return { amount };
      },
      income: (v) => {
        recordTx(v.id, "income", parseExpr(v.amount), v.day || getToday(), v.note || "", { wallet_id: v.wallet_id });
      },
      transfer: (v) => {
        recordTx(v.id, "transfer", parseExpr(v.amount), v.day || getToday(), "", { wallet_id: v.wallet_id, to_id: v.to_id });
      },
      balance: (v) => {
        if (db.tx.some((t) => t.id === v.id)) return { diff: 0 };
        const actual = parseExpr(v.amount);
        const money = balances();
        if (!(v.wallet_id in money) || actual < 0) fail("الحساب أو الرصيد غلط");
        const diff = actual - money[v.wallet_id];
        if (v.as_opening && diff < 0) fail("الرصيد الافتتاحي لازم يكون زيادة عن المسجّل");
        if (diff) recordTx(v.id, v.as_opening ? "opening" : "adjust", diff, getToday(), v.note || "", { wallet_id: v.wallet_id });
        return { diff };
      },
      bill: (v) => {
        const name = String(v.name || "").trim();
        const due = checkDay(v.due);
        const amount = parseExpr(v.amount);
        const ends = v.ends && v.every !== "once" ? checkDay(v.ends) : null;
        const wid = v.wallet_id ? Number(v.wallet_id) : null;
        if (!name || !amount) fail("اكتب الاسم والمبلغ");
        if (!["month", "year", "once"].includes(v.every)) fail("اختار بيتكرر إزاي");
        if (ends && ends < due) fail("آخر ميعاد لازم يكون بعد أول ميعاد");
        if (wid !== null && !hasRow("wallets", wid)) fail("الحساب مش موجود");
        if (bills(getToday()).some((b) => b.name === name && b.id !== v.id)) fail(`فيه التزام تاني باسم «${name}»`);
        if (v.id === null || v.id === undefined) {
          db.bills.push({ id: nextId("bills"), name, amount, cat_id: v.cat_id, every: v.every, due, ends, wallet_id: wid });
          return;
        }
        const b = db.bills.find((x) => x.id === v.id);
        if (!b) fail("الالتزام مش موجود");
        const paidDues = db.tx.filter((t) => !t.deleted && t.bill_id === b.id).map((t) => t.due).sort();
        const last = paidDues[paidDues.length - 1] || null;
        if (last && (b.every !== v.every || b.due !== due)) fail("فيه دفعات على الميعاد القديم. وقّف الالتزام ده واعمل واحد جديد");
        if (last && ends && ends < last) fail("فيه دفعة بعد آخر ميعاد اللي كتبته");
        Object.assign(b, { name, amount, cat_id: v.cat_id, every: v.every, due, ends, wallet_id: wid });
      },
      stop_bill: (v) => {
        const b = db.bills.find((x) => x.id === v.id);
        if (!b) fail("الالتزام مش موجود");
        const paidDues = db.tx.filter((t) => !t.deleted && t.bill_id === b.id).map((t) => t.due).sort();
        b.ends = paidDues.length ? paidDues[paidDues.length - 1] : addDays(b.due, -1);
      },
      pay: (v) => {
        const b = db.bills.find((x) => x.id === v.bill_id);
        if (!b) fail("الالتزام مش موجود");
        const amount = parseExpr(v.amount);
        const fee = String(v.fee || "").trim() ? parseExpr(v.fee) : 0;
        const total = amount + fee;
        const note = fee ? `${b.name} (+ رسوم ${fee / 100})` : b.name;
        recordTx(v.id, "expense", total, v.day || getToday(), note, { wallet_id: v.wallet_id, cat_id: b.cat_id, bill_id: b.id, due: v.due });
        return { amount: total };
      },
      paid_before: (v) => {
        const b = db.bills.find((x) => x.id === v.bill_id);
        if (!b) fail("الالتزام مش موجود");
        for (const due of v.dues) {
          recordTx(`${v.id}-${due}`, "paid", b.amount, due < getToday() ? due : getToday(), "", { bill_id: b.id, due });
        }
      },
      change_payment: (v) => {
        ACTIONS.edit_tx({ id: v.id, amount: v.amount, wallet_id: v.wallet_id });
      },
      goal: (v) => {
        const name = String(v.name || "").trim();
        const target = parseExpr(v.target);
        const monthly = v.monthly ? parseExpr(v.monthly) : null;
        const due = v.due ? checkDay(v.due) : null;
        const saved = parse(v.saved || "0");
        if (!name || !target) fail("اكتب الاسم والمبلغ المطلوب");
        if (Boolean(monthly) === Boolean(due)) fail("اكتب التحويشة الشهرية أو الميعاد");
        const others = goals(getToday());
        if (others.some((g) => g.name === name && g.id !== v.id)) fail(`فيه هدف تاني باسم «${name}»`);
        if (v.id === null || v.id === undefined) {
          if (saved > target) fail("المتحوّش أكبر من المطلوب");
          const id = nextId("goals");
          db.goals.push({ id, name, target, monthly, due, closed: 0, paused: 0 });
          if (saved) {
            db.tx.push({ id: `opening-goal-${id}`, kind: "opening", amount: saved, day: getToday(), note: "", wallet_id: null, to_id: null, cat_id: null, goal_id: id, bill_id: null, due: null, ref_id: null, deleted: 0 });
          }
          if (v.gold) db.settings.gold_goal = String(id);
          return;
        }
        const old = others.find((g) => g.id === v.id);
        if (!old) fail("الهدف مش موجود");
        if (target < old.saved + old.spent) fail("المطلوب أقل من اللي اتحوّش");
        const g = db.goals.find((x) => x.id === v.id);
        Object.assign(g, { name, target, monthly, due });
        if (v.gold) db.settings.gold_goal = String(v.id);
        else if (db.settings.gold_goal === String(v.id)) delete db.settings.gold_goal;
      },
      close_goal: (v) => {
        const g = db.goals.find((x) => x.id === v.id);
        if (!g) fail("الهدف مش موجود");
        g.closed = v.closed ? 1 : 0;
      },
      pause_goal: (v) => {
        const g = db.goals.find((x) => x.id === v.id);
        if (!g) fail("الهدف مش موجود");
        g.paused = v.paused ? dayNumber(period(db, getToday())[1]) : 0;
      },
      save: (v) => {
        const amount = parseExpr(v.amount);
        const day = v.day || getToday();
        const rawTo = v.to_wallet_id;
        const explicitTo = rawTo !== null && rawTo !== undefined && rawTo !== "" && rawTo !== 0 && rawTo !== "0";
        let toWid = explicitTo ? Number(rawTo) : savingsWalletId();
        let toWallet = null;
        if (toWid !== null) {
          toWallet = db.wallets.find((w) => w.id === toWid) || null;
          if (!toWallet) {
            if (explicitTo) fail("الحساب مش موجود");
            toWid = null;
          }
        }
        const rawFrom = v.from_wallet_id;
        const fromWid = (rawFrom !== null && rawFrom !== undefined && rawFrom !== "" && rawFrom !== 0 && rawFrom !== "0") ? Number(rawFrom) : null;
        const doTransfer = Boolean(fromWid && !v.back && toWid && fromWid !== toWid);
        if (doTransfer && !hasRow("wallets", fromWid)) fail("الحساب مش موجود");
        const saveNote = !v.back && toWid && toWallet ? `في ${toWallet.name}` : "";
        recordTx(v.id, "save", v.back ? -amount : amount, day, saveNote, { goal_id: v.goal_id });
        const out = { amount };
        if (doTransfer) {
          const trId = `${v.id}-tr`;
          recordTx(trId, "transfer", amount, day, "تحويل للتحويش", { wallet_id: fromWid, to_id: toWid });
          out.transfer_id = trId;
        }
        return out;
      },
      save_batch: (v) => {
        const items = v.items || [];
        if (!items.length) fail("اختار هدف واحد على الأقل");
        const day = checkDay(v.day || getToday());
        if (day > getToday()) fail("التاريخ لسه ما جاش");
        const parsed = items.map((it) => {
          if (!it.id) fail("رقم العملية ناقص");
          const amount = parseExpr(it.amount);
          if (amount <= 0) fail("المبلغ لازم يكون أكبر من صفر");
          return [it.id, Number(it.goal_id), amount];
        });
        const ids = [];
        let total = 0;
        atomic(() => {
          for (const [txId, goalId, amount] of parsed) {
            if (!hasRow("goals", goalId)) fail("الهدف مش موجود");
            if (!db.tx.some((t) => t.id === txId)) {
              db.tx.push({ id: txId, kind: "save", amount, day, note: "", wallet_id: null, to_id: null, cat_id: null, goal_id: goalId, bill_id: null, due: null, ref_id: null, deleted: 0 });
            }
            ids.push(txId);
            total += amount;
          }
        });
        return { total, count: ids.length, ids };
      },
      undo_batch: (v) => {
        for (const id of v.ids || []) setDeleted(id, true);
      },
      pay_goal: (v) => {
        recordTx(v.id, "expense", parseExpr(v.amount), v.day || getToday(), v.note || "", { wallet_id: v.wallet_id, cat_id: v.cat_id, goal_id: v.goal_id });
      },
      gold: (v) => {
        const name = String(v.name || "").trim();
        const mg = parse(v.grams, 3);
        const price = parse(v.price);
        const buy_price = String(v.buy_price || "").trim() ? parse(v.buy_price) : 0;
        if (!name || !mg || !price) fail("اكتب الاسم والوزن والسعر");
        if (v.id === null || v.id === undefined) {
          db.stored.push({ id: nextId("stored"), name, mg, price, priced_on: getToday(), buy_price });
        } else {
          const g = db.stored.find((x) => x.id === v.id);
          if (!g) fail("الدهب ده مش موجود");
          Object.assign(g, { name, mg, price, priced_on: getToday(), buy_price });
        }
      },
      drop_gold: (v) => {
        db.stored = db.stored.filter((x) => x.id !== v.id);
      },
      cat: (v) => {
        const name = String(v.name || "").trim();
        const icon = String(v.icon || "coins").trim();
        const color = Number(v.color || 0);
        if (!name) fail("اكتب اسم الفئة");
        if (!Number.isInteger(color) || color < 0 || color > 4) fail("اللون غلط");
        if (db.cats.some((c) => c.name === name && c.id !== v.id)) fail(`فئة «${name}» موجودة بالفعل`);
        if (v.id === null || v.id === undefined) {
          db.cats.push({ id: nextId("cats"), name, icon, color, hidden: 0 });
        } else {
          const c = db.cats.find((x) => x.id === v.id);
          if (!c) fail("الفئة مش موجودة");
          Object.assign(c, { name, icon, color });
        }
      },
      hide_cat: (v) => {
        const c = db.cats.find((x) => x.id === v.id);
        if (!c) fail("الفئة مش موجودة");
        if (v.hidden && db.cats.filter((x) => !x.hidden).length < 2) fail("لازم تفضل فئة واحدة على الأقل");
        c.hidden = v.hidden ? 1 : 0;
      },
      debt: (v) => {
        const person = String(v.person || "").trim();
        const note = String(v.note || "").trim();
        const day = checkDay(v.day || getToday());
        const amount = parseExpr(v.amount);
        const wid = v.wallet_id ? Number(v.wallet_id) : null;
        if (!person || !(amount > 0)) fail("اكتب الاسم والمبلغ");
        if (!DEBT_KINDS[v.kind]) fail("اختار النوع صح");
        if (day > getToday()) fail("التاريخ لسه ما جاش");
        if (v.debt_id === null || v.debt_id === undefined) {
          if (wid !== null) {
            if (!v.id) fail("رقم العملية ناقص");
            if (db.tx.some((t) => t.id === v.id)) return;
            if (!hasRow("wallets", wid)) fail("الحساب مش موجود");
          }
          const debt_id = nextId("debts");
          db.debts.push({ id: debt_id, person, kind: v.kind, amount, paid: 0, day, note, closed: 0 });
          if (wid !== null) {
            const signed = debtSign(v.kind) * amount;
            const txNote = `${DEBT_KINDS[v.kind]}: ${person}` + (note ? ` · ${note}` : "");
            db.tx.push({ id: v.id, kind: "debt", amount: signed, day, note: txNote, wallet_id: wid, to_id: null, cat_id: null, goal_id: null, bill_id: null, due: null, ref_id: null, debt_id, deleted: 0 });
          }
          return;
        }
        const old = debtBy(v.debt_id), sign = debtSign(v.kind);
        if (amount < old.paid) fail("المبلغ أقل من اللي اتسدّد بالفعل");
        if (old.linked && v.kind !== old.kind) fail("النوع ما بيتغيرش بعد ما اتسجّل على حساب. امسحه واعمل واحد جديد");
        atomic(() => {
          Object.assign(db.debts.find((x) => x.id === v.debt_id), { person, kind: v.kind, amount, day, note });
          for (const t of db.tx) {
            if (t.debt_id === v.debt_id && !t.deleted && t.amount * sign > 0) Object.assign(t, { amount: sign * amount, day });
          }
        });
      },
      settle_debt: (v) => {
        const day = checkDay(v.day || getToday());
        if (day > getToday()) fail("التاريخ لسه ما جاش");
        const d = debtBy(v.debt_id);
        const amount = parseExpr(v.amount);
        const wid = v.wallet_id ? Number(v.wallet_id) : null;
        if (wid !== null) {
          if (!v.id) fail("رقم العملية ناقص");
          if (db.tx.some((t) => t.id === v.id)) return { amount };
          if (!hasRow("wallets", wid)) fail("الحساب مش موجود");
        }
        if (!(amount > 0 && amount <= d.left)) fail("المبلغ أكبر من الباقي أو مش صحيح");
        atomic(() => {
          if (wid === null) db.debts.find((x) => x.id === d.id).paid += amount;
          else db.tx.push({ id: v.id, kind: "debt", amount: -debtSign(d.kind) * amount, day, note: `سداد: ${d.person}`, wallet_id: wid, to_id: null, cat_id: null, goal_id: null, bill_id: null, due: null, ref_id: null, debt_id: d.id, deleted: 0 });
        });
        return { amount };
      },
      close_debt: (v) => {
        const d = db.debts.find((x) => x.id === v.id);
        if (!d) fail("السجل مش موجود");
        d.closed = v.closed ? 1 : 0;
      },
      undo: (v) => setDeleted(v.id, true),
      restore_tx: (v) => setDeleted(v.id, false),
      edit_tx: (v) => {
        const old = getTx(v.id);
        const t = { ...old };
        for (const k of ["day", "note", "wallet_id", "to_id", "cat_id", "bill_id", "due"]) {
          if (k in v) t[k] = v[k];
        }
        if ("amount" in v) {
          const sign = old.amount < 0 ? -1 : 1;
          t.amount = sign * parseExpr(v.amount);
        }
        t.note = String(t.note || "").trim();
        validateTx(t, v.id);
        atomic(() => {
          db.settings.edit_log=JSON.stringify([{before:{...old},after:{...t}},...JSON.parse(db.settings.edit_log||"[]")].slice(0,100));
          Object.assign(old, t);
          // المرتجع بيفضل على نوع المصروف بتاعه
          for (const x of db.tx) if (x.kind === "refund" && x.ref_id === v.id) x.cat_id = t.cat_id;
          const d = t.debt_id && db.debts.find((x) => x.id === t.debt_id);
          // الحركة اللي فتحت الدين: مبلغه وتاريخه منها
          if (d && t.amount * debtSign(d.kind) > 0) Object.assign(d, { amount: Math.abs(t.amount), day: t.day });
        });
      },
      link: (v) => ACTIONS.edit_tx({ id: v.id, bill_id: v.bill_id, due: v.due }),
      add_shortcut: (v) => {
        const name = String(v.name || "").trim();
        const amount = parseExpr(v.amount);
        if (!name || !amount) fail("اكتب الاسم والمبلغ");
        const wid = v.wallet_id ? Number(v.wallet_id) : null;
        db.shortcuts.push({ id: nextId("shortcuts"), name, amount, cat_id: v.cat_id, wallet_id: wid });
      },
      remove_shortcut: (v) => {
        db.shortcuts = db.shortcuts.filter((x) => x.id !== v.id);
      },
      dark: (v) => setSetting("dark", v.on ? "1" : "0"),
      start_day: (v) => {
        const day = Number(v.day);
        if (!Number.isInteger(day) || day < 1 || day > 31) fail("اختار يوم من 1 لـ 31");
        db.settings.start_day = String(day);
      },
      usd_rate: (v) => setSetting("usd_rate", String(parse(v.rate))),
      confirm_min: (v) => setSetting("confirm_min", String(Number(v.amount))),
      adjust_to_opening: (v) => {
        const sDay = checkDay(v.start);
        const eDay = checkDay(v.end);
        const ids = [];
        for (const t of db.tx) {
          if (!t.deleted && t.kind === "adjust" && t.amount > 0 && t.day >= sDay && t.day <= eDay) {
            t.kind = "opening";
            ids.push(t.id);
          }
        }
        return { ids };
      },
      revert_opening: (v) => {
        const idSet = new Set(v.ids || []);
        for (const t of db.tx) {
          if (idSet.has(t.id) && t.kind === "opening" && !t.deleted) t.kind = "adjust";
        }
      },
      backup_now: () => takeSnapshot(false),
      reset_all: () => {
        if (db.wallets.length) takeSnapshot(true);
        const prevDark = getSetting("dark", "0");
        db = emptyDb();
        db.settings.dark = prevDark;
      },
      restore: (v) => {
        const b = backups.find((x) => x.name === v.name);
        if (!b) fail("النسخة مش موجودة أو تالفة");
        takeSnapshot(true);
        db = normalizeDb(b.data);
        endOldPauses();
      },
      export: () => {
        const safe = (x) => (x && "=+-@".includes(x[0]) ? "'" + x : x || "");
        const csvCell = (x) => {
          const s = String(x);
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const lines = [["التاريخ", "العملية", "المبلغ", "الحساب", "إلى", "النوع", "الهدف", "الالتزام", "ملاحظة"]];
        for (const r of history("", null).rows) {
          lines.push([
            r.day, r.label, (r.amount / 100).toFixed(2),
            safe(r.wallet), safe(r.to_wallet), safe(r.cat), safe(r.goal), safe(r.bill), safe(r.note),
          ]);
        }
        const csv = "\uFEFF" + lines.map((row) => row.map(csvCell).join(",")).join("\r\n");
        const filename = `fekka-${getToday()}.csv`;
        triggerDownload(filename, csv, "text/csv;charset=utf-8");
        return { file: filename };
      },
      export_json: () => {
        const payload = {
          format: "fekka-backup",
          version: VERSION,
          exported_at: new Date().toISOString().slice(0, 19),
          data: {
            wallets: db.wallets,
            cats: db.cats,
            goals: db.goals,
            bills: db.bills,
            shortcuts: db.shortcuts,
            stored: db.stored,
            debts: db.debts,
            settings: Object.entries(db.settings).map(([key, value]) => ({ key, value })),
            tx: db.tx,
          },
        };
        const filename = `fekka-backup-${getToday()}.json`;
        triggerDownload(filename, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
        return { file: filename };
      },
      import_json: (v) => {
        const backup = v.backup;
        if (!backup || backup.format !== "fekka-backup" || !backup.data || !Array.isArray(backup.data.wallets)) {
          fail("ملف النسخة الاحتياطية مش سليم");
        }
        if (!Array.isArray(backup.data.tx) || !backup.data.wallets.length ||
            backup.data.tx.some(t=>!t.id || !Number.isSafeInteger(t.amount) || !/^[-a-zA-Z0-9_:]+$/.test(t.id)) ||
            new Set(backup.data.tx.map(t=>String(t.id))).size!==backup.data.tx.length)
          fail("راجع بيانات العمليات في الملف");
        if(!Number.isInteger(backup.version)||backup.version<1)fail("إصدار النسخة غير معروف");
        if (Number(backup.version || 0) > VERSION) fail("النسخة دي من برنامج أحدث");
        takeSnapshot(true);
        db = {...normalizeDb(backup),driveAnchor:null};
        if(ACTIONS.health().issues.length)fail("النسخة فيها مشكلة في الأرصدة أو الحسابات");
        endOldPauses();
      },
      fetch_rates: async () => {
        const getJson = async (url) => {
          const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
          const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
          try {
            const r = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
            if (!r.ok) throw new Error("http");
            return await r.json();
          } finally {
            if (timer) clearTimeout(timer);
          }
        };
        let usd = null, g24 = null, g21 = null, g18 = null;
        const sources = [];
        try {
          const d = await getJson("https://open.er-api.com/v6/latest/USD");
          const egp = d?.rates?.EGP;
          if (egp && egp > 0) {
            usd = Math.round(Number(egp) * 100) / 100;
            sources.push("open.er-api.com");
          }
        } catch {}
        for (const url of [
          "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/xau.json",
          "https://latest.currency-api.pages.dev/v1/currencies/xau.json",
        ]) {
          try {
            const d = await getJson(url);
            const xauEgp = d?.xau?.egp;
            if (xauEgp && xauEgp > 0) {
              const raw24 = Number(xauEgp) / 31.1034768;
              g24 = Math.round(raw24 * 100) / 100;
              g21 = Math.round(raw24 * 21 / 24 * 100) / 100;
              g18 = Math.round(raw24 * 18 / 24 * 100) / 100;
              sources.push("currency-api (XAU/EGP)");
              break;
            }
          } catch {}
        }
        if (usd === null && g24 === null) {
          fail("ما قدرناش نجيب السعر دلوقتي (تأكد من النت) — اكتب السعر يدوي");
        }
        const now = new Date();
        const fetched_at = `${getToday()}T${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
        return { usd, gold_24: g24, gold_21: g21, gold_18: g18, source: sources.join(" + "), fetched_at };
      },
      save_commutes: (v) => {
        if (!Array.isArray(v.commutes)) fail("بيانات المشاوير غلط");
        const cleaned = v.commutes.map((item) => {
          const name = String(item.name || "").trim();
          const fare = parseExpr(String(item.fare || "0"));
          const trips = Number(item.trips || 2);
          const cat_id = Number(item.cat_id || 2);
          const wallet_id = item.wallet_id ? Number(item.wallet_id) : null;
          if (!name || !(fare > 0)) fail("اكتب اسم المشوار والأجرة");
          if (!Number.isInteger(trips) || trips < 1 || trips > 20) fail("عدد الرحلات من 1 لـ 20");
          const id = String(item.id || Math.random().toString(16).slice(2, 10));
          return { id, name, fare, trips, cat_id, wallet_id };
        });
        setSetting("commutes", JSON.stringify(cleaned));
      },
      charity_pct: (v) => setSetting("charity_pct", String(v.pct ?? "0")),
      zakat_settings: (v) => {
        const hawl = String(v.hawl_start || "").trim();
        const rawG24 = String(v.gold_24_price || "").trim();
        const g24 = rawG24 ? parse(rawG24) : 0;
        setSetting("zakat_hawl_start", hawl);
        setSetting("gold_24_price", String(g24));
      },
      backup_dir: () => fail("غير متاح في نسخة المتصفح"),
      open_backup_dir: () => fail("غير متاح في نسخة المتصفح"),
      open_folder: () => fail("غير متاح في نسخة المتصفح"),
    };

    // Every writer reads the current snapshot inside the same serialized
    // IndexedDB transaction. No network calls or awaits inside its callback.
    let revision = 0, generation = 0;
    function transact(action, payload, write) {
      return new Promise((resolve, reject) => {
        const unavailable = () => Object.assign(Error("الحفظ على الجهاز متعذّر. راجع المساحة وصلاحيات المتصفح وحاول تاني. ما تمسحش بيانات الموقع."), {storage:true});
        const previous = {db,backups,revision,generation};
        let tx, result, failure;
        try {
          tx = idb.transaction(IDB_STORE, write ? "readwrite" : "readonly");
          const store = tx.objectStore(IDB_STORE);
          const current = store.get("db"), copies = store.get("backups"), rev = store.get("revision"), gen = store.get("generation");
          tx.onabort = () => {
            ({db,backups,revision,generation} = previous);
            reject(failure || unavailable());
          };
          tx.oncomplete = () => {
            if (write && action !== "init") {
              try { channel?.postMessage(revision); } catch {}
            }
            resolve(result);
          };
          gen.onsuccess = () => {
            try {
              if (action !== "init" && write && (gen.result || 0) !== generation)
                fail("البيانات اتبدلت في شاشة تانية. افتح البرنامج من جديد قبل التسجيل.");
              revision = rev.result || 0;
              generation = gen.result || 0;
              let loaded = current.result;
              if (!loaded && action === "init") {
                const raw = localStorage.getItem(DB_KEY);
                if (raw) loaded = JSON.parse(raw);
              }
              if (!loaded && action !== "init") throw unavailable();
              db = current.result && action!=="init" ? current.result : loaded ? normalizeDb(loaded) : emptyDb();
              if(action==="init" && loaded && rev.result==null)store.put(loaded,"pre67");
              backups = copies.result || [];
              endOldPauses();
              if (action === "init") {
                if (!backups.some(b=>b.name==="fekka-"+getToday()+".json")) takeSnapshot();
              } else {
                if (payload.expectedRevision != null && revision !== payload.expectedRevision)
                  fail("البيانات اتغيّرت. راجع النسخة من جديد قبل الاستبدال.");
                if (write && previous.revision !== revision && !["expense","income","backup_now"].includes(action))
                  fail("في تعديل من شاشة تانية. حدّث الصفحة وراجع العملية.");
                if (previous.revision !== revision && action==="expense" && protectedIds().includes(payload.wallet_id))
                  fail("حماية الحساب اتغيّرت. افتح الصفحة من جديد.");
                const res = ACTIONS[action](payload) || {};
                if (res.then) throw Error("Unexpected asynchronous storage action");
                if (["restore","import_json","reset_all"].includes(action)) generation++;
                result = {...res,state:buildState(),view:buildView(payload.view||{}),revision:revision+Number(write)};
              }
              if (write) {
                store.put(db,"db");
                if (action==="init" || action==="sync_apply" || ["restore","import_json","reset_all","backup_now"].includes(action))
                  store.put(backups,"backups");
                store.put(generation,"generation");
                if(action!=="init")store.put(++revision,"revision");
              }
            } catch(err) { failure=err; tx.abort(); }
          };
        } catch { if(tx)tx.abort(); reject(unavailable()); }
      });
    }
    const channel = persistMode && typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
      ? new BroadcastChannel("fekka-commits") : null;
    if(channel)channel.onmessage=()=>window.dispatchEvent(new Event("fekka-refresh"));
    async function call(action,payload={}) {
      if(persistMode && action==="sync_check")fail("غير متاح");
      if(!Object.hasOwn(ACTIONS,action))fail("مش موجود");
      if(persistMode && action!=="fetch_rates")
        return transact(action,payload,!["state","sync_read","health","check","export","export_json"].includes(action));
      const res=await ACTIONS[action](payload);
      return {...res,state:buildState(),view:buildView(payload.view||{})};
    }
    async function init(){
      if(!persistMode)return;
      idb=await idbOpen();
      if(!idb)throw Error("مش قادر أفتح التخزين المحلي. افتح المتصفح العادي وراجع المساحة. بياناتك ما اتمسحتش.");
      await transact("init",{},true);
      // A restored legacy copy must never overwrite newer IndexedDB data.
      // A stale copy is never used in preference to the committed database.
      if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});
    }

    return {
      init, call,
      getDb: () => clone(db),
      summary: (d) => summary(d || getToday()),
      nextMonthBills: (d) => nextMonthBills(d || getToday()),
      billsCountdown: (d) => billsCountdown(d || getToday()),
    };
  }

  // تصدير لـ Node.js للاختبارات، وتشغيل في المتصفح
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { createEngine, parse, parseExpr };
  } else {
    const engine = createEngine({ persist: true });
    let readyPromise = engine.init();
    root.FEKKA_DEMO = () => createEngine({persist:false});
    root.FEKKA_LOCAL = async (name, body) => {
      await readyPromise;
      return engine.call(name, body);
    };
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      });
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
