-- ============================================================================
-- tiendas.verificado — documenta la columna tal como existe en producción
-- ----------------------------------------------------------------------------
-- La columna se creó directamente en Supabase y no tenía migración en el repo.
-- Definición leída de information_schema el 2026-12-03:
--   tipo boolean · DEFAULT false · acepta NULL (is_nullable = YES)
--
-- No hace falta correrla en producción: la columna ya existe y
-- ADD COLUMN IF NOT EXISTS no la modifica. Sirve para que una base nueva
-- armada desde supabase/ tenga la misma columna.
--
-- Orden: correr antes de tiendas_verificado_protegido.sql, cuyo trigger usa
-- esta columna. Solo service_role o postgres pueden ponerla en true.
-- ============================================================================

ALTER TABLE public.tiendas
  ADD COLUMN IF NOT EXISTS verificado boolean DEFAULT false;
