import type {
  DashboardStatsConfig,
  NewsItem,
  PortalInquiry,
  PortalSection,
  PortalService,
  PortalSettingsPublic,
  StatWidget,
} from '../types/portal';

import {
  newsCommunityAidImg,
  newsInclusionRegistryImg,
  newsOfficialGatheringImg,
  newsPortalLaunchImg,
} from './portalAssets';
import { PINNED_NEW_INCLUSION_SHEET_KEY } from './pinnedNewInclusionSheet';

export const LEGACY_TEST_SPREADSHEET_ID =
  '1HIxoBKiAd85XDhxe6wPF8BMVZuJXVwb8CWCNB_UrnoU';

export const DEFAULT_SPREADSHEET_ID = PINNED_NEW_INCLUSION_SHEET_KEY;

export const DEFAULT_STATS_CONFIG: DashboardStatsConfig = {
  showTotalRequests: true,
  showPendingRequests: true,
  showApprovedRequests: true,
  showRejectedRequests: true,
  showActiveCitizens: true,
  showSuspendedCitizens: true,
  showSupportersForms: true,
  showActiveServices: true,
  showNewsAndSections: true,
};

export const DEFAULT_PUBLIC_SETTINGS: PortalSettingsPublic = {
  title: 'حركة الصادقون - مجموعة المركز',
  subtitle: 'البوابة الإلكترونية الرسمية',
  regionLabel: 'العراق · مجموعة المركز',
  heroEyebrow: 'البوابة الإلكترونية الرسمية',
  heroDescription:
    'منصة موحدة للخدمات الإلكترونية، متابعة الطلبات، والأخبار والإعلانات الرسمية.',
  servicesKicker: 'خدماتنا الإلكترونية',
  servicesHeading: 'كيف يمكننا مساعدتك؟',
  servicesDescription: 'اختر الخدمة المناسبة وابدأ بتقديم طلبك إلكترونياً.',
  servicesHomeCount: 3,
  requestPrefix: 'SQ',
  sheetsInquiryEnabled: true,
  logoUrl: '',
  chantEnabled: true,
  chantButtonLabel: 'ردّد الشعار',
  chantTitle: 'شعار حركة الصادقون - مجموعة المركز',
  chantSubtitle: 'استمع إلى الشعار الرسمي بدقة عالية وإيقاع Pop واضح ونقي',
  chantAudioUrl: '',
  chantHasStoredAudio: false,
  chantAudioMime: '',
  chantChunkCount: 0,
  chantAudioVersion: 1,
  chantPopMastering: true,
};

export const DEFAULT_STAT_WIDGETS: StatWidget[] = [
  {
    id: 'stat-new-inclusion-all',
    title: 'مسجلو شيت الشمول الجديد (المثبّت)',
    subtitle: 'إجمالي الأسماء المدرجة في شيت العاطلين المثبّت',
    sourceType: 'pinned_sheet_count',
    spreadsheetId: PINNED_NEW_INCLUSION_SHEET_KEY,
    sheetName: 'الورقة1',
    countMode: 'all_rows',
    shortageColumn: 'النقوصات',
    accent: 'gold',
    active: true,
    order: 1,
  },
];

export const DEFAULT_INQUIRIES: PortalInquiry[] = [
  {
    id: 'unemployed-new-inclusion',
    title: 'استعلام عن أسماء العاطلين - الشمول الجديد',
    description:
      'الاستعلام عن أسماء العاطلين للشمول الجديد باستخدام رقم الهاتف حصراً، مع عرض البطاقة الملكية وحالة اكتمال المعاملة والنقوصات من الشيت المثبّت.',
    type: 'sheets_phone',
    iconName: 'Users',
    spreadsheetId: PINNED_NEW_INCLUSION_SHEET_KEY,
    sheetName: 'الورقة1',
    shortageColumn: 'النقوصات',
    appsScriptUrl: '',
    active: true,
    order: 1,
  },
  {
    id: 'portal-request-status',
    title: 'استعلام عن حالة طلب خدمة',
    description:
      'معرفة آخر تحديث لحالة الطلبات المقدمة عبر البوابة الإلكترونية باستخدام رقم الطلب ورقم الهاتف المسجل.',
    type: 'request_code',
    iconName: 'Search',
    spreadsheetId: '',
    sheetName: '',
    shortageColumn: '',
    appsScriptUrl: '',
    active: true,
    order: 2,
  },
];

