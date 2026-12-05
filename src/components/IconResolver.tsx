import {
  Briefcase,
  Building2,
  ClipboardList,
  FileText,
  HeartPulse,
  HelpCircle,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';

const ICON_MAP = {
  Plus,
  Users,
  ClipboardList,
  UserCheck,
  FileText,
  HeartPulse,
  ShieldCheck,
  Building2,
  Briefcase,
  HelpCircle,
  Search,
};

export const AVAILABLE_ICON_NAMES = Object.keys(ICON_MAP);

export function ServiceIcon({
  name,
  size = 24,
}: {
  name?: string;
  size?: number;
}) {
  const Icon =
    (name && ICON_MAP[name as keyof typeof ICON_MAP]) || FileText;
  return <Icon size={size} />;
}
