// Ejecutar: node --test lib/cci.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizarCci, errorCci } from './cci.ts'

test('quita espacios y guiones que la gente copia de la app del banco', () => {
  assert.equal(normalizarCci(' 002-191-001234567801-12 '), '00219100123456780112')
})

test('20 dígitos es válido', () => {
  assert.equal(errorCci('00219100123456780112'), null)
})

test('vacío es obligatorio', () => {
  assert.equal(errorCci(''), 'Ingresa tu CCI: Merkao te paga solo por transferencia.')
})

test('menos o más de 20 dígitos, o letras: error claro', () => {
  const msg = 'El CCI debe tener exactamente 20 dígitos.'
  assert.equal(errorCci('0021910012345678011'), msg)
  assert.equal(errorCci('002191001234567801123'), msg)
  assert.equal(errorCci('0021910012345678011A'), msg)
})
