'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

// Franja del curso "Automatiza tu trabajo con IA" en la portada.
// Al cerrarla se guarda la fecha en localStorage y no vuelve a salir por 7 días.

const STORAGE_KEY = 'mk_curso_ia_cerrado'
const DIAS_OCULTO = 7
const MS_OCULTO = DIAS_OCULTO * 24 * 60 * 60 * 1000

const HREF_INFORMES = '/contacto?tipo=curso-ia'
const EMAIL = 'contacto@merkao.org'
const MAILTO = `mailto:${EMAIL}?subject=${encodeURIComponent('Curso: automatiza con IA')}`

type Origen = 'boton' | 'email'

function registrarClic(origen: Origen): void {
  // gtag solo existe si la persona aceptó las cookies analíticas (ver GoogleAnalytics.tsx).
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return
  window.gtag('event', 'curso_ia_click', { origen, ubicacion: 'banner_portada' })
}

function estaOculto(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return false
    const cerradoEn = Number(raw)
    if (!Number.isFinite(cerradoEn)) return false
    return Date.now() - cerradoEn < MS_OCULTO
  } catch {
    // localStorage bloqueado (modo privado estricto): mostramos el banner.
    return false
  }
}

function guardarCierre(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(Date.now()))
  } catch {
    // Sin localStorage el cierre solo dura esta visita.
  }
}

export function CursoIaBanner() {
  // null mientras hidrata, para no mostrarlo a quien ya lo cerró.
  const [visible, setVisible] = useState<boolean | null>(null)

  useEffect(() => {
    setVisible(!estaOculto())
  }, [])

  if (!visible) return null

  const cerrar = () => {
    guardarCierre()
    setVisible(false)
  }

  return (
    <aside className="mk-cia" aria-label="Curso de automatización con IA">
      <div className="mk-cia-inner">
        <p className="mk-cia-text">
          <strong>
            <span aria-hidden>🤖</span> Aprende a automatizar tu trabajo con IA (Claude)
          </strong>
          <span className="mk-cia-sub">Curso en vivo, por las noches y para todo público.</span>
        </p>
        <div className="mk-cia-actions">
          <Link href={HREF_INFORMES} className="mk-cia-btn" onClick={() => registrarClic('boton')}>
            Quiero informes
          </Link>
          <span className="mk-cia-mail">
            o escribe a{' '}
            <a href={MAILTO} onClick={() => registrarClic('email')}>
              {EMAIL}
            </a>
          </span>
        </div>
        <button type="button" className="mk-cia-close" onClick={cerrar} aria-label="Cerrar aviso del curso">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </aside>
  )
}
