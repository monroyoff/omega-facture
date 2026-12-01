'use client';

import React from 'react';

export const WHATSAPP_SUPPORT_NUMBER = '2290195444430';
export const WHATSAPP_SUPPORT_DISPLAY = '+229 01 95 44 44 30';
export const WHATSAPP_SUPPORT_URL = `https://wa.me/${WHATSAPP_SUPPORT_NUMBER}?text=${encodeURIComponent(
  "Bonjour l'équipe OmegaFacture, je souhaite bénéficier de votre assistance."
)}`;

/**
 * Bouton flottant discret & professionnel d'Assistance WhatsApp (+229 01 95 44 44 30)
 * Positionné en bas à gauche (ne chevauche jamais BackToTopButton en bas à droite).
 */
export const WhatsAppSupportButton: React.FC = () => {
  return (
    <a
      href={WHATSAPP_SUPPORT_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Assistance WhatsApp OmegaFacture (${WHATSAPP_SUPPORT_DISPLAY})`}
      title={`Assistance WhatsApp : ${WHATSAPP_SUPPORT_DISPLAY}`}
      className="fixed bottom-5 left-4 sm:left-6 z-40 inline-flex items-center gap-2 px-3 py-2 sm:px-3.5 sm:py-2 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] active:scale-95 text-white shadow-lg shadow-emerald-600/30 border border-white/25 transition-all duration-200 group cursor-pointer touch-manipulation"
    >
      <span className="relative flex items-center justify-center">
        <svg
          className="w-4 h-4 fill-current shrink-0"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.46 0 .1 5.36.1 11.96c0 2.11.55 4.17 1.6 5.98L0 24l6.23-1.63a11.9 11.9 0 0 0 5.83 1.49h.01c6.6 0 11.96-5.36 11.96-11.96 0-3.19-1.24-6.19-3.51-8.42ZM12.07 21.84h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.7.97.99-3.61-.24-.37a9.87 9.87 0 0 1-1.51-5.28c0-5.46 4.44-9.9 9.9-9.9 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7.01c0 5.46-4.44 9.87-9.93 9.87Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
        </svg>
        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-white ring-2 ring-[#25D366] animate-pulse" />
      </span>
      <span className="text-[11px] sm:text-xs font-extrabold tracking-tight whitespace-nowrap">
        Assistance WhatsApp
      </span>
    </a>
  );
};
