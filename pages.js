// شاشات المحافظ والالتزامات والتحويش. الأدوات المشتركة في app.js.
const nav = [
    ["home", "الرئيسية", "layout-grid"],
    ["wallets", "فلوسي فين", "wallet"],
    ["bills", "الالتزامات", "calendar-days"],
    ["goals", "التحويش", "target"],
    ["debts", "الأمانات والديون", "users"],
    ["history", "العمليات", "history"],
    ["report", "فلوسي راحت فين", "chart-pie"],
    ["settings", "الإعدادات", "settings"],
  ],
  repeats = { month: "كل شهر", year: "كل سنة", once: "مرة واحدة" },
  debtKinds = {
    trust: ["أمانة معايا", "warn"],
    owe: ["عليّ لحد", "bad"],
    owed: ["ليّ عند حد", "ok"],
  };

const date = (d) =>
    new Date(d + "T12:00").toLocaleDateString("ar-EG-u-nu-latn", {
      day: "numeric",
      month: "long",
      year: d.slice(0, 4) === s.today.slice(0, 4) ? undefined : "numeric",
    }),
  auto = (x) => `<span dir="auto">${esc(x)}</span>`,
  // المحافظ الظاهرة، ومعاها المتشالة لو الحركة القديمة عليها
  walletsWith = (id) => [...s.wallets, ...s.gone.filter((w) => w.id === id)],
  walletName = (id) => esc(walletsWith(id).find((w) => w.id === id).name),
  field = (label, name, v = "", more = 'inputmode="decimal"') =>
    `<label>${label}<input name="${name}" value="${esc(v)}" ${more}></label>`,
  pick = (label, name, list, v) =>
    `<label>${label}<select name="${name}">${options(list, v)}</select></label>`,
  text = 'dir="auto" maxlength="40"';

// يحفظ حركة، ويقفل النافذة، ويعرض رسالة معاها تراجع.
async function move(name, body, message, extra = "") {
  const v = await save(name, body);
  if (!v) return;
  modal.close();
  render();
  toast(message(v) + " " + extra, () => api("undo", { id: v.id }), extra ? 15000 : 8000);
  return v;
}

// يحفظ إعداد (محفظة أو التزام أو هدف)، مع تراجع لو back موجود.
async function change(name, body, message, back) {
  await api(name, body);
  modal.close();
  render();
  toast(message, back || null);
}

