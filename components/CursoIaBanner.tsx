'use client'

import Link from 'next/link'
import { useState } from 'react'
import { CURSO_IA_COOKIE, CURSO_IA_MAX_AGE_SECONDS } from '@/lib/curso-ia'

// Franja del curso "Automatiza tu trabajo con IA" en la portada.
// Al cerrarla se guarda una cookie de 7 días. El servidor la lee (app/page.tsx)
// y ya no envía el banner, así la página no se mueve al cargar.

const HREF_INFORMES = '/contacto?tipo=curso-ia'
const EMAIL = 'contacto@merkao.org'
const MAILTO = `mailto:${EMAIL}?subject=${encodeURIComponent('Curso: automatiza con IA')}`

type Origen = 'boton' | 'email'

function registrarClic(origen: Origen): void {
  // gtag solo existe si la persona aceptó las cookies analíticas (ver GoogleAnalytics.tsx).
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return
  window.gtag('event', 'curso_ia_click', { origen, ubicacion: 'banner_portada' })
}

function guardarCierre(): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${CURSO_IA_COOKIE}=1; Max-Age=${CURSO_IA_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure}`
}

interface CursoIaBannerProps {
  /** Lo decide el servidor según la cookie de cierre. */
  inicialVisible: boolean
}

export function CursoIaBanner({ inicialVisible }: CursoIaBannerProps) {
  const [visible, setVisible] = useState(inicialVisible)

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
