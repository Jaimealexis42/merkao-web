-- ============================================================================
-- perfiles: crear los que faltan y crearlos siempre al registrarse
-- ----------------------------------------------------------------------------
-- Problema (2026-12-03): public.perfiles tiene 0 filas y auth.users 28.
-- Nada crea perfiles: el trigger on_auth_user_created (crear_tienda_en_registro)
-- solo crea la tienda de los vendedores. Pero varias FK apuntan a perfiles:
--   pedidos.vendedor_id (NOT NULL) y pedidos.comprador_id, reseñas, favoritos,
--   mensajes.
-- Consecuencia: /api/culqi-charge guarda el pedido con vendedor_id = dueño del
-- producto → la FK falla → ninguna compra puede guardarse (se responde "no se
-- te cobró nada" y no se llama a Culqi). Además /vendedor/datos-pago no puede
-- guardar el CCI porque la fila del perfil no existe.
--
-- Arreglo elegido: llenar perfiles desde auth.users (paso 1) y crear el perfil
-- en cada registro nuevo (paso 2). Se mantienen las FK a perfiles, que además
-- guarda los datos de cobro del vendedor.
--
-- Se puede correr más de una vez (ON CONFLICT DO NOTHING, CREATE OR REPLACE,
-- DROP TRIGGER IF EXISTS).
-- ============================================================================

-- ── Función común: arma el perfil a partir de un usuario de auth ────────────
-- nombre y email son NOT NULL en perfiles. El nombre sale de la metadata del
-- registro ("nombre" en el formulario, "full_name"/"name" en Google) y, si no
-- hay, de la parte del email antes de la @.
CREATE OR REPLACE FUNCTION public.crear_perfil_desde_usuario(
  p_id         uuid,
  p_email      text,
  p_meta       jsonb,
  p_created_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.perfiles (id, nombre, email, telefono, avatar_url, es_vendedor, created_at, updated_at)
  VALUES (
    p_id,
    coalesce(
      nullif(trim(p_meta ->> 'nombre'), ''),
      nullif(trim(p_meta ->> 'full_name'), ''),
      nullif(trim(p_meta ->> 'name'), ''),
      split_part(coalesce(p_email, ''), '@', 1)
    ),
    coalesce(p_email, ''),
    nullif(trim(p_meta ->> 'telefono'), ''),
    nullif(trim(coalesce(p_meta ->> 'avatar_url', p_meta ->> 'picture')), ''),
    (p_meta ->> 'tipo') = 'vendedor'
      OR EXISTS (SELECT 1 FROM public.tiendas t WHERE t.id = p_id),
    coalesce(p_created_at, now()),
    now()
  )
  ON CONFLICT (id) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.crear_perfil_desde_usuario(uuid, text, jsonb, timestamptz) FROM PUBLIC, anon, authenticated;

-- ── 1. Crear los perfiles que faltan (hoy: 28) ──────────────────────────────
SELECT public.crear_perfil_desde_usuario(u.id, u.email, coalesce(u.raw_user_meta_data, '{}'::jsonb), u.created_at)
  FROM auth.users u
 WHERE NOT EXISTS (SELECT 1 FROM public.perfiles p WHERE p.id = u.id);

-- ── 2. Crear el perfil en cada registro nuevo ───────────────────────────────
-- Trigger aparte del de tiendas. Si algo falla, no bloquea el registro (el
-- usuario podría quedar sin cuenta), pero deja un WARNING en los logs de
-- Postgres en vez de ocultarlo.
CREATE OR REPLACE FUNCTION public.crear_perfil_en_registro()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.crear_perfil_desde_usuario(NEW.id, NEW.email, coalesce(NEW.raw_user_meta_data, '{}'::jsonb), NEW.created_at);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'crear_perfil_en_registro: no se pudo crear el perfil de % (%): %', NEW.id, SQLSTATE, SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.crear_perfil_en_registro() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_perfil ON auth.users;
CREATE TRIGGER on_auth_user_created_perfil
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.crear_perfil_en_registro();

-- ----------------------------------------------------------------------------
-- Comprobación (después de aplicar):
--
--   SELECT (SELECT count(*) FROM auth.users)      AS usuarios,
--          (SELECT count(*) FROM public.perfiles) AS perfiles,          -- iguales
--          (SELECT count(*) FROM public.tiendas t
--            WHERE NOT EXISTS (SELECT 1 FROM public.perfiles p WHERE p.id = t.id)) AS tiendas_sin_perfil;  -- 0
--
-- Nota: si algún día se borra un usuario de auth que tiene pedidos, la FK de
-- pedidos (sin ON DELETE) lo impedirá: es a propósito, para no perder el
-- historial de ventas.
-- ----------------------------------------------------------------------------
