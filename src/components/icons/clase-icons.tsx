import Image from 'next/image';
// Logos de categoría para Orzando -los archivos que subió el usuario
// (public/logos-categorias/*.png), ya procesados a fondo transparente y
// recoloreados a #3B82F6 por scripts/process-real-logos.ts a partir de los
// originales en logos/. No son dibujos nuestros: son los logos reales de
// cada clase/asociación, usados acá para identificar la categoría de cada
// campeonato -no para promocionar ni dar a entender afiliación con esas
// asociaciones.
import { ImgHTMLAttributes } from 'react';

export type ClaseIconSlug =
  | '29er' | '420' | 'f18' | 'finn' | 'grumete' | 'ilca' | 'j24' | 'j70'
  | 'optimist' | 'raptor' | 's33' | 'snipe' | 'star';

export const CLASE_ICONOS: Record<ClaseIconSlug, { label: string }> = {
  '29er': { label: '29er' },
  '420': { label: '420' },
  f18: { label: 'F18' },
  finn: { label: 'Finn' },
  grumete: { label: 'Grumete' },
  ilca: { label: 'ILCA' },
  j24: { label: 'J24' },
  j70: { label: 'J70' },
  optimist: { label: 'Optimist' },
  raptor: { label: 'RAPTOR' },
  s33: { label: 'S33' },
  snipe: { label: 'Snipe' },
  star: { label: 'Star' },
};

/**
 * Slugs que se muestran como categoría propia en la marquesina
 * (ClaseMarquee). No son todos los que tienen ícono: "optimist" sigue
 * en CLASE_ICONOS/slugDeClase porque las clases reales de la base
 * ("Optimist Principiantes", "Optimist Timoneles") necesitan ese ícono en
 * sus badges y cards -pero no existe ninguna clase que se llame solo
 * "Optimist", así que mostrarlo en la marquesina como si fuera una
 * categoría en sí misma sería engañoso.
 */
export const SLUGS_MARQUESINA: ClaseIconSlug[] = (
  Object.keys(CLASE_ICONOS) as ClaseIconSlug[]
).filter((slug) => slug !== 'optimist');

/**
 * Matchea el nombre de una Clase de la base (ej: "ILCA 6 (Laser Radial)",
 * "Optimist Principiantes") contra el slug de ícono que le corresponde.
 * Varias clases distintas de la base comparten un mismo ícono (las tres
 * ILCA, las tres variantes de Optimist) -por eso es un match por palabra
 * clave y no un mapeo 1 a 1 por id.
 */
export function slugDeClase(nombreClase: string): ClaseIconSlug | null {
  const n = nombreClase.toLowerCase();
  if (n.includes('29er')) return '29er';
  if (n.includes('420')) return '420';
  if (n.includes('f18')) return 'f18';
  if (n.includes('finn')) return 'finn';
  if (n.includes('grumete')) return 'grumete';
  if (n.includes('ilca') || n.includes('laser')) return 'ilca';
  if (n.includes('j24') || n.includes('j 24')) return 'j24';
  if (n.includes('j70') || n.includes('j 70')) return 'j70';
  if (n.includes('optimist')) return 'optimist';
  if (n.includes('raptor')) return 'raptor';
  if (n.includes('s33')) return 's33';
  if (n.includes('snipe')) return 'snipe';
  if (n.includes('star')) return 'star';
  return null;
}

interface ClaseIconProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'width' | 'height' | 'srcSet'> {
  nombreClase: string;
}

export function ClaseIcon({ nombreClase, ...props }: ClaseIconProps) {
  const slug = slugDeClase(nombreClase);
  if (!slug) return null;
  // Los PNG originales pesan ~20 KB y se muestran a 16-56px: next/image los
  // sirve en WebP/AVIF al tamaño real. width/height (64) solo fijan la
  // relación de aspecto y el máximo a pedir; el tamaño visible lo sigue
  // dando el className de cada lugar.
  return (
    <Image src={`/logos-categorias/${slug}.png`} alt={CLASE_ICONOS[slug].label} width={64} height={64} {...props} />
  );
}
