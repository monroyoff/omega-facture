import React from 'react';
import Link from 'next/link';
import { Metadata } from 'next';
import { ArrowLeft, ShieldCheck, Lock, Database, UserCheck, Mail } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Politique de Confidentialité',
  description:
    "Politique de confidentialité et protection des données personnelles de la plateforme web et de l'application mobile OMEGA FACTURE (com.omegafacture.billing), éditée par MONROY Business Solutions.",
  alternates: {
    canonical: 'https://omegafacture.site/politique-de-confidentialite',
  },
};

export default function PolitiqueConfidentialitePage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Retour à l&apos;accueil</span>
          </Link>
          <div className="flex items-center gap-2">
            <img
              src="/icons/logo-shield.png"
              alt="OMEGA FACTURE"
              className="w-8 h-8 rounded-lg object-cover shadow-lg shadow-indigo-600/30 ring-1 ring-white/15"
            />
            <span className="font-bold text-white tracking-tight">OMEGA FACTURE</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="mb-10 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold mb-4">
            <ShieldCheck className="w-4 h-4" />
            <span>Conformité Réglementaire &amp; Protection des Données</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mb-3">
            Politique de Confidentialité
          </h1>
          <p className="text-slate-400 text-sm max-w-2xl mx-auto">
            Dernière mise à jour : 3 décembre 2026. Cette politique régit l&apos;utilisation de la plateforme web{' '}
            <a href="https://omegafacture.site" className="text-indigo-400 hover:underline">
              https://omegafacture.site
            </a>{' '}
            et de l&apos;application mobile Android <strong className="text-white">OMEGA FACTURE</strong> (Package :{' '}
            <code className="text-indigo-400 font-mono text-xs">com.omegafacture.billing</code>), éditées par{' '}
            <strong className="text-white">MONROY Business Solutions</strong>.
          </p>
        </div>

        <div className="space-y-8 bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 sm:p-10 text-sm leading-relaxed text-slate-300 shadow-xl">
          {/* Section 1 */}
          <section>
            <h2 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-indigo-600/20 text-indigo-400 inline-flex items-center justify-center text-xs font-black">1</span>
              Responsable du Traitement
            </h2>
            <p>
              La plateforme web (<a href="https://omegafacture.site" className="text-indigo-400 hover:underline">https://omegafacture.site</a>) et
              l&apos;application mobile Android <strong>OMEGA FACTURE</strong> (<code className="text-indigo-400 font-mono text-xs">com.omegafacture.billing</code>) sont
              éditées par <strong>MONROY Business Solutions</strong> sous la marque commerciale <strong>OMEGA FACTURE</strong>.
              Nous nous engageons à garantir la confidentialité, l&apos;intégrité et la sécurité des données personnelles et professionnelles
              de nos utilisateurs, conformément aux législations applicables dans l&apos;espace UEMOA/OHADA et aux standards internationaux
              de protection des données.
            </p>
          </section>

          {/* Section 2 */}
          <section>
            <h2 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-indigo-600/20 text-indigo-400 inline-flex items-center justify-center text-xs font-black">2</span>
              Données Collectées
            </h2>
            <p className="mb-3">
              Dans le cadre de l&apos;utilisation de notre service de facturation, de devis et de suivi financier, nous collectons
              les données strictement nécessaires au fonctionnement de l&apos;application :
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
              <li><strong>Données de compte :</strong> Nom, prénom, adresse e-mail professionnelle, mot de passe chiffré.</li>
              <li><strong>Données de l&apos;entreprise :</strong> Dénomination sociale, adresse géographique, téléphone professionnel, identifiant fiscal unique (IFU au Bénin, NCC en Côte d&apos;Ivoire, NINEA au Sénégal, NIF), logo d&apos;entreprise.</li>
              <li><strong>Données de facturation et de clientèle :</strong> Coordonnées des clients de l&apos;utilisateur (nom, e-mail, téléphone, identifiant fiscal), libellés des prestations/produits, montants des devis, factures et avoirs, dates d&apos;échéance, statuts et preuves de paiement.</li>
              <li><strong>Informations techniques :</strong> Version de l&apos;application, type de système (Web / Android), jetons de session d&apos;authentification et journaux de sécurité anti-fraude.</li>
            </ul>
          </section>

          {/* Section 3 */}
          <section>
            <h2 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-indigo-600/20 text-indigo-400 inline-flex items-center justify-center text-xs font-black">3</span>
              Finalité du Traitement des Données
            </h2>
            <p className="mb-2">Les informations collectées ont pour finalités exclusives :</p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
              <li>La création, l&apos;édition, l&apos;export PDF/CSV et le suivi des factures, avoirs et devis commerciaux.</li>
              <li>La synchronisation multi-appareils sécurisée de votre espace de facturation.</li>
              <li>L&apos;émission de reçus de paiement et la gestion des abonnements professionnels de votre organisation.</li>
              <li>L&apos;envoi de relances de facturation par e-mail ou WhatsApp à l&apos;initiative expresse de l&apos;utilisateur.</li>
              <li>Le support client, la sécurité des accès et la maintenance technique du service.</li>
            </ul>
          </section>

          {/* Section 4 */}
          <section>
            <h2 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
              <Lock className="w-5 h-5 text-indigo-400" />
              Sécurité et Confidentialité des Données
            </h2>
            <p>
              <strong>MONROY Business Solutions</strong> met en œuvre des mesures techniques et organisationnelles strictes :
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                <div className="font-semibold text-white mb-1">Chiffrement en transit</div>
                <div className="text-xs text-slate-400">
                  Toutes les communications entre votre appareil et nos serveurs transitent exclusivement en HTTPS / TLS chiffré (trafic non chiffré interdit).
                </div>
              </div>
              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                <div className="font-semibold text-white mb-1">Isolation stricte (RLS)</div>
                <div className="text-xs text-slate-400">
                  Les données de chaque entreprise sont isolées par des politiques PostgreSQL Row-Level Security et des contrôles d&apos;accès serveur.
                </div>
              </div>
            </div>
          </section>

          {/* Section 5 */}
          <section>
            <h2 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
              <Database className="w-5 h-5 text-indigo-400" />
              Partage, Sous-Traitants et Conservation
            </h2>
            <p>
              <strong>MONROY Business Solutions (OMEGA FACTURE) ne vend, ne loue, ni ne cède aucune donnée personnelle ou financière à des tiers à des fins publicitaires.</strong>
            </p>
            <p className="mt-2">
              Les données ne sont traitées que par nos sous-traitants d&apos;infrastructure indispensables au service : hébergement applicatif
              et base de données sécurisée (Supabase / PostgreSQL, Vercel) ainsi que les prestataires de paiement agréés (FedaPay, PayDunya)
              lorsque vous réglez un abonnement web. Les pièces comptables définitives (factures émises/payées et justificatifs de paiement)
              sont conservées pendant 10 ans conformément aux obligations légales comptables OHADA.
            </p>
          </section>

          {/* Section 6 */}
          <section>
            <h2 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-indigo-400" />
              Vos Droits et Suppression de Compte
            </h2>
            <p>
              Conformément à la réglementation sur la protection des données et aux exigences Google Play, vous disposez d&apos;un droit
              d&apos;accès, de rectification, de portabilité et de suppression définitive de votre compte et de vos données personnelles.
            </p>
            <p className="mt-2">
              Vous pouvez supprimer votre compte directement depuis l&apos;application via{' '}
              <strong className="text-white">Paramètres ➔ Zone de danger ➔ Supprimer mon compte</strong>, utiliser le formulaire web dédié sur{' '}
              <Link href="/suppression-donnees" className="text-indigo-400 font-semibold underline hover:text-indigo-300">
                https://omegafacture.site/suppression-donnees
              </Link>{' '}
              ou nous écrire à{' '}
              <a href="mailto:contact@omegafacture.site" className="text-indigo-400 font-semibold underline hover:text-indigo-300">
                contact@omegafacture.site
              </a>. Le traitement des demandes manuelles est effectué sous un délai maximal de 48 heures ouvrées.
            </p>
          </section>

          {/* Section 7 */}
          <section className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="text-white font-semibold flex items-center gap-2">
                <Mail className="w-4 h-4 text-indigo-400" />
                Contact &amp; Délégué à la Protection des Données — MONROY Business Solutions
              </div>
              <p className="text-xs text-slate-400 mt-1">
                E-mail :{' '}
                <a href="mailto:contact@omegafacture.site" className="text-indigo-400 hover:underline">
                  contact@omegafacture.site
                </a>{' '}
                | Site web :{' '}
                <a href="https://omegafacture.site" className="text-indigo-400 hover:underline">
                  https://omegafacture.site
                </a>{' '}
                | Package Android : <code className="text-indigo-300 font-mono">com.omegafacture.billing</code>
              </p>
            </div>
            <Link
              href="/"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition-colors"
            >
              Retour à OMEGA FACTURE
            </Link>
          </section>
        </div>

        <div className="mt-8 text-center text-xs text-slate-500">
          <p>© 2026 OMEGA FACTURE — MONROY Business Solutions. Tous droits réservés.</p>
          <p className="mt-1">
            <Link href="/suppression-donnees" className="text-indigo-400 hover:underline">
              Procédure de suppression de compte et de données
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
