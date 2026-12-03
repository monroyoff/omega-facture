import { NextRequest } from 'next/server';
import { createClient as createSupabaseJsClient, User } from '@supabase/supabase-js';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/database.types';
import {
  CompanyTeamRecord,
  PLAN_MAX_USERS,
  TEAM_ROLE_LABELS,
  TeamInvitation,
  TeamMember,
  TeamRole,
  getRolePermissions,
  normalizeTeamRole,
} from './types';

const TEAM_BUCKET = 'omega-team';
let bucketEnsured = false;

export function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Configuration Supabase Admin manquante (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).');
  }
  return createSupabaseJsClient<Database>(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Authentifie strictement la requête HTTP via Bearer JWT ou cookies SSR Supabase.
 */
export async function getAuthenticatedUser(req: NextRequest): Promise<User | null> {
  try {
    const authHeader = req.headers.get('authorization');
    const hasBearer = Boolean(authHeader && authHeader.toLowerCase().startsWith('bearer '));

    const supabase = hasBearer
      ? createSupabaseJsClient<Database>(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          {
            global: {
              headers: {
                Authorization: authHeader!,
              },
            },
            auth: {
              persistSession: false,
              autoRefreshToken: false,
            },
          }
        )
      : createServerSupabase();

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) return null;
    return user;
  } catch {
    return null;
  }
}

export async function ensureTeamBucket(): Promise<void> {
  if (bucketEnsured) return;
  const admin = getSupabaseAdmin();
  try {
    const { data: buckets } = await admin.storage.listBuckets();
    const exists = (buckets || []).some((b) => b.id === TEAM_BUCKET || b.name === TEAM_BUCKET);
    if (!exists) {
      await admin.storage.createBucket(TEAM_BUCKET, {
        public: false,
        fileSizeLimit: 1024 * 1024, // 1 MB max par fichier JSON d'équipe
      });
    }
    bucketEnsured = true;
  } catch (err) {
    console.warn('[TeamStore] ensureTeamBucket warning:', err);
  }
}

