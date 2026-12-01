'use client';

import React, { useState, useEffect } from 'react';
import { ArrowUp } from 'lucide-react';

export const BackToTopButton: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      // Afficher le bouton dès que l'utilisateur défile à plus de 350px
      setVisible(window.scrollY > 350);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  return (
    <button
      type="button"
      onClick={scrollToTop}
      className={`fixed bottom-5 right-4 sm:right-6 z-40 p-2.5 sm:px-3 sm:py-2 rounded-full bg-brand-600 hover:bg-brand-700 active:scale-95 text-white shadow-lg shadow-brand-600/30 border border-brand-400/40 backdrop-blur-md transition-all duration-300 flex items-center gap-1.5 group cursor-pointer touch-manipulation ${
        visible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-6 pointer-events-none'
      }`}
      title="Remonter en haut de la page"
      aria-label="Remonter en haut de la page"
    >
      <div className="w-5 h-5 flex items-center justify-center">
        <ArrowUp className="w-4 h-4 sm:w-5 sm:h-5 transition-transform duration-300 group-hover:-translate-y-1" />
      </div>
      <span className="text-xs font-black tracking-wide hidden sm:inline">
        Haut de page
      </span>
    </button>
  );
};
