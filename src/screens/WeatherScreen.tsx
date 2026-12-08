import React, { useState } from 'react';
import {
  CheckCircle2,
  CloudRain,
  CloudSun,
  Droplets,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Thermometer,
  TriangleAlert,
  Wind,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { searchTowns } from '../services/weather';
import type { WeatherLocation } from '../types/models';
import { PageHeader } from '../components/ui/CommonUI';

const QUICK_TOWNS: WeatherLocation[] = [
  { name: 'Mandya', region: 'Karnataka, India', latitude: 12.5218, longitude: 76.8951 },
  { name: 'Mysuru', region: 'Karnataka, India', latitude: 12.2958, longitude: 76.6394 },
  { name: 'Hassan', region: 'Karnataka, India', latitude: 13.0072, longitude: 76.0962 },
  { name: 'Maddur', region: 'Karnataka, India', latitude: 12.5841, longitude: 77.0439 },
  { name: 'Tumakuru', region: 'Karnataka, India', latitude: 13.3392, longitude: 77.114 },
];

export const WeatherScreen: React.FC = () => {
  const {
    weatherLocation,
    weather,
    weatherLoading,
    weatherError,
    refreshWeather,
    updateWeatherLocation,
    navigate,
  } = useApp();

  const [townQuery, setTownQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<WeatherLocation[]>([]);
  const [searchErr, setSearchErr] = useState<string | null>(null);

  const handleSearchTown = async (e: React.FormEvent) => {
    e.preventDefault();
    if (townQuery.trim().length < 2) return;
    setSearching(true);
    setSearchErr(null);
    try {
      const found = await searchTowns(townQuery);
      setResults(found);
      if (found.length === 0) setSearchErr('No matching town found. Try another town name.');
    } catch {
      setSearchErr('Unable to search towns while offline.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectTown = async (loc: WeatherLocation) => {
    setResults([]);
    setTownQuery('');
    await updateWeatherLocation(loc);
  };

  const verdictBadge = (v: 'GOOD' | 'CAUTION' | 'AVOID') =>
    v === 'GOOD' ? 'badge-success' : v === 'CAUTION' ? 'badge-warning' : 'badge-danger';

  return (
    <div className="space-y-4">
      <PageHeader
        title="Spray Weather Advisory"
        subtitle={`${weatherLocation.name}, ${weatherLocation.region}`}
        onBack={() => navigate('home')}
        rightAction={
          <button
            type="button"
            onClick={() => refreshWeather()}
            disabled={weatherLoading}
            className="min-h-[44px] min-w-[44px] rounded-2xl app-surface border app-border flex items-center justify-center"
            aria-label="Refresh weather"
          >
            <RefreshCw className={`w-4 h-4 ${weatherLoading ? 'animate-spin' : ''}`} />
          </button>
        }
      />

      {/* Town Search Picker */}
      <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
        <form onSubmit={handleSearchTown} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 app-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={townQuery}
              onChange={(e) => setTownQuery(e.target.value)}
              placeholder="Search village, taluk, or town (e.g. Mandya)..."
              className="w-full min-h-[46px] pl-10 pr-3 rounded-xl app-surface-variant border app-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="min-h-[46px] px-4 rounded-xl app-primary-bg font-semibold text-sm shrink-0"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Find'}
          </button>
        </form>

        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {QUICK_TOWNS.map((t) => (
            <button
              key={t.name}
              type="button"
              onClick={() => handleSelectTown(t)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${
                weatherLocation.name === t.name
                  ? 'app-primary-bg border-transparent'
                  : 'app-surface-variant app-border'
              }`}
            >
              {t.name}
            </button>
          ))}
        </div>

        {searchErr && <p className="text-xs text-red-600 font-medium">{searchErr}</p>}

        {results.length > 0 && (
          <div className="divide-y divide-[var(--outline)]/60 rounded-xl border app-border overflow-hidden">
            {results.map((loc, idx) => (
              <button
                key={`${loc.name}-${idx}`}
                type="button"
                onClick={() => handleSelectTown(loc)}
                className="w-full px-3.5 py-3 flex items-center justify-between text-left app-surface hover:opacity-80"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <MapPin className="w-4 h-4 app-primary-text shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{loc.name}</p>
                    <p className="text-xs app-text-muted truncate">{loc.region}</p>
                  </div>
                </div>
                <span className="text-[11px] font-mono-num app-text-muted shrink-0">
                  {loc.latitude.toFixed(2)}, {loc.longitude.toFixed(2)}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {weatherError && !weather && (
        <div className="rounded-2xl badge-danger p-4 text-sm font-medium">{weatherError}</div>
      )}

      {weather && (
        <>
          {/* Current Verdict Summary */}
          <section className="rounded-[20px] app-surface border app-border p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`px-3 py-1 rounded-lg text-xs font-bold ${verdictBadge(weather.verdict)}`}>
                    {weather.verdictLabel}
                  </span>
                  {weather.isCachedOffline && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold badge-warning">
                      Cached Offline
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-bold mt-2">{weather.headline}</h2>
              </div>
              {weather.verdict === 'AVOID' ? (
                <CloudRain className="w-9 h-9 text-red-600 shrink-0" />
              ) : (
                <CloudSun className="w-9 h-9 app-primary-text shrink-0" />
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-2xl app-surface-variant p-3">
                <div className="flex items-center gap-1.5 text-xs app-text-muted">
                  <Thermometer className="w-3.5 h-3.5" /> Temp
                </div>
                <p className="text-lg font-extrabold font-mono-num mt-1">{weather.currentTempC}°C</p>
              </div>
              <div className="rounded-2xl app-surface-variant p-3">
                <div className="flex items-center gap-1.5 text-xs app-text-muted">
                  <Wind className="w-3.5 h-3.5" /> Wind
                </div>
                <p className="text-lg font-extrabold font-mono-num mt-1">{weather.currentWindKmh} km/h</p>
              </div>
              <div className="rounded-2xl app-surface-variant p-3">
                <div className="flex items-center gap-1.5 text-xs app-text-muted">
                  <Droplets className="w-3.5 h-3.5" /> Humidity
                </div>
                <p className="text-lg font-extrabold font-mono-num mt-1">{weather.currentHumidityPct}%</p>
              </div>
              <div className="rounded-2xl app-surface-variant p-3">
                <div className="flex items-center gap-1.5 text-xs app-text-muted">
                  <CloudRain className="w-3.5 h-3.5" /> 12h Rain
                </div>
                <p className="text-lg font-extrabold font-mono-num mt-1">{weather.next12hMaxRainProbPct}%</p>
              </div>
            </div>
          </section>

          {/* Best Spray Time Windows */}
          <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
            <h3 className="text-sm font-bold">Best Spray Time Windows (Next 12 Hours)</h3>
            {weather.bestWindows.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {weather.bestWindows.map((w) => (
                  <div key={w.timeISO} className="rounded-2xl badge-success p-3">
                    <p className="text-sm font-bold font-mono-num">{w.hourLabel}</p>
                    <p className="text-xs mt-1 font-mono-num">
                      {w.tempC}°C · {w.windKmh} km/h
                    </p>
                    <p className="text-[11px] opacity-85">Rain {w.rainProbPct}%</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl badge-warning p-3.5 text-xs font-medium flex items-center gap-2">
                <TriangleAlert className="w-4 h-4 shrink-0" />
                <span>No ideal low-wind/rain-free windows in the next 12 hours. Re-check early tomorrow morning.</span>
              </div>
            )}
          </section>

          {/* Actionable Spray Tips */}
          <section className="rounded-[20px] app-surface border app-border p-4 space-y-2.5">
            <h3 className="text-sm font-bold">Actionable Spray Guidance</h3>
            <ul className="space-y-2">
              {weather.tips.map((tip, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2 className="w-4 h-4 app-primary-text shrink-0 mt-0.5" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Hourly 12h Forecast */}
          <section className="rounded-[20px] app-surface border app-border p-4 space-y-3">
            <h3 className="text-sm font-bold">Next 12 Hours Breakdown</h3>
            <div className="divide-y divide-[var(--outline)]/50">
              {weather.hourly.map((h) => (
                <div key={h.timeISO} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold font-mono-num">{h.hourLabel}</span>
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${verdictBadge(h.verdict)}`}>
                        {h.verdict}
                      </span>
                    </div>
                    <p className="text-xs app-text-muted truncate mt-0.5">{h.reason}</p>
                  </div>
                  <div className="text-right text-xs font-mono-num shrink-0">
                    <p className="font-bold">{h.tempC}°C · {h.windKmh} km/h</p>
                    <p className="app-text-muted">Rain {h.rainProbPct}% ({h.precipMm}mm)</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
