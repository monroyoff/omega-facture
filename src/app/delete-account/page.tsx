import type { Metadata } from 'next';
import SuppressionDonneesPage from '../suppression-donnees/page';

export const metadata: Metadata = {
  title: 'Suppression de Compte et de Données',
  description:
    "Procédure officielle pour supprimer votre compte OMEGA FACTURE (com.omegafacture.billing) et les données associées. Éditeur : MONROY Business Solutions.",
  alternates: {
    canonical: 'https://omegafacture.site/suppression-donnees',
  },
};

export default SuppressionDonneesPage;
