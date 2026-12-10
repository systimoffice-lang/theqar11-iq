import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowUpLeft,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Download,
  Home,
  MapPin,
  Menu,
  Music,
  Newspaper,
  Pause,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { auth, testConnection } from './lib/firebase';
import { usePopChantPlayer } from './lib/popAudioEngine';
import {
  playRoyalNotificationSound,
  unlockNotificationAudio,
} from './lib/notificationSound';
import {
  hasActivePushSubscriptionOnDevice,
  registerPortalServiceWorker,
  syncPushSubscriptionSilentlyIfGranted,
} from './lib/pushNotifications';
import {
  loadMyCitizenProfile,
  loadMyCitizenRequests,
  loadPublicInquiries,
  loadPublicNews,
  loadPublicSections,
  loadPublicServices,
  loadPublicSettings,
  lookupInquiryRecordInFirebase,
  lookupRequestInFirebase,
  subscribeMyCitizenNotifications,
  verifyAdminAccess,
} from './lib/portal-firestore';
import {
  lookupCitizenInSheetByPhone,
  lookupRequestInGoogleSheets,
} from './lib/sheets-inquiry';
import {
  DEFAULT_INQUIRIES,
  DEFAULT_NEWS,
  DEFAULT_PUBLIC_SETTINGS,
  DEFAULT_SECTIONS,
  DEFAULT_SERVICES,
} from './data/defaultPortalData';
import {
  heroRoyalHallImg,
  resolveNewsImage,
  sanitizeLogoUrl,
} from './data/portalAssets';
import type {
  AdminProfile,
  CitizenProfile,
  CitizenSheetLookupResult,
  NewsItem,
  PortalInquiry,
  PortalNotification,
  PortalRequest,
  PortalSection,
  PortalService,
  PortalSettingsPublic,
  RequestTrackerResult,
} from './types/portal';
import { DynamicServiceModal } from './components/DynamicServiceModal';
import {
  CitizenPortalView,
  statusSlug,
  type CitizenProfileTab,
} from './components/CitizenPortalView';
import { CitizenNotificationGateModal } from './components/CitizenNotificationGateModal';
import { PWAInstallModal } from './components/PWAInstallModal';
import { AdminDashboard } from './components/AdminDashboard';
import { RoyalInquiryCard } from './components/RoyalInquiryCard';
import { ServiceIcon } from './components/IconResolver';
import { usePWAInstall } from './lib/usePWAInstall';

type PageTab =
  | 'home'
  | 'services'
  | 'news'
  | 'inquiry'
  | 'citizen-login'
  | 'citizen'
  | 'admin';

