// Ejecutar: node --test meta-api/renovar-token-ig.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renovarTokenIg, CUENTA_IG } from './renovar-token-ig.mjs'

const VIEJO = 'IGAAviejo123'
const NUEVO = 'IGAAnuevo456'
const USER_ID = '27211757875141091'

/** fetch simulado: responde según la ruta y registra las URLs pedidas. */
function fetchFalso({ refresh, me }) {
  const pedidos = []
  const fn = async (url) => {
    const u = new URL(String(url))
    pedidos.push(u)
    const [status, body] = u.pathname.endsWith('/refresh_access_token') ? refresh : me
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }
  return { fn, pedidos }
}

const meOk = [200, { data: [{ user_id: USER_ID, username: CUENTA_IG }] }]

test('renueva, verifica que el token nuevo es de merkao_marketplace y devuelve los días de vigencia', async () => {
  const { fn, pedidos } = fetchFalso({ refresh: [200, { access_token: NUEVO, token_type: 'bearer', expires_in: 5184000 }], me: meOk })
  const r = await renovarTokenIg({ token: VIEJO, igUserId: USER_ID, fetch: fn })
  assert.equal(r.token, NUEVO)
  assert.equal(r.dias, 60)
  assert.equal(pedidos[0].searchParams.get('grant_type'), 'ig_refresh_token')
  assert.equal(pedidos[0].searchParams.get('access_token'), VIEJO)
  assert.equal(pedidos[1].searchParams.get('access_token'), NUEVO, 'la verificación usa el token NUEVO')
})

test('también acepta /me con la forma plana { user_id, username }', async () => {
  const { fn } = fetchFalso({
    refresh: [200, { access_token: NUEVO, expires_in: 5184000 }],
    me: [200, { user_id: USER_ID, username: CUENTA_IG }],
  })
  assert.equal((await renovarTokenIg({ token: VIEJO, igUserId: USER_ID, fetch: fn })).token, NUEVO)
})

test('si Meta rechaza la renovación, falla sin incluir ningún token en el mensaje', async () => {
  const { fn } = fetchFalso({ refresh: [400, { error: { message: `Error validating access token ${VIEJO}`, code: 190 } }], me: meOk })
  await assert.rejects(renovarTokenIg({ token: VIEJO, igUserId: USER_ID, fetch: fn }), (e) => {
    assert.match(e.message, /renovación rechazada \(HTTP 400, code 190\)/)
    assert.doesNotMatch(e.message, /IGAA/)
    return true
  })
})

test('si el token nuevo es de otra cuenta, no se devuelve (no se guarda)', async () => {
  const { fn } = fetchFalso({
    refresh: [200, { access_token: NUEVO, expires_in: 5184000 }],
    me: [200, { data: [{ user_id: '999', username: 'otra_cuenta' }] }],
  })
  await assert.rejects(renovarTokenIg({ token: VIEJO, igUserId: USER_ID, fetch: fn }), /no es de @merkao_marketplace/)
})

test('respuesta sin access_token o con vigencia corta -> error', async () => {
  const sinToken = fetchFalso({ refresh: [200, { expires_in: 5184000 }], me: meOk })
  await assert.rejects(renovarTokenIg({ token: VIEJO, igUserId: USER_ID, fetch: sinToken.fn }), /sin access_token/)
  const corta = fetchFalso({ refresh: [200, { access_token: NUEVO, expires_in: 3600 }], me: meOk })
  await assert.rejects(renovarTokenIg({ token: VIEJO, igUserId: USER_ID, fetch: corta.fn }), /vigencia inesperada/)
})

test('sin token o sin user id no llama a Meta', async () => {
  const { fn, pedidos } = fetchFalso({ refresh: [200, {}], me: meOk })
  await assert.rejects(renovarTokenIg({ token: '', igUserId: USER_ID, fetch: fn }), /falta META_IG_ACCESS_TOKEN/)
  await assert.rejects(renovarTokenIg({ token: VIEJO, igUserId: '', fetch: fn }), /falta META_IG_USER_ID/)
  assert.equal(pedidos.length, 0)
})
