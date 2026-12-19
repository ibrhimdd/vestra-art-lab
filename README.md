# VESTRA ART LAB

مختبر إبداعي فني رقمي متعدد التخصصات مدعوم بالذكاء الاصطناعي، يستهدف طلاب كلية التربية النوعية.

## المجالات
- الملابس والنسيج.
- التربية الفنية.
- التصميم الرقمي.
- الفنون الزخرفية.
- التكنولوجيا والابتكار (مخططات الدوائر الإلكترونية).

## المعمارية التقنية المعتمدة
- الواجهة: React + Vite، والنشر على Vercel.
- المصادقة: Firebase Authentication.
- قاعدة البيانات: Cloud Firestore.
- تخزين الصور والفيديوهات: Cloudinary.
- الذكاء الاصطناعي: AI Provider Adapter قابل للتبديل.
- محرر الدوائر الإلكترونية: Konva.js + React Konva للرسم والتفاعل، مع فصل المحاكاة الكهربائية كمحرك مستقل لاحقاً.
- Firebase Storage غير مستخدم في المعمارية الحالية.

### دورة رفع الوسائط
1. يختار الطالب صورة أو فيديو من واجهة الموقع.
2. يرفع التطبيق الملف إلى Cloudinary باستخدام آلية رفع آمنة.
3. تستقبل الواجهة استجابة Cloudinary وتستخرج secure_url وpublic_id ونوع المورد وبياناته.
4. يحفظ التطبيق في Firestore مستند metadata يحتوي الرابط ومعرّف الملف ومالكه والمشروع المرتبط به.
5. يعرض التطبيق الوسائط لاحقاً بقراءة الرابط من Firestore.
6. حذف الملفات من Cloudinary يتم عبر خادم موثوق يتحقق من هوية المستخدم وملكيته.

Firestore يحفظ البيانات والروابط فقط، ولا يحفظ بايتات الصور والفيديوهات.

## وثائق المشروع
1. [فكرة المشروع ونطاقه](docs/PROJECT_OVERVIEW.md)
2. [خريطة الهيكل المعماري](docs/PROJECT_STRUCTURE.md)
3. [حالة التنفيذ](docs/PROJECT_STATUS.md)
4. [خطة المراحل](docs/ROADMAP.md)
5. [تعليمات التسليم لأي نموذج ذكاء اصطناعي](docs/AI_HANDOFF.md)

## التشغيل
npm install
npm run dev
npm run build

## إعداد التجربة الافتراضية المباشرة
- أضف `DECART_API_KEY` في Vercel Project → Settings → Environment Variables (Production وPreview).
- المفتاح دائم وسري ويُستخدم داخل `api/realtime-token.js` فقط؛ لا تضفه إلى متغير يبدأ بـ `VITE_` ولا إلى GitHub.
- يحتاج endpoint إلى `VITE_FIREBASE_API_KEY` الموجود أصلاً للتحقق من جلسة Firebase قبل إصدار Decart client token قصير العمر.
- بعد إضافة المفتاح، أعد نشر المشروع. تجربة الملابس تستخدم الكاميرا وWebRTC، ويجب أن يوافق المستخدم صراحة على إرسال بث الكاميرا وصورة القطعة إلى Decart.
- قد يستهلك تشغيل التجربة رصيد Decart بحسب مدة الفيديو؛ أوقف الجلسة عند الانتهاء.

## قواعد العمل
- اقرأ README وdocs/AI_HANDOFF.md وdocs/PROJECT_STATUS.md قبل التعديل.
- حدّث PROJECT_STATUS.md بعد كل مرحلة.
- لا تحذف وظيفة قائمة دون موافقة صاحب المشروع.
- لا تضع مفاتيح سرية أو Cloudinary API Secret أو Firebase Admin credentials في المستودع.
- لا تعتبر أي أداة مكتملة لمجرد ظهور واجهتها؛ اختبرها وظيفياً.
- لا تستخدم PHP أو MySQL أو Firebase Storage في التصميم الحالي دون قرار جديد صريح.
- لا تدّعِ نجاح خدمة أو اختبار دون تنفيذه فعلياً.


## VESTRA Toolbox
- افتح `/tools/vestra-toolbox` من داخل مساحة العمل.
- تضم الوحدة Image Studio وPDF Studio وCode Studio وColor Studio وData Studio وFile Studio.
- معظم العمليات محلية داخل المتصفح ولا تحتاج مفاتيح API.
- PDF merge/split يستخدم مكتبة `pdf-lib`.
- الملفات المختارة لا تُرفع تلقائياً إلى Cloudinary أو Firestore.
