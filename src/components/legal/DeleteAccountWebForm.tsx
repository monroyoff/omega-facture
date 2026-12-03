'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Session } from '@supabase/supabase-js';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  LogIn,
  Mail,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface DeleteResponsePayload {
  success?: boolean;
  message?: string;
  error?: string;
  reference?: string;
  requestedAt?: string;
  scheduledPurgeAt?: string;
}

const CONFIRMATION_KEYWORD = 'SUPPRIMER';

export function DeleteAccountWebForm() {
  const [session, setSession] = useState<Session | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [confirmation, setConfirmation] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    message: string;
    reference?: string;
    scheduledPurgeAt?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    try {
      const supabase = createClient();
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (active) {
            setSession(data.session ?? null);
            setLoadingSession(false);
          }
        })
        .catch(() => {
          if (active) {
            setSession(null);
            setLoadingSession(false);
          }
        });

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (active) {
          setSession(nextSession ?? null);
        }
      });
      unsubscribe = () => subscription.unsubscribe();
    } catch {
      if (active) {
        setSession(null);
        setLoadingSession(false);
      }
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const isConfirmed = confirmation.trim().toUpperCase() === CONFIRMATION_KEYWORD;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    if (!session?.access_token) {
      setErrorMsg('Votre session a expiré. Veuillez vous reconnecter puis réessayer.');
      return;
    }

    if (!isConfirmed) {
      setErrorMsg(`Veuillez saisir exactement le mot ${CONFIRMATION_KEYWORD} pour confirmer.`);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/account/delete-request', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          confirmation: CONFIRMATION_KEYWORD,
          reason: reason.trim() || undefined,
          source: 'web-suppression-donnees',
        }),
      });

      let payload: DeleteResponsePayload = {};
      try {
        payload = (await response.json()) as DeleteResponsePayload;
      } catch {
        payload = {};
      }

      if (!response.ok) {
        setErrorMsg(
          payload.error ||
            'Impossible de traiter votre demande actuellement. Vous pouvez nous écrire directement à contact@omegafacture.site.'
        );
        return;
      }

      setSuccessInfo({
        message:
          payload.message ||
          'Votre demande de suppression définitive de compte a bien été enregistrée et prise en compte. Un e-mail de confirmation vous sera adressé.',
        reference: payload.reference,
        scheduledPurgeAt: payload.scheduledPurgeAt,
      });
      setConfirmation('');
      setReason('');

      // Ferme proprement la session locale après confirmation côté serveur
      try {
        const supabase = createClient();
        await supabase.auth.signOut();
      } catch {
        // Ignore signOut failure after server deletion
      }
    } catch {
      setErrorMsg(
        'Erreur réseau lors de la transmission de votre demande. Vérifiez votre connexion ou contactez contact@omegafacture.site.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (successInfo) {
    return (
      <div className="p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-emerald-300">
              Demande de suppression confirmée
            </h3>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              {successInfo.message}
            </p>
            {successInfo.reference && (
              <p className="text-xs font-mono text-emerald-300/90">
                Référence : {successInfo.reference}
              </p>
            )}
            {successInfo.scheduledPurgeAt && (
              <p className="text-xs text-emerald-300/90">
                Purge définitive planifiée au plus tard le :{' '}
                <strong className="font-mono">
                  {new Date(successInfo.scheduledPurgeAt).toLocaleDateString('fr-FR', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </strong>
              </p>
            )}
          </div>
        </div>
        <div className="pt-2 flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors"
          >
            Retour à l&apos;accueil
          </Link>
        </div>
      </div>
    );
  }

  if (loadingSession) {
    return (
      <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-3 text-xs text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
        <span>Vérification de votre session OMEGA FACTURE...</span>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-white">
              Formulaire en ligne de suppression immédiate
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pour protéger votre compte contre toute suppression non autorisée, vous devez être connecté(e)
              afin de déclencher la suppression directement depuis cette page.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-colors shadow-lg shadow-indigo-600/20"
          >
            <LogIn className="w-4 h-4" />
            <span>Se connecter pour supprimer mon compte</span>
          </Link>

          <a
            href="mailto:contact@omegafacture.site?subject=%5BSUPPRESSION%20DE%20COMPTE%5D%20OMEGA%20FACTURE&body=Bonjour%2C%0A%0AJe%20demande%20la%20suppression%20d%C3%A9finitive%20de%20mon%20compte%20OMEGA%20FACTURE%20(com.omegafacture.billing)%20et%20des%20donn%C3%A9es%20associ%C3%A9es.%0A%0AAdresse%20email%20du%20compte%20%3A%20%0ANom%20de%20l'entreprise%20%3A%20%0A%0ACordialement."
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition-colors border border-slate-700"
          >
            <Mail className="w-4 h-4 text-rose-400" />
            <span>Demander par email (contact@omegafacture.site)</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="p-5 rounded-xl bg-rose-950/20 border border-rose-500/30 space-y-4"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-white">
            Supprimer définitivement le compte connecté
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Compte authentifié :{' '}
            <strong className="text-white font-mono">{session.user.email}</strong>. Cette action est
            irréversible et entraîne la fermeture définitive de votre accès ainsi que l&apos;effacement de
            vos données non soumises à conservation fiscale légale OHADA (10 ans).
          </p>
        </div>
      </div>

      <div>
        <label
          htmlFor="delete-account-reason"
          className="block text-xs font-medium text-slate-300 mb-1.5"
        >
          Motif de votre départ (facultatif)
        </label>
        <textarea
          id="delete-account-reason"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ex. : changement d'outil, fin d'activité..."
          className="w-full rounded-lg bg-slate-950/90 border border-slate-700 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500/60 focus:border-rose-500"
        />
      </div>

      <div>
        <label
          htmlFor="delete-account-confirmation"
          className="block text-xs font-medium text-slate-300 mb-1.5"
        >
          Tapez <code className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-mono">{CONFIRMATION_KEYWORD}</code> pour confirmer :
        </label>
        <input
          id="delete-account-confirmation"
          type="text"
          autoComplete="off"
          required
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          placeholder={CONFIRMATION_KEYWORD}
          className="w-full rounded-lg bg-slate-950/90 border border-slate-700 px-3 py-2 text-xs font-mono text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-rose-500/60 focus:border-rose-500"
        />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200"
        >
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="submit"
          disabled={!isConfirmed || submitting}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:bg-rose-900/50 disabled:text-rose-300/60 disabled:cursor-not-allowed text-white font-semibold text-xs transition-colors shadow-lg shadow-rose-600/20"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Traitement en cours...</span>
            </>
          ) : (
            <>
              <Trash2 className="w-4 h-4" />
              <span>Confirmer la suppression définitive</span>
            </>
          )}
        </button>

        <a
          href="mailto:contact@omegafacture.site?subject=%5BSUPPRESSION%20DE%20COMPTE%5D%20OMEGA%20FACTURE"
          className="text-xs text-slate-400 hover:text-indigo-300 underline"
        >
          Ou contacter le support : contact@omegafacture.site
        </a>
      </div>
    </form>
  );
}
