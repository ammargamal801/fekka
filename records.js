function actionsHistory(){return '<div class="actions">'+btn("المحذوفات","trash")+btn("سجل التعديلات","inspectChanges")+'</div>'}
// شاشات العمليات والتقرير والإعدادات. بياناتها بتوصل في view مع كل رد.

// ---------- العمليات ----------
const signs = { expense: "−", income: "+", opening: "+", refund: "+" },
  kindIcons = {
    opening: ["wallet", 3],
    income: ["plus", 3],
    transfer: ["arrow-left-right", 1],
    adjust: ["pencil", 0],
    save: ["target", 2],
    debt: ["users", 1],
    refund: ["undo-2", 3],
    paid: ["check", 3],
  },
  kindFilterList = [
    { id: "", name: "كل العمليات" },
    { id: "expense", name: "مصروف" },
    { id: "refund", name: "مرتجع" },
    { id: "income", name: "دخل" },
    { id: "transfer", name: "تحويل" },
    { id: "save", name: "تحويش" },
    { id: "debt", name: "أمانة / دين" },
    { id: "adjust", name: "ظبط رصيد" },
    { id: "opening", name: "رصيد افتتاحي" },
    { id: "paid", name: "اتدفع من غير خصم" },
  ],
  catIconsPick = [
    "utensils", "car", "clapperboard", "receipt", "shopping-bag", "heart-pulse",
    "wifi", "graduation-cap", "ellipsis", "coffee", "sandwich", "train-front",
    "laptop", "dumbbell", "gift", "users", "coins", "target",
  ];

function historyRow(r) {
  const c = r.cat_id ? catBy(r.cat_id) : null,
    title =
      r.kind === "expense"
        ? r.cat
        : r.kind === "save"
          ? (r.amount < 0 ? "رجوع من التحويش" : "تحويش") + " · " + r.goal
          : r.kind === "opening" && r.goal
            ? "متحوّش من قبل البرنامج · " + r.goal
            : r.label,
    where = [
      r.wallet && (r.to_wallet ? `من ${auto(r.wallet)} إلى ${auto(r.to_wallet)}` : auto(r.wallet)),
      r.bill && "دفعة " + auto(r.bill),
      r.kind === "expense" && r.goal && "من متحوّش " + auto(r.goal),
      r.note && r.note !== r.bill && r.note !== r.goal && auto(r.note),
    ],
    sign = r.kind === "adjust" || r.kind === "debt" ? (r.amount < 0 ? "−" : "+") : signs[r.kind] || "",
    canRefund = r.kind === "expense" && !r.goal_id && r.amount > (r.refunded || 0),
    refundBadge = r.kind === "expense" && r.refunded > 0 ? ` <span class="badge ok">اترجع منه ${num(r.refunded)}</span>` : "";
  return line(
    tile(...(kindIcons[r.kind] || [catIcon(c), catColor(c)])),
    `${esc(title)}${refundBadge}<br><small>${[date(r.day), ...where].filter(Boolean).join(" · ")}</small>`,
    `<strong><bdi dir="ltr">${sign}${num(Math.abs(r.amount))}</bdi> ج.م</strong>` +
      (canRefund ? `<button type="button" class="plain" data-do="refundTx" data-v="${r.id}" aria-label="سجّل مرتجع">${icon("undo-2")}</button>` : "") +
      `<button type="button" class="plain" data-do="editTx" data-v="${r.id}" aria-label="عدّل">${icon("pencil")}</button>` +
      `<button type="button" class="plain" data-do="dropTx" data-v="${r.id}" aria-label="امسح">${icon("trash-2")}</button>`,
  );
}

const historyList = () =>
  `<div class="filter-summary"><span>${view.count ? view.count + " عملية" : ask.query || ask.kind || ask.wallet_id || ask.cat_id || ask.month ? "مفيش عملية بالشروط دي" : "لسه مفيش عمليات"}</span>` +
  `<span>المصروف: <strong>${money(view.total_expense || 0)}</strong>${view.total_refunds ? ` · مرتجع: <strong>${money(view.total_refunds)}</strong>` : ""} · الدخل: <strong>${money(view.total_income || 0)}</strong></span></div>` +
  view.rows.map(historyRow).join("") +
  (view.count > view.rows.length ? btn("اعرض أكتر", "more", "soft") : "");

