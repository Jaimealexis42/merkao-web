-- ============================================================================
-- tiendas.created_at no se puede cambiar desde la app
-- ----------------------------------------------------------------------------
-- Por qué: los 12 meses sin comisión se cuentan desde tiendas.created_at
-- (app/api/culqi-charge/route.ts). Las policies de RLS dejan que el vendedor
-- inserte y actualice su propia fila, y los roles anon/authenticated tienen
-- permiso sobre todas las columnas, así que un vendedor podía mover esa fecha
-- con la API de Supabase y reiniciar su período gratis.
--
-- Qué hace: un trigger BEFORE INSERT OR UPDATE que, cuando el cambio viene de
-- la app (roles anon o authenticated):
--   · en INSERT, ignora el created_at que mande el cliente y pone now();
--   · en UPDATE, conserva el created_at que ya tenía la fila.
-- El resto de columnas (nombre, descripcion, logo_url, updated_at) se guardan
-- igual que antes, así que "Guardar" en /vendedor/mi-tienda no cambia.
-- service_role y postgres (panel de Supabase, scripts de admin) sí pueden
-- corregir la fecha si alguna vez hace falta.
--
-- Se puede correr más de una vez (CREATE OR REPLACE + DROP TRIGGER IF EXISTS).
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
    ELSE
      NEW.created_at := OLD.created_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.tiendas_proteger_created_at() IS
  'Impide que la app cambie tiendas.created_at: de esa fecha se cuentan los 12 meses sin comisión.';

DROP TRIGGER IF EXISTS tiendas_proteger_created_at ON public.tiendas;
CREATE TRIGGER tiendas_proteger_created_at
  BEFORE INSERT OR UPDATE ON public.tiendas
  FOR EACH ROW
  EXECUTE FUNCTION public.tiendas_proteger_created_at();

-- ----------------------------------------------------------------------------
-- Comprobación (opcional, correr después). Simula a un vendedor con sesión que
-- intenta mover la fecha de su tienda; el ROLLBACK deja todo como estaba.
-- Reemplaza <ID_DE_UNA_TIENDA> por el id (uuid) de una tienda real.
--
--   BEGIN;
--   SET LOCAL ROLE authenticated;
--   SELECT set_config('request.jwt.claims', '{"sub":"<ID_DE_UNA_TIENDA>","role":"authenticated"}', true);
--   UPDATE public.tiendas SET created_at = '2030-01-01', nombre = nombre
--    WHERE id = '<ID_DE_UNA_TIENDA>'
--   RETURNING created_at;   -- debe mostrar la fecha original, no 2030-01-01
--   ROLLBACK;
-- ----------------------------------------------------------------------------
