// The weather forecast for the chosen booking day, from our server
// (GET /api/weather/forecast?date=YYYY-MM-DD → { date, max, min, text }).
// The forecast is extra information: for days too far ahead or on any error, nothing is shown.
import { useEffect, useState } from 'react';
import { fmt } from '../shared';
import { weatherIcon } from './WeatherBadge';

// One request per day: React's StrictMode runs effects twice in development, both share this one
const requests = new Map();
function loadForecast(date) {
  if (!requests.has(date)) {
    // Միայն մեր սերվերին. Open-Meteo-ին դիմում է սերվերը, ոչ թե էջը
    const p = fetch('/api/weather/forecast?date=' + encodeURIComponent(date))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((d) => {
        if (typeof d.max !== 'number' || typeof d.min !== 'number' || typeof d.text !== 'string') throw new Error('bad data');
        return d;
      })
      .catch((e) => { requests.delete(date); throw e; }); // after an error the next try asks again
    requests.set(date, p);
  }
  return requests.get(date);
}

// ---- The next 7 days at once (for the day buttons of the booking form) ----
let weekRequest = null;
function loadWeek() {
  // Միայն մեր սերվերին. Open-Meteo-ին դիմում է սերվերը, ոչ թե էջը
  weekRequest = weekRequest || fetch('/api/weather/forecast')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
    .then((d) => {
      if (!d || !Array.isArray(d.days)) throw new Error('bad data');
      return Object.fromEntries(d.days.filter((x) => typeof x.max === 'number' && typeof x.text === 'string').map((x) => [x.date, x]));
    })
    .catch((e) => { weekRequest = null; throw e; }); // after an error the next page visit tries again
  return weekRequest;
}

// { 'YYYY-MM-DD': { date, max, min, text } } for the next 7 days; {} while loading or on any error
export function useWeekForecast() {
  const [days, setDays] = useState({});
  // Մեկ անգամ, էջը բացվելիս
  useEffect(() => {
    let alive = true;
    // Սխալի դեպքում կոճակները մնում են առանց եղանակի
    loadWeek().then((d) => { if (alive) setDays(d); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return days;
}

// A small "☀️ 5°" for one day button; nothing when that day has no forecast
export function DayWeather({ day }) {
  if (!day) return null;
  return <span className="day-weather" title={`${day.text}, ${day.max}° / ${day.min}°`}>{weatherIcon(day.text)} {day.max}°</span>;
}

export default function ForecastBadge({ date }) {
  const [state, setState] = useState({ status: 'loading', data: null });

  // Ամեն անգամ, երբ փոխվում է ընտրված օրը
  useEffect(() => {
    let alive = true;
    setState({ status: 'loading', data: null });
    loadForecast(date)
      .then((d) => { if (alive) setState({ status: 'ok', data: d }); })
      .catch(() => { if (alive) setState({ status: 'error', data: null }); });
    return () => { alive = false; };
  }, [date]);

  if (state.status === 'loading') return <p className="forecast-badge is-loading">Կանխատեսումը բեռնվում է…</p>;
  // Այդ օրվա կանխատեսում չկա կամ սխալ է. ոչինչ չենք ցույց տալիս
  if (state.status === 'error') return null;

  const { max, min, text } = state.data;
  const day = fmt.date(date, { weekday: 'long' });
  return (
    <p className="forecast-badge" aria-label={`${day}՝ ${max}°C / ${min}°C, ${text}`}>
      <span className="forecast-icon" aria-hidden="true">{weatherIcon(text)}</span>
      <span className="forecast-day">{day}</span>
      <span className="forecast-temp">{max}° <small>/ {min}°</small></span>
      <span className="forecast-text">{text}</span>
    </p>
  );
}
