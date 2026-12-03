'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  UserPlus,
  Mail,
  Shield,
  Copy,
  Check,
  Trash2,
  Clock,
  Crown,
  Sparkles,
  MessageCircle,
  Loader2,
  Lock,
} from 'lucide-react';
import { useInvoices } from '@/lib/store/invoice-context';
import { getAuthHeaders } from '@/lib/supabase/services';
import {
  InvitableTeamRole,
  TEAM_ROLE_DESCRIPTIONS,
  TEAM_ROLE_LABELS,
  TeamRole,
} from '@/lib/team/types';

interface ApiTeamMember {
  id: string;
  email: string;
  name: string;
  role: TeamRole;
  roleLabel: string;
  joinedAt: string;
}

interface ApiTeamInvitation {
  id: string;
  email: string;
  role: InvitableTeamRole;
  roleLabel: string;
  invitedByName: string;
  createdAt: string;
  expiresAt: string;
  inviteUrl: string;
}

interface TeamState {
  companyId: string;
  companyName: string;
  plan: 'free' | 'pro' | 'business';
  maxUsers: number;
  activeMembersCount: number;
  pendingInvitationsCount: number;
  seatsUsed: number;
  remainingSeats: number;
  currentUserId: string;
  currentUserRole: TeamRole;
  currentUserRoleLabel: string;
  isOwner: boolean;
  canManageTeam: boolean;
  members: ApiTeamMember[];
  invitations: ApiTeamInvitation[];
}

const INVITABLE_ROLES: { value: InvitableTeamRole; label: string }[] = [
  { value: 'admin', label: TEAM_ROLE_LABELS.admin },
  { value: 'accountant', label: TEAM_ROLE_LABELS.accountant },
  { value: 'sales', label: TEAM_ROLE_LABELS.sales },
  { value: 'viewer', label: TEAM_ROLE_LABELS.viewer },
];

