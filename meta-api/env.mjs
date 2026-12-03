// env.mjs — Carga meta-api/.env (solo en local) y limpia las variables de entorno.
//
// Los secrets de GitHub a veces quedan con un salto de línea al pegarlos. fetch()
// rechaza headers con \r o \n, así que SUPABASE_ANON_KEY con "\n" al final hacía
// fallar la consulta de productos. Por eso, al arrancar, se limpian todas.

import { readFileSync, existsSync } from 'node:fs'

/** Credenciales, ids y URLs: nunca llevan espacios, así que se quitan todos (incluso uno pegado al medio). */
export const VARIABLES_META = [
  'META_PAGE_ID',
  'META_PAGE_ACCESS_TOKEN',
  'META_IG_USER_ID',
  'META_IG_ACCESS_TOKEN',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'ELEVENLABS_API_KEY',
  'ELEVENLABS_VOICE_ID',
  'ANTHROPIC_API_KEY',
]

/** Quita todo espacio y salto de línea. Vacío -> undefined. */
export function limpiarValor(v) {
  if (typeof v !== 'string') return undefined
  return v.replace(/\s+/g, '') || undefined
}

function parseEnv(text) {
  const out = {}
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return out
}

/**
 * Carga `envPath` (si existe) sin pisar lo que ya venga del entorno y limpia:
 *   - VARIABLES_META: sin ningún espacio ni salto de línea (vacías se borran).
 *   - el resto: trim de los extremos (p. ej. FFMPEG_PATH puede tener espacios internos).
 */
export function cargarEnvMeta({ env = process.env, envPath } = {}) {
  if (envPath && existsSync(envPath)) {
    const archivo = parseEnv(readFileSync(envPath, 'utf8'))
    for (const k of Object.keys(archivo)) if (!env[k]) env[k] = archivo[k]
  }
  for (const k of Object.keys(env)) {
    if (typeof env[k] !== 'string') continue
    const limpio = VARIABLES_META.includes(k) ? limpiarValor(env[k]) : env[k].trim()
    if (limpio === undefined || limpio === '') delete env[k]
    else env[k] = limpio
  }
  return env
}
