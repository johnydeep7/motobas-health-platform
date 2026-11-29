# النشر المجاني — خطوة بخطوة (Neon + Render)

الهدف: سيرفر حقيقي للـAPI وقاعدة بيانات، من غير فلوس، في أقل من نص ساعة.

## ١) قاعدة البيانات: Neon (مجاني)
1. سجّل على https://neon.tech بحساب جوجل أو الإيميل.
2. New Project → اسم `motobas` → أقرب ريجن (Frankfurt أقرب لمصر).
3. من Connection Details انسخ `postgresql://...` (فيه `?sslmode=require`). ده `DATABASE_URL`.
4. حدود الخطة المجانية: ١ جيجا تخزين، ١٠٠ ساعة-حساب شهرياً، والاتصال بيقف بعد ٥ دقايق سكون ويرجع أول ما يجيله طلب (neon.com/faqs/free-plan-limits-and-quotas).

## ٢) الـAPI: Render (مجاني)
1. سجّل على https://render.com بحساب GitHub، واربط الريبو.
2. New → Web Service → اختار الريبو → Root Directory: `apps/api`.
3. Build Command: `npm ci && npm run build --workspace apps/api` — Start Command: `node apps/api/dist/main.js` (أو الـDockerfile لو موجود).
4. Environment:
   - `DATABASE_URL` = رابط Neon
   - `WEB_ORIGIN` = رابط الموقع بعد ما ننشره
   - `NODE_ENV=production`
   - باقي المتغيرات من `apps/api/.env.example` (مفاتيح Paymob وSMS لسه مش موجودة، سيبها فاضية)
5. بعد أول نشر، شغّل الترحيل من Shell: `npx prisma migrate deploy --schema prisma/schema.prisma`.
6. حدود الخطة المجانية: ٥١٢ ميجا رام، ٠.١ CPU، والخدمة بتنام بعد ١٥ دقيقة سكون وتصحى في حوالي دقيقة (render.com/docs/free). قاعدة Postgres المجانية عندهم بتخلص بعد ٣٠ يوم، عشان كده بنستخدم Neon مش Postgres بتاع Render.

## ٣) الموقع: Render (Static/Web)
1. New → Web Service تاني، Root Directory: `apps/web`.
2. Build: `npm ci && npm run build --workspace apps/web` — Start: `npm run start --workspace apps/web`.
3. Environment: `NEXT_PUBLIC_API_BASE_URL=https://<api-url>/api/v1`، و`PUBLIC_DIRECTORY_ENABLED=true` لو عايز صفحة الدليل تظهر.

## ٤) التطبيق (APK) بعد النشر
```
cd apps/mobile
EXPO_PUBLIC_API_BASE_URL=https://<api-url>/api/v1 npx eas-cli build -p android --profile preview
```
لازم المتغير ده وقت البناء، لأن Expo بيثبّت القيمة جوه الحزمة. من غيره التطبيق بيرجع لـ`localhost:4000`.

## ٥) فحص سريع بعد النشر
- `GET https://<api-url>/api/v1/health` → لازم يرجع 200.
- افتح الموقع، اعمل بحث، احجز ميعاد تجريبي، وبعدين `manage-booking` بنفس الرقم المرجعي.
- لو الصفحة بتاخد دقيقة أول مرة، ده طبيعي: الخدمة كانت نايمة.

## البدائل (لو Neon أو Render مش مناسبين)
- Railway: مجاني بحد استخدام ١ دولار شهرياً، وبرضه بينام (docs.railway.com/pricing/free-plan).
- Fly.io: رصيد مجاني بسيط من غير كارت، و٥ دولار شهرياً بالكارت (docs.fly.io/about/free-plan).
- Supabase: قاعدة Postgres مجانية ٥٠٠ ميجا، بس الحد أقل من Neon.

## اللي مش مجاني ومفيش له بديل
- حساب Apple Developer للتجربة على آيفون حقيقي أو النشر على App Store: ٩٩ دولار/سنة.
- Google Play للنشر للجمهور: ٢٥ دولار مرة واحدة (التجربة على أندرويد بالـAPK مجانية).
- دومين مخصص (اختياري): حوالي ١٠ دولار/سنة. النشر على `*.onrender.com` مجاني.
- Paymob: نسبة على كل عملية، مفيش اشتراك شهري، ومحتاج حساب تاجر وتوثيق.
