// Ejecutar: node --test meta-api/env.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { limpiarValor, cargarEnvMeta, VARIABLES_META } from './env.mjs'
import { fetchCatalogo } from './catalogo.mjs'

test('limpiarValor quita espacios y saltos de línea (incluido \\r\\n de Windows y uno pegado al medio)', () => {
  assert.equal(limpiarValor('eyJabc.def\n'), 'eyJabc.def')
  assert.equal(limpiarValor('  eyJabc.def\r\n'), 'eyJabc.def')
  assert.equal(limpiarValor('eyJabc\n.def'), 'eyJabc.def')
  assert.equal(limpiarValor('https://x.supabase.co/ \n'), 'https://x.supabase.co/')
  assert.equal(limpiarValor(' \n '), undefined)
  assert.equal(limpiarValor(undefined), undefined)
})

test('cargarEnvMeta limpia todas las credenciales y borra las que quedan vacías', () => {
  const env = {
    SUPABASE_ANON_KEY: 'clave\n',
    SUPABASE_URL: ' https://x.supabase.co\r\n',
    META_PAGE_ACCESS_TOKEN: 'EAA\nBBB ',
    META_IG_USER_ID: '\n',
    FFMPEG_PATH: 'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe\n',
  }
  cargarEnvMeta({ env, envPath: null })
  assert.equal(env.SUPABASE_ANON_KEY, 'clave')
  assert.equal(env.SUPABASE_URL, 'https://x.supabase.co')
  assert.equal(env.META_PAGE_ACCESS_TOKEN, 'EAABBB')
  assert.equal('META_IG_USER_ID' in env, false)
  // Una ruta puede tener espacios: solo se recortan los extremos.
  assert.equal(env.FFMPEG_PATH, 'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe')
  assert.ok(VARIABLES_META.includes('META_IG_ACCESS_TOKEN'))
})

test('fetchCatalogo funciona con URL y clave que terminan en salto de línea', async () => {
  const original = globalThis.fetch
  let pedido = null
  globalThis.fetch = async (url, init) => {
    // fetch real rechaza headers con \n: lo simulamos para que el test lo detecte.
    for (const v of Object.values(init.headers)) {
      if (/[\r\n]/.test(v)) throw new TypeError('Headers.append: invalid header value')
    }
    pedido = { url: String(url), headers: init.headers }
    return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const grupos = await fetchCatalogo('https://x.supabase.co\n', 'clave-anon\n')
    assert.deepEqual(grupos, [])
    assert.equal(pedido.headers.apikey, 'clave-anon')
    assert.equal(pedido.headers.Authorization, 'Bearer clave-anon')
    assert.ok(pedido.url.startsWith('https://x.supabase.co/rest/v1/productos?'))
  } finally {
    globalThis.fetch = original
  }
})
