// Yerevan's weather in the home page hero, from our server (GET /api/weather → { temperature, text, updatedAt }).
// The weather is extra information: on any error the badge shows nothing and the page works as usual.
import { useEffect, useState } from 'react';

// One request per page load: React's StrictMode runs effects twice in development, both share this one
let request = null;
function loadWeather() {
  // Միայն մեր սերվերին. Open-Meteo-ին դիմում է սերվերը, ոչ թե էջը
  request = request || fetch('/api/weather')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
    .then((d) => {
      if (typeof d.temperature !== 'number' || typeof d.text !== 'string') throw new Error('bad data');
      return d;
    })
    .catch((e) => { request = null; throw e; }); // after an error the next page visit tries again
  return request;
}

export default function WeatherBadge() {
  const [state, setState] = useState({ status: 'loading', data: null });

  // Մեկ անգամ, էջը բացվելիս ([]՝ կախվածություններ չկան)
  useEffect(() => {
    let alive = true;
    loadWeather()
      .then((d) => { if (alive) setState({ status: 'ok', data: d }); })
      .catch(() => { if (alive) setState({ status: 'error', data: null }); });
    return () => { alive = false; };
  }, []);

  if (state.status === 'loading') return <p className="weather-badge is-loading">Եղանակը բեռնվում է…</p>;
  // Ցանկացած սխալի դեպքում ոչինչ չենք ցույց տալիս
  if (state.status === 'error') return null;

  const { temperature, text } = state.data;
  return (
    <p className="weather-badge" aria-label={`Երևան՝ ${temperature}°C, ${text}`}>
      <span className="weather-icon" aria-hidden="true">{weatherIcon(text)}</span>
      <span className="weather-city">Երևան</span>
      <span className="weather-temp">{temperature}°C</span>
      <span className="weather-text">{text}</span>
    </p>
  );
}

// A picture for the server's Armenian weather word
export function weatherIcon(text) {
  if (text === 'Պարզ') return '☀️';
  if (text === 'Հիմնականում պարզ') return '🌤️';
  if (text === 'Մասամբ ամպամած') return '⛅';
  if (text === 'Ամպամած') return '☁️';
  if (text === 'Մառախուղ') return '🌫️';
  if (text === 'Մանր անձրև' || text === 'Անձրև') return '🌧️';
  if (text === 'Տեղատարափ') return '🌦️';
  if (text === 'Ձյուն' || text === 'Ձյան տեղումներ') return '❄️';
  if (text === 'Ամպրոպ') return '⛈️';
  return '🌡️';
}
