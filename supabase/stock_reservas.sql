-- ============================================================================
-- Reserva de stock al pagar + formato del CCI del vendedor
-- ----------------------------------------------------------------------------
-- Hasta ahora el stock nunca se descontaba: un producto con stock 1 se podía
-- vender muchas veces, y dos compradores podían pagar la última unidad a la vez.
--
-- Flujo nuevo en /api/culqi-charge (con service_role):
--   1. Guarda el pedido como 'pendiente_pago'.
--   2. reservar_stock_pedido(pedido, producto, cantidad): en UNA transacción
--      descuenta el stock solo si alcanza (UPDATE ... WHERE stock >= cantidad,
--      que bloquea la fila: dos pagos simultáneos no pueden llevarse la misma
--      unidad) y anota la reserva en el pedido. Si no alcanza → false, el pedido
--      se cancela y NO se llama a Culqi.
--   3. Cobra en Culqi. Si el cobro falla, el pedido pasa a 'cancelado'.
--   4. Trigger: cada vez que un pedido pasa a 'cancelado', devuelve al producto
--      las unidades reservadas (rechazo de Culqi, reembolso, cancelación manual).
--   5. Reservas colgadas (el servidor se cayó entre reservar y cobrar): los
--      pedidos 'pendiente_pago' con reserva y más de 15 minutos se cancelan
--      (y por el trigger devuelven el stock). Se hace al reservar ese mismo
--      producto y una vez al día desde /api/escrow/auto-release.
--
-- Se puede correr más de una vez.
-- ============================================================================

-- ── 1. Columnas de la reserva en pedidos ────────────────────────────────────
ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS stock_producto_id uuid REFERENCES public.productos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stock_reservado   integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pedidos_stock_reservado_no_negativo') THEN
    ALTER TABLE public.pedidos
      ADD CONSTRAINT pedidos_stock_reservado_no_negativo CHECK (stock_reservado >= 0);
  END IF;
END $$;

COMMENT ON COLUMN public.pedidos.stock_reservado IS
  'Unidades descontadas del stock por este pedido y aún no devueltas. Lo maneja reservar_stock_pedido() y el trigger pedidos_liberar_stock.';

