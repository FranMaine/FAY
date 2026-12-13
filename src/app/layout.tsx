import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { Navbar } from '@/components/layout/navbar';
import { SITE_URL, SITE_DESCRIPTION, EMAIL_PUBLICO } from '@/lib/site';
import { imagenesDeInicioApple } from '@/lib/apple-splash';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

// viewport-fit=cover deja pintar bajo el notch (los elementos fijos ya
// compensan con env(safe-area-inset-*)); theme-color tiñe la barra de estado
// del navegador con el color de la navbar de cada tema, en vez de un
// blanco/negro genérico.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#1e293b' },
  ],
};

export const metadata: Metadata = {
  // Sin esto, Next no puede resolver a URL absoluta las imágenes de
  // Open Graph/Twitter que se declaran como ruta relativa (ej: "/og.png")
  // -y tira un warning en cada build. También es la URL "canónica" que usa
  // por default para cualquier página que no declare la suya.
  metadataBase: new URL(SITE_URL),
  title: {
    // Es el título que Google muestra para la home: con solo el nombre no dice
    // de qué se trata el sitio.
    default: 'Orzando: resultados, rankings y estadísticas de vela argentina',
    template: '%s | Orzando',
  },
  description: SITE_DESCRIPTION,
  openGraph: {
    siteName: 'Orzando',
    description: SITE_DESCRIPTION,
    locale: 'es_AR',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Orzando',
    description: SITE_DESCRIPTION,
  },
  appleWebApp: {
    capable: true,
    title: 'Orzando',
    statusBarStyle: 'black-translucent',
    // Pantalla de carga al abrir desde el ícono en la pantalla de inicio
    // (sin esto, iOS muestra una pantalla negra lisa mientras carga).
    startupImage: imagenesDeInicioApple(),
  },
};

import { SessionProvider } from '@/components/providers/session-provider';
import { BackToTop } from '@/components/layout/back-to-top';
import { CookieBanner } from '@/components/layout/cookie-banner';
import { BetaBanner } from '@/components/layout/beta-banner';
import { IaChat } from '@/components/admin/ia-chat';
import { AppToaster } from '@/components/providers/app-toaster';
import { OrganizationJsonLd, WebsiteJsonLd } from '@/components/seo/organization-jsonld';
import { UpdateBanner } from '@/components/layout/update-banner';
import { BotonVolver } from '@/components/layout/boton-volver';
import { AyudaBanner } from '@/components/layout/ayuda-banner';
import { AvisoNotificaciones } from '@/components/layout/aviso-notificaciones';
import { RUTA_INIT_SCRIPT } from '@/lib/navegacion';
import { Analytics } from '@vercel/analytics/next';