pages.history = () => {
  const allWallets = [{ id: "", name: "كل الحسابات" }, ...s.wallets, ...s.gone],
    allCats = [{ id: "", name: "كل الفئات" }, ...(s.all_cats || s.cats)];
  return (
    actionsHistory() +     `<section><input id="search" type="search" value="${esc(ask.query)}" placeholder="دوّر باسم أو مبلغ أو تاريخ، زي: أكل 50 أو 27/12" aria-label="بحث" autocomplete="off">` +
    `<div class="filters">` +
    `<select id="fKind" aria-label="النوع">${options(kindFilterList, ask.kind)}</select>` +
    `<select id="fWallet" aria-label="الحساب">${options(allWallets, ask.wallet_id ? +ask.wallet_id : "")}</select>` +
    `<select id="fCat" aria-label="الفئة">${options(allCats, ask.cat_id ? +ask.cat_id : "")}</select>` +
    `<input id="fMonth" type="month" value="${esc(ask.month)}" aria-label="الشهر">` +
    btn("مسح الفلاتر", "clearFilters", "plain") +
    `</div><div id="list">${historyList()}</div></section>`
  );
};

let searchTimer;
async function refreshHistory() {
  try {
    await api("state");
    if (page === "history" && view.query === ($("#search")?.value ?? "")) {
      $("#list").innerHTML = historyList();
    }
  } catch (err) {
    complain(err);
  }
}

document.addEventListener("input", (e) => {
  if (e.target.id !== "search") return;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    ask.query = $("#search")?.value ?? "";
    ask.limit = 100;
    refreshHistory();
  }, 200);
});

document.addEventListener("change", (e) => {
  if (e.target.id === "fKind") {
    ask.kind = e.target.value;
    ask.limit = 100;
    refreshHistory();
  } else if (e.target.id === "fWallet") {
    ask.wallet_id = e.target.value;
    ask.limit = 100;
    refreshHistory();
  } else if (e.target.id === "fCat") {
    ask.cat_id = e.target.value;
    ask.limit = 100;
    refreshHistory();
  } else if (e.target.id === "fMonth") {
    ask.month = e.target.value;
    ask.limit = 100;
    refreshHistory();
  }
});

function editForm(r) {
  const amount = field("المبلغ بالجنيه", "amount", Math.abs(r.amount) / 100),
    walletPick = (label, name, id) => pick(label, name, walletsWith(id), id),
    due = r.bill_id ? r.bill_id + " " + r.due : "",
    duesList = [
      { id: "", name: "لأ، مصروف عادي" },
      ...(due ? [{ id: due, name: `${r.bill} · ${r.due}` }] : []),
      ...s.unpaid.map((b) => ({ id: b.id + " " + b.due, name: `${b.name} · ${b.due}` })),
    ];
  form(
    "عدّل " + r.label,
    (r.kind === "adjust" ? "<small>الفرق نفسه ما بيتعدلش. لو غلط، امسح العملية واظبط الرصيد تاني.</small>" : amount) +
      (r.cat_id && r.kind !== "refund" ? pick("النوع", "cat_id", s.all_cats || s.cats, r.cat_id) : "") +
      (r.wallet_id && r.kind !== "adjust"
        ? walletPick(r.to_id ? "من" : "الحساب", "wallet_id", r.wallet_id)
        : "") +
      (r.to_id ? walletPick("إلى", "to_id", r.to_id) : "") +
      (r.kind === "expense" && !r.goal_id && duesList.length > 1 ? pick("دفعة لالتزام؟", "bill", duesList, due) : "") +
      field("التاريخ", "day", r.day, `type="date" required max="${s.today}"`) +
      field("ملاحظة", "note", r.note, 'dir="auto" maxlength="200"'),
    "احفظ",
    (f) => {
      const body = { id: r.id, day: f.day, note: f.note },
        old = { id: r.id, day: r.day, note: r.note };
      if ("amount" in f) {
        body.amount = f.amount;
        old.amount = String(Math.abs(r.amount) / 100);
      }
      for (const k of ["cat_id", "wallet_id", "to_id"])
        if (k in f) {
          body[k] = +f[k];
          old[k] = r[k];
        }
      if ("bill" in f) {
        const [bill, day] = f.bill.split(" ");
        Object.assign(body, { bill_id: bill ? +bill : null, due: day || null });
        Object.assign(old, { bill_id: r.bill_id, due: r.due });
      }
      return change("edit_tx", body, "العملية اتعدّلت ", () => api("edit_tx", old));
    },
  );
}

