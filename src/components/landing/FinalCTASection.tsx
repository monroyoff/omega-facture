'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, MessageCircle } from 'lucide-react';
import { GooglePlayBadge } from '@/components/common/GooglePlayBadge';
import { WHATSAPP_SUPPORT_URL } from './WhatsAppSupportButton';

export const FinalCTASection: React.FC = () => {
  return (
    <section className="py-14 sm:py-16 bg-brand-dark text-white relative overflow-hidden" data-purpose="final-call-to-action">
      {/* Ambient Glow Behind CTA */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-brand-600 rounded-full blur-[140px] opacity-25 pointer-events-none" />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
        <h2 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight mb-4">
          Rejoignez les entrepreneurs qui{' '}
          <span className="text-brand-400">facturent comme des pros.</span>
        </h2>
        <p className="text-gray-300 text-sm sm:text-base max-w-xl mx-auto mb-7 leading-relaxed">
          Prêt à dire adieu aux retards de paiement et aux tracas administratifs ? Commencez gratuitement aujourd’hui sans engagement.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Link
            href="/register"
            className="hero-cta-button inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full font-bold text-xs cursor-pointer group bg-brand-600 hover:bg-brand-700 text-white shadow-md shadow-brand-600/30 transition-all"
          >
            <span>Commencer gratuitement</span>
            <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>

          <a
            href={WHATSAPP_SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full font-bold text-xs cursor-pointer bg-[#25D366] hover:bg-[#1ebe5d] text-white shadow-md shadow-emerald-600/25 transition-all"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Assistance WhatsApp</span>
          </a>

          <GooglePlayBadge variant="compact" />
        </div>

        <p className="text-[11px] text-gray-400 mt-4">
          Pas de carte bancaire requise • Configuration en 2 minutes • Support WhatsApp : +229 01 95 44 44 30
        </p>
      </div>
    </section>
  );
};