export const TeamManagementCard: React.FC = () => {
  const { currentUser, userPlan, openUpgradeModal, showToast } = useInvoices();

  const [team, setTeam] = useState<TeamState | null>(null);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<InvitableTeamRole>('accountant');
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [lastCreatedLink, setLastCreatedLink] = useState<string | null>(null);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/team', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        headers,
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setTeam(json as TeamState);
      }
    } catch {
      // Fallback silencieux
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser?.id) {
      loadTeam();
    }
  }, [currentUser?.id, userPlan, loadTeam]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = inviteEmail.trim().toLowerCase();
    if (!email) return;

    setSubmitting(true);
    setLastCreatedLink(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/team', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({ email, role: inviteRole }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok || !json?.success) {
        if (json?.code === 'SEAT_LIMIT_REACHED') {
          openUpgradeModal(userPlan === 'pro' ? 'business' : 'pro');
        }
        showToast({
          title: 'Invitation impossible',
          message: json?.error || 'Impossible d’envoyer cette invitation.',
          kind: 'warning',
          duration: 5000,
        });
        return;
      }

      setInviteEmail('');
      if (json.invitation?.inviteUrl) {
        setLastCreatedLink(json.invitation.inviteUrl);
      }
      showToast({
        title: 'Invitation envoyée ! 🎉',
        message: json.emailSent
          ? `Un email officiel a été envoyé à ${email}. Vous pouvez aussi partager le lien par WhatsApp.`
          : `Lien d’invitation généré pour ${email}. Copiez-le ou partagez-le sur WhatsApp.`,
        kind: 'success',
        duration: 5000,
      });
      await loadTeam();
    } catch {
      showToast({
        title: 'Erreur réseau',
        message: 'Impossible de contacter le serveur pour envoyer l’invitation.',
        kind: 'error',
        duration: 4000,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (memberId: string, newRole: InvitableTeamRole) => {
    setBusyId(memberId);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/team', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ memberId, role: newRole }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success) {
        showToast({
          title: 'Rôle mis à jour',
          message: `Le collaborateur dispose maintenant du rôle ${TEAM_ROLE_LABELS[newRole]}.`,
          kind: 'success',
          duration: 3500,
        });
        await loadTeam();
      } else {
        showToast({
          title: 'Modification refusée',
          message: json?.error || 'Impossible de modifier ce rôle.',
          kind: 'warning',
          duration: 4000,
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeMember = async (member: ApiTeamMember) => {
    setBusyId(member.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/team?memberId=${encodeURIComponent(member.id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers,
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success) {
        showToast({
          title: 'Accès révoqué',
          message: `${member.name} a été retiré de l’entreprise. Sa place est immédiatement libérée.`,
          kind: 'success',
          duration: 4000,
        });
        await loadTeam();
      } else {
        showToast({
          title: 'Action impossible',
          message: json?.error || 'Impossible de retirer ce membre.',
          kind: 'warning',
          duration: 4000,
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelInvitation = async (inv: ApiTeamInvitation) => {
    setBusyId(inv.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/team?invitationId=${encodeURIComponent(inv.id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers,
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success) {
        showToast({
          title: 'Invitation annulée',
          message: `L’invitation pour ${inv.email} a été annulée et la place libérée.`,
          kind: 'info',
          duration: 3500,
        });
        await loadTeam();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyLink = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      showToast({
        title: 'Lien copié !',
        message: 'Envoyez ce lien à votre collaborateur pour qu’il rejoigne votre entreprise.',
        kind: 'success',
        duration: 3000,
      });
      setTimeout(() => setCopiedId(null), 2500);
    } catch {}
  };

  const effectivePlan = team?.plan || userPlan || 'free';
  const maxUsers = team?.maxUsers ?? (effectivePlan === 'business' ? 10 : effectivePlan === 'pro' ? 2 : 1);
  const seatsUsed = team?.seatsUsed ?? 1;
  const remainingSeats = Math.max(0, maxUsers - seatsUsed);
  const canManageTeam = team ? team.canManageTeam : true;
  const progressPct = Math.min(100, Math.round((seatsUsed / Math.max(1, maxUsers)) * 100));

  return (
    <div
      id="equipe"
      className="bg-white dark:bg-[#111622] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 shadow-card space-y-5"
    >
      {/* Header + Jauge de places */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-brand-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Équipe &amp; Accès Multi-Utilisateurs
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              1 seule entreprise centralisée : chaque collaborateur utilise ses propres identifiants.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
            {seatsUsed} / {maxUsers} {maxUsers > 1 ? 'membres' : 'utilisateur'}
          </span>
        </div>
      </div>

      {/* Barre de progression des sièges */}
      <div className="space-y-1.5">
        <div className="w-full h-2 bg-slate-100 dark:bg-slate-800/80 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              seatsUsed >= maxUsers
                ? 'bg-amber-500'
                : 'bg-gradient-to-r from-brand-600 to-indigo-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {effectivePlan === 'free'
              ? 'Plan Gratuit : 1 utilisateur seul.'
              : effectivePlan === 'pro'
              ? 'Plan Pro : jusqu’à 2 utilisateurs simultanés reliés à cette entreprise.'
              : 'Plan Business : jusqu’à 10 membres avec rôles comptables avancés.'}
          </span>
          {remainingSeats > 0 && (
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {remainingSeats} place{remainingSeats > 1 ? 's' : ''} disponible{remainingSeats > 1 ? 's' : ''}
            </span>
          )}
        </div>
      </div>

      {/* Bloc d'invitation OU Bandeau d'upgrade */}
      {!canManageTeam ? (
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
          <Lock className="w-4 h-4 text-slate-400 shrink-0" />
          <span>
            Vous êtes connecté en tant que <strong>{team?.currentUserRoleLabel}</strong>. Seul le Propriétaire ou un Administrateur peut inviter ou retirer des membres.
          </span>
        </div>
      ) : remainingSeats <= 0 ? (
        <div className="p-4 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>
                {effectivePlan === 'free'
                  ? 'Travaillez en équipe sur la même entreprise'
                  : effectivePlan === 'pro'
                  ? 'Limite du Plan Pro atteinte (2/2 utilisateurs)'
                  : 'Limite du Plan Business atteinte (10/10 membres)'}
              </span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 mt-0.5">
              {effectivePlan === 'free'
                ? 'Passez au Plan Pro (2 utilisateurs) ou Business (jusqu’à 10 membres) pour inviter vos collaborateurs.'
                : effectivePlan === 'pro'
                ? 'Passez au Plan Business (15 000 FCFA/mois) pour connecter jusqu’à 10 collaborateurs.'
                : 'Retirez un membre ou annulez une invitation en attente pour libérer une place.'}
            </p>
          </div>
          {effectivePlan !== 'business' && (
            <button
              type="button"
              onClick={() => openUpgradeModal(effectivePlan === 'pro' ? 'business' : 'pro')}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 active:scale-95 text-white font-bold text-xs shadow-sm transition-all cursor-pointer self-start sm:self-auto shrink-0"
            >
              {effectivePlan === 'pro' ? 'Passer au Business (10 membres)' : 'Débloquer le multi-utilisateurs'}
            </button>
          )}
        </div>
      ) : (
        <form
          onSubmit={handleInvite}
          className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
            <UserPlus className="w-4 h-4 text-brand-600" />
            <span>Inviter un collaborateur dans {team?.companyName || currentUser?.organization}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-5 relative">
              <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="email.collaborateur@entreprise.com"
                className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              />
            </div>

            <div className="sm:col-span-4 relative">
              <Shield className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as InvitableTeamRole)}
                className="w-full pl-9 pr-3 py-2 text-xs font-semibold bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              >
                {INVITABLE_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={submitting || !inviteEmail.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                <span>Inviter</span>
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            <strong>{TEAM_ROLE_LABELS[inviteRole]} :</strong> {TEAM_ROLE_DESCRIPTIONS[inviteRole]}
          </p>

          {lastCreatedLink && (
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-emerald-800 dark:text-emerald-300 font-semibold truncate">
                Lien direct prêt : {lastCreatedLink}
              </span>
              <button
                type="button"
                onClick={() => handleCopyLink('latest', lastCreatedLink)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer shrink-0"
              >
                {copiedId === 'latest' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedId === 'latest' ? 'Copié' : 'Copier'}</span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* Liste des membres actifs */}
      <div className="space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Membres actifs ({team?.members?.length ?? 1})
        </div>

        {loading && !team ? (
          <div className="flex items-center gap-2 text-xs text-slate-400 py-3">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Chargement des membres de l’équipe...</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
            {(team?.members && team.members.length > 0
              ? team.members
              : [
                  {
                    id: currentUser?.id || 'owner',
                    email: currentUser?.email || '',
                    name: currentUser?.name || 'Propriétaire',
                    role: 'owner' as TeamRole,
                    roleLabel: TEAM_ROLE_LABELS.owner,
                    joinedAt: new Date().toISOString(),
                  },
                ]
            ).map((member) => {
              const isOwnerRow = member.role === 'owner';
              const isSelf = member.id === team?.currentUserId || member.id === currentUser?.id;
              return (
                <div
                  key={member.id}
                  className="p-3 sm:p-3.5 bg-white dark:bg-[#111622] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-extrabold text-xs shrink-0 ${
                        isOwnerRow
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-brand-100 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
                      }`}
                    >
                      {(member.name || member.email || 'U').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                        <span className="truncate">{member.name}</span>
                        {isSelf && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                            Vous
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {member.email}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {isOwnerRow ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                        <Crown className="w-3 h-3" />
                        <span>{TEAM_ROLE_LABELS.owner}</span>
                      </span>
                    ) : canManageTeam && !isSelf ? (
                      <>
                        <select
                          value={member.role}
                          disabled={busyId === member.id}
                          onChange={(e) => handleRoleChange(member.id, e.target.value as InvitableTeamRole)}
                          className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          {INVITABLE_ROLES.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busyId === member.id}
                          onClick={() => handleRevokeMember(member)}
                          title="Retirer de l'entreprise"
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                        >
                          {busyId === member.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800/60">
                        {member.roleLabel}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Invitations en attente (strictement réservé aux gestionnaires d'équipe) */}
      {canManageTeam && team && team.invitations.length > 0 && (
        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Invitations en attente ({team.invitations.length})</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-amber-200/70 dark:border-amber-900/50 rounded-2xl overflow-hidden">
            {team.invitations.map((inv) => {
              const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
                `Bonjour, je vous invite à rejoindre notre entreprise ${team.companyName} sur OMEGA FACTURE (rôle : ${inv.roleLabel}). Cliquez ici pour activer votre accès personnel : ${inv.inviteUrl}`
              )}`;
              return (
                <div
                  key={inv.id}
                  className="p-3 sm:p-3.5 bg-amber-50/30 dark:bg-amber-950/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {inv.email}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Rôle : <strong className="text-slate-700 dark:text-slate-200">{inv.roleLabel}</strong> • Valide 7 jours
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyLink(inv.id, inv.inviteUrl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-brand-500 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {copiedId === inv.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === inv.id ? 'Copié' : 'Copier lien'}</span>
                    </button>

                    <a
                      href={whatsappShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-[11px] font-bold cursor-pointer"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>

                    {canManageTeam && (
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={() => handleCancelInvitation(inv)}
                        title="Annuler l'invitation"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        {busyId === inv.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
