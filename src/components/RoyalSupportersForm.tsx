import { useEffect, useState, type FormEvent } from 'react';
import {
  Award,
  Briefcase,
  CheckCircle2,
  Crown,
  Edit3,
  GraduationCap,
  HeartHandshake,
  Home,
  Lock,
  MapPin,
  Phone,
  Printer,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { saveMySupportersForm } from '../lib/portal-firestore';
import type {
  CitizenProfile,
  SupportersFormSubmission,
  VoterCardStatus,
} from '../types/portal';

interface Props {
  citizen: CitizenProfile;
  readOnly?: boolean;
  onUpdated?: (updatedForm: SupportersFormSubmission) => void;
  onNotice?: (msg: string) => void;
}

const IRAQ_GOVERNORATES = [
  'ذي قار',
  'بغداد',
  'البصرة',
  'ميسان',
  'واسط',
  'المثنى',
  'الديوانية (القادسية)',
  'النجف الأشرف',
  'كربلاء المقدسة',
  'بابل',
  'ديالى',
  'صلاح الدين',
  'كركوك',
  'نينوى',
  'الأنبار',
  'أربيل',
  'السليمانية',
  'دهوك',
];

function buildInitialState(citizen: CitizenProfile): Omit<
  SupportersFormSubmission,
  'phone' | 'submittedAt'
> {
  const existing = citizen.supportersForm;
  return {
    fullName: existing?.fullName || citizen.fullName || '',
    motherName: existing?.motherName || citizen.motherName || '',
    birthYear: existing?.birthYear || '',
    altPhone: existing?.altPhone || '',
    governorate: existing?.governorate || 'ذي قار',
    district: existing?.district || '',
    address: existing?.address || citizen.address || '',
    nearestPoint: existing?.nearestPoint || '',
    occupation: existing?.occupation || citizen.occupation || '',
    education: existing?.education || citizen.education || '',
    voterCardStatus: existing?.voterCardStatus || 'محدثة',
    voterCenterName: existing?.voterCenterName || '',
    familySupportersCount: existing?.familySupportersCount || '',
    notes: existing?.notes || '',
  };
}

export function RoyalSupportersForm({
  citizen,
  readOnly = false,
  onUpdated,
  onNotice,
}: Props) {
  const existingForm = citizen.supportersForm;
  const [editing, setEditing] = useState(!existingForm && !readOnly);
  const [form, setForm] = useState(() => buildInitialState(citizen));
  const [pledgeChecked, setPledgeChecked] = useState(Boolean(existingForm));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setForm(buildInitialState(citizen));
    setEditing(!citizen.supportersForm && !readOnly);
    setPledgeChecked(Boolean(citizen.supportersForm));
    setFormError('');
  }, [citizen, readOnly]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly || saving) return;
    setFormError('');

    if (!pledgeChecked) {
      setFormError('يرجى التأشير على الإقرار بصحة البيانات قبل الاعتماد.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveMySupportersForm(citizen, form);
      setEditing(false);
      onUpdated?.(saved);
      onNotice?.('تم اعتماد وحفظ استمارة المحبين في ملفك الشخصي بنجاح.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error || '');
      let friendly = 'تعذر حفظ استمارة المحبين. يرجى المحاولة مجدداً.';
      if (msg === 'SUPPORTERS_INVALID_NAME') {
        friendly = 'يرجى إدخال الاسم الرباعي واللقب بشكل صحيح.';
      } else if (msg === 'SUPPORTERS_INVALID_LOCATION') {
        friendly = 'يرجى إدخال المحافظة والقضاء وعنوان السكن التفصيلي.';
      } else if (
        msg.includes('Missing or insufficient permissions') ||
        msg.includes('permission-denied')
      ) {
        friendly =
          'تعذر الحفظ بسبب صلاحيات الحساب. تأكد من أن حسابك فعال وغير موقوف.';
      }
      setFormError(friendly);
      onNotice?.(friendly);
    } finally {
      setSaving(false);
    }
  };

  if (readOnly && !existingForm) {
    return (
      <div className="royal-card royal-supporters-card">
        <div className="royal-card-frame" />
        <div className="royal-card-head">
          <div className="royal-crest">
            <Crown size={26} />
          </div>
          <div className="royal-head-text">
            <span className="royal-org">حركة الصادقون - مجموعة المركز</span>
            <h3>استمارة المحبين والمؤيدين</h3>
          </div>
        </div>
        <div className="royal-card-body">
          <div className="empty-state">
            <HeartHandshake size={34} />
            <p>لم يقم المواطن ({citizen.fullName}) بملء استمارة المحبين بعد.</p>
          </div>
        </div>
      </div>
    );
  }

  // Live completeness calculation (13 configurable fields)
  const trackedFieldValues = [
    form.fullName,
    form.motherName,
    form.birthYear,
    form.altPhone,
    form.governorate,
    form.district,
    form.address,
    form.nearestPoint,
    form.occupation,
    form.education,
    form.voterCardStatus,
    form.voterCenterName,
    form.familySupportersCount,
  ];
  const filledCount = trackedFieldValues.filter((v) => String(v || '').trim().length > 0).length;
  const totalTracked = trackedFieldValues.length;
  const completionPct = Math.round((filledCount / totalTracked) * 100);

  return (
    <section
      className="royal-card royal-supporters-card"
      aria-label="استمارة المحبين الملكية"
    >
      <div className="royal-card-frame" />

      <div className="royal-card-head">
        <div className="royal-crest">
          <Crown size={27} />
        </div>
        <div className="royal-head-text">
          <span className="royal-org">
            حركة الصادقون - مجموعة المركز · الوثيقة الملكية للمحبين
          </span>
          <h3>استمارة المحبين والمؤيدين</h3>
        </div>
        <div className="royal-serial">
          <span>رقم الملف الشخصي</span>
          <strong dir="ltr" className="tabular-nums">
            {citizen.phone}
          </strong>
        </div>
      </div>

      <div className="royal-card-body">
        {existingForm && !editing ? (
          <>
            <div className="royal-identity-banner">
              <span className="royal-identity-kicker">
                بطاقة الانتماء والتأييد المعتمدة
              </span>
              <h2 className="royal-citizen-name">{existingForm.fullName}</h2>
              <p className="royal-secondary-meta">
                {existingForm.governorate} · {existingForm.district} ·{' '}
                تاريخ الاعتماد:{' '}
                <span className="tabular-nums">
                  {new Date(existingForm.submittedAt).toLocaleDateString('ar-IQ', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </span>
              </p>
            </div>

            {/* Section 1: Identity & Contact */}
            <div className="royal-ledger-section">
              <div className="royal-ledger-head">
                <span>١</span>
                <h4>الهوية الشخصية وأرقام التواصل</h4>
              </div>
              <div className="royal-ledger-grid">
                <div className="royal-ledger-item">
                  <div className="royal-ledger-label">
                    <UserCheck size={14} />
                    <span>اسم الأم الثلاثي</span>
                  </div>
                  <div className="royal-ledger-val">
                    {existingForm.motherName || '—'}
                  </div>
                </div>

                <div className="royal-ledger-item">
                  <div className="royal-ledger-label">
                    <Award size={14} />
                    <span>سنة التولد</span>
                  </div>
                  <div className="royal-ledger-val tabular-nums">
                    {existingForm.birthYear || '—'}
                  </div>
                </div>

                <div className="royal-ledger-item">
                  <div className="royal-ledger-label">
                    <Phone size={14} />
                    <span>رقم الهاتف الأساسي</span>
                  </div>
                  <div
                    className="royal-ledger-val tabular-nums"
                    dir="ltr"
                    style={{ textAlign: 'right' }}
                  >
                    {existingForm.phone}
                  </div>
                </div>

                <div className="royal-ledger-item">
                  <div className="royal-ledger-label">
                    <Phone size={14} />
                    <span>رقم هاتف بديل</span>
                  </div>
                  <div
                    className="royal-ledger-val tabular-nums"
                    dir="ltr"
                    style={{ textAlign: 'right' }}
                  >
                    {existingForm.altPhone || '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Residence, Occupation & Education */}
            <div className="royal-ledger-section">
              <div className="royal-ledger-head">
                <span>٢</span>
                <h4>السكن والعمل والتحصيل الدراسي</h4>
              </div>
              <div className="royal-ledger-grid">
                <div className="royal-ledger-item">
                  <div className="royal-ledger-label">
                    <MapPin size={14} />
                    <span>المحافظة والقضاء / الناحية</span>
                  </div>
                  <div className="royal-ledger-val">
                    {existingForm.governorate} — {existingForm.district}
                  </div>
                </div>

                <div className="royal-ledger-item">
                  <div className="royal-ledger-label">
                    <Home size={14} />
                    <span>عنوان السكن وأقرب نقطة دالة</span>
                  </div>
                  <div className="royal-ledger-val">
                    {existingForm.address}
                    {existingForm.nearestPoint
                      ? ` (${existingForm.nearestPoint})`
                      : ''}
                  </div>
                </div>

                <div className="royal-ledger-item">
                  <div className="royal-ledger-label">
                    <Briefcase size={14} />
                    <span>المهنة / الوظيفة</span>
                  </div>
                  <div className="royal-ledger-val">
                    {existingForm.occupation || '—'}
                  </div>
                </div>

                <div className="royal-ledger-item">
                  <div className="royal-ledger-label">
                    <GraduationCap size={14} />
                    <span>التحصيل الدراسي</span>
                  </div>
                  <div className="royal-ledger-val">
                    {existingForm.education || '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: Voter & Supporter Info */}
            <div className="royal-ledger-section">
              <div className="royal-ledger-head">
                <span>٣</span>
                <h4>البيانات الانتخابية والتأييد</h4>
              </div>
              <div className="royal-ledger-grid">
                <div className="royal-ledger-item">
                  <div className="royal-ledger-label">
                    <ShieldCheck size={14} />
                    <span>بطاقة الناخب البايومترية</span>
                  </div>
                  <div className="royal-ledger-val">
                    {existingForm.voterCardStatus}
                    {existingForm.voterCenterName
                      ? ` · ${existingForm.voterCenterName}`
                      : ''}
                  </div>
                </div>

                <div className="royal-ledger-item">
                  <div className="royal-ledger-label">
                    <Users size={14} />
                    <span>عدد أفراد العائلة المؤيدين</span>
                  </div>
                  <div className="royal-ledger-val tabular-nums">
                    {existingForm.familySupportersCount || '—'}
                  </div>
                </div>

                {existingForm.notes && (
                  <div className="royal-ledger-item royal-ledger-item-wide">
                    <div className="royal-ledger-label">
                      <HeartHandshake size={14} />
                      <span>ملاحظات ومقترحات المواطن</span>
                    </div>
                    <div className="royal-ledger-val" style={{ fontSize: 13.5, lineHeight: 1.8 }}>
                      {existingForm.notes}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="royal-status royal-status-complete">
              <div className="royal-status-head">
                <CheckCircle2 size={24} />
                <div>
                  <strong>استمارة المحبين محفوظة وموثقة في ملفك</strong>
                  <span>حصرية لملفك الشخصي وإدارة المنظومة فقط</span>
                </div>
              </div>
              <p className="royal-status-message">
                شكراً لك يا <b>{existingForm.fullName}</b> على ثقتك وتواصلك مع{' '}
                <b>حركة الصادقون - مجموعة المركز</b>. بيانات هذه الاستمارة محمية
                بصلاحيات الخصوصية ولا يطلع عليها أي مواطن آخر.
              </p>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="royal-form">
            <div className="royal-form-intro">
              <HeartHandshake size={20} />
              <p>
                عزيزنا المواطن، املأ استمارة المحبين أدناه ليتم حفظها حصرياً في
                ملفك الشخصي واعتمادها لدى إدارة مجموعة المركز بكل سرية وأمان.
              </p>
            </div>

            <div className="royal-progress-strip">
              <div className="royal-progress-meta">
                <span>اكتمال بيانات الاستمارة</span>
                <strong className="tabular-nums">
                  {filledCount.toLocaleString('ar-IQ')} / {totalTracked.toLocaleString('ar-IQ')} ({completionPct.toLocaleString('ar-IQ')}٪)
                </strong>
              </div>
              <div className="royal-progress-track">
                <div
                  className="royal-progress-fill"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>

            {/* Section 1 */}
            <div className="royal-section-block">
              <div className="royal-section-title">
                <span>١</span>
                <b>أولاً: الهوية الشخصية وأرقام التواصل</b>
              </div>
              <div className="form-grid-2">
                <label className="field-label">
                  <span>الاسم الرباعي واللقب *</span>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, fullName: e.target.value }))
                    }
                    placeholder="مثال: علي حسين عبد الله الجابري"
                  />
                </label>
                <label className="field-label">
                  <span>اسم الأم الثلاثي</span>
                  <input
                    value={form.motherName}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, motherName: e.target.value }))
                    }
                    placeholder="اسم الأم الثلاثي"
                  />
                </label>
                <label className="field-label">
                  <span>سنة التولد</span>
                  <input
                    inputMode="numeric"
                    value={form.birthYear}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, birthYear: e.target.value }))
                    }
                    placeholder="مثال: 1992"
                  />
                </label>
                <label className="field-label">
                  <span>رقم الهاتف المسجل (مرتبط بملفك)</span>
                  <input
                    disabled
                    dir="ltr"
                    style={{ textAlign: 'right', background: '#f5f3ea' }}
                    value={citizen.phone}
                  />
                </label>
                <label className="field-label">
                  <span>رقم هاتف بديل (اختياري)</span>
                  <input
                    inputMode="tel"
                    dir="ltr"
                    style={{ textAlign: 'right' }}
                    value={form.altPhone}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, altPhone: e.target.value }))
                    }
                    placeholder="07xxxxxxxxx"
                  />
                </label>
              </div>
            </div>

            {/* Section 2 */}
            <div className="royal-section-block">
              <div className="royal-section-title">
                <span>٢</span>
                <b>ثانياً: السكن والعمل والتحصيل الدراسي</b>
              </div>
              <div className="form-grid-2">
                <label className="field-label">
                  <span>المحافظة *</span>
                  <select
                    required
                    value={form.governorate}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, governorate: e.target.value }))
                    }
                  >
                    {IRAQ_GOVERNORATES.map((gov) => (
                      <option key={gov} value={gov}>
                        {gov}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label">
                  <span>القضاء / الناحية *</span>
                  <input
                    required
                    value={form.district}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, district: e.target.value }))
                    }
                    placeholder="مثال: قضاء الشطرة / الناصرية"
                  />
                </label>
                <label className="field-label">
                  <span>عنوان السكن التفصيلي *</span>
                  <input
                    required
                    value={form.address}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, address: e.target.value }))
                    }
                    placeholder="الحي / المحلة / الزقاق"
                  />
                </label>
                <label className="field-label">
                  <span>أقرب نقطة دالة</span>
                  <input
                    value={form.nearestPoint}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, nearestPoint: e.target.value }))
                    }
                    placeholder="مثال: قرب جامع / مدرسة / تقاطع"
                  />
                </label>
                <label className="field-label">
                  <span>المهنة / الوظيفة</span>
                  <input
                    value={form.occupation}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, occupation: e.target.value }))
                    }
                    placeholder="مثال: كاسب / موظف / طالب"
                  />
                </label>
                <label className="field-label">
                  <span>التحصيل الدراسي</span>
                  <input
                    value={form.education}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, education: e.target.value }))
                    }
                    placeholder="مثال: بكالوريوس / إعدادية"
                  />
                </label>
              </div>
            </div>

            {/* Section 3 */}
            <div className="royal-section-block">
              <div className="royal-section-title">
                <span>٣</span>
                <b>ثالثاً: البيانات الانتخابية والتأييد</b>
              </div>
              <div className="form-grid-2">
                <label className="field-label">
                  <span>حالة بطاقة الناخب البايومترية</span>
                  <select
                    value={form.voterCardStatus}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        voterCardStatus: e.target.value as VoterCardStatus,
                      }))
                    }
                  >
                    <option value="محدثة">محدثة وجاهزة</option>
                    <option value="غير محدثة">تحتاج إلى تحديث</option>
                    <option value="لا توجد">لا توجد بطاقة حالياً</option>
                  </select>
                </label>
                <label className="field-label">
                  <span>اسم مركز الاقتراع (إن وُجد)</span>
                  <input
                    value={form.voterCenterName}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, voterCenterName: e.target.value }))
                    }
                    placeholder="اسم المدرسة أو مركز الاقتراع"
                  />
                </label>
                <label className="field-label">
                  <span>عدد أفراد العائلة المؤيدين</span>
                  <input
                    inputMode="numeric"
                    value={form.familySupportersCount}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        familySupportersCount: e.target.value,
                      }))
                    }
                    placeholder="مثال: 5"
                  />
                </label>
              </div>
              <label className="field-label" style={{ marginTop: 10 }}>
                <span>ملاحظات أو مقترحات المواطن</span>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, notes: e.target.value }))
                  }
                  placeholder="أضف أي ملاحظات أو مقترحات تود إيصالها لإدارة مجموعة المركز..."
                />
              </label>
            </div>

            <label className="checkline royal-pledge-box">
              <input
                type="checkbox"
                checked={pledgeChecked}
                onChange={(e) => setPledgeChecked(e.target.checked)}
              />
              <span>
                أقرّ بصحة جميع البيانات المذكورة أعلاه وموافقتي على حفظها في
                ملفي الشخصي فقط ولدى الإدارة المعتمدة.
              </span>
            </label>

            {formError && (
              <div className="login-error-box" role="alert">
                {formError}
              </div>
            )}

            <div className="royal-form-actions">
              <button
                type="submit"
                className="btn btn-gold"
                disabled={saving}
              >
                <Crown size={17} />
                {saving
                  ? 'جارٍ الحفظ في ملفك…'
                  : existingForm
                    ? 'حفظ وتحديث استمارة المحبين'
                    : 'اعتماد وحفظ استمارة المحبين في ملفي'}
              </button>
              {existingForm && (
                <button
                  type="button"
                  className="btn btn-outline-dark"
                  onClick={() => {
                    setForm(buildInitialState(citizen));
                    setEditing(false);
                    setFormError('');
                  }}
                >
                  إلغاء التعديل
                </button>
              )}
            </div>
          </form>
        )}
      </div>

      <div className="royal-card-foot">
        <span className="royal-verified-sign">
          <Lock size={15} />
          محفوظة حصرياً في ملف المواطن والإدارة · حماية الخصوصية المشددة
        </span>
        {existingForm && !editing && (
          <div className="royal-foot-actions no-print">
            <button
              type="button"
              className="btn btn-outline-dark"
              onClick={() => window.print()}
            >
              <Printer size={15} />
              طباعة الاستمارة
            </button>
            {!readOnly && (
              <button
                type="button"
                className="btn btn-gold"
                onClick={() => setEditing(true)}
              >
                <Edit3 size={15} />
                تعديل البيانات
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