// ---------- التقرير ----------
const times = (n) =>
  n === 1 ? "مرة واحدة" : n === 2 ? "مرتين" : n + (n <= 10 ? " مرات" : " مرة");

function versus(now, before) {
  if (!before) return now ? "مفيش زيه الشهر اللي فات" : "";
  if (now === before) return "زي الشهر اللي فات";
  return `${now > before ? "▲ أكتر" : "▼ أقل"} من الشهر اللي فات بـ${num(Math.abs(now - before))}`;
}

function donutSvg(cats, total) {
  if (!total || !cats.length) return "<small>مفيش مصروفات للرسم الشهر ده</small>";
  const top = cats.slice(0, 5),
    rest = cats.slice(5).reduce((a, c) => a + c.total, 0),
    slices = rest > 0 ? [...top, { name: "أخرى", total: rest }] : top,
    r = 52,
    circ = 2 * Math.PI * r;
  let offset = 0;
  const arcs = slices
    .map((c, i) => {
      const len = (c.total / total) * circ;
      const svg = `<circle class="donut-seg c${i}" cx="74" cy="74" r="${r}" stroke-dasharray="${len.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"/>`;
      offset += len;
      return svg;
    })
    .join("");
  const legend = slices
    .map(
      (c, i) =>
        `<div class="legend-row"><span class="dot c${i}"></span><span class="grow">${esc(c.name)}</span><strong>${Math.round((c.total / total) * 100)}%</strong></div>`,
    )
    .join("");
  return `<div class="donut-wrap"><svg class="donut-svg" viewBox="0 0 148 148" aria-hidden="true"><circle class="donut-track" cx="74" cy="74" r="${r}"/>${arcs}</svg><div class="legend">${legend}</div></div>`;
}

function trendSvg(rows) {
  if (!rows?.length) return "";
  const max = Math.max(100, ...rows.flatMap((r) => [r.expense, r.income]));
  const w = 420,
    h = 152,
    top = 12,
    base = 128,
    plot = base - top,
    step = w / rows.length;
  const lines = [0, 0.5, 1]
    .map((t) => `<line class="grid-ln" x1="8" x2="${w - 8}" y1="${(base - t * plot).toFixed(1)}" y2="${(base - t * plot).toFixed(1)}"/>`)
    .join("");
  const bars = rows
    .map((r, i) => {
      const cx = i * step + step / 2,
        ih = (r.income / max) * plot,
        eh = (r.expense / max) * plot;
      return (
        `<rect class="bar-inc" x="${(cx + 2).toFixed(1)}" y="${(base - ih).toFixed(1)}" width="14" height="${ih.toFixed(1)}" rx="3"/>` +
        `<rect class="bar-exp" x="${(cx - 16).toFixed(1)}" y="${(base - eh).toFixed(1)}" width="14" height="${eh.toFixed(1)}" rx="3"/>` +
        `<text class="bar-lbl" x="${cx.toFixed(1)}" y="${h - 6}">${esc(r.label)}</text>`
      );
    })
    .join("");
  return `<svg class="bars-svg" viewBox="0 0 ${w} ${h}" aria-hidden="true">${lines}${bars}</svg><div class="bars-legend"><span><span class="dot inc"></span> الدخل</span><span><span class="dot exp"></span> المصروف</span></div>`;
}