// Script bloqueante: corre ANTES de que se pinte la página (va en <head>,
// no en un componente de React que recién se hidrata después). Sin esto,
// el sitio siempre arrancaría en claro por una fracción de segundo y
// recién después saltaría a oscuro si esa era la preferencia guardada -un
// flash del tema equivocado en cada carga. Lee localStorage; si no hay
// nada guardado (primera visita), usa la preferencia del sistema
// operativo/navegador (prefers-color-scheme).
const THEME_INIT_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem('fay-theme');
    var dark = stored === 'dark' || (stored !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: el script de arriba le agrega "dark" a
    // esta misma etiqueta ANTES de que React hidrate, si corresponde -el
    // server nunca puede saber esa preferencia (vive en localStorage del
    // navegador), así que su className siempre difiere del que arma el
    // cliente. Es la discrepancia esperada que da este patrón (mismo
    // approach que recomienda Next.js para dark mode); sin este flag,
    // React tira un warning de hidratación en cada carga con el toggle en
    // oscuro. Solo tapa esto -un nivel, un atributo-, no otros mismatches
    // reales en el resto del árbol.
    <html lang="es" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: RUTA_INIT_SCRIPT }} />
        {/* Next ya no emite esta etiqueta (solo la nueva "mobile-web-app-capable"
            sin el prefijo apple-), pero Safari todavía la necesita para activar
            el modo standalone clásico -sin ella, ignora por completo los
            apple-touch-startup-image de abajo y siempre muestra pantalla negra. */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <OrganizationJsonLd />
        <WebsiteJsonLd />
      </head>
      <body className="min-h-dvh flex flex-col bg-background text-foreground antialiased">
        <SessionProvider>
          <a
            href="#contenido"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-md focus:bg-primary-solid focus:px-4 focus:py-2 focus:text-white"
          >
            Saltar al contenido
          </a>
          <BetaBanner />
          <Navbar />
          <AyudaBanner />
          <BotonVolver />
          <main id="contenido" className="flex-1">{children}</main>
          {/* pb-24 en celular: el botón flotante de "volver arriba" (esquina
              inferior derecha) tapaba los últimos links del pie. En celular
              los links van en dos columnas con zona táctil de 44px (antes
              eran una fila de texto de 12px apretada, difícil de tocar). */}
          <footer className="border-t border-border px-4 pt-8 pb-24 text-center text-sm text-muted space-y-3 sm:pb-8">
            <p>Orzando © {new Date().getFullYear()} - Estadísticas de Vela Argentina · orzando.com.ar</p>
            <p>
              <a href={`mailto:${EMAIL_PUBLICO}`} className="inline-flex min-h-11 items-center px-2 text-xs hover:text-foreground hover:underline">{EMAIL_PUBLICO}</a>
            </p>
            <nav className="mx-auto grid max-w-sm grid-cols-2 gap-x-2 text-sm sm:flex sm:max-w-none sm:flex-wrap sm:items-center sm:justify-center sm:gap-x-3 sm:text-xs">
              <Link href="/ayuda" className="flex min-h-11 items-center justify-center px-2 hover:text-foreground hover:underline sm:min-h-9">Ayuda y tutorial</Link>
              <Link href="/reglas" className="flex min-h-11 items-center justify-center px-2 hover:text-foreground hover:underline sm:min-h-9">Cómo se calculan los puntajes</Link>
              <Link href="/contacto" className="flex min-h-11 items-center justify-center px-2 hover:text-foreground hover:underline sm:min-h-9">Contacto</Link>
              <Link href="/agregar-app" className="flex min-h-11 items-center justify-center px-2 hover:text-foreground hover:underline sm:min-h-9">Agregar app</Link>
              <Link href="/aviso-legal" className="flex min-h-11 items-center justify-center px-2 hover:text-foreground hover:underline sm:min-h-9">Aviso legal</Link>
              <Link href="/privacidad" className="flex min-h-11 items-center justify-center px-2 hover:text-foreground hover:underline sm:min-h-9">Privacidad</Link>
              <Link href="/cookies" className="flex min-h-11 items-center justify-center px-2 hover:text-foreground hover:underline sm:min-h-9">Cookies</Link>
            </nav>
          </footer>
          <BackToTop />
          {/* Contenedor único para los avisos de abajo de la pantalla: si el
              aviso de cookies y el de actualización coinciden (visitante
              nuevo justo cuando sale un deploy), se apilan en vez de
              superponerse -antes cada uno se posicionaba fijo por su cuenta
              y quedaban uno encima del otro, ilegibles. */}
          {/* pointer-events-none: cuando ninguno de los dos está visible, este
              div queda con solo el padding del safe-area -sin esto, esa
              franja invisible en el borde inferior igual capturaría los
              toques (cada banner se pone pointer-events-auto de vuelta). */}
          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col pb-[env(safe-area-inset-bottom,0px)]">
            <AvisoNotificaciones />
            <CookieBanner />
            <UpdateBanner version={process.env.VERCEL_GIT_COMMIT_SHA ?? null} />
          </div>
          <IaChat />
          <AppToaster />
          {/* Mide visitas sin cookies (ver /privacidad): por eso va sin pasar por el consentimiento. */}
          <Analytics />
        </SessionProvider>
      </body>
    </html>
  );
}