// ---------- الشاشات ----------
const pages = {
  wallets: () => {
    const f = s.summary;
    return (
      `<div class="grid"><div class="stack">` +
      card(
        "الحسابات",
        s.wallets
          .map((w) => {
            const prot = isProtected(w.id),
              defSav = isSavingsDefault(w.id),
              badges =
                (prot ? `<span class="badge warn">🔒 ممنوع اللمس</span>` : "") +
                (defSav ? `<span class="badge ok">⭐ التحويش الافتراضي</span>` : "") +
                (w.currency === "USD" ? `<span class="usd-tag">≈ ${usd(w.balance)}</span>` : "");
            return (
              `<div class="wallet-item${prot ? " vault-row" : ""}">` +
              `<div class="wallet-top">` +
              tile(...typeOf(w.type).slice(1)) +
              `<div class="grow"><div class="wallet-name">${auto(w.name)}</div><small dir="auto">${esc(typeOf(w.type)[0])}</small></div>` +
              `<strong class="wallet-bal${w.balance < 0 ? " bad" : ""}">${money(w.balance)}</strong>` +
              `</div>` +
              `<div class="wallet-foot">` +
              (badges ? `<div class="wallet-badges">${badges}</div>` : "") +
              `<div class="wallet-ops">` +
              btn("ظبط الرصيد", "balance", "soft", w.id) +
              `<button type="button" class="plain" data-do="editWallet" data-v="${w.id}" aria-label="عدّل ${esc(w.name)}">${icon("pencil")}</button>` +
              `<button type="button" class="plain" data-do="hideWallet" data-v="${w.id}" aria-label="شيل ${esc(w.name)}">${icon("trash-2")}</button>` +
              `</div></div></div>`
            );
          })
          .join(""),
        `<div class="actions">${btn(icon("arrow-left-right") + "تحويل", "transfer", "soft")}${btn("+ حساب", "editWallet", "plain")}</div>`,
      ) +
      `</div><div class="stack">` +
      card(
        "صافي الثروة (كل اللي معاك)",
        line("", "الحسابات", money(f.wallets)) +
          line("", "الدهب", money(f.stored)) +
          (f.owed ? line("", "ليّ عند ناس", money(f.owed)) : "") +
          (f.held ? line("", "ناقص: أمانات معايا", money(f.held)) : "") +
          (f.owe ? line("", "ناقص: عليّ لناس", money(f.owe)) : "") +
          "<hr>" +
          row("صافي الثروة", `<strong id="all">${money(f.net_worth)}</strong>`) +
          `<small>صافي الثروة يشمل الدهب والمستحقات، ومش هو السيولة المتاحة للصرف.</small>` +
          `<div class="line"><div class="grow"><small>سعر الدولار للعرض السريع</small></div><span class="badge blue">${money(s.usd_rate)}</span>${btn("تعديل", "editUsd", "plain")}</div>`,
      ) +
      card(
        "دهب",
        s.stored
          .map((g) => {
            const old = Math.round((Date.parse(s.today) - Date.parse(g.priced_on)) / 864e5);
            const profitBadge =
              g.profit !== null && g.cost > 0
                ? ` <span class="badge ${g.profit >= 0 ? "ok" : "bad"}">${g.profit >= 0 ? "ربح +" : "خسارة −"}${num(Math.abs(g.profit))} (${((g.profit / g.cost) * 100).toFixed(1)}%)</span>`
                : "";
            return line(
              tile("coins", 0),
              `${auto(g.name)}${profitBadge}<br><small>${num(g.price)} للجرام × <bdi dir="ltr">${g.mg / 1000}</bdi> جرام<br>` +
                (g.buy_price ? `شراء: ${num(g.buy_price)}/جرام · ` : "") +
                `السعر ${old ? "من " + days(old) : "متحدّث النهارده"}</small>`,
              `<strong>${money(g.value)}</strong>${btn("تحديث", "gold", "soft", g.id)}`,
            );
          })
          .join("") || "<small>سجّل الدهب اللي عندك عشان تعرف قيمته. مش بيدخل في المتاح للصرف.</small>",
        btn("+ دهب", "gold", "plain"),
      ) +
      card(
        "حاسبة الزكاة التقديرية",
        `<p><small>نصاب 85 جم عيار 24، وحساب دقيق للحول بالتقويم الهجري مع تفصيل المبلغ الزكوي.</small></p>` +
          (s.zakat_hawl_start
            ? `<small>بداية الحول: ${date(s.zakat_hawl_start)} (${hijriFmt(s.zakat_hawl_start)})</small>`
            : `<small>حدد سعر عيار 24 وتاريخ بداية الحول من الحاسبة.</small>`),
        btn("افتح الحاسبة", "zakatCalc", "soft"),
      ) +
      "</div></div>"
    );
  },

  bills: () => {
    const cd = s.countdown || { due_7: 0, due_30: 0, items: [] };
    const cdText = (n) =>
      n < 0
        ? `متأخر ${days(-n)}`
        : n === 0
          ? "النهارده"
          : n === 1
            ? "بكرة"
            : n > 45
              ? `فاضل ${Math.round(n / 30)} ${Math.round(n / 30) === 2 ? "شهرين" : Math.round(n / 30) <= 10 ? "شهور" : "شهر"}`
              : `فاضل ${days(n)}`;
    return (
      `<div class="stack">` +
      (cd.items.length
        ? card(
            "عدّاد الاشتراكات والالتزامات",
            `<small>خلال 7 أيام: <strong>${money(cd.due_7)}</strong> · خلال 30 يوم: <strong>${money(cd.due_30)}</strong></small>` +
              `<div class="countdown-grid">` +
              cd.items
                .map(
                  (b) =>
                    `<div class="cd-chip${b.days_to_next < 0 ? " late" : b.days_to_next <= 3 ? " soon" : ""}">` +
                    `<strong dir="auto">${esc(b.name)}</strong>` +
                    `<span>${cdText(b.days_to_next)} · ${money(b.amount)}</span>` +
                    `<small>${date(b.next)} · ${b.ends ? "ينتهي " + date(b.ends) : "يتجدد تلقائيًا"}</small>` +
                    `</div>`,
                )
                .join("") +
              `</div>`,
          )
        : "") +
      `<div class="grid"><div class="stack">` +
      card(
        "لسه ما اتدفعش",
        s.unpaid.map(dueLine).join("") || "<small>مفيش حاجة مستحقة قريب</small>",
      ) +
      card(
        "اتدفع الشهر ده",
        s.paid
          .map((p) =>
            line(
              tile("check", 3),
              `${auto(p.name)}<br><small>${p.wallet_id ? `يوم ${date(p.day)} من ${walletName(p.wallet_id)}` : "اتدفع من غير خصم"}</small>`,
              money(p.amount) + btn("غيّر", "changePayment", "plain", p.id),
            ),
          )
          .join("") || "<small>لسه مفيش دفعات</small>",
      ) +
      `</div><div class="stack">` +
    card(
      "المحجوز من الشهر الجاي",
      s.next_month?.items?.length
        ? `<p><small>من ${date(s.next_month.start)} لحد ${date(s.next_month.end)} · ${s.next_month.count} التزام</small></p>` +
          s.next_month.items
            .map((b) =>
              line(
                tile("calendar-days", 1),
                `${auto(b.name)}<br><small>ميعاده ${date(b.due)}</small>`,
                money(b.amount),
              ),
            )
            .join("") +
          "<hr>" +
          row("إجمالي الشهر الجاي", `<strong>${money(s.next_month.total)}</strong>`)
        : "<small>مفيش التزامات متسجلة للشهر الجاي</small>",
    ) +
    card(
      "كل الالتزامات",
      s.bills
        .map((b) =>
          line(
            "",
            `${auto(b.name)}<br><small>${repeats[b.every]} · الجاي ${date(b.next)}${b.ends ? " · لحد " + date(b.ends) : ""}</small>`,
            money(b.amount) +
              `<button type="button" class="plain" data-do="bill" data-v="${b.id}" aria-label="عدّل ${esc(b.name)}">${icon("pencil")}</button>` +
              btn("وقّف", "stopBill", "plain", b.id),
          ),
        )
        .join("") ||
        "<small>ضيف الإيجار والنت والاشتراكات والأقساط، وأي حاجة هتدفعها مرة واحدة</small>",
      btn("+ التزام", "bill", "soft"),
    ) +
    "</div></div></div>"
    );
  },

  goals: () => {
    const savW = s.savings_wallet_id ? s.wallets.find((w) => w.id === s.savings_wallet_id) : null;
    const vaultBanner =
      `<div class="vault-banner">` +
      `<div class="vault-info">${tile("lock", 3)}<div>` +
      (savW
        ? `<strong>مكان التحويش الافتراضي: ${auto(savW.name)}</strong>${isProtected(savW.id) ? ' <span class="badge warn">🔒 ممنوع اللمس</span>' : ""}<br><small>الرصيد الحالي: ${money(savW.balance)}</small>`
        : `<strong>لسه ما حددتش مكان التحويش الافتراضي</strong><br><small>اختار فيزا أو حساب تحويش يتقفل تلقائيًا ويسألك «متأكد؟» لو حاولت تصرف منه.</small>`) +
      `</div></div>` +
      btn(savW ? "تغيير مكان التحويش" : "تحديد مكان التحويش", "pickSavingsWallet", savW ? "soft" : "primary") +
      `</div>`;
    return (
      `<div class="stack">` +
      vaultBanner +
      card(
        "الأهداف والمصاريف الكبيرة",
        s.goals
          .map((g) => {
            const done = g.saved + g.spent + g.gold,
              pct = g.target ? Math.min(100, Math.round((done / g.target) * 100)) : 0;
            return (
              `<div class="goal${g.paused ? " paused" : ""}">` +
              row(
                `<h3>${auto(g.name)}${g.paused ? ' <span class="badge warn">مؤجّل الشهر ده</span>' : ""}</h3>`,
                `<span class="goal-stat">${money(done)} من ${money(g.target)} <span class="badge ok">${pct}%</span></span>`,
              ) +
              barSvg(done, g.target, g.paused ? "muted" : "c3") +
              `<p><small>${g.left ? "فاضل " + money(g.left) : "المبلغ كمل"}` +
              (g.due ? " · الميعاد " + date(g.due) : "") +
              (g.left ? ` · ${money(g.plan)} كل شهر` : "") +
              (g.gold ? ` · الدهب مغطّي ${money(g.gold)}` : "") +
              (g.spent ? ` · اتصرف منه ${money(g.spent)}` : "") +
              `</small></p><div class="actions">` +
              (g.need
                ? btn(`حوّش ${num(g.need)}`, "saveNow", "primary", g.id)
                : g.left && !g.paused
                  ? "<small>✓ تحويشة الشهر ده تمت</small>"
                  : "") +
              (g.left ? btn("مبلغ تاني", "saveOther", "", g.id) : "") +
              (g.saved ? btn("ادفع منه", "payGoal", "soft", g.id) + btn("رجّع فلوس", "takeBack", "", g.id) : "") +
              (g.left ? btn(g.paused ? "شغّل تاني" : "أجّل الشهر ده", "pauseGoal", "plain", g.id) : "") +
              btn("عدّل", "goal", "plain", g.id) +
              btn("اقفل الهدف", "closeGoal", "plain", g.id) +
              "</div></div>"
            );
          })
          .join("") || "<small>ضيف أي مصروف كبير بميعاده، أو هدف زي لابتوب أو سفر بتحويشة كل شهر</small>",
        btn("+ هدف", "goal", "soft"),
      ) +
      savingsAdvisorCard() +
      "<small>التحويش بيحجز الفلوس من المتاح، وبتفضل في حسابك. لو أجّلت هدف، مش هيتخصم من المتاح لآخر الشهر ده بس، وبيرجع لوحده الشهر الجاي.</small></div>"
    );
  },

  debts: () => {
    const f = s.summary;
    const debtCardRow = (d) => {
      const [label, cls] = debtKinds[d.kind];
      return (
        `<div class="debt-item">` +
        row(
          `<div><strong>${auto(d.person)}</strong> <span class="badge ${cls}">${label}</span><br><small>${date(d.day)}${d.note ? " · " + auto(d.note) : ""}</small></div>`,
          `<strong>${money(d.left)}</strong>`,
        ) +
        barSvg(d.paid, d.amount, d.kind === "owed" ? "c3" : d.kind === "trust" ? "c0" : "bad") +
        `<small>${d.paid ? `اتسدّد ${money(d.paid)} من ${money(d.amount)}` : `الإجمالي ${money(d.amount)}`}</small>` +
        `<div class="actions">` +
        (!d.closed
          ? btn(d.kind === "owed" ? "استلام دفعة" : "سداد دفعة", "settleDebt", "soft", d.id) +
            btn("عدّل", "debt", "plain", d.id) +
            btn("اقفل", "closeDebt", "plain", d.id)
          : d.left
            ? btn("افتح تاني", "reopenDebt", "plain", d.id)
            : "") +
        `</div></div>`
      );
    };
    return (
      `<div class="stack">` +
      `<div class="summary-strip">` +
      `<div class="kpi"><small>أمانات معايا (محجوزة من المتاح)</small><strong>${money(f.held)}</strong></div>` +
      `<div class="kpi"><small>عليّ لناس</small><strong class="${f.owe ? "bad" : ""}">${money(f.owe)}</strong></div>` +
      `<div class="kpi"><small>ليّ عند ناس</small><strong>${money(f.owed)}</strong></div>` +
      `</div>` +
      card(
        "الأمانات والديون المفتوحة",
        s.debts.map(debtCardRow).join("") ||
          "<small>سجّل هنا أي أمانة معاك أو فلوس ليك أو عليك، عشان الأمانات تتخصم من المتاح للصرف لوحدها وما تلخبطش أرقامك.</small>",
        btn("+ أمانة / دين", "debt", "soft"),
      ) +
      (s.closed_debts?.length
        ? card("اتقفلت قبل كده", s.closed_debts.map(debtCardRow).join(""))
        : "") +
      `</div>`
    );
  },
};

