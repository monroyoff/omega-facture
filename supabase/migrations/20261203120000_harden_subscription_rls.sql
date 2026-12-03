-- =============================================================================
-- Migration de durcissement sécurité OMEGA FACTURE (Audit 360° - 2026-12-03)
-- 1. Bloque toute modification côté client (rôles `authenticated` / `anon`)
--    des colonnes sensibles `subscription_plan`, `subscription_status`,
--    `subscription_updated_at` et `user_id` sur `public.companies`.
--    Seul le serveur (`service_role` / `postgres`) peut modifier un abonnement.
-- 2. Sécurise le search_path du trigger.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.prevent_client_subscription_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  -- Autoriser uniquement les appels serveur privilégiés (service_role ou maintenance postgres sans JWT)
  IF current_user IN ('service_role', 'supabase_admin') OR jwt_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- Pour tout appel client authentifié (PostgREST), bloquer la modification des champs d'abonnement et de propriété
  IF jwt_role IN ('authenticated', 'anon') THEN
    IF NEW.subscription_plan IS DISTINCT FROM OLD.subscription_plan
       OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
       OR NEW.subscription_updated_at IS DISTINCT FROM OLD.subscription_updated_at
       OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Forbidden: subscription and ownership fields can only be updated by server payment verification.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_client_subscription_tampering ON public.companies;
CREATE TRIGGER trg_prevent_client_subscription_tampering
  BEFORE UPDATE ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_client_subscription_tampering();

REVOKE EXECUTE ON FUNCTION public.prevent_client_subscription_tampering() FROM public, anon, authenticated;
