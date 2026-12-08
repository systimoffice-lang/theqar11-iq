export type RequestStatus = 'قيد المراجعة' | 'قيد التدقيق' | 'مقبول' | 'مرفوض' | 'مكتمل';

export const REQUEST_STATUSES: RequestStatus[] = [
  'قيد المراجعة',
  'قيد التدقيق',
  'مقبول',
  'مرفوض',
  'مكتمل',
];

export type FieldType = 'text' | 'tel' | 'textarea' | 'number' | 'date' | 'select';

export interface ServiceField {
  key: string;
  name: string;
  type: FieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface PortalService {
  id: string;
  title: string;
  desc: string;
  iconName: string;
  sheetName?: string;
  fields: ServiceField[];
  active: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminProfile {
  uid: string;
  email: string;
  fullName: string;
  role: 'super_admin' | 'admin';
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type VoterCardStatus = 'محدثة' | 'غير محدثة' | 'لا توجد';

export interface SupportersFormSubmission {
  fullName: string;
  motherName: string;
  birthYear: string;
  phone: string;
  altPhone: string;
  governorate: string;
  district: string;
  address: string;
  nearestPoint: string;
  occupation: string;
  education: string;
  voterCardStatus: VoterCardStatus;
  voterCenterName: string;
  familySupportersCount: string;
  notes: string;
  submittedAt: string;
}

export interface CitizenProfile {
  uid: string;
  phone: string;
  fullName: string;
  motherName: string;
  address: string;
  occupation: string;
  education: string;
  notes: string;
  status: 'فعال' | 'موقوف';
  createdBy?: string;
  supportersForm?: SupportersFormSubmission;
  notificationsEnabled?: boolean;
  notificationsOptInAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CitizenRegistrationStatus = 'قيد المراجعة' | 'تم التسجيل' | 'مرفوض';

export interface CitizenRegistrationRequest {
  id: string;
  regCode: string;
  fullName: string;
  motherName: string;
  phone: string;
  address: string;
  occupation: string;
  education: string;
  notes: string;
  status: CitizenRegistrationStatus;
  adminNotes: string;
  citizenUid: string | null;
  trackerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CitizenRegistrationTrackerResult {
  regId: string;
  regCode: string;
  status: CitizenRegistrationStatus;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PortalRequest {
  id: string;
  requestCode: string;
  serviceId: string;
  serviceTitle: string;
  applicantName: string;
  phone: string;
  citizenUid: string | null;
  fields: Record<string, string>;
  status: RequestStatus;
  adminNotes: string;
  trackerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface RequestTrackerResult {
  requestId: string;
  requestCode: string;
  serviceId: string;
  serviceTitle: string;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
  source: 'firebase' | 'sheets';
}

export interface NewsItem {
  id: string;
  title: string;
  body: string;
  date: string;
  image: string;
  ticker: boolean;
  published: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortalSection {
  id: string;
  title: string;
  description: string;
  items: string[];
  order: number;
  published: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DashboardStatsConfig {
  showTotalRequests: boolean;
  showPendingRequests: boolean;
  showApprovedRequests: boolean;
  showRejectedRequests: boolean;
  showActiveCitizens: boolean;
  showSuspendedCitizens: boolean;
  showSupportersForms: boolean;
  showActiveServices: boolean;
  showNewsAndSections: boolean;
}

export type StatWidgetSourceType = 'google_sheet_count' | 'pinned_sheet_count';
export type StatWidgetCountMode = 'all_rows' | 'without_shortage' | 'with_shortage';
export type StatWidgetAccent = 'emerald' | 'gold' | 'amber' | 'crimson';

export interface StatWidget {
  id: string;
  title: string;
  subtitle: string;
  sourceType: StatWidgetSourceType;
  spreadsheetId: string;
  sheetName: string;
  countMode: StatWidgetCountMode;
  shortageColumn: string;
  accent: StatWidgetAccent;
  active: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortalSettingsPublic {
  title: string;
  subtitle: string;
  regionLabel: string;
  heroEyebrow: string;
  heroDescription: string;
  servicesKicker: string;
  servicesHeading: string;
  servicesDescription: string;
  servicesHomeCount: number;
  requestPrefix: string;
  sheetsInquiryEnabled: boolean;
  logoUrl: string;
  chantEnabled: boolean;
  chantButtonLabel: string;
  chantTitle: string;
  chantSubtitle: string;
  chantAudioUrl: string;
  chantHasStoredAudio: boolean;
  chantAudioMime: string;
  chantChunkCount: number;
  chantAudioVersion: number;
  chantPopMastering: boolean;
  vapidPublicKey?: string;
  updatedAt?: string;
}

export interface PortalSettingsIntegration extends PortalSettingsPublic {
  sheetsEndpointUrl: string;
  statsConfig: DashboardStatsConfig;
}

export type InquiryType = 'sheets_phone' | 'firebase_phone' | 'request_code';

export interface PortalInquiry {
  id: string;
  title: string;
  description: string;
  type: InquiryType;
  iconName: string;
  spreadsheetId?: string;
  sheetName?: string;
  shortageColumn?: string;
  appsScriptUrl?: string;
  active: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface InquiryRecord {
  id: string;
  inquiryId: string;
  fullName: string;
  phone: string;
  motherName: string;
  address: string;
  shortage: string;
  education?: string;
  maritalStatus?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CitizenSheetLookupResult {
  inquiryId: string;
  inquiryTitle: string;
  fullName: string;
  phone: string;
  motherName: string;
  address: string;
  shortage: string;
  hasShortage: boolean;
  education?: string;
  maritalStatus?: string;
  serialNumber?: string;
  source: 'sheets' | 'firebase';
}

export type NotificationCategory =
  | 'appointments'
  | 'new_registration'
  | 'land_plots'
  | 'general_services'
  | 'urgent';

export interface PortalNotification {
  id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  imageUrl: string;
  targetMode: 'all' | 'citizen';
  targetCitizenUid: string;
  targetCitizenName: string;
  playSound: boolean;
  createdBy: string;
  createdByName: string;
  sentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CitizenPushSubscription {
  id: string;
  citizenUid: string;
  citizenName: string;
  citizenPhone: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
  createdAt: string;
  updatedAt: string;
}

