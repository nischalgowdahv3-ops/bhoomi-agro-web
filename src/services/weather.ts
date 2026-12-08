import type { WeatherLocation } from '../types/models';

export type SprayVerdict = 'GOOD' | 'CAUTION' | 'AVOID';

export interface HourlySprayWindow {
  timeISO: string;
  hourLabel: string;
  tempC: number;
  windKmh: number;
  humidityPct: number;
  rainProbPct: number;
  precipMm: number;
  verdict: SprayVerdict;
  reason: string;
}

export interface WeatherAdvisory {
  location: WeatherLocation;
  fetchedAtMillis: number;
  currentTempC: number;
  currentWindKmh: number;
  currentHumidityPct: number;
  currentPrecipMm: number;
  next12hMaxRainProbPct: number;
  next12hTotalPrecipMm: number;
  verdict: SprayVerdict;
  verdictLabel: string;
  headline: string;
  tips: string[];
  hourly: HourlySprayWindow[];
  bestWindows: HourlySprayWindow[];
  isCachedOffline?: boolean;
}

function evaluateHour(
  tempC: number,
  windKmh: number,
  humidityPct: number,
  rainProbPct: number,
  precipMm: number
): { verdict: SprayVerdict; reason: string } {
  if (precipMm >= 0.5 || rainProbPct >= 60) {
    return { verdict: 'AVOID', reason: 'High rain risk — spray wash-off likely' };
  }
  if (windKmh >= 18) {
    return { verdict: 'AVOID', reason: 'Strong wind — severe spray drift risk' };
  }
  if (tempC >= 36) {
    return { verdict: 'AVOID', reason: 'Excessive heat — high leaf scorch & evaporation risk' };
  }
  if (rainProbPct >= 30 || precipMm > 0) {
    return { verdict: 'CAUTION', reason: 'Light rain possible — add sticker/spreader' };
  }
  if (windKmh >= 12) {
    return { verdict: 'CAUTION', reason: 'Moderate wind — use low-drift nozzle & keep boom low' };
  }
  if (tempC >= 32 || humidityPct < 35) {
    return { verdict: 'CAUTION', reason: 'Warm/dry air — prefer early morning or late evening' };
  }
  return { verdict: 'GOOD', reason: 'Calm wind, dry foliage, favorable temperature' };
}

export function getVerdictLabel(verdict: SprayVerdict): string {
  if (verdict === 'GOOD') return 'Good to Spray';
  if (verdict === 'CAUTION') return 'Spray with Caution';
  return 'Avoid Spraying';
}

const CACHE_KEY = 'bhoomi_weather_cache_v1';

