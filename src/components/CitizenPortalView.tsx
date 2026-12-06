import { useState, type FormEvent } from 'react';
import {
  ClipboardList,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  citizenSignIn,
  loadMyCitizenRequests,
  signOutPortal,
  syncMyCitizenRequestsViaFunction,
} from '../lib/portal-firestore';
import type {
  CitizenProfile,
  PortalRequest,
  SupportersFormSubmission,
} from '../types/portal';
import { RoyalSupportersForm } from './RoyalSupportersForm';

interface Props {
  citizen: CitizenProfile | null;
  requests: PortalRequest[];
  onCitizenSignedIn: (profile: CitizenProfile, reqs: PortalRequest[]) => void;
  onCitizenSignedOut: () => void;
  onRequestsRefreshed: (reqs: PortalRequest[]) => void;
  onSupportersFormSaved: (form: SupportersFormSubmission) => void;
  onOpenServices: () => void;
  onNotice: (msg: string) => void;
}

export function CitizenPortalView({
  citizen,
  requests,
  onCitizenSignedIn,
  onCitizenSignedOut,
  onRequestsRefreshed,
  onSupportersFormSaved,
  onOpenServices,
  onNotice,
}: Props) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setLoginError('');
    try {
      const profile = await citizenSignIn(phone, password);
      await syncMyCitizenRequestsViaFunction();
      const myReqs = await loadMyCitizenRequests(profile.uid);
      setPassword('');
      onCitizenSignedIn(profile, myReqs);
      onNotice('تم تسجيل الدخول إلى ملفك الشخصي بنجاح.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error || '');
      let friendly = 'رقم الهاتف أو رمز الدخول غير صحيح.';
      if (msg === 'CITIZEN_SUSPENDED') {
        friendly = 'تم إيقاف هذا الحساب مؤقتاً. يرجى مراجعة الإدارة.';
      } else if (msg === 'INVALID_PHONE') {
        friendly = 'رقم الهاتف غير صالح. يرجى إدخال رقم هاتف صحيح.';
      } else if (msg === 'CITIZEN_PROFILE_MISSING') {
        friendly = 'لم يتم العثور على ملف المواطن. يرجى مراجعة الإدارة.';
      } else if (
        msg === 'EMAIL_PASSWORD_DISABLED' ||
        msg.includes('operation-not-allowed')
      ) {
        friendly =
          'تسجيل دخول المواطنين غير مفعّل حالياً (يتطلب تفعيل Email/Password من قبل الإدارة في Firebase Console).';
      } else if (msg === 'NETWORK_ERROR' || msg.includes('network-request-failed')) {
        friendly = 'تعذر الاتصال بالشبكة. تحقق من اتصال الإنترنت ثم أعد المحاولة.';
      } else if (msg === 'TOO_MANY_REQUESTS' || msg.includes('too-many-requests')) {
        friendly = 'تم إرسال محاولات كثيرة متتالية. انتظر قليلاً ثم أعد المحاولة.';
      }
      setLoginError(friendly);
      onNotice(friendly);
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    if (!citizen || refreshing) return;
    setRefreshing(true);
    try {
      await syncMyCitizenRequestsViaFunction();
      const latest = await loadMyCitizenRequests(citizen.uid);
      onRequestsRefreshed(latest);
      onNotice('تم تحديث قائمة طلباتك.');
    } catch {
      onNotice('تعذر تحديث الطلبات حالياً.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    await signOutPortal();
    onCitizenSignedOut();
  };

  if (!citizen) {
    return (
      <main className="page container">
        <div className="page-title">
          <span className="kicker">بوابة المواطنين</span>
          <h1>تسجيل دخول المواطن</h1>
          <p>
            أدخل رقم هاتفك والرمز السري المُعيّن من الإدارة للوصول إلى ملفك
            الشخصي ومتابعة طلباتك فقط.
          </p>
        </div>
        <div className="lookup-card login-card">
          <div className="lookup-icon">
            <Users size={26} />
          </div>
          <h2>دخول المواطنين برقم الهاتف</h2>
          <form onSubmit={handleLogin} className="login-form">
            <input
              required
              inputMode="tel"
              dir="ltr"
              style={{ textAlign: 'right' }}
              autoComplete="username"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (loginError) setLoginError('');
              }}
              placeholder="رقم الهاتف (مثال: 07701234567)"
            />
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (loginError) setLoginError('');
              }}
              placeholder="الرمز السري للدخول"
            />
            <button
              className="btn btn-primary"
              type="submit"
              disabled={loading}
            >
              <LogIn size={17} />
              {loading ? 'جارٍ التحقق…' : 'تسجيل الدخول'}
            </button>
          </form>
          {loginError && (
            <div className="login-error-box" role="alert">
              {loginError}
            </div>
          )}
          <p className="muted" style={{ marginTop: 14 }}>
            إذا لم تستلم رمز الدخول، يرجى مراجعة الإدارة لتعيين رمزك وتفعيل
            حسابك.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="page container">
      <div className="page-title">
        <span className="kicker">الملف الشخصي للمواطن</span>
        <h1>مرحباً، {citizen.fullName}</h1>
        <p>
          هذه الصفحة خاصة بحسابك وتعرض معلوماتك وطلباتك المسجلة برقم هاتفك
          فقط.
        </p>
      </div>

      <div className="admin-content">
        <div className="editor-card">
          <div className="admin-title" style={{ marginBottom: 8 }}>
            <h3>معلوماتي الشخصية</h3>
            <span className="status status-ok">{citizen.status}</span>
          </div>
          <div className="profile-details">
            <p>
              <b>الاسم الكامل:</b> {citizen.fullName || '—'}
            </p>
            <p>
              <b>اسم الأم:</b> {citizen.motherName || '—'}
            </p>
            <p>
              <b>رقم الهاتف:</b>{' '}
              <span className="tabular-nums">{citizen.phone || '—'}</span>
            </p>
            <p>
              <b>العنوان:</b> {citizen.address || '—'}
            </p>
            <p>
              <b>المهنة:</b> {citizen.occupation || '—'}
            </p>
            <p>
              <b>التحصيل الدراسي:</b> {citizen.education || '—'}
            </p>
            <p>
              <b>ملاحظات:</b> {citizen.notes || '—'}
            </p>
            <p>
              <b>استمارة المحبين:</b>{' '}
              <span
                className={`status ${citizen.supportersForm ? 'status-ok' : 'status-pending'}`}
              >
                {citizen.supportersForm ? 'مكتملة ومحفوظة' : 'بانتظار التعبئة'}
              </span>
            </p>
          </div>
        </div>

        <RoyalSupportersForm
          citizen={citizen}
          onUpdated={onSupportersFormSaved}
          onNotice={onNotice}
        />

        <div className="admin-title" style={{ marginTop: 8 }}>
          <h2>طلباتي ومعاملاتي ({requests.length.toLocaleString('ar-IQ')})</h2>
          <div className="editor-actions">
            <button
              type="button"
              className="btn btn-light"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
            >
              <RefreshCw size={15} />
              {refreshing ? 'جارٍ التحديث…' : 'تحديث'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenServices}
            >
              <Plus size={15} />
              تقديم طلب جديد
            </button>
            <button
              type="button"
              className="btn btn-light"
              onClick={() => void handleLogout()}
            >
              <LogOut size={15} />
              تسجيل الخروج
            </button>
          </div>
        </div>

        {requests.length === 0 ? (
          <div className="empty-state">
            <ClipboardList size={32} />
            <p>لا توجد طلبات مرتبطة برقم هاتفك حالياً.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>رقم الطلب</th>
                  <th>الخدمة</th>
                  <th>تاريخ التقديم</th>
                  <th>الحالة</th>
                  <th>ملاحظات الإدارة</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular-nums font-bold">{r.requestCode}</td>
                    <td>{r.serviceTitle}</td>
                    <td className="tabular-nums">
                      {new Date(r.createdAt).toLocaleDateString('ar-IQ')}
                    </td>
                    <td>
                      <span className={`status status-${statusSlug(r.status)}`}>
                        {r.status}
                      </span>
                    </td>
                    <td>{r.adminNotes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}

export function statusSlug(status: string): string {
  if (status === 'مقبول' || status === 'مكتمل') return 'ok';
  if (status === 'مرفوض') return 'bad';
  if (status === 'قيد التدقيق') return 'audit';
  return 'pending';
}
