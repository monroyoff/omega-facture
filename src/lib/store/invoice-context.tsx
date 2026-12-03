'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Client, Invoice, InvoiceStatus, InvoiceItem, DashboardKPIs, SubscriptionPlan } from '@/lib/types';
import { ToastNotification, type ToastMessage } from '@/components/ui/ToastNotification';
import {
  fetchSupabaseData,
  fetchMyCompanyAccess,
  invalidateSyncEtag,
  getOrCreateUserCompany,
  supabaseAddInvoice,
  supabaseUpdateInvoice,
  supabaseDeleteInvoice,
  supabaseAddClient,
  supabaseUpdateClient,
  supabaseDeleteClient,
  supabaseAddProduct,
  supabaseUpdateProduct,
  supabaseDeleteProduct,
  supabaseAddPayment,
  supabaseUpdateCompanyProfile,
} from '@/lib/supabase/services';
import {
  TeamRole,
  TeamPermissions,
  TEAM_ROLE_LABELS,
  getRolePermissions,
  normalizeTeamRole,
} from '@/lib/team/types';
import { createClient } from '@/lib/supabase/client';
import {
  UEMOA_COUNTRIES,
  findUemoaCountry,
  getCountryStandardVatRate,
  getCountryVatRates,
  type VatRateOption,
} from '@/lib/tax/uemoa-tax';
import {
  isPhoneIdentifier,
  normalizePhone,
  cleanPhoneDigits,
  getPhoneAuthEmail,
} from '@/lib/auth/phone-utils';
import { formatFCFA, formatDateFR, getDueDateDiffDays } from '@/lib/money/format';

export interface PendingVerificationUser {
  email?: string;
  phone?: string;
  authMethod?: 'email' | 'phone';
  firstName: string;
  lastName: string;
  organization: string;
  country?: string;
  defaultVatRate?: number;
  token: string;
  code?: string;
  sentAt: string;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  vat: number;
  unit: string;
  cat: string;
  image?: string;
}

export interface PaymentRecord {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  amount: number;
  method: 'mobile_money' | 'bank_transfer' | 'cash' | 'check';
  reference: string;
  date: string;
}

export interface AppNotification {
  id: string;
  type: 'overdue' | 'payment' | 'draft' | 'due_soon' | 'due_today' | 'subscription_expiring' | 'subscription_expired';
  title: string;
  desc: string;
  time: string;
  unread: boolean;
  invoiceId?: string;
  invoiceNumber?: string;
  clientName?: string;
  clientPhone?: string;
  clientCompany?: string;
  amount?: number;
  remainingAmount?: number;
  dueDate?: string;
  planName?: string;
  daysRemaining?: number;
}

export interface PeriodOption {
  id: string;
  label: string;
  shortLabel: string;
  badge?: string;
  type?: 'day' | 'month' | 'quarter' | 'semester' | 'year';
}

export function getCurrentMonthPeriodId(): string {
  try {
    const now = new Date();
    const yy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return `${yy}-${mm}`;
  } catch {
    return '2026-11';
  }
}