// ---------- الأزرار ----------
const goalBy = (v) => s.goals.find((g) => g.id === +v);

// اختيار يربط الدهب بالهدف. بيظهر بس لو فيه دهب متسجل.
function goldField(g) {
  if (!s.stored.length && !g?.has_gold) return "";
  const other = s.goals.find((x) => x.has_gold && x.id !== g?.id);
  return (
    `<label class="check"><input type="checkbox" name="gold" ${g?.has_gold ? "checked" : ""}><span>الدهب بتاعي (${money(s.summary.stored)}) جزء من الهدف ده</span></label>` +
    `<small>قيمته بتقلل الباقي عليك، ومش بتتخصم من حساباتك.${other ? ` مربوط دلوقتي بـ«${esc(other.name)}»، وهيتنقل من هناك.` : ""}</small>`
  );
}

function getMinDailyPiasters() {
  try {
    const saved = localStorage.getItem("fekka_min_daily");
    if (saved !== null && saved !== "") {
      const n = Number(saved);
      if (Number.isFinite(n) && n >= 0) return Math.round(n);
    }
  } catch {
    // ignore storage errors
  }
  return Math.max(0, Math.round(((s.summary.daily_avg || 0) * 0.75) / 100)) * 100;
}

function renderSavingsPlanBody(minDailyPiasters) {
  const f = s.summary;
  const need = f.need;
  const freeBefore = f.free_before_goals;
  const daysLeft = Math.max(1, f.days_left);
  const livingReserve = minDailyPiasters * daysLeft;
  const availableForSaving = Math.max(0, freeBefore - livingReserve);
  const canSaveNow = Math.min(need, availableForSaving);
  const surplus = Math.max(0, availableForSaving - need);
  const shortfall = Math.max(0, need - availableForSaving);
  const requiredDaily = Math.floor(Math.max(0, freeBefore - need) / daysLeft);
  const activeGoals = s.goals.filter((g) => g.need > 0 && !g.paused);

  const thirdKpi =
    shortfall > 0
      ? `<div class="plan-kpi"><small>العجز عن خطة الشهر</small><strong class="bad">${money(shortfall)}</strong><small>لتغطية الخطة: ${money(requiredDaily)}/يوم</small></div>`
      : surplus > 0
        ? `<div class="plan-kpi"><small>فائض للتحويش الإضافي</small><strong class="ok-num">+${money(surplus)}</strong><small>زيادة فوق مطلوب الشهر</small></div>`
        : `<div class="plan-kpi"><small>حالة الخطة</small><strong class="ok-num">مظبوطة</strong><small>المتاح = المطلوب تمامًا</small></div>`;

  const kpis =
    `<div class="plan-kpis">` +
    `<div class="plan-kpi"><small>محجوز لمصروفك (${days(daysLeft)})</small><strong>${money(livingReserve)}</strong><small>${money(minDailyPiasters)}/يوم${f.daily_avg > 0 ? ` · معدلك ${money(f.daily_avg)}` : ""}</small></div>` +
    `<div class="plan-kpi"><small>المتاح للتحويش بالميزانية دي</small><strong>${money(availableForSaving)}</strong><small>مطلوب الأهداف: ${money(need)}</small></div>` +
    thirdKpi +
    `</div>`;

  const statusHtml =
    need === 0
      ? `<div class="plan-status">مفيش تحويشات مطلوبة الشهر ده — بمصروف ${money(minDailyPiasters)}/يوم هيتبقى معاك <strong>${money(availableForSaving)}</strong> للتحويش الإضافي.</div>`
      : shortfall > 0
        ? `<div class="plan-status warn">بمصروف ${money(minDailyPiasters)}/يوم هتحجز ${money(livingReserve)} لباقي ${days(daysLeft)}، وهيتبقى للتحويش ${money(availableForSaving)} بس (عجز <strong>${money(shortfall)}</strong>). لتغطية المطلوب كامل، قلّل مصروفك لـ <strong>${money(requiredDaily)}/يوم</strong> أو رحّل الفرق للشهر الجاي.</div>`
        : surplus > 0
          ? `<div class="plan-status">ممتاز! بمصروف ${money(minDailyPiasters)}/يوم هتغطي تحويشة الشهر كامل (${money(need)}) وهيفضل معاك فائض <strong>${money(surplus)}</strong> تقدر تزوّد بيه تحويش هدف أو تشغّل بيه هدف مؤجّل.</div>`
          : `<div class="plan-status">مظبوط تمامًا! بمصروف ${money(minDailyPiasters)}/يوم هتغطي تحويشة الشهر كامل (${money(need)}).</div>`;

  const fixed = new Set(["فواتير", "اشتراكات", "صحة"]);
  const allMonth = (s.month_cats || []).filter((c) => c.total > 0);
  const disc = allMonth.filter((c) => !fixed.has(c.name));
  const topCats = (disc.length ? disc : allMonth).slice(0, 3);
  let trimBlock = "";
  if (topCats.length) {
    const tips = topCats.map((c) => {
      const cut = Math.round(c.total * 0.25);
      return { c, cut };
    });
    const totalTrim = tips.reduce((a, x) => a + x.cut, 0);
    const perDayTrim = Math.round(totalTrim / Math.max(1, f.days_total));
    trimBlock =
      `<div class="plan-block"><h3>فين تقلّل الصرف؟</h3>` +
      tips
        .map(
          ({ c, cut }) =>
            `<div class="plan-tip"><span>قلّل «${auto(c.name)}» 25% <small>(صرفت ${money(c.total)})</small></span><strong>توفّر ≈ ${money(cut)}</strong></div>`,
        )
        .join("") +
      `<small>${tips.length === 1 ? "لو طبّقت ده" : "الإجمالي لو طبّقتهم"}: توفّر ≈ <strong>${money(totalTrim)}</strong> في الشهر (حوالي ${money(perDayTrim)}/يوم).</small></div>`;
  }

  let catchupBlock = "";
  if (shortfall > 0 && activeGoals.length) {
    let allocated = 0;
    const items = activeGoals.map((g, idx) => {
      const rawAlloc =
        idx === activeGoals.length - 1
          ? canSaveNow - allocated
          : Math.round((canSaveNow * g.need) / need);
      const alloc = Math.max(0, Math.min(g.need, rawAlloc));
      allocated += alloc;
      const gap = g.need - alloc;
      return { g, alloc, gap };
    });
    catchupBlock =
      `<div class="plan-block"><h3>تعويض الشهر الجاي</h3>` +
      items
        .filter((x) => x.gap > 0)
        .map(({ g, alloc, gap }) => {
          // هدف بميعاد: ده بالظبط اللي core.goals هيحسبه الشهر الجاي. من غير ميعاد: التحويشة ثابتة والنقص فوقها
          const rest = Math.max(0, g.left - alloc);
          const nextMonth = g.months_left
            ? Math.ceil(rest / (Math.max(1, g.months_left - 1) * 100)) * 100
            : Math.min(rest, g.plan + gap);
          return (
            `<div class="plan-catchup-row">` +
            `<div class="grow"><strong>${auto(g.name)}</strong><br>` +
            `<small>بدل ${money(g.plan)} ← <strong>${money(nextMonth)}</strong> ${g.months_left > 2 ? "كل شهر من الشهر الجاي" : "الشهر الجاي"}` +
            `</small></div>` +
            (alloc > 0
              ? btn(`حوّش ${num(alloc)}`, "savePlanGoal", "soft", `${g.id}:${alloc}`)
              : `<span class="badge warn">أجّله الشهر ده</span>`) +
            `</div>`
          );
        })
        .join("") +
      `</div>`;
  }

  return kpis + statusHtml + trimBlock + catchupBlock;
}