export default function App() {
  const [tab, setTab] = useState<PageTab>('home');
  const [mobileOpen, setMobileOpen] = useState(false);

  // Public portal state (hydrated from Firestore, initialized with official defaults)
  const [settings, setSettings] = useState<PortalSettingsPublic>(
    DEFAULT_PUBLIC_SETTINGS,
  );
  const [services, setServices] = useState<PortalService[]>(DEFAULT_SERVICES);
  const [inquiries, setInquiries] = useState<PortalInquiry[]>(DEFAULT_INQUIRIES);
  const [news, setNews] = useState<NewsItem[]>(DEFAULT_NEWS);
  const [sections, setSections] = useState<PortalSection[]>(DEFAULT_SECTIONS);

  // Auth & Role state
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [citizenProfile, setCitizenProfile] = useState<CitizenProfile | null>(
    null,
  );
  const [citizenRequests, setCitizenRequests] = useState<PortalRequest[]>([]);

  // Citizen Notifications & Push state
  const [citizenNotifications, setCitizenNotifications] = useState<PortalNotification[]>([]);
  const [notifLastReadIso, setNotifLastReadIso] = useState<string>('');
  const [showNotificationGateModal, setShowNotificationGateModal] = useState(false);
  const [notifGateDismissed, setNotifGateDismissed] = useState(false);
  const [browserPushReady, setBrowserPushReady] = useState(false);
  const [devicePushChecked, setDevicePushChecked] = useState(false);
  const [requestedCitizenTab, setRequestedCitizenTab] = useState<CitizenProfileTab | null>(null);
  const requestedCitizenTabRef = useRef<CitizenProfileTab | null>(null);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const notificationsHydratedRef = useRef(false);
  const [liveNotifPopup, setLiveNotifPopup] = useState<{
    id?: string;
    title: string;
    body: string;
    categoryLabel?: string;
    imageUrl?: string;
    playSound?: boolean;
  } | null>(null);

  // Modals & UI feedback
  const [activeService, setActiveService] = useState<PortalService | null>(
    null,
  );
  const [selectedNews, setSelectedNews] = useState<NewsItem | null>(null);
  const [notice, setNotice] = useState('');
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('alsadiqoon_pwa_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const pwaInstall = usePWAInstall();

  // Inquiry state (dynamic inquiries managed by Admin)
  const [selectedInquiryId, setSelectedInquiryId] = useState<string>(
    DEFAULT_INQUIRIES[0]?.id || '',
  );
  const [phoneLookupInput, setPhoneLookupInput] = useState('');
  const [sheetResult, setSheetResult] =
    useState<CitizenSheetLookupResult | null>(null);
  const [sheetNotFound, setSheetNotFound] = useState(false);

  const [queryCode, setQueryCode] = useState('');
  const [queryPhone, setQueryPhone] = useState('');
  const [inquiryLoading, setInquiryLoading] = useState(false);
  const [foundRequest, setFoundRequest] = useState<RequestTrackerResult | null>(
    null,
  );

  const loadPublicPortal = async () => {
    try {
      const [
        pubSettings,
        pubServices,
        pubInquiries,
        pubNews,
        pubSections,
      ] = await Promise.all([
        loadPublicSettings(),
        loadPublicServices(),
        loadPublicInquiries(),
        loadPublicNews(),
        loadPublicSections(),
      ]);
      setSettings(pubSettings);
      setServices(pubServices);
      setInquiries(pubInquiries);
      setSelectedInquiryId((prev) =>
        pubInquiries.some((i) => i.id === prev)
          ? prev
          : pubInquiries[0]?.id || '',
      );
      setNews(pubNews);
      setSections(pubSections);
    } catch {
      // Keep default fallback content if offline
    }
  };

  useEffect(() => {
    void testConnection();
    void loadPublicPortal();
    void registerPortalServiceWorker();

    try {
      const params = new URLSearchParams(window.location.search);
      const reqTab = params.get('tab') || params.get('citizenTab');
      if (reqTab === 'notifications') {
        requestedCitizenTabRef.current = 'notifications';
        setRequestedCitizenTab('notifications');
      }
    } catch {
      // ignore URL parsing error
    }

    if ('serviceWorker' in navigator) {
      const onSwMessage = (event: MessageEvent) => {
        const data = event.data as {
          type?: string;
          payload?: {
            notificationId?: string;
            title?: string;
            body?: string;
            categoryLabel?: string;
            image?: string;
            sound?: boolean;
          };
        } | null;
        if (!data) return;
        if (data.type === 'PORTAL_PUSH_RECEIVED') {
          if (data.payload?.sound !== false) {
            void playRoyalNotificationSound();
          }
          if (data.payload?.title) {
            setLiveNotifPopup({
              id: data.payload.notificationId,
              title: data.payload.title,
              body: data.payload.body || '',
              categoryLabel: data.payload.categoryLabel || 'إشعار رسمي',
              imageUrl: data.payload.image || '',
              playSound: data.payload.sound !== false,
            });
          }
        } else if (data.type === 'PORTAL_NOTIFICATION_OPEN') {
          requestedCitizenTabRef.current = 'notifications';
          setRequestedCitizenTab('notifications');
          setTab((curr) => (curr === 'citizen' ? curr : 'citizen'));
        } else if (data.type === 'PORTAL_PUSH_SUBSCRIPTION_CHANGED') {
          window.dispatchEvent(new CustomEvent('alsadiqoon:resync-push'));
        }
      };
      navigator.serviceWorker.addEventListener('message', onSwMessage);
      return () => {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      };
    }
    return undefined;
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setAdminProfile(null);
        setCitizenProfile(null);
        setCitizenRequests([]);
        setCitizenNotifications([]);
        setShowNotificationGateModal(false);
        setNotifGateDismissed(false);
        setBrowserPushReady(false);
        setDevicePushChecked(false);
        return;
      }

      // Check Admin access first
      try {
        const adm = await verifyAdminAccess(user);
        if (adm) {
          setAdminProfile(adm);
          setCitizenProfile(null);
          return;
        }
      } catch {
        // Not an admin
      }

      // Check Citizen access
      try {
        const cit = await loadMyCitizenProfile(user.uid);
        if (cit && cit.status === 'فعال') {
          setCitizenProfile(cit);
          const reqs = await loadMyCitizenRequests(user.uid);
          setCitizenRequests(reqs);
          if (requestedCitizenTabRef.current === 'notifications') {
            setTab('citizen');
          }
          return;
        }
      } catch {
        // Not a citizen
      }
    });
    return unsubscribe;
  }, []);

  // Optional one-time notification prompt (can be dismissed with X without blocking access)
  useEffect(() => {
    if (!citizenProfile) {
      setShowNotificationGateModal(false);
      return;
    }
    if (citizenProfile.notificationsEnabled) {
      setShowNotificationGateModal(false);
    } else if (!notifGateDismissed) {
      setShowNotificationGateModal(true);
    }
  }, [citizenProfile?.uid, citizenProfile?.notificationsEnabled, notifGateDismissed]);

  // Open citizen notifications tab if navigated via a notification deep link
  useEffect(() => {
    if (citizenProfile && requestedCitizenTab === 'notifications') {
      setTab('citizen');
    }
  }, [citizenProfile?.uid, requestedCitizenTab]);

  // Real-time notification listener + silent push sync for signed-in citizens
  useEffect(() => {
    if (!citizenProfile) {
      seenNotificationIdsRef.current.clear();
      notificationsHydratedRef.current = false;
      setCitizenNotifications([]);
      setBrowserPushReady(false);
      setDevicePushChecked(false);
      return undefined;
    }

    const storageKey = `alsadiqoon_notif_read_${citizenProfile.uid}`;
    try {
      setNotifLastReadIso(localStorage.getItem(storageKey) || '');
    } catch {
      setNotifLastReadIso('');
    }

    // Unlock audio on any user gesture so incoming live chime works smoothly
    const onFirstGesture = () => {
      void unlockNotificationAudio();
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true });

    const verifyAndSyncDevicePush = async () => {
      try {
        const synced = await syncPushSubscriptionSilentlyIfGranted(
          citizenProfile,
          settings.vapidPublicKey,
        );
        if (synced) {
          setBrowserPushReady(true);
        } else {
          const active = await hasActivePushSubscriptionOnDevice();
          setBrowserPushReady(active);
        }
      } finally {
        setDevicePushChecked(true);
      }
    };

    void verifyAndSyncDevicePush();

    const onVisibilityOrResync = () => {
      if (document.visibilityState === 'visible') {
        void verifyAndSyncDevicePush();
      }
    };
    const onCustomResync = () => {
      void verifyAndSyncDevicePush();
    };
    document.addEventListener('visibilitychange', onVisibilityOrResync);
    window.addEventListener('alsadiqoon:resync-push', onCustomResync);

    seenNotificationIdsRef.current.clear();
    notificationsHydratedRef.current = false;

    const unsubNotifs = subscribeMyCitizenNotifications(
      citizenProfile.uid,
      (items) => {
        setCitizenNotifications(items);

        if (!notificationsHydratedRef.current) {
          items.forEach((it) => seenNotificationIdsRef.current.add(it.id));
          notificationsHydratedRef.current = true;
          return;
        }

        const fresh = items.filter((it) => !seenNotificationIdsRef.current.has(it.id));
        if (fresh.length > 0) {
          fresh.forEach((it) => seenNotificationIdsRef.current.add(it.id));
          const latest = fresh[0];
          if (latest.playSound) {
            void playRoyalNotificationSound();
          }
          setLiveNotifPopup({
            id: latest.id,
            title: latest.title,
            body: latest.body,
            categoryLabel:
              latest.category === 'appointments'
                ? 'التعيينات والوظائف'
                : latest.category === 'new_registration'
                  ? 'تسجيل جديد'
                  : latest.category === 'land_plots'
                    ? 'قطع الأراضي'
                    : latest.category === 'urgent'
                      ? 'تنبيه هام'
                      : 'الخدمات والطلبات',
            imageUrl: latest.imageUrl || '',
            playSound: latest.playSound,
          });
        }
      },
      () => {
        // Ignore transient listener disconnects
      },
    );

    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      document.removeEventListener('visibilitychange', onVisibilityOrResync);
      window.removeEventListener('alsadiqoon:resync-push', onCustomResync);
      unsubNotifs();
    };
  }, [
    citizenProfile?.uid,
    citizenProfile?.notificationsEnabled,
    settings.vapidPublicKey,
  ]);

  useEffect(() => {
    if (!liveNotifPopup) return undefined;
    const timer = window.setTimeout(() => {
      setLiveNotifPopup(null);
    }, 18000);
    return () => window.clearTimeout(timer);
  }, [liveNotifPopup]);

  const unreadNotificationsCount = useMemo(() => {
    if (!citizenProfile || citizenNotifications.length === 0) return 0;
    if (!notifLastReadIso) return citizenNotifications.length;
    return citizenNotifications.filter((n) => n.createdAt > notifLastReadIso).length;
  }, [citizenProfile, citizenNotifications, notifLastReadIso]);

  const handleMarkNotificationsRead = () => {
    if (!citizenProfile) return;
    const nowIso = new Date().toISOString();
    setNotifLastReadIso(nowIso);
    try {
      localStorage.setItem(`alsadiqoon_notif_read_${citizenProfile.uid}`, nowIso);
    } catch {
      // ignore
    }
  };

  const ticker = useMemo(() => news.filter((n) => n.ticker), [news]);
  const safeLogoUrl = useMemo(
    () => sanitizeLogoUrl(settings.logoUrl),
    [settings.logoUrl],
  );

  const [chantPlayerOpen, setChantPlayerOpen] = useState(false);

  const chantPlayer = usePopChantPlayer({
    chantHasStoredAudio: settings.chantHasStoredAudio,
    chantAudioUrl: settings.chantAudioUrl,
    chantAudioMime: settings.chantAudioMime,
    chantAudioVersion: settings.chantAudioVersion,
    chantPopMastering: settings.chantPopMastering,
  });

  useEffect(() => {
    if (settings.title) {
      document.title = settings.title;
    }
    if (!safeLogoUrl) return;
    let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = safeLogoUrl;
  }, [settings.title, safeLogoUrl]);

  const handleTriggerChant = async () => {
    setChantPlayerOpen(true);
    if (chantPlayer.isPlaying) {
      chantPlayer.pause();
    } else {
      await chantPlayer.play();
    }
  };

  const setPage = (p: PageTab) => {
    setTab(p);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleInstallAppClick = async () => {
    setMobileOpen(false);
    if (pwaInstall.canAutoInstall) {
      const accepted = await pwaInstall.promptInstall();
      if (accepted) {
        setNotice('تم بدء تثبيت تطبيق حركة الصادقون - مجموعة المركز على جهازك تلقائياً.');
        return;
      }
    }
    setShowInstallModal(true);
  };

  const dismissInstallBanner = () => {
    setInstallBannerDismissed(true);
    try {
      localStorage.setItem('alsadiqoon_pwa_banner_dismissed', '1');
    } catch {
      // ignore storage errors
    }
  };

  const selectedInquiry = useMemo(
    () =>
      inquiries.find((i) => i.id === selectedInquiryId) || inquiries[0] || null,
    [inquiries, selectedInquiryId],
  );

  const selectInquiryType = (inqId: string) => {
    setSelectedInquiryId(inqId);
    setSheetResult(null);
    setSheetNotFound(false);
    setFoundRequest(null);
  };

  const handlePhoneInquiry = async () => {
    if (!selectedInquiry) return;
    if (!phoneLookupInput.trim()) {
      setNotice('يرجى إدخال رقم الهاتف للاستعلام.');
      return;
    }

    setInquiryLoading(true);
    setSheetResult(null);
    setSheetNotFound(false);
    try {
      let match: CitizenSheetLookupResult | null = null;
      if (selectedInquiry.type === 'firebase_phone') {
        match = await lookupInquiryRecordInFirebase(
          selectedInquiry,
          phoneLookupInput,
        );
      } else {
        match = await lookupInquiryRecordInFirebase(
          selectedInquiry,
          phoneLookupInput,
        ).catch(() => null);
        if (!match) {
          match = await lookupCitizenInSheetByPhone(
            selectedInquiry,
            phoneLookupInput,
          );
        }
      }

      if (match) {
        setSheetResult(match);
      } else {
        setSheetNotFound(true);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_PHONE') {
        setNotice('يرجى إدخال رقم هاتف صحيح (7 أرقام على الأقل).');
      } else {
        setNotice('تعذر إتمام الاستعلام حالياً. يرجى المحاولة مرة أخرى.');
      }
    } finally {
      setInquiryLoading(false);
    }
  };

  const handleInquiry = async () => {
    const code = queryCode.trim().toUpperCase();
    const phone = queryPhone.trim();
    if (!code || !phone) {
      setNotice('يرجى إدخال رقم الطلب ورقم الهاتف المسجل.');
      return;
    }

    setInquiryLoading(true);
    setFoundRequest(null);
    try {
      // 1. Primary lookup in Firebase Firestore (request_trackers)
      const firebaseMatch = await lookupRequestInFirebase(code, phone);
      if (firebaseMatch) {
        setFoundRequest(firebaseMatch);
        return;
      }

      // 2. Isolated read-only fallback lookup in Google Sheets (if enabled)
      if (settings.sheetsInquiryEnabled) {
        const sheetsMatch = await lookupRequestInGoogleSheets(
          code,
          phone,
          services.map((s) => s.id),
        );
        if (sheetsMatch) {
          setFoundRequest(sheetsMatch);
          return;
        }
      }

      setNotice('لم يتم العثور على طلب مطابق لرقم الطلب ورقم الهاتف.');
    } catch {
      setNotice('تعذر إتمام الاستعلام حالياً. يرجى المحاولة مجدداً.');
    } finally {
      setInquiryLoading(false);
    }
  };

  const mainNavTabs: Array<{
    id: PageTab;
    label: string;
    shortLabel: string;
    icon: typeof Home;
    isActive: boolean;
    badge?: number;
  }> = [
    { id: 'home', label: 'الرئيسية', shortLabel: 'الرئيسية', icon: Home, isActive: tab === 'home' },
    { id: 'services', label: 'الخدمات', shortLabel: 'الخدمات', icon: ClipboardList, isActive: tab === 'services' },
    { id: 'news', label: 'الأخبار', shortLabel: 'الأخبار', icon: Newspaper, isActive: tab === 'news' },
    { id: 'inquiry', label: 'الاستعلامات', shortLabel: 'استعلام', icon: Search, isActive: tab === 'inquiry' },
    {
      id: citizenProfile ? 'citizen' : 'citizen-login',
      label: citizenProfile ? 'ملفي الشخصي' : 'دخول المواطنين',
      shortLabel: citizenProfile ? 'ملفي' : 'حسابي',
      icon: Users,
      isActive: tab === 'citizen-login' || tab === 'citizen',
      badge: citizenProfile && unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined,
    },
  ];

  const pageViewKey =
    tab === 'citizen-login' || tab === 'citizen'
      ? citizenProfile
        ? 'citizen-portal'
        : 'citizen-login'
      : tab;

  return (
    <MotionConfig reducedMotion="user">
    <div className="app-shell">
      <div className="topline">
        <div className="container topline-inner">
          <span>
            <MapPin size={14} /> {settings.regionLabel}
          </span>
          <span>
            <Clock3 size={14} /> {settings.subtitle}
          </span>
        </div>
      </div>

      <header className="header">
        <div className="container header-inner">
          <motion.button
            type="button"
            className="brand"
            whileTap={{ scale: 0.98 }}
            onClick={() => setPage('home')}
            aria-label="الرئيسية"
          >
            <div className={`brand-mark ${safeLogoUrl ? 'brand-mark-has-logo' : ''}`}>
              {safeLogoUrl ? (
                <img
                  src={safeLogoUrl}
                  alt={settings.title}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Building2 size={24} />
              )}
            </div>
            <div>
              <strong>{settings.title}</strong>
              <small>{settings.subtitle}</small>
            </div>
          </motion.button>

          <nav className="nav" aria-label="التنقل الرئيسي">
            {mainNavTabs.map((item) => {
              const Icon = item.icon;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  className={item.isActive ? 'active' : ''}
                  onClick={() => setPage(item.id)}
                >
                  {item.isActive && (
                    <>
                      <motion.span
                        layoutId="main-nav-pill"
                        className="nav-active-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      />
                      <motion.span
                        layoutId="main-nav-underline"
                        className="nav-active-underline"
                        transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                      />
                    </>
                  )}
                  <Icon size={16} />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="nav-notif-badge tabular-nums">
                      {item.badge.toLocaleString('ar-IQ')}
                    </span>
                  )}
                </motion.button>
              );
            })}
            {!pwaInstall.isInstalled && (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                className="nav-install-btn"
                onClick={() => void handleInstallAppClick()}
              >
                <Download size={15} />
                <span>تحميل التطبيق</span>
              </motion.button>
            )}
            {adminProfile && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                className={tab === 'admin' ? 'active' : ''}
                onClick={() => setPage('admin')}
              >
                {tab === 'admin' && (
                  <>
                    <motion.span
                      layoutId="main-nav-pill"
                      className="nav-active-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                    <motion.span
                      layoutId="main-nav-underline"
                      className="nav-active-underline"
                      transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                    />
                  </>
                )}
                <ShieldCheck size={16} />
                <span>لوحة الإدارة</span>
              </motion.button>
            )}
          </nav>

          <motion.button
            type="button"
            className="mobile-toggle"
            whileTap={{ scale: 0.92 }}
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="القائمة"
            aria-expanded={mobileOpen}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={mobileOpen ? 'close' : 'menu'}
                initial={{ opacity: 0, rotate: -45, scale: 0.8 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 45, scale: 0.8 }}
                transition={{ duration: 0.14 }}
                style={{ display: 'grid', placeItems: 'center' }}
              >
                {mobileOpen ? <X size={20} /> : <Menu size={20} />}
              </motion.span>
            </AnimatePresence>
          </motion.button>
        </div>

        <AnimatePresence>
          {mobileOpen && (
            <motion.nav
              className="mobile-nav-drawer"
              aria-label="قائمة الجوال"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {mainNavTabs.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    className={item.isActive ? 'active' : ''}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.03, duration: 0.18 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setPage(item.id)}
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                    {item.badge !== undefined && (
                      <span className="nav-notif-badge tabular-nums" style={{ marginInlineStart: 'auto' }}>
                        {item.badge.toLocaleString('ar-IQ')}
                      </span>
                    )}
                  </motion.button>
                );
              })}
              {!pwaInstall.isInstalled && (
                <motion.button
                  type="button"
                  className="nav-install-btn"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => void handleInstallAppClick()}
                >
                  <Download size={15} />
                  <span>تحميل التطبيق للموبايل</span>
                </motion.button>
              )}
              {adminProfile && (
                <motion.button
                  type="button"
                  className={tab === 'admin' ? 'active' : ''}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => setPage('admin')}
                >
                  <ShieldCheck size={16} />
                  <span>لوحة الإدارة</span>
                </motion.button>
              )}
            </motion.nav>
          )}
        </AnimatePresence>

        <motion.div
          key={`route-shimmer-${tab}`}
          className="nav-route-progress"
          initial={{ scaleX: 0, opacity: 0.95 }}
          animate={{ scaleX: 1, opacity: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          aria-hidden="true"
        />
      </header>

      {ticker.length > 0 && (
        <div className="ticker">
          <div className="ticker-label">
            <Bell size={15} />
            <span>آخر الأخبار</span>
          </div>
          <div className="ticker-window">
            <div className="ticker-track">
              {[...ticker, ...ticker].map((n, i) => (
                <button
                  key={`${n.id}-${i}`}
                  type="button"
                  onClick={() => setSelectedNews(n)}
                >
                  {n.title}
                  <span>◆</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={pageViewKey}
          className="page-transition-stage"
          initial={{ opacity: 0, y: 12, scale: 0.995 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.996 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        >
      {/* -------------------- HOME PAGE -------------------- */}
      {tab === 'home' && (
        <main>
          <section className="hero">
            <img
              src={heroRoyalHallImg}
              alt=""
              aria-hidden="true"
              className="hero-backdrop-img"
            />
            <div className="hero-scrim" />
            <div className="hero-pattern" />
            <div className="container hero-content">
              <div className="hero-copy">
                <div className="eyebrow">
                  <ShieldCheck size={15} /> {settings.heroEyebrow}
                </div>
                <h1>
                  حركة الصادقون
                  <br />
                  <em>مجموعة المركز</em>
                </h1>
                <p>{settings.heroDescription}</p>
                <div className="hero-actions">
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={() => setPage('services')}
                  >
                    استعرض الخدمات <ArrowLeft size={17} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setPage('inquiry')}
                  >
                    استعلام عن طلب
                  </button>
                  {!pwaInstall.isInstalled && (
                    <button
                      type="button"
                      className="btn btn-outline nav-hero-install-btn"
                      onClick={() => void handleInstallAppClick()}
                    >
                      <Smartphone size={17} />
                      <span>تحميل التطبيق للموبايل</span>
                    </button>
                  )}
                  {settings.chantEnabled && (
                    <button
                      type="button"
                      className={`btn chant-hero-btn ${
                        chantPlayer.isPlaying ? 'chant-hero-btn-playing' : ''
                      }`}
                      onClick={() => void handleTriggerChant()}
                    >
                      {chantPlayer.isPlaying ? (
                        <Pause size={17} />
                      ) : (
                        <Volume2 size={17} />
                      )}
                      <span>{settings.chantButtonLabel || 'ردّد الشعار'}</span>
                    </button>
                  )}
                </div>
              </div>
              <div className="hero-seal">
                <div className={`seal-ring ${safeLogoUrl ? 'seal-ring-has-logo' : ''}`}>
                  {safeLogoUrl ? (
                    <img
                      src={safeLogoUrl}
                      alt={settings.title}
                      className="seal-logo-img"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <>
                      <Building2 size={56} />
                      <span>خدمة · تواصل · متابعة</span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="hero-bottom">
              <div className="container hero-stats">
                <div>
                  <strong className="tabular-nums">
                    {services.length.toLocaleString('ar-IQ')}
                  </strong>
                  <span>خدمات إلكترونية</span>
                </div>
                <div>
                  <strong className="tabular-nums">
                    {news.length.toLocaleString('ar-IQ')}
                  </strong>
                  <span>أخبار وإعلانات</span>
                </div>
                <div>
                  <strong className="tabular-nums">
                    {sections.length.toLocaleString('ar-IQ')}
                  </strong>
                  <span>أقسام تعريفية</span>
                </div>
              </div>
            </div>
          </section>

          <section className="section container">
            <div className="section-heading">
              <div>
                <span className="kicker">
                  {settings.servicesKicker || DEFAULT_PUBLIC_SETTINGS.servicesKicker}
                </span>
                <h2>
                  {settings.servicesHeading || DEFAULT_PUBLIC_SETTINGS.servicesHeading}
                </h2>
                <p>
                  {settings.servicesDescription ||
                    DEFAULT_PUBLIC_SETTINGS.servicesDescription}
                </p>
              </div>
              <button
                type="button"
                className="text-link"
                onClick={() => setPage('services')}
              >
                جميع الخدمات ({services.length.toLocaleString('ar-IQ')}){' '}
                <ArrowLeft size={16} />
              </button>
            </div>
            <div className="service-grid">
              {services
                .slice(0, settings.servicesHomeCount || 3)
                .map((s, idx) => (
                  <ServiceCard
                    key={s.id}
                    item={s}
                    index={idx}
                    onClick={() => setActiveService(s)}
                  />
                ))}
            </div>
          </section>

          <section className="section section-soft">
            <div className="container">
              <div className="section-heading">
                <div>
                  <span className="kicker">المستجدات</span>
                  <h2>الأخبار والإعلانات</h2>
                  <p>تابع آخر الأخبار والتنويهات المنشورة عبر البوابة.</p>
                </div>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setPage('news')}
                >
                  عرض الكل <ArrowLeft size={16} />
                </button>
              </div>
              <div className="news-grid">
                {news.slice(0, 3).map((n, index) => (
                  <NewsCard
                    key={n.id}
                    item={n}
                    index={index}
                    onClick={() => setSelectedNews(n)}
                  />
                ))}
              </div>
            </div>
          </section>

          <section className="section container">
            <div className="section-heading">
              <div>
                <span className="kicker">معلومات مهمة</span>
                <h2>عن مجموعة المركز</h2>
                <p>مساحة للتعريف بالمجموعة ونشر الإرشادات والخدمات.</p>
              </div>
            </div>
            <div className="info-grid">
              {sections.map((s) => (
                <div className="info-card" key={s.id}>
                  <div className="info-icon">
                    <Building2 size={22} />
                  </div>
                  <h3>{s.title}</h3>
                  <p>{s.description}</p>
                  <ul>
                    {s.items.map((it, i) => (
                      <li key={i}>
                        <CheckCircle2 size={15} />
                        <span>{it}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          <section className="cta">
            <div className="container cta-inner">
              <div>
                <span className="kicker">بوابتك أقرب</span>
                <h2>ابدأ معاملتك بخطوات بسيطة</h2>
                <p>قدّم طلبك واحتفظ برقم المتابعة لمعرفة آخر التحديثات.</p>
              </div>
              <button
                type="button"
                className="btn btn-gold"
                onClick={() => setPage('services')}
              >
                تقديم طلب جديد <ArrowLeft size={17} />
              </button>
            </div>
          </section>
        </main>
      )}

      {/* -------------------- SERVICES PAGE -------------------- */}
      {tab === 'services' && (
        <main className="page container">
          <div className="page-title">
            <span className="kicker">الخدمات الإلكترونية</span>
            <h1>الخدمات المتاحة</h1>
            <p>اختر نوع الخدمة لفتح الاستمارة المخصصة وتقديم طلبك.</p>
          </div>
          <div className="service-grid service-grid-page">
            {services.map((s, idx) => (
              <ServiceCard
                key={s.id}
                item={s}
                index={idx}
                onClick={() => setActiveService(s)}
              />
            ))}
            <button
              type="button"
              className="service-card"
              onClick={() => setPage('inquiry')}
            >
              <div className="service-icon">
                <Search size={24} />
              </div>
              <h3>استعلام عن طلب</h3>
              <p>معرفة آخر تحديث لحالة الطلب باستخدام رقم الطلب ورقم الهاتف.</p>
              <span className="service-link">
                الانتقال للاستعلام <ArrowUpLeft size={16} />
              </span>
            </button>
          </div>
        </main>
      )}

      {/* -------------------- NEWS PAGE -------------------- */}
      {tab === 'news' && (
        <main className="page container">
          <div className="page-title">
            <span className="kicker">المركز الإعلامي</span>
            <h1>الأخبار والإعلانات</h1>
            <p>آخر الأخبار والتنويهات المنشورة عبر البوابة الرسمية.</p>
          </div>
          <div className="news-grid news-grid-page">
            {news.map((n, index) => (
              <NewsCard
                key={n.id}
                item={n}
                index={index}
                onClick={() => setSelectedNews(n)}
              />
            ))}
          </div>
        </main>
      )}

      {/* -------------------- INQUIRY PAGE -------------------- */}
      {tab === 'inquiry' && (
        <main className="page container">
          <div className="page-title">
            <span className="kicker">الاستعلامات الإلكترونية</span>
            <h1>الاستعلامات المتاحة</h1>
            <p>
              اختر نوع الاستعلام المطلوب من القائمة المعتمدة لإجراء البحث
              والاطلاع على النتيجة فوراً.
            </p>
          </div>

          {inquiries.length === 0 ? (
            <div className="lookup-card">
              <div className="lookup-icon">
                <Search size={26} />
              </div>
              <h3>لا توجد استعلامات مفعّلة حالياً</h3>
              <p className="muted">
                يمكن لإدارة البوابة إضافة وتفعيل خيارات الاستعلام من لوحة التحكم.
              </p>
            </div>
          ) : (
            <>
              <div
                className="inquiry-selector-grid"
                role="tablist"
                aria-label="خيارات الاستعلام المفعّلة"
              >
                {inquiries.map((inq) => {
                  const isActive = selectedInquiry?.id === inq.id;
                  return (
                    <motion.button
                      key={inq.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.98 }}
                      className={`inquiry-option-card ${
                        isActive ? 'inquiry-option-active' : ''
                      }`}
                      onClick={() => selectInquiryType(inq.id)}
                    >
                      <div className="inquiry-option-icon">
                        <ServiceIcon name={inq.iconName} size={22} />
                      </div>
                      <div className="inquiry-option-copy">
                        <strong>{inq.title}</strong>
                        <p>{inq.description}</p>
                        <span className="inquiry-option-method">
                          {inq.type === 'request_code'
                            ? 'البحث برقم الطلب ورقم الهاتف'
                            : 'البحث برقم الهاتف حصراً'}
                        </span>
                      </div>
                    </motion.button>
                  );
                })}
              </div>

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selectedInquiry?.id || 'empty-inquiry'}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                >
              {selectedInquiry && selectedInquiry.type !== 'request_code' && (
                <div className="inquiry-workspace">
                  <div className="lookup-card inquiry-phone-card">
                    <div className="lookup-icon">
                      <ServiceIcon name={selectedInquiry.iconName} size={26} />
                    </div>
                    <h3>{selectedInquiry.title}</h3>
                    <p className="muted">
                      الاستعلام يتم عن طريق رقم الهاتف حصراً — يقبل الرقم مع وجود
                      الصفر في البداية أو بدونه (مثال: 07701234567 أو
                      7701234567).
                    </p>

                    <form
                      className="lookup-row"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handlePhoneInquiry();
                      }}
                    >
                      <input
                        type="tel"
                        inputMode="tel"
                        dir="ltr"
                        className="tabular-nums inquiry-phone-input"
                        value={phoneLookupInput}
                        onChange={(e) => setPhoneLookupInput(e.target.value)}
                        placeholder="أدخل رقم الهاتف (مثال: 0770xxxxxxx أو 770xxxxxxx)"
                        aria-label="رقم الهاتف للاستعلام"
                      />
                      <button
                        type="submit"
                        className="btn btn-gold"
                        disabled={inquiryLoading}
                      >
                        <Search size={17} />
                        {inquiryLoading ? 'جارٍ البحث…' : 'بحث وعرض البطاقة'}
                      </button>
                    </form>
                  </div>

                  {sheetResult && (
                    <RoyalInquiryCard
                      result={sheetResult}
                      onReset={() => {
                        setSheetResult(null);
                        setSheetNotFound(false);
                        setPhoneLookupInput('');
                      }}
                    />
                  )}

                  {sheetNotFound && !inquiryLoading && (
                    <div className="lookup-card inquiry-not-found" role="status">
                      <h3>لم يتم العثور على سجل مطابق</h3>
                      <p className="muted">
                        لا توجد بيانات مسجلة لرقم الهاتف{' '}
                        <b dir="ltr" className="tabular-nums">
                          {phoneLookupInput}
                        </b>{' '}
                        ضمن «{selectedInquiry.title}». تأكد من صحة الأرقام وأعد
                        المحاولة.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {selectedInquiry && selectedInquiry.type === 'request_code' && (
                <div className="lookup-card">
                  <div className="lookup-icon">
                    <Search size={26} />
                  </div>
                  <h3>{selectedInquiry.title}</h3>
                  <p className="muted">
                    أدخل رقم الطلب ورقم الهاتف المسجل لمعرفة حالة طلبك من
                    المنظومة المركزية أو الأرشيف.
                  </p>
                  <div className="lookup-row">
                    <input
                      value={queryCode}
                      onChange={(e) => setQueryCode(e.target.value)}
                      placeholder="رقم الطلب (مثال: SQ-1A2B3C4D)"
                    />
                    <input
                      value={queryPhone}
                      onChange={(e) => setQueryPhone(e.target.value)}
                      placeholder="رقم الهاتف المسجل"
                      inputMode="tel"
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleInquiry()}
                      disabled={inquiryLoading}
                    >
                      <Search size={17} />
                      {inquiryLoading ? 'جارٍ البحث…' : 'استعلام'}
                    </button>
                  </div>

                  {foundRequest && (
                    <div className="result-card">
                      <div className="result-head">
                        <strong>نتيجة الاستعلام</strong>
                        <span
                          className={`status status-${statusSlug(foundRequest.status)}`}
                        >
                          {foundRequest.status}
                        </span>
                      </div>
                      <div className="result-details">
                        <span>
                          رقم الطلب
                          <strong className="tabular-nums">
                            {foundRequest.requestCode}
                          </strong>
                        </span>
                        <span>
                          المصدر
                          <strong>
                            {foundRequest.source === 'firebase'
                              ? 'البوابة المركزية (Firebase)'
                              : 'أرشيف الاستعلام (Google Sheets)'}
                          </strong>
                        </span>
                        <span>
                          نوع الخدمة
                          <strong>{foundRequest.serviceTitle}</strong>
                        </span>
                        <span>
                          تاريخ التقديم
                          <strong className="tabular-nums">
                            {new Date(
                              foundRequest.createdAt,
                            ).toLocaleDateString('ar-IQ')}
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}

                  {queryCode && !foundRequest && !inquiryLoading && (
                    <p className="muted lookup-hint">
                      اضغط «استعلام» لعرض النتيجة. إذا لم يظهر الطلب، تحقق من
                      مطابقة رقم الطلب ورقم الهاتف.
                    </p>
                  )}
                </div>
              )}
                </motion.div>
              </AnimatePresence>
            </>
          )}
        </main>
      )}

      {/* -------------------- CITIZEN PORTAL -------------------- */}
      {(tab === 'citizen-login' || tab === 'citizen') && (
        <CitizenPortalView
          citizen={citizenProfile}
          requests={citizenRequests}
          services={services.filter((s) => s.active)}
          notifications={citizenNotifications}
          notifLastReadIso={notifLastReadIso}
          unreadNotificationsCount={unreadNotificationsCount}
          browserPushReady={browserPushReady}
          devicePushChecked={devicePushChecked}
          vapidPublicKey={settings.vapidPublicKey}
          onBrowserPushStatusChanged={(ready, optInAt) => {
            setBrowserPushReady(ready);
            setDevicePushChecked(true);
            if (optInAt) {
              setCitizenProfile((prev) =>
                prev
                  ? {
                      ...prev,
                      notificationsEnabled: true,
                      notificationsOptInAt: optInAt,
                    }
                  : prev,
              );
            }
          }}
          requestedProfileTab={requestedCitizenTab}
          onRequestedProfileTabHandled={() => {
            requestedCitizenTabRef.current = null;
            setRequestedCitizenTab(null);
          }}
          onMarkNotificationsRead={handleMarkNotificationsRead}
          onOpenNotificationGate={() => {
            setNotifGateDismissed(false);
            setShowNotificationGateModal(true);
          }}
          onSelectService={(svc) => setActiveService(svc)}
          onCitizenSignedIn={(profile, reqs) => {
            setCitizenProfile(profile);
            setCitizenRequests(reqs);
            setPage('citizen');
            if (!profile.notificationsEnabled && !notifGateDismissed) {
              setShowNotificationGateModal(true);
            }
          }}
          onCitizenSignedOut={() => {
            setCitizenProfile(null);
            setCitizenRequests([]);
            setCitizenNotifications([]);
            setShowNotificationGateModal(false);
            setNotifGateDismissed(false);
            setPage('home');
          }}
          onRequestsRefreshed={(reqs) => setCitizenRequests(reqs)}
          onSupportersFormSaved={(form) =>
            setCitizenProfile((prev) =>
              prev ? { ...prev, supportersForm: form } : prev,
            )
          }
          onPhotoUpdated={(photoUrl) =>
            setCitizenProfile((prev) =>
              prev ? { ...prev, photoUrl } : prev,
            )
          }
          onRequestAppInstall={() => void handleInstallAppClick()}
          onOpenServices={() => setPage('services')}
          onNotice={setNotice}
        />
      )}

      {/* -------------------- ADMIN DASHBOARD -------------------- */}
      {tab === 'admin' && (
        <AdminDashboard
          admin={adminProfile}
          onAdminSignedIn={(adm) => {
            setAdminProfile(adm);
            setPage('admin');
          }}
          onAdminSignedOut={() => {
            setAdminProfile(null);
            setPage('home');
          }}
          onAdminProfileUpdated={(updated) => setAdminProfile(updated)}
          onPortalDataChanged={loadPublicPortal}
          onNotice={setNotice}
        />
      )}
        </motion.div>
      </AnimatePresence>

      {/* -------------------- FOOTER -------------------- */}
      <footer className="footer">
        <div className="container footer-main">
          <div className="footer-brand">
            <div className={`brand-mark ${safeLogoUrl ? 'brand-mark-has-logo' : ''}`}>
              {safeLogoUrl ? (
                <img
                  src={safeLogoUrl}
                  alt={settings.title}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Building2 size={22} />
              )}
            </div>
            <button
              type="button"
              className="footer-admin-trigger"
              onClick={() => {
                setPage('admin');
                if (!adminProfile) {
                  setNotice('تم فتح مدخل الإدارة. سجّل الدخول بحساب المدير المعتمد.');
                }
              }}
              aria-label="فتح إدارة البوابة"
            >
              <b>{settings.title}</b>
              <small>{settings.subtitle}</small>
            </button>
          </div>
          <p>
            بوابة إلكترونية لاستقبال طلبات المساعدة الطبية والإنسانية والمعيشية
            ومتابعتها.
          </p>
          <div className="footer-links">
            <button type="button" onClick={() => setPage('home')}>
              الرئيسية
            </button>
            <button type="button" onClick={() => setPage('services')}>
              الخدمات
            </button>
            <button type="button" onClick={() => setPage('news')}>
              الأخبار
            </button>
            <button type="button" onClick={() => setPage('inquiry')}>
              الاستعلامات
            </button>
            {!pwaInstall.isInstalled && (
              <button
                type="button"
                onClick={() => void handleInstallAppClick()}
              >
                تحميل التطبيق
              </button>
            )}
            <button type="button" onClick={() => setPage('admin')}>
              الإدارة
            </button>
          </div>
        </div>
        <div className="footer-bottom">
          <div className="container">
            <button
              type="button"
              className="copyright-trigger"
              onClick={() => setPage('admin')}
            >
              © {new Date().getFullYear()} حركة الصادقون - مجموعة المركز. جميع
              الحقوق محفوظة.
            </button>
          </div>
        </div>
      </footer>

      <AnimatePresence>
        {notice && (
          <motion.div
            key="portal-toast"
            className="toast"
            role="status"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            <CheckCircle2 size={18} />
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice('')}
              aria-label="إغلاق التنبيه"
            >
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {liveNotifPopup && (
          <motion.aside
            key={liveNotifPopup.id || 'live-notif'}
            className="live-notif-popup no-print"
            role="alert"
            aria-label="إشعار رسمي فوري جديد"
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="live-notif-top">
              <div className="live-notif-brand">
                <div className="live-notif-icon">
                  <Bell size={16} />
                </div>
                <div>
                  <strong>{liveNotifPopup.categoryLabel || 'إشعار رسمي'}</strong>
                  <small>الآن · حركة الصادقون - مجموعة المركز</small>
                </div>
              </div>
              <button
                type="button"
                className="live-notif-close"
                onClick={() => setLiveNotifPopup(null)}
                aria-label="إغلاق الإشعار"
              >
                <X size={15} />
              </button>
            </div>

            <div className="live-notif-content">
              {liveNotifPopup.imageUrl && (
                <img
                  src={liveNotifPopup.imageUrl}
                  alt=""
                  className="live-notif-thumb"
                  referrerPolicy="no-referrer"
                />
              )}
              <div>
                <h4>{liveNotifPopup.title}</h4>
                {liveNotifPopup.body && <p>{liveNotifPopup.body}</p>}
              </div>
            </div>

            <div className="live-notif-actions">
              {citizenProfile && (
                <button
                  type="button"
                  className="btn btn-gold"
                  onClick={() => {
                    requestedCitizenTabRef.current = 'notifications';
                    setRequestedCitizenTab('notifications');
                    setTab('citizen');
                    handleMarkNotificationsRead();
                    setLiveNotifPopup(null);
                  }}
                >
                  <Bell size={14} />
                  <span>عرض في إشعاراتي</span>
                </button>
              )}
              <button
                type="button"
                className="btn citizen-btn-ghost"
                onClick={() => setLiveNotifPopup(null)}
              >
                إغلاق
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <DynamicServiceModal
        service={activeService}
        citizenProfile={citizenProfile}
        requestPrefix={settings.requestPrefix}
        onClose={() => setActiveService(null)}
        onSubmitted={async () => {
          if (citizenProfile) {
            const updated = await loadMyCitizenRequests(citizenProfile.uid);
            setCitizenRequests(updated);
          }
        }}
        onNotice={setNotice}
      />

      <AnimatePresence>
        {selectedNews && (
          <motion.div
            key="news-modal-backdrop"
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setSelectedNews(null)}
          >
            <motion.div
              className="modal news-modal"
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="modal-close"
                onClick={() => setSelectedNews(null)}
                aria-label="إغلاق"
              >
                <X size={18} />
              </button>
              <img
                className="news-modal-img"
                src={resolveNewsImage(selectedNews.image, 0)}
                alt={selectedNews.title}
                referrerPolicy="no-referrer"
              />
              <span className="kicker">خبر وإعلان</span>
              <h2>{selectedNews.title}</h2>
              <small className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <CalendarDays size={14} /> {selectedNews.date}
              </small>
              <p>{selectedNews.body}</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {!pwaInstall.isInstalled && !installBannerDismissed && !chantPlayerOpen && (
        <aside className="pwa-mobile-banner no-print" aria-label="تثبيت تطبيق البوابة على الهاتف">
          <div className="pwa-mobile-banner-info">
            <img src="/pwa-192x192.png" alt="" className="pwa-mobile-banner-icon" />
            <div>
              <strong>تطبيق حركة الصادقون - مجموعة المركز</strong>
              <small>ثبّت التطبيق على موبايلك لتلقي التنبيهات والخدمات أسرع</small>
            </div>
          </div>
          <div className="pwa-mobile-banner-actions">
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => void handleInstallAppClick()}
            >
              <Download size={14} />
              <span>تثبيت</span>
            </button>
            <button
              type="button"
              className="pwa-mobile-banner-close"
              onClick={dismissInstallBanner}
              aria-label="إغلاق شريط تحميل التطبيق"
            >
              <X size={16} />
            </button>
          </div>
        </aside>
      )}

      {showInstallModal && (
        <PWAInstallModal
          onClose={() => setShowInstallModal(false)}
          onNotice={setNotice}
        />
      )}

      {citizenProfile && showNotificationGateModal && (
        <CitizenNotificationGateModal
          citizen={citizenProfile}
          vapidPublicKey={settings.vapidPublicKey}
          onActivated={async (optInAt) => {
            setCitizenProfile((prev) =>
              prev
                ? {
                    ...prev,
                    notificationsEnabled: true,
                    notificationsOptInAt: optInAt,
                  }
                : prev,
            );
            setShowNotificationGateModal(false);
            setNotifGateDismissed(false);
            const activeSub = await hasActivePushSubscriptionOnDevice();
            setBrowserPushReady(activeSub);
          }}
          onDismiss={() => {
            setNotifGateDismissed(true);
            setShowNotificationGateModal(false);
          }}
          onNotice={setNotice}
        />
      )}

      {chantPlayerOpen && (
        <aside
          className="chant-player-dock"
          role="region"
          aria-label={settings.chantTitle || 'مشغّل الشعار الرسمي'}
        >
          <div className="chant-dock-head">
            <div className="chant-dock-badge">
              <Music size={15} />
              <span>
                {settings.chantPopMastering
                  ? 'صوت نقي · إيقاع Pop'
                  : 'صوت رسمي عالي الدقة'}
              </span>
            </div>
            <button
              type="button"
              className="chant-dock-close"
              onClick={() => {
                chantPlayer.stop();
                setChantPlayerOpen(false);
              }}
              aria-label="إغلاق مشغّل الشعار"
            >
              <X size={16} />
            </button>
          </div>

          <div className="chant-dock-title-row">
            <div>
              <strong>{settings.chantTitle || 'شعار حركة الصادقون - مجموعة المركز'}</strong>
              <small>
                {settings.chantSubtitle ||
                  'استمع إلى الشعار الرسمي بدقة عالية وإيقاع Pop واضح ونقي'}
              </small>
            </div>
            <div className="chant-eq-bars" aria-hidden="true">
              {chantPlayer.bars.map((val, idx) => (
                <span
                  key={idx}
                  style={{
                    height: `${Math.round(val * 100)}%`,
                  }}
                />
              ))}
            </div>
          </div>

          <div className="chant-dock-progress-row">
            <span className="tabular-nums">{formatAudioTime(chantPlayer.currentTime)}</span>
            <input
              type="range"
              min={0}
              max={chantPlayer.duration > 0 ? chantPlayer.duration : 100}
              step={0.1}
              value={
                chantPlayer.duration > 0
                  ? Math.min(chantPlayer.currentTime, chantPlayer.duration)
                  : 0
              }
              onChange={(e) => chantPlayer.seek(Number(e.target.value))}
              aria-label="التحكم بموضع الصوت"
            />
            <span className="tabular-nums">
              {chantPlayer.duration > 0 ? formatAudioTime(chantPlayer.duration) : '--:--'}
            </span>
          </div>

          {chantPlayer.error && (
            <div className="chant-dock-error" role="alert">
              {chantPlayer.error}
            </div>
          )}

          <div className="chant-dock-controls">
            <button
              type="button"
              className="btn btn-gold chant-play-btn"
              onClick={() => void chantPlayer.toggle()}
              disabled={chantPlayer.isLoading}
            >
              {chantPlayer.isPlaying ? <Pause size={16} /> : <Play size={16} />}
              <span>
                {chantPlayer.isLoading
                  ? 'جارٍ التجهيز…'
                  : chantPlayer.isPlaying
                    ? 'إيقاف مؤقت'
                    : 'تشغيل الشعار'}
              </span>
            </button>

            <button
              type="button"
              className="chant-icon-btn"
              onClick={() => void chantPlayer.replay()}
              aria-label="إعادة التشغيل"
              title="إعادة التشغيل"
            >
              <RotateCcw size={15} />
            </button>

            <div className="chant-volume-wrap">
              <button
                type="button"
                className="chant-icon-btn"
                onClick={() =>
                  chantPlayer.setVolume(chantPlayer.volume > 0 ? 0 : 0.92)
                }
                aria-label="كتم أو تفعيل الصوت"
              >
                {chantPlayer.volume === 0 ? (
                  <VolumeX size={15} />
                ) : (
                  <Volume2 size={15} />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={chantPlayer.volume}
                onChange={(e) => chantPlayer.setVolume(Number(e.target.value))}
                aria-label="مستوى الصوت"
              />
            </div>
          </div>
        </aside>
      )}
      {/* Mobile Bottom Quick-Navigation Bar */}
      <nav className="mobile-bottom-nav no-print" aria-label="شريط التنقل السريع للجوال">
        {mainNavTabs.map((item) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={`bottom-${item.id}`}
              type="button"
              whileTap={{ scale: 0.92 }}
              className={`mobile-bottom-item ${item.isActive ? 'active' : ''}`}
              onClick={() => setPage(item.id)}
            >
              {item.isActive && (
                <motion.span
                  layoutId="mobile-bottom-indicator"
                  className="mobile-bottom-indicator"
                  transition={{ type: 'spring', stiffness: 480, damping: 35 }}
                />
              )}
              <span className="mobile-bottom-icon-wrap">
                <Icon size={18} />
                {item.badge !== undefined && (
                  <span className="mobile-bottom-badge tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>
              <span>{item.shortLabel}</span>
            </motion.button>
          );
        })}
      </nav>
    </div>
    </MotionConfig>
  );
}

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function ServiceCard({
  item,
  index = 0,
  onClick,
}: {
  item: PortalService;
  index?: number;
  onClick: () => void;
}) {
  return (
    <motion.button
      type="button"
      className="service-card"
      onClick={onClick}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.24,
        delay: Math.min(index, 6) * 0.04,
        ease: [0.16, 1, 0.3, 1],
      }}
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.985 }}
    >
      <div className="service-icon">
        <ServiceIcon name={item.iconName} size={25} />
      </div>
      <h3>{item.title}</h3>
      <p>{item.desc}</p>
      <span className="service-link">
        ابدأ الآن <ArrowUpLeft size={16} />
      </span>
    </motion.button>
  );
}

function NewsCard({
  item,
  index,
  onClick,
}: {
  item: NewsItem;
  index: number;
  onClick: () => void;
}) {
  const imageSrc = resolveNewsImage(item.image, index);
  return (
    <motion.button
      type="button"
      className="news-card"
      onClick={onClick}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.24,
        delay: Math.min(index, 6) * 0.045,
        ease: [0.16, 1, 0.3, 1],
      }}
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.985 }}
    >
      <div className="news-thumb">
        <img src={imageSrc} alt={item.title} referrerPolicy="no-referrer" />
        <div className="news-thumb-scrim" />
        <span className="news-thumb-tag">{item.ticker ? 'عاجل · إعلان' : 'خبر رسمي'}</span>
      </div>
      <div className="news-card-body">
        <small className="tabular-nums">
          <CalendarDays size={13} /> {item.date}
        </small>
        <h3>{item.title}</h3>
        <p>{item.body}</p>
        <b>
          اقرأ التفاصيل <ArrowLeft size={14} />
        </b>
      </div>
    </motion.button>
  );
}