export const formatPeriodLabel = (periodId: string): string => {
  const currentYear = new Date().getFullYear();
  if (periodId === 'ALL') return `Année ${currentYear} complète`;
  if (periodId.startsWith('range:')) {
    const parts = periodId.split(':');
    if (parts.length === 3) {
      const [_, start, end] = parts;
      const formatDateShort = (iso: string) => {
        const [y, m, d] = iso.split('-');
        return `${d}/${m}/${y}`;
      };
      return `Du ${formatDateShort(start)} au ${formatDateShort(end)}`;
    }
    return 'Plage personnalisée';
  }
  if (periodId.startsWith('day:')) {
    const dateStr = periodId.replace('day:', '');
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const [y, m, d] = parts;
      const months = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];
      const monthName = months[parseInt(m, 10) - 1] || m;
      return `Jour : ${d} ${monthName} ${y}`;
    }
    return `Jour : ${dateStr}`;
  }
  if (periodId.startsWith('quarter:') || periodId.includes('-Q')) {
    const q = periodId.replace('quarter:', '');
    const match = q.match(/^(\d{4})-Q([1-4])$/);
    if (match) {
      const [_, yr, qNum] = match;
      const qLabels: Record<string, string> = {
        '1': `1er Trimestre ${yr} (Jan-Mar)`,
        '2': `2e Trimestre ${yr} (Avr-Juin)`,
        '3': `3e Trimestre ${yr} (Juil-Sept)`,
        '4': `4e Trimestre ${yr} (Oct-Déc)`,
      };
      return qLabels[qNum] || `Trimestre ${q}`;
    }
    return `Trimestre ${q}`;
  }
  if (periodId.startsWith('semester:')) {
    const s = periodId.replace('semester:', '');
    const match = s.match(/^(\d{4})-S([1-2])$/);
    if (match) {
      const [_, yr, sNum] = match;
      if (sNum === '1') return `1er Semestre ${yr} (Jan-Juin)`;
      if (sNum === '2') return `2e Semestre ${yr} (Juil-Déc)`;
    }
    return `Semestre ${s}`;
  }
  if (periodId.startsWith('year:')) {
    const y = periodId.replace('year:', '');
    return `Année ${y}`;
  }

  // Format dynamically any YYYY-MM
  const cleanMonth = periodId.replace('month:', '');
  const monthMatch = cleanMonth.match(/^(\d{4})-(\d{2})$/);
  if (monthMatch) {
    const [_, y, m] = monthMatch;
    const monthsFull = [
      'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
      'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
    ];
    const mIdx = parseInt(m, 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${monthsFull[mIdx]} ${y}`;
    }
  }

  return periodId;
};

export function getDynamicPeriodOptions(): PeriodOption[] {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed (10 for Nov)

  const monthsFull = [
    'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
    'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
  ];

  const options: PeriodOption[] = [];

  // 1. Current month
  const curMStr = String(currentMonth + 1).padStart(2, '0');
  const curId = `${currentYear}-${curMStr}`;
  options.push({
    id: curId,
    label: `${monthsFull[currentMonth]} ${currentYear} (En cours)`,
    shortLabel: `${monthsFull[currentMonth]} ${currentYear}`,
    badge: 'Mois en cours',
    type: 'month',
  });

  // 2. Previous months
  for (let offset = 1; offset <= 5; offset++) {
    const prevDate = new Date(currentYear, currentMonth - offset, 1);
    const pYear = prevDate.getFullYear();
    const pMonth = prevDate.getMonth();
    const pMStr = String(pMonth + 1).padStart(2, '0');
    const pId = `${pYear}-${pMStr}`;
    options.push({
      id: pId,
      label: `${monthsFull[pMonth]} ${pYear}`,
      shortLabel: `${monthsFull[pMonth]} ${pYear}`,
      badge: offset === 1 ? 'Mois dernier' : undefined,
      type: 'month',
    });
  }

  // 3. Current Quarter
  const qNum = Math.floor(currentMonth / 3) + 1;
  const qId = `${currentYear}-Q${qNum}`;
  const qLabels: Record<number, string> = {
    1: '1er Trimestre (Jan-Mar)',
    2: '2e Trimestre (Avr-Juin)',
    3: '3e Trimestre (Juil-Sept)',
    4: '4e Trimestre (Oct-Déc)',
  };
  options.push({
    id: qId,
    label: `${qLabels[qNum]} ${currentYear}`,
    shortLabel: `${qNum}e Trimestre ${currentYear}`,
    type: 'quarter',
  });

  // 4. Whole year
  options.push({
    id: 'ALL',
    label: `Année ${currentYear} (Toutes les factures)`,
    shortLabel: `Année ${currentYear} complète`,
    type: 'year',
  });

  return options;
}

export const PERIOD_OPTIONS: PeriodOption[] = getDynamicPeriodOptions();

const initialNotifications: AppNotification[] = [];

export interface UserProfile {
  id?: string;
  companyId?: string;
  name: string;
  firstName?: string;
  lastName?: string;
  email: string;
  companyEmail?: string;
  phone?: string;
  authMethod?: 'email' | 'phone';
  role: string;
  teamRole?: TeamRole;
  isCompanyOwner?: boolean;
  organization: string;
  avatar: string;
  country?: string;
  defaultVatRate?: number;
  emailVerified?: boolean;
  plan?: SubscriptionPlan;
  subscriptionStatus?: string;
  subscriptionExpiresAt?: string;
  subscriptionUpdatedAt?: string;
  ifu?: string;
  rccm?: string;
  address?: string;
  invoicePrefix?: string;
  paymentTerms?: number;
  signatoryName?: string;
  signatureImage?: string;
  momoNumber?: string;
}

export interface PlanConfig {
  id: SubscriptionPlan;
  name: string;
  priceFCFA: number;
  period: string;
  maxInvoices: number;
  maxUsers: number;
  description: string;
  features: string[];
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionPlan, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Plan Gratuit',
    priceFCFA: 0,
    period: '/ mois',
    maxInvoices: 5,
    maxUsers: 1,
    description: 'Idéal pour tester ou démarrer son activité.',
    features: [
      "Jusqu'à 5 factures / mois",
      '1 utilisateur',
      'Modèles de factures standards',
      'Calcul automatique de TVA UEMOA (18% ou 19%)',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Plan Pro',
    priceFCFA: 5000,
    period: '/ mois',
    maxInvoices: Infinity,
    maxUsers: 2,
    description: 'Pour les indépendants, consultants et binômes (2 utilisateurs max).',
    features: [
      'Factures & devis illimités',
      'Accès 2 utilisateurs (maximum 2)',
      'Relances automatiques par WhatsApp & Email',
      'Calcul automatique TVA (18% ou 19%) & retenues',
      'Export comptable Excel / PDF',
      'Personnalisation complète avec logo & signature',
    ],
  },
  business: {
    id: 'business',
    name: 'Plan Business',
    priceFCFA: 15000,
    period: '/ mois',
    maxInvoices: Infinity,
    maxUsers: 10,
    description: 'Pour les PME et entreprises en pleine croissance.',
    features: [
      'Tout le Plan Pro en illimité',
      'Multi-utilisateurs (jusqu’à 10 membres)',
      'Rôles et permissions comptables avancés',
      'Support prioritaire WhatsApp 24/7 dédié',
      'Accès API & intégration comptable',
    ],
  },
};

export const DEFAULT_USER: UserProfile = {
  id: '',
  companyId: '',
  name: 'Utilisateur',
  firstName: 'Utilisateur',
  lastName: '',
  email: '',
  phone: '',
  role: 'Administrateur / Gérant',
  organization: 'Mon Entreprise',
  avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=160&auto=format&fit=crop&q=80',
  country: 'Bénin',
  defaultVatRate: 18,
  emailVerified: false,
  plan: 'free',
};

export const KNOWN_USERS_SEED: Record<string, UserProfile> = {};

// Registre local désactivé : authentification 100 % gérée par Supabase Auth (zéro mot de passe en localStorage)
export const getUserRegistry = (): Record<string, UserProfile> => ({});

export const saveUserToRegistry = (_user: UserProfile) => {
  // No-op conservé uniquement pour compatibilité d'import ; aucun secret ni registre stocké en localStorage
};

export const findUserInRegistry = (_identifier: string): UserProfile | undefined => undefined;

function sanitizeUserForCache(user: UserProfile): UserProfile {
  const { password: _removed, ...safe } = user as UserProfile & { password?: unknown };
  return safe;
}

function persistAuthCache(isAuth: boolean, user: UserProfile | null) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      'facturo:v1:auth',
      JSON.stringify({
        isAuthenticated: isAuth,
        currentUser: user ? sanitizeUserForCache(user) : null,
      })
    );
  } catch {}
}

function isValidUuid(value?: string | null): value is string {
  return Boolean(value && value.length === 36 && value.includes('-'));
}

interface InvoiceContextType {
  invoices: Invoice[];
  clients: Client[];
  products: Product[];
  payments: PaymentRecord[];
  kpis: DashboardKPIs;
  selectedPeriod: string;
  setSelectedPeriod: (period: string) => void;
  periodLabel: string;
  periodInvoices: Invoice[];
  periodPayments: PaymentRecord[];
  periodKPIs: DashboardKPIs;
  periodOptions: PeriodOption[];
  notifications: AppNotification[];
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  dismissNotification: (id: string) => void;
  unreadNotificationCount: number;
  toast: ToastMessage | null;
  showToast: (options: Omit<ToastMessage, 'id'>) => void;
  hideToast: () => void;
  addInvoice: (invoice: Invoice) => void;
  updateInvoice: (id: string, updated: Partial<Invoice>) => void;
  deleteInvoice: (id: string) => void;
  convertQuoteToInvoice: (quoteId: string, targetStatus?: InvoiceStatus, extraFields?: Partial<Invoice>) => Invoice | null;
  addClient: (client: Omit<Client, 'id'>) => Client;
  updateClient: (id: string, updated: Partial<Client>) => void;
  deleteClient?: (id: string) => void;
  addProduct: (product: Omit<Product, 'id'>) => Product;
  updateProduct: (id: string, updated: Partial<Product>) => void;
  deleteProduct?: (id: string) => void;
  addPayment: (payment: Omit<PaymentRecord, 'id'>) => void;
  getInvoice: (id: string) => Invoice | undefined;
  currentUser: UserProfile | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  isDataLoading: boolean;
  refreshData: () => Promise<void>;
  syncSessionFromSupabase?: () => Promise<UserProfile | null>;
  pendingVerificationUser: PendingVerificationUser | null;
  login: (
    emailOrPhone?: string,
    passwordOrName?: string,
    extra?: { firstName?: string; lastName?: string; organization?: string; avatar?: string }
  ) => Promise<{ success: boolean; user?: UserProfile; error?: string; requiresEmailVerification?: boolean }>;
  register: (userData: {
    firstName: string;
    lastName: string;
    organization: string;
    email?: string;
    phone?: string;
    authMethod?: 'email' | 'phone';
    country?: string;
    password?: string;
  }) => Promise<{
    success: boolean;
    requiresEmailVerification: boolean;
    email?: string;
    phone?: string;
    token?: string;
    code?: string;
    user?: UserProfile;
    error?: string;
  }>;
  confirmEmailVerification: (tokenOrEmail: string) => boolean;
  resendVerificationEmail: (targetEmail?: string) => Promise<boolean>;
  updateUserProfile: (updates: Partial<UserProfile>) => void;
  logout: () => Promise<void>;
  userPlan: SubscriptionPlan;
  realInvoicesCount: number;
  canCreateInvoice: boolean;
  upgradePlan: (plan: SubscriptionPlan, durationDays?: number) => Promise<void>;
  isUpgradeModalOpen: boolean;
  setIsUpgradeModalOpen: (open: boolean) => void;
  openUpgradeModal: (defaultPlan?: SubscriptionPlan) => void;
  upgradeModalDefaultPlan: SubscriptionPlan;
  userCountry: string;
  defaultVatRate: number;
  availableVatRates: VatRateOption[];
  setUserCountry: (country: string) => void;
  memberRole: TeamRole;
  permissions: TeamPermissions;
}

const initialProducts: Product[] = [];

const initialPayments: PaymentRecord[] = [];


const isFictitiousId = (id?: string) => {
  if (!id) return true;
  if (/^(inv|dev|cli|prod|pay|notif)-00\d$/.test(id)) return true;
  if (id.startsWith('a0000000') || id.startsWith('b0000000') || id.startsWith('e0000000')) return true;
  if (id === '54e9c159-da2e-4eae-ba06-24a7b85a0486') return true;
  return false;
};

const InvoiceContext = createContext<InvoiceContextType | undefined>(undefined);

export const InvoiceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Initialisation uniforme SSR & Client pour éliminer tout décalage d'hydratation (Hydration Mismatch)
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  // 2. Initialisation des listes (peuplées immédiatement dans useEffect via le cache local et Supabase)
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);

  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => getCurrentMonthPeriodId());
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [isDataLoading, setIsDataLoading] = useState<boolean>(true);
  const [pendingVerificationUser, setPendingVerificationUser] = useState<PendingVerificationUser | null>(null);

  /**
   * Construit un UserProfile propre et sans secret à partir d'une session Supabase Auth vérifiée
   */
  const hydrateSupabaseUser = useCallback(async (sbUser: any): Promise<UserProfile | null> => {
    if (!sbUser) return null;
    const meta = (sbUser.user_metadata || {}) as Record<string, any>;
    const sbEmail: string = sbUser.email || '';
    const isPhoneAuth = meta.authMethod === 'phone' || sbEmail.endsWith('@phone.omegafacture.site');
    const isVerified = Boolean(sbUser.confirmed_at || sbUser.email_confirmed_at || isPhoneAuth);
    if (!isVerified) return null;

    const contactEmail = typeof meta.contact_email === 'string' ? meta.contact_email.trim() : '';
    const loginEmail = isPhoneAuth ? contactEmail : sbEmail;
    const phone = meta.phone || undefined;
    const fullName =
      `${meta.firstName || ''} ${meta.lastName || ''}`.trim() ||
      meta.organization ||
      (isPhoneAuth ? phone : sbEmail.split('@')[0]) ||
      'Utilisateur';

    const access = await fetchMyCompanyAccess();
    const userCountry = access?.companyMeta?.country || meta.country || 'Bénin';
    const userVat =
      access?.companyMeta?.defaultVat !== undefined
        ? access.companyMeta.defaultVat
        : meta.defaultVatRate !== undefined
        ? meta.defaultVatRate
        : getCountryStandardVatRate(userCountry);

    const companyId =
      access?.found && isValidUuid(access.companyId)
        ? access.companyId
        : await getOrCreateUserCompany(
            sbUser.id,
            meta.organization,
            contactEmail || sbEmail,
            userCountry,
            userVat
          );

    const resolvedRole: TeamRole = access?.role ? normalizeTeamRole(access.role) : 'owner';

    // Conserver uniquement les préférences visuelles locales (avatar, signature) si le même user.id
    let cachedVisuals: Partial<UserProfile> = {};
    try {
      const savedAuth = localStorage.getItem('facturo:v1:auth');
      if (savedAuth) {
        const parsed = JSON.parse(savedAuth);
        if (parsed?.currentUser?.id === sbUser.id) {
          if (parsed.currentUser.avatar) cachedVisuals.avatar = parsed.currentUser.avatar;
          if (parsed.currentUser.signatoryName) cachedVisuals.signatoryName = parsed.currentUser.signatoryName;
          if (parsed.currentUser.signatureImage) cachedVisuals.signatureImage = parsed.currentUser.signatureImage;
        }
      }
    } catch {}

    let expiryIso: string | undefined;
    if (access?.subscriptionStatus && access.subscriptionStatus.includes('expires:')) {
      expiryIso = access.subscriptionStatus.split('expires:')[1];
    } else if (access?.subscriptionUpdatedAt && access.plan && access.plan !== 'free') {
      expiryIso = new Date(new Date(access.subscriptionUpdatedAt).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    }

    const isExpired =
      access?.subscriptionStatus === 'expired' ||
      Boolean(access?.plan && access.plan !== 'free' && expiryIso && !isNaN(new Date(expiryIso).getTime()) && new Date(expiryIso).getTime() <= Date.now());

    const serverPlan: SubscriptionPlan = isExpired ? 'free' : (access?.plan || 'free');

    return sanitizeUserForCache({
      id: sbUser.id,
      companyId: isValidUuid(companyId) ? companyId : '',
      name: fullName,
      firstName: meta.firstName || fullName,
      lastName: meta.lastName || '',
      email: loginEmail,
      companyEmail: access?.companyMeta?.email || contactEmail || (!isPhoneAuth ? sbEmail : undefined),
      phone: phone || access?.companyMeta?.phone || undefined,
      authMethod: isPhoneAuth ? 'phone' : 'email',
      organization: access?.companyName || meta.organization || 'Mon Entreprise',
      country: userCountry,
      defaultVatRate: userVat,
      role: access?.roleLabel || TEAM_ROLE_LABELS[resolvedRole],
      teamRole: resolvedRole,
      isCompanyOwner: access?.isOwner ?? (resolvedRole === 'owner'),
      plan: serverPlan,
      subscriptionStatus: isExpired ? 'expired' : (access?.subscriptionStatus || (serverPlan !== 'free' ? 'active' : 'free')),
      subscriptionExpiresAt: expiryIso,
      subscriptionUpdatedAt: access?.subscriptionUpdatedAt,
      ifu: access?.companyMeta?.ifu || undefined,
      rccm: access?.companyMeta?.rccm || undefined,
      address: access?.companyMeta?.address || undefined,
      momoNumber: access?.companyMeta?.momoNumber || undefined,
      avatar:
        cachedVisuals.avatar ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName)}&background=2563eb&color=fff&size=160&bold=true`,
      signatoryName: cachedVisuals.signatoryName,
      signatureImage: cachedVisuals.signatureImage,
      emailVerified: true,
    });
  }, []);

  /**
   * Charge les données de facturation strictement isolées pour une société donnée.
   * Le serveur (Supabase) est l'unique source de vérité (aucune ré-insertion de factures supprimées,
   * aucune auto-élévation de plan depuis localStorage).
   */
  const loadUserData = async (user: UserProfile, isSilent: boolean = false) => {
    if (!isSilent) setIsDataLoading(true);
    let companyId = user.companyId;
    if (!isValidUuid(companyId)) {
      companyId = await getOrCreateUserCompany(
        user.id,
        user.organization,
        user.companyEmail || user.email,
        user.country,
        user.defaultVatRate
      );
      if (isValidUuid(companyId)) {
        user.companyId = companyId;
        setCurrentUser((prev) => (prev ? { ...prev, companyId } : prev));
        persistAuthCache(true, { ...user, companyId });
      }
    }

    if (!isValidUuid(companyId)) {
      if (!isSilent) setIsDataLoading(false);
      return;
    }

    const cacheKey = `facturo:v1:${companyId}`;
    try {
      const savedInvoices = localStorage.getItem(`${cacheKey}:invoices`);
      if (savedInvoices) {
        const parsed = JSON.parse(savedInvoices);
        setInvoices(Array.isArray(parsed) ? parsed.filter((i: Invoice) => !isFictitiousId(i.id)) : []);
      } else {
        setInvoices([]);
      }

      const savedClients = localStorage.getItem(`${cacheKey}:clients`);
      if (savedClients) {
        const parsed = JSON.parse(savedClients);
        setClients(Array.isArray(parsed) ? parsed.filter((c: Client) => !isFictitiousId(c.id)) : []);
      } else {
        setClients([]);
      }

      const savedProducts = localStorage.getItem(`${cacheKey}:products`);
      if (savedProducts) {
        const parsed = JSON.parse(savedProducts);
        setProducts(Array.isArray(parsed) ? parsed.filter((p: Product) => !isFictitiousId(p.id)) : []);
      } else {
        setProducts([]);
      }

      const savedPayments = localStorage.getItem(`${cacheKey}:payments`);
      if (savedPayments) {
        const parsed = JSON.parse(savedPayments);
        setPayments(Array.isArray(parsed) ? parsed.filter((p: PaymentRecord) => !isFictitiousId(p.id)) : []);
      } else {
        setPayments([]);
      }
    } catch {}

    // Synchronisation depuis /api/sync (ETag + HTTP 304 = 0 octet) — Serveur = source de vérité unique
    try {
      const remote = await fetchSupabaseData(companyId, !isSilent);
      if (remote?.notModified) {
        return;
      }
      if (remote) {
        setClients(remote.clients);
        setProducts(remote.products);
        setInvoices(remote.invoices);
        setPayments(remote.payments);

        const nextPatch: Partial<UserProfile> = {};

        // Synchronisation du rôle d'équipe et des métadonnées partagées de l'entreprise
        if (remote.memberRole || remote.companyName || remote.companyMeta) {
          const nextTeamRole: TeamRole = remote.memberRole
            ? normalizeTeamRole(remote.memberRole)
            : (user.teamRole || 'owner');
          nextPatch.teamRole = nextTeamRole;
          nextPatch.role = remote.memberRoleLabel || TEAM_ROLE_LABELS[nextTeamRole];
          nextPatch.isCompanyOwner = remote.isCompanyOwner ?? (nextTeamRole === 'owner');
          nextPatch.organization = remote.companyName || remote.companyMeta?.name || user.organization;
          if (remote.companyMeta?.country) nextPatch.country = remote.companyMeta.country;
          if (remote.companyMeta?.defaultVat !== undefined) nextPatch.defaultVatRate = remote.companyMeta.defaultVat;
          if (remote.companyMeta?.ifu !== undefined) nextPatch.ifu = remote.companyMeta.ifu || undefined;
          if (remote.companyMeta?.rccm !== undefined) nextPatch.rccm = remote.companyMeta.rccm || undefined;
          if (remote.companyMeta?.address !== undefined) nextPatch.address = remote.companyMeta.address || undefined;
          if (remote.companyMeta?.momoNumber !== undefined) nextPatch.momoNumber = remote.companyMeta.momoNumber || undefined;
          if (remote.companyMeta?.email) nextPatch.companyEmail = remote.companyMeta.email;
        }

        // Synchronisation stricte de l'abonnement SaaS : le plan provient UNIQUEMENT du serveur
        const remotePlan: SubscriptionPlan = remote.subscriptionPlan || 'free';
        let expiryIso: string | undefined;
        if (remote.subscriptionStatus && remote.subscriptionStatus.includes('expires:')) {
          expiryIso = remote.subscriptionStatus.split('expires:')[1];
        } else if (remote.subscriptionUpdatedAt && remotePlan !== 'free') {
          expiryIso = new Date(new Date(remote.subscriptionUpdatedAt).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
        }

        let isExpired = false;
        if (remotePlan !== 'free' && expiryIso) {
          const expiryTime = new Date(expiryIso).getTime();
          if (!isNaN(expiryTime) && expiryTime <= Date.now()) {
            isExpired = true;
          }
        }
        if (remote.subscriptionStatus === 'expired') {
          isExpired = true;
        }

        const effectivePlan: SubscriptionPlan = isExpired ? 'free' : remotePlan;
        nextPatch.plan = effectivePlan;
        nextPatch.subscriptionStatus = isExpired ? 'expired' : (effectivePlan !== 'free' ? 'active' : 'free');
        nextPatch.subscriptionExpiresAt = expiryIso;
        if (remote.subscriptionUpdatedAt) {
          nextPatch.subscriptionUpdatedAt = remote.subscriptionUpdatedAt;
        }

        Object.assign(user, nextPatch);
        setCurrentUser((prev) => {
          const merged = prev ? sanitizeUserForCache({ ...prev, ...nextPatch }) : prev;
          if (merged) persistAuthCache(true, merged);
          return merged;
        });

        try {
          localStorage.setItem(`${cacheKey}:clients`, JSON.stringify(remote.clients));
          localStorage.setItem(`${cacheKey}:products`, JSON.stringify(remote.products));
          localStorage.setItem(`${cacheKey}:invoices`, JSON.stringify(remote.invoices));
          localStorage.setItem(`${cacheKey}:payments`, JSON.stringify(remote.payments));
        } catch {}
      }
    } catch (e) {
      console.warn('[loadUserData] Erreur de synchronisation Supabase :', e);
    } finally {
      if (!isSilent) setIsDataLoading(false);
    }
  };

  /**
   * Synchronise la session Supabase Auth active vers le contexte React (ex: après verifyOtp / confirm-email)
   */
  const syncSessionFromSupabase = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const supabase = createClient();
      const { data } = await supabase.auth.getSession();
      if (!data?.session?.user) return null;

      const userProfile = await hydrateSupabaseUser(data.session.user);
      if (!userProfile) return null;

      setCurrentUser(userProfile);
      setIsAuthenticated(true);
      setPendingVerificationUser(null);
      try {
        localStorage.removeItem('facturo:v1:is_logged_out');
        localStorage.removeItem('facturo:v1:pending_verification');
        localStorage.removeItem('facturo:v1:users_registry');
      } catch {}
      persistAuthCache(true, userProfile);
      loadUserData(userProfile).catch((err) => console.warn('[syncSessionFromSupabase loadUserData] :', err));
      return userProfile;
    } catch {
      return null;
    }
  }, [hydrateSupabaseUser]);

  // Initialisation au montage : vérification stricte via Supabase Auth (authLoading démarre à true)
  useEffect(() => {
    let active = true;

    const initAuth = async () => {
      try {
        // Purge systématique de l'ancien registre local non sécurisé
        if (typeof window !== 'undefined') {
          try {
            localStorage.removeItem('facturo:v1:users_registry');
            const rawAuth = localStorage.getItem('facturo:v1:auth');
            if (rawAuth && rawAuth.includes('"password"')) {
              const parsed = JSON.parse(rawAuth);
              if (parsed?.currentUser) {
                persistAuthCache(Boolean(parsed.isAuthenticated), parsed.currentUser);
              }
            }
          } catch {}
        }

        const isLoggedOutFlag =
          typeof window !== 'undefined' && localStorage.getItem('facturo:v1:is_logged_out') === 'true';

        if (isLoggedOutFlag) {
          if (!active) return;
          setCurrentUser(null);
          setIsAuthenticated(false);
          setInvoices([]);
          setClients([]);
          setProducts([]);
          setPayments([]);
          setIsDataLoading(false);
          return;
        }

        const savedPending =
          typeof window !== 'undefined' ? localStorage.getItem('facturo:v1:pending_verification') : null;
        if (savedPending && active) {
          try {
            setPendingVerificationUser(JSON.parse(savedPending));
          } catch {}
        }

        // Vérification obligatoire auprès de Supabase Auth (source de vérité unique, y compris sur 2e appareil)
        try {
          const supabase = createClient();
          const sessionPromise = supabase.auth.getSession();
          const timeoutPromise = new Promise<{ data: { session: null } }>((resolve) =>
            setTimeout(() => resolve({ data: { session: null } }), 5000)
          );
          const { data } = await Promise.race([sessionPromise, timeoutPromise]);

          if (data?.session?.user) {
            const userProfile = await hydrateSupabaseUser(data.session.user);
            if (userProfile && active) {
              setCurrentUser(userProfile);
              setIsAuthenticated(true);
              try {
                localStorage.removeItem('facturo:v1:is_logged_out');
                localStorage.removeItem('facturo:v1:pending_verification');
              } catch {}
              persistAuthCache(true, userProfile);
              setAuthLoading(false);
              loadUserData(userProfile).catch((err) => console.warn('[loadUserData background] :', err));
              return;
            }
          }
        } catch (e) {
          console.warn('[initAuth] Supabase getSession error :', e);
        }

        // Aucune session Supabase valide : nettoyer le cache local et rester déconnecté
        if (!active) return;
        persistAuthCache(false, null);
        setCurrentUser(null);
        setIsAuthenticated(false);
        setInvoices([]);
        setClients([]);
        setProducts([]);
        setPayments([]);
        setIsDataLoading(false);
      } catch (e) {
        console.warn('[initAuth] Erreur :', e);
        if (active) setIsDataLoading(false);
      } finally {
        if (active) setAuthLoading(false);
      }
    };

    initAuth();

    // Écoute des changements d'état Supabase Auth (déconnexion ou confirmation OTP/lien)
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        setCurrentUser(null);
        setIsAuthenticated(false);
        setInvoices([]);
        setClients([]);
        setProducts([]);
        setPayments([]);
        persistAuthCache(false, null);
      } else if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user) {
        const loggedOut = typeof window !== 'undefined' && localStorage.getItem('facturo:v1:is_logged_out') === 'true';
        if (loggedOut) return;
        hydrateSupabaseUser(session.user)
          .then((profile) => {
            if (!active || !profile) return;
            setCurrentUser((prev) => {
              if (prev?.id === profile.id && prev?.companyId === profile.companyId) return prev;
              persistAuthCache(true, profile);
              loadUserData(profile).catch(() => {});
              return profile;
            });
            setIsAuthenticated(true);
          })
          .catch(() => {});
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [hydrateSupabaseUser]);

  // Synchronisation inter-onglets : si un onglet se déconnecte, tous les onglets se déconnectent instantanément
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'facturo:v1:is_logged_out' && e.newValue === 'true') {
        setCurrentUser(null);
        setIsAuthenticated(false);
        setInvoices([]);
        setClients([]);
        setProducts([]);
        setPayments([]);
        if (!window.location.pathname.startsWith('/login')) {
          window.location.replace('/login');
        }
      } else if (e.key === 'facturo:v1:auth') {
        try {
          const parsed = e.newValue ? JSON.parse(e.newValue) : null;
          if (parsed && parsed.isAuthenticated === false) {
            setCurrentUser(null);
            setIsAuthenticated(false);
            setInvoices([]);
            setClients([]);
            setProducts([]);
            setPayments([]);
            if (!window.location.pathname.startsWith('/login')) {
              window.location.replace('/login');
            }
          }
        } catch (err) {}
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Synchronisation automatique anti-fuite (HTTP 304 Not Modified = 0 octet, pause stricte si onglet caché)
  useEffect(() => {
    if (!currentUser) return;

    let syncInProgress = false;
    let lastSyncAt = 0;
    const silentSync = async () => {
      if (syncInProgress) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastSyncAt < 15000) return;
      lastSyncAt = now;
      syncInProgress = true;
      try {
        await loadUserData(currentUser, true);
      } catch (e) {
      } finally {
        syncInProgress = false;
      }
    };

    // 1. Déverrouillage ou retour sur l'onglet/l'application (smartphone ou desktop)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        silentSync();
      }
    };

    // 2. Focus sur la fenêtre
    const handleFocus = () => {
      silentSync();
    };

    // 3. Heartbeat anti-fuite toutes les 60 secondes (HTTP 304 = 0 octet si rien n'a changé)
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        silentSync();
      }
    }, 60000);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
    };
  }, [currentUser?.id, currentUser?.companyId]);

  // Sauvegarde des modifications dans le cache spécifique à l'utilisateur
  const saveInvoices = (newInvoices: Invoice[]) => {
    setInvoices(newInvoices);
    invalidateSyncEtag(currentUser?.companyId);
    const key = currentUser?.companyId ? `facturo:v1:${currentUser.companyId}:invoices` : 'facturo:v1:invoices';
    try {
      localStorage.setItem(key, JSON.stringify(newInvoices));
    } catch (e) {}
  };

  const saveClients = (newClients: Client[]) => {
    setClients(newClients);
    invalidateSyncEtag(currentUser?.companyId);
    const key = currentUser?.companyId ? `facturo:v1:${currentUser.companyId}:clients` : 'facturo:v1:clients';
    try {
      localStorage.setItem(key, JSON.stringify(newClients));
    } catch (e) {}
  };

  const saveProducts = (newProducts: Product[]) => {
    setProducts(newProducts);
    invalidateSyncEtag(currentUser?.companyId);
    const key = currentUser?.companyId ? `facturo:v1:${currentUser.companyId}:products` : 'facturo:v1:products';
    try {
      localStorage.setItem(key, JSON.stringify(newProducts));
    } catch (e) {}
  };

  const savePayments = (newPayments: PaymentRecord[]) => {
    setPayments(newPayments);
    invalidateSyncEtag(currentUser?.companyId);
    const key = currentUser?.companyId ? `facturo:v1:${currentUser.companyId}:payments` : 'facturo:v1:payments';
    try {
      localStorage.setItem(key, JSON.stringify(newPayments));
    } catch (e) {}
  };

  /**
   * Connexion sécurisée 100 % Supabase Auth (EMAIL ou NUMÉRO DE TÉLÉPHONE).
   * Aucune validation locale sur localStorage : le serveur Supabase Auth est seul juge.
   */
  const login = async (
    emailOrPhone?: string,
    passwordOrName?: string
  ): Promise<{ success: boolean; user?: UserProfile; error?: string; requiresEmailVerification?: boolean }> => {
    const rawInput = (emailOrPhone || '').trim();
    const password = (passwordOrName || '').trim();

    if (!rawInput) {
      return { success: false, error: 'Veuillez renseigner votre email ou votre numéro de téléphone.' };
    }
    if (!password) {
      return { success: false, error: 'Veuillez renseigner votre mot de passe.' };
    }

    const isPhone = isPhoneIdentifier(rawInput);
    const cleanEmail = rawInput.toLowerCase();

    try {
      const supabase = createClient();
      const candidateEmails: string[] = isPhone
        ? Array.from(
            new Set([
              getPhoneAuthEmail(normalizePhone(rawInput)),
              getPhoneAuthEmail(rawInput),
            ])
          )
        : [cleanEmail];

      let authData: any = null;
      let sbError: any = null;

      for (const authEmail of candidateEmails) {
        const res = await supabase.auth.signInWithPassword({
          email: authEmail,
          password,
        });
        if (!res.error && res.data?.user) {
          authData = res.data;
          sbError = null;
          break;
        }
        sbError = res.error;
        if (sbError?.message?.toLowerCase().includes('email not confirmed')) {
          break;
        }
      }

      if (!sbError && authData?.user) {
        const sbUser = authData.user;
        const isVerified = Boolean(
          sbUser.confirmed_at ||
          sbUser.email_confirmed_at ||
          isPhone
        );

        if (!isVerified) {
          await supabase.auth.signOut().catch(() => {});
          return {
            success: false,
            error: "Votre adresse email n'a pas encore été confirmée. Veuillez vérifier votre boîte mail et valider le code ou le lien reçu.",
            requiresEmailVerification: true,
          };
        }

        const profile = await hydrateSupabaseUser(sbUser);
        if (!profile) {
          return {
            success: false,
            error: "Impossible de charger votre profil utilisateur. Veuillez réessayer.",
          };
        }

        try {
          localStorage.removeItem('facturo:v1:is_logged_out');
          localStorage.removeItem('facturo:v1:pending_verification');
          localStorage.removeItem('facturo:v1:users_registry');
          localStorage.removeItem('facturo:v1:last_email');
          localStorage.removeItem('facturo:v1:last_registered_email');
        } catch {}

        setCurrentUser(profile);
        setIsAuthenticated(true);
        setPendingVerificationUser(null);
        persistAuthCache(true, profile);
        await loadUserData(profile);

        return { success: true, user: profile };
      }

      if (sbError && sbError.message?.toLowerCase().includes('email not confirmed')) {
        return {
          success: false,
          error: "Votre adresse email n'a pas encore été confirmée. Veuillez valider le lien ou le code reçu dans votre messagerie.",
          requiresEmailVerification: true,
        };
      }
    } catch (e) {
      console.warn('[login] Supabase auth attempt catch:', e);
      return {
        success: false,
        error: 'Erreur réseau lors de la connexion. Vérifiez votre connexion internet et réessayez.',
      };
    }

    return {
      success: false,
      error: isPhone
        ? "Aucun compte n'existe avec ce numéro de téléphone ou mot de passe incorrect."
        : "Aucun compte n'existe avec cette adresse email ou mot de passe incorrect.",
    };
  };

  const register = async (userData: {
    firstName: string;
    lastName: string;
    organization: string;
    email?: string;
    phone?: string;
    authMethod?: 'email' | 'phone';
    country?: string;
    password?: string;
  }) => {
    const firstName = userData.firstName.trim();
    const lastName = userData.lastName.trim();
    const rawPhone = (userData.phone || '').trim();
    const rawEmail = (userData.email || '').trim().toLowerCase();
    const organization = userData.organization.trim();
    const password = (userData.password || '').trim();
    const country = userData.country ? findUemoaCountry(userData.country).name : 'Bénin';
    const defaultVatRate = getCountryStandardVatRate(country);

    if (!password || password.length < 6) {
      return {
        success: false,
        requiresEmailVerification: false,
        error: 'Veuillez définir un mot de passe d’au moins 6 caractères.',
      };
    }

    const isPhoneSignup = userData.authMethod === 'phone' || (Boolean(rawPhone) && !rawEmail);
    const phone = rawPhone ? normalizePhone(rawPhone) : '';

    // Pré-enregistrer les paramètres avec le pays et son taux de TVA officiel
    try {
      const storedSettings = localStorage.getItem('facturo:v1:settings');
      const prev = storedSettings ? JSON.parse(storedSettings) : {};
      localStorage.setItem(
        'facturo:v1:settings',
        JSON.stringify({
          ...prev,
          country,
          defaultVat: defaultVatRate,
          companyName: organization,
        })
      );
      localStorage.removeItem('facturo:v1:users_registry');
      localStorage.removeItem('facturo:v1:last_registered_email');
      localStorage.removeItem('facturo:v1:last_email');
    } catch {}

    const supabase = createClient();

    // A. CAS 1 : INSCRIPTION PAR NUMÉRO DE TÉLÉPHONE
    // Toujours créer le compte Supabase sous phone_<digits>@phone.omegafacture.site
    // et sauvegarder l'email optionnel dans user_metadata.contact_email (reconnexion fiable sur 2e appareil).
    if (isPhoneSignup && phone) {
      const phoneAuthEmail = getPhoneAuthEmail(phone);

      try {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: phoneAuthEmail,
          password,
          options: {
            data: {
              firstName,
              lastName,
              phone,
              contact_email: rawEmail || undefined,
              organization,
              country,
              defaultVatRate,
              authMethod: 'phone',
            },
          },
        });

        if (signUpError) {
          const msg = signUpError.message?.toLowerCase() || '';
          return {
            success: false,
            requiresEmailVerification: false,
            error: msg.includes('already registered')
              ? 'Un compte existe déjà avec ce numéro de téléphone. Veuillez vous connecter.'
              : signUpError.message || "Erreur lors de la création du compte.",
          };
        }

        if (signUpData?.user && Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
          return {
            success: false,
            requiresEmailVerification: false,
            error: 'Un compte existe déjà avec ce numéro de téléphone. Veuillez vous connecter.',
          };
        }

        let activeUser = signUpData?.session?.user || null;
        if (!activeUser) {
          const signInRes = await supabase.auth.signInWithPassword({
            email: phoneAuthEmail,
            password,
          });
          if (!signInRes.error && signInRes.data?.user) {
            activeUser = signInRes.data.user;
          } else {
            return {
              success: false,
              requiresEmailVerification: false,
              error:
                signInRes.error?.message ||
                "Le compte a été créé mais la session n'a pas pu être ouverte. Veuillez vous connecter.",
            };
          }
        }

        const profile = await hydrateSupabaseUser(activeUser);
        if (!profile) {
          return {
            success: false,
            requiresEmailVerification: false,
            error: "Impossible d'initialiser votre profil. Veuillez vous connecter.",
          };
        }

        try {
          localStorage.removeItem('facturo:v1:is_logged_out');
          localStorage.removeItem('facturo:v1:pending_verification');
        } catch {}

        setCurrentUser(profile);
        setIsAuthenticated(true);
        setPendingVerificationUser(null);
        persistAuthCache(true, profile);
        await loadUserData(profile);

        return {
          success: true,
          requiresEmailVerification: false,
          phone,
          user: profile,
        };
      } catch (err: any) {
        console.warn('[Supabase Auth signUp phone] :', err);
        return {
          success: false,
          requiresEmailVerification: false,
          error: err?.message || "Erreur réseau lors de l'inscription par téléphone.",
        };
      }
    }

    // B. CAS 2 : INSCRIPTION PAR EMAIL (100 % Supabase Auth)
    if (!rawEmail || !rawEmail.includes('@')) {
      return {
        success: false,
        requiresEmailVerification: false,
        error: 'Veuillez renseigner une adresse email valide.',
      };
    }

    const defaultOrigin = process.env.NEXT_PUBLIC_APP_URL || 'https://omegafacture.site';
    const origin =
      typeof window !== 'undefined' && window.location.origin ? window.location.origin : defaultOrigin;
    const confirmRedirectUrl = `${origin}/auth/confirm`;

    try {
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: rawEmail,
        password,
        options: {
          data: {
            firstName,
            lastName,
            phone: phone || undefined,
            organization,
            country,
            defaultVatRate,
            authMethod: 'email',
          },
          emailRedirectTo: confirmRedirectUrl,
        },
      });

      if (signUpError) {
        const msg = signUpError.message?.toLowerCase() || '';
        return {
          success: false,
          requiresEmailVerification: false,
          error: msg.includes('already registered')
            ? 'Un compte existe déjà avec cette adresse email. Veuillez vous connecter.'
            : signUpError.message || "Erreur lors de la création du compte.",
        };
      }

      if (signUpData?.user && Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
        return {
          success: false,
          requiresEmailVerification: false,
          error: 'Un compte existe déjà avec cette adresse email. Veuillez vous connecter.',
        };
      }

      // Si Supabase a déjà ouvert une session confirmée (ex: confirmation email auto-validée)
      if (
        signUpData?.session?.user &&
        (signUpData.session.user.confirmed_at || signUpData.session.user.email_confirmed_at)
      ) {
        const profile = await hydrateSupabaseUser(signUpData.session.user);
        if (profile) {
          try {
            localStorage.removeItem('facturo:v1:is_logged_out');
            localStorage.removeItem('facturo:v1:pending_verification');
          } catch {}
          setCurrentUser(profile);
          setIsAuthenticated(true);
          setPendingVerificationUser(null);
          persistAuthCache(true, profile);
          await loadUserData(profile);
          return {
            success: true,
            requiresEmailVerification: false,
            email: rawEmail,
            user: profile,
          };
        }
      }

      // En attente de confirmation par code OTP ou lien officiel Supabase Auth
      const pending: PendingVerificationUser = {
        firstName,
        lastName,
        email: rawEmail,
        phone: phone || undefined,
        authMethod: 'email',
        organization,
        country,
        defaultVatRate,
        token: '',
        sentAt: new Date().toISOString(),
      };

      setPendingVerificationUser(pending);
      try {
        localStorage.setItem('facturo:v1:pending_verification', JSON.stringify(pending));
      } catch {}

      setCurrentUser(null);
      setIsAuthenticated(false);
      persistAuthCache(false, null);

      return {
        success: true,
        requiresEmailVerification: true,
        email: rawEmail,
      };
    } catch (err: any) {
      console.warn('[Supabase Auth signUp email] :', err);
      return {
        success: false,
        requiresEmailVerification: false,
        error: err?.message || "Erreur réseau lors de l'inscription.",
      };
    }
  };

  // Désactivé : aucune activation locale sans vérification réelle auprès de Supabase Auth
  const confirmEmailVerification = useCallback(
    (_tokenOrEmail: string): boolean => {
      return Boolean(isAuthenticated && currentUser?.emailVerified);
    },
    [isAuthenticated, currentUser?.emailVerified]
  );

  const resendVerificationEmail = useCallback(
    async (targetEmail?: string): Promise<boolean> => {
      const emailToUse = (targetEmail || pendingVerificationUser?.email || '').trim().toLowerCase();
      if (!emailToUse || !emailToUse.includes('@')) return false;

      const defaultOrigin = process.env.NEXT_PUBLIC_APP_URL || 'https://omegafacture.site';
      const origin =
        typeof window !== 'undefined' && window.location.origin ? window.location.origin : defaultOrigin;
      const confirmRedirectUrl = `${origin}/auth/confirm`;

      try {
        const supabase = createClient();
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email: emailToUse,
          options: {
            emailRedirectTo: confirmRedirectUrl,
          },
        });
        if (error) {
          console.warn('[Supabase Auth resend] Erreur :', error.message);
          return false;
        }
        if (pendingVerificationUser) {
          const updated = { ...pendingVerificationUser, sentAt: new Date().toISOString() };
          setPendingVerificationUser(updated);
          try {
            localStorage.setItem('facturo:v1:pending_verification', JSON.stringify(updated));
          } catch {}
        }
        return true;
      } catch (e) {
        console.warn('[Supabase Auth resend] Exception :', e);
        return false;
      }
    },
    [pendingVerificationUser]
  );

  const memberRole: TeamRole = React.useMemo(() => {
    return normalizeTeamRole(currentUser?.teamRole || 'owner');
  }, [currentUser?.teamRole]);

  const permissions: TeamPermissions = React.useMemo(() => {
    return getRolePermissions(memberRole);
  }, [memberRole]);

  const updateUserProfile = useCallback((updates: Partial<UserProfile>) => {
    setCurrentUser((prev) => {
      if (!prev) return null;

      // Ne jamais corrompre l'email de connexion Auth lors de la modification des paramètres entreprise
      const isCompanySettingsUpdate =
        updates.companyEmail !== undefined ||
        updates.organization !== undefined ||
        updates.ifu !== undefined ||
        updates.rccm !== undefined ||
        updates.address !== undefined ||
        updates.momoNumber !== undefined;

      const nextCompanyEmail =
        updates.companyEmail !== undefined
          ? updates.companyEmail
          : isCompanySettingsUpdate && updates.email !== undefined
          ? updates.email
          : prev.companyEmail;

      const safeUpdates: Partial<UserProfile> = { ...updates };
      if (isCompanySettingsUpdate && prev.email) {
        // Préserver strictement l'email d'authentification Supabase
        delete safeUpdates.email;
      }
      if (nextCompanyEmail !== undefined) {
        safeUpdates.companyEmail = nextCompanyEmail;
      }

      const updated = sanitizeUserForCache({ ...prev, ...safeUpdates });
      persistAuthCache(true, updated);

      if (
        isValidUuid(updated.companyId) &&
        getRolePermissions(normalizeTeamRole(updated.teamRole || 'owner')).canEditSettings
      ) {
        invalidateSyncEtag(updated.companyId);
        const companyPayload: Record<string, any> = { ...updates };
        if (updates.companyEmail !== undefined) {
          companyPayload.email = updates.companyEmail;
        }
        supabaseUpdateCompanyProfile(updated.companyId, companyPayload).catch(() => {});
      }
      return updated;
    });
  }, []);

  const logout = async () => {
    // 1. IMMÉDIAT & SYNCHRONE : marquer comme déconnecté et purger tout registre local
    try {
      localStorage.setItem('facturo:v1:is_logged_out', 'true');
      persistAuthCache(false, null);
      localStorage.removeItem('facturo:v1:users_registry');
      localStorage.removeItem('facturo:v1:last_email');
      localStorage.removeItem('facturo:v1:last_registered_email');
      localStorage.removeItem('facturo:v1:pending_verification');
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('omega:pending_plan');
        } catch {}
        // Supprimer toutes les clés de session Supabase stockées en localStorage
        Object.keys(localStorage).forEach((key) => {
          if (key.startsWith('sb-') || key.includes('-auth-token') || key.includes('supabase') || key.includes('last_email')) {
            localStorage.removeItem(key);
          }
        });
        // Supprimer tous les cookies de session Supabase (sb-*)
        document.cookie.split(';').forEach((cookie) => {
          const eqPos = cookie.indexOf('=');
          const name = eqPos > -1 ? cookie.substring(0, eqPos).trim() : cookie.trim();
          if (name.startsWith('sb-') || name.includes('auth-token') || name.includes('supabase')) {
            document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; SameSite=Lax`;
            if (window.location.hostname) {
              document.cookie = `${name}=; path=/; domain=${window.location.hostname}; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; SameSite=Lax`;
            }
          }
        });
      }
    } catch {}

    // 2. Réinitialiser les états React en mémoire
    setCurrentUser(null);
    setIsAuthenticated(false);
    setInvoices([]);
    setClients([]);
    setProducts([]);
    setPayments([]);
    setNotifications([]);

    // 3. Déconnexion Supabase client (global scope) avec timeout strict
    try {
      const supabase = createClient();
      await Promise.race([
        supabase.auth.signOut({ scope: 'global' }),
        new Promise((resolve) => setTimeout(resolve, 800)),
      ]).catch(() => {});
    } catch (e) {}

    // 4. Déconnexion serveur via route API (purge des cookies de session HTTP)
    try {
      await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    } catch (e) {}
  };

  const saveNotifications = (newNotifs: AppNotification[]) => {
    setNotifications(newNotifs);
    try {
      localStorage.setItem('facturo:v1:notifications', JSON.stringify(newNotifs));
    } catch (e) {}
  };

  const markNotificationAsRead = (id: string) => {
    const updated = notifications.map((n) => (n.id === id ? { ...n, unread: false } : n));
    saveNotifications(updated);
  };

  const markAllNotificationsAsRead = () => {
    const updated = notifications.map((n) => ({ ...n, unread: false }));
    saveNotifications(updated);
  };

  const dismissNotification = (id: string) => {
    const updated = notifications.filter((n) => n.id !== id);
    saveNotifications(updated);
    try {
      const raw = localStorage.getItem('facturo:v1:dismissed_notifs');
      const list: string[] = raw ? JSON.parse(raw) : [];
      if (!list.includes(id)) {
        list.push(id);
        localStorage.setItem('facturo:v1:dismissed_notifs', JSON.stringify(list));
      }
    } catch (e) {}
  };

  // Surveillance intelligente des échéances : Génération automatique des notifications J-1, J et J+1
  useEffect(() => {
    if (!invoices || invoices.length === 0) return;

    let dismissedIds: string[] = [];
    try {
      const raw = localStorage.getItem('facturo:v1:dismissed_notifs');
      if (raw) dismissedIds = JSON.parse(raw);
    } catch (e) {}

    const generatedNotifs: AppNotification[] = [];

    invoices.forEach((inv) => {
      // Uniquement les factures réelles non soldées et non brouillons
      const isQuote = inv.documentKind === 'quote' || inv.number.startsWith('DEV-');
      if (isQuote || inv.status === 'paid' || inv.status === 'draft') return;

      const remaining = Math.max(0, inv.total - (inv.amountPaid || 0));
      if (remaining <= 0 || !inv.dueDate) return;

      const diff = getDueDateDiffDays(inv.dueDate);

      if (diff === 1) {
        // J-1 : Veille de l'échéance (Rappel préventif)
        const notifId = `notif-j-minus-1-${inv.id}`;
        if (!dismissedIds.includes(notifId)) {
          generatedNotifs.push({
            id: notifId,
            type: 'due_soon',
            title: `⏰ Échéance demain : ${inv.number}`,
            desc: `La facture ${inv.number} pour ${inv.client.name} (${formatFCFA(remaining)}) arrive à échéance demain (${formatDateFR(inv.dueDate)}). Envoyez un rappel préventif.`,
            time: 'Échéance demain (J-1)',
            unread: true,
            invoiceId: inv.id,
            invoiceNumber: inv.number,
            clientName: inv.client.name,
            clientPhone: inv.client.phone,
            clientCompany: inv.client.company,
            amount: inv.total,
            remainingAmount: remaining,
            dueDate: formatDateFR(inv.dueDate),
          });
        }
      } else if (diff === 0) {
        // Jour J : Échéance aujourd'hui
        const notifId = `notif-day-j-${inv.id}`;
        if (!dismissedIds.includes(notifId)) {
          generatedNotifs.push({
            id: notifId,
            type: 'due_today',
            title: `⚠️ Échéance aujourd'hui : ${inv.number}`,
            desc: `La facture ${inv.number} pour ${inv.client.name} (${formatFCFA(remaining)}) est exigible aujourd'hui (${formatDateFR(inv.dueDate)}).`,
            time: "Aujourd'hui (Jour J)",
            unread: true,
            invoiceId: inv.id,
            invoiceNumber: inv.number,
            clientName: inv.client.name,
            clientPhone: inv.client.phone,
            clientCompany: inv.client.company,
            amount: inv.total,
            remainingAmount: remaining,
            dueDate: formatDateFR(inv.dueDate),
          });
        }
      } else if (diff < 0) {
        // J+1 et au-delà : Échéance dépassée (Retard)
        const days = Math.abs(diff);
        const notifId = `notif-overdue-${inv.id}`;
        if (!dismissedIds.includes(notifId)) {
          generatedNotifs.push({
            id: notifId,
            type: 'overdue',
            title: `🔴 Facture en retard : ${inv.number}`,
            desc: `La facture ${inv.number} pour ${inv.client.name} (${formatFCFA(remaining)}) est échue depuis le ${formatDateFR(inv.dueDate)} (+${days}j de retard). Relance recommandée.`,
            time: `+${days}j de retard`,
            unread: true,
            invoiceId: inv.id,
            invoiceNumber: inv.number,
            clientName: inv.client.name,
            clientPhone: inv.client.phone,
            clientCompany: inv.client.company,
            amount: inv.total,
            remainingAmount: remaining,
            dueDate: formatDateFR(inv.dueDate),
          });
        }
      }
    });

    if (generatedNotifs.length > 0) {
      setNotifications((prev) => {
        const existingIds = new Set(prev.map((n) => n.id));
        const newOnes = generatedNotifs.filter((n) => !existingIds.has(n.id));
        if (newOnes.length === 0) return prev;
        const merged = [...newOnes, ...prev];
        try {
          localStorage.setItem('facturo:v1:notifications', JSON.stringify(merged));
        } catch (e) {}
        return merged;
      });
    }
  }, [invoices]);

  // Surveillance proactive de la fin de l'abonnement SaaS (J-2, J-1, Jour J et Expiration)
  useEffect(() => {
    if (!currentUser) return;
    const plan = currentUser.plan || 'free';
    if (plan === 'free') return;

    let dismissedIds: string[] = [];
    try {
      const raw = localStorage.getItem('facturo:v1:dismissed_notifs');
      if (raw) dismissedIds = JSON.parse(raw);
    } catch (e) {}

    const expiryIso = currentUser.subscriptionExpiresAt;
    if (!expiryIso) return;

    const expiryTime = new Date(expiryIso).getTime();
    if (isNaN(expiryTime)) return;

    const now = Date.now();
    const diffMs = expiryTime - now;
    const daysRemaining = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
    const planName = SUBSCRIPTION_PLANS[plan]?.name || 'Plan Payant';

    // 1. Si expiré (diffMs <= 0) : bascule automatique immédiate sur le Plan Gratuit
    if (diffMs <= 0) {
      console.warn(`[Surveillance Abonnement] Expiration constatée pour ${currentUser.name} (${plan}). Bascule sur Plan Gratuit.`);
      const notifId = `notif-sub-expired-${expiryIso.slice(0, 10)}`;
      if (!dismissedIds.includes(notifId)) {
        const expiredNotif: AppNotification = {
          id: notifId,
          type: 'subscription_expired',
          title: `🔴 Votre ${planName} est arrivé à son terme`,
          desc: `Votre abonnement a expiré le ${formatDateFR(expiryIso)}. Votre compte est automatiquement repassé sur le Plan Gratuit (limité à 5 factures/mois). Réactivez votre formule pour continuer en illimité.`,
          time: 'Abonnement expiré',
          unread: true,
          planName,
          daysRemaining: 0,
        };
        setNotifications((prev) => {
          if (prev.some((n) => n.id === notifId)) return prev;
          const updated = [expiredNotif, ...prev];
          try {
            localStorage.setItem('facturo:v1:notifications', JSON.stringify(updated));
          } catch (e) {}
          return updated;
        });
      }
      setCurrentUser((prev) => {
        if (!prev || prev.plan === 'free') return prev;
        const downgraded = sanitizeUserForCache({ ...prev, plan: 'free', subscriptionStatus: 'expired' });
        persistAuthCache(true, downgraded);
        return downgraded;
      });
      return;
    }

    // 2. Alertes préventives J-2, J-1 et Jour J
    if (daysRemaining >= 0 && daysRemaining <= 2) {
      const notifId = `notif-sub-j${daysRemaining}-${expiryIso.slice(0, 10)}`;
      if (!dismissedIds.includes(notifId)) {
        let title = '';
        let desc = '';
        let timeLabel = '';

        if (daysRemaining === 2) {
          title = `⏰ Rappel : Votre ${planName} expire dans 2 jours`;
          desc = `Votre abonnement sera valide jusqu'au ${formatDateFR(expiryIso)}. Prolongez votre formule dès maintenant pour conserver vos factures illimitées et relances.`;
          timeLabel = 'Échéance forfait J-2';
        } else if (daysRemaining === 1) {
          title = `⚠️ Vigilance : Votre ${planName} expire demain !`;
          desc = `Votre abonnement se termine demain (${formatDateFR(expiryIso)}). Sans réabonnement, vos fonctionnalités illimitées seront suspendues.`;
          timeLabel = 'Échéance forfait J-1 (Demain)';
        } else {
          title = `🔴 Dernier jour : Votre ${planName} expire aujourd'hui !`;
          desc = `Votre abonnement prend fin aujourd'hui (${formatDateFR(expiryIso)}). Renouvelez avant ce soir pour éviter la bascule sur le Plan Gratuit.`;
          timeLabel = "Aujourd'hui (Fin de forfait)";
        }

        const alertNotif: AppNotification = {
          id: notifId,
          type: 'subscription_expiring',
          title,
          desc,
          time: timeLabel,
          unread: true,
          planName,
          daysRemaining,
        };

        setNotifications((prev) => {
          if (prev.some((n) => n.id === notifId)) return prev;
          const updated = [alertNotif, ...prev];
          try {
            localStorage.setItem('facturo:v1:notifications', JSON.stringify(updated));
          } catch (e) {}
          return updated;
        });

        // Envoi de l'alerte email avec verrouillage anti-doublon quotidien
        const emailLockKey = `sub_alert_${currentUser.companyId || currentUser.id}_d${daysRemaining}_${expiryIso.slice(0, 10)}`;
        try {
          if (!localStorage.getItem(emailLockKey) && currentUser.email && currentUser.email.includes('@')) {
            localStorage.setItem(emailLockKey, 'sent');
            fetch('/api/subscription/send-alert', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                email: currentUser.email,
                name: currentUser.name || currentUser.firstName,
                planName,
                daysRemaining,
                expiresAtFormatted: formatDateFR(expiryIso),
                companyId: currentUser.companyId,
              }),
            }).catch((err) => console.warn('[Subscription email alert API call failed] :', err));
          }
        } catch (e) {}
      }
    }
  }, [currentUser?.plan, currentUser?.subscriptionExpiresAt]);

  const unreadNotificationCount = notifications.filter((n) => n.unread).length;

  // Toast notifications temporaires (émissions, sauvegardes, validations)
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((options: Omit<ToastMessage, 'id'>) => {
    setToast({
      id: `toast-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      ...options,
    });
  }, []);

  const hideToast = useCallback(() => {
    setToast(null);
  }, []);

  // Subscription Plan & Gating
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState<boolean>(false);
  const [upgradeModalDefaultPlan, setUpgradeModalDefaultPlan] = useState<SubscriptionPlan>('pro');

  const openUpgradeModal = useCallback((defaultPlan: SubscriptionPlan = 'pro') => {
    setUpgradeModalDefaultPlan(defaultPlan);
    setIsUpgradeModalOpen(true);
  }, []);

  // Pays de l'entreprise & Fiscalité UEMOA (19% Niger, 18% Bénin/CI/Sénégal/etc.)
  const [persistedCountry, setPersistedCountry] = useState<string>('Bénin');
  const [persistedVatRate, setPersistedVatRate] = useState<number>(18);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('facturo:v1:settings');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.country) setPersistedCountry(parsed.country);
        if (parsed.defaultVat !== undefined) setPersistedVatRate(parsed.defaultVat);
      }
    } catch (e) {}
  }, []);

  const userCountry = currentUser?.country || persistedCountry || 'Bénin';
  const defaultVatRate = currentUser?.defaultVatRate !== undefined
    ? currentUser.defaultVatRate
    : (persistedVatRate !== undefined ? persistedVatRate : getCountryStandardVatRate(userCountry));
  const availableVatRates = getCountryVatRates(userCountry);

  const setUserCountry = useCallback((countryNameOrCode: string) => {
    const c = findUemoaCountry(countryNameOrCode);
    const standardVat = c.standardVatRate;
    setPersistedCountry(c.name);
    setPersistedVatRate(standardVat);
    if (currentUser) {
      updateUserProfile({ country: c.name, defaultVatRate: standardVat });
    }
    try {
      const stored = localStorage.getItem('facturo:v1:settings');
      const prev = stored ? JSON.parse(stored) : {};
      localStorage.setItem(
        'facturo:v1:settings',
        JSON.stringify({
          ...prev,
          country: c.name,
          defaultVat: standardVat,
        })
      );
    } catch (e) {}
  }, [currentUser, updateUserProfile]);

  const userPlan: SubscriptionPlan = currentUser?.plan || 'free';

  // Quota Plan Gratuit : strictement calculé sur le mois civil en cours (YYYY-MM), hors devis
  const currentMonthPrefix = getCurrentMonthPeriodId();
  const realInvoicesCount = React.useMemo(() => {
    return invoices.filter(
      (i) =>
        (!i.documentKind || i.documentKind === 'invoice') &&
        !i.number.startsWith('DEV-') &&
        typeof i.issueDate === 'string' &&
        i.issueDate.startsWith(currentMonthPrefix)
    ).length;
  }, [invoices, currentMonthPrefix]);

  const canCreateInvoice = userPlan !== 'free' || realInvoicesCount < 5;

  // Ouverture automatique de la modale d'upgrade après inscription via /register?plan=pro|business
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isAuthenticated || !currentUser?.emailVerified) return;
    if (!window.location.pathname.startsWith('/dashboard')) return;
    if (userPlan !== 'free') {
      try {
        sessionStorage.removeItem('omega:pending_plan');
      } catch {}
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const urlPlan = params.get('upgrade');
    let storedPlan: string | null = null;
    try {
      storedPlan = sessionStorage.getItem('omega:pending_plan');
    } catch {}
    const target = urlPlan || storedPlan;
    if (target === 'pro' || target === 'business') {
      try {
        sessionStorage.removeItem('omega:pending_plan');
      } catch {}
      openUpgradeModal(target);
    }
  }, [isAuthenticated, currentUser?.emailVerified, userPlan, openUpgradeModal]);

  const refreshData = useCallback(async () => {
    if (currentUser) {
      invalidateSyncEtag(currentUser.companyId);
      await loadUserData(currentUser, false);
    }
  }, [currentUser]);

  // Le plan provient UNIQUEMENT du serveur : relire le plan validé côté serveur après paiement
  const upgradePlan = useCallback(async (_newPlan: SubscriptionPlan, _durationDays?: number) => {
    if (!currentUser) return;
    invalidateSyncEtag(currentUser.companyId);
    await refreshData();
  }, [currentUser, refreshData]);

  // Add a new invoice
  const addInvoice = (invoice: Invoice) => {
    if (!permissions.canCreateInvoices) {
      showToast({
        title: 'Action non autorisée',
        message: `Votre rôle (${TEAM_ROLE_LABELS[memberRole]}) est en lecture seule.`,
        kind: 'warning',
        duration: 4000,
      });
      return;
    }

    // Gating : Si c'est une facture réelle (hors devis) et que le quota mensuel du plan gratuit (5/mois) est atteint
    if (invoice.documentKind !== 'quote' && !invoice.number.startsWith('DEV-') && userPlan === 'free' && realInvoicesCount >= 5) {
      openUpgradeModal('pro');
      showToast({
        title: 'Limite du Plan Gratuit atteinte (5/5 factures ce mois)',
        message: 'Vous avez utilisé vos 5 factures gratuites du mois en cours. Passez au Plan Pro pour facturer en illimité.',
        kind: 'warning',
        duration: 5000,
      });
      return;
    }

    const updated = [invoice, ...invoices];
    saveInvoices(updated);

    // Si la période filtrée actuelle ne correspond pas au mois du nouveau document (ex: filtre resté sur un ancien mois),
    // basculer automatiquement sur le mois du document afin qu'il apparaisse instantanément à l'écran
    const invMonth = invoice.issueDate ? invoice.issueDate.slice(0, 7) : '';
    if (invMonth && selectedPeriod !== 'ALL' && !selectedPeriod.startsWith('range:') && !selectedPeriod.startsWith('year:') && !selectedPeriod.includes(invMonth)) {
      setSelectedPeriod(invMonth);
    }

    // Persistance asynchrone dans Supabase avec isolation par société
    supabaseAddInvoice(invoice, currentUser?.companyId).catch((err) => {
      console.warn('[InvoiceContext] Échec enregistrement facture Supabase :', err);
    });

    if (invoice.status === 'draft') {
      const newNotif: AppNotification = {
        id: `notif-draft-${Date.now()}`,
        type: 'draft',
        title: 'Nouveau brouillon enregistré',
        desc: `${invoice.number} pour ${invoice.client.name} en attente de finalisation.`,
        time: 'À l’instant',
        unread: true,
        invoiceId: invoice.id,
        invoiceNumber: invoice.number,
        clientName: invoice.client.name,
        clientCompany: invoice.client.company,
        amount: invoice.total,
      };
      saveNotifications([newNotif, ...notifications]);
    }
  };

  // Update an existing invoice (e.g. updating a draft or emitting it)
  const updateInvoice = (id: string, updatedFields: Partial<Invoice>) => {
    if (!permissions.canEditInvoices) {
      showToast({
        title: 'Action non autorisée',
        message: `Votre rôle (${TEAM_ROLE_LABELS[memberRole]}) ne permet pas de modifier cette facture.`,
        kind: 'warning',
        duration: 4000,
      });
      return;
    }
    const updated = invoices.map((inv) => (inv.id === id ? { ...inv, ...updatedFields } : inv));
    saveInvoices(updated);

    // Synchronisation Supabase (propriétaire ou collaborateur)
    supabaseUpdateInvoice(id, updatedFields, undefined, currentUser?.companyId).catch((err) => {
      console.warn("[InvoiceContext] Échec mise à jour facture Supabase :", err);
    });
  };

  // Delete an invoice or quote
  const deleteInvoice = (id: string) => {
    if (!permissions.canDeleteInvoices) {
      showToast({
        title: 'Suppression restreinte',
        message: `Seul un Administrateur ou le Gérant peut supprimer une facture (rôle actuel : ${TEAM_ROLE_LABELS[memberRole]}).`,
        kind: 'warning',
        duration: 4500,
      });
      return;
    }
    const target = invoices.find((inv) => inv.id === id);
    const updated = invoices.filter((inv) => inv.id !== id);
    saveInvoices(updated);
    const updatedNotifs = notifications.filter((n) => n.invoiceId !== id);
    saveNotifications(updatedNotifs);

    // Synchronisation Supabase (propriétaire ou collaborateur)
    supabaseDeleteInvoice(id, target?.number, currentUser?.companyId).catch((err) => {
      console.warn("[InvoiceContext] Échec suppression facture Supabase :", err);
    });
  };

  // Convert a quote to an invoice (e.g. into status 'sent') et persister immédiatement dans Supabase
  const convertQuoteToInvoice = (
    quoteId: string,
    targetStatus: InvoiceStatus = 'sent',
    extraFields?: Partial<Invoice>
  ): Invoice | null => {
    if (!permissions.canCreateInvoices || !permissions.canEditInvoices) {
      showToast({
        title: 'Action non autorisée',
        message: `Votre rôle (${TEAM_ROLE_LABELS[memberRole]}) ne permet pas de convertir un devis en facture.`,
        kind: 'warning',
        duration: 4000,
      });
      return null;
    }

    const quote = invoices.find((inv) => inv.id === quoteId);
    if (!quote) return null;

    // Gating : conversion d'un devis en facture compte pour le quota mensuel
    if (userPlan === 'free' && realInvoicesCount >= 5) {
      openUpgradeModal('pro');
      showToast({
        title: 'Limite du Plan Gratuit atteinte (5/5 factures ce mois)',
        message: 'Pour convertir ce devis en facture officielle, passez au Plan Pro.',
        kind: 'warning',
        duration: 5000,
      });
      return null;
    }

    // Determine the next sequential invoice number FAC-<YEAR>-XXXX
    const currentYear = new Date().getFullYear();
    const numbers = invoices
      .map((inv) => {
        const m = inv.number.match(/FAC-\d+-(\d+)/);
        return m ? parseInt(m[1], 10) : 0;
      })
      .filter((n) => !isNaN(n));
    const maxNum = numbers.length > 0 ? Math.max(...numbers) : 0;
    const nextInvoiceNum = `FAC-${currentYear}-${String(maxNum + 1).padStart(4, '0')}`;

    const originalQuoteNum = quote.number;
    const convertedNotes = extraFields?.notes || (quote.notes
      ? `${quote.notes} (Facturé d'après le devis ${originalQuoteNum})`
      : `Facturé d'après le devis ${originalQuoteNum}`);

    const convertedInvoice: Invoice = {
      ...quote,
      ...(extraFields || {}),
      documentKind: 'invoice',
      number: nextInvoiceNum,
      status: targetStatus,
      type: 'standard',
      notes: convertedNotes,
    };

    const updated = invoices.map((inv) => (inv.id === quoteId ? convertedInvoice : inv));
    saveInvoices(updated);

    // Synchronisation Supabase immédiate et persistante
    supabaseUpdateInvoice(
      quoteId,
      {
        ...convertedInvoice,
        number: nextInvoiceNum,
        documentKind: 'invoice',
        type: 'standard',
        status: targetStatus,
        notes: convertedNotes,
      },
      originalQuoteNum,
      currentUser?.companyId
    ).catch((err) => {
      console.warn("[InvoiceContext] Échec conversion devis en facture Supabase :", err);
    });

    return convertedInvoice;
  };

  // Add client
  const addClient = (clientData: Omit<Client, 'id'> & { id?: string }): Client => {
    if (!permissions.canManageClients) {
      showToast({
        title: 'Action non autorisée',
        message: `Votre rôle (${TEAM_ROLE_LABELS[memberRole]}) ne permet pas de créer un client.`,
        kind: 'warning',
        duration: 4000,
      });
      return { ...clientData, id: '' };
    }
    const tempId = clientData.id && clientData.id.length === 36
      ? clientData.id
      : (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `cli-${Date.now()}`);
    const newClient: Client = {
      ...clientData,
      id: tempId,
    };
    const updated = [newClient, ...clients];
    saveClients(updated);

    // Persistance dans Supabase et mise à jour avec le véritable UUID Supabase
    supabaseAddClient(newClient, currentUser?.companyId).then((persisted) => {
      if (persisted && persisted.id !== tempId) {
        setClients((prev) => prev.map((c) => (c.id === tempId ? persisted : c)));
      }
    });

    return newClient;
  };

  // Update client
  const updateClient = (id: string, updatedFields: Partial<Client>) => {
    if (!permissions.canManageClients) {
      showToast({
        title: 'Action non autorisée',
        message: `Votre rôle (${TEAM_ROLE_LABELS[memberRole]}) ne permet pas de modifier un client.`,
        kind: 'warning',
        duration: 4000,
      });
      return;
    }
    const updatedClients = clients.map((c) => (c.id === id ? { ...c, ...updatedFields } : c));
    saveClients(updatedClients);

    // Also update client snapshot on any existing invoice for that client
    const updatedInvoices = invoices.map((inv) =>
      inv.clientId === id
        ? {
            ...inv,
            client: { ...inv.client, ...updatedFields },
          }
        : inv
    );
    saveInvoices(updatedInvoices);

    // Synchronisation Supabase
    supabaseUpdateClient(id, updatedFields, currentUser?.companyId).catch((err) => {
      console.warn("[InvoiceContext] Échec mise à jour client Supabase :", err);
    });
  };

  const deleteClient = (id: string) => {
    if (!permissions.canDeleteClients) {
      showToast({
        title: 'Suppression restreinte',
        message: `Seul un Administrateur ou le Gérant peut supprimer un client.`,
        kind: 'warning',
        duration: 4000,
      });
      return;
    }
    const updated = clients.filter((c) => c.id !== id);
    saveClients(updated);
    supabaseDeleteClient(id, currentUser?.companyId).catch((err) => {
      console.warn("[InvoiceContext] Échec suppression client Supabase :", err);
    });
  };

  // Add product
  const addProduct = (prodData: Omit<Product, 'id'> & { id?: string }): Product => {
    if (!permissions.canManageProducts) {
      showToast({
        title: 'Action non autorisée',
        message: `Votre rôle (${TEAM_ROLE_LABELS[memberRole]}) ne permet pas d'ajouter un produit au catalogue.`,
        kind: 'warning',
        duration: 4000,
      });
      return { ...prodData, id: '' };
    }
    const tempId = prodData.id && prodData.id.length === 36
      ? prodData.id
      : (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `prod-${Date.now()}`);
    const newProd: Product = {
      ...prodData,
      id: tempId,
    };
    const updated = [newProd, ...products];
    saveProducts(updated);

    // Persistance dans Supabase
    supabaseAddProduct(newProd, currentUser?.companyId).then((persisted) => {
      if (persisted && persisted.id !== tempId) {
        setProducts((prev) => prev.map((p) => (p.id === tempId ? persisted : p)));
      }
    });

    return newProd;
  };

  // Update product
  const updateProduct = (id: string, updatedFields: Partial<Product>) => {
    if (!permissions.canManageProducts) {
      showToast({
        title: 'Action non autorisée',
        message: `Votre rôle (${TEAM_ROLE_LABELS[memberRole]}) ne permet pas de modifier un produit du catalogue.`,
        kind: 'warning',
        duration: 4000,
      });
      return;
    }
    const updated = products.map((p) => (p.id === id ? { ...p, ...updatedFields } : p));
    saveProducts(updated);
    supabaseUpdateProduct(id, updatedFields, currentUser?.companyId).catch((err) => {
      console.warn('[InvoiceContext] Échec mise à jour produit Supabase :', err);
    });
  };

  const deleteProduct = (id: string) => {
    if (!permissions.canManageProducts) {
      showToast({
        title: 'Action non autorisée',
        message: 'Votre rôle ne permet pas de supprimer un produit du catalogue.',
        kind: 'warning',
        duration: 4000,
      });
      return;
    }
    const updated = products.filter((p) => p.id !== id);
    saveProducts(updated);
    supabaseDeleteProduct(id, currentUser?.companyId).catch((err) => {
      console.warn('[InvoiceContext] Échec suppression produit Supabase :', err);
    });
  };

  // Add payment
  const addPayment = (payData: Omit<PaymentRecord, 'id'> & { id?: string }) => {
    if (!permissions.canRecordPayments) {
      showToast({
        title: 'Action réservée à la comptabilité',
        message: `Votre rôle (${TEAM_ROLE_LABELS[memberRole]}) ne permet pas d’enregistrer des encaissements.`,
        kind: 'warning',
        duration: 4500,
      });
      return;
    }
    const newId = payData.id && payData.id.length === 36
      ? payData.id
      : (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `pay-${Date.now()}`);
    const newPay: PaymentRecord = {
      ...payData,
      id: newId,
    };
    const updatedPayments = [newPay, ...payments];
    savePayments(updatedPayments);

    // Persistance dans Supabase
    supabaseAddPayment(newPay, currentUser?.companyId).catch((err) => {
      console.warn('[InvoiceContext] Échec enregistrement paiement Supabase :', err);
    });

    // Update the invoice amountPaid and status
    const inv = invoices.find((i) => i.id === payData.invoiceId);
    if (inv) {
      const newPaid = inv.amountPaid + payData.amount;
      const newStatus: InvoiceStatus = newPaid >= inv.total ? 'paid' : inv.status;
      updateInvoice(inv.id, {
        amountPaid: newPaid,
        status: newStatus,
      });

      // Remove or mark overdue notification for this invoice if fully paid
      if (newStatus === 'paid') {
        const filteredNotifs = notifications.map((n) =>
          n.invoiceId === inv.id ? { ...n, unread: false } : n
        );
        saveNotifications(filteredNotifs);
      }
    }
  };

  const getInvoice = (id: string) => {
    return invoices.find((inv) => inv.id === id);
  };

  // Dynamic Period label
  const periodLabel = React.useMemo(() => {
    return formatPeriodLabel(selectedPeriod);
  }, [selectedPeriod]);

  // Extended filter for Day, Month, Quarter, Semester, and Year
  const periodInvoices = React.useMemo(() => {
    if (selectedPeriod === 'ALL') return invoices;

    // Custom date range filter: 'range:YYYY-MM-DD:YYYY-MM-DD'
    if (selectedPeriod.startsWith('range:')) {
      const parts = selectedPeriod.split(':');
      if (parts.length === 3) {
        const [_, start, end] = parts;
        return invoices.filter((inv) => inv.issueDate >= start && inv.issueDate <= end);
      }
    }

    // Day filter: 'day:YYYY-MM-DD'
    if (selectedPeriod.startsWith('day:')) {
      const targetDate = selectedPeriod.replace('day:', '');
      return invoices.filter((inv) => inv.issueDate === targetDate);
    }

    // Quarter filter: 'quarter:YYYY-Q#' or 'YYYY-Q#'
    if (selectedPeriod.startsWith('quarter:') || selectedPeriod.includes('-Q')) {
      const q = selectedPeriod.replace('quarter:', '');
      const match = q.match(/^(\d{4})-Q([1-4])$/);
      if (match) {
        const [_, yr, qNum] = match;
        const qInt = parseInt(qNum, 10);
        const startM = (qInt - 1) * 3 + 1;
        const validMonths = [
          `${yr}-${String(startM).padStart(2, '0')}`,
          `${yr}-${String(startM + 1).padStart(2, '0')}`,
          `${yr}-${String(startM + 2).padStart(2, '0')}`,
        ];
        return invoices.filter((inv) => validMonths.some((m) => inv.issueDate.startsWith(m)));
      }
    }

    // Semester filter: 'semester:YYYY-S#'
    if (selectedPeriod.startsWith('semester:')) {
      const s = selectedPeriod.replace('semester:', '');
      const match = s.match(/^(\d{4})-S([1-2])$/);
      if (match) {
        const [_, yr, sNum] = match;
        const isS2 = sNum === '2';
        return invoices.filter((inv) => {
          const monthNum = parseInt(inv.issueDate.slice(5, 7), 10);
          return inv.issueDate.startsWith(yr) && (isS2 ? monthNum >= 7 && monthNum <= 12 : monthNum >= 1 && monthNum <= 6);
        });
      }
    }

    // Year filter: 'year:2026'
    if (selectedPeriod.startsWith('year:')) {
      const targetYear = selectedPeriod.replace('year:', '');
      return invoices.filter((inv) => inv.issueDate.startsWith(targetYear));
    }

    // Default: Month filter (e.g. '2026-10' or 'month:2026-10')
    const cleanMonth = selectedPeriod.replace('month:', '');
    return invoices.filter((inv) => inv.issueDate.startsWith(cleanMonth));
  }, [invoices, selectedPeriod]);

  // Extended filter for Payments by period
  const periodPayments = React.useMemo(() => {
    if (selectedPeriod === 'ALL') return payments;

    // Custom date range filter: 'range:YYYY-MM-DD:YYYY-MM-DD'
    if (selectedPeriod.startsWith('range:')) {
      const parts = selectedPeriod.split(':');
      if (parts.length === 3) {
        const [_, start, end] = parts;
        return payments.filter((p) => p.date >= start && p.date <= end);
      }
    }

    // Day filter: 'day:YYYY-MM-DD'
    if (selectedPeriod.startsWith('day:')) {
      const targetDate = selectedPeriod.replace('day:', '');
      return payments.filter((p) => p.date === targetDate);
    }

    // Quarter filter: 'quarter:YYYY-Q#' or 'YYYY-Q#'
    if (selectedPeriod.startsWith('quarter:') || selectedPeriod.includes('-Q')) {
      const q = selectedPeriod.replace('quarter:', '');
      const match = q.match(/^(\d{4})-Q([1-4])$/);
      if (match) {
        const [_, yr, qNum] = match;
        const qInt = parseInt(qNum, 10);
        const startM = (qInt - 1) * 3 + 1;
        const validMonths = [
          `${yr}-${String(startM).padStart(2, '0')}`,
          `${yr}-${String(startM + 1).padStart(2, '0')}`,
          `${yr}-${String(startM + 2).padStart(2, '0')}`,
        ];
        return payments.filter((p) => validMonths.some((m) => p.date.startsWith(m)));
      }
    }

    // Semester filter: 'semester:YYYY-S#'
    if (selectedPeriod.startsWith('semester:')) {
      const s = selectedPeriod.replace('semester:', '');
      const match = s.match(/^(\d{4})-S([1-2])$/);
      if (match) {
        const [_, yr, sNum] = match;
        const isS2 = sNum === '2';
        return payments.filter((p) => {
          const monthNum = parseInt(p.date.slice(5, 7), 10);
          return p.date.startsWith(yr) && (isS2 ? monthNum >= 7 && monthNum <= 12 : monthNum >= 1 && monthNum <= 6);
        });
      }
    }

    // Year filter: 'year:2026' or 'year:2025'
    if (selectedPeriod.startsWith('year:')) {
      const targetYear = selectedPeriod.replace('year:', '');
      return payments.filter((p) => p.date.startsWith(targetYear));
    }

    // Default: Month filter (e.g. '2026-10' or 'month:2026-10')
    const cleanMonth = selectedPeriod.replace('month:', '');
    return payments.filter((p) => p.date.startsWith(cleanMonth));
  }, [payments, selectedPeriod]);

  // Recalculate KPIs for the active period (factures réelles pour le CA, tendances réelles vs période précédente, zéro double comptage pending/overdue)
  const isRealInvoice = (i: Invoice) =>
    (!i.documentKind || i.documentKind === 'invoice') && !i.number.startsWith('DEV-');

  const isInvoiceOverdue = (i: Invoice) => {
    if (i.status === 'paid' || i.status === 'draft') return false;
    const remaining = Math.max(0, i.total - (i.amountPaid || 0));
    if (remaining <= 0) return false;
    if (i.status === 'overdue') return true;
    if (i.dueDate) {
      return getDueDateDiffDays(i.dueDate) < 0;
    }
    return false;
  };

  const calcTrendPct = (current: number, previous: number): number => {
    if (!previous || previous <= 0) return 0;
    return Math.round(((current - previous) / previous) * 1000) / 10;
  };

  const getPreviousPeriodInvoices = (allInvoices: Invoice[], periodId: string): Invoice[] => {
    const cleanMonth = periodId.replace('month:', '');
    const monthMatch = cleanMonth.match(/^(\d{4})-(\d{2})$/);
    if (monthMatch) {
      const y = parseInt(monthMatch[1], 10);
      const m = parseInt(monthMatch[2], 10) - 1;
      const prevDate = new Date(y, m - 1, 1);
      const prevPrefix = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
      return allInvoices.filter((inv) => inv.issueDate?.startsWith(prevPrefix));
    }
    if (periodId === 'ALL') {
      const prevYear = String(new Date().getFullYear() - 1);
      return allInvoices.filter((inv) => inv.issueDate?.startsWith(prevYear));
    }
    if (periodId.startsWith('year:')) {
      const yr = parseInt(periodId.replace('year:', ''), 10);
      if (!isNaN(yr)) {
        return allInvoices.filter((inv) => inv.issueDate?.startsWith(String(yr - 1)));
      }
    }
    if (periodId.startsWith('quarter:') || periodId.includes('-Q')) {
      const q = periodId.replace('quarter:', '');
      const m = q.match(/^(\d{4})-Q([1-4])$/);
      if (m) {
        let yr = parseInt(m[1], 10);
        let qNum = parseInt(m[2], 10) - 1;
        if (qNum < 1) {
          qNum = 4;
          yr -= 1;
        }
        const startM = (qNum - 1) * 3 + 1;
        const validMonths = [
          `${yr}-${String(startM).padStart(2, '0')}`,
          `${yr}-${String(startM + 1).padStart(2, '0')}`,
          `${yr}-${String(startM + 2).padStart(2, '0')}`,
        ];
        return allInvoices.filter((inv) => validMonths.some((vm) => inv.issueDate?.startsWith(vm)));
      }
    }
    if (periodId.startsWith('semester:')) {
      const s = periodId.replace('semester:', '');
      const m = s.match(/^(\d{4})-S([1-2])$/);
      if (m) {
        let yr = parseInt(m[1], 10);
        let sNum = parseInt(m[2], 10) - 1;
        if (sNum < 1) {
          sNum = 2;
          yr -= 1;
        }
        const isS2 = sNum === 2;
        return allInvoices.filter((inv) => {
          const monthNum = parseInt((inv.issueDate || '').slice(5, 7), 10);
          return (
            inv.issueDate?.startsWith(String(yr)) &&
            (isS2 ? monthNum >= 7 && monthNum <= 12 : monthNum >= 1 && monthNum <= 6)
          );
        });
      }
    }
    if (periodId.startsWith('day:')) {
      const target = periodId.replace('day:', '');
      const d = new Date(`${target}T00:00:00`);
      if (!isNaN(d.getTime())) {
        d.setDate(d.getDate() - 1);
        const prevIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return allInvoices.filter((inv) => inv.issueDate === prevIso);
      }
    }
    if (periodId.startsWith('range:')) {
      const parts = periodId.split(':');
      if (parts.length === 3) {
        const s = new Date(`${parts[1]}T00:00:00`);
        const e = new Date(`${parts[2]}T00:00:00`);
        if (!isNaN(s.getTime()) && !isNaN(e.getTime()) && e >= s) {
          const spanDays = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
          const prevEnd = new Date(s.getTime() - 86400000);
          const prevStart = new Date(prevEnd.getTime() - (spanDays - 1) * 86400000);
          const toIso = (dt: Date) =>
            `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          const ps = toIso(prevStart);
          const pe = toIso(prevEnd);
          return allInvoices.filter((inv) => inv.issueDate >= ps && inv.issueDate <= pe);
        }
      }
    }
    return [];
  };

  const periodOptions = React.useMemo(() => getDynamicPeriodOptions(), [selectedPeriod]);

  const periodKPIs: DashboardKPIs = React.useMemo(() => {
    const realInvoices = periodInvoices.filter(isRealInvoice);
    const activeInvoices = realInvoices.filter((i) => i.status !== 'draft');
    const totalInvoiced = activeInvoices.reduce((acc, i) => acc + i.total, 0);

    // Montant encaissé au tableau de bord : cumule les règlements des factures ainsi que les acomptes perçus
    const totalPaid = periodInvoices.reduce((acc, i) => acc + (i.amountPaid || 0), 0);

    // RÈGLE MÉTIER SANS DOUBLE COMPTAGE :
    // Une facture échue/en retard est comptée UNIQUEMENT dans totalOverdue (jamais aussi dans totalPending)
    const allRealInvoices = invoices.filter(isRealInvoice);
    const totalOverdue = allRealInvoices
      .filter(isInvoiceOverdue)
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    const totalPending = allRealInvoices
      .filter((i) => i.status === 'sent' && !isInvoiceOverdue(i) && i.total - (i.amountPaid || 0) > 0)
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    // Calcul réel des tendances par rapport à la période précédente (0% si période précédente = 0)
    const prevPeriodInvs = getPreviousPeriodInvoices(invoices, selectedPeriod);
    const prevRealInvoices = prevPeriodInvs.filter(isRealInvoice);
    const prevTotalInvoiced = prevRealInvoices
      .filter((i) => i.status !== 'draft')
      .reduce((acc, i) => acc + i.total, 0);
    const prevTotalPaid = prevPeriodInvs.reduce((acc, i) => acc + (i.amountPaid || 0), 0);

    const periodOverdue = realInvoices
      .filter(isInvoiceOverdue)
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);
    const periodPending = realInvoices
      .filter((i) => i.status === 'sent' && !isInvoiceOverdue(i) && i.total - (i.amountPaid || 0) > 0)
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    const prevOverdue = prevRealInvoices
      .filter(isInvoiceOverdue)
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);
    const prevPending = prevRealInvoices
      .filter((i) => i.status === 'sent' && !isInvoiceOverdue(i) && i.total - (i.amountPaid || 0) > 0)
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    return {
      totalInvoiced,
      totalPaid,
      totalPending,
      totalOverdue,
      invoicesCount: realInvoices.length,
      paidTrend: calcTrendPct(totalPaid, prevTotalPaid),
      invoicedTrend: calcTrendPct(totalInvoiced, prevTotalInvoiced),
      pendingTrend: calcTrendPct(periodPending, prevPending),
      overdueTrend: calcTrendPct(periodOverdue, prevOverdue),
    };
  }, [periodInvoices, invoices, selectedPeriod]);

  // Overall KPIs (toutes factures, zéro double comptage entre totalPending et totalOverdue)
  const kpis: DashboardKPIs = React.useMemo(() => {
    const realInvoices = invoices.filter(isRealInvoice);
    const activeInvoices = realInvoices.filter((i) => i.status !== 'draft');
    const totalInvoiced = activeInvoices.reduce((acc, i) => acc + i.total, 0);

    const totalPaid = invoices.reduce((acc, i) => acc + (i.amountPaid || 0), 0);

    const totalOverdue = realInvoices
      .filter(isInvoiceOverdue)
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    const totalPending = realInvoices
      .filter((i) => i.status === 'sent' && !isInvoiceOverdue(i) && i.total - (i.amountPaid || 0) > 0)
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    // Tendances réelles mois en cours vs mois précédent (0% si mois précédent = 0)
    const curMonthId = getCurrentMonthPeriodId();
    const curMonthInvs = invoices.filter((inv) => inv.issueDate?.startsWith(curMonthId));
    const prevMonthInvs = getPreviousPeriodInvoices(invoices, curMonthId);
    const curMonthReal = curMonthInvs.filter(isRealInvoice);
    const prevMonthReal = prevMonthInvs.filter(isRealInvoice);

    return {
      totalInvoiced,
      totalPaid,
      totalPending,
      totalOverdue,
      invoicesCount: realInvoices.length,
      paidTrend: calcTrendPct(
        curMonthInvs.reduce((acc, i) => acc + (i.amountPaid || 0), 0),
        prevMonthInvs.reduce((acc, i) => acc + (i.amountPaid || 0), 0)
      ),
      invoicedTrend: calcTrendPct(
        curMonthReal.filter((i) => i.status !== 'draft').reduce((acc, i) => acc + i.total, 0),
        prevMonthReal.filter((i) => i.status !== 'draft').reduce((acc, i) => acc + i.total, 0)
      ),
      pendingTrend: calcTrendPct(
        curMonthReal
          .filter((i) => i.status === 'sent' && !isInvoiceOverdue(i) && i.total - (i.amountPaid || 0) > 0)
          .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0),
        prevMonthReal
          .filter((i) => i.status === 'sent' && !isInvoiceOverdue(i) && i.total - (i.amountPaid || 0) > 0)
          .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0)
      ),
      overdueTrend: calcTrendPct(
        curMonthReal.filter(isInvoiceOverdue).reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0),
        prevMonthReal.filter(isInvoiceOverdue).reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0)
      ),
    };
  }, [invoices]);

  return (
    <InvoiceContext.Provider
      value={{
        invoices,
        clients,
        products,
        payments,
        kpis,
        selectedPeriod,
        setSelectedPeriod,
        periodLabel,
        periodInvoices,
        periodPayments,
        periodKPIs,
        periodOptions,
        notifications,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        dismissNotification,
        unreadNotificationCount,
        toast,
        showToast,
        hideToast,
        addInvoice,
        updateInvoice,
        deleteInvoice,
        convertQuoteToInvoice,
        addClient,
        updateClient,
        deleteClient,
        addProduct,
        updateProduct,
        deleteProduct,
        addPayment,
        getInvoice,
        currentUser,
        isAuthenticated,
        authLoading,
        isDataLoading,
        refreshData,
        syncSessionFromSupabase,
        pendingVerificationUser,
        login,
        register,
        confirmEmailVerification,
        resendVerificationEmail,
        updateUserProfile,
        logout,
        userPlan,
        realInvoicesCount,
        canCreateInvoice,
        upgradePlan,
        isUpgradeModalOpen,
        setIsUpgradeModalOpen,
        openUpgradeModal,
        upgradeModalDefaultPlan,
        userCountry,
        defaultVatRate,
        availableVatRates,
        setUserCountry,
        memberRole,
        permissions,
      }}
    >
      {children}
      <ToastNotification toast={toast} onClose={hideToast} />
    </InvoiceContext.Provider>
  );
};

export const useInvoices = () => {
  const context = useContext(InvoiceContext);
  if (!context) {
    throw new Error('useInvoices must be used within an InvoiceProvider');
  }
  return context;
};
