# قند پارسی

شبکه‌ی اجتماعی کوچکی برای واژه‌سازی مردمی: هر کس واژه‌ی بیگانه یا نامأنوسی را که در شبکه‌های اجتماعی زیاد می‌بیند «به رأی می‌گذارد»، بقیه جایگزین پیشنهاد می‌دهند و به پیشنهادها رأی موافق یا مخالف می‌دهند. سایت هم برای واژه‌های آغازین پیشنهادهای خودش را دارد.

- مهمان‌ها همه چیز را می‌بینند؛ برای رأی دادن، پیشنهاد دادن و ساختن رفراندوم باید وارد شد.
- ورود با ایمیل و رمز عبور، یا با گوگل.
- هر کاربر پروفایل کوچکی دارد: رفراندوم‌هایی که ساخته، پیشنهادهایش و امتیاز آن‌ها.

## اجرا با داکر

```bash
cp .env.example .env        # POSTGRES_PASSWORD را عوض کنید
docker compose up -d --build
```

## امکانات

- دو نوع رأی‌گیری: «معادل‌یابی» (معادل خوب هست) و «واژه‌سازی» (باید ساخت).
- کارت هم‌رسانی هر واژه در سه اندازه (پست اینستاگرام، استوری، توییتر) با سه پس‌زمینه؛ ذخیره، فرستادن مستقیم روی موبایل، پیوند ایکس/تلگرام/واتس‌اپ. پیش‌نمایش پیوند برای ربات‌های توییتر و تلگرام از `/api/og/words/{id}` می‌آید.
- گزارش رأی‌گیری (بی‌ربط، توهین، هرزنامه، تکراری).
- پنل مدیریت در `/admin` برای مدیرها: نمای کلی، صف انتشار واژه‌ها، گزارش‌ها، کاربرها (مسدود/رفع مسدودی)، واژه‌ها (پنهان/نمایش)، پاک کردن پیشنهاد، پیام‌های «تماس».
- صف انتشار: واژه‌های آماده در صف می‌مانند و هر روز `PUBLISH_PER_DAY` تا (پیش‌فرض ۵، قابل تغییر در پنل) با فاصله‌ی برابر منتشر می‌شوند. بارگذاری فهرست: از پنل یا `docker compose run --rm -v $PWD/seed/queue-words.json:/words.json:ro api queue-import /words.json`. فهرست اولیه‌ی واژه‌های رایج (با پیشنهادهای ویراستاری، بدون رأی) در `seed/queue-words.json` است.
- خبرنامه‌ی ایمیلی با تأیید دومرحله‌ای و لغو یک‌کلیکی؛ هر `DIGEST_EVERY` واژه‌های تازه‌ای که رأی کم دارند را می‌فرستد. بدون `SMTP_HOST` ایمیل‌ها فقط در لاگ api چاپ می‌شوند.
- صفحه‌های «ایده و مانیفست»، «قوانین» و «تماس با ما».

سایت روی <http://localhost:8080> بالا می‌آید. جدول‌ها و ده واژه‌ی آغازین هنگام اولین اجرا خودکار ساخته می‌شوند.

## ورود با گوگل