export async function fetchWeatherAdvisory(location: WeatherLocation): Promise<WeatherAdvisory> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
    location.latitude
  )}&longitude=${encodeURIComponent(
    location.longitude
  )}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,wind_speed_10m&timezone=auto&forecast_days=2`;

  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Weather service unavailable');
    const data = await resp.json();

    const currentTempC = Math.round((data.current?.temperature_2m ?? 28) * 10) / 10;
    const currentWindKmh = Math.round((data.current?.wind_speed_10m ?? 6) * 10) / 10;
    const currentHumidityPct = Math.round(data.current?.relative_humidity_2m ?? 60);
    const currentPrecipMm = Math.round((data.current?.precipitation ?? 0) * 10) / 10;

    const times: string[] = data.hourly?.time || [];
    const temps: number[] = data.hourly?.temperature_2m || [];
    const hums: number[] = data.hourly?.relative_humidity_2m || [];
    const rainProbs: number[] = data.hourly?.precipitation_probability || [];
    const precips: number[] = data.hourly?.precipitation || [];
    const winds: number[] = data.hourly?.wind_speed_10m || [];

    const nowMs = Date.now();
    let startIdx = times.findIndex((t) => new Date(t).getTime() >= nowMs - 30 * 60 * 1000);
    if (startIdx < 0) startIdx = 0;

    const hourly: HourlySprayWindow[] = [];
    for (let i = startIdx; i < Math.min(startIdx + 12, times.length); i++) {
      const tempC = Math.round((temps[i] ?? currentTempC) * 10) / 10;
      const windKmh = Math.round((winds[i] ?? currentWindKmh) * 10) / 10;
      const humidityPct = Math.round(hums[i] ?? currentHumidityPct);
      const rainProbPct = Math.round(rainProbs[i] ?? 0);
      const precipMm = Math.round((precips[i] ?? 0) * 10) / 10;
      const evalRes = evaluateHour(tempC, windKmh, humidityPct, rainProbPct, precipMm);
      const d = new Date(times[i]);
      const hourLabel = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });

      hourly.push({
        timeISO: times[i],
        hourLabel,
        tempC,
        windKmh,
        humidityPct,
        rainProbPct,
        precipMm,
        verdict: evalRes.verdict,
        reason: evalRes.reason,
      });
    }

    const next12hMaxRainProbPct = hourly.reduce((m, h) => Math.max(m, h.rainProbPct), 0);
    const next12hTotalPrecipMm =
      Math.round(hourly.reduce((sum, h) => sum + h.precipMm, 0) * 10) / 10;

    // Evaluate immediate current + next 3 hours for overall banner verdict
    const nearHours = hourly.slice(0, 3);
    const nearRainProb = nearHours.reduce((m, h) => Math.max(m, h.rainProbPct), 0);
    const nearPrecip = nearHours.reduce((m, h) => Math.max(m, h.precipMm), currentPrecipMm);
    const currentEval = evaluateHour(
      currentTempC,
      currentWindKmh,
      currentHumidityPct,
      nearRainProb,
      nearPrecip
    );

    const bestWindows = hourly.filter((h) => h.verdict === 'GOOD').slice(0, 4);

    const tips: string[] = [];
    if (currentEval.verdict === 'AVOID') {
      tips.push('Hold spraying for now until rain subsides or wind drops below 12 km/h.');
    } else if (currentEval.verdict === 'CAUTION') {
      tips.push('Use a silicon/non-ionic sticker (0.5 ml/L) and keep nozzle close to crop canopy.');
    } else {
      tips.push('Favorable spraying window — maintain uniform nozzle pressure and full leaf coverage.');
    }
    if (currentTempC >= 30) {
      tips.push('Avoid spraying between 11:30 AM and 3:30 PM to prevent rapid evaporation and leaf burn.');
    }
    if (next12hMaxRainProbPct >= 40) {
      tips.push(`Rain probability reaches ${next12hMaxRainProbPct}% in the next 12 hours — allow at least 2-3 rain-free hours after application.`);
    }
    tips.push('Wear mask, gloves, and wash hands thoroughly after mixing or spraying.');

    const headline =
      currentEval.verdict === 'GOOD'
        ? `Calm ${currentWindKmh} km/h wind · ${nearRainProb}% rain chance next 3h`
        : currentEval.reason;

    const advisory: WeatherAdvisory = {
      location,
      fetchedAtMillis: Date.now(),
      currentTempC,
      currentWindKmh,
      currentHumidityPct,
      currentPrecipMm,
      next12hMaxRainProbPct,
      next12hTotalPrecipMm,
      verdict: currentEval.verdict,
      verdictLabel: getVerdictLabel(currentEval.verdict),
      headline,
      tips,
      hourly,
      bestWindows,
      isCachedOffline: false,
    };

    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(advisory));
    } catch {
      // ignore quota error
    }
    return advisory;
  } catch (err) {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as WeatherAdvisory;
        return { ...parsed, isCachedOffline: true };
      }
    } catch {
      // ignore parse error
    }
    throw err;
  }
}

export async function searchTowns(query: string): Promise<WeatherLocation[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    q
  )}&count=8&language=en&format=json`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('Location search failed');
  const data = await resp.json();
  const results = Array.isArray(data.results) ? data.results : [];
  return results.map((r: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }) => ({
    name: r.name,
    region: [r.admin1, r.country].filter(Boolean).join(', ') || 'India',
    latitude: r.latitude,
    longitude: r.longitude,
  }));
}
