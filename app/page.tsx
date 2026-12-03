import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import HomeClient from './HomeClient'
import { CURSO_IA_COOKIE } from '@/lib/curso-ia'

export const metadata: Metadata = {
  alternates: { canonical: '/' },
}

export default async function Page() {
  // Si la persona cerró el banner del curso, el servidor ya no lo envía:
  // así la página no se mueve al cargar.
  const cookieStore = await cookies()
  const mostrarCursoIa = !cookieStore.has(CURSO_IA_COOKIE)
  return <HomeClient mostrarCursoIa={mostrarCursoIa} />
}