pages.report = () => {
  const { now, before } = view,
    f = s.summary,
    old = new Map(before.cats.map((c) => [c.id, c.total])),
    list = [
      ...now.cats,
      ...before.cats
        .filter((c) => !now.cats.some((n) => n.id === c.id))
        .map((c) => ({ ...c, total: 0, count: 0 })),
    ],
    top = Math.max(1, ...now.cats.map((c) => c.total));
  return (
    `<div class="charts">` +
    card("توزيع المصاريف", donutSvg(now.cats, now.total)) +
    card("آخر 6 شهور (دخل vs مصروف)", trendSvg(view.trend)) +
    `</div>` +
    `<div class="grid"><div class="stack">` +
    card(
      `من ${date(view.start)} لحد ${date(view.running ? s.today : view.end)}`,
      list
        .map((c) => {
          const cat = catBy(c.id),
            pct = now.total ? Math.round((c.total / now.total) * 100) : 0;
          return line(
            tile(catIcon(cat), catColor(cat)),
            row(auto(c.name), `<strong>${money(c.total)} <small>(${pct}%)</small></strong>`) +
              barSvg(c.total, top, "c" + catColor(cat)) +
              `<small>${[c.count ? `${times(c.count)}${c.count > 1 ? ` × ${num(c.average)} في المتوسط` : ""}` : "", versus(c.total, old.get(c.id))].filter(Boolean).join(" · ")}</small>`,
          );
        })
        .join("") || "<small>مفيش مصروفات في الشهر ده</small>",
      `<div class="actions">${btn("الشهر اللي قبله", "month", "", view.previous)}${view.next ? btn("اللي بعده", "month", "", view.next) : ""}</div>`,
    ) +
    `</div><div class="stack">` +
    card(
      "الشهر في سطور",
      line("", "المصروف", `<strong id="spent">${money(now.total)}</strong>`) +
        `<small>${versus(now.total, before.total)}${view.running && before.total ? "، لحد نفس اليوم" : ""}</small>` +
        line("", "الدخل", money(now.income)) +
        (view.running
          ? line("", "معدل الصرف اليومي (من غير الالتزامات)", `${money(f.daily_avg)} / يوم`) +
            line("", "المتاح اليومي", `${money(f.free < 0 && f.free_before_goals > 0 ? f.per_day_before_goals : f.per_day)} / يوم`)
          : "") +
        (now.refunds ? line("", "مرتجعات (مخصومة من المصروف)", money(now.refunds)) : "") +
        (now.from_goals ? line("", "اتدفع من المتحوّش", money(now.from_goals)) : "") +
        (now.unknown
          ? line(
              "",
              now.unknown > 0 ? "ناقص من غير تسجيل" : "زيادة من غير تسجيل",
              `<span id="unknown">${money(Math.abs(now.unknown))}</span>`,
            ) +
            (now.unknown < 0
              ? `<div class="inline-fix">${btn("اعتبرها رصيد افتتاحي (شيلها من التقرير)", "adjustToOpening", "soft")}</div>`
              : "")
          : ""),
    ) +
    "<small>التحويل والتحويش والأمانات مش محسوبين مصروف. والمرتجع بيخصم من فئة المصروف الأصلي.</small></div></div>" +
    `<div class="review-grid">` +
    (view.running
      ? card(
          "توقع نهاية الشهر",
          line("", "الرصيد الحالي", money(f.wallets)) +
            line("", "ناقص: التزامات متبقية", money(f.bills)) +
            line(
              "",
              `ناقص: صرف متوقع (${days(Math.max(0, f.days_left - 1))} × ${num(f.daily_avg)})`,
              money(f.projected_spend),
            ) +
            "<hr>" +
            row(
              "الرصيد المتوقع آخر الشهر",
              `<strong class="${f.projected_end_balance < 0 ? "bad" : ""}">${money(f.projected_end_balance)}</strong>`,
            ) +
            `<small>تقدير مبدئي بناءً على معدل صرفك اليومي من غير الالتزامات.</small>`,
        )
      : "") +
    (view.review
      ? card(
          "ملخص إغلاق الشهر",
          line(
            "",
            "إجمالي التحويش",
            `<strong>${money(view.review.saved_month)}</strong>` +
              (view.review.savings_rate !== null ? ` <span class="badge ok">${view.review.savings_rate}% من الدخل</span>` : ""),
          ) +
            (view.review.debts_recovered ? line("", "مستحقات استرديتها", money(view.review.debts_recovered)) : "") +
            line(
              "",
              "الالتزامات الشهرية المستمرة",
              `${view.review.active_bills_count} · ${money(view.review.monthly_bills_total)}`,
            ) +
            (view.review.top_cats.length
              ? `<div class="top-cats">${view.review.top_cats
                  .map((c) => `<span class="badge">${esc(c.name)}: ${num(c.total)}</span>`)
                  .join("")}</div>`
              : ""),
        )
      : "") +
    `</div>`
  );
};

