// Ejecutar: node --test lib/cantidad.test.mjs
// El checkout arranca con la cantidad que el comprador eligió en la página del producto.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cantidadDesdeUrl, ajustarAlStock } from './cantidad.ts'

test('lee la cantidad de ?cantidad=6', () => {
  assert.equal(cantidadDesdeUrl('6'), 6)
})

test('sin parámetro o con basura, empieza en 1', () => {
  for (const v of [null, '', 'abc', '0', '-3', '2.5', '1e3', ' 4 ', 'Infinity']) {
    assert.equal(cantidadDesdeUrl(v), v === ' 4 ' ? 4 : 1, `valor ${JSON.stringify(v)}`)
  }
})

test('nunca pasa de 1000, el máximo que acepta el cobro', () => {
  assert.equal(cantidadDesdeUrl('5000'), 1000)
})

test('se ajusta al stock cuando se carga el producto', () => {
  assert.equal(ajustarAlStock(6, 10), 6)
  assert.equal(ajustarAlStock(6, 4), 4)
  assert.equal(ajustarAlStock(6, 0), 1) // sin stock: queda en 1 (bloquear la compra es otro tema)
})