export const DEFAULT_SERVICES: PortalService[] = [
  {
    id: 'medical-assistance',
    title: 'طلب مساعدة طبية',
    desc: 'تقديم طلب دعم لعلاج أو عملية جراحية أو احتياج صحي.',
    iconName: 'Plus',
    sheetName: 'المساعدة الطبية',
    active: true,
    order: 1,
    fields: [
      { key: 'full_name', name: 'الاسم الكامل', type: 'text', required: true, placeholder: 'الاسم الثلاثي أو الرباعي' },
      { key: 'phone', name: 'رقم الهاتف', type: 'tel', required: true, placeholder: '077xxxxxxxx' },
      { key: 'address', name: 'عنوان السكن', type: 'text', required: true, placeholder: 'المحافظة - القضاء - المنطقة' },
      { key: 'medical_type', name: 'نوع المساعدة الطبية', type: 'text', required: true, placeholder: 'علاج / عملية جراحية / مستلزمات طبية' },
      { key: 'details', name: 'تفاصيل الطلب', type: 'textarea', required: false, placeholder: 'اشرح الحالة الصحية باختصار' },
    ],
  },
  {
    id: 'humanitarian-assistance',
    title: 'طلب مساعدة إنسانية',
    desc: 'تقديم طلب مساعدة للحالات الإنسانية والمعيشية.',
    iconName: 'Users',
    sheetName: 'المساعدة الإنسانية',
    active: true,
    order: 2,
    fields: [
      { key: 'full_name', name: 'الاسم الكامل', type: 'text', required: true, placeholder: 'الاسم الكامل' },
      { key: 'phone', name: 'رقم الهاتف', type: 'tel', required: true, placeholder: '077xxxxxxxx' },
      { key: 'address', name: 'عنوان السكن', type: 'text', required: true, placeholder: 'المحافظة - المنطقة' },
      { key: 'assistance_type', name: 'نوع المساعدة المطلوبة', type: 'text', required: true, placeholder: 'سلة غذائية / سكن / إعانة عاجلة' },
      { key: 'details', name: 'تفاصيل الحالة', type: 'textarea', required: false, placeholder: 'اذكر تفاصيل الحالة الإنسانية' },
    ],
  },
  {
    id: 'livelihood-support',
    title: 'طلب إعانة معيشية',
    desc: 'تقديم طلب مساعدة معيشية أو دعم للعاطلين عن العمل.',
    iconName: 'ClipboardList',
    sheetName: 'العاطلين',
    active: true,
    order: 3,
    fields: [
      { key: 'full_name', name: 'الاسم الكامل', type: 'text', required: true, placeholder: 'الاسم الرباعي' },
      { key: 'phone', name: 'رقم الهاتف', type: 'tel', required: true, placeholder: '077xxxxxxxx' },
      { key: 'mother_name', name: 'اسم الأم', type: 'text', required: false, placeholder: 'اسم الأم الثلاثي' },
      { key: 'address', name: 'عنوان السكن', type: 'text', required: true, placeholder: 'عنوان السكن الحالي' },
      { key: 'occupation', name: 'المهنة / الوضع الوظيفي', type: 'text', required: false, placeholder: 'عاطل عن العمل / كاسب' },
      { key: 'education', name: 'التحصيل الدراسي', type: 'text', required: false, placeholder: 'ابتدائية / ثانوية / بكالوريوس' },
      { key: 'details', name: 'تفاصيل الطلب', type: 'textarea', required: false, placeholder: 'ملاحظات إضافية' },
    ],
  },
  {
    id: 'citizen-profile',
    title: 'عمل بروفايل المواطن',
    desc: 'إنشاء ملف تعريفي للمواطن لتسهيل تنظيم بياناته وطلبات الخدمات ومتابعتها.',
    iconName: 'UserCheck',
    sheetName: 'بروفايل المواطن',
    active: true,
    order: 4,
    fields: [
      { key: 'full_name', name: 'الاسم الكامل', type: 'text', required: true, placeholder: 'الاسم الكامل' },
      { key: 'phone', name: 'رقم الهاتف', type: 'tel', required: true, placeholder: '077xxxxxxxx' },
      { key: 'governorate', name: 'المحافظة', type: 'text', required: true, placeholder: 'ذي قار / بغداد / ...' },
      { key: 'district', name: 'القضاء والناحية', type: 'text', required: true, placeholder: 'القضاء والناحية' },
      { key: 'address', name: 'عنوان السكن', type: 'text', required: true, placeholder: 'الحي أو القرية' },
      { key: 'occupation', name: 'المهنة', type: 'text', required: false, placeholder: 'المهنة الحالية' },
    ],
  },
  {
    id: 'review',
    title: 'طلبات المراجعة',
    desc: 'تقديم طلب مراجعة ومتابعة حالته إلكترونياً.',
    iconName: 'FileText',
    sheetName: 'طلبات المراجعة',
    active: true,
    order: 5,
    fields: [
      { key: 'full_name', name: 'الاسم الكامل', type: 'text', required: true, placeholder: 'الاسم الكامل' },
      { key: 'phone', name: 'رقم الهاتف', type: 'tel', required: true, placeholder: '077xxxxxxxx' },
      { key: 'previous_code', name: 'رقم الطلب السابق', type: 'text', required: false, placeholder: 'مثال: SQ-12AB34CD' },
      { key: 'subject', name: 'موضوع المراجعة', type: 'text', required: true, placeholder: 'موضوع المراجعة' },
      { key: 'details', name: 'تفاصيل الطلب', type: 'textarea', required: false, placeholder: 'تفاصيل المراجعة' },
    ],
  },
];

