'use client';

import React, { useState, useRef } from 'react';
import { X, User, Building, Mail, Phone, ShieldCheck, Check, Camera, Upload, Trash2 } from 'lucide-react';
import { useInvoices } from '@/lib/store/invoice-context';
import { Client } from '@/lib/types';
import { SUPPORTED_COUNTRIES, findUemoaCountry } from '@/lib/tax/uemoa-tax';

interface NewClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onClientCreated?: (newClient: Client) => void;
  clientToEdit?: Client | null;
  onSuccess?: (message: string) => void;
}

/**
 * Compresse une image importée en JPEG ≤ maxSize px (512px) via Canvas
 * pour limiter le poids en localStorage et Supabase.
 */
function compressImageToJpeg(file: File, maxSize = 512, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture du fichier image impossible.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ''));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxSize || height > maxSize) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * maxSize) / width));
            width = maxSize;
          } else {
            width = Math.max(1, Math.round((width * maxSize) / height));
            height = maxSize;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function formatTaxIdForCountry(raw: string, countryNameOrCode: string): string | undefined {
  const clean = raw.trim();
  if (!clean) return undefined;
  const profile = findUemoaCountry(countryNameOrCode);
  // Préfixer "IFU " UNIQUEMENT pour le Bénin
  if (profile.code === 'BJ' && !clean.toUpperCase().startsWith('IFU')) {
    return `IFU ${clean}`;
  }
  return clean;
}

export const NewClientModal: React.FC<NewClientModalProps> = ({
  isOpen,
  onClose,
  onClientCreated,
  clientToEdit,
  onSuccess,
}) => {
  const { addClient, updateClient, deleteClient, showToast, userCountry, currentUser } = useInvoices();
  const defaultCountryName = findUemoaCountry(userCountry || currentUser?.country || 'Bénin').name;

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState(defaultCountryName);
  const [taxId, setTaxId] = useState('');
  const [avatar, setAvatar] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const initKeyRef = useRef<string | null>(null);

  // Initialiser uniquement à l'ouverture ou au changement d'ID client (évite les resets au sync 60s)
  React.useEffect(() => {
    if (!isOpen) {
      initKeyRef.current = null;
      return;
    }
    const nextKey = clientToEdit ? `edit:${clientToEdit.id}` : 'new';
    if (initKeyRef.current === nextKey) return;
    initKeyRef.current = nextKey;
    setShowDeleteConfirm(false);

    if (clientToEdit) {
      const cliCountry = clientToEdit.country
        ? findUemoaCountry(clientToEdit.country).name
        : defaultCountryName;
      setName(clientToEdit.name || '');
      setCompany(clientToEdit.company || '');
      setEmail(clientToEdit.email || '');
      setPhone(clientToEdit.phone || '');
      setCity(clientToEdit.city || '');
      setCountry(cliCountry);
      setTaxId(
        clientToEdit.taxId
          ? findUemoaCountry(cliCountry).code === 'BJ'
            ? clientToEdit.taxId.replace(/^IFU\s*/i, '')
            : clientToEdit.taxId
          : ''
      );
      setAvatar(clientToEdit.avatar || '');
    } else {
      setName('');
      setCompany('');
      setEmail('');
      setPhone('');
      setCity('');
      setCountry(defaultCountryName);
      setTaxId('');
      setAvatar('');
    }
  }, [clientToEdit, isOpen, defaultCountryName]);

  if (!isOpen) return null;

  const selectedCountryProfile = findUemoaCountry(country);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToJpeg(file, 512, 0.82);
      setAvatar(compressed);
    } catch {
      showToast({
        title: 'Erreur image',
        message: 'Impossible de traiter cette image. Veuillez réessayer.',
        kind: 'warning',
        duration: 3500,
      });
    }
  };

  const avatarPresets = [
    { label: '👔 Dirigeant', url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160&auto=format&fit=crop&q=80' },
    { label: '👩‍💼 Directrice', url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=160&auto=format&fit=crop&q=80' },
    { label: '👨‍💼 Manager', url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=160&auto=format&fit=crop&q=80' },
    { label: '👩‍💻 Consultante', url: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=160&auto=format&fit=crop&q=80' },
    { label: '🏢 Entreprise', url: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=160&auto=format&fit=crop&q=80' },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !company.trim()) {
      showToast({
        title: 'Champs requis',
        message: 'Veuillez renseigner le nom du contact et la société.',
        kind: 'warning',
        duration: 4000,
      });
      return;
    }

    const payload = {
      name: name.trim(),
      company: company.trim(),
      email: email.trim(),
      phone: phone.trim(),
      city: city.trim(),
      country: country.trim() || defaultCountryName,
      taxId: formatTaxIdForCountry(taxId, country || defaultCountryName),
      avatar: avatar.trim() || undefined,
    };

    if (clientToEdit) {
      updateClient(clientToEdit.id, payload);
      showToast({
        title: 'Client modifié avec succès',
        message: `Fiche de ${payload.company} (${payload.name}) mise à jour.`,
        kind: 'update',
        duration: 4000,
      });
      onSuccess?.('Modification enregistrée');
      onClose();
      return;
    }

    const created = addClient(payload);

    showToast({
      title: 'Nouveau client enregistré avec succès',
      message: `${payload.company} (${payload.name}) ajouté au carnet d’adresses.`,
      kind: 'success',
      duration: 4000,
    });
    onClientCreated?.(created);
    onSuccess?.('Nouveau client enregistré avec succès !');
    onClose();
  };

  const handleDeleteClient = () => {
    if (!clientToEdit) return;
    deleteClient?.(clientToEdit.id);
    showToast({
      title: 'Client supprimé !',
      message: `La fiche client de "${clientToEdit.company || clientToEdit.name}" a été définitivement supprimée.`,
      kind: 'delete',
      duration: 4000,
    });
    setShowDeleteConfirm(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-lg bg-white dark:bg-[#111622] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 flex items-center justify-center">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                {clientToEdit ? 'Modifier la Fiche Client' : 'Ajouter un Nouveau Client'}
              </h3>
              <p className="text-xs text-slate-400">
                {clientToEdit
                  ? 'Mettre à jour les coordonnées et identifiants fiscaux'
                  : 'Coordonnées et identification fiscale pour la facturation'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-xl text-slate-400 hover:text-slate-600 active:text-slate-900 hover:bg-slate-100 active:bg-slate-200 dark:hover:text-slate-200 dark:hover:bg-slate-800 dark:active:bg-slate-700 transition-all active:scale-95 cursor-pointer touch-manipulation shrink-0"
            aria-label="Fermer la fiche client"
          >
            <X className="w-5 h-5 pointer-events-none" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Photo de profil / Avatar du Client */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center gap-3.5">
              <div className="relative w-14 h-14 rounded-2xl overflow-hidden bg-brand-50 dark:bg-brand-950/40 border border-slate-200 dark:border-slate-700 shrink-0 group">
                {avatar ? (
                  <>
                    <img src={avatar} alt="Photo profil" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setAvatar('')}
                      className="absolute inset-0 bg-black/60 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Supprimer la photo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                    <Camera className="w-6 h-6" />
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-750 cursor-pointer transition-colors shadow-2xs">
                    <Upload className="w-3.5 h-3.5 text-brand-600" />
                    <span>{avatar ? 'Changer la photo...' : 'Ajouter une photo...'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                  </label>
                  {avatar && (
                    <button
                      type="button"
                      onClick={() => setAvatar('')}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      Supprimer
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-slate-400">
                  Compression JPEG ≤ 512px automatique. Ou choisissez un avatar :
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
              {avatarPresets.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setAvatar(preset.url)}
                  className={`text-[10px] px-2.5 py-1 rounded-lg border whitespace-nowrap transition-all ${
                    avatar === preset.url
                      ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 font-bold shadow-2xs'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="relative">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Société / Entreprise *
              </label>
              <div className="relative">
                <Building className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  placeholder="Ex: Sahel Tech SARL"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
            </div>

            <div className="relative">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Nom du Contact *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  placeholder="Ex: Marceline Houenou"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="relative">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Email Professionnel
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  placeholder="client@exemple.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
            </div>

            <div className="relative">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Téléphone (WhatsApp)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  placeholder={`${selectedCountryProfile.phoneCode} ...`}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Ville
              </label>
              <input
                type="text"
                placeholder="Ex: Cotonou, Abidjan, Paris..."
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                Pays (UEMOA &amp; Europe)
              </label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              >
                {SUPPORTED_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.name}>
                    {c.flag} {c.name} ({c.currency})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Identifiant Fiscal */}
          <div className="relative">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
              {selectedCountryProfile.fiscalIdLabel}
            </label>
            <div className="relative">
              <ShieldCheck className="w-4 h-4 text-emerald-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  selectedCountryProfile.code === 'FR'
                    ? 'Ex: FR12345678901 / SIRET'
                    : selectedCountryProfile.code === 'BE'
                    ? 'Ex: BE0123456789'
                    : 'Ex: 3202100492811'
                }
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                className="w-full pl-10 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 font-mono"
              />
            </div>
          </div>

          {/* Action buttons */}
          <div className="pt-4 flex items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800">
            {clientToEdit ? (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold cursor-pointer active:scale-95 transition-colors"
                title="Supprimer définitivement ce client"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Supprimer</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md shadow-brand-500/20 transition-all cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{clientToEdit ? 'Enregistrer les modifications' : 'Enregistrer le Client'}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Inner Delete Confirmation Modal */}
        {showDeleteConfirm && clientToEdit && (
          <div className="absolute inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-6 animate-in fade-in duration-150">
            <div className="bg-white dark:bg-[#111622] rounded-3xl p-6 max-w-sm w-full border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl text-center">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto border border-rose-200 dark:border-rose-800">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white text-base">
                  Supprimer ce client ?
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {clientToEdit.company || clientToEdit.name}
                </p>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Êtes-vous certain de vouloir supprimer cette fiche client ? Cette action est irréversible.
              </p>
              <div className="flex items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleDeleteClient}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold shadow-md shadow-rose-600/25 transition-all cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirmer</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