1. در [Google Cloud Console](https://console.cloud.google.com/apis/credentials) یک «OAuth client ID» از نوع Web application بسازید.
2. در Authorized redirect URIs این را بگذارید: `APP_ORIGIN/api/auth/google/callback` (مثلاً `http://localhost:8080/api/auth/google/callback`).
3. `GOOGLE_CLIENT_ID` و `GOOGLE_CLIENT_SECRET` را در `.env` بگذارید و `docker compose up -d` بزنید. دکمه‌ی «ادامه با گوگل» خودکار نمایش داده می‌شود.

## توسعه بدون داکر

```bash
# پایگاه داده
docker compose up -d db   # یا هر Postgres دیگر

# بک‌اند (Go 1.26)
cd backend
DATABASE_URL=postgres://ghande:PASS@localhost:5432/ghande?sslmode=disable \
APP_ORIGIN=http://localhost:5173 go run .

# فرانت (Node 22)
cd web && npm install && npm run dev   # http://localhost:5173 ، /api به :8000 پراکسی می‌شود
```

> برای دسترسی به Postgres از بیرون داکر، موقتاً `ports: ["5432:5432"]` را به سرویس `db` اضافه کنید.

## ساختار

```
backend/                 Go، فقط کتابخانه‌ی استاندارد + pgx + x/oauth2 + x/crypto
  main.go                پیکربندی از متغیرهای محیطی، اجرای سرور
  internal/server/       مسیرها، احراز هویت، میان‌افزارها، محدودیت نرخ
  internal/store/        دسترسی به پایگاه داده و migrationها (SQL، embed شده)
web/                     React 19 + Vite + React Router، فونت وزیرمتن (self-hosted)
  src/pages/             خانه، صفحه‌ی واژه، رفراندوم تازه، ورود، پروفایل
  src/styles.css         همه‌ی طراحی (حالت روشن و تاریک خودکار)
  nginx.conf             سرو فایل‌ها، پراکسی /api، هدرهای امنیتی و CSP
docker-compose.yml       db (Postgres 17) + api + web
```

## API

| متد | مسیر | ورود لازم |
|---|---|---|
| GET | `/api/words?sort=top\|new\|open&q=&offset=` | نه |
| GET | `/api/words/{id}` | نه |
| POST | `/api/words` `{term, context, suggestions[]}` | بله |
| POST | `/api/words/{id}/suggestions` `{text, note}` | بله |
| PUT | `/api/suggestions/{id}/vote` `{value: 1\|-1\|0}` | بله |
| GET | `/api/users/{username}` | نه |
| PATCH | `/api/me` `{displayName, bio}` | بله |
| POST | `/api/auth/register` ، `/api/auth/login` ، `/api/auth/logout` | |
| GET | `/api/auth/me` ، `/api/auth/google/start` ، `/api/stats` | |

## امنیت

- رمزها با bcrypt (هزینه‌ی ۱۲)؛ زمان پاسخ برای ایمیل ناموجود هم یکسان است.
- نشست‌ها توکن تصادفی ۲۵۶ بیتی در کوکی `HttpOnly` و `SameSite=Lax`؛ در پایگاه داده فقط هش SHA-256 آن ذخیره می‌شود. پس از HTTPS، `COOKIE_SECURE=true` بگذارید.
- CSRF: هر درخواست تغییردهنده باید هدر `X-Requested-With: ghande` داشته باشد و Origin آن با `APP_ORIGIN` یکی باشد.
- گوگل: جریان Authorization Code با PKCE و state؛ فقط ایمیل‌های تأییدشده پذیرفته می‌شوند. اگر حساب ایمیل/رمزی با همان ایمیل وجود داشته باشد که ایمیلش تأیید نشده، با ورود گوگل رمز قبلی حذف و نشست‌هایش باطل می‌شود (جلوگیری از تصاحب حساب با ثبت‌نام زودتر).
- مدیرها فقط از خط فرمان ساخته می‌شوند و هیچ راهی از وب یا API برای این کار نیست: `docker compose run --rm api make-admin <email>`.
- داده‌ی نمایشی (فقط برای تست محلی، هرگز روی سایت واقعی): `docker compose run --rm -e DEMO_SEED=1 api demo-seed 1000` و برای پاک کردن همه‌اش `docker compose run --rm -e DEMO_SEED=1 api demo-wipe`. این ردیف‌ها با `is_demo` علامت خورده‌اند.
- محدودیت نرخ: ۱۰ تلاش ورود/ثبت‌نام و ۶۰ نوشتن در دقیقه برای هر IP.
- اعتبارسنجی و پاک‌سازی ورودی‌ها (یکسان‌سازی ی/ک عربی، حذف نویسه‌های کنترلی، سقف طول)، سقف حجم بدنه، کوئری‌های پارامتری.
- Postgres پورت بیرونی ندارد؛ کانتینر API فقط‌خواندنی، بدون روت و با `no-new-privileges` اجرا می‌شود؛ CSP سخت‌گیرانه در nginx.

## قدم‌های بعدی پیشنهادی

تأیید ایمیل و بازیابی رمز، گزارش محتوای نامناسب و نقش ناظر، صفحه‌بندی بهتر و کش برای رتبه‌بندی، تصویر اشتراک‌گذاری (OG) برای هر واژه.
