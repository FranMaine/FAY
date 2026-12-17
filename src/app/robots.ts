import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

// /admin, /mi-perfil y /vincular son privados (requieren sesión, y /admin
// además requiere rol ADMIN) -no aportan nada indexados, y /admin en
// particular no debería aparecer nunca en un resultado de búsqueda. La API
// tampoco tiene sentido para un buscador.
// Crawlers de IA y scrapers: recorren las miles de fichas de regatistas y
// gastan el CPU del plan gratis de Vercel sin traer visitas. Además de pedirlo
// acá (lo respetan los que cumplen), el Firewall de Vercel los bloquea.
const BOTS_BLOQUEADOS = [
  'Reflectionbot', 'GoogleOther', 'Bytespider', 'PetalBot', 'AhrefsBot', 'SemrushBot', 'MJ12bot', 'DotBot',
  'DataForSeoBot', 'Amazonbot', 'ClaudeBot', 'GPTBot', 'CCBot', 'meta-externalagent', 'PerplexityBot',
  'ImagesiftBot', 'Diffbot', 'omgili',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/admin/', '/mi-perfil', '/vincular', '/api/'],
      },
      { userAgent: BOTS_BLOQUEADOS, disallow: '/' },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
