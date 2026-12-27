# الأدوات المجانية والبدائل (Free stack)

القاعدة من هنا: لكل خدمة مدفوعة نبحث عن بديل مجاني بيعمل نفس الشغل، ونكتب حدوده بمصدر. الأرقام دي اتشافت من صفحات رسمية يوم 26 نوفمبر 2026 وممكن تتغير، راجع الرابط قبل ما تعتمد عليها. اللي مفيش له مصدر رسمي مكتوب عليه "غير متأكد".

## ملاحظة عن الفيديو
الفيديو (محاضرة تصميم أنظمة بمثال أوبر) ما بيقولش في الكلام إن "الأدوات مجانية". الحاجة الوحيدة اللي اتذكرت عن التكلفة إن نظام H3 "مفتوح المصدر". الأدوات اللي اتذكرت فيه (WebSockets, Redis/In-memory, Message Queue, H3) كلها مفتوحة المصدر أو بتتركب على سيرفرك من غير ترخيص مدفوع. الفلوس في أي مشروع بتروح في الخدمات اللي حوالين الكود (استضافة، رسائل، متاجر)، وده اللي الجدول تحت بيغطيه.

## الجدول
| الاحتياج | الحل المجاني | الحدود | المصدر | استخدمناه في المشروع؟ |
|---|---|---|---|---|
| كود المشروع (NestJS, Next.js, Prisma, PostgreSQL, Redis, Expo SDK) | مفتوح المصدر | بدون رسوم ترخيص. Expo SDK مجاني MIT | https://expo.dev/pricing/ | نعم، كله |
| سيرفر | Oracle Cloud Always Free (ARM) | 1500 ساعة OCPU و9000 GB-ساعة شهريًا، يعني 2 OCPU و12 GB رام لحساب Always Free. بيطلب بطاقة للتسجيل، والسعة ممكن تكون مش متاحة في ريجن معين، ومش متاح في كل الدول | https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm . وفي خبر إن Oracle قللت الحصة من 4 إلى 2 OCPU: https://linuxiac.com/oracle-quietly-cuts-free-tier-ampere-a1-resources-in-half/ | ملف النشر شغال على ARM من حيث المبدأ (الصور متعددة المعماريات)، لكن مش مجرب. حطينا حدود ذاكرة للحاويات عشان تناسب سيرفر صغير |
| قاعدة بيانات مُدارة بدل ما نشغلها بنفسنا | Neon (Postgres) مجاني | 1 GB تخزين لكل مشروع، 100 CU-ساعة شهريًا للمشروع | https://neon.com/pricing | لا. بديل لو مش عايز تدير Postgres بنفسك. مش مجرب مع Prisma هنا |
| قاعدة بيانات بديلة | Supabase مجاني | 500 MB، والمشروع بيتوقف بعد أسبوع نشاط قليل | https://supabase.com/kb/faqs/platform/database-only-cost | لا. التوقف الأوتوماتيكي مش مناسب لنظام حجوزات |
| Redis (rate limit) | Redis جوه docker-compose على نفس السيرفر | مجاني. حدينا ذاكرته 128 MB | كان مثبت في مسار الـDocker المؤرشف (infra/archive). النشر الحالي على Render ما فيهوش Redis | لا |
| Redis مُدار | Upstash مجاني | 500 ألف أمر شهريًا، 250 MB | https://upstash.com/blog/upstash-vs-redis-cloud-a-2026-comparison | لا. الكود بيقبل رابط rediss:// لكن ما جربتوش |
| شهادة HTTPS | Let's Encrypt عن طريق Caddy | مجانية | https://letsencrypt.org/ | نعم (Caddy في ملف النشر) |
| دومين | بدون دومين: اسم فرعي مجاني زي DuckDNS | مجاني | https://www.duckdns.org/domains | لا. جربه قبل ما تعتمد عليه. شهادة HTTPS على النطاقات المشتركة ليها حدود Let's Encrypt وما تأكدتش منها |
| دومين مصري | .eg | يبدأ من 845 ج.م/سنة (Category) أو 845 ج.م/سنة للأفراد (Me)، ويحتاج مستندات | https://domain.eg/info/domain-registration-prices | مدفوع. مفيش بديل مجاني بنفس الشكل الرسمي |
| إشعارات الموبايل (Push) | Expo Push Service | بدون تكلفة للإرسال. حد 600 إشعار في الثانية للمشروع (مصدر ثانوي) | https://docs.expo.dev/push-notifications/faq . و FCM برضه مجاني: https://firebase.google.com/products/cloud-messaging | نعم (PUSH_PROVIDER=expo) |
| بناء التطبيق | EAS Build مجاني | 15 بناء أندرويد و15 iOS شهريًا بأولوية منخفضة | https://expo.dev/pricing/ | نعم (README التطبيق) |
| متجر Google Play | لا يوجد مجاني | رسوم تسجيل 25 دولار مرة واحدة، وبيطلب هوية وبطاقة بنفس الاسم القانوني | https://support.google.com/googleplay/android-developer/answer/6112435 | بديل مجاني للتجربة: ملف APK يتوزع مباشرة (من غير المتجر) |
| متجر Apple | لا يوجد مجاني للنشر | 99 دولار سنويًا. الإعفاء للجهات غير الربحية والتعليمية والحكومية بشروط | https://developer.apple.com/programs/ , https://developer.apple.com/help/account/membership/fee-waivers/ | بديل مجاني: التطبيق شغال كموقع ويب (PWA/الويب) على iPhone |
| رسالة واتساب (OTP وتأكيد الحجز) | Meta WhatsApp Cloud API | أول 1000 رسالة "خدمة" شهريًا لكل رقم مجانية، والرسائل داخل نافذة الدخول المجانية (حتى 7 أيام) مجانية. رسائل القوالب (OTP/تأكيد) بتتحاسب: حوالي 0.0036 دولار للرسالة لأرقام مصر (مصدر ثانوي) | https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing , https://broadchat.in/whatsapp-api-pricing/egypt | مش مجاني بالكامل. المشروع بيدعم أي مزود عن طريق webhook |
| بديل مجاني للرسائل | بوت تليجرام | إرسال الرسائل لمستخدمي البوت مجاني. حد 30 رسالة في الثانية | https://core.telegram.org/bots/faq/ | نعم، مبني ومختبر ضد خادم وهمي. التفاصيل في docs/TELEGRAM.md. لم يُجرَّب ببوت حقيقي |
| تقليل تكلفة OTP | OTP_REQUIRED=false | مجاني لكن بيفتح الباب لحجوزات وهمية. الحماية الباقية: حدود لكل رقم ولكل IP | docs/OPERATIONS.md | متاح كخيار، مش موصى بيه |
| مراقبة التوقف | UptimeRobot مجاني | 50 مونيتور وفحص كل 5 دقايق، مسموح للاستخدام التجاري | https://uptimerobot.com/pricing/ | نعم، وثقناه |
| تتبع الأخطاء | Sentry Developer مجاني | 5,000 خطأ شهريًا، مشروع واحد لكل تطبيق، تنبيهات بريد | https://sentry.io/pricing/ | نعم، مدمج في الـAPI والموقع (شوف الجزء اللي تحت) |
| إيميل (غير مستخدم حاليًا) | Brevo مجاني | 300 رسالة يوميًا | https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans | المشروع مابيبعتش إيميل |
| تخزين ملفات (غير مستخدم حاليًا) | Cloudflare R2 | 10 GB شهريًا، بدون رسوم خروج بيانات | https://developers.cloudflare.com/r2/pricing/ | المشروع مابيخزنش ملفات |
| خرائط (غير مستخدمة حاليًا) | OpenStreetMap + Leaflet | البيانات مجانية. سيرفر الخرائط الرسمي له سياسة استخدام ومش لكل حجم | https://operations.osmfoundation.org/policies/tiles/ | مفيش خرائط في المشروع |
| فلترة السبام في نموذج الحجز | Cloudflare Turnstile مجاني | عدد تحققّات غير محدود تقريبًا، بدون ما ينقل الدومين لـCloudflare | https://developers.cloudflare.com/turnstile/ | نعم، على صفحة الحجز (شوف الجزء اللي تحت) |
| استضافة صفحة الموقع بس | Cloudflare Pages | الملفات الثابتة بدون حد. 500 نشر شهريًا | https://developers.cloudflare.com/pages/platform/limits/ | لا. موقعنا Next.js بسيرفر، فبيشتغل على نفس السيرفر |

