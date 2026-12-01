'use client';

import React from 'react';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import { HeroSection } from '@/components/landing/HeroSection';
import { HowItWorksSection } from '@/components/landing/HowItWorksSection';
import { ProductTourSection } from '@/components/landing/ProductTourSection';
import { ProblemSection } from '@/components/landing/ProblemSection';
import { FeaturesSection } from '@/components/landing/FeaturesSection';
import { RoiCalculator } from '@/components/landing/RoiCalculator';
import { PricingSection } from '@/components/landing/PricingSection';
import { TestimonialsSection } from '@/components/landing/TestimonialsSection';
import { FinalCTASection } from '@/components/landing/FinalCTASection';
import { LandingFooter } from '@/components/landing/LandingFooter';
import { BackToTopButton } from '@/components/landing/BackToTopButton';
import { WhatsAppSupportButton } from '@/components/landing/WhatsAppSupportButton';
import { useScrollReveal } from '@/components/landing/useScrollReveal';

export default function LandingPage() {
  useScrollReveal();

  return (
    <div className="landing-page min-h-screen">
      {/* 1. Navigation Sticky (sur mobile : menu déroulant à gauche avant le logo) */}
      <LandingNavbar />

      <main>
        {/* 2. Hero : Proposition de valeur, CTA compacts & Aperçu 3D / Simulateur compact */}
        <HeroSection />

        {/* 3. Comment ça marche : Prise en main immédiate en 3 étapes */}
        <HowItWorksSection />

        {/* 4. Visite Produit Interactive : Démonstration visuelle des 4 piliers */}
        <ProductTourSection />

        {/* 5. Problèmes vs Solution : Comparatif concret Excel/Papier vs OmegaFacture */}
        <ProblemSection />

        {/* 6. Fonctionnalités Clés UEMOA : OHADA, TVA, Mobile Money, Clients */}
        <FeaturesSection />

        {/* 7. Calculateur ROI & 4 Indicateurs 2×2 : Preuve chiffrée avant les tarifs */}
        <RoiCalculator />

        {/* 8. Tarifs Transparents en FCFA : Conversion directe après la preuve ROI */}
        <PricingSection />

        {/* 9. Preuve Sociale : Témoignages vérifiés d'entrepreneurs UEMOA */}
        <TestimonialsSection />

        {/* 10. Appel à l'Action Final + Assistance WhatsApp directe */}
        <FinalCTASection />
      </main>

      {/* 11. Pied de page complet */}
      <LandingFooter />

      {/* 12. Assistance WhatsApp flottante (+229 01 95 44 44 30) en bas à gauche */}
      <WhatsAppSupportButton />

      {/* 13. Bouton Retour en haut de page en bas à droite */}
      <BackToTopButton />
    </div>
  );
}
