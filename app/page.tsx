import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import HomeClient from './HomeClient'
import { CURSO_IA_COOKIE } from '@/lib/curso-ia'

export const metadata: Metadata = {
  alternates: { canonical: '/' },
}

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

export default async function Page({ searchParams }: PageProps) {
  // Si la persona cerró el banner del curso, el servidor ya no lo envía:
  // así la página no se mueve al cargar.
  const cookieStore = await cookies()
  const mostrarCursoIa = !cookieStore.has(CURSO_IA_COOKIE)
  // /?orden=nuevos (link "Lo más nuevo" del pie): la lista arranca por fecha,
  // sin pedir primero "más vistos" y luego corregir.
  const { orden } = await searchParams
  const ordenNuevosInicial = orden === 'nuevos'
  return <HomeClient mostrarCursoIa={mostrarCursoIa} ordenNuevosInicial={ordenNuevosInicial} />
}