// ---------- الإعدادات ----------
const stamp = (t) => `${date(t.slice(0, 10))} · <bdi dir="ltr">${t.slice(11)}</bdi>`;

const confirmOptions = [
  { id: 0, name: "دايمًا اسأل قبل التسجيل" },
  { id: 10000, name: "فوق 100 ج.م بس" },
  { id: 30000, name: "فوق 300 ج.م بس" },
  { id: 50000, name: "فوق 500 ج.م بس" },
  { id: -1, name: "بدون تأكيد (أسرع حاجة، مع تراجع)" },
];

function catForm(id) {
  const c = (s.all_cats || s.cats).find((x) => x.id === id);
  const pickedIcon = c?.icon || "coins";
  const pickedColor = c?.color ?? 0;
  form(
    c ? "عدّل الفئة" : "فئة جديدة",
    field("اسم الفئة", "name", c?.name || "", 'dir="auto" maxlength="25"') +
      `<input type="hidden" name="icon" value="${esc(pickedIcon)}">` +
      `<input type="hidden" name="color" value="${pickedColor}">` +
      `<label>الأيقونة</label><div class="icon-grid">${catIconsPick.map((ic) => `<button type="button" class="${ic === pickedIcon ? "picked" : ""}" data-pick-icon="${ic}" aria-label="${ic}">${icon(ic)}</button>`).join("")}</div>` +
      `<label>اللون</label><div class="color-row">${[0, 1, 2, 3, 4].map((n) => `<button type="button" class="${n === pickedColor ? "picked" : ""}" data-pick-color="${n}" aria-label="لون ${n + 1}"><span class="sw${n}"></span></button>`).join("")}</div>`,
    c ? "احفظ" : "ضيف",
    (f) => change("cat", { id: c?.id, name: f.name, icon: f.icon, color: +f.color }, c ? "الفئة اتعدّلت" : "الفئة اتضافت"),
  );
}