-- ── 2. Cancelar reservas vencidas (pendiente_pago > 15 min) ─────────────────
-- p_producto_id NULL = todas; si no, solo las de ese producto.
CREATE OR REPLACE FUNCTION public.expirar_reservas_stock(p_producto_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.pedidos
     SET estado = 'cancelado'
   WHERE estado = 'pendiente_pago'
     AND stock_reservado > 0
     AND created_at < now() - interval '15 minutes'
     AND (p_producto_id IS NULL OR stock_producto_id = p_producto_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- ── 3. Reservar: descuenta y anota en una sola transacción ──────────────────
CREATE OR REPLACE FUNCTION public.reservar_stock_pedido(
  p_pedido_id   uuid,
  p_producto_id uuid,
  p_cantidad    integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF p_cantidad IS NULL OR p_cantidad < 1 THEN
    RAISE EXCEPTION 'cantidad inválida: %', p_cantidad;
  END IF;

  -- Primero libera reservas colgadas de este producto.
  PERFORM public.expirar_reservas_stock(p_producto_id);

  -- Descuento atómico: solo si alcanza. La fila queda bloqueada hasta el final
  -- de la transacción, así que un segundo pago simultáneo espera y ve el stock nuevo.
  UPDATE public.productos
     SET stock = stock - p_cantidad
   WHERE id = p_producto_id
     AND estado = 'activo'
     AND stock >= p_cantidad;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE public.pedidos
     SET stock_producto_id = p_producto_id,
         stock_reservado   = p_cantidad
   WHERE id = p_pedido_id
     AND estado = 'pendiente_pago'
     AND stock_reservado = 0;
  IF NOT FOUND THEN
    -- Revierte también el descuento de arriba.
    RAISE EXCEPTION 'pedido % no está pendiente de pago o ya tiene reserva', p_pedido_id;
  END IF;

  RETURN true;
END;
$$;

-- ── 4. Devolver stock al cancelar + proteger las columnas de la reserva ─────
-- SECURITY DEFINER: debe poder devolver stock aunque quien cancela no sea el
-- dueño del producto. search_path vacío y nombres calificados.
CREATE OR REPLACE FUNCTION public.pedidos_liberar_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- La app (comprador/vendedor con sesión) no puede tocar la reserva: la policy
  -- pedidos_own les deja actualizar sus pedidos, y así no podrían inflar stock.
  -- Ojo: esta función es SECURITY DEFINER, así que current_user es su dueño;
  -- el rol de quien llama se lee del JWT (ajuste aplicado en Supabase 2026-12-03).
  IF coalesce(auth.jwt() ->> 'role', '') IN ('anon', 'authenticated') THEN
    NEW.stock_reservado   := OLD.stock_reservado;
    NEW.stock_producto_id := OLD.stock_producto_id;
  END IF;

  IF NEW.estado = 'cancelado'
     AND OLD.estado IS DISTINCT FROM 'cancelado'
     AND OLD.stock_reservado > 0
     AND OLD.stock_producto_id IS NOT NULL THEN
    UPDATE public.productos
       SET stock = stock + OLD.stock_reservado
     WHERE id = OLD.stock_producto_id;
    NEW.stock_reservado := 0;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pedidos_liberar_stock ON public.pedidos;
CREATE TRIGGER pedidos_liberar_stock
  BEFORE UPDATE ON public.pedidos
  FOR EACH ROW
  EXECUTE FUNCTION public.pedidos_liberar_stock();

-- En INSERT la app tampoco puede traer una reserva hecha.
CREATE OR REPLACE FUNCTION public.pedidos_sin_reserva_al_crear()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    NEW.stock_reservado   := 0;
    NEW.stock_producto_id := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pedidos_sin_reserva_al_crear ON public.pedidos;
CREATE TRIGGER pedidos_sin_reserva_al_crear
  BEFORE INSERT ON public.pedidos
  FOR EACH ROW
  EXECUTE FUNCTION public.pedidos_sin_reserva_al_crear();

-- ── 5. Solo el servidor (service_role) puede reservar o expirar ─────────────
REVOKE ALL ON FUNCTION public.reservar_stock_pedido(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expirar_reservas_stock(uuid)                FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reservar_stock_pedido(uuid, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.expirar_reservas_stock(uuid)                TO service_role;
REVOKE ALL ON FUNCTION public.pedidos_liberar_stock()       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pedidos_sin_reserva_al_crear() FROM PUBLIC, anon, authenticated;

-- ── 6. CCI del vendedor: 20 dígitos ─────────────────────────────────────────
-- Merkao paga al vendedor solo por transferencia a su cuenta con CCI (Términos §7).
-- Hoy ningún perfil tiene CCI guardado, así que la regla entra sin conflictos.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'perfiles_cci_20_digitos') THEN
    ALTER TABLE public.perfiles
      ADD CONSTRAINT perfiles_cci_20_digitos CHECK (cci IS NULL OR cci ~ '^[0-9]{20}$');
  END IF;
END $$;

COMMENT ON COLUMN public.perfiles.yape_plin IS
  'En desuso desde 2026-12-03: Merkao ya no paga a vendedores por Yape/Plin (solo transferencia con CCI).';

-- ----------------------------------------------------------------------------
-- Comprobación (opcional, después de aplicar). Todo dentro de BEGIN/ROLLBACK:
-- no deja cambios. Usa un producto activo con stock >= 1.
--
--   BEGIN;
--   SET LOCAL ROLE service_role;
--   -- stock antes
--   SELECT stock FROM public.productos WHERE id = '<ID_PRODUCTO>';
--   -- pedido de prueba
--   INSERT INTO public.pedidos (vendedor_id, total, estado)
--   SELECT vendedor_id, 1, 'pendiente_pago' FROM public.productos WHERE id = '<ID_PRODUCTO>'
--   RETURNING id;                                          -- copia el id
--   SELECT public.reservar_stock_pedido('<ID_PEDIDO>', '<ID_PRODUCTO>', 1);   -- true
--   SELECT stock FROM public.productos WHERE id = '<ID_PRODUCTO>';           -- 1 menos
--   SELECT public.reservar_stock_pedido('<ID_PEDIDO>', '<ID_PRODUCTO>', 1);   -- error: ya tiene reserva
--   ROLLBACK;  BEGIN;  SET LOCAL ROLE service_role;          -- (el error anula la transacción)
--   -- repetir INSERT + reservar, y luego cancelar:
--   UPDATE public.pedidos SET estado = 'cancelado' WHERE id = '<ID_PEDIDO>'
--   RETURNING stock_reservado;                              -- 0
--   SELECT stock FROM public.productos WHERE id = '<ID_PRODUCTO>';           -- igual que antes
--   ROLLBACK;
-- ----------------------------------------------------------------------------
