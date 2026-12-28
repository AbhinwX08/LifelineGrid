import type { WeatherSnapshot } from '../../services/public-stats.service';

export function wmoWeatherLabel(code: number | null): string {
  if (code === null || code === undefined) return 'Unknown';
  if (code === 0) return 'Clear Sky';
  if (code === 1) return 'Mainly Clear';
  if (code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Foggy';
  if (code >= 51 && code <= 55) return 'Light Drizzle';
  if (code === 56 || code === 57) return 'Freezing Drizzle';
  if (code >= 61 && code <= 65) return 'Rain';
  if (code === 66 || code === 67) return 'Freezing Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain Showers';
  if (code === 85 || code === 86) return 'Snow Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Variable';
}

export function pickNearestWeather(
  locations: WeatherSnapshot[],
  lat: number | null | undefined,
  lng: number | null | undefined
): WeatherSnapshot | null {
  if (locations.length === 0) return null;
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return locations[0] ?? null;
  }
  let best = locations[0]!;
  let bestDist = Infinity;
  for (const loc of locations) {
    const dLat = loc.latitude - lat;
    const dLng = loc.longitude - lng;
    const d = dLat * dLat + dLng * dLng;
    if (d < bestDist) {
      bestDist = d;
      best = loc;
    }
  }
  return best;
}
