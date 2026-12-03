'use client';

import React, { useState } from 'react';
import { Trash2, AlertTriangle, Loader2, CheckCircle2, ShieldAlert } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useInvoices } from '@/lib/store/invoice-context';

export const DeleteAccountCard: React.FC = () => {
  const { logout, showToast } = useInvoices();
  const [expanded, setExpanded] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDeleteRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (confirmation.trim().toUpperCase() !== 'SUPPRIMER') {
      setError('Veuillez saisir exactement le mot SUPPRIMER pour confirmer.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }

      const res = await fetch('/api/account/delete-request', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          confirmation: confirmation.trim().toUpperCase(),
          reason: reason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Impossible de traiter la demande.');
        return;
      }

      setDoneMessage(data.message);
      showToast({
        kind: 'info',
        title: 'Suppression enregistrée',
        message: 'Votre demande de suppression de compte est confirmée. Déconnexion en cours...',
        duration: 5000,
      });

      setTimeout(() => {
        logout();
      }, 2500);
    } catch {
      setError('Erreur réseau lors de la demande de suppression.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-[#111622] rounded-2xl border border-rose-200 dark:border-rose-900/60 p-5 sm:p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-rose-700 dark:text-rose-400">
              Zone de danger — Supprimer mon compte
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              Vous pouvez demander à tout moment la suppression définitive de votre compte OMEGA FACTURE et de vos données personnelles (effacement complet sous 30 jours maximum). Conformément à l’Acte Uniforme OHADA, les factures comptables déjà émises font l’objet d’un archivage légal de 10 ans.
            </p>
          </div>
        </div>

        {!expanded && !doneMessage && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-bold transition-colors shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Supprimer mon compte</span>
          </button>
        )}
      </div>

      {doneMessage && (
        <div className="mt-4 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{doneMessage}</span>
        </div>
      )}

      {expanded && !doneMessage && (
        <form onSubmit={handleDeleteRequest} className="mt-5 pt-5 border-t border-rose-100 dark:border-rose-900/40 space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Cette action est irréversible après le délai de 30 jours et entraîne la déconnexion immédiate de votre session.
            </span>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Motif (optionnel)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex : Fin d’activité, changement d’outil..."
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Tapez <span className="font-mono text-rose-600 dark:text-rose-400">SUPPRIMER</span> pour confirmer :
            </label>
            <input
              type="text"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder="SUPPRIMER"
              required
              className="w-full px-3.5 py-2.5 text-xs font-mono uppercase rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500 outline-none"
            />
          </div>

          {error && (
            <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setExpanded(false);
                setConfirmation('');
                setError(null);
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading || confirmation.trim().toUpperCase() !== 'SUPPRIMER'}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              <span>Confirmer la suppression définitive</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
