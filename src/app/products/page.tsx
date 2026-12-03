'use client';

import React, { useState } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { Package, Plus, Search, Pencil, Trash2 } from 'lucide-react';
import { formatFCFA } from '@/lib/money/format';
import { useInvoices, Product } from '@/lib/store/invoice-context';
import { NewProductModal } from '@/components/products/NewProductModal';
import { ProductsTableSkeleton } from '@/components/ui/Skeleton';
import { findUemoaCountry } from '@/lib/tax/uemoa-tax';
import { supabaseUpdateProduct } from '@/lib/supabase/services';

export default function ProductsPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);

  const invoiceCtx = useInvoices();
  const {
    products,
    isDataLoading,
    deleteProduct,
    addProduct,
    refreshData,
    showToast,
    permissions,
    userCountry,
    currentUser,
  } = invoiceCtx;

  const activeCurrency =
    findUemoaCountry(userCountry || currentUser?.country || 'Bénin').currency || 'FCFA';

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const s = params.get('search');
      if (s) setSearchQuery(s);
    }
  }, []);

  const filtered = products.filter((p) => {
    const q = searchQuery.toLowerCase();
    return (
      (p.name || '').toLowerCase().includes(q) ||
      (p.cat || '').toLowerCase().includes(q) ||
      (p.unit || '').toLowerCase().includes(q)
    );
  });

  const handleOpenCreate = () => {
    setEditingProduct(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (prod: Product) => {
    if (!permissions?.canManageProducts) {
      showToast({
        title: 'Action non autorisée',
        message: 'Votre rôle ne permet pas de modifier un article du catalogue.',
        kind: 'warning',
        duration: 4000,
      });
      return;
    }
    setEditingProduct(prod);
    setIsModalOpen(true);
  };

  const handleUpdateProduct = async (id: string, updates: Omit<Product, 'id'>) => {
    // Utilise updateProduct du contexte s'il est exposé, sinon mise à jour directe Supabase + refresh
    const ctxUpdate = (invoiceCtx as unknown as { updateProduct?: (pid: string, u: Partial<Product>) => void }).updateProduct;
    if (typeof ctxUpdate === 'function') {
      ctxUpdate(id, updates);
    } else {
      const ok = await supabaseUpdateProduct(id, updates);
      if (ok) {
        await refreshData();
      } else {
        // Fallback local si mode hors-ligne / produit local non encore synchronisé
        deleteProduct?.(id);
        addProduct(updates);
      }
    }

    showToast({
      title: 'Article modifié avec succès',
      message: `${updates.name} (${updates.cat}) mis à jour à ${formatFCFA(updates.price, activeCurrency)} HT.`,
      kind: 'update',
      amount: updates.price,
      duration: 4000,
    });
  };

  const handleConfirmDelete = () => {
    if (!productToDelete) return;
    if (!permissions?.canManageProducts) {
      setProductToDelete(null);
      showToast({
        title: 'Action non autorisée',
        message: 'Votre rôle ne permet pas de supprimer un article du catalogue.',
        kind: 'warning',
        duration: 4000,
      });
      return;
    }
    const prodName = productToDelete.name;
    deleteProduct?.(productToDelete.id);
    setProductToDelete(null);
    showToast({
      title: 'Article supprimé',
      message: `L’article « ${prodName} » a été retiré de votre catalogue.`,
      kind: 'delete',
      duration: 4000,
    });
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#070a0f] flex flex-col">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} activePath="/products" />
      <div className="lg:pl-72 flex flex-col flex-1 min-w-0 w-full overflow-x-hidden">
        <Header onOpenSidebar={() => setSidebarOpen(true)} />
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 space-y-5 sm:space-y-6 max-w-7xl w-full mx-auto min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Catalogue Produits &amp; Services
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Gérez vos tarifs unitaires et taux de TVA pour une facturation accélérée.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenCreate}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-semibold shadow-md shadow-brand-500/20 active:scale-95 transition-all self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Ajouter un Article</span>
            </button>
          </div>

          {/* Search bar */}
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Rechercher une prestation, catégorie..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 shadow-card"
            />
          </div>

          {/* Products List: Mobile Cards + Desktop Table */}
          {isDataLoading ? (
            <ProductsTableSkeleton rowsCount={6} />
          ) : filtered.length === 0 ? (
            <div className="bg-white dark:bg-[#111622] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-8 sm:p-12 text-center shadow-card max-w-xl mx-auto space-y-4 my-8">
              <div className="w-16 h-16 rounded-2xl bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 mx-auto flex items-center justify-center">
                <Package className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  {searchQuery ? 'Aucun article trouvé' : 'Catalogue de produits vide'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                  {searchQuery
                    ? `Aucune prestation ne correspond à "${searchQuery}".`
                    : 'Enregistrez vos produits et services réels pour pré-remplir automatiquement vos devis et factures.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-semibold shadow-md shadow-brand-500/20 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Ajouter un article</span>
              </button>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#111622] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-card overflow-hidden">
              {/* Mobile Cards View (< md) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 flex flex-col gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-11 h-11 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                          {p.image ? (
                            <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                          ) : (
                            <Package className="w-5 h-5 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                            {p.name}
                          </h3>
                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {p.cat}
                            </span>
                            <span className="text-[11px] text-slate-400">• {p.unit}</span>
                            <span className="text-[11px] font-semibold text-brand-600 dark:text-brand-400">
                              • TVA {p.vat}%
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                          {formatFCFA(p.price, activeCurrency)}
                        </div>
                        <span className="text-[10px] text-slate-400">HT / {p.unit}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/60">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(p)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-brand-50 hover:text-brand-600 hover:border-brand-300 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Modifier</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setProductToDelete(p)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-100 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Supprimer</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 text-slate-400 uppercase text-[11px] font-semibold">
                      <th className="py-3.5 pl-6 pr-3">Article / Prestation</th>
                      <th className="py-3.5 px-3">Catégorie</th>
                      <th className="py-3.5 px-3">Unité</th>
                      <th className="py-3.5 px-3">TVA</th>
                      <th className="py-3.5 px-3 text-right">Prix Unitaire ({activeCurrency})</th>
                      <th className="py-3.5 pr-6 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filtered.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3.5 pl-6 pr-3 font-bold text-slate-900 dark:text-white">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                              {p.image ? (
                                <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                              ) : (
                                <Package className="w-5 h-5 text-slate-400" />
                              )}
                            </div>
                            <span className="font-bold text-slate-900 dark:text-white text-sm">
                              {p.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {p.cat}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-slate-500">{p.unit}</td>
                        <td className="py-3.5 px-3 font-semibold text-slate-700 dark:text-slate-300">{p.vat}%</td>
                        <td className="py-3.5 px-3 text-right font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatFCFA(p.price, activeCurrency)}
                        </td>
                        <td className="py-3.5 pr-6 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-brand-600 hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40 text-xs font-semibold transition-colors cursor-pointer"
                              title="Modifier cet article"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Modifier</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setProductToDelete(p)}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                              title="Supprimer cet article"
                              aria-label="Supprimer cet article"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      <NewProductModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingProduct(null);
        }}
        productToEdit={editingProduct}
        onProductUpdated={handleUpdateProduct}
      />

      {/* Delete Product Confirmation Modal */}
      {productToDelete && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white dark:bg-[#111622] rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 border border-rose-200 dark:border-rose-800">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Supprimer cet article ?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {productToDelete.name}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Êtes-vous sûr de vouloir supprimer définitivement{' '}
              <strong>{productToDelete.name}</strong> ({formatFCFA(productToDelete.price, activeCurrency)} HT) de votre catalogue ? Les factures déjà émises ne seront pas affectées.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setProductToDelete(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold shadow-md shadow-rose-600/25 transition-all cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirmer la suppression</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
