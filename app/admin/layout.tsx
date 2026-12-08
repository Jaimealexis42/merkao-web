'use client'
import { useEffect, useState } from 'react'
import { MerkaoIcono } from '@/components/MerkaoLogo'
import { usePathname, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/useAuth'
import { isAdminEmail } from '@/lib/admin'

type NavItem = { href: string; label: string }

const NAV: NavItem[] = [
  { href: '/admin/metricas',     label: 'Métricas' },
  { href: '/admin/comisiones',   label: 'Comisiones' },
  { href: '/admin/liberaciones', label: 'Liberaciones' },
  { href: '/admin/soporte',      label: 'Soporte' },
  { href: '/admin/reclamos',     label: 'Reclamos' },
]

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router   = useRouter()
  const { user, loading } = useAuth()
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (loading) return
    if (!user) { router.replace('/login'); return }
    if (!isAdminEmail(user.email)) { router.replace('/'); return }
  }, [user, loading, router])

  // Count threads where last message is from vendor (needs a reply)
  useEffect(() => {
    if (!user || !isAdminEmail(user.email)) return
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token
      if (!token) return
      const res = await fetch('/api/soporte/threads', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return
      const json = await res.json() as { threads?: { nuevo: boolean }[] }
      setUnread((json.threads ?? []).filter((t) => t.nuevo).length)
    })()
  }, [user, pathname])

  if (loading || !user) return null

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', fontFamily: 'system-ui, sans-serif' }}>

      {/* Top nav */}
      <nav className="mk-adm-nav">
        <a href="/" className="mk-adm-logo">
          <MerkaoIcono size={24} />merkao
        </a>

        <span className="mk-adm-tag">Admin</span>

        <div className="mk-adm-links">
          {NAV.map((item) => {
            const isActive = pathname.startsWith(item.href)
            const isSoporte = item.href === '/admin/soporte'
            return (
              <a
                key={item.href}
                href={item.href}
                className={isActive ? 'mk-adm-link on' : 'mk-adm-link'}
              >
                {item.label}
                {isSoporte && unread > 0 && <span className="mk-adm-badge">{unread}</span>}
              </a>
            )
          })}
        </div>

        <span className="mk-adm-email">{user.email}</span>
      </nav>

      {/* Page content */}
      <div>
        {children}
      </div>
    </div>
  )
}
