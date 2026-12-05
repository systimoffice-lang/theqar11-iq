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
import type { CitizenProfile, PortalRequest } from '../types/portal';

interface Props {
  citizen: CitizenProfile | null;
  requests: PortalRequest[];
  onCitizenSignedIn: (profile: CitizenProfile, reqs: PortalRequest[]) => void;
  onCitizenSignedOut: () => void;
  onRequestsRefreshed: (reqs: PortalRequest[]) => void;
  onOpenServices: () => void;
  onNotice: (msg: string) => void;
}

export function CitizenPortalView({
  citizen,
  requests,
  onCitizenSignedIn,
  onCitizenSignedOut,
  onRequestsRefreshed,
  onOpenServices,
  onNotice,
}: Props) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      const profile = await citizenSignIn(phone, password);
      await syncMyCitizenRequestsViaFunction();
      const myReqs = await loadMyCitizenRequests(profile.uid);
      setPassword('');
      onCitizenSignedIn(profile, myReqs);
      onNotice('تم تسجيل الدخول إلى ملفك الشخصي بنجاح.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg === 'CITIZEN_SUSPENDED') {
        onNotice('تم إيقاف هذا الحساب مؤقتاً. يرجى مراجعة الإدارة.');
      } else if (msg === 'INVALID_PHONE') {
        onNotice('رقم الهاتف غير صالح.');
      } else if (msg === 'CITIZEN_PROFILE_MISSING') {
        onNotice('لم يتم العثور على ملف المواطن. يرجى مراجعة الإدارة.');
      } else {
        onNotice('رقم الهاتف أو رمز الدخول غير صحيح.');
      }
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
            استخدم رقم هاتفك المسجل ورمز الدخول للوصول إلى ملفك الشخصي ومتابعة
            طلباتك فقط.
          </p>
        </div>
        <div className="lookup-card login-card">
          <div className="lookup-icon">
            <Users size={26} />
          </div>
          <h2>دخول المواطنين</h2>
          <form onSubmit={handleLogin} className="login-form">
            <input
              required
              inputMode="tel"
              autoComplete="username"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="رقم الهاتف (مثال: 07701234567)"
            />
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="رمز الدخول"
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
          <p className="muted" style={{ marginTop: 14 }}>
            إذا لم تستلم بيانات الدخول، يرجى مراجعة الإدارة لتفعيل حسابك.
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
          </div>
        </div>

        <div className="admin-title">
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
