import type { NearbyHospitalRecord } from '../services/patient.service';

/**
 * Hospital Image Registry (Keyed by stable hospital `facilityCode`, never array position).
 *
 * Extracted directly from the user-uploaded PDF (19 embedded pages/photos):
 * - 18 photos mapped to the 18 existing database hospital records (verified by building signage where present).
 * - Extra PDF page 8 (`नागरिक अस्पताल पंचकूला` / Civil Hospital Panchkula) is preserved unassigned at
 *   `/assets/hospitals/unassigned-page-08-civil-hospital-pkl.jpg` because `H-PKL-06` already has an exact
 *   signage match on PDF page 18 (`PANCHKULA CIVIL CARE`).
 *
 * To replace any hospital photograph later, overwrite the asset file or update the path below.
 */
export const HOSPITAL_IMAGE_MAP: Record<string, string> = {
  'H-CHD-PG': '/assets/hospitals/H-CHD-PG.jpg',           // PDF p.1 — ADVANCED TRAUMA CENTRE
  'H-CHD-16': '/assets/hospitals/H-CHD-16.jpg',           // PDF p.2 — Chandigarh Sector 16 General
  'H-CHD-32': '/assets/hospitals/H-CHD-32.jpg',           // PDF p.10 — Administrative Block (GMCH-32)
  'H-CHD-44': '/assets/hospitals/H-CHD-44.jpg',           // PDF p.3 — Grecian Hospital
  'HOSP-CITY-01': '/assets/hospitals/HOSP-CITY-01.jpg',   // PDF p.4 — CITY CENTRAL HOSPITAL PVT. LTD.
  'HOSP-EAST-04': '/assets/hospitals/HOSP-EAST-04.jpg',   // PDF p.11 — Modern Hospital exterior
  'HOSP-GREEN-05': '/assets/hospitals/HOSP-GREEN-05.jpg', // PDF p.12 — Greenfield Center for Wellness / CHCFC
  'H-MOH-82': '/assets/hospitals/H-MOH-82.jpg',           // PDF p.13 — MOHALI AERO URGENT CENTER (exact)
  'H-MOH-66': '/assets/hospitals/H-MOH-66.jpg',           // PDF p.5 — Phase 6 Emergency (Punjabi signage)
  'H-MOH-70': '/assets/hospitals/H-MOH-70.jpg',           // PDF p.6 — Amcare
  'H-MOH-78': '/assets/hospitals/H-MOH-78.jpg',           // PDF p.7 — Max Healthcare
  'HOSP-NORTH-02': '/assets/hospitals/HOSP-NORTH-02.jpg', // PDF p.14 — NORTHGATE GENERAL HOSPITAL (exact)
  'HOSP-OAK-06': '/assets/hospitals/HOSP-OAK-06.jpg',     // PDF p.15 — OAKRIDGE URGENT CARE CLINIC (exact)
  'H-PKL-06': '/assets/hospitals/H-PKL-06.jpg',           // PDF p.18 — PANCHKULA CIVIL CARE (exact)
  'H-PKL-CH': '/assets/hospitals/H-PKL-CH.jpg',           // PDF p.16 — PANCHKULA COMMUNITY CLINIC (exact)
  'H-PKL-11': '/assets/hospitals/H-PKL-11.jpg',           // PDF p.17 — PANCHKULA SECTOR 11 TRAUMA & ORTHO (exact)
  'H-PKL-21': '/assets/hospitals/H-PKL-21.jpg',           // PDF p.9 — SHIVALIK HOSPITAL (exact)
  'HOSP-RIVER-03': '/assets/hospitals/HOSP-RIVER-03.jpg', // PDF p.19 — RIVERVIEW TERTIARY CENTER (exact)
};

const placeholderCache = new Map<string, string>();

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function buildNeutralHospitalPlaceholder(
  hospital: Pick<NearbyHospitalRecord, 'facilityCode' | 'name' | 'facilityType'>
): string {
  const key = `${hospital.facilityCode}|${hospital.name}`;
  const cached = placeholderCache.get(key);
  if (cached) return cached;

  const cleanName = hospital.name.replace(/\s*\[DEMO\]/i, '').trim();
  const shortCode = hospital.facilityCode || 'HOSP';
  const typeLabel = hospital.facilityType.replaceAll('_', ' ');
  const initials =
    cleanName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'H';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440" viewBox="0 0 640 440">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#f1f8f7"/>
        <stop offset="100%" stop-color="#d7ece9"/>
      </linearGradient>
    </defs>
    <rect width="640" height="440" fill="url(#bg)"/>
    <rect x="24" y="24" width="592" height="392" rx="20" fill="none" stroke="#8cbab5" stroke-width="2" stroke-dasharray="8 6"/>
    <g transform="translate(320 175)">
      <circle r="54" fill="#ffffff" stroke="#077d73" stroke-width="3" opacity="0.95"/>
      <path d="M-16 0h32M0 -16v32" stroke="#077d73" stroke-width="7" stroke-linecap="round"/>
    </g>
    <text x="320" y="268" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="22" font-weight="700" fill="#102533">${escapeXml(shortCode)}</text>
    <text x="320" y="298" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="15" font-weight="600" fill="#3f6266">${escapeXml(typeLabel)}</text>
    <text x="320" y="344" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="13" font-weight="500" fill="#638083">Image pending · ${escapeXml(initials)}</text>
  </svg>`;

  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  placeholderCache.set(key, uri);
  return uri;
}

export function resolveHospitalImage(
  hospital: Pick<NearbyHospitalRecord, 'id' | 'facilityCode' | 'name' | 'facilityType'>
): { src: string; isPlaceholder: boolean } {
  const mapped =
    HOSPITAL_IMAGE_MAP[hospital.facilityCode] ??
    HOSPITAL_IMAGE_MAP[hospital.id];
  if (mapped) {
    return { src: mapped, isPlaceholder: false };
  }
  return {
    src: buildNeutralHospitalPlaceholder(hospital),
    isPlaceholder: true,
  };
}
