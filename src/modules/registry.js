// سجل الأقسام والأدوات المركزي لمختبر VESTRA.
// ------------------------------------------------------------------------
// الهدف: إضافة أداة جديدة أو قسم جديد يتم من هذا الملف فقط، بدون أي
// تعديل في App.jsx. المسار (route)، العنوان في الشريط العلوي، ظهور
// الأداة في صفحة "أدوات المختبر" وفي صفحة قسمها، كل ذلك يُبنى تلقائياً
// من العناصر المعرّفة هنا.
//
// لإضافة أداة جديدة:
//   1) أنشئ مكوّن React لها داخل src/components (أو src/modules/<قسم>).
//   2) أضف عنصراً واحداً في مصفوفة `modules` بالأسفل:
//      id فريد، title، desc، icon (من lucide-react)، tag، status
//      ('available' أو 'planned')، disciplines (مصفوفة أقسام الأداة)،
//      path (رابط الصفحة)، و Component (lazy import للمكوّن).
//   3) إذا احتاجت الأداة props إضافية غير {user, onNotice} الافتراضية،
//      أضف دالة getProps(ctx) تبني الـ props من سياق التطبيق.
//
// لإضافة قسم (discipline) جديد: أضف عنصراً في مصفوفة `departments`.
// ------------------------------------------------------------------------
import { lazy } from 'react'
import {
  Activity, Cpu, Files, GraduationCap, Grid2X2, Grid3X3, Layers3, Palette, Shapes,
  Sparkles, SwatchBook, WandSparkles,
} from 'lucide-react'

export const departments = [
  { id: 'fashion', title: 'الملابس والنسيج', en: 'FASHION & TEXTILE', desc: 'ابتكر الأزياء، جرّب الألوان والنقوش، واستكشف تنسيقات جديدة.', icon: SwatchBook, tone: 'mint' },
  { id: 'art', title: 'التربية الفنية', en: 'FINE ARTS', desc: 'حوّل أفكارك إلى تكوينات ورسومات وتجارب بصرية.', icon: Palette, tone: 'peach' },
  { id: 'digital', title: 'التصميم الرقمي', en: 'DIGITAL DESIGN', desc: 'صمّم الملصقات والهويات البصرية والمحتوى الإبداعي.', icon: Layers3, tone: 'lavender' },
  { id: 'decor', title: 'الفنون الزخرفية', en: 'DECORATIVE ARTS', desc: 'أنشئ وحدات زخرفية وأنماطاً وتكرارات فنية.', icon: Shapes, tone: 'blue' },
  { id: 'technology', title: 'التكنولوجيا والابتكار', en: 'TECHNOLOGY & INNOVATION', desc: 'صمّم الدوائر الإلكترونية ومخططات الأنظمة والنماذج التقنية التفاعلية.', icon: Cpu, tone: 'mint' },
  { id: 'edtech', title: 'تكنولوجيا التعليم', en: 'EDUCATIONAL TECHNOLOGY', desc: 'أدوات إنتاج ومعالجة المحتوى التعليمي: الصور وملفات PDF والوسائط، كلها داخل المتصفح.', icon: GraduationCap, tone: 'blue' },
]

// props الافتراضية لأي أداة لا تحدد getProps خاصة بها.
const defaultProps = (ctx) => ({ user: ctx.user, onNotice: ctx.onNotice })

