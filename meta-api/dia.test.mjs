// Ejecutar: node --test meta-api/dia.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estadoDelDia } from './dia.mjs'

const HOY = '2026-12-03'
const post = (fecha, producto) => ({ lastPostedDate: fecha, history: [{ fechaPeru: fecha, product: producto }] })
const reel = (fecha) => ({ lastReelDate: fecha })

test('nada publicado hoy -> hay que correr', () => {
  assert.deepEqual(estadoDelDia(post('2026-12-02', { id: 'a' }), reel('2026-12-02'), HOY), {
    postListo: false,
    reelListo: false,
    completo: false,
  })
})

test('post y reel de hoy ya salieron -> día completo (los horarios de respaldo no hacen nada)', () => {
  assert.equal(estadoDelDia(post(HOY, { id: 'a' }), reel(HOY), HOY).completo, true)
})

test('salió el post con producto pero falta el reel -> el respaldo intenta el reel', () => {
  const e = estadoDelDia(post(HOY, { id: 'a' }), reel('2026-12-02'), HOY)
  assert.equal(e.postListo, true)
  assert.equal(e.completo, false)
})

test('post de hoy solo de marca (sin producto) -> no hay reel que hacer, día completo', () => {
  assert.equal(estadoDelDia(post(HOY, null), reel('2026-12-02'), HOY).completo, true)
})

test('sin archivos de estado -> hay que correr', () => {
  assert.equal(estadoDelDia(null, null, HOY).completo, false)
})
