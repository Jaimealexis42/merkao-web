import type { Metadata } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";
import { CookieConsentBanner } from "@/components/CookieConsentBanner";
import "./globals.css";

// Manrope variable (200–800), subconjunto latino, guardada en el repo.
// Antes venía de next/font/google y el build fallaba a veces al descargarla.
// Fuente: @fontsource-variable/manrope 5.3.0 — licencia OFL 1.1 (app/fonts/Manrope-OFL.txt).
const manrope = localFont({
  src: "./fonts/Manrope-Variable-latin.woff2",
  weight: "200 800",
  style: "normal",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Arial", "sans-serif"],
});

export const metadata: Metadata = {
  metadataBase: new URL('https://merkao.org'),
  title: "Merkao — El marketplace peruano",
  description: "Compra y vende en Perú. Millones de productos con envío a todo el país.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${manrope.className} h-full antialiased`}>
      <head>
        <Script src="https://checkout.culqi.com/js/v4" strategy="beforeInteractive" />
      </head>
      <body className="min-h-full flex flex-col">
        <GoogleAnalytics />
        {children}
        <CookieConsentBanner />
        {/* Tawk solo en producción. En dev su bundle emite `console.error(true)`
            desde twk-chunk-common.js, lo cual ensucia el console del browser
            (no es código nuestro — confirmado con bisect). En prod sí lo
            queremos: es el chat de soporte. `process.env.NODE_ENV` lo evalúa
            Next en build-time, así el dev bundle no incluye ni siquiera la
            tag <Script>. */}
        {process.env.NODE_ENV === 'production' && (
          <Script id="tawkto" strategy="afterInteractive">
            {`
              var Tawk_API=Tawk_API||{}, Tawk_LoadStart=new Date();
              (function(){
                var s1=document.createElement("script"),s0=document.getElementsByTagName("script")[0];
                s1.async=true;
                s1.src='https://embed.tawk.to/69d7917a03af4e1c38194370/1jlp10hp1';
                s1.charset='UTF-8';
                s1.setAttribute('crossorigin','*');
                s0.parentNode.insertBefore(s1,s0);
              })();
            `}
          </Script>
        )}
      </body>
    </html>
  );
}