export const modules = [
  {
    id: 'idea-generator', title: 'مولّد الأفكار', desc: 'حوّل وصفك إلى اتجاهات إبداعية أولية.',
    icon: WandSparkles, tag: 'توليد إبداعي', status: 'متاح الآن',
    disciplines: ['fashion', 'art', 'digital', 'decor'],
    path: '/tools/idea-generator',
    Component: lazy(() => import('../components/IdeaGeneratorSection')),
  },
  {
    id: 'design-analyzer', title: 'محلل التصميم', desc: 'احصل على ملاحظات حول التكوين والألوان.',
    icon: Activity, tag: 'تحليل بصري', status: 'متاح الآن',
    disciplines: ['fashion', 'art', 'digital', 'decor'],
    path: '/tools/design-analyzer',
    Component: lazy(() => import('../components/DesignAnalyzerSection')),
  },
  {
    id: 'moodboard', title: 'لوحة الإلهام', desc: 'اجمع المراجع والألوان والصور في مساحة واحدة.',
    icon: Grid2X2, tag: 'تنظيم بصري', status: 'متاح الآن',
    disciplines: ['fashion', 'art', 'digital', 'decor'],
    path: '/tools/moodboard',
    ownNav: true, // زر مستقل في الشريط الجانبي
    Component: lazy(() => import('../components/MoodboardSection')),
  },
  {
    id: 'materials-library', title: 'مكتبة الخامات', desc: 'استكشف الخامات والأنسجة والنقوش.',
    icon: SwatchBook, tag: 'مكتبة فنية', status: 'متاح الآن',
    disciplines: ['fashion', 'art', 'decor'],
    path: '/tools/materials-library',
    Component: lazy(() => import('../components/MaterialsLibrarySection')),
  },
  {
    id: 'color-studio', title: 'استوديو الألوان', desc: 'استخرج الألوان من الصور وكون لوحاتك واحفظها.',
    icon: Palette, tag: 'تصميم', status: 'متاح الآن',
    disciplines: ['fashion', 'art', 'digital', 'decor'],
    path: '/tools/color-studio',
    ownNav: true, // زر مستقل في الشريط الجانبي
    Component: lazy(() => import('../components/ColorStudioSection')),
  },
  {
    id: 'pattern-explorer', title: 'مستكشف النقوش', desc: 'أنشئ وحدات زخرفية متكررة وصدّرها بصيغ SVG وPNG.',
    icon: Grid3X3, tag: 'زخرفة وأنماط', status: 'متاح الآن',
    disciplines: ['fashion', 'art', 'decor'],
    path: '/tools/pattern-explorer',
    Component: lazy(() => import('../components/PatternExplorerSection')),
  },
  {
    id: 'fashion-studio', title: 'استوديو تصميم الأزياء', desc: 'صمّم القماش والنقوش ثم اختر قصة القطعة وراجع التصميم قبل التجربة الافتراضية.',
    icon: SwatchBook, tag: 'تصميم أزياء متكامل', status: 'متاح الآن',
    disciplines: ['fashion'],
    path: '/tools/fashion-studio',
    Component: lazy(() => import('../components/FashionDesignStudioSection')),
    getProps: (ctx) => ({ user: ctx.user, onNotice: ctx.onNotice, onTryOn: ctx.onTryOn }),
  },
  {
    id: 'circuit-studio', title: 'استوديو الدوائر الإلكترونية', desc: 'أنشئ مخططات الدوائر بالسحب والإفلات، وأضف المكونات ووصلاتها واحفظ تصميمك.',
    icon: Cpu, tag: 'تصميم تقني تفاعلي', status: 'متاح الآن',
    disciplines: ['technology'],
    path: '/tools/circuit-studio',
    Component: lazy(() => import('../components/ElectronicsCircuitStudio')),
  },
  {
    id: 'fashion-showroom', title: 'معرض الأزياء التفاعلي', desc: 'استكشف قطع الأزياء ونسّق إطلالتك على مانيكان ثلاثي الأبعاد قبل الانتقال لتجربة الكاميرا.',
    icon: SwatchBook, tag: 'FASHION SHOWROOM', status: 'متاح الآن',
    disciplines: ['fashion'],
    path: '/fashion-showroom',
    Component: lazy(() => import('../components/FashionShowroomSection')),
  },
  {
    id: 'virtual-try-on', title: 'التجربة الافتراضية', desc: 'جرّب قطعة ملابس على بث الكاميرا مباشرة باستخدام محرك Decart.',
    icon: Sparkles, tag: 'تجربة بالذكاء الاصطناعي', status: 'متاح الآن',
    disciplines: ['fashion'],
    path: '/tools/virtual-try-on',
    Component: lazy(() => import('../components/VirtualTryOnSection')),
    getProps: (ctx) => ({ user: ctx.user, onNotice: ctx.onNotice, initialDesign: ctx.tryOnDesign }),
  },

  {
    id: 'file-toolbox', title: 'صندوق أدوات الملفات', desc: 'قص وضغط وتحويل الصور، ودمج وتقسيم وضغط ملفات PDF، وصور ← PDF وPDF ← صور.',
    icon: Files, tag: 'ملفات ووسائط تعليمية', status: 'متاح الآن',
    disciplines: ['edtech'],
    path: '/tools/file-toolbox',
    Component: lazy(() => import('../components/FileToolboxSection')),
  },
  {
    id: 'vestra-toolbox', title: 'صندوق أدوات VESTRA', desc: 'مجموعة متكاملة لمعالجة الصور وملفات PDF والبرمجة والألوان والبيانات والملفات.', 
    icon: WandSparkles, tag: 'أدوات إنتاجية متعددة', status: 'متاح الآن',
    disciplines: ['fashion', 'art', 'digital', 'decor', 'technology'],
    path: '/tools/vestra-toolbox', ownNav: false,
    Component: lazy(() => import('../components/VestraToolboxSection')),
  },
]

// تبني props المناسبة لأداة معيّنة من سياق التطبيق (ctx يحتوي user، onNotice، إلخ).
export function getModuleProps(module, ctx) {
  return module.getProps ? module.getProps(ctx) : defaultProps(ctx)
}