## أقل تكلفة واقعية للإطلاق التجريبي
سيرفر Oracle المجاني (لو اتقبل حسابك) + Caddy/Let's Encrypt + Postgres وRedis على نفس السيرفر + Expo Push + EAS Build + UptimeRobot + رابط APK. التكلفة الفعلية: صفر، ما عدا الرسائل (واتساب مدفوع بسعر صغير) والدومين لو عايز .eg. للنشر على المتاجر: 25 دولار مرة لـ Google Play و99 دولار سنويًا لـ Apple.

## مخاطر المجاني
- سيرفر مجاني من غير ضمان خدمة. خد نسخة احتياطية خارج السيرفر.
- حدود المجاني بتتغير (Oracle قللت حصتها مرة). راجع الأرقام كل فترة.
- بيانات الصحة حساسة: استضافة بره مصر محتاجة رأي قانوني (docs/LEGAL-COMPLIANCE-CHECKLIST.md).

## التكلفة عند التوسع
صفحة مستقلة بالأرقام: `docs/project-pack/12-scaling-costs.md` — تكلفة المشروع دلوقتي، وعند ١٠ و٥٠ و٢٠٠ عيادة، وإمتى بيكسر أول حد مجاني، والأسعار مقروءة من صفحات Render وNeon وExpo وCloudflare R2 في ٢٧ ديسمبر ٢٠٢٦.