pages.settings = () =>
  (demoEngine?"":'<div class="drive-settings">'+card("حساب Google",Drive.cardBody())+card("حماية زر العين",DeviceLock.body())+"</div>")+
  `<div class="grid"><div class="stack">` +
    card("أدوات فكّة",(sessionStorage.getItem('fekka_saved')&&!demoEngine?'<p>آخر عملية محفوظة في الجلسة · '+esc(sessionStorage.getItem('fekka_saved'))+'</p>':'')+'<div class="actions">'+btn("فحص البيانات","checkData")+btn("الجديد في 7.0","releaseInfo")+'</div><hr>ثبّت الأنواع اللي بتستخدمها فوق<div id="favorites" class="actions">'+favs()+'</div>')+
    card(
    "النسخ الاحتياطية",
      `<p><small>نسخ على الجهاز نفسه. ${demoEngine?"وضع التجربة":backupMessage()}</small></p>` +
      (view.backups
        .map((b) =>
          line(
            tile("history", b.count === null ? 4 : 1),
            stamp(b.time) +
              `<br><small>${b.count === null ? "تالفة" : b.count + " عملية"}${b.before_restore ? " · قبل استرجاع" : ""}</small>`,
            b.count === null ? "" : btn("رجّعها", "askRestore", "", b.name),
          ),
        )
        .join("") || "<small>لسه مفيش نسخ</small>"),
    btn("خد نسخة دلوقتي", "backupNow", "soft"),
  ) +
  card(
    "إدارة الفئات",
    (s.all_cats || s.cats)
      .map((c) =>
        line(
          tile(catIcon(c), catColor(c)),
          `${auto(c.name)}${c.hidden ? ' <span class="badge">مخفية</span>' : ""}`,
          `<button type="button" class="plain" data-do="editCat" data-v="${c.id}" aria-label="عدّل ${esc(c.name)}">${icon("pencil")}</button>` +
            btn(c.hidden ? "رجّعها" : "اخفيها", "toggleCat", "plain", c.id),
        ),
      )
      .join(""),
    btn("+ فئة", "editCat", "soft"),
  ) +
  `</div><div class="stack">` +
  (s.pwa
    ? card(
        "نقل وحفظ بياناتك (الآيفون / iCloud)",
      "<p>الاستيراد بيستبدل بيانات الجهاز ده.</p>" +
          `<div class="actions">` +
          btn("حمّل نسخة احتياطية (JSON)", "exportJson", "primary") +
          btn("استبدال بملف من اللابتوب / iCloud", "pickImportJson", "soft") +
          `<input type="file" id="importJsonFile" accept=".json,application/json" hidden>` +
          `</div>`,
      )
    : card(
        "النسخ التلقائي على OneDrive / مجلد إضافي",
        `<p><small>${s.backup_dir ? `شغّال تلقائيًا على:<br><bdi dir="ltr" class="path">${esc(s.backup_dir)}</bdi>` : "مش متفعّل. لو اخترت مجلد جوه OneDrive بياناتك هتكون محمية لو الهارد باظ."}</small></p>` +
          `<div class="actions">` +
          (!s.backup_dir && s.onedrive_suggestion ? btn("فعّل النسخ على OneDrive", "useOneDrive", "primary") : "") +
          btn(s.backup_dir ? "غيّر المجلد" : "اختار مجلد يدوي", "setBackupDir", "soft") +
          (s.backup_dir ? btn("افتح المجلد", "openBackupDir") + btn("إلغاء", "clearBackupDir", "plain") : "") +
          `</div>`,
      )) +
  card(
    "التخصيص السريع",
    `<label>بداية الشهر (يوم القبض)<select id="startDay">${options(
      Array.from({ length: 31 }, (_, i) => ({ id: i + 1, name: i + 1 })),
      s.start_day,
    )}</select></label>` +
      `<label>تأكيد المصروف السريع<select id="confirmMin">${options(confirmOptions, s.confirm_min)}</select></label>` +
      `<label>نسبة الصدقة الاختيارية من الدخل (%)<input id="charityPct" type="number" min="0" max="100" step="0.5" value="${s.charity_pct || 0}"></label>` +
      `<small>0 = غير مفعّل · نسبة اختيارية تمامًا تقترح عند تسجيل دخل.</small>` +
      line("", "سعر الدولار للعرض السريع", `<strong>${money(s.usd_rate)}</strong>` + btn("تعديل", "editUsd", "soft")),
  ) +
  card(
    "بياناتك",
    (s.pwa
      ? `<p><small>تصدير نسخة لملف Excel للمراجعة أو الأرشفة.</small></p>` +
        `<div class="actions">${btn("صدّر لـExcel", "exportCsv", "soft")}${btn("عن فكّة والخصوصية", "openAbout", "plain")}${btn("تصفير كل البيانات", "askResetAll", "plain bad")}</div>`
      : `<p><small>كل حاجة على جهازك في:<br><bdi dir="ltr" class="path">${esc(view.folder)}</bdi></small></p>` +
        `<div class="actions">${btn("نسخة للآيفون (JSON)", "exportJson", "soft")}${btn("صدّر لـExcel", "exportCsv", "soft")}${btn("افتح الفولدر", "openFolder")}${btn("عن فكّة والخصوصية", "openAbout", "plain")}${btn("تصفير كل البيانات", "askResetAll", "plain bad")}</div>` +
        "<small>النسخ المحلية على نفس الجهاز. فعّل OneDrive فوق عشان تضمن نسخة خارجية.</small>"),
  ) +
  "</div></div>";

