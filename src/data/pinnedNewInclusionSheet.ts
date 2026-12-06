import { canonicalPhone, formatDisplayPhone } from '../lib/firebase';
import type { CitizenSheetLookupResult, PortalInquiry } from '../types/portal';

export interface PinnedSheetRow {
  serialNumber: string;
  fullName: string;
  motherName: string;
  address: string;
  phone: string;
  shortage: string;
}

export const PINNED_NEW_INCLUSION_SHEET_KEY = 'pinned-new-inclusion-sheet';

/**
 * Pinned Google Sheet dataset for "استعلام عن أسماء العاطلين - الشمول الجديد"
 * Sourced directly from the official CSV sheet provided by the administration.
 */
export const PINNED_NEW_INCLUSION_ROWS: PinnedSheetRow[] = [
  { serialNumber: '1', fullName: 'محمد علي كاظم مالك الخفاجي', motherName: 'نعيمه داود سلمان', address: 'الناصريه- حي سومر', phone: '7811845667', shortage: '' },
  { serialNumber: '2', fullName: 'كامل مطير خليف عيلان البدري', motherName: 'دله غافل رياء', address: 'الناصريه- حي اور', phone: '7807152925', shortage: '' },
  { serialNumber: '3', fullName: 'حلمي اياد نويع نور', motherName: 'رقيه جاسم محمد', address: 'الناصريه- الموحيه', phone: '7810334589', shortage: 'نقص اللقب' },
  { serialNumber: '4', fullName: 'منتصر رشيد جبر خفي', motherName: 'نازك نعيم عبدالعالي', address: 'الناصريه-ال زيرج', phone: '7808290675', shortage: 'نقص اللقب' },
  { serialNumber: '5', fullName: 'علي حسين عريمط محان السالمي', motherName: 'وسيله صباح محان', address: 'الناصريه-الصخيين', phone: '7883705423', shortage: '' },
  { serialNumber: '6', fullName: 'علي عيسى نايف حبش', motherName: 'نوف سالم', address: 'الناصريه-حي الفداء', phone: '7812442181', shortage: 'نقص اللقب ونقص اسم الام الثالث' },
  { serialNumber: '7', fullName: 'عباس عبدالله مراد رشيد السالمي', motherName: 'صبره صباح محان', address: 'الناصريه-حي الشهداء', phone: '7852218021', shortage: '' },
  { serialNumber: '8', fullName: 'حسين حمد كريم عبدالعالي الازيرجاوي', motherName: 'ناهده حميد جبر', address: 'الناصريه- الشوفه', phone: '7816944092', shortage: '' },
  { serialNumber: '9', fullName: 'علي الهادي احمد سلمان سلطان العبودي', motherName: 'انعام عبد علي سلطان', address: 'الناصريه-مدينه الصدر', phone: '7882589288', shortage: '' },
  { serialNumber: '10', fullName: 'حسن عباس ريسان عوده العتابي', motherName: 'رباب عاشور سلمان', address: 'الناصريه-حي الجامعه', phone: '7810018181', shortage: '' },
  { serialNumber: '11', fullName: 'حيدر مشتاق داود سلمان الخفاجي', motherName: 'اخلاص حريب حليحل', address: 'ذي قار-الغراف', phone: '7810208523', shortage: '' },
  { serialNumber: '12', fullName: 'عباس علي حسين رزاق الشاوي', motherName: 'بشرى كامل مطر', address: 'الناصريه-حي الرافدين', phone: '7828645033', shortage: '' },
  { serialNumber: '13', fullName: 'غازي ازهر قاسم حلو النعيمي', motherName: 'فاطمه ماهر خشن', address: 'الناصريه-حي الفداء', phone: '7867004646', shortage: '' },
  { serialNumber: '14', fullName: 'مهند مبارك عطشان الحميدي', motherName: 'انتصار سعد جياد عطشان', address: 'ذي قار-الشطره', phone: '7807869093', shortage: '' },
  { serialNumber: '15', fullName: 'هشام علي هاشم مدلول الحسيناوي', motherName: 'ناهدة ناصر نعاس', address: 'الناصرية -الصخيين', phone: '7838805388', shortage: '' },
  { serialNumber: '16', fullName: 'عون فاخر شليبه جابر الحسيني', motherName: 'سعديه جبر حسن', address: 'الناصرية - القرية العصرية', phone: '07811755298', shortage: '' },
  { serialNumber: '17', fullName: 'منتظر شبيب جبار عوفي ال حسن', motherName: 'وداد ثجيل زوير', address: 'الناصريه-حي اريدو', phone: '7810091645', shortage: '' },
  { serialNumber: '18', fullName: 'محمد حسين عبد حسين التميمي', motherName: 'امل هادي عواد', address: 'الناصريه-مدينه الصدر', phone: '7807708491', shortage: '' },
  { serialNumber: '19', fullName: 'صفاء حسين عبد حسين التميمي', motherName: 'امل هادي عواد', address: 'الناصريه-مدينه الصدر', phone: '7809944565', shortage: '' },
  { serialNumber: '20', fullName: 'سجاد مهدي داود سلمان الخفاجي', motherName: 'جميله عوده حسين', address: 'الناصريه-حي الرافدين', phone: '7872780893', shortage: '' },
  { serialNumber: '21', fullName: 'محمد علي دشر عطيه الكناني', motherName: 'فاطمه كاظم عبد', address: 'الناصريه-مدينه الصدر', phone: '7800507052', shortage: '' },
  { serialNumber: '22', fullName: 'محمود نعيم هليل حوين الجاسم', motherName: 'فوزيه عبادي حوين', address: 'ذي قار-ناحيه اور', phone: '7821582840', shortage: '' },
  { serialNumber: '23', fullName: 'احمد رضا حسن موسى ال نصار', motherName: 'فضيله راجي كاظم', address: 'ذي قار-ناحيه اور', phone: '7847486637', shortage: '' },
  { serialNumber: '24', fullName: 'محمد حسن عويد عبود', motherName: 'ايمان جمعه عبود', address: 'الناصريه-الموحيه', phone: '7803595422', shortage: 'نقص اللقب فقط' },
  { serialNumber: '25', fullName: 'حيدر علي هاشم عبد الحسين', motherName: '', address: 'الناصريه-حي اريدو', phone: '7809131479', shortage: 'نقص اللقب فقط' },
  { serialNumber: '26', fullName: 'ليث عقيل حسن الخيكاني', motherName: 'هناء محمد عويد', address: '', phone: '7815971205', shortage: 'نقص اللقب واسم الجد الرابع ونقص في عنوان السكن' },
  { serialNumber: '27', fullName: 'محمد ظاهر نعمه علي الخفاجي', motherName: 'كاظميه عبد جاسم', address: 'الناصريه-حي العسكري', phone: '7800002245', shortage: '' },
  { serialNumber: '28', fullName: 'سجاد جواد كاظم عوده علي الطويني', motherName: 'زهره كاظم ذبيح', address: 'الناصريه-حي السبل', phone: '7827440513', shortage: '' },
  { serialNumber: '29', fullName: 'علي حيدر هاشم محمد العبيدي', motherName: 'انوار شاكر عبد', address: 'الناصريه-شارع 20', phone: '7810653200', shortage: '' },
  { serialNumber: '30', fullName: 'عبدالله مجبل كاظم خلاف البدري', motherName: 'نوال كامل عطيه', address: 'الناصريه-حي اريدو', phone: '7805436822', shortage: '' },
  { serialNumber: '33', fullName: 'يوسف احمد عبد جاسم الساعدي', motherName: 'وسن مزهر شالوش', address: 'غير محدد', phone: '7780401896', shortage: 'نقص في محل السكن' },
  { serialNumber: '34', fullName: 'سجاد جواد كاظم حسن السهلاني', motherName: 'نزيهه نعمه مطلك رقم الهاتف', address: 'غير محدد', phone: '7829792877', shortage: 'نقص في محل السكن' },
  { serialNumber: '35', fullName: 'منتظر اياد كاظم', motherName: 'هناء عبد عبد الحسن', address: 'غير محدد', phone: '7838307747', shortage: 'نقص في محل السكن ونقص اسم الجد الرابع واللقب' },
  { serialNumber: '36', fullName: 'حسن نعمه مطلك حسين', motherName: 'السهلاني اسم', address: 'غير محدد', phone: '7815366277', shortage: 'نقص في محل السكن ونقص اسم الام ونقص في اللقب' },
  { serialNumber: '37', fullName: 'ابتسام حايف الخليف جبر إل معمر', motherName: '', address: 'غير محدد', phone: '7872870839', shortage: 'نقص في محل السكن ونقص في اسم الام' },
  { serialNumber: '38', fullName: 'عبدالله شعلان سعدون النصرالله', motherName: 'مريم كاظم حامد', address: 'غير محدد', phone: '7801466577', shortage: 'نقص في محل السكن واللقب' },
  { serialNumber: '39', fullName: 'يوسف احمد عبد جاسم الساعدي', motherName: 'وسن مزهر شالوش', address: 'غير محدد', phone: '7780401896', shortage: 'نقص في محل السكن' },
  { serialNumber: '40', fullName: 'عماد كامل يونس السهلاني', motherName: 'شكريه ثامر فهد', address: 'غير محدد', phone: '7823886623', shortage: 'نقص في محل السكن' },
  { serialNumber: '41', fullName: 'ميسره عبد الغني عطار عباس الانجم', motherName: 'سهام كشيش عوده', address: 'غير محدد', phone: '7801474855', shortage: 'نقص في محل السكن' },
  { serialNumber: '42', fullName: 'عباس قحطان خالد حمود', motherName: 'صايرين علي راضي', address: 'غير محدد', phone: '7882252183', shortage: 'نقص في محل السكن واللقب' },
  { serialNumber: '43', fullName: 'سعد غضب ضهد الخليفي', motherName: 'فتيه حزام خليف', address: 'غير محدد', phone: '7828999189', shortage: 'نقص في محل السكن واسم الجد الرابع' },
  { serialNumber: '44', fullName: 'سجاد علي خلف الكناني', motherName: 'فطيمه دشر منثر', address: 'غير محدد', phone: '7822620658', shortage: 'نقص في محل السكن واسم الجد الرابع' },
  { serialNumber: '45', fullName: 'حسين علي خلف الكناني', motherName: 'فطيمه دشر منثر', address: 'غير محدد', phone: '7829513835', shortage: 'نقص في محل السكن' },
  { serialNumber: '46', fullName: 'يوسف احمد عبد جاسم الساعدي', motherName: 'وسن مزهر شالوش', address: 'غير محدد', phone: '7780401896', shortage: 'نقص في محل السكن' },
  { serialNumber: '47', fullName: 'حسين ربيع عبد الحسين ربيع', motherName: 'صفاء محمد حسن', address: 'الناصرية حي الفداء', phone: '7822817622', shortage: '' },
  { serialNumber: '48', fullName: 'علي ربيع عبد الحسين ربيع القرغولي', motherName: 'صفاء محمد حسن', address: 'الناصرية حي الفداء', phone: '7853845618', shortage: '' },
  { serialNumber: '49', fullName: 'حلمي اياد نويع نور الياسري', motherName: 'رقية جاسم محمد', address: 'الناصرية الموحيه', phone: '7810334589', shortage: '' },
  { serialNumber: '50', fullName: 'عقيل موسى كريم كاظم', motherName: 'بتول كريم علي', address: 'الناصريه _ الشوفه', phone: '7830921551', shortage: 'نقص اللقب' },
  { serialNumber: '51', fullName: 'احمد علي والي فهد', motherName: 'جنان جاسم كريم', address: 'الشوفه', phone: '7825885072', shortage: 'نقص اللقب' },
  { serialNumber: '52', fullName: 'محمود عبد الكاظم محمد عفريت الازرجاوي', motherName: 'جبره هادي عبد', address: 'الناصرية التضحية', phone: '7803377561', shortage: '' },
  { serialNumber: '53', fullName: 'حسن مسير عبيد النعيمي', motherName: 'زهراة', address: 'حي الفداء', phone: '7865755528', shortage: 'نقص اللقب ونقص اسم الام الثالث' },
  { serialNumber: '54', fullName: 'حسن مسير عبيد النعيمي', motherName: 'زهرة قاسم حلو', address: 'حي الفداء', phone: '7865755528', shortage: 'نقص اللقب' },
  { serialNumber: '55', fullName: 'جعفر جبار عوده منجور ال سليمه', motherName: 'نعيمه ظاهر شاهر', address: 'ناصريه سوق الشيوخ', phone: '7859798275', shortage: '' },
  { serialNumber: '56', fullName: 'علي رسول مويح حمود ال حمود', motherName: 'نغماشه ظاهر شاهر', address: 'ناصريه سوق الشيوخ', phone: '7802045432', shortage: '' },
  { serialNumber: '57', fullName: 'موسى حسين قاضي ناصر ال مغامس', motherName: 'ليلى عبد الحسين عبد علي', address: 'ناصريه سوق الشيوخ', phone: '7844528545', shortage: '' },
  { serialNumber: '58', fullName: 'عارف قائد حبش عيسى', motherName: 'شيخه ثجيل موسى السؤالم', address: 'حي القدير', phone: '7708541009', shortage: 'نقص اللقب' },
  { serialNumber: '59', fullName: 'عبد كريم قائد حبش عيسى السؤالم', motherName: 'شيخه ثجيل موسى السؤالم', address: 'حي القدير', phone: '7842320088', shortage: '' },
  { serialNumber: '60', fullName: 'مراد قالي مراد رشيد سالمي', motherName: 'منفيه عجيل موسى', address: 'حي الكرامه', phone: '7843989237', shortage: '' },
];

export function lookupPinnedNewInclusionByPhone(
  inquiry: PortalInquiry,
  phone: string,
  hasMeaningfulShortage: (raw: string) => boolean,
): CitizenSheetLookupResult | null {
  const targetCanon = canonicalPhone(phone);
  if (targetCanon.length < 7) return null;

  // Iterate from latest to earliest so updated rows override older duplicates
  for (let i = PINNED_NEW_INCLUSION_ROWS.length - 1; i >= 0; i--) {
    const row = PINNED_NEW_INCLUSION_ROWS[i];
    if (canonicalPhone(row.phone) === targetCanon) {
      const shortageText = row.shortage.trim();
      return {
        inquiryId: inquiry.id,
        inquiryTitle: inquiry.title,
        fullName: row.fullName,
        phone: formatDisplayPhone(row.phone),
        motherName: row.motherName,
        address: row.address,
        shortage: shortageText,
        hasShortage: hasMeaningfulShortage(shortageText),
        serialNumber: row.serialNumber,
        source: 'sheets',
      };
    }
  }
  return null;
}
