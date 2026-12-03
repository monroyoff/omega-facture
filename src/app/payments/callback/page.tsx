'use client';

import React, { Suspense, useEffect, useState, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  ArrowRight,
  LayoutDashboard,
  Crown,
  ShieldCheck,
  FilePlus,
  Loader2,
  Check,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { useInvoices, SUBSCRIPTION_PLANS } from '@/lib/store/invoice-context';
import { createClient } from '@/lib/supabase/client';
import { SubscriptionPlan } from '@/lib/types';
import { formatFCFA } from '@/lib/money/format';

function PaymentCallbackContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || searchParams.get('invoice_token') || '';
  const transactionId = searchParams.get('id') || searchParams.get('transaction_id') || '';
  const paramPlan = searchParams.get('plan') || '';

  const { currentUser, refreshData, showToast } = useInvoices();
  const [loading, setLoading] = useState(true);
  const [activePlan, setActivePlan] = useState<SubscriptionPlan>('pro');
  const [confirmed, setConfirmed] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const hasProcessedRef = useRef(false);

  const verifyPaymentOnServer = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    let pendingTxId = transactionId;
    let targetPlan: SubscriptionPlan =
      paramPlan === 'business' || paramPlan === 'pro' ? (paramPlan as SubscriptionPlan) : 'pro';

    try {
      const rawPending = localStorage.getItem('facturo:v1:pending_upgrade');
      if (rawPending) {
        const parsed = JSON.parse(rawPending);
        if (parsed.plan === 'business' || parsed.plan === 'pro') {
          targetPlan = parsed.plan;
        }
        if (!pendingTxId && parsed.transactionId) {
          pendingTxId = String(parsed.transactionId);
        }
      }
    } catch {
      // ignore localStorage parse error
    }

    setActivePlan(targetPlan);

    if (!pendingTxId && !token) {
      setErrorMessage('Aucune référence de transaction trouvée. Si vous venez de payer, vérifiez votre tableau de bord ou réessayez.');
      setConfirmed(false);
      setLoading(false);
      return;
    }

    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }

      const verifyEndpoint = pendingTxId
        ? '/api/payments/fedapay/verify'
        : '/api/payments/paydunya/verify';

      const verifyRes = await fetch(verifyEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          transactionId: pendingTxId || undefined,
          token: token || undefined,
        }),
      });

      const verifyData = await verifyRes.json();

      if (!verifyRes.ok || !verifyData.success) {
        setConfirmed(false);
        setErrorMessage(
          verifyData.error ||
            'La transaction n’est pas encore confirmée par la passerelle de paiement.'
        );
        setLoading(false);
        return;
      }

      const serverPlan: SubscriptionPlan =
        verifyData.plan === 'business' || verifyData.plan === 'pro'
          ? (verifyData.plan as SubscriptionPlan)
          : targetPlan;

      setActivePlan(serverPlan);
      try {
        localStorage.removeItem('facturo:v1:pending_upgrade');
      } catch {}

      // Synchronisation autoritaire depuis Supabase (jamais de promotion locale non vérifiée)
      await refreshData();

      showToast({
        title: `Paiement Validé • ${SUBSCRIPTION_PLANS[serverPlan].name} Actif !`,
        message: 'Votre abonnement a été vérifié par le serveur et activé instantanément.',
        kind: 'success',
        duration: 6000,
      });

      setConfirmed(true);
    } catch {
      setConfirmed(false);
      setErrorMessage('Erreur réseau lors de la vérification serveur du paiement. Aucun frais supplémentaire ne sera débité.');
    } finally {
      setLoading(false);
    }
  }, [paramPlan, refreshData, showToast, token, transactionId]);

  useEffect(() => {
    if (hasProcessedRef.current) return;
    hasProcessedRef.current = true;
    verifyPaymentOnServer();
  }, [verifyPaymentOnServer]);

  const planInfo = SUBSCRIPTION_PLANS[activePlan] || SUBSCRIPTION_PLANS.pro;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070a0f] flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white dark:bg-[#111622] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-2xl text-center relative overflow-hidden">
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-80 bg-brand-600/15 rounded-full blur-[90px] pointer-events-none" />

        {loading ? (
          <div className="py-12 space-y-4">
            <Loader2 className="w-12 h-12 text-brand-600 animate-spin mx-auto" />
            <h2 className="text-xl font-black text-slate-900 dark:text-white">
              Vérification sécurisée de votre règlement...
            </h2>
            <p className="text-xs text-slate-500">
              Contrôle en temps réel auprès de la passerelle de paiement et synchronisation de votre compte.
            </p>
          </div>
        ) : !confirmed ? (
          <div className="py-6 space-y-5">
            <div className="w-20 h-20 mx-auto rounded-3xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-10 h-10 stroke-[2.2]" />
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              Paiement non encore confirmé
            </h1>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {errorMessage || 'Votre règlement n’a pas encore été validé par l’opérateur Mobile Money.'}
            </p>

            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={verifyPaymentOnServer}
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm shadow-lg shadow-brand-600/30 transition-all cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Vérifier à nouveau le paiement</span>
              </button>

              <Link
                href="/dashboard"
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm transition-all cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>Retour au tableau de bord</span>
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="w-20 h-20 mx-auto rounded-3xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-5 shadow-lg shadow-emerald-500/10">
              <CheckCircle2 className="w-10 h-10 stroke-[2.5]" />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 text-xs font-bold mb-3 border border-emerald-200/80 dark:border-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Règlement Vérifié &amp; Scellé Serveur</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight mb-2">
              Bienvenue sur le {planInfo.name} !
            </h1>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-6">
              Votre compte <strong className="text-brand-600 dark:text-brand-400 font-bold">{currentUser?.organization || 'OMEGA FACTURE'}</strong> est désormais opérationnel sans aucune limite de facturation.
            </p>

            <div className="mb-6 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-left">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200/60 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500">
                    <Crown className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                      {planInfo.name} • Actif
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Zone UEMOA • {formatFCFA(planInfo.priceFCFA)} / mois
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  Activé
                </span>
              </div>

              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 stroke-[2.5]" />
                  <span>Factures &amp; Devis <strong>illimités</strong> (limite levée)</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 stroke-[2.5]" />
                  <span>Relances par <strong>WhatsApp &amp; Email</strong></span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 stroke-[2.5]" />
                  <span>Rapports financiers, exports PDF &amp; tableurs comptables</span>
                </li>
              </ul>
            </div>

            {(transactionId || token) && (
              <div className="mb-6 p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/40 text-[11px] text-slate-500 font-mono flex items-center justify-between">
                <span>Réf. Paiement :</span>
                <span className="font-bold text-slate-700 dark:text-slate-300">
                  {transactionId ? `FedaPay #${transactionId}` : `${token.slice(0, 18)}...`}
                </span>
              </div>
            )}

            <div className="space-y-3">
              <Link
                href="/dashboard"
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-brand-600 hover:bg-brand-700 active:scale-95 text-white font-bold text-sm shadow-lg shadow-brand-600/30 transition-all cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>Accéder à mon tableau de bord</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                href="/dashboard?create=invoice"
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm transition-all cursor-pointer"
              >
                <FilePlus className="w-4 h-4" />
                <span>Créer une facture illimitée</span>
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function PaymentCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 dark:bg-[#070a0f] flex items-center justify-center">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
            <span>Chargement de la confirmation de paiement...</span>
          </div>
        </div>
      }
    >
      <PaymentCallbackContent />
    </Suspense>
  );
}
