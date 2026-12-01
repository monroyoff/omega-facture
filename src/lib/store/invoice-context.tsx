'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Client, Invoice, InvoiceStatus, InvoiceItem, DashboardKPIs, SubscriptionPlan } from '@/lib/types';
import { mockClients, mockInvoices } from '@/lib/mock-data';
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
  supabaseUpdateCompanySubscription,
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
  password?: string;
  plan?: SubscriptionPlan;
  subscriptionStatus?: string;
  subscriptionExpiresAt?: string;
  subscriptionUpdatedAt?: string;
  ifu?: string;
  rccm?: string;
  address?: string;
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
  id: '00000000-0000-0000-0000-000000000000',
  companyId: 'c0000000-0000-0000-0000-000000000000',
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

export const getUserRegistry = (): Record<string, UserProfile> => {
  if (typeof window === 'undefined') return { ...KNOWN_USERS_SEED };
  try {
    const raw = localStorage.getItem('facturo:v1:users_registry');
    const parsed = raw ? JSON.parse(raw) : {};
    return { ...KNOWN_USERS_SEED, ...parsed };
  } catch (e) {
    return { ...KNOWN_USERS_SEED };
  }
};

export const saveUserToRegistry = (user: UserProfile) => {
  if (typeof window === 'undefined') return;
  try {
    const registry = getUserRegistry();
    if (user.email) {
      const emailKey = user.email.toLowerCase().trim();
      registry[emailKey] = { ...registry[emailKey], ...user };
    }
    if (user.phone) {
      const norm = normalizePhone(user.phone);
      const digits = cleanPhoneDigits(user.phone);
      if (norm) registry[norm] = { ...registry[norm], ...user };
      if (digits) registry[digits] = { ...registry[digits], ...user };
    }
    localStorage.setItem('facturo:v1:users_registry', JSON.stringify(registry));
  } catch (e) {}
};

/**
 * Recherche polyvalente d'un utilisateur par Email OU par Numéro de Téléphone
 */