export const DEFAULT_NEWS: NewsItem[] = [
  {
    id: 'n1',
    title: 'إطلاق البوابة الإلكترونية لمجموعة المركز',
    body: 'من خلال هذه البوابة يمكن متابعة الأخبار والخدمات وتقديم الطلبات والاستعلام عنها بسهولة وبموثوقية عالية عبر المنظومة المركزية.',
    date: '2026-12-05',
    image: newsPortalLaunchImg,
    ticker: true,
    published: true,
  },
  {
    id: 'n2',
    title: 'بوابة التواصل والخدمات الإلكترونية واستقبال الطلبات',
    body: 'نسعى إلى تنظيم استقبال الطلبات وتسهيل وصول المواطنين إلى الخدمات والمعلومات الرسمية بدقة وسرعة وموثوقية عالية.',
    date: '2026-12-05',
    image: newsCommunityAidImg,
    ticker: true,
    published: true,
  },
  {
    id: 'n3',
    title: 'تحديث استعلام أسماء العاطلين - الشمول الجديد',
    body: 'أُتيح الآن الاستعلام الفوري برقم الهاتف عن أسماء الشمول الجديد وحالة اكتمال المعاملات والنقوصات المسجلة إلكترونياً.',
    date: '2026-12-06',
    image: newsInclusionRegistryImg,
    ticker: true,
    published: true,
  },
  {
    id: 'n4',
    title: 'تفعيل استمارة المحبين الإلكترونية وربط ملفات المواطنين',
    body: 'يمكن للمواطنين المسجلين تعبئة استمارة المحبين المعتمدة داخل ملفهم الشخصي لمتابعتها وحفظها ضمن السجل المركزي الموحّد.',
    date: '2026-12-06',
    image: newsOfficialGatheringImg,
    ticker: false,
    published: true,
  },
];

export const DEFAULT_SECTIONS: PortalSection[] = [
  {
    id: 's1',
    title: 'عن مجموعة المركز',
    description: 'منصة إلكترونية موحدة للتواصل وتنظيم الخدمات والأنشطة.',
    items: ['التواصل المؤسسي', 'متابعة الطلبات', 'نشر الأخبار والإعلانات'],
    order: 1,
    published: true,
  },
  {
    id: 's2',
    title: 'إرشادات المراجعين',
    description: 'يرجى إدخال المعلومات بصورة دقيقة لضمان متابعة الطلب.',
    items: [
      'تأكد من صحة رقم الهاتف',
      'احتفظ برقم الطلب',
      'تابع حالة الطلب من صفحة الاستعلام',
    ],
    order: 2,
    published: true,
  },
];
