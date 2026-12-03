export type TeamRole = 'owner' | 'admin' | 'accountant' | 'sales' | 'viewer';

export type InvitableTeamRole = Exclude<TeamRole, 'owner'>;

export interface TeamPermissions {
  canManageTeam: boolean;
  canManageBilling: boolean;
  canEditSettings: boolean;
  canCreateInvoices: boolean;
  canEditInvoices: boolean;
  canDeleteInvoices: boolean;
  canManageClients: boolean;
  canDeleteClients: boolean;
  canManageProducts: boolean;
  canRecordPayments: boolean;
  canViewReports: boolean;
  isReadOnly: boolean;
}

export interface TeamMember {
  id: string; // user_id Supabase Auth
  companyId: string;
  email: string;
  name: string;
  role: TeamRole;
  status: 'active';
  joinedAt: string;
  invitedBy?: string;
}

export interface TeamInvitation {
  id: string;
  token: string;
  companyId: string;
  companyName: string;
  email: string;
  role: InvitableTeamRole;
  invitedByUserId: string;
  invitedByName: string;
  createdAt: string;
  expiresAt: string;
}

export interface CompanyTeamRecord {
  companyId: string;
  members: TeamMember[];
  invitations: TeamInvitation[];
  updatedAt: string;
}

export const TEAM_ROLE_LABELS: Record<TeamRole, string> = {
  owner: 'Propriétaire / Gérant',
  admin: 'Administrateur',
  accountant: 'Comptable',
  sales: 'Commercial / Facturation',
  viewer: 'Lecture seule',
};

export const TEAM_ROLE_DESCRIPTIONS: Record<InvitableTeamRole, string> = {
  admin: 'Accès complet : factures, paiements, paramètres et gestion de l’équipe.',
  accountant: 'Factures, encaissements, clients, produits et exports comptables.',
  sales: 'Création de devis, factures, fiches clients et catalogue produits.',
  viewer: 'Consultation uniquement (aucune création ni suppression).',
};

export const PLAN_MAX_USERS: Record<'free' | 'pro' | 'business', number> = {
  free: 1,
  pro: 2,
  business: 10,
};

export function getRolePermissions(role: TeamRole): TeamPermissions {
  switch (role) {
    case 'owner':
      return {
        canManageTeam: true,
        canManageBilling: true,
        canEditSettings: true,
        canCreateInvoices: true,
        canEditInvoices: true,
        canDeleteInvoices: true,
        canManageClients: true,
        canDeleteClients: true,
        canManageProducts: true,
        canRecordPayments: true,
        canViewReports: true,
        isReadOnly: false,
      };
    case 'admin':
      return {
        canManageTeam: true,
        canManageBilling: true,
        canEditSettings: true,
        canCreateInvoices: true,
        canEditInvoices: true,
        canDeleteInvoices: true,
        canManageClients: true,
        canDeleteClients: true,
        canManageProducts: true,
        canRecordPayments: true,
        canViewReports: true,
        isReadOnly: false,
      };
    case 'accountant':
      return {
        canManageTeam: false,
        canManageBilling: false,
        canEditSettings: false,
        canCreateInvoices: true,
        canEditInvoices: true,
        canDeleteInvoices: false,
        canManageClients: true,
        canDeleteClients: false,
        canManageProducts: true,
        canRecordPayments: true,
        canViewReports: true,
        isReadOnly: false,
      };
    case 'sales':
      return {
        canManageTeam: false,
        canManageBilling: false,
        canEditSettings: false,
        canCreateInvoices: true,
        canEditInvoices: true,
        canDeleteInvoices: false,
        canManageClients: true,
        canDeleteClients: false,
        canManageProducts: true,
        canRecordPayments: false,
        canViewReports: true,
        isReadOnly: false,
      };
    case 'viewer':
    default:
      return {
        canManageTeam: false,
        canManageBilling: false,
        canEditSettings: false,
        canCreateInvoices: false,
        canEditInvoices: false,
        canDeleteInvoices: false,
        canManageClients: false,
        canDeleteClients: false,
        canManageProducts: false,
        canRecordPayments: false,
        canViewReports: true,
        isReadOnly: true,
      };
  }
}

export function normalizeTeamRole(input?: string | null): TeamRole {
  const val = (input || '').toLowerCase().trim();
  if (val === 'owner' || val === 'admin' || val === 'accountant' || val === 'sales' || val === 'viewer') {
    return val;
  }
  // Fail-closed : un rôle inconnu ou corrompu bascule toujours en lecture seule
  return 'viewer';
}
