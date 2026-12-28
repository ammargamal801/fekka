# Fekka (فكّة) — Offline-First Personal Finance PWA

**Live App:** [ammargamal801.github.io/fekka](https://ammargamal801.github.io/fekka/)

An offline-first personal finance Progressive Web App (PWA) with a local Windows desktop companion for private expense tracking, budgeting, and optional Google Drive sync.

## Key Features

- **Offline-First Budgeting & Expense Tracking** — Works locally without requiring a server or mandatory account.
- **Expense Splitting & Refunds** — Track shared expenses, partial repayments, and returned purchases cleanly.
- **Savings-First Planning & Net Worth** — Manage monthly obligations, savings goals, subscriptions, and overall net worth.
- **USD & Gold Rate Tracking** — Keep currency and gold valuations visible alongside your balance.
- **Privacy Display Lock ("Eye Lock")** — Masks displayed numbers while keeping the app running; requires device verification to reveal.
- **Desktop Companion (`app.py`)** — Local Windows server (`http://localhost:8765`) for desktop use.
- **Optional Google Drive Sync** — Multi-device sync via Google Drive `drive.appdata` with explicit conflict handling (no end-to-end encryption).

## Tech Stack

- **Frontend / Mobile:** JavaScript, Progressive Web App (PWA)
- **Desktop Companion:** Python (`app.py`)
- **Optional Sync:** Google Drive API (`drive.appdata`)

---

# فكّة 7.0 | المزامنة وقفل العرض

افتح نسخة ويندوز من app.py. أصلها http://localhost:8765، والرابط الكامل بيحتوي على مفتاح محلي مؤقت، ما تشاركوش. نسخة الموبايل https://ammargamal801.github.io/fekka/ .
صدّر نسخة JSON مستقلة من كل جهاز قبل أول ربط. Google Drive اختياري؛ النسخة المحلية تشتغل بدونه.

## إعداد Google Cloud
1. اعمل مشروع واحد في https://console.cloud.google.com/ وفعّل Google Drive API من APIs & Services ثم Library.
2. في Google Auth Platform جهّز Branding. اختار External ثم Testing في Audience وضيف إيميلك في Test users. في Data Access اختار openid وuserinfo.email و https://www.googleapis.com/auth/drive.appdata .
3. في Clients أنشئ Web application واحد. ضيف السطور دي كل واحد لوحده في Authorized JavaScript origins من غير أي مسار أو علامة / في الآخر.

- https://ammargamal801.github.io
- http://localhost
- http://localhost:8765

4. المعرّف مكتوب في web/drive.js (clientId). ده مش سر. متكتبش Client Secret في البرنامج.
5. على كل جهاز: سجّل بحساب Google بنفس الإيميل. لو ناحية واحدة بس فيها بيانات، الرفع أو التنزيل بيتم لوحده. لو الناحيتين فيهم بيانات، البرنامج بيسأل. الحركات المتشابهة بمعرّفات مختلفة ممكن تتكرر بعد الجمع.
6. جوه الجلسة المتصلة المزامنة بتحصل بعد التعديل، عند رجوع الاتصال، وعند العودة للشاشة وكل دقيقة وهي مفتوحة. لو الاتصال انتهى أو قفلت البرنامج جدّد الدخول. تعارض نفس السجل محتاج اختيارك. لو دفعت نفس الفاتورة على جهازين بحركتين مختلفتين، راجع التكرار على كل جهاز وتراجع عن واحدة قبل إعادة المحاولة.
7. ملفات التغييرات بتتراكم في مساحة التطبيق الخاصة داخل Drive، بما فيها نسخ سابقة من التعديلات والمحذوفات. قطع الاتصال يوقف الجلسة، ومش بيمسح السجل السحابي أو يغيّر الحساب المرتبط. مفيش تشفير طرف لطرف. بيانات العرض المحلية زي الوضع الغامق، إعداد القفل، التفضيلات المحلية ومسار النسخ الاحتياطية مش بتتنقل.

## زر العين
من الإعدادات فعّل «حماية زر العين» مرة على كل جهاز. الزر بيغطي الأرقام بس والبرنامج يفضل شغّال، وإظهارها محتاج تحقق الجهاز. التغطية بتفضل بعد إعادة الفتح. دي حماية للعرض، مش تشفير.