## تتبع الأخطاء (Sentry)

الـAPI والموقع بيبلّغوا Sentry بأي خطأ سيرفر (5xx) وبأي خطأ في المتصفح، ومعاه المسار (route) والإصدار (release = النسخة + أول 7 حروف من الكوميت) ونوعه (سيرفر ولا متصفح).

- **اللي بيتبعت**: اسم الخطأ، الرسالة، الـstack، المسار، الإصدار، المتصفح/السيرفر.
- **اللي مابيتبعتش خالص**: جسم الطلب، الـquery string، الكوكيز، الهيدرز، بيانات المستخدم، والمتغيرات المحلية في الـstack. ولو رقم موبايل أو إيميل ظهر جوّه رسالة خطأ بيتبدّل بـ`[number]`/`[email]` قبل الإرسال. ده مضبوط من `dataCollection` في `apps/api/src/common/sentry.ts` و`apps/web/instrumentation.ts` و`apps/web/app/_components/ErrorReporter.tsx`.
- **حماية الحصة المجانية**: أخطاء 4xx مابتتبعتش (دي إجابة للعميل مش عطل)، وطلبات البوتات والـmonitors مابتتبعتش، وأخطاء إضافات المتصفح وأخطاء الشبكة المتوقعة في المتصفح مابتتبعتش.
- **من غير DSN**: مفيش أي حاجة بتتبعت ومفيش سكربت بيتحمّل في المتصفح.

المتغيرات: `SENTRY_DSN` (الـAPI)، `NEXT_PUBLIC_SENTRY_DSN` (الموقع، وقت البناء).

## فلترة السبام في الحجز (Cloudflare Turnstile)

الودجت على صفحة الحجز بيدي توكن، والـAPI بيسأل Cloudflare عليه. النتيجة **بتزوّد سقف المحاولات بس ومابتقولش لأ لحجز**: توكن سليم بيرفع المحاولات لـ40 كل ربع ساعة من نفس العنوان، وتوكن غلط أو ناقص أو Cloudflare نفسها واقعة أو بطيئة بيرجّع الحاجز للحالة اللي كانت قبل Turnstile (التحدي الصامت اللي في `booking-challenge.ts` وحدوده). يعني مريض عمره ما بيتمنع من الحجز بسبب الطبقة دي.

المتغيرات: `TURNSTILE_SECRET_KEY` (الـAPI)، `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (الموقع، وقت البناء).
