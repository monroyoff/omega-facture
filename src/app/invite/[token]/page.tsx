'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Building2,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  ArrowRight,
  Loader2,
  Mail,
  User,
  Lock,
} from 'lucide-react';
import { useInvoices } from '@/lib/store/invoice-context';

interface InvitePreview {
  valid: boolean;
  companyId: string;
  companyName: string;
  email: string;
  role: string;
  roleLabel: string;
  roleDescription: string;
  invitedByName: string;
  expiresAt: string;
}

export default function AcceptInvitationPage() {
  const params = useParams();
  const router = useRouter();
  const { login, showToast } = useInvoices();

  const token = typeof params?.token === 'string' ? params.token : Array.isArray(params?.token) ? params.token[0] : '';

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [joinedSuccess, setJoinedSuccess] = useState(false);

  useEffect(() => {
    if (!token) {
      setErrorMsg('Lien d’invitation incomplet.');
      setLoading(false);
      return;
    }

    const verify = async () => {
      try {
        const res = await fetch(`/api/team/invite/${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json?.valid) {
          setInvite(json as InvitePreview);
        } else {
          setErrorMsg(json?.error || 'Cette invitation est invalide ou a expiré.');
        }
      } catch {
        setErrorMsg('Impossible de vérifier cette invitation pour le moment.');
      } finally {
        setLoading(false);
      }
    };

    verify();
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;

    setFormError('');
    if (!firstName.trim()) {
      setFormError('Veuillez renseigner votre prénom.');
      return;
    }
    if (password.trim().length < 8) {
      setFormError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/team/invite/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          password: password.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok || !json?.success) {
        setFormError(json?.error || 'Impossible de finaliser votre inscription.');
        return;
      }

      setJoinedSuccess(true);

      // Connexion automatique directe dans l'entreprise partagée
      const loginResult = await login(invite.email, password.trim());
      if (loginResult.success) {
        showToast({
          title: `Bienvenue chez ${invite.companyName} ! 🎉`,
          message: `Vous êtes connecté en tant que ${invite.roleLabel}.`,
          kind: 'success',
          duration: 5000,
        });
        router.replace('/dashboard');
      } else {
        router.replace('/login');
      }
    } catch {
      setFormError('Erreur réseau. Veuillez réessayer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#070a0f] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#111622] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xl overflow-hidden">
        {/* Header marque */}
        <div className="bg-gradient-to-br from-[#0b1329] to-slate-900 p-6 text-center text-white">
          <Link href="/" className="inline-flex items-center gap-2.5 justify-center mb-3">
            <img
              src="/icons/logo-shield.png"
              alt="OmegaFacture"
              className="w-9 h-9 rounded-xl shadow-md"
            />
            <span className="text-lg font-black tracking-tight">OmegaFacture</span>
          </Link>
          <p className="text-xs text-slate-300">
            Invitation Collaborateur • Espace Entreprise Centralisé
          </p>
        </div>

        <div className="p-6">
          {loading ? (
            <div className="py-10 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-brand-600 animate-spin mx-auto" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Vérification de votre invitation en cours...
              </p>
            </div>
          ) : errorMsg || !invite ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Invitation non disponible
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  {errorMsg}
                </p>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs transition-all"
              >
                <span>Aller à la connexion</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : joinedSuccess ? (
            <div className="py-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h1 className="text-base font-extrabold text-slate-900 dark:text-white">
                Accès activé pour {invite.companyName} !
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Redirection vers votre espace de travail partagé...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
              {/* Carte récapitulatif de l'entreprise & rôle */}
              <div className="p-4 rounded-2xl bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200/80 dark:border-brand-800/60 space-y-2">
                <div className="flex items-center gap-2 text-xs text-brand-700 dark:text-brand-300 font-bold">
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>{invite.invitedByName} vous invite à rejoindre :</span>
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white">
                  {invite.companyName}
                </div>
                <div className="flex items-start gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">
                      Rôle : {invite.roleLabel}
                    </span>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                      {invite.roleDescription}
                    </p>
                  </div>
                </div>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                  Email professionnel invité
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={invite.email}
                    disabled
                    className="w-full pl-9 pr-3 py-2.5 text-xs bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-500 font-semibold cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                    Prénom *
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Ex: Nadia"
                      className="w-full pl-8 pr-3 py-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                    Nom
                  </label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Ex: Mensah"
                    className="w-full px-3 py-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                  Mot de passe personnel *
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 caractères"
                    className="w-full pl-9 pr-10 py-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Si vous avez déjà un compte OmegaFacture avec cet email, saisissez votre mot de passe existant.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-brand-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Connexion à {invite.companyName}...</span>
                  </>
                ) : (
                  <>
                    <span>Rejoindre {invite.companyName}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
