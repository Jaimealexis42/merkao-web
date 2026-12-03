-- ============================================================================
-- tiendas.verificado tampoco se puede cambiar desde la app
-- ----------------------------------------------------------------------------
-- Requiere: supabase/tiendas_created_at_inmutable.sql (ya aplicada). Esta
-- migración solo reemplaza el cuerpo de la función del trigger; el trigger
-- tiendas_proteger_created_at (BEFORE INSERT OR UPDATE) sigue igual.
--
-- Por qué: la policy tienda_update_own deja que el vendedor actualice su propia
-- fila, y los roles anon/authenticated tienen permiso sobre todas las columnas.
-- Con la API de Supabase un vendedor podía ponerse verificado = true y mostrar
-- el sello "Vendedor verificado" en /tienda/[id].
--
-- Qué hace, cuando el cambio viene de la app (roles anon o authenticated):
--   · INSERT: created_at = now(), verificado = false.
--   · UPDATE: created_at y verificado conservan el valor que ya tenían.
-- nombre, descripcion, logo_url y updated_at se guardan igual que antes.
--
-- Quién sí puede verificar: service_role (rutas del servidor con
-- SUPABASE_SERVICE_ROLE_KEY) y postgres (SQL Editor / Table Editor de Supabase).
-- Hoy el panel /admin no tiene ninguna acción de verificar: se hace desde Supabase.
--
-- Se puede correr más de una vez (CREATE OR REPLACE).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.tiendas_proteger_created_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.created_at := now();
      NEW.verificado := false;
    ELSE
      NEW.created_at := OLD.created_at;
      NEW.verificado := OLD.verificado;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.tiendas_proteger_created_at() IS
  'Impide que la app cambie tiendas.created_at (base de los 12 meses sin comisión) y tiendas.verificado (sello de vendedor verificado). Solo service_role o postgres pueden cambiarlos.';

-- ----------------------------------------------------------------------------
-- Comprobación (opcional, correr después). Cada bloque termina en ROLLBACK,
-- así que no deja cambios. Reemplaza <ID_DE_UNA_TIENDA> por el uuid de una tienda.
--
-- 1) Un vendedor con sesión NO puede verificarse:
--   BEGIN;
--   SET LOCAL ROLE authenticated;
--   SELECT set_config('request.jwt.claims', '{"sub":"<ID_DE_UNA_TIENDA>","role":"authenticated"}', true);
--   UPDATE public.tiendas SET verificado = true, nombre = nombre
--    WHERE id = '<ID_DE_UNA_TIENDA>'
--   RETURNING verificado;   -- debe mostrar false
--   ROLLBACK;
--
-- 2) El servidor (service_role) SÍ puede verificar:
--   BEGIN;
--   SET LOCAL ROLE service_role;
--   UPDATE public.tiendas SET verificado = true
--    WHERE id = '<ID_DE_UNA_TIENDA>'
--   RETURNING verificado;   -- debe mostrar true
--   ROLLBACK;
-- ----------------------------------------------------------------------------
