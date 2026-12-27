# تطبيق دليل مطوبس الطبي (Expo / React Native)

تطبيق للمرضى (بحث، حجز بتحقق OTP، حجوزاتي، إلغاء) وللموظفين (دخول، قائمة الحجوزات، تأكيد، تغيير موعد، إلغاء، إعادة إصدار رمز الإدارة).

## التشغيل محليًا
```bash
cd apps/mobile
npm install
EXPO_PUBLIC_API_BASE_URL=http://<ip-الجهاز>:4000/api/v1 npx expo start
```
- على الموبايل الحقيقي استخدم عنوان IP للجهاز اللي شغال عليه الـ API، مش localhost.
- نسخة ويب للتجربة: `npx expo export --platform web`.

## الأمان
- التوكن بيتخزن في `expo-secure-store`. التطبيق بيبعت `X-Client-Type: mobile` وقت الدخول ويستلم bearer token.
- لا تضع أي أسرار في متغيرات `EXPO_PUBLIC_*`، فهي بتظهر داخل التطبيق.

## البناء للنشر (EAS)
```bash
npm i -g eas-cli && eas login && eas build:configure
eas build --platform android --profile production
eas build --platform ios --profile production
```
مطلوب حساب Expo وحساب Google Play Console / Apple Developer. معرّف الحزمة: `com.motobas.health`.

## حالة التحقق
تم التحقق من: `tsc --noEmit`، تجميع Android، وتصدير الويب مع اختبار متصفح شامل. لم يُجرَّب البناء على جهاز حقيقي أو محاكي.

## غير موجود بعد
إشعارات الدفع، refresh tokens، شاشات الطبيب والإدارة.

<!-- gate proof: this line exists only to prove the mobile hold fires -->