export const findUserInRegistry = (identifier: string): UserProfile | undefined => {
  if (!identifier) return undefined;
  const registry = getUserRegistry();
  const raw = identifier.trim();
  const clean = raw.toLowerCase();

  // 1. Clé exacte dans le registre (email ou téléphone)
  if (registry[clean]) return registry[clean];
  if (registry[raw]) return registry[raw];

  // 2. Si c'est un numéro de téléphone
  if (isPhoneIdentifier(raw)) {
    const norm = normalizePhone(raw);
    const digits = cleanPhoneDigits(raw);

    if (registry[norm]) return registry[norm];
    if (registry[digits]) return registry[digits];

    // Recherche dans les objets utilisateurs
    for (const u of Object.values(registry)) {
      if (!u.phone) continue;
      const uDigits = cleanPhoneDigits(u.phone);
      const uNorm = normalizePhone(u.phone);
      if (uNorm === norm || uDigits === digits) return u;
      // Tolérance sur les 8 derniers chiffres
      if (digits.length >= 8 && uDigits.length >= 8) {
        if (digits.endsWith(uDigits.slice(-8)) || uDigits.endsWith(digits.slice(-8))) {
          return u;
        }
      }
    }
  }

  // 3. Recherche dans les objets par email
  for (const u of Object.values(registry)) {
    if (u.email && u.email.toLowerCase() === clean) return u;
  }

  return undefined;
};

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
  deleteProduct?: (id: string) => void;
  addPayment: (payment: Omit<PaymentRecord, 'id'>) => void;
  getInvoice: (id: string) => Invoice | undefined;
  currentUser: UserProfile | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  isDataLoading: boolean;
  refreshData: () => Promise<void>;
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
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [isDataLoading, setIsDataLoading] = useState<boolean>(true);
  const [pendingVerificationUser, setPendingVerificationUser] = useState<PendingVerificationUser | null>(null);

  /**
   * Charge les données de facturation strictement isolées pour une société donnée
   */
  const loadUserData = async (user: UserProfile, isSilent: boolean = false) => {
    if (!isSilent) setIsDataLoading(true);
    let companyId = user.companyId;
    if (!companyId) {
      companyId = await getOrCreateUserCompany(
        user.id,
        user.organization,
        user.email,
        user.country,
        user.defaultVatRate
      );
      user.companyId = companyId;
      saveUserToRegistry(user);
    }

    const cacheKey = `facturo:v1:${companyId}`;
    let localInvoices: Invoice[] = [];
    try {
      const savedInvoices = localStorage.getItem(`${cacheKey}:invoices`);
      if (savedInvoices) {
        const parsed = JSON.parse(savedInvoices);
        localInvoices = Array.isArray(parsed) ? parsed.filter((i: Invoice) => !isFictitiousId(i.id)) : [];
        setInvoices(localInvoices);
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
    } catch (e) {}

    // Synchronisation depuis /api/sync (ETag + HTTP 304 = 0 octet) avec Réconciliation Inviolable
    try {
      const remote = await fetchSupabaseData(companyId, !isSilent);
      if (remote?.notModified) {
        // ⚡ HTTP 304 Not Modified : données locales déjà parfaitement à jour, 0 octet transféré !
        return;
      }
      if (remote) {
        // Registre persistant des conversions inviolables
        let convertedMap: Record<string, { number: string }> = {};
        try {
          const rawConv = localStorage.getItem('facturo:v1:converted_quotes');
          if (rawConv) convertedMap = JSON.parse(rawConv);
        } catch (e) {}

        const localMap = new Map<string, Invoice>();
        for (const inv of localInvoices) {
          localMap.set(inv.id, inv);
        }

        const reconciledInvoices: Invoice[] = remote.invoices.map((remoteInv) => {
          const localInv = localMap.get(remoteInv.id);
          const wasConverted = convertedMap[remoteInv.id];

          // RÈGLE D'OR : Si le document a été converti en facture (soit en local, soit dans le registre persistant),
          // une ancienne version distante (devis DEV-) NE PEUT JAMAIS l'écraser !
          const localIsFacture = (localInv && (!localInv.documentKind || localInv.documentKind === 'invoice') && !localInv.number.startsWith('DEV-')) || Boolean(wasConverted);
          const remoteIsDevis = remoteInv.documentKind === 'quote' || remoteInv.number.startsWith('DEV-');

          if (localIsFacture && remoteIsDevis) {
            const finalNumber = wasConverted?.number || localInv?.number || remoteInv.number.replace('DEV-', 'FAC-');
            const reconciled: Invoice = {
              ...(localInv || remoteInv),
              id: remoteInv.id,
              number: finalNumber,
              documentKind: 'invoice',
              type: 'standard',
              status: localInv?.status || remoteInv.status || 'sent',
              notes: localInv?.notes || remoteInv.notes,
            };

            // Auto-heal Supabase en arrière-plan pour réparer la base distante immédiatement
            supabaseUpdateInvoice(
              remoteInv.id,
              {
                number: finalNumber,
                documentKind: 'invoice',
                type: 'standard',
                status: reconciled.status,
                notes: reconciled.notes,
              },
              remoteInv.number
            ).catch((err) => console.warn('[Auto-heal conversion error] :', err));

            return reconciled;
          }

          return remoteInv;
        });

        // Conserver les factures créées localement qui ne sont pas encore arrivées sur Supabase
        for (const localInv of localInvoices) {
          if (!reconciledInvoices.some((r) => r.id === localInv.id)) {
            reconciledInvoices.push(localInv);
            supabaseAddInvoice(localInv, companyId).catch((err) => console.warn('[Auto-heal new invoice error] :', err));
          }
        }

        setClients(remote.clients);
        setProducts(remote.products);
        setInvoices(reconciledInvoices);
        setPayments(remote.payments);

        // Synchronisation en direct du rôle d'équipe et des métadonnées partagées de l'entreprise
        if (remote.memberRole || remote.companyName || remote.companyMeta) {
          const nextTeamRole: TeamRole = remote.memberRole
            ? normalizeTeamRole(remote.memberRole)
            : (user.teamRole || 'owner');
          const nextRoleLabel = remote.memberRoleLabel || TEAM_ROLE_LABELS[nextTeamRole];
          const nextOrg = remote.companyName || remote.companyMeta?.name || user.organization;
          const metaPatch: Partial<UserProfile> = {
            teamRole: nextTeamRole,
            role: nextRoleLabel,
            isCompanyOwner: remote.isCompanyOwner ?? (nextTeamRole === 'owner'),
            organization: nextOrg,
            ...(remote.companyMeta?.country ? { country: remote.companyMeta.country } : {}),
            ...(remote.companyMeta?.defaultVat !== undefined ? { defaultVatRate: remote.companyMeta.defaultVat } : {}),
            ...(remote.companyMeta?.ifu ? { ifu: remote.companyMeta.ifu } : {}),
            ...(remote.companyMeta?.rccm ? { rccm: remote.companyMeta.rccm } : {}),
            ...(remote.companyMeta?.address ? { address: remote.companyMeta.address } : {}),
            ...(remote.companyMeta?.momoNumber ? { momoNumber: remote.companyMeta.momoNumber } : {}),
          };
          Object.assign(user, metaPatch);
          setCurrentUser((prev) => (prev ? { ...prev, ...metaPatch } : prev));
          try {
            const currentAuth = localStorage.getItem('facturo:v1:auth');
            if (currentAuth) {
              const parsed = JSON.parse(currentAuth);
              if (parsed?.currentUser) {
                parsed.currentUser = { ...parsed.currentUser, ...metaPatch };
                localStorage.setItem('facturo:v1:auth', JSON.stringify(parsed));
              }
            }
          } catch (e) {}
        }

        // Synchronisation automatique de l'abonnement SaaS de la société avec gestion stricte de la durée (30j) et expiration
        const planTier: Record<SubscriptionPlan, number> = { free: 0, pro: 1, business: 2 };
        const candidatePlan: SubscriptionPlan = remote.subscriptionPlan || user.plan || 'free';

        // Extraction de la date d'expiration
        let expiryIso: string | undefined = undefined;
        if (remote.subscriptionStatus && remote.subscriptionStatus.includes('expires:')) {
          expiryIso = remote.subscriptionStatus.split('expires:')[1];
        } else if (user.subscriptionExpiresAt) {
          expiryIso = user.subscriptionExpiresAt;
        } else if (remote.subscriptionUpdatedAt) {
          expiryIso = new Date(new Date(remote.subscriptionUpdatedAt).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
        }

        // Vérification de la validité temporelle
        let isExpired = false;
        if (candidatePlan !== 'free' && expiryIso) {
          const expiryTime = new Date(expiryIso).getTime();
          if (!isNaN(expiryTime) && expiryTime <= Date.now()) {
            isExpired = true;
          }
        }
        if (remote.subscriptionStatus === 'expired') {
          isExpired = true;
        }

        if (isExpired) {
          // L'abonnement a expiré : bascule automatique inviolable sur le Plan Gratuit
          console.log(`[InvoiceContext] Abonnement expiré pour l'entreprise ${companyId} : bascule automatique sur le Plan Gratuit.`);
          user.plan = 'free';
          user.subscriptionStatus = 'expired';
          user.subscriptionExpiresAt = expiryIso;
          setCurrentUser((prev) => (prev ? { ...prev, plan: 'free', subscriptionStatus: 'expired', subscriptionExpiresAt: expiryIso } : prev));
          saveUserToRegistry(user);
          try {
            const currentAuth = localStorage.getItem('facturo:v1:auth');
            if (currentAuth) {
              const parsed = JSON.parse(currentAuth);
              parsed.currentUser = { ...parsed.currentUser, plan: 'free', subscriptionStatus: 'expired', subscriptionExpiresAt: expiryIso };
              localStorage.setItem('facturo:v1:auth', JSON.stringify(parsed));
            }
          } catch (e) {}
          if (companyId) {
            supabaseUpdateCompanySubscription(companyId, 'free', 0).catch(() => {});
          }
        } else {
          // L'abonnement est actif
          const localTier = planTier[user.plan || 'free'] ?? 0;
          const remoteTier = planTier[remote.subscriptionPlan || 'free'] ?? 0;

          if (remote.subscriptionPlan && remoteTier >= localTier) {
            user.plan = remote.subscriptionPlan;
            user.subscriptionStatus = 'active';
            user.subscriptionExpiresAt = expiryIso;
            setCurrentUser((prev) => (prev ? { ...prev, plan: remote.subscriptionPlan, subscriptionStatus: 'active', subscriptionExpiresAt: expiryIso } : prev));
            saveUserToRegistry(user);
            try {
              const currentAuth = localStorage.getItem('facturo:v1:auth');
              if (currentAuth) {
                const parsed = JSON.parse(currentAuth);
                parsed.currentUser = { ...parsed.currentUser, plan: remote.subscriptionPlan, subscriptionStatus: 'active', subscriptionExpiresAt: expiryIso };
                localStorage.setItem('facturo:v1:auth', JSON.stringify(parsed));
              }
            } catch (e) {}
          } else if (localTier > remoteTier && companyId) {
            supabaseUpdateCompanySubscription(companyId, user.plan as SubscriptionPlan).catch(() => {});
          }
        }

        try {
          localStorage.setItem(`${cacheKey}:clients`, JSON.stringify(remote.clients));
          localStorage.setItem(`${cacheKey}:products`, JSON.stringify(remote.products));
          localStorage.setItem(`${cacheKey}:invoices`, JSON.stringify(reconciledInvoices));
          localStorage.setItem(`${cacheKey}:payments`, JSON.stringify(remote.payments));
        } catch (e) {}
      }
    } catch (e) {
      console.warn('[loadUserData] Erreur de synchronisation Supabase :', e);
    } finally {
      if (!isSilent) setIsDataLoading(false);
    }
  };

  // Initialisation au montage : vérification de session stricte
  useEffect(() => {
    const initAuth = async () => {
      try {
        const isLoggedOutFlag = typeof window !== 'undefined' && localStorage.getItem('facturo:v1:is_logged_out') === 'true';
        const isPublicPath = typeof window !== 'undefined' && (
          window.location.pathname === '/login' ||
          window.location.pathname === '/register' ||
          window.location.pathname.startsWith('/invite') ||
          window.location.pathname === '/verify-email' ||
          window.location.pathname === '/confirm-email'
        );

        if (isLoggedOutFlag) {
          setCurrentUser(null);
          setIsAuthenticated(false);
          setInvoices([]);
          setClients([]);
          setProducts([]);
          setPayments([]);
          setAuthLoading(false);
          setIsDataLoading(false);
          return;
        }

        const savedPending = typeof window !== 'undefined' ? localStorage.getItem('facturo:v1:pending_verification') : null;
        if (savedPending) {
          setPendingVerificationUser(JSON.parse(savedPending));
        }

        const savedAuth = typeof window !== 'undefined' ? localStorage.getItem('facturo:v1:auth') : null;
        if (savedAuth) {
          const parsed = JSON.parse(savedAuth);
          if (parsed && parsed.isAuthenticated === false) {
            setCurrentUser(null);
            setIsAuthenticated(false);
            setInvoices([]);
            setClients([]);
            setProducts([]);
            setPayments([]);
            setAuthLoading(false);
            return;
          }
          if (parsed?.isAuthenticated && parsed?.currentUser && parsed?.currentUser?.emailVerified) {
            setCurrentUser(parsed.currentUser);
            setIsAuthenticated(true);
            setAuthLoading(false);
            // Charger les données en arrière-plan sans bloquer l'affichage de l'écran
            loadUserData(parsed.currentUser).catch((err) => console.warn('[loadUserData background] :', err));
            return;
          }
        }

        // Sur les pages publiques (/login, /register), ne JAMAIS auto-reconnecter via session Supabase
        if (isPublicPath) {
          setCurrentUser(null);
          setIsAuthenticated(false);
          setAuthLoading(false);
          setIsDataLoading(false);
          return;
        }

        // Vérification de la session Supabase active avec timeout de sécurité (max 2.5s)
        try {
          const supabase = createClient();
          const sessionPromise = supabase.auth.getSession();
          const timeoutPromise = new Promise<{ data: { session: null } }>((resolve) =>
            setTimeout(() => resolve({ data: { session: null } }), 2500)
          );
          const { data } = await Promise.race([sessionPromise, timeoutPromise]);
          if (data?.session?.user) {
            const sbUser = data.session.user;
            const meta = (sbUser.user_metadata || {}) as Record<string, any>;
            const isVerified = Boolean(sbUser.confirmed_at || sbUser.email_confirmed_at || meta.email_verified);
            if (isVerified) {
              const fullName = `${meta.firstName || ''} ${meta.lastName || ''}`.trim() || meta.organization || sbUser.email?.split('@')[0] || 'Utilisateur';
              const access = await fetchMyCompanyAccess();
              const userCountry = access?.companyMeta?.country || meta.country || 'Bénin';
              const userVat = access?.companyMeta?.defaultVat !== undefined
                ? access.companyMeta.defaultVat
                : (meta.defaultVatRate !== undefined ? meta.defaultVatRate : getCountryStandardVatRate(userCountry));
              const companyId = (access?.found && access.companyId)
                ? access.companyId
                : await getOrCreateUserCompany(sbUser.id, meta.organization, sbUser.email, userCountry, userVat);
              const resolvedRole: TeamRole = access?.role ? normalizeTeamRole(access.role) : 'owner';
              const userProfile: UserProfile = {
                id: sbUser.id,
                companyId,
                name: fullName,
                firstName: meta.firstName || fullName,
                lastName: meta.lastName || '',
                email: sbUser.email || '',
                organization: access?.companyName || meta.organization || 'Mon Entreprise',
                country: userCountry,
                defaultVatRate: userVat,
                role: access?.roleLabel || TEAM_ROLE_LABELS[resolvedRole],
                teamRole: resolvedRole,
                isCompanyOwner: access?.isOwner ?? (resolvedRole === 'owner'),
                plan: access?.plan || 'free',
                ifu: access?.companyMeta?.ifu || undefined,
                rccm: access?.companyMeta?.rccm || undefined,
                address: access?.companyMeta?.address || undefined,
                momoNumber: access?.companyMeta?.momoNumber || undefined,
                avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName)}&background=2563eb&color=fff&size=160&bold=true`,
                emailVerified: true,
              };
              setCurrentUser(userProfile);
              setIsAuthenticated(true);
              try {
                localStorage.setItem('facturo:v1:auth', JSON.stringify({ isAuthenticated: true, currentUser: userProfile }));
                localStorage.removeItem('facturo:v1:is_logged_out');
              } catch (e) {}
              saveUserToRegistry(userProfile);
              setAuthLoading(false);
              loadUserData(userProfile).catch((err) => console.warn('[loadUserData background] :', err));
              return;
            }
          }
        } catch (e) {}

        // Par défaut : non authentifié, aucune donnée en mémoire
        setCurrentUser(null);
        setIsAuthenticated(false);
        setInvoices([]);
        setClients([]);
        setProducts([]);
        setPayments([]);
        setIsDataLoading(false);
      } catch (e) {
        console.warn('[initAuth] Erreur :', e);
        setIsDataLoading(false);
      } finally {
        setAuthLoading(false);
      }
    };

    initAuth();
  }, []);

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
   * Connexion sécurisée par EMAIL ou NUMÉRO DE TÉLÉPHONE.
   * L'utilisateur DOIT obligatoirement avoir un compte valide et un mot de passe correct.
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

    // 1. Recherche dans le registre persistant (recherche universelle Email & Téléphone)
    const regUser = findUserInRegistry(rawInput);

    if (regUser) {
      if (regUser.password && regUser.password !== password) {
        return {
          success: false,
          error: 'Mot de passe incorrect. Veuillez vérifier votre saisie.',
        };
      }

      // Si l'utilisateur est inscrit par téléphone, il est activé directement
      const isPhoneUser = Boolean(regUser.phone && (regUser.authMethod === 'phone' || isPhone));
      if (!regUser.emailVerified && !isPhoneUser) {
        return {
          success: false,
          error: "Votre adresse email n'a pas encore été validée. Veuillez cliquer sur le lien de confirmation reçu.",
          requiresEmailVerification: true,
        };
      }

      const lookupEmail = regUser.email || (regUser.phone ? getPhoneAuthEmail(regUser.phone) : cleanEmail);
      const companyId = regUser.companyId || await getOrCreateUserCompany(regUser.id, regUser.organization, lookupEmail);
      const validUser: UserProfile = {
        ...regUser,
        companyId,
        emailVerified: true,
      };

      setCurrentUser(validUser);
      setIsAuthenticated(true);
      setPendingVerificationUser(null);
      saveUserToRegistry(validUser);
      await loadUserData(validUser);

      try {
        localStorage.removeItem('facturo:v1:is_logged_out');
        localStorage.removeItem('facturo:v1:pending_verification');
        localStorage.setItem('facturo:v1:auth', JSON.stringify({ isAuthenticated: true, currentUser: validUser }));
        localStorage.removeItem('facturo:v1:last_email');
        localStorage.removeItem('facturo:v1:last_registered_email');
      } catch (e) {}

      return { success: true, user: validUser };
    }

    // 2. Si pas encore en cache local, tentative Supabase Auth
    try {
      const supabase = createClient();
      const authEmail = isPhone ? getPhoneAuthEmail(rawInput) : cleanEmail;
      const { data: authData, error: sbError } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password: password,
      });

      if (!sbError && authData?.user) {
        const sbUser = authData.user;
        const isVerified = Boolean(
          sbUser.confirmed_at ||
          sbUser.email_confirmed_at ||
          (sbUser.user_metadata as any)?.email_verified ||
          isPhone
        );

        if (!isVerified) {
          return {
            success: false,
            error: "Votre adresse email n'a pas encore été confirmée. Veuillez vérifier votre boîte mail et valider le lien reçu.",
            requiresEmailVerification: true,
          };
        }

        const meta = (sbUser.user_metadata || {}) as Record<string, any>;
        const fullName = `${meta.firstName || ''} ${meta.lastName || ''}`.trim() || meta.organization || (isPhone ? rawInput : cleanEmail.split('@')[0]);
        const access = await fetchMyCompanyAccess();
        const companyId = (access?.found && access.companyId)
          ? access.companyId
          : await getOrCreateUserCompany(sbUser.id, meta.organization, authEmail);
        const resolvedRole: TeamRole = access?.role ? normalizeTeamRole(access.role) : 'owner';

        const profile: UserProfile = {
          id: sbUser.id,
          companyId,
          name: fullName,
          firstName: meta.firstName || fullName,
          lastName: meta.lastName || '',
          email: meta.email || (isPhone ? '' : cleanEmail),
          phone: meta.phone || (isPhone ? rawInput : undefined),
          authMethod: isPhone ? 'phone' : 'email',
          organization: access?.companyName || meta.organization || 'Mon Entreprise',
          country: access?.companyMeta?.country || meta.country || 'Bénin',
          defaultVatRate: access?.companyMeta?.defaultVat ?? meta.defaultVatRate ?? 18,
          role: access?.roleLabel || TEAM_ROLE_LABELS[resolvedRole],
          teamRole: resolvedRole,
          isCompanyOwner: access?.isOwner ?? (resolvedRole === 'owner'),
          plan: access?.plan || 'free',
          ifu: access?.companyMeta?.ifu || undefined,
          rccm: access?.companyMeta?.rccm || undefined,
          address: access?.companyMeta?.address || undefined,
          momoNumber: access?.companyMeta?.momoNumber || undefined,
          avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName)}&background=2563eb&color=fff&size=160&bold=true`,
          emailVerified: true,
        };

        setCurrentUser(profile);
        setIsAuthenticated(true);
        setPendingVerificationUser(null);
        saveUserToRegistry(profile);
        await loadUserData(profile);

        try {
          localStorage.removeItem('facturo:v1:is_logged_out');
          localStorage.removeItem('facturo:v1:pending_verification');
          localStorage.setItem('facturo:v1:auth', JSON.stringify({ isAuthenticated: true, currentUser: profile }));
          localStorage.removeItem('facturo:v1:last_email');
          localStorage.removeItem('facturo:v1:last_registered_email');
        } catch (e) {}

        return { success: true, user: profile };
      }

      if (sbError && sbError.message.toLowerCase().includes('email not confirmed')) {
        return {
          success: false,
          error: "Votre adresse email n'a pas encore été confirmée. Veuillez valider le lien reçu dans votre messagerie.",
          requiresEmailVerification: true,
        };
      }
    } catch (e) {
      console.warn('[login] Supabase auth attempt catch:', e);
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
    const country = userData.country ? findUemoaCountry(userData.country).name : 'Bénin';
    const defaultVatRate = getCountryStandardVatRate(country);
    const fullName = `${firstName} ${lastName}`.trim();
    const token = Math.random().toString(36).substring(2, 12) + Math.random().toString(36).substring(2, 12);
    const code = Math.floor(100000 + Math.random() * 900000).toString();

    const isPhoneSignup = userData.authMethod === 'phone' || (Boolean(rawPhone) && !rawEmail);
    const phone = rawPhone ? normalizePhone(rawPhone) : '';
    const email = rawEmail || (phone ? getPhoneAuthEmail(phone) : '');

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
    } catch (e) {}

    // A. CAS 1 : INSCRIPTION PAR NUMÉRO DE TÉLÉPHONE (Activation Immédiate !)
    if (isPhoneSignup && phone) {
      const userProfile: UserProfile = {
        id: crypto.randomUUID(),
        companyId: 'c' + crypto.randomUUID().slice(1),
        name: fullName || firstName,
        firstName,
        lastName,
        email: email || getPhoneAuthEmail(phone),
        phone,
        authMethod: 'phone',
        organization,
        country,
        defaultVatRate,
        password: userData.password,
        role: 'Administrateur / Gérant',
        avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName || firstName)}&background=2563eb&color=fff&size=160&bold=true`,
        emailVerified: true,
        plan: 'free',
      };

      saveUserToRegistry(userProfile);

      // Inscription Supabase en tâche de fond
      try {
        const supabase = createClient();
        await supabase.auth.signUp({
          email: userProfile.email,
          password: userData.password || 'SecurePassword2026!',
          options: {
            data: {
              firstName,
              lastName,
              phone,
              organization,
              country,
              defaultVatRate,
              authMethod: 'phone',
              email_verified: true,
            },
          },
        });
      } catch (err) {
        console.warn('[Supabase Auth signUp phone] :', err);
      }

      // Connexion immédiate du nouvel utilisateur
      setCurrentUser(userProfile);
      setIsAuthenticated(true);
      setPendingVerificationUser(null);
      await loadUserData(userProfile);

      try {
        localStorage.removeItem('facturo:v1:is_logged_out');
        localStorage.removeItem('facturo:v1:pending_verification');
        localStorage.setItem('facturo:v1:auth', JSON.stringify({ isAuthenticated: true, currentUser: userProfile }));
        localStorage.removeItem('facturo:v1:last_registered_email');
        localStorage.removeItem('facturo:v1:last_email');
      } catch (e) {}

      return {
        success: true,
        requiresEmailVerification: false,
        phone,
        user: userProfile,
      };
    }

    // B. CAS 2 : INSCRIPTION PAR EMAIL (Avec envoi sécurisé du code d'activation)
    const pending: PendingVerificationUser = {
      firstName,
      lastName,
      email,
      phone,
      authMethod: 'email',
      organization,
      country,
      defaultVatRate,
      token,
      code,
      sentAt: new Date().toISOString(),
    };

    setPendingVerificationUser(pending);
    try {
      localStorage.setItem('facturo:v1:pending_verification', JSON.stringify(pending));
    } catch (e) {}

    // Enregistrer le profil dans le registre persistant
    const userProfile: UserProfile = {
      id: crypto.randomUUID(),
      companyId: 'c' + crypto.randomUUID().slice(1),
      name: fullName || firstName,
      firstName,
      lastName,
      email,
      phone,
      authMethod: 'email',
      organization,
      country,
      defaultVatRate,
      password: userData.password,
      role: 'Administrateur / Gérant',
      avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName || firstName)}&background=2563eb&color=fff&size=160&bold=true`,
      emailVerified: false,
      plan: 'free',
    };
    saveUserToRegistry(userProfile);
    try {
      localStorage.removeItem('facturo:v1:last_registered_email');
      localStorage.removeItem('facturo:v1:last_email');
    } catch (e) {}

    // 1. Envoi via notre passerelle d'emailing de production (/api/auth/send-verification)
    const defaultOrigin = process.env.NEXT_PUBLIC_APP_URL || 'https://omegafacture.site';
    const origin = typeof window !== 'undefined' && window.location.origin ? window.location.origin : defaultOrigin;
    const confirmUrl = `${origin}/confirm-email?token=${token}&email=${encodeURIComponent(email)}`;
    const networkUrl = process.env.NODE_ENV === 'development' ? `http://192.168.100.25:3000/confirm-email?token=${token}&email=${encodeURIComponent(email)}` : undefined;

    try {
      const res = await fetch('/api/auth/send-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          firstName,
          lastName,
          organization,
          token,
          code,
          confirmUrl,
          networkUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.code) {
        pending.code = data.code;
        setPendingVerificationUser({ ...pending });
        try {
          localStorage.setItem('facturo:v1:pending_verification', JSON.stringify(pending));
        } catch (e) {}
      }
    } catch (e) {
      console.warn('[Send Verification API catch]', e);
    }

    // 2. Inscription via Supabase Auth
    try {
      const supabase = createClient();
      await supabase.auth.signUp({
        email,
        password: userData.password || 'SecurePassword2026!',
        options: {
          data: {
            firstName,
            lastName,
            organization,
            country,
            defaultVatRate,
          },
          emailRedirectTo: confirmUrl,
        },
      });
    } catch (err) {
      console.warn('[Supabase Auth signUp] Info / fallback :', err);
    }

    // L'utilisateur reste en attente tant qu'il n'a pas validé
    setCurrentUser(null);
    setIsAuthenticated(false);
    try {
      localStorage.setItem('facturo:v1:auth', JSON.stringify({ isAuthenticated: false, currentUser: null }));
    } catch (e) {}

    return {
      success: true,
      requiresEmailVerification: true,
      email,
      token,
      code: pending.code || code,
    };
  };

  const confirmEmailVerification = (tokenOrEmail: string) => {
    let pending = pendingVerificationUser;
    if (!pending) {
      try {
        const saved = localStorage.getItem('facturo:v1:pending_verification');
        if (saved) pending = JSON.parse(saved);
      } catch (e) {}
    }

    const rawInput = (tokenOrEmail || '').trim();
    const cleanInput = rawInput.toLowerCase();

    // Priorité à l'email réel de l'inscription
    const targetEmail = cleanInput.includes('@')
      ? cleanInput
      : (pending?.email ? pending.email.toLowerCase().trim() : '');

    const existing = (targetEmail ? findUserInRegistry(targetEmail) : undefined) ||
      findUserInRegistry(cleanInput) ||
      (pending?.email ? findUserInRegistry(pending.email) : undefined);

    const firstName = pending?.firstName || existing?.firstName || (targetEmail.includes('@') ? targetEmail.split('@')[0] : 'Utilisateur');
    const lastName = pending?.lastName || existing?.lastName || '';
    const email = targetEmail || existing?.email || (cleanInput.includes('@') ? cleanInput : 'utilisateur@omegafacture.site');
    const phone = pending?.phone || existing?.phone;
    const organization = pending?.organization || existing?.organization || 'Mon Entreprise';
    const country = pending?.country || existing?.country || 'Bénin';
    const defaultVatRate = pending?.defaultVatRate !== undefined
      ? pending.defaultVatRate
      : (existing?.defaultVatRate !== undefined ? existing.defaultVatRate : getCountryStandardVatRate(country));
    const fullName = `${firstName} ${lastName}`.trim() || firstName;

    const avatar = existing?.avatar || (pending?.firstName
      ? `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName || firstName)}&background=2563eb&color=fff&size=160&bold=true`
      : `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName || 'Utilisateur')}&background=2563eb&color=fff&size=160&bold=true`);

    const verifiedUser: UserProfile = {
      id: existing?.id || crypto.randomUUID(),
      companyId: existing?.companyId || ('c' + crypto.randomUUID().slice(1)),
      name: fullName,
      firstName,
      lastName,
      email,
      phone,
      authMethod: pending?.authMethod || existing?.authMethod || (phone ? 'phone' : 'email'),
      organization,
      country,
      defaultVatRate,
      avatar,
      role: existing?.role || 'Administrateur / Gérant',
      emailVerified: true,
      plan: existing?.plan || 'free',
    };

    saveUserToRegistry(verifiedUser);
    setCurrentUser(verifiedUser);
    setIsAuthenticated(true);
    setPendingVerificationUser(null);
    loadUserData(verifiedUser).catch((err) => console.warn('[loadUserData confirm error] :', err));

    try {
      localStorage.setItem('facturo:v1:auth', JSON.stringify({ isAuthenticated: true, currentUser: verifiedUser }));
      localStorage.removeItem('facturo:v1:is_logged_out');
      localStorage.removeItem('facturo:v1:last_email');
      localStorage.removeItem('facturo:v1:last_registered_email');
      localStorage.removeItem('facturo:v1:pending_verification');

      const stored = localStorage.getItem('facturo:v1:settings');
      const prev = stored ? JSON.parse(stored) : {};
      localStorage.setItem(
        'facturo:v1:settings',
        JSON.stringify({
          ...prev,
          country,
          defaultVat: defaultVatRate,
          companyName: organization,
        })
      );
    } catch (e) {}

    return true;
  };

  const resendVerificationEmail = async (targetEmail?: string) => {
    const emailToUse = targetEmail || pendingVerificationUser?.email;
    if (!emailToUse) return false;

    if (pendingVerificationUser) {
      const updated = { ...pendingVerificationUser, sentAt: new Date().toISOString() };
      setPendingVerificationUser(updated);
      try {
        localStorage.setItem('facturo:v1:pending_verification', JSON.stringify(updated));
      } catch (e) {}
    }

    const defaultOrigin = process.env.NEXT_PUBLIC_APP_URL || 'https://omegafacture.site';
    const origin = typeof window !== 'undefined' && window.location.origin ? window.location.origin : defaultOrigin;
    const token = pendingVerificationUser?.token || 'resend-token';
    const confirmUrl = `${origin}/confirm-email?token=${token}&email=${encodeURIComponent(emailToUse)}`;

    // 1. Envoi via passerelle d'emailing (Gmail SMTP)
    try {
      const res = await fetch('/api/auth/send-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailToUse,
          firstName: pendingVerificationUser?.firstName || '',
          lastName: pendingVerificationUser?.lastName || '',
          organization: pendingVerificationUser?.organization || '',
          token,
          code: pendingVerificationUser?.code,
          confirmUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.code && pendingVerificationUser) {
        pendingVerificationUser.code = data.code;
        setPendingVerificationUser({ ...pendingVerificationUser });
        try {
          localStorage.setItem('facturo:v1:pending_verification', JSON.stringify(pendingVerificationUser));
        } catch (e) {}
      }
    } catch (e) {
      console.warn('[Resend API catch]', e);
    }

    // 2. Tentative Supabase Auth
    try {
      const supabase = createClient();
      await supabase.auth.resend({
        type: 'signup',
        email: emailToUse,
        options: {
          emailRedirectTo: confirmUrl,
        },
      });
      return true;
    } catch (e) {
      console.warn('[Supabase Auth resend] Info :', e);
      return true;
    }
  };

  const memberRole: TeamRole = React.useMemo(() => {
    return normalizeTeamRole(currentUser?.teamRole || 'owner');
  }, [currentUser?.teamRole]);

  const permissions: TeamPermissions = React.useMemo(() => {
    return getRolePermissions(memberRole);
  }, [memberRole]);

  const updateUserProfile = (updates: Partial<UserProfile>) => {
    setCurrentUser((prev) => {
      if (!prev) return null;
      const updated = { ...prev, ...updates };
      try {
        localStorage.setItem(
          'facturo:v1:auth',
          JSON.stringify({ isAuthenticated: true, currentUser: updated })
        );
        saveUserToRegistry(updated);
      } catch (e) {}
      if (updated.companyId && getRolePermissions(normalizeTeamRole(updated.teamRole || 'owner')).canEditSettings) {
        invalidateSyncEtag(updated.companyId);
        supabaseUpdateCompanyProfile(updated.companyId, updates).catch(() => {});
      }
      return updated;
    });
  };

  const logout = async () => {
    // 1. IMMÉDIAT & SYNCHRONE : marquer comme déconnecté dans le localStorage
    try {
      localStorage.setItem('facturo:v1:is_logged_out', 'true');
      localStorage.setItem('facturo:v1:auth', JSON.stringify({ isAuthenticated: false, currentUser: null }));
      localStorage.removeItem('facturo:v1:last_email');
      localStorage.removeItem('facturo:v1:last_registered_email');
      localStorage.removeItem('facturo:v1:pending_verification');
      if (typeof window !== 'undefined') {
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
    } catch (e) {}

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
      upgradePlan('free', 0);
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
  const realInvoicesCount = invoices.filter((i) => i.documentKind !== 'quote').length;
  const canCreateInvoice = userPlan !== 'free' || realInvoicesCount < 5;

  const upgradePlan = async (newPlan: SubscriptionPlan, durationDays: number = 30) => {
    if (!currentUser) return;
    const now = new Date();
    const isFree = newPlan === 'free';
    const expiresAt = isFree
      ? now.toISOString()
      : new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();
    const updatedUser: UserProfile = {
      ...currentUser,
      plan: newPlan,
      subscriptionStatus: isFree ? 'expired' : 'active',
      subscriptionExpiresAt: expiresAt,
      subscriptionUpdatedAt: now.toISOString(),
    };
    setCurrentUser(updatedUser);
    saveUserToRegistry(updatedUser);
    try {
      localStorage.setItem(
        'facturo:v1:auth',
        JSON.stringify({ isAuthenticated: true, currentUser: updatedUser })
      );
    } catch (e) {}

    // Persistance immédiate et garantie dans Supabase pour que le plan ne soit plus jamais écrasé
    if (currentUser.companyId) {
      supabaseUpdateCompanySubscription(currentUser.companyId, newPlan, durationDays).catch((err) => {
        console.warn('[InvoiceContext] Échec persistance abonnement Supabase :', err);
      });
    }

    if (isFree) {
      showToast({
        title: 'Plan Gratuit activé',
        message: 'Votre compte est repassé sur le Plan Gratuit (jusqu’à 5 factures / mois).',
        kind: 'info',
        duration: 5000,
      });
    } else {
      showToast({
        title: `Passage au ${SUBSCRIPTION_PLANS[newPlan].name} activé ! 🎉`,
        message: `Votre abonnement (${durationDays} jours) est maintenant actif jusqu'au ${formatDateFR(expiresAt)}. Profitez de toutes les fonctionnalités avancées.`,
        kind: 'success',
        duration: 5000,
      });
    }
  };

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

    // Gating : Si c'est une facture réelle (hors devis) et que le quota du plan gratuit (5) est atteint
    if (invoice.documentKind !== 'quote' && userPlan === 'free' && realInvoicesCount >= 5) {
      openUpgradeModal('pro');
      showToast({
        title: 'Limite du Plan Gratuit atteinte (5/5 factures)',
        message: 'Vous avez utilisé vos 5 factures gratuites. Passez au Plan Pro pour facturer en illimité.',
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

    // Nettoyer du registre de conversion si supprimé
    try {
      const rawConv = localStorage.getItem('facturo:v1:converted_quotes');
      if (rawConv) {
        const convMap = JSON.parse(rawConv);
        delete convMap[id];
        localStorage.setItem('facturo:v1:converted_quotes', JSON.stringify(convMap));
      }
    } catch (e) {}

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
    const quote = invoices.find((inv) => inv.id === quoteId);
    if (!quote) return null;

    // Gating : conversion d'un devis en facture compte pour une facture réelle
    if (userPlan === 'free' && realInvoicesCount >= 5) {
      openUpgradeModal('pro');
      showToast({
        title: 'Limite du Plan Gratuit atteinte (5/5 factures)',
        message: 'Pour convertir ce devis en facture officielle, passez au Plan Pro.',
        kind: 'warning',
        duration: 5000,
      });
      return null;
    }

    // Determine the next sequential invoice number FAC-2026-XXXX
    const numbers = invoices
      .map((inv) => {
        const m = inv.number.match(/FAC-\d+-(\d+)/);
        return m ? parseInt(m[1], 10) : 0;
      })
      .filter((n) => !isNaN(n));
    const maxNum = numbers.length > 0 ? Math.max(...numbers) : 0;
    const nextInvoiceNum = `FAC-2026-${String(maxNum + 1).padStart(4, '0')}`;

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

    // Enregistrement dans le registre persistant inviolable des conversions
    try {
      const rawConv = localStorage.getItem('facturo:v1:converted_quotes');
      const convMap = rawConv ? JSON.parse(rawConv) : {};
      convMap[quoteId] = { number: nextInvoiceNum, convertedAt: new Date().toISOString() };
      localStorage.setItem('facturo:v1:converted_quotes', JSON.stringify(convMap));
    } catch (e) {}

    // Synchronisation Supabase immédiate et persistante (garantit qu'aucun rechargement ne repasse la facture en devis)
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

  // Recalculate KPIs for the active period (factures réelles pour le CA, inclut tous les règlements et acomptes encaissés)
  const isRealInvoice = (i: Invoice) => (!i.documentKind || i.documentKind === 'invoice') && !i.number.startsWith('DEV-');

  const periodKPIs: DashboardKPIs = React.useMemo(() => {
    const realInvoices = periodInvoices.filter(isRealInvoice);
    const activeInvoices = realInvoices.filter((i) => i.status !== 'draft');
    const totalInvoiced = activeInvoices.reduce((acc, i) => acc + i.total, 0);

    // Montant encaissé au tableau de bord : cumule les règlements des factures ainsi que les acomptes perçus (y compris acomptes sur devis/commandes)
    const totalPaid = periodInvoices.reduce((acc, i) => acc + (i.amountPaid || 0), 0);

    // RÈGLE MÉTIER : Le montant global de factures en attente prend en compte
    // TOUTES les factures en attente de TOUS les mois
    const allRealInvoices = invoices.filter(isRealInvoice);
    const totalPending = allRealInvoices
      .filter((i) => i.status === 'sent' && (i.total - (i.amountPaid || 0) > 0))
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    const totalOverdue = allRealInvoices
      .filter((i) => {
        if (i.status === 'paid' || i.status === 'draft') return false;
        if (i.status === 'overdue') return true;
        if (i.dueDate) {
          const diff = getDueDateDiffDays(i.dueDate);
          return diff < 0 && (i.total - (i.amountPaid || 0) > 0);
        }
        return false;
      })
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    let paidTrend = 0;
    let invoicedTrend = 0;
    let pendingTrend = 0;
    let overdueTrend = 0;

    if (selectedPeriod === '2026-09') {
      paidTrend = -14.2;
      invoicedTrend = -8.5;
      pendingTrend = 0;
      overdueTrend = 12.5;
    } else if (selectedPeriod === '2026-08') {
      paidTrend = 28.5;
      invoicedTrend = 24.1;
      pendingTrend = 0;
      overdueTrend = 0;
    } else if (selectedPeriod === '2026-07') {
      paidTrend = 15.0;
      invoicedTrend = 10.0;
      pendingTrend = 0;
      overdueTrend = 0;
    } else if (selectedPeriod === 'ALL') {
      paidTrend = 21.4;
      invoicedTrend = 18.2;
      pendingTrend = -5.1;
      overdueTrend = 4.2;
    }

    return {
      totalInvoiced,
      totalPaid,
      totalPending,
      totalOverdue,
      invoicesCount: realInvoices.length,
      paidTrend,
      invoicedTrend,
      pendingTrend,
      overdueTrend,
    };
  }, [periodInvoices, invoices, selectedPeriod]);

  // Overall KPIs (full year, uniquement sur les factures pour le CA, inclut tous les règlements et acomptes reçus)
  const kpis: DashboardKPIs = React.useMemo(() => {
    const realInvoices = invoices.filter(isRealInvoice);
    const activeInvoices = realInvoices.filter((i) => i.status !== 'draft');
    const totalInvoiced = activeInvoices.reduce((acc, i) => acc + i.total, 0);

    // Montant encaissé : total des factures soldées et de tous les acomptes perçus
    const totalPaid = invoices.reduce((acc, i) => acc + (i.amountPaid || 0), 0);

    // RÈGLE MÉTIER : Le montant global de factures en attente prend en compte
    // TOUTES les factures en attente de TOUS les mois
    const allRealInvoices = invoices.filter(isRealInvoice);
    const totalPending = allRealInvoices
      .filter((i) => i.status === 'sent' && (i.total - (i.amountPaid || 0) > 0))
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    const totalOverdue = allRealInvoices
      .filter((i) => {
        if (i.status === 'paid' || i.status === 'draft') return false;
        if (i.status === 'overdue') return true;
        if (i.dueDate) {
          const diff = getDueDateDiffDays(i.dueDate);
          return diff < 0 && (i.total - (i.amountPaid || 0) > 0);
        }
        return false;
      })
      .reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    return {
      totalInvoiced,
      totalPaid,
      totalPending,
      totalOverdue,
      invoicesCount: realInvoices.length,
      paidTrend: 0,
      invoicedTrend: 0,
      pendingTrend: 0,
      overdueTrend: 0,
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
        periodOptions: PERIOD_OPTIONS,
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
        deleteProduct,
        addPayment,
        getInvoice,
        currentUser,
        isAuthenticated,
        authLoading,
        isDataLoading,
        refreshData: async () => {
          if (currentUser) {
            await loadUserData(currentUser);
          }
        },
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
