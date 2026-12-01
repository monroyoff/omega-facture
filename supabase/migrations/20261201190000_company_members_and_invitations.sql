-- ==============================================================================
-- Migration : 20261201190000_company_members_and_invitations.sql
-- Description : Architecture Multi-Utilisateurs Centralisée (Pro: 2 max, Business: 10 max)
--               Tables company_members & company_invitations + Politiques RLS partagées
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.company_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT,
    role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'accountant', 'sales', 'viewer')) DEFAULT 'sales',
    status TEXT NOT NULL CHECK (status IN ('active', 'revoked')) DEFAULT 'active',
    invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (company_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.company_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'accountant', 'sales', 'viewer')) DEFAULT 'sales',
    token TEXT NOT NULL UNIQUE,
    invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    invited_by_name TEXT,
    status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'cancelled', 'expired')) DEFAULT 'pending',
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    accepted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_company_members_company_id ON public.company_members(company_id);
CREATE INDEX IF NOT EXISTS idx_company_members_user_id ON public.company_members(user_id);
CREATE INDEX IF NOT EXISTS idx_company_invitations_company_id ON public.company_invitations(company_id);
CREATE INDEX IF NOT EXISTS idx_company_invitations_token ON public.company_invitations(token);

ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_invitations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.company_members FROM anon;
REVOKE ALL ON TABLE public.company_invitations FROM anon;

-- Fonction utilitaire sécurisée : l'utilisateur courant appartient-il à cette entreprise ?
CREATE OR REPLACE FUNCTION public.is_company_member(target_company_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.companies c
        WHERE c.id = target_company_id AND c.user_id = (SELECT auth.uid())
    )
    OR EXISTS (
        SELECT 1 FROM public.company_members m
        WHERE m.company_id = target_company_id
          AND m.user_id = (SELECT auth.uid())
          AND m.status = 'active'
    );
$$;

-- Peupler automatiquement le propriétaire existant de chaque entreprise
INSERT INTO public.company_members (company_id, user_id, email, full_name, role, status)
SELECT c.id, c.user_id, COALESCE(c.email, ''), c.name, 'owner', 'active'
FROM public.companies c
WHERE c.user_id IS NOT NULL
ON CONFLICT (company_id, user_id) DO NOTHING;

-- Extension des politiques RLS pour autoriser les membres actifs de l'entreprise
DROP POLICY IF EXISTS "companies_manage_own" ON public.companies;
CREATE POLICY "companies_manage_team" ON public.companies
    FOR ALL TO authenticated
    USING (public.is_company_member(id))
    WITH CHECK (user_id = (SELECT auth.uid()) OR public.is_company_member(id));

DROP POLICY IF EXISTS "clients_manage_own" ON public.clients;
CREATE POLICY "clients_manage_team" ON public.clients
    FOR ALL TO authenticated
    USING (public.is_company_member(company_id))
    WITH CHECK (public.is_company_member(company_id));

DROP POLICY IF EXISTS "products_manage_own" ON public.products;
CREATE POLICY "products_manage_team" ON public.products
    FOR ALL TO authenticated
    USING (public.is_company_member(company_id))
    WITH CHECK (public.is_company_member(company_id));

DROP POLICY IF EXISTS "invoices_manage_own" ON public.invoices;
CREATE POLICY "invoices_manage_team" ON public.invoices
    FOR ALL TO authenticated
    USING (public.is_company_member(company_id))
    WITH CHECK (public.is_company_member(company_id));

DROP POLICY IF EXISTS "invoice_items_manage_own" ON public.invoice_items;
CREATE POLICY "invoice_items_manage_team" ON public.invoice_items
    FOR ALL TO authenticated
    USING (invoice_id IN (SELECT id FROM public.invoices WHERE public.is_company_member(company_id)))
    WITH CHECK (invoice_id IN (SELECT id FROM public.invoices WHERE public.is_company_member(company_id)));

DROP POLICY IF EXISTS "invoice_installments_manage_own" ON public.invoice_installments;
CREATE POLICY "invoice_installments_manage_team" ON public.invoice_installments
    FOR ALL TO authenticated
    USING (invoice_id IN (SELECT id FROM public.invoices WHERE public.is_company_member(company_id)))
    WITH CHECK (invoice_id IN (SELECT id FROM public.invoices WHERE public.is_company_member(company_id)));

DROP POLICY IF EXISTS "payments_manage_own" ON public.payments;
CREATE POLICY "payments_manage_team" ON public.payments
    FOR ALL TO authenticated
    USING (public.is_company_member(company_id))
    WITH CHECK (public.is_company_member(company_id));
