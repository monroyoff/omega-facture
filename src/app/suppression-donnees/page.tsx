import React from 'react';
import Link from 'next/link';
import { Metadata } from 'next';
import {
  ArrowLeft,
  Trash2,
  ShieldCheck,
  Mail,
  AlertTriangle,
  CheckCircle,
  Clock,
  Smartphone,
} from 'lucide-react';
import { DeleteAccountWebForm } from '@/components/legal/DeleteAccountWebForm';

export const metadata: Metadata = {
  title: 'Suppression de Compte et de Données',
  description:
    "Procédure officielle pour supprimer votre compte OMEGA FACTURE (com.omegafacture.billing) et les données associées. Éditeur : MONROY Business Solutions.",
  alternates: {
    canonical: 'https://omegafacture.site/suppression-donnees',
  },
};

export default function SuppressionDonneesPage() {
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
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="mb-10 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-semibold mb-4">
            <Trash2 className="w-4 h-4" />
            <span>Conformité Google Play Store &amp; Protection des Données</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mb-3">
            Suppression de Compte &amp; Données Associées
          </h1>
          <p className="text-slate-400 text-sm max-w-2xl mx-auto">
            Procédure officielle de suppression de compte pour la plateforme web{' '}
            <a href="https://omegafacture.site" className="text-indigo-400 hover:underline">
              https://omegafacture.site
            </a>{' '}
            et l&apos;application mobile Android <strong className="text-white">OMEGA FACTURE</strong> (Package :{' '}
            <code className="text-indigo-400 font-mono text-xs">com.omegafacture.billing</code>), éditées par{' '}
            <strong className="text-white">MONROY Business Solutions</strong>.
          </p>
        </div>

        <div className="space-y-8 bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 sm:p-10 text-sm leading-relaxed text-slate-300 shadow-xl">
          {/* Section 1 : Introduction */}
          <section>
            <h2 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-400" />
              Engagement de transparence et droit à l&apos;effacement
            </h2>
            <p>
              Conformément au règlement Google Play sur la suppression des comptes et aux lois sur la protection des données
              personnelles, les utilisateurs de la marque <strong>OMEGA FACTURE</strong> (éditée par{' '}
              <strong>MONROY Business Solutions</strong>) peuvent demander à tout moment la suppression définitive de leur
              compte utilisateur et des données associées, depuis l&apos;application ou depuis le web.
            </p>
          </section>

          {/* Section 2 : Suppression directe en ligne (Formulaire client) */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-rose-400" />
              Option 1 : Suppression directe en ligne (Recommandé)
            </h2>
            <DeleteAccountWebForm />
          </section>

          {/* Section 3 : Parcours In-App + E-mail */}
          <section className="bg-slate-950/70 p-6 rounded-xl border border-slate-800 space-y-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-indigo-400" />
              Autres méthodes de suppression
            </h2>

            <div className="space-y-3">
              <div className="p-4 bg-slate-900 rounded-lg border border-slate-800">
                <div className="font-semibold text-white mb-1">
                  Option 2 : Depuis l&apos;application mobile ou web (In-App)
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Connectez-vous à votre espace OMEGA FACTURE, ouvrez{' '}
                  <strong className="text-white">Paramètres</strong> ➔{' '}
                  <strong className="text-white">Zone de danger</strong> ➔ cliquez sur{' '}
                  <strong className="text-rose-300">« Supprimer mon compte »</strong>, puis saisissez{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-800 text-rose-300 font-mono">SUPPRIMER</code> pour
                  confirmer la demande immédiate.
                </p>
              </div>

              <div className="p-4 bg-slate-900 rounded-lg border border-slate-800">
                <div className="font-semibold text-white mb-1 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-emerald-400" />
                  Option 3 : Par e-mail au support MONROY Business Solutions
                </div>
                <p className="text-xs text-slate-400 mb-2">
                  Si vous n&apos;avez plus accès à votre compte, adressez votre demande par e-mail depuis l&apos;adresse
                  associée à votre profil :
                </p>
                <div className="text-xs font-mono bg-slate-950 p-2.5 rounded border border-slate-800 text-indigo-300 space-y-1">
                  <div><strong>Destinataire :</strong> contact@omegafacture.site</div>
                  <div><strong>Objet :</strong> [SUPPRESSION DE COMPTE] OMEGA FACTURE</div>
                  <div><strong>Message :</strong> Je demande la suppression définitive de mon compte OMEGA FACTURE (com.omegafacture.billing) associé à l&apos;adresse [Votre Email].</div>
                </div>
                <div className="mt-3">
                  <a
                    href="mailto:contact@omegafacture.site?subject=%5BSUPPRESSION%20DE%20COMPTE%5D%20OMEGA%20FACTURE&body=Bonjour%2C%0A%0AJe%20demande%20la%20suppression%20d%C3%A9finitive%20de%20mon%20compte%20OMEGA%20FACTURE%20(com.omegafacture.billing)%20et%20des%20donn%C3%A9es%20associ%C3%A9es.%0A%0AAdresse%20email%20du%20compte%20%3A%20%0ANom%20de%20l'entreprise%20%3A%20%0A%0ACordialement."
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs transition-colors border border-slate-700"
                  >
                    <Mail className="w-3.5 h-3.5 text-rose-400" />
                    <span>Envoyer la demande par email (contact@omegafacture.site)</span>
                  </a>
                </div>
              </div>
            </div>
          </section>

          {/* Section 4 : Données supprimées immédiatement */}
          <section>
            <h2 className="text-base font-bold text-white mb-3 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-emerald-400" />
              Données supprimées immédiatement
            </h2>
            <p className="mb-2 text-xs sm:text-sm text-slate-300">
              Dès validation de votre demande, les données suivantes sont effacées de manière définitive et irréversible :
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-300 text-xs sm:text-sm">
              <li><strong>Identité et identifiants d&apos;accès :</strong> Nom, prénom, adresse e-mail de connexion, mot de passe chiffré et profil utilisateur.</li>
              <li><strong>Profil d&apos;entreprise et paramètres :</strong> Dénomination sociale, adresse, téléphone, logo, préfixes de numérotation et préférences.</li>
              <li><strong>Carnet de clients et contacts :</strong> Fiches clients, coordonnées et notes commerciales non liées à une pièce comptable légale scellée.</li>
              <li><strong>Catalogue produits et services :</strong> Articles, descriptions et grilles tarifaires.</li>
              <li><strong>Devis et factures au statut brouillon :</strong> Tous les documents non émis définitivement.</li>
              <li><strong>Accès équipe, invitations et sessions :</strong> Révocation immédiate de tous les jetons d&apos;authentification, invitations en attente et accès collaborateurs.</li>
            </ul>
          </section>

          {/* Section 5 : Pièces comptables archivées 10 ans (OHADA) */}
          <section>
            <h2 className="text-base font-bold text-white mb-3 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
              Pièces comptables archivées pendant 10 ans (Obligation légale OHADA)
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-slate-300 mb-2">
              Conformément à l&apos;Acte Uniforme OHADA relatif au Droit Comptable et à l&apos;Information Financière (SYSCOHADA)
              et aux législations fiscales UEMOA/CEMAC applicables, les pièces comptables justificatives doivent obligatoirement
              être conservées pendant une durée de <strong className="text-white">10 ans</strong> :
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-300 text-xs sm:text-sm">
              <li>
                <strong>Factures définitives émises/payées et avoirs comptables :</strong> Conservés en archive légale isolée,
                non accessible commercialement, pendant 10 ans à compter de la clôture de l&apos;exercice fiscal concerné.
              </li>
              <li>
                <strong>Preuves et journaux de transactions de paiement :</strong> Références de règlements et reçus
                d&apos;abonnement conservés pour répondre aux obligations comptables, fiscales et de lutte contre la fraude.
              </li>
            </ul>
            <p className="text-xs text-slate-400 mt-2">
              À l&apos;expiration du délai légal de 10 ans, ces archives comptables sont automatiquement et définitivement détruites.
            </p>
          </section>

          {/* Section 6 : Délai de traitement */}
          <section className="pt-4 border-t border-slate-800 flex items-center gap-3 text-xs sm:text-sm text-slate-400">
            <Clock className="w-5 h-5 text-indigo-400 flex-shrink-0" />
            <div>
              <strong className="text-white">Délai de traitement :</strong> Les demandes effectuées via le formulaire en ligne
              ou in-app révoquent vos accès immédiatement et planifient l&apos;effacement complet sous{' '}
              <strong className="text-white">30 jours maximum</strong> ; les demandes par e-mail à{' '}
              <a href="mailto:contact@omegafacture.site" className="text-indigo-400 hover:underline">
                contact@omegafacture.site
              </a>{' '}
              sont prises en charge sous <strong className="text-white">48 heures ouvrées</strong> avec confirmation écrite.
            </div>
          </section>
        </div>

        {/* Footer info */}
        <div className="mt-8 text-center text-xs text-slate-500">
          <p>
            © 2026 OMEGA FACTURE — MONROY Business Solutions (
            <a href="https://omegafacture.site" className="text-indigo-400 hover:underline">
              https://omegafacture.site
            </a>
            ). Tous droits réservés.
          </p>
          <p className="mt-1">
            <Link href="/politique-de-confidentialite" className="text-indigo-400 hover:underline">
              Consulter la Politique de Confidentialité
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
