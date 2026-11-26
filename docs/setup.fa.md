<div dir="rtl">

# راهنمای کامل نصب OpenReply روی سرور شخصی (VPS)

این راهنما OpenReply را از صفر تا اولین دایرکت خودکار راه می‌اندازد: یک سرور لینوکسی، Docker، دامنه با HTTPS، اپ Meta و اتصال پیج‌های اینستاگرام. همه‌چیز روی یک سرور اجرا می‌شود و به Vercel یا Railway نیازی ندارید.

> **زمان تقریبی:** نصب سرور حدود ۳۰ دقیقه. ساخت و تنظیم اپ Meta معمولاً ۱ تا ۲ ساعت، چون بیشتر گرفتاری‌ها اینجاست.

---

## فهرست

۱. [OpenReply چطور کار می‌کند](#arch)  
۲. [پیش‌نیازها](#prereq)  
۳. [آماده‌سازی سرور](#server)  
۴. [دامنه و DNS](#dns)  
۵. [دریافت کد](#code)  
۶. [تنظیم فایل ‎.env](#env)  
۷. [اجرای برنامه](#run)  
۸. [ساخت اپ Meta](#meta)  
۹. [اتصال پیج‌ها و اولین کمپین](#connect)  
۱۰. [نگهداری: آپدیت، بکاپ، لاگ](#ops)  
۱۱. [عیب‌یابی](#trouble)

---

<a id="arch"></a>
## ۱. OpenReply چطور کار می‌کند

روی سرور شما ۶ سرویس در Docker اجرا می‌شود:

| سرویس | کار |
|---|---|
| **web** | پنل مدیریت، دریافت webhook از متا، صفحه‌ی اتصال اینستاگرام |
| **worker** | ارسال دایرکت‌ها و پاسخ‌های عمومی از صف، با رعایت محدودیت‌های اینستاگرام |
| **cron** | کارهای دوره‌ای، مثل تمدید توکن اینستاگرام و ثبت روزانه‌ی تعداد فالوور |
| **postgres** | دیتابیس: کمپین‌ها، گزارش‌ها، حساب‌ها |
| **redis** | صف ارسال و شمارنده‌ی محدودیت سرعت |
| **caddy** | گرفتن خودکار گواهی HTTPS و رساندن درخواست‌ها به web |

مسیر یک کامنت: کاربر کامنت می‌گذارد ← متا یک webhook به `https://دامنه‌ی-شما/api/webhook` می‌فرستد ← web کامنت را با کمپین‌ها مقایسه می‌کند و در صف می‌گذارد ← worker دایرکت را می‌فرستد.

---

<a id="prereq"></a>
## ۲. پیش‌نیازها

قبل از شروع این‌ها را آماده کنید:

- [ ] **پیج‌های اینستاگرام از نوع Business یا Creator.** در اپ اینستاگرام: Settings ← Account type and tools ← Switch to professional account. پیج شخصی قابل اتصال نیست.
- [ ] **یک اکانت فیسبوک شخصی** برای ثبت‌نام در [developers.facebook.com](https://developers.facebook.com). این اکانت فقط برای ساخت اپ است و پیج‌ها به فیسبوک وصل نمی‌شوند.
- [ ] **یک VPS لینوکسی:** Ubuntu 24.04، حداقل **۲ هسته و ۴ گیگابایت رم**. ساختن (build) برنامه حدود ۲ گیگ رم لازم دارد. سرورهای ارزان Hetzner، Contabo یا DigitalOcean کافی‌اند.
- [ ] **یک دامنه یا ساب‌دامین** که بتوانید رکورد DNS آن را تنظیم کنید، مثلاً `reply.yourbrand.com`.
- [ ] **راهی برای ارسال ایمیل.** ورود به پنل فقط با لینکی است که به ایمیل فرستاده می‌شود. یکی از این دو:
  - حساب رایگان [Resend](https://resend.com) با یک دامنه‌ی تأییدشده، یا
  - یک ایمیل SMTP که از قبل دارید، مثلاً ایمیل هاست سایت.

> **پیشنهاد درباره‌ی دامنه:** برای این سرویس از دامنه‌ی `.com` یا دامنه‌ی غیر `.ir` استفاده کنید. سرویس‌های آمریکایی مثل Meta به‌خاطر تحریم‌ها ممکن است با آدرس‌های `.ir` در تنظیمات اپ (Redirect URI، Privacy Policy، Webhook) مشکل داشته باشند. برای امتحان کردن ارزش ریسک ندارد.

---

<a id="server"></a>
## ۳. آماده‌سازی سرور

با SSH وارد سرور شوید:

```bash
ssh root@IP_SERVER
```

### ۳.۱ به‌روزرسانی سیستم

```bash
apt update && apt upgrade -y
apt install -y git curl ufw
```

### ۳.۲ فایروال

فقط SSH و وب باز باشند:

```bash
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
```

> Docker پورت‌هایی را که منتشر می‌کند از کنار ufw رد می‌کند. برای همین فایل `docker-compose.vps.yml` پورت‌های دیتابیس و Redis را کلاً می‌بندد و فقط Caddy روی ۸۰ و ۴۴۳ بیرون است.

### ۳.۳ حافظه‌ی Swap

برای این‌که build روی سرور کم‌رم وسط کار قطع نشود:

```bash
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

### ۳.۴ نصب Docker

```bash
curl -fsSL https://get.docker.com | sh
docker compose version
```

خروجی باید `Docker Compose version v2.24` یا جدیدتر باشد.

---

<a id="dns"></a>
## ۴. دامنه و DNS

در پنل DNS دامنه یک رکورد بسازید:

| نوع | نام | مقدار |
|---|---|---|
| A | `reply` | IP سرور |

با این رکورد، `reply.yourbrand.com` به سرور اشاره می‌کند. اگر از Cloudflare استفاده می‌کنید، ابر نارنجی (Proxy) را **خاموش** کنید (DNS only) تا Caddy بتواند گواهی بگیرد.

برای بررسی (ممکن است چند دقیقه طول بکشد):

```bash
ping reply.yourbrand.com
```

باید IP سرور شما را نشان دهد. **تا این کار درست نشده، سراغ مرحله‌ی ۷ نروید.**

---

<a id="code"></a>
## ۵. دریافت کد

کد را از fork خودتان بگیرید:

```bash
cd /opt
git clone https://github.com/SaeedFard/openreply-farsi.git openreply
cd /opt/openreply
```

از این به بعد همه‌ی دستورها داخل پوشه‌ی `/opt/openreply` اجرا می‌شوند.

---

<a id="env"></a>
## ۶. تنظیم فایل ‎.env

### ۶.۱ ساخت فایل

```bash
cp .env.example .env
```

### ۶.۲ ساخت رمزها

این سه دستور را اجرا کنید و خروجی هر کدام را جایی یادداشت کنید:

```bash
openssl rand -base64 32   # برای NEXTAUTH_SECRET
openssl rand -base64 32   # برای CRON_SECRET
openssl rand -hex 32      # برای ENCRYPTION_KEY (دقیقاً ۶۴ کاراکتر)
openssl rand -hex 16      # برای WEBHOOK_VERIFY_TOKEN
```

> از `ENCRYPTION_KEY` حتماً نسخه‌ی پشتیبان نگه دارید. توکن‌های اینستاگرام با آن رمز می‌شوند. اگر عوض یا گم شود، باید همه‌ی پیج‌ها را دوباره وصل کنید.

### ۶.۳ ویرایش فایل

```bash
nano .env
```

مقادیر زیر را تنظیم کنید. خطوطی که با `#` شروع می‌شوند غیرفعال‌اند. برای فعال کردن، `#` اول خط را بردارید.

```dotenv
# --- مخصوص نصب روی VPS (این دو خط را اضافه کنید) ---
COMPOSE_FILE=docker-compose.yml:docker-compose.app.yml:docker-compose.vps.yml
DOMAIN=reply.yourbrand.com

# --- برنامه ---
NEXTAUTH_URL=https://reply.yourbrand.com
NEXTAUTH_SECRET=رمز-اول
CRON_SECRET=رمز-دوم
ENCRYPTION_KEY=رشته-۶۴-کاراکتری

# زبان پیش‌فرض پنل
DEFAULT_LOCALE=fa

# --- ایمیل: یکی از دو روش ---
# روش ۱: Resend
RESEND_API_KEY=re_xxxxxxxx
EMAIL_FROM=OpenReply <login@yourbrand.com>
# روش ۲: SMTP خودتان (اگر فعالش کنید، Resend لازم نیست)
# EMAIL_SERVER=smtps://login%40yourbrand.com:PASSWORD@mail.yourbrand.com:465

# فقط این ایمیل‌ها اجازه‌ی ورود دارند (حتماً تنظیم کنید)
ALLOWED_EMAILS=you@yourbrand.com

# --- Meta (فعلاً خالی بگذارید، در مرحله‌ی ۸ پر می‌شوند) ---
META_GRAPH_API_VERSION=v25.0
INSTAGRAM_APP_ID=
INSTAGRAM_APP_SECRET=
FACEBOOK_APP_SECRET=
WEBHOOK_VERIFY_TOKEN=رمز-چهارم

# --- کنترل سرعت ارسال (پیشنهادی) ---
COMMENT_DM_MAX_PER_HOUR=90
```

توضیح چند مورد:

| متغیر | توضیح |
|---|---|
| `COMPOSE_FILE` | باعث می‌شود دستور ساده‌ی `docker compose` هر سه فایل را با هم بخواند. |
| `DOMAIN` | دامنه‌ای که Caddy برایش HTTPS می‌گیرد. بدون `https://`. |
| `NEXTAUTH_URL` | همان دامنه، با `https://` و بدون `/` در انتها. |
| `ALLOWED_EMAILS` | اگر خالی باشد، **هر کسی** که آدرس را پیدا کند می‌تواند در پنل حساب بسازد. ایمیل‌ها را با ویرگول جدا کنید. |
| `EMAIL_FROM` | باید روی دامنه‌ای باشد که در Resend تأیید کرده‌اید، وگرنه ایمیلی ارسال نمی‌شود. |
| `EMAIL_SERVER` | در رمز و نام کاربری، `@` را به‌صورت `%40` بنویسید. پورت ۴۶۵ با `smtps://` و پورت ۵۸۷ با `smtp://`. |
| `COMMENT_DM_MAX_PER_HOUR` | متا سقف رسمی ۷۵۰ در ساعت دارد، ولی اینستاگرام در عمل خیلی زودتر، حتی حدود ۸۵ تا ۱۳۰ در ساعت، ممکن است ارسال را موقتاً ببندد. با ۹۰ دایرکت‌ها یکنواخت پخش می‌شوند و کامنت‌های اضافه در صف منتظر می‌مانند. |

ذخیره در nano: `Ctrl+O` و Enter، خروج: `Ctrl+X`.

---

<a id="run"></a>
## ۷. اجرای برنامه

```bash
docker compose up -d --build
```

بار اول ۵ تا ۱۰ دقیقه طول می‌کشد. وضعیت سرویس‌ها:

```bash
docker compose ps
```

هر ۶ سرویس (caddy، web، worker، cron، postgres، redis) باید `running` یا `healthy` باشند.

بررسی سلامت:

```bash
curl https://reply.yourbrand.com/api/health
```

پاسخ JSON است. `worker.healthy` باید `true` باشد. حالا آدرس `https://reply.yourbrand.com/login` را در مرورگر باز کنید، ایمیلتان را بزنید و از لینکی که می‌آید وارد شوید. زبان پنل فارسی است و از منوی کناری (تنظیمات ← زبان رابط کاربری) قابل تغییر است.

> اگر صفحه باز نشد، بخش [عیب‌یابی](#trouble) را ببینید.

---

<a id="meta"></a>
## ۸. ساخت اپ Meta

کندترین بخش کار همین است. هر قدم دلیلی دارد. اگر یکی را جا بیندازید، بعداً چیزی بی‌صدا کار نمی‌کند.

### ۸.۱ ساخت اپ

۱. به [developers.facebook.com/apps](https://developers.facebook.com/apps) بروید. اگر اولین بار است، با اکانت فیسبوک ثبت‌نام developer را کامل کنید (تأیید شماره موبایل).  
۲. **Create App** را بزنید.  
۳. در مرحله‌ی Use case، فیلتر را روی **All** بگذارید و **Manage messaging and content on Instagram** را انتخاب کنید.  
   - **«Create and manage ads with Marketing API»** را انتخاب **نکنید**.
   - **«Authenticate with Facebook Login»** را هم انتخاب **نکنید**.  
۴. اگر نوع اپ را پرسید: **Business**. ایمیل تماس را ایمیلی بگذارید که واقعاً چک می‌کنید.

### ۸.۲ کدام مسیر را دارید؟

وارد Use case بالا شوید و ببینید متا کدام گزینه را نشان می‌دهد:

- **API setup with Instagram login** ← بخش [۸-الف](#meta-a)
- **فقط API setup with Unified login** ← بخش [۸-ب](#meta-b)

> **اپ‌هایی که از اکتبر ۲۰۲۶ به بعد ساخته می‌شوند معمولاً فقط Unified login دارند.** اگر اپ را تازه می‌سازید، به احتمال زیاد مسیر شما ۸-ب است. در هیچ‌کدام از دو مسیر پیج فیسبوک لازم نیست. فرقشان این است که Unified login یک **Business portfolio** در متا می‌خواهد که در همان مراحل اتصال ساخته یا انتخاب می‌شود.

---

<a id="meta-a"></a>
### ۸-الف. مسیر Instagram login

**گام ۱: کلیدها**

| متغیر در ‎.env | محل در پنل Meta |
|---|---|
| `INSTAGRAM_APP_ID` | Instagram ← API setup with Instagram login (عددی مثل `2036...`) |
| `INSTAGRAM_APP_SECRET` | همان صفحه، دکمه‌ی Show |
| `FACEBOOK_APP_SECRET` | App settings ← Basic ← App secret ← Show |

> شناسه‌ی اینستاگرام با App ID صفحه‌ی Basic **فرق دارد**. همان شناسه‌ی زیر بخش Instagram را بردارید.

**گام ۲: Redirect URI**

در بخش Instagram ← Set up Instagram business login ← Business login settings، در فیلد OAuth redirect URIs دقیقاً این را بنویسید (بدون `/` آخر):

```
https://reply.yourbrand.com/api/instagram/callback
```

**گام ۳: Webhook**

در بخش Configure webhooks:

- Callback URL: `https://reply.yourbrand.com/api/webhook`
- Verify token: همان مقدار `WEBHOOK_VERIFY_TOKEN` از ‎.env
- **Verify and save** را بزنید. باید بلافاصله تأیید شود (برنامه باید از مرحله‌ی ۷ در حال اجرا باشد).
- فیلدهای **`comments`** و **`messages`** را Subscribe کنید. هر دو لازم‌اند: `comments` برای کامنت به دایرکت، و `messages` برای جواب به کلمه‌ی کلیدی در دایرکت و جواب استوری.

حالا به [۸.۳ تسترها](#testers) بروید.

---

<a id="meta-b"></a>
### ۸-ب. مسیر Unified login

**گام ۱: ساخت Configuration**

در Use case ← API setup with Unified login ← Configure your app ← **Create new configuration**. این مجوزها انتخاب شده باشند:

- `instagram_basic`
- `instagram_manage_messages`
- `instagram_manage_comments`
- `instagram_manage_insights` (برای صفحه‌ی آمار)

**گام ۲: افزودن `business_management` (مهم و پنهان)**

ویرایشگر Unified login این مجوز را نشان نمی‌دهد، ولی بدون آن اتصال با خطای «No Instagram account is assigned to this login» شکست می‌خورد:

۱. از منوی اپ، محصول **Facebook Login for Business** را اضافه کنید.  
۲. در آن بخش Configurations را باز کنید و روی **همان** configuration قبلی **Edit** بزنید. یک configuration جدید نسازید، شناسه‌اش باید عوض نشود.  
۳. در مرحله‌ی Permissions، **`business_management`** را اضافه کنید و ذخیره کنید.

**گام ۳: Redirect URL**

در همان configuration، فیلد Redirect URL:

```
https://reply.yourbrand.com/api/instagram/callback
```

**گام ۴: کلیدها در ‎.env**

| متغیر | محل |
|---|---|
| `META_LOGIN_CONFIG_ID` | شناسه‌ی configuration بالا |
| `META_APP_ID` | App settings ← Basic ← App ID |
| `FACEBOOK_APP_SECRET` | App settings ← Basic ← App secret |

در این مسیر `INSTAGRAM_APP_ID` و `INSTAGRAM_APP_SECRET` لازم نیستند و می‌توانند خالی بمانند. فقط `#` اول خطوط `META_LOGIN_CONFIG_ID` و `META_APP_ID` را بردارید.

**گام ۵: Webhook**

در تب API setup with Unified login، webhook را دقیقاً مثل گام ۳ مسیر الف تنظیم کنید: همان Callback URL، همان Verify token، و فیلدهای `comments` و `messages`.

> **انقضای توکن در Unified login:** OpenReply نمی‌تواند توکن Unified login را خودش تمدید کند. تاریخ انقضا در صفحه‌ی تنظیمات نمایش داده می‌شود. قبل از آن تاریخ، پیج را یک بار دوباره وصل کنید. اگر «در دسترس نیست» نوشته شده، یعنی توکن انقضا ندارد.

---

<a id="testers"></a>
### ۸.۳ اضافه کردن پیج‌ها به‌عنوان Tester (هر دو مسیر)

تا وقتی اپ از App Review متا رد نشده، فقط اکانت‌هایی که روی اپ «نقش» دارند می‌توانند وصل شوند. **این کار را برای هر پیج جداگانه انجام دهید.** این مرحله دو نیمه دارد و هر دو لازم‌اند.

**نیمه‌ی اول، در پنل Meta:**  
App roles ← Roles ← بخش Instagram testers ← Add ← یوزرنیم دقیق پیج اینستاگرام را وارد کنید و دعوت بفرستید. در مسیر Unified login این گزینه در Generate access tokens ← Add account هم هست.

**نیمه‌ی دوم، در اپ اینستاگرام** (با همان پیج وارد شوید):  
پروفایل ← منو ← **Settings and activity** ← **Apps and websites** ← **Tester invites** ← دعوت را **Accept** کنید.

> تا دعوت در خود اینستاگرام قبول نشود، اتصال با خطای «Insufficient Developer Role» یا `Unsupported request ... code=100` شکست می‌خورد.

### ۸.۴ انتشار اپ (Live)

**بدون این مرحله، کامنت‌های واقعی هرگز به سرور شما نمی‌رسند.** در حالت Development فقط دکمه‌ی Test داخل پنل Meta رویداد می‌فرستد. شایع‌ترین دلیل «همه‌چیز را تنظیم کردم ولی کار نمی‌کند» همین است.

۱. از منوی سمت چپ، **Publish** (یا App settings ← Basic) را باز کنید.  
۲. این سه آدرس را وارد کنید. OpenReply این صفحه‌ها را خودش دارد:

```
Privacy policy:  https://reply.yourbrand.com/privacy
Terms of service: https://reply.yourbrand.com/terms
Data deletion:    https://reply.yourbrand.com/data-deletion
```

۳. آیکون و دسته‌بندی اپ را تنظیم کنید و **Publish** را بزنید.

> انتشار با App Review فرق دارد. اپ منتشرشده هنوز فقط برای اکانت‌های Tester کار می‌کند، و برای پیج‌های خودتان همین کافی است. App Review فقط وقتی لازم است که بخواهید پیج‌های افراد دیگر را وصل کنید.

### ۸.۵ اعمال کلیدها و راه‌اندازی مجدد

بعد از پر کردن متغیرهای Meta در ‎.env:

```bash
nano .env
docker compose up -d --force-recreate
```

---

<a id="connect"></a>
## ۹. اتصال پیج‌ها و اولین کمپین

### ۹.۱ اتصال

در پنل: **تنظیمات** ← **اتصال اینستاگرام**. با اکانت پیج وارد شوید و همه‌ی دسترسی‌ها را تأیید کنید. برای پیج دوم، **اتصال یک حساب اینستاگرام دیگر** را بزنید. اگر در مرورگر هنوز با پیج اول در اینستاگرام لاگین هستید، اول از instagram.com خارج شوید یا از پنجره‌ی ناشناس استفاده کنید.

### ۹.۲ اگر قبلاً ManyChat یا ابزار مشابه داشته‌اید

اگر پیج زمانی به ManyChat یا ابزار دایرکت دیگری وصل بوده، حتی اگر اشتراکش را لغو کرده‌اید، این کار را انجام دهید. وگرنه دایرکت اول ارسال می‌شود ولی دکمه‌ها کار نمی‌کنند و خطای `not the thread owner` می‌گیرید:

Meta Business Suite ← Settings ← Integrations ← **Conversation routing** ← پیج را انتخاب کنید:  
۱. در تب **Partner apps**، ابزار قدیمی را حذف کنید. بهتر است از داخل تنظیمات خود آن ابزار هم Disconnect کنید.  
۲. کنار اپ OpenReply روی **Manage** بزنید و **Access all conversations** و **Take control of conversations** را روشن کنید.

### ۹.۳ تست

۱. یک کمپین روی یکی از پست‌ها بسازید، با کلمه‌ی کلیدی `تست`.  
۲. **با یک اکانت دیگر** (نه خود پیج) زیر آن پست بنویسید `تست`. OpenReply کامنت‌های خود پیج را عمداً نادیده می‌گیرد.  
۳. چند ثانیه بعد دایرکت باید برسد. اگر نرسید، صفحه‌ی **گزارش پیام‌ها** و آدرس `/api/health` را بررسی کنید.

### ۹.۴ نکته برای پیج‌های با محصولات حساس

برای پیج‌هایی که محصولات بهداشت جنسی یا بزرگسالان دارند، متن دایرکت و پاسخ عمومی را محتاط و بدون کلمات صریح بنویسید و بیشتر لینک سایت بدهید. سیاست‌های متا روی این دسته سخت‌گیرتر است و پیام‌های خودکار ممکن است محدود شوند.

---

<a id="ops"></a>
## ۱۰. نگهداری

همه‌ی دستورها در `/opt/openreply` اجرا می‌شوند.

### دیدن لاگ‌ها

```bash
docker compose logs -f web      # پنل و webhook
docker compose logs -f worker   # ارسال دایرکت‌ها
docker compose logs -f cron     # کارهای دوره‌ای
docker compose logs -f caddy    # HTTPS
```

خروج از لاگ: `Ctrl+C`.

### آپدیت به نسخه‌ی جدید

۱. در صفحه‌ی fork خود در GitHub، دکمه‌ی **Sync fork** ← **Update branch** را بزنید.  
۲. روی سرور:

```bash
cd /opt/openreply
git pull
docker compose up -d --build
```

مایگریشن‌های دیتابیس خودکار اجرا می‌شوند.

### بکاپ دیتابیس

ساخت بکاپ:

```bash
mkdir -p /opt/backups
docker compose exec -T postgres pg_dump -U postgres openreply | gzip > /opt/backups/openreply-$(date +%F).sql.gz
```

بکاپ خودکار هر شب ساعت ۳:

```bash
crontab -e
```

و این خط را اضافه کنید:

```
0 3 * * * cd /opt/openreply && docker compose exec -T postgres pg_dump -U postgres openreply | gzip > /opt/backups/openreply-$(date +\%F).sql.gz && find /opt/backups -name '*.sql.gz' -mtime +14 -delete
```

بازگردانی:

```bash
gunzip -c /opt/backups/openreply-2026-01-01.sql.gz | docker compose exec -T postgres psql -U postgres openreply
```

> فایل `.env`، به‌خصوص `ENCRYPTION_KEY`، را هم جایی امن و خارج از سرور نگه دارید. بکاپ دیتابیس بدون آن کلید، توکن‌های قابل استفاده ندارد.

### خاموش و روشن کردن

```bash
docker compose down        # توقف (داده‌ها باقی می‌مانند)
docker compose up -d       # اجرای دوباره
```

سرویس‌ها بعد از ریستارت سرور خودشان بالا می‌آیند.

---

<a id="trouble"></a>
## ۱۱. عیب‌یابی

| مشکل | علت محتمل | راه‌حل |
|---|---|---|
| سایت باز نمی‌شود یا خطای HTTPS می‌دهد | DNS هنوز به سرور اشاره نمی‌کند، یا Proxy کلودفلر روشن است | `ping` دامنه را چک کنید و `docker compose logs caddy` را ببینید. بعد از اصلاح DNS: `docker compose restart caddy` |
| ایمیل ورود نمی‌رسد | `EMAIL_FROM` روی دامنه‌ی تأییدنشده است یا SMTP اشتباه است | پوشه‌ی Spam را ببینید و `docker compose logs web` را بررسی کنید |
| «Access denied» هنگام ورود | ایمیل در `ALLOWED_EMAILS` نیست | ایمیل را اضافه کنید و `docker compose up -d --force-recreate` |
| پیام «اپلیکیشن اینستاگرام تنظیم نشده است» | متغیرهای Meta در ‎.env خالی‌اند | مرحله‌ی ۸ را کامل کنید و برنامه را دوباره بسازید |
| `ENCRYPTION_KEY must be a 32-byte hex string` | طول کلید ۶۴ کاراکتر نیست | دوباره با `openssl rand -hex 32` بسازید |
| `Insufficient Developer Role` | دعوت Tester در اینستاگرام قبول نشده | بخش ۸.۳، نیمه‌ی دوم |
| `Invalid platform app` | اپ فقط Unified login دارد ولی مسیر الف را رفته‌اید | مسیر ۸-ب |
| `No Instagram account is assigned to this login` | `business_management` اضافه نشده | گام ۲ مسیر ۸-ب |
| `redirect_uri mismatch` | آدرس Redirect دقیق نیست | دقیقاً `https://دامنه/api/instagram/callback`، بدون `/` آخر |
| Webhook تأیید نمی‌شود | برنامه در حال اجرا نیست یا توکن فرق دارد | `curl https://دامنه/api/health` را بزنید و `WEBHOOK_VERIFY_TOKEN` را مقایسه کنید |
| کامنت می‌آید ولی دایرکتی ارسال نمی‌شود | اپ Live نیست، یا worker خوابیده | بخش ۸.۴، و `docker compose logs worker` |
| دایرکت اول می‌رسد ولی دکمه کار نمی‌کند (`not the thread owner`) | ابزار قدیمی هنوز مالک گفت‌وگوست | بخش ۹.۲ |
| بعد از مدتی همه‌ی دایرکت‌ها رد می‌شوند | اینستاگرام اکانت را موقتاً محدود کرده | OpenReply خودکار ۳۰ دقیقه صبر می‌کند. `COMMENT_DM_MAX_PER_HOUR` را کمتر کنید، مثلاً ۶۰ |
| بعد از دو ماه همه‌چیز متوقف شد | توکن منقضی شده؛ cron اجرا نشده یا توکن Unified login است | `docker compose logs cron` را ببینید و پیج را دوباره وصل کنید |
| کامنت خودتان دایرکت نمی‌گیرد | عمدی است | با یک اکانت دیگر تست کنید |

برای بررسی دقیق‌تر، صفحه‌ی **عیب‌یابی** در پنل وضعیت صف، worker، خطاهای webhook و تمدید توکن را نشان می‌دهد.

---

راهنمای اصلی و کامل‌تر به انگلیسی در [docs/setup.md](setup.md) است. اگر نسخه‌ی اصلی پروژه آپدیت شد و مراحل Meta تغییر کرد، آن فایل مرجع است.

</div>
