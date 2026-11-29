# Motobas Health Platform — 0.27.0

نُسخة 0.27.0 بتربط تطبيق الموبايل بحساب Expo وبتخلي بناء نسخة أندرويد تتسطب على الموبايل (APK) ممكن من غير أي جهاز عندنا.

## اللي اتغير

### ربط Expo
- `apps/mobile/app.json`: اتضاف `owner: motobashealth`، والـ`slug` بقى `motobas-health`، واتربط المشروع بـ projectId `e9b19e00-12af-46b1-83a4-60f890d15e2a`.
- `apps/mobile/eas.json` جديد: ٣ بروفايلات — `development` (dev client)، `preview` (APK داخلي للتجربة)، `production` (AAB للمتجر).

### بناء سحابي مجاني
- Expo ولّد مفتاح توقيع أندرويد (keystore) وخزّنه على سيرفراتهم، مجاناً. من غير كده مكنش ينفع نبني APK.
- البروفايل `preview` بيطلع `.apk` يتسطب مباشرة على أي موبايل أندرويد، مش `.aab` بتاع المتجر.

## التحقق
- `npx tsc --noEmit` في api وweb وmobile: كله نضيف.
- `npm run build` في web: نجح.
- `expo export` لأندرويد وiOS: نجح.
- `eas build --platform android --profile preview`: اتبنى على سحابة Expo (التفاصيل في التقرير).
- مجموعة الاختبارات التكاملية: شغالة على نفس الكوميت.

## ملاحظات تشغيل
- حساب Expo: `motobashealth`. الدخول بكود على الإيميل أو بحساب جوجل، مفيش باسورد على الموقع.
- التوكن اللي بيستخدمه الـCLI متخزن في الـvault باسم «Expo access token (motobashealth)»، مش في الكود ولا في الريبو.
- بناء iOS على السحابة متاح كمان، بس محتاج حساب Apple Developer مدفوع (٩٩ دولار/سنة) للتجربة على جهاز حقيقي. مفيش بديل مجاني.