function savingsAdvisorCard() {
  const minDaily = getMinDailyPiasters();
  return card(
    "هتحوش إزاي؟",
    `<label class="plan-input-row"><span>أقل مصروف يومي محتاجه (ج.م/يوم)</span>` +
      `<input id="planMinDaily" inputmode="decimal" autocomplete="off" value="${minDaily / 100}"></label>` +
      `<div id="planBody">${renderSavingsPlanBody(minDaily)}</div>`,
  );
}

function saveForm(g, back, prefillAmount = null) {
  if (back) {
    return form(
      `رجّع فلوس من ${esc(g.name)}`,
      amountField +
        `<div id="dipPreview" class="dip-box" data-goal="${g.id}" hidden></div>` +
        `<label class="check"><input type="checkbox" name="emergency" required><span>أيوه، ده ظرف طارئ أو ضرورة فعلًا</span></label>` +
        field("التاريخ", "day", s.today, `type="date" required max="${s.today}"`) +
        `<small>المتحوّش ${money(g.saved)}. الفلوس هترجع للمتاح للصرف.</small>`,
      "رجّع",
      (v) =>
        move("save", { goal_id: g.id, amount: v.amount, day: v.day, back: true }, (r) =>
          `رجع ${money(r.amount)} للمتاح`,
        ),
    );
  }
  const defaultTo =
    (s.savings_wallet_id && s.wallets.some((w) => w.id === s.savings_wallet_id)
      ? s.savings_wallet_id
      : s.wallets.find((w) => isProtected(w.id))?.id) || s.wallets[0]?.id;
  const toList = s.wallets.map((w) => ({
    id: w.id,
    name:
      walletOption(w) + (isSavingsDefault(w.id) ? " ⭐ (الافتراضي)" : ""),
  }));
  const fromList = [
    { id: "", name: "لأ، الفلوس هناك بالفعل (حجز بدون تحويل)" },
    ...s.wallets.map((w) => ({ id: w.id, name: walletOption(w) })),
  ];
  form(
    `حوّش في ${esc(g.name)}`,
    field("المبلغ بالجنيه", "amount", prefillAmount ? prefillAmount / 100 : "") +
      pick("هتحوّش فين؟", "to_wallet_id", toList, defaultTo) +
      (s.savings_wallet_id
        ? ""
        : `<small>لسه ما حددتش مكان تحويش افتراضي — حدده من فوق عشان يطلعلك هنا تلقائيًا.</small>`) +
      pick("تنقل الفلوس من حساب تاني؟ (اختياري)", "from_wallet_id", fromList, "") +
      `<small>لو هتحوّل الفلوس فعليًا من حساب صرف لمكان التحويش، اختاره فوق. لو الفلوس هناك بالفعل سيبه بدون تحويل.</small>` +
      field("التاريخ", "day", s.today, `type="date" required max="${s.today}"`),
    "حوّش",
    async (v) => {
      const checked = await api("check", { amount: v.amount });
      const toId = +v.to_wallet_id;
      const fromId = v.from_wallet_id ? +v.from_wallet_id : null;
      const toW = s.wallets.find((w) => w.id === toId);
      const defSavW = s.savings_wallet_id ? s.wallets.find((w) => w.id === s.savings_wallet_id) : null;
      const doSave = async () => {
        const res = await save("save", {
          goal_id: g.id,
          amount: v.amount,
          day: v.day,
          back: false,
          to_wallet_id: toId,
          from_wallet_id: fromId && fromId !== toId ? fromId : null,
        });
        if (!res) return;
        modal.close();
        render();
        toast(
          res.transfer_id
            ? `اتحوّش ${money(res.amount)} واتنقل إلى «${esc(toW.name)}» `
            : `اتحوّش ${money(res.amount)} في «${esc(toW.name)}» `,
          async () => {
            await api("undo", { id: res.id });
            if (res.transfer_id) await api("undo", { id: res.transfer_id });
          },
        );
      };
      const maybeGuardFrom = () => {
        if (fromId && fromId !== toId && isProtected(fromId)) {
          return guardProtected(
            fromId,
            `هتحوّل <strong>${money(checked.amount)}</strong> إلى «${esc(toW.name)}».`,
            doSave,
          );
        }
        return doSave();
      };
      if (defSavW && toId !== defSavW.id) {
        return form(
          "متأكد تحوّش بره المكان الافتراضي؟",
          `<div class="guard-box">أنت اخترت تحوّش <strong>${money(checked.amount)}</strong> في «${esc(toW.name)}» بدل مكان التحويش الافتراضي «${esc(defSavW.name)}».</div>` +
            `<label class="check"><input type="checkbox" name="confirm_alt" required><span>متأكد إني عايز أحوّش في الحساب ده بدل الافتراضي</span></label>`,
          "أيوه، حوّش هنا",
          () => maybeGuardFrom(),
          btn("لأ، ارجع", "close"),
        );
      }
      return maybeGuardFrom();
    },
  );
}

