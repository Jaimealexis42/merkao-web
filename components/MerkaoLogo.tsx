'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { esNavidadLima } from '@/lib/temporada'

/**
 * Ícono de Merkao: un toldo de mercado sobre la «m».
 * En Navidad (1–25 de diciembre) lleva un gorro, dibujado fuera del cuadro
 * para que el logo no cambie de tamaño.
 */
export function MerkaoIcono({ size = 34, navidad = false }: { size?: number; navidad?: boolean }) {
  return (
    <svg
      className="mk-logo-ico"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      style={{ overflow: 'visible' }}
    >
      <rect width="64" height="64" rx="16" fill="#F2700C" />
      <path
        d="M12 14H52V20a4 4 0 0 1-8 0a4 4 0 0 1-8 0a4 4 0 0 1-8 0a4 4 0 0 1-8 0a4 4 0 0 1-8 0Z"
        fill="#FFFFFF"
      />
      <path
        d="M17 50V39a7.5 7.5 0 0 1 15 0v11M32 39a7.5 7.5 0 0 1 15 0v11"
        stroke="#FFFFFF"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {navidad && (
        <g>
          <path d="M36 4L64 4L70 -12Z" fill="#D91023" />
          <rect x="33" y="0" width="34" height="9" rx="4.5" fill="#FFFFFF" stroke="#D1D5DB" strokeWidth="1" />
          <circle cx="70" cy="-12" r="5" fill="#FFFFFF" stroke="#D1D5DB" strokeWidth="1" />
        </g>
      )}
    </svg>
  )
}

/** Logo completo (ícono + «merkao») con link al inicio. `footer`: versión para fondo oscuro. */
export default function MerkaoLogo({ footer = false }: { footer?: boolean }) {
  // La fecha se mira en el navegador, después de cargar, para que el HTML del
  // servidor y el del navegador coincidan aunque la página se haya generado antes.
  const [navidad, setNavidad] = useState(false)

  useEffect(() => {
    if (!esNavidadLima()) return
    setNavidad(true)
    if (!footer) {
      const icono = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]')
      if (icono) icono.href = '/favicon-navidad.svg'
    }
  }, [footer])

  return (
    <Link href="/" className={footer ? 'mk-logo mk-logo-foot' : 'mk-logo'}>
      <MerkaoIcono size={footer ? 30 : 34} navidad={navidad} />
      <span className="mk-logo-txt">merkao</span>
    </Link>
  )
}
