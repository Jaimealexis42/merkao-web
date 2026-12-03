// Ejecutar: node --test lib/comisiones-meses.test.mjs
// Los 12 meses gratis se cuentan como meses de calendario desde que se creó la tienda.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mesesCalendario, comisionEfectiva } from './comisiones.ts'

const d = (s) => new Date(s)

test('un día antes del aniversario siguen siendo 11 meses (antes eran 12 por usar bloques de 30 días)', () => {
  // Tienda creada el 3 sep 2026; 360 días después es el 29 ago 2027.
  assert.equal(mesesCalendario(d('2026-09-03T15:00:00Z'), d('2027-08-29T15:00:00Z')), 11)
  assert.equal(mesesCalendario(d('2026-09-03T15:00:00Z'), d('2027-09-02T23:59:00Z')), 11)
})

test('en el aniversario (misma hora o después) se cumplen 12 meses', () => {
  assert.equal(mesesCalendario(d('2026-09-03T15:00:00Z'), d('2027-09-03T15:00:00Z')), 12)
  assert.equal(mesesCalendario(d('2026-09-03T15:00:00Z'), d('2027-09-03T14:59:59Z')), 11)
})

test('fin de mes: creada el 31 de enero, el primer mes se cumple el 1 de marzo', () => {
  assert.equal(mesesCalendario(d('2027-01-31T12:00:00Z'), d('2027-02-28T23:59:00Z')), 0)
  assert.equal(mesesCalendario(d('2027-01-31T12:00:00Z'), d('2027-03-01T00:00:00Z')), 1)
  // A los 12 meses el día sí existe: 31 ene 2028.
  assert.equal(mesesCalendario(d('2027-01-31T12:00:00Z'), d('2028-01-31T12:00:00Z')), 12)
})

test('29 de febrero: el aniversario cae el 1 de marzo del año siguiente', () => {
  assert.equal(mesesCalendario(d('2028-02-29T12:00:00Z'), d('2029-02-28T12:00:00Z')), 11)
  assert.equal(mesesCalendario(d('2028-02-29T12:00:00Z'), d('2029-03-01T12:00:00Z')), 12)
})

test('fecha futura o inválida no da meses negativos', () => {
  assert.equal(mesesCalendario(d('2027-01-01T00:00:00Z'), d('2026-12-01T00:00:00Z')), 0)
  assert.equal(mesesCalendario(d('no es fecha'), d('2026-12-01T00:00:00Z')), 0)
})

test('comisión: 0% hasta el aniversario, después la de la categoría', () => {
  const creada = d('2026-09-03T15:00:00Z')
  assert.equal(comisionEfectiva(2, mesesCalendario(creada, d('2027-08-29T15:00:00Z'))), 0)
  assert.equal(comisionEfectiva(2, mesesCalendario(creada, d('2027-09-03T15:00:00Z'))), 0.07)
})