document.addEventListener("input", (e) => {
  if (e.target.id === "planMinDaily") {
    const body = $("#planBody");
    if (!body) return;
    const raw = e.target.value.trim();
    const parsed = raw ? evalPreview(raw) : { val: 0 };
    if (!parsed) return;
    const piasters = Math.max(0, Math.round(parsed.val * 100));
    try {
      localStorage.setItem("fekka_min_daily", String(piasters));
    } catch {
      // ignore storage errors
    }
    body.innerHTML = renderSavingsPlanBody(piasters);
    return;
  }
  if (e.target.name !== "amount") return;
  const box = $("#dipPreview");
  if (!box) return;
  const g = goalBy(box.dataset.goal);
  const p = evalPreview(e.target.value);
  if (!g || !p || p.val <= 0) {
    box.hidden = true;
    return;
  }
  const amt = Math.round(p.val * 100);
  if (amt > g.saved) {
    box.innerHTML = `المتحوّش ${money(g.saved)} بس.`;
  } else if (g.due && g.months_left) {
    // نفس حساب core.goals بعد السحبة: السحب بينقّص المتحوّش، وبينقّص المتحوّش في الشهر ده كمان
    const raw = Math.max(0, g.target - g.saved - g.spent + amt),
      left = raw - (g.has_gold ? Math.min(raw, s.summary.stored) : 0),
      month = Math.max(0, g.month - amt),
      plan = Math.ceil((left + month) / (g.months_left * 100)) * 100,
      need = g.paused ? 0 : Math.min(left, Math.max(0, plan - month));
    box.innerHTML =
      `بعد السحبة، الباقي عليك الشهر ده ${money(need)} بدل ${money(g.need)}` +
      (plan === g.plan ? "." : `، وتحويشة كل شهر ${money(plan)} بدل ${money(g.plan)}.`);
  } else if (g.monthly) {
    const extraDays = Math.ceil((amt / g.monthly) * 30);
    box.innerHTML = `السحبة دي هتأخّر هدف «${esc(g.name)}» حوالي ${days(extraDays)} إضافية.`;
  } else {
    box.hidden = true;
    return;
  }
  box.hidden = false;
});

const hijriFmt = (iso) => {
  try {
    return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(iso + "T12:00"));
  } catch {
    return iso;
  }
};