document.addEventListener("click", (e) => {
  const ic = e.target.closest("[data-pick-icon]");
  if (ic) {
    $("dialog [name=icon]").value = ic.dataset.pickIcon;
    document.querySelectorAll("[data-pick-icon]").forEach((b) => b.classList.toggle("picked", b === ic));
  }
  const col = e.target.closest("[data-pick-color]");
  if (col) {
    $("dialog [name=color]").value = col.dataset.pickColor;
    document.querySelectorAll("[data-pick-color]").forEach((b) => b.classList.toggle("picked", b === col));
  }
});

document.addEventListener("change", (e) => {
  if (e.target.id === "startDay") run("startDay", +e.target.value);
  if (e.target.id === "confirmMin") run("confirmMin", +e.target.value);
  if (e.target.id === "charityPct") run("charityPct", e.target.value);
  if (e.target.id === "importJsonFile" && e.target.files?.[0]) {
    const file = e.target.files[0];
    e.target.value = "";
    file
      .text()
      .then(previewImport)
      .catch((err) => complain(err instanceof SyntaxError ? Error("الملف مش JSON سليم") : err));
  }
});

Object.assign(actions, {
  more: async () => {
    ask.limit += 200;
    await api("state");
    $("#list").innerHTML = historyList();
  },
  clearFilters: () => {
    ask = { ...ask, query: "", kind: "", wallet_id: "", cat_id: "", month: "", limit: 100 };
    return actions.go("history");
  },
  editTx: (id) => editForm(view.rows.find((r) => r.id === id)),
  refundTx: (id) => {
    const r = view.rows.find((x) => x.id === id);
    const left = r.amount - (r.refunded || 0);
    form(
      `مرتجع على ${esc(r.cat)}`,
      `<p>المصروف الأصلي ${money(r.amount)}${r.refunded ? ` · اترجع منه ${money(r.refunded)} (المتبقي ${money(left)})` : ""}</p>` +
        field("مبلغ المرتجع", "amount", left / 100) +
        pick("هيرجع على حساب", "wallet_id", walletsWith(r.wallet_id), r.wallet_id) +
        field("التاريخ", "day", s.today, `type="date" required min="${r.day}" max="${s.today}"`) +
        field("ملاحظة (اختياري)", "note", "", 'dir="auto" maxlength="200"'),
      "سجّل المرتجع",
      (f) =>
        move(
          "refund",
          { ref_id: r.id, amount: f.amount, wallet_id: +f.wallet_id, day: f.day, note: f.note },
          (res) => `اتسجّل مرتجع ${money(res.amount)} واتخصم من ${esc(r.cat)}`,
        ),
    );
  },
  dropTx: (id) => change("undo", { id }, "العملية اتمسحت ", () => api("restore_tx", { id })),
  month: (day) => {
    ask.day = day;
    return actions.go("report");
  },
  adjustToOpening: async () => {
    const v = await api("adjust_to_opening", { start: view.start, end: view.end });
    render();
    toast(`اتحوّلت ${v.ids.length} عملية لرصيد افتتاحي `, () => api("revert_opening", { ids: v.ids }));
  },
  startDay: (day) => {
    const old = s.start_day;
    return change("start_day", { day }, `الشهر بقى يبدأ يوم ${day} `, () => api("start_day", { day: old }));
  },
  confirmMin: (amount) => change("confirm_min", { amount }, "اتحفظ إعداد التأكيد"),
  charityPct: (pct) => change("charity_pct", { pct }, "اتحفظت نسبة الصدقة الاختيارية"),
  editCat: (v) => catForm(v ? +v : undefined),
  toggleCat: (v) => {
    const c = (s.all_cats || s.cats).find((x) => x.id === +v);
    return change("hide_cat", { id: c.id, hidden: !c.hidden }, c.hidden ? "الفئة رجعت" : "الفئة اتخفت");
  },
  useOneDrive: () =>
    change("backup_dir", { path: s.onedrive_suggestion }, "اتفعل النسخ التلقائي على OneDrive واتاخدت نسخة دلوقتي"),
  setBackupDir: () =>
    form(
      "مجلد النسخ الاحتياطي الإضافي",
      field("المسار الكامل", "path", s.backup_dir || s.onedrive_suggestion || "", 'dir="ltr" placeholder="C:\\Users\\...\\OneDrive\\Fekka-Backups"'),
      "احفظ وخد نسخة",
      (f) => change("backup_dir", { path: f.path }, "اتحفظ المسار واتاخدت نسخة"),
    ),
  clearBackupDir: () => change("backup_dir", { path: "" }, "اتلغى النسخ الإضافي"),
  openBackupDir: () => api("open_backup_dir"),
  backupNow: () => change("backup_now", {}, "النسخة اتاخدت"),
  askRestore: (name) => {
    const b = view.backups.find((x) => x.name === name);
    popup(
      "ترجّع النسخة دي؟",
      `<p>${stamp(b.time)}، وفيها ${b.count} عملية.</p><p>كل اللي سجّلته بعدها هيختفي من البرنامج. هناخد نسخة من الوضع الحالي الأول، فتقدر ترجعله من نفس القايمة.</p>` +
        `<span class="bad" role="alert"></span><div class="actions">${btn("رجّعها", "restoreNow", "primary", name)}${btn("لأ", "close")}</div>`,
    );
  },
  restoreNow: (name) => { Drive.stop(); return change("restore", { name }, "النسخة رجعت"); },
  askResetAll: () =>
    form(
      "تصفير كل البيانات والبدء من جديد؟",
      `<div class="guard-box">هيتم مسح كل الحسابات والعمليات والأهداف والالتزامات والديون والبدء من الصفر. هناخد نسخة احتياطية تلقائية قبل المسح.</div>` +
        `<label class="check"><input type="checkbox" name="confirm_reset" required><span>متأكد إني عايز أصفّر كل البيانات وأبدأ من جديد</span></label>`,
      "أيوه، صفّر كل حاجة",
      async () => {
        if (typeof Drive !== "undefined") Drive.stop();
        await api("reset_all");
        showLanding = false;
        viewingAbout = false;
        page = "home";
        modal.close();
        render();
        toast("اتصفّرت كل البيانات (واتاخدت نسخة احتياطية تلقائية قبل المسح)", null, 10000);
      },
      btn("لأ، ارجع", "close"),
    ),
  exportCsv: async () => {
    const v = await api("export");
    toast(
      s.pwa
        ? "اتحمّل ملف Excel (CSV)"
        : `اتحفظ في فولدر exports باسم <bdi dir="ltr">${esc(v.file)}</bdi>`,
      null,
    );
  },
  exportJson: async () => {
    const v = await api("export_json");
    if(!demoEngine)try{localStorage.setItem("fekka_export_time",String(Date.now()));render()}catch{}
    toast(
      s.pwa
      ? "بدأ تنزيل النسخة. راجع مجلد التنزيلات"
        : `اتحفظت نسخة الآيفون في exports باسم <bdi dir="ltr">${esc(v.file)}</bdi>`,
      null,
    );
  },
  pickImportJson: () => $("#importJsonFile")?.click(),
  openFolder: () => api("open_folder"),
});

api("state").then(render, (e) => {
  $("main").textContent = e.message;
});