async function readJsonFromBucket<T>(path: string): Promise<T | null> {
  try {
    await ensureTeamBucket();
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.storage.from(TEAM_BUCKET).download(path);
    if (error || !data) return null;
    const text = await data.text();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function writeJsonToBucket(path: string, payload: unknown): Promise<void> {
  await ensureTeamBucket();
  const admin = getSupabaseAdmin();
  const bytes = Buffer.from(JSON.stringify(payload, null, 2), 'utf-8');
  const { error } = await admin.storage.from(TEAM_BUCKET).upload(path, bytes, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '0',
  });
  if (error) {
    throw new Error(`Erreur sauvegarde équipe (${path}) : ${error.message}`);
  }
}

async function deleteFromBucket(path: string): Promise<void> {
  try {
    await ensureTeamBucket();
    const admin = getSupabaseAdmin();
    await admin.storage.from(TEAM_BUCKET).remove([path]);
  } catch {
    // Ignore si déjà supprimé
  }
}

export function getCompanyPlanMaxUsers(plan?: string | null): number {
  const normalized = (plan || 'free').toLowerCase().trim();
  if (normalized === 'business') return PLAN_MAX_USERS.business;
  if (normalized === 'pro') return PLAN_MAX_USERS.pro;
  return PLAN_MAX_USERS.free;
}

export function isPlanActive(plan?: string | null, status?: string | null): 'free' | 'pro' | 'business' {
  const normalized = (plan || 'free').toLowerCase().trim();
  if (normalized !== 'pro' && normalized !== 'business') return 'free';
  if (status === 'expired') return 'free';
  if (status && status.includes('expires:')) {
    const expiryIso = status.split('expires:')[1];
    const expiryTime = new Date(expiryIso).getTime();
    if (!isNaN(expiryTime) && expiryTime <= Date.now()) {
      return 'free';
    }
  }
  return normalized;
}

/**
 * Charge l'enregistrement d'équipe d'une entreprise et garantit que son propriétaire
 * (companies.user_id) est toujours présent en tête avec le rôle 'owner'.
 */
export async function getCompanyTeam(companyId: string, companyRow?: any): Promise<CompanyTeamRecord> {
  const admin = getSupabaseAdmin();
  let company = companyRow;

  if (!company) {
    const { data } = await admin.from('companies').select('*').eq('id', companyId).maybeSingle();
    company = data;
  }

  const existing = await readJsonFromBucket<CompanyTeamRecord>(`companies/${companyId}.json`);
  const nowMs = Date.now();

  let members: TeamMember[] = existing?.members ? [...existing.members] : [];
  let invitations: TeamInvitation[] = (existing?.invitations || []).filter((inv) => {
    const exp = new Date(inv.expiresAt).getTime();
    return isNaN(exp) ? true : exp > nowMs;
  });

  // Garantir la présence du propriétaire officiel de l'entreprise
  if (company?.user_id) {
    const ownerIdx = members.findIndex((m) => m.id === company.user_id);
    if (ownerIdx === -1) {
      let ownerEmail = company.email || '';
      let ownerName = company.name || 'Gérant';
      try {
        const { data: authOwner } = await admin.auth.admin.getUserById(company.user_id);
        if (authOwner?.user) {
          ownerEmail = authOwner.user.email || ownerEmail;
          const meta = (authOwner.user.user_metadata || {}) as Record<string, any>;
          const computed = `${meta.firstName || ''} ${meta.lastName || ''}`.trim();
          if (computed) ownerName = computed;
        }
      } catch {
        // Fallback sur les infos de la table companies
      }

      members.unshift({
        id: company.user_id,
        companyId,
        email: ownerEmail,
        name: ownerName,
        role: 'owner',
        status: 'active',
        joinedAt: company.created_at || new Date().toISOString(),
      });
    } else if (members[ownerIdx].role !== 'owner') {
      members[ownerIdx] = { ...members[ownerIdx], role: 'owner', status: 'active' };
    }
  }

  return {
    companyId,
    members,
    invitations,
    updatedAt: existing?.updatedAt || new Date().toISOString(),
  };
}

export async function saveCompanyTeam(record: CompanyTeamRecord): Promise<void> {
  record.updatedAt = new Date().toISOString();
  await writeJsonToBucket(`companies/${record.companyId}.json`, record);
}

export async function getInvitationByToken(token: string): Promise<TeamInvitation | null> {
  const clean = (token || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!clean || clean.length < 16) return null;
  const inv = await readJsonFromBucket<TeamInvitation>(`tokens/${clean}.json`);
  if (!inv) return null;

  // Vérification d'expiration
  const exp = new Date(inv.expiresAt).getTime();
  if (!isNaN(exp) && exp <= Date.now()) {
    return null;
  }

  // Vérification que l'invitation n'a pas été annulée dans l'entreprise
  const team = await getCompanyTeam(inv.companyId);
  const stillPending = team.invitations.some((item) => item.token === clean);
  if (!stillPending) return null;

  return inv;
}

export async function saveInvitationToken(invitation: TeamInvitation): Promise<void> {
  await writeJsonToBucket(`tokens/${invitation.token}.json`, invitation);
}

export async function deleteInvitationToken(token: string): Promise<void> {
  const clean = (token || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!clean) return;
  await deleteFromBucket(`tokens/${clean}.json`);
}

export interface ResolvedCompanyAccess {
  companyId: string;
  company: any;
  role: TeamRole;
  roleLabel: string;
  isOwner: boolean;
  effectivePlan: 'free' | 'pro' | 'business';
  maxUsers: number;
  permissions: ReturnType<typeof getRolePermissions>;
}

/**
 * Résout l'entreprise active d'un utilisateur (membre invité OU propriétaire)
 * en vérifiant systématiquement que son appartenance est toujours active.
 */
export async function resolveUserCompanyAccess(user: User): Promise<ResolvedCompanyAccess | null> {
  const admin = getSupabaseAdmin();
  const appMeta = (user.app_metadata || {}) as Record<string, any>;

  // 1. Priorité : rattachement signé côté serveur uniquement (app_metadata.team_company_id — jamais user_metadata modifiable par le client)
  const linkedCompanyId = String(appMeta.team_company_id || '').trim();
  if (linkedCompanyId && linkedCompanyId.length === 36) {
    const { data: comp } = await admin.from('companies').select('*').eq('id', linkedCompanyId).maybeSingle();
    if (comp) {
      if (comp.user_id === user.id) {
        const effectivePlan = isPlanActive(comp.subscription_plan, comp.subscription_status);
        return {
          companyId: comp.id,
          company: comp,
          role: 'owner',
          roleLabel: TEAM_ROLE_LABELS.owner,
          isOwner: true,
          effectivePlan,
          maxUsers: getCompanyPlanMaxUsers(effectivePlan),
          permissions: getRolePermissions('owner'),
        };
      }

      const effectivePlan = isPlanActive(comp.subscription_plan, comp.subscription_status);
      const maxUsers = getCompanyPlanMaxUsers(effectivePlan);
      const team = await getCompanyTeam(comp.id, comp);
      const memberIdx = team.members.findIndex(
        (m) => m.id === user.id || (user.email && m.email.toLowerCase() === user.email.toLowerCase())
      );
      const member = memberIdx >= 0 ? team.members[memberIdx] : null;

      // Si l'abonnement a expiré (ex: retour en Plan Gratuit 1 siège max), les membres hors quota perdent l'accès
      if (member && member.status === 'active' && memberIdx < maxUsers) {
        const role = normalizeTeamRole(member.role);
        return {
          companyId: comp.id,
          company: comp,
          role,
          roleLabel: TEAM_ROLE_LABELS[role],
          isOwner: false,
          effectivePlan,
          maxUsers,
          permissions: getRolePermissions(role),
        };
      }
    }
  }

  // 2. Propriétaire direct dans public.companies (user_id)
  const { data: ownedByUser } = await admin
    .from('companies')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (ownedByUser) {
    const effectivePlan = isPlanActive(ownedByUser.subscription_plan, ownedByUser.subscription_status);
    return {
      companyId: ownedByUser.id,
      company: ownedByUser,
      role: 'owner',
      roleLabel: TEAM_ROLE_LABELS.owner,
      isOwner: true,
      effectivePlan,
      maxUsers: getCompanyPlanMaxUsers(effectivePlan),
      permissions: getRolePermissions('owner'),
    };
  }

  // 3. Fallback historique par email de société (uniquement si l'email de l'utilisateur est confirmé)
  if (user.email && user.email_confirmed_at) {
    const { data: ownedByEmail } = await admin
      .from('companies')
      .select('*')
      .eq('email', user.email.toLowerCase().trim())
      .limit(1)
      .maybeSingle();

    if (ownedByEmail && (!ownedByEmail.user_id || ownedByEmail.user_id === user.id)) {
      if (!ownedByEmail.user_id) {
        await admin.from('companies').update({ user_id: user.id }).eq('id', ownedByEmail.id);
      }
      const effectivePlan = isPlanActive(ownedByEmail.subscription_plan, ownedByEmail.subscription_status);
      return {
        companyId: ownedByEmail.id,
        company: ownedByEmail,
        role: 'owner',
        roleLabel: TEAM_ROLE_LABELS.owner,
        isOwner: true,
        effectivePlan,
        maxUsers: getCompanyPlanMaxUsers(effectivePlan),
        permissions: getRolePermissions('owner'),
      };
    }
  }

  return null;
}

/**
 * Vérifie strictement qu'un utilisateur authentifié est autorisé à accéder à targetCompanyId
 * (en tant que propriétaire OU membre actif vérifié dans la limite du forfait actif).
 */
export async function verifyCompanyMembership(
  user: User,
  targetCompanyId: string
): Promise<ResolvedCompanyAccess | null> {
  const admin = getSupabaseAdmin();
  const { data: comp } = await admin.from('companies').select('*').eq('id', targetCompanyId).maybeSingle();
  if (!comp) return null;

  const effectivePlan = isPlanActive(comp.subscription_plan, comp.subscription_status);
  const maxUsers = getCompanyPlanMaxUsers(effectivePlan);

  // Cas 1 : Propriétaire direct
  if (comp.user_id === user.id) {
    return {
      companyId: comp.id,
      company: comp,
      role: 'owner',
      roleLabel: TEAM_ROLE_LABELS.owner,
      isOwner: true,
      effectivePlan,
      maxUsers,
      permissions: getRolePermissions('owner'),
    };
  }

  // Cas 2 : Membre actif dans l'équipe de cette société (dans la limite des sièges actifs du forfait)
  const team = await getCompanyTeam(comp.id, comp);
  const memberIdx = team.members.findIndex(
    (m) => m.id === user.id || (user.email && m.email.toLowerCase() === user.email.toLowerCase())
  );
  const member = memberIdx >= 0 ? team.members[memberIdx] : null;

  if (member && member.status === 'active' && memberIdx < maxUsers) {
    const role = normalizeTeamRole(member.role);
    return {
      companyId: comp.id,
      company: comp,
      role,
      roleLabel: TEAM_ROLE_LABELS[role],
      isOwner: false,
      effectivePlan,
      maxUsers,
      permissions: getRolePermissions(role),
    };
  }

  return null;
}