function nextHijriHawl(startIso) {
  try {
    const start = new Date(startIso + "T12:00");
    const fmtParts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    const getP = (d) => {
      const m = Object.fromEntries(fmtParts.formatToParts(d).map((p) => [p.type, Number(p.value)]));
      return [m.year, m.month, m.day];
    };
    const [sy, sm, sd] = getP(start);
    const ty = sy + 1;
    const cur = new Date(start.getTime() + 350 * 86400000);
    for (let i = 0; i < 12; i++) {
      const [cy, cm, cd] = getP(cur);
      if (cy === ty && ((cm === sm && cd >= sd) || cm > sm)) {
        return cur.toISOString().slice(0, 10);
      }
      cur.setDate(cur.getDate() + 1);
    }
    return cur.toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

function updateZakatPreview() {
  const res = $("#zakatResult");
  if (!res) return;
  const f = s.summary;
  const g24Val = evalPreview($("dialog [name=gold_24_price]")?.value || "");
  const g24 = g24Val && g24Val.val > 0 ? Math.round(g24Val.val * 100) : 0;
  const incOwed = $("dialog [name=inc_owed]")?.checked;
  const subOwe = $("dialog [name=sub_owe]")?.checked;
  const zakatable = Math.max(0, f.wallets + f.stored - f.held + (incOwed ? f.owed : 0) - (subOwe ? f.owe : 0));
  const nisab = g24 * 85;
  const hawl = $("dialog [name=hawl_start]")?.value || "";
  const hawlMeta = $("#hawlMeta");
  if (hawlMeta) {
    if (hawl) {
      const doneIso = nextHijriHawl(hawl);
      const doneLeft = doneIso ? Math.round((Date.parse(doneIso) - Date.parse(s.today)) / 864e5) : null;
      hawlMeta.textContent =
        `هجريًا: ${hijriFmt(hawl)}` +
        (doneIso
          ? ` · تمام الحول: ${hijriFmt(doneIso)} (${date(doneIso)})` +
            (doneLeft > 0 ? ` — باقي ${days(doneLeft)}` : " — تم الحول")
          : "");
    } else {
      hawlMeta.textContent = "اختر تاريخ بلوغ المال للنصاب لحساب تمام الحول هجريًا.";
    }
  }
  if (!nisab) {
    res.innerHTML = row("المبلغ الزكوي", `<strong>${money(zakatable)}</strong>`) + `<small>اكتب سعر جرام عيار 24 لحساب النصاب.</small>`;
    return;
  }
  if (zakatable < nisab) {
    res.innerHTML =
      row("نصاب 85 جم عيار 24", money(nisab)) +
      row("المبلغ الزكوي", `<strong>${money(zakatable)}</strong>`) +
      `<small>أقل من النصاب بـ ${money(nisab - zakatable)} (لا زكاة واجبة حاليًا).</small>`;
  } else {
    const due = Math.round(zakatable * 0.025);
    res.innerHTML =
      row("نصاب 85 جم عيار 24", money(nisab)) +
      row("المبلغ الزكوي", `<strong>${money(zakatable)}</strong>`) +
      `<hr>` +
      row("الزكاة التقديرية (2.5% عند تمام الحول)", `<strong>${money(due)}</strong>`);
  }
}

document.addEventListener("input", (e) => {
  if (["gold_24_price", "hawl_start"].includes(e.target.name)) updateZakatPreview();
});
document.addEventListener("change", (e) => {
  if (["gold_24_price", "hawl_start", "inc_owed", "sub_owe"].includes(e.target.name)) updateZakatPreview();
});

Object.assign(actions, {
  editUsd: () =>
    form(
      "سعر الدولار للعرض السريع",
      field("سعر الدولار بالجنيه", "rate", s.usd_rate / 100) +
        `<div class="rate-bar">${btn("جلب السعر الاسترشادي الآن", "pullUsdRate", "soft")}</div>` +
        `<small id="rateMeta">سعر عالمي استرشادي — راجعه وعدّله حسب السعر الفعلي في مصر قبل الحفظ.</small>`,
      "احفظ",
      (f) => change("usd_rate", { rate: f.rate }, "سعر الدولار اتحدّث"),
    ),
  pullUsdRate: async () => {
    const meta = $("#rateMeta");
    if (meta) meta.textContent = "جاري جلب السعر…";
    const r = await api("fetch_rates");
    if (!r.usd) throw Error("ما قدرناش نجيب سعر الدولار دلوقتي");
    $("dialog [name=rate]").value = String(r.usd);
    if (meta) meta.textContent = `سعر استرشادي (${r.source}) · ${r.fetched_at.replace("T", " ")} — راجعه قبل الحفظ`;
  },
  pullGoldRate: async (karat) => {
    const meta = $("#rateMeta");
    if (meta) meta.textContent = "جاري جلب السعر…";
    const r = await api("fetch_rates");
    const val = r["gold_" + karat];
    if (!val) throw Error("ما قدرناش نجيب سعر الدهب دلوقتي");
    const inp = $("dialog [name=price]") || $("dialog [name=gold_24_price]");
    if (inp) inp.value = String(val);
    if (meta) meta.textContent = `سعر عالمي استرشادي عيار ${karat} (${r.source}) · ${r.fetched_at.replace("T", " ")} — قد يختلف عن الصاغة`;
    updateZakatPreview();
  },
  zakatCalc: () => {
    const f = s.summary;
    const saved24 = s.gold_24_price ? s.gold_24_price / 100 : "";
    const def24 = saved24 || (s.stored[0] ? Math.round((s.stored[0].price / 100) * (24 / 21)) : "");
    form(
      "حاسبة الزكاة التقديرية",
      field("سعر جرام الذهب عيار 24 (ج.م)", "gold_24_price", def24) +
        `<div class="rate-bar">${btn("جلب سعر 24 استرشادي", "pullGoldRate", "soft", "24")}</div>` +
        `<small id="rateMeta">نصاب الزكاة = 85 جرام عيار 24. راجع سعر الصاغة الفعلي قبل الحفظ.</small>` +
        field("تاريخ بلوغ النصاب (بداية الحول)", "hawl_start", s.zakat_hawl_start || "", 'type="date"') +
        `<small id="hawlMeta"></small>` +
        `<div class="zakat-box">` +
        row("الحسابات النقدية", money(f.wallets)) +
        row("الذهب المدّخر", money(f.stored)) +
        (f.held ? row("ناقص: أمانات معايا", money(f.held)) : "") +
        `<label class="check"><input type="checkbox" name="inc_owed" checked><span>إدراج المستحقات المرجوة ليّ (${money(f.owed)})</span></label>` +
        `<label class="check"><input type="checkbox" name="sub_owe" checked><span>خصم الديون اللي عليّ (${money(f.owe)})</span></label>` +
        `</div>` +
        `<div id="zakatResult" class="zakat-box"></div>` +
        `<div class="zakat-warn">حاسبة تقديرية استرشادية فقط؛ في تفاصيل الحلي والديون وتغيّر المال خلال الحول راجع دار الإفتاء أو أهل العلم.</div>`,
      "احفظ سعر 24 وتاريخ الحول",
      (v) =>
        change(
          "zakat_settings",
          { gold_24_price: v.gold_24_price, hawl_start: v.hawl_start },
          "اتحفظت إعدادات حاسبة الزكاة",
        ),
    );
    updateZakatPreview();
  },
  pickSavingsWallet: () => {
    const wList = [{ id: "", name: "بدون مكان تحويش افتراضي" }, ...s.wallets];
    form(
      "تحديد مكان التحويش الافتراضي",
      pick("الحساب أو الفيزا المخصصة للتحويش", "savings_wallet_id", wList, s.savings_wallet_id || "") +
        `<label class="check"><input type="checkbox" name="protect_savings" checked><span>اقفل الحساب ده (ممنوع اللمس 🔒)</span></label>` +
        `<small>أي محاولة صرف أو تحويل خارجي من حساب مقفول هتطلعلك تحذير إجباري «متأكد؟».</small>`,
      "احفظ",
      (f) =>
        change(
          "wallet_protection",
          {
            savings_wallet_id: f.savings_wallet_id ? +f.savings_wallet_id : "",
            protect_savings: !!f.protect_savings,
          },
          f.savings_wallet_id ? "اتحدد مكان التحويش الافتراضي" : "اتلغى مكان التحويش الافتراضي",
        ),
    );
  },
  transfer: () => {
    if (s.wallets.length < 2) throw Error("ضيف حساب تاني الأول");
    const safeFrom = s.wallets.find((w) => !isProtected(w.id))?.id || wallet;
    const defaultTo =
      (s.savings_wallet_id && s.savings_wallet_id !== safeFrom
        ? s.savings_wallet_id
        : s.wallets.find((w) => w.id !== safeFrom)?.id) || s.wallets[0].id;
    form(
      "تحويل بين حساباتك",
      pick("من", "from", s.wallets.map((w) => ({ id: w.id, name: walletOption(w) })), safeFrom) +
        pick("إلى", "to", s.wallets.map((w) => ({ id: w.id, name: walletOption(w) })), defaultTo) +
        amountField +
        field("التاريخ", "day", s.today, `type="date" required max="${s.today}"`) +
        "<small>لو فيه رسوم تحويل، سجّلها كمصروف.</small>",
      "حوّل",
      (v) =>
        guardProtected(
          +v.from,
          `هتحوّل <strong>${esc(v.amount)} ج.م</strong> إلى «${walletName(+v.to)}».`,
          () =>
            move(
              "transfer",
              { wallet_id: +v.from, to_id: +v.to, amount: v.amount, day: v.day },
              () => "التحويل اتسجّل",
            ),
        ),
    );
    $("dialog [name=amount]").focus();
  },
  balance: (v) => {
    const w = s.wallets.find((x) => x.id === +v);
    form(
      `ظبط رصيد ${esc(w.name)}`,
      `<p>المسجّل ${money(w.balance)}</p>${field("الرصيد الفعلي (اكتب 0 لتصفير الحساب)", "amount", "", 'inputmode="decimal" placeholder="0"')}` +
        `<div class="actions">${btn("تصفير الرصيد (0)", "zeroBalance", "soft")}</div>` +
        field("سبب الفرق (اختياري)", "note", "", 'dir="auto" maxlength="120" placeholder="مثلاً: مصاريف كاش منسية"') +
        `<label class="check"><input type="checkbox" name="as_opening"><span>ده رصيد افتتاحي (ما يتحسبش «غير معروف» في التقرير)</span></label>` +
        `<small>لو مش رصيد افتتاحي، الفرق هيتسجّل «غير معروف» في التقرير.</small>`,
      "اظبط",
      async (f) => {
        const r = await save("balance", {
          wallet_id: w.id,
          amount: f.amount,
          note: f.note,
          as_opening: !!f.as_opening,
        });
        if (!r) return;
        modal.close();
        render();
        if (!r.diff) return toast("الرصيد مظبوط من غير فرق", null);
        toast(`الفرق ${money(Math.abs(r.diff))} ${r.diff < 0 ? "ناقص" : "زيادة"} `, () => api("undo", { id: r.id }));
      },
    );
  },
  zeroBalance: () => {
    const inp = $("dialog [name=amount]");
    if (inp) {
      inp.value = "0";
      inp.focus();
    }
    const op = $("dialog [name=as_opening]");
    if (op) op.checked = false;
  },
  hideWallet: (v) =>
    change("hide_wallet", { id: +v, hidden: true }, "الحساب اتشال ", () =>
      api("hide_wallet", { id: +v, hidden: false }),
    ),
  gold: (v) => {
    const g = s.stored.find((x) => x.id === +v);
    form(
      g ? "تحديث الدهب" : "سجّل دهب",
      field("الاسم", "name", g?.name || "دهب عيار 21", text) +
        field("الوزن بالجرام", "grams", g ? g.mg / 1000 : "") +
        field("سعر بيع الجرام النهارده", "price", g ? g.price / 100 : "") +
        field("سعر شراء الجرام (اختياري، لحساب الربح)", "buy_price", g?.buy_price ? g.buy_price / 100 : "") +
        `<div class="rate-bar"><small>جلب سعر استرشادي:</small>${btn("24", "pullGoldRate", "soft", "24")}${btn("21", "pullGoldRate", "soft", "21")}${btn("18", "pullGoldRate", "soft", "18")}</div>` +
        `<small id="rateMeta">سعر عالمي استرشادي — قد يختلف عن سعر الصاغة في مصر. راجعه قبل الحفظ.</small>` +
        "<small>ده اللي عندك فعلًا، ومش هيتخصم من أي حساب.</small>",
      "احفظ",
      (f) => change("gold", { ...f, id: g?.id }, "الدهب اتسجّل"),
      g ? btn("امسح الدهب ده", "dropGold", "plain", g.id) : "",
    );
    if (g) $("dialog [name=price]").select();
  },
  dropGold: (v) => {
    const g = s.stored.find((x) => x.id === +v);
    popup(
      `تمسح ${esc(g.name)}؟`,
      `<p>هيتشال من «كل اللي معاك»، ومفيش تراجع.</p><span class="bad" role="alert"></span><div class="actions">${btn("امسح", "dropGoldNow", "primary", v)}${btn("لأ", "close")}</div>`,
    );
  },
  dropGoldNow: (v) => change("drop_gold", { id: +v }, "الدهب اتمسح"),

  pay: (v) => {
    const [id, due] = v.split(" "),
      b = s.unpaid.find((x) => x.id === +id && x.due === due),
      older = s.unpaid.filter((x) => x.id === b.id && x.due < due).length,
      from = s.wallets.map((w) => ({ id: w.id, name: walletOption(w) }));
    form(
      `دفعت ${esc(b.name)}؟`,
      field("المبلغ اللي اتدفع", "amount", b.amount / 100) +
        field("رسوم أو زيادة إضافية (اختياري)", "fee", "", 'inputmode="decimal" placeholder="0"') +
        pick("من حساب", "wallet", from, s.wallets.some((w) => w.id === b.wallet_id) ? b.wallet_id : wallet) +
        field("التاريخ", "day", s.today, `type="date" required max="${s.today}"`),
      "أيوه، دفعت",
      (f) =>
        guardProtected(
          +f.wallet,
          `هتدفع التزام «${esc(b.name)}» بمبلغ <strong>${esc(f.amount)} ج.م</strong>.`,
          () =>
            move(
              "pay",
              { bill_id: b.id, due, amount: f.amount, fee: f.fee, wallet_id: +f.wallet, day: f.day },
              (r) => `اتدفع ${esc(b.name)} ${money(r.amount)} من ${walletName(+f.wallet)}`,
            ),
        ),
      `<div class="paid-before"><small>دفعته قبل كده؟ اقفله من غير ما يتخصم من أي حساب.</small>` +
        btn("دفعته قبل كده، من غير خصم", "paidBefore", "soft", v) +
        (older ? btn(`هو وكل اللي قبله (${older + 1})، من غير خصم`, "paidBefore", "soft", v + " all") : "") +
        `</div>` +
        btn("لأ", "close"),
    );
  },
  paidBefore: (v) => {
    const [id, due, all] = v.split(" "),
      list = s.unpaid.filter((x) => x.id === +id && (x.due === due || (all && x.due < due))),
      dues = list.map((x) => x.due),
      key = crypto.randomUUID();
    return change(
      "paid_before",
      { id: key, bill_id: +id, dues },
      `${esc(list[0].name)}: ${dues.length > 1 ? dues.length + " مواعيد اتقفلت" : "الميعاد اتقفل"} من غير خصم `,
      () => api("undo_batch", { ids: dues.map((d) => key + "-" + d) }),
    );
  },
  changePayment: (id) => {
    const p = s.paid.find((x) => x.id === id);
    if (!p) throw Error("الدفعة مش في الشهر ده");
    if (!p.wallet_id)
      return popup(
        esc(p.name),
        `<p>متقفل من غير خصم من أي حساب.</p><span class="bad" role="alert"></span><div class="actions">${btn("رجّعه غير مدفوع", "unpay", "soft", id)}${btn("لأ", "close")}</div>`,
      );
    form(
      `دفعة ${esc(p.name)}`,
      field("المبلغ اللي اتدفع", "amount", p.amount / 100) + pick("من حساب", "wallet", walletsWith(p.wallet_id), p.wallet_id),
      "احفظ",
      (f) => change("change_payment", { id, amount: f.amount, wallet_id: +f.wallet }, "الدفعة اتعدّلت"),
      btn("ما اتدفعتش، رجّعها", "unpay", "plain", id),
    );
  },
  unpay: (id) => change("undo", { id }, "الالتزام رجع غير مدفوع"),
  bill: (v) => {
    const b = s.bills.find((x) => x.id === +v),
      wList = [{ id: "", name: "الحساب المختار وقت الدفع" }, ...s.wallets];
    form(
      b ? "عدّل الالتزام" : "التزام جديد",
      field("الاسم", "name", b?.name, text) +
        field("المبلغ بالجنيه", "amount", b ? b.amount / 100 : "") +
        pick("بيتكرر", "every", Object.entries(repeats).map(([id, name]) => ({ id, name })), b?.every || "month") +
        field("أول ميعاد دفع", "due", b?.due || s.today, 'type="date" required') +
        (b ? "" : "<small>اكتب أول ميعاد لسه ما دفعتوش. لو كتبت تاريخ قديم، كل ميعاد فات هيظهر «متأخر».</small>") +
        field("آخر ميعاد (اختياري، للأقساط)", "ends", b?.ends || "", 'type="date"') +
        pick("النوع", "cat", s.all_cats || s.cats, b?.cat_id || 7) +
        pick("الحساب الافتراضي", "wallet_id", wList, b?.wallet_id || ""),
      b ? "احفظ" : "ضيف",
      (f) =>
        change(
          "bill",
          {
            name: f.name,
            amount: f.amount,
            every: f.every,
            due: f.due,
            ends: f.ends,
            cat_id: +f.cat,
            wallet_id: f.wallet_id ? +f.wallet_id : null,
            id: b?.id,
          },
          b ? "الالتزام اتعدّل" : "الالتزام اتضاف",
        ),
    );
  },
  stopBill: (v) => {
    const b = s.bills.find((x) => x.id === +v);
    return change("stop_bill", { id: b.id }, `وقّفنا ${esc(b.name)} `, () =>
      api("bill", { ...b, amount: String(b.amount / 100) }),
    );
  },

  goal: (v) => {
    const g = goalBy(v);
    form(
      g ? "عدّل الهدف" : "هدف جديد",
      field("الاسم", "name", g?.name, text) +
        field("المطلوب بالجنيه", "target", g ? g.target / 100 : "") +
        pick(
          "هتحوّش إزاي؟",
          "how",
          [
            { id: "due", name: "ليه ميعاد، واحسبلي كل شهر كام" },
            { id: "monthly", name: "مبلغ ثابت كل شهر" },
          ],
          g?.monthly ? "monthly" : "due",
        ) +
        field("ميعاد الدفع", "due", g?.due || "", 'type="date"') +
        field("التحويشة كل شهر", "monthly", g?.monthly ? g.monthly / 100 : "") +
        (g
          ? ""
          : field("متحوّش منه كام دلوقتي؟", "saved", "", 'inputmode="decimal" placeholder="0"') +
            "<small>المتحوّش ده جزء من الفلوس اللي في حساباتك، وهيتحجز من المتاح.</small>") +
        goldField(g),
      g ? "احفظ" : "ضيف",
      (f) =>
        change(
          "goal",
          {
            name: f.name,
            target: f.target,
            saved: f.saved,
            id: g?.id,
            due: f.how === "due" ? f.due : "",
            monthly: f.how === "monthly" ? f.monthly : "",
            gold: !!f.gold,
          },
          g ? "الهدف اتعدّل" : "الهدف اتضاف",
        ),
    );
    const show = () => {
      const how = $("dialog [name=how]").value;
      for (const n of ["due", "monthly"])
        $(`dialog [name=${n}]`).closest("label").hidden = n !== how;
    };
    $("dialog [name=how]").onchange = show;
    show();
  },
  saveNow: (v) => {
    const g = goalBy(v);
    return saveForm(g, false, g.need);
  },
  savePlanGoal: (v) => {
    const [gid, amt] = String(v).split(":");
    return saveForm(goalBy(gid), false, +amt);
  },
  saveOther: (v) => saveForm(goalBy(v), false),
  takeBack: (v) => saveForm(goalBy(v), true),
  payGoal: (v) => {
    const g = goalBy(v);
    const wList = s.wallets.map((w) => ({ id: w.id, name: walletOption(w) }));
    form(
      `ادفع من ${esc(g.name)}`,
      `<p>المتحوّش ${money(g.saved)}</p>` +
        field("المبلغ اللي اتدفع", "amount", g.saved / 100) +
        pick("من حساب", "wallet", wList, wallet) +
        pick("النوع", "cat", s.all_cats || s.cats, 9) +
        field("التاريخ", "day", s.today, `type="date" required max="${s.today}"`),
      "دفعت",
      (f) =>
        guardProtected(
          +f.wallet,
          `هتدفع لهدف «${esc(g.name)}» بمبلغ <strong>${esc(f.amount)} ج.م</strong> من الحساب المحمي.`,
          () =>
            move(
              "pay_goal",
              { goal_id: g.id, amount: f.amount, wallet_id: +f.wallet, cat_id: +f.cat, day: f.day, note: g.name },
              () => "الدفع اتسجّل من المتحوّش",
            ),
        ),
    );
  },
  pauseGoal: (v) => {
    const g = goalBy(v);
    return change(
      "pause_goal",
      { id: g.id, paused: !g.paused },
      g.paused ? `رجّعنا ${esc(g.name)} لحسبة المتاح ` : `أجّلنا ${esc(g.name)} الشهر ده `,
      () => api("pause_goal", { id: g.id, paused: g.paused }),
    );
  },
  closeGoal: (v) => {
    const g = goalBy(v);
    return change(
      "close_goal",
      { id: g.id, closed: true },
      `قفلنا ${esc(g.name)}${g.saved ? `، ورجع ${money(g.saved)} للمتاح` : ""} `,
      () => api("close_goal", { id: g.id, closed: false }),
    );
  },

  debt: (v) => {
    const d = [...s.debts, ...(s.closed_debts || [])].find((x) => x.id === +v);
    const wList = [{ id: "", name: "لأ، الرصيد متظبّط بالفعل" }, ...s.wallets];
    form(
      d ? "عدّل الأمانة / الدين" : "أمانة أو دين جديد",
      field("الشخص أو الجهة", "person", d?.person || "", text) +
        pick(
          "النوع",
          "kind",
          Object.entries(debtKinds).map(([id, [name]]) => ({ id, name })),
          d?.kind || "trust",
        ) +
        field("المبلغ بالجنيه", "amount", d ? d.amount / 100 : "") +
        field("التاريخ", "day", d?.day || s.today, `type="date" required max="${s.today}"`) +
        field("ملاحظة (اختياري)", "note", d?.note || "", 'dir="auto" maxlength="200"') +
        (d
          ? d.linked
            ? "<small>المبلغ هيتعدّل في رصيد الحساب كمان.</small>"
            : ""
          : pick("الفلوس دخلت/خرجت من حساب دلوقتي؟", "wallet_id", wList, "") +
            "<small>«أمانة معايا» بتتحجز تلقائيًا من المتاح للصرف عشان ما تتلخبطش بفلوسك.</small>"),
      d ? "احفظ" : "ضيف",
      async (f) => {
        if (!d && f.wallet_id) {
          return move(
            "debt",
            { person: f.person, kind: f.kind, amount: f.amount, day: f.day, note: f.note, wallet_id: +f.wallet_id },
            () => "الأمانة / الدين اتسجّل واتعدّل رصيد الحساب",
          );
        }
        return change(
          "debt",
          { debt_id: d?.id, person: f.person, kind: f.kind, amount: f.amount, day: f.day, note: f.note },
          d ? "السجل اتعدّل" : "السجل اتضاف",
        );
      },
    );
  },
  settleDebt: (v) => {
    const d = s.debts.find((x) => x.id === +v);
    const wList = [{ id: "", name: "لأ، ما تعدّلش رصيد حساب" }, ...s.wallets];
    form(
      `${d.kind === "owed" ? "استلام من" : "سداد لـ"} ${esc(d.person)}`,
      `<p>الباقي ${money(d.left)}</p>` +
        field("المبلغ", "amount", d.left / 100) +
        field("التاريخ", "day", s.today, `type="date" required max="${s.today}"`) +
        pick("عدّل رصيد حساب؟", "wallet_id", wList, ""),
      "سجّل",
      async (f) => {
        const res = await save("settle_debt", {
          debt_id: d.id,
          amount: f.amount,
          day: f.day,
          wallet_id: f.wallet_id ? +f.wallet_id : null,
        });
        if (!res) return;
        modal.close();
        render();
        toast(`اتسجّل سداد ${money(res.amount)}`, f.wallet_id ? () => api("undo", { id: res.id }) : null);
      },
    );
  },
  closeDebt: (v) =>
    change("close_debt", { id: +v, closed: true }, "السجل اتقفل ", () =>
      api("close_debt", { id: +v, closed: false }),
    ),
  reopenDebt: (v) =>
    change("close_debt", { id: +v, closed: false }, "السجل اتفتح تاني "),
});
