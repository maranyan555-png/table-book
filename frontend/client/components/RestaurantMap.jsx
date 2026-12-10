// The venue's address on a map, from our server (GET /api/restaurants/:id/location → { lat, lon, name }).
// The server asks OpenStreetMap Nominatim; the map itself is OpenStreetMap's embedded map.
// The map is extra information: if the address isn't found or on any error, nothing is shown.
import { useEffect, useState } from 'react';
import { Icon } from '../ui';

const D_LON = 0.004; // half the map width, in degrees (a few streets around the venue)
const D_LAT = 0.0025;

// One request per venue: React's StrictMode runs effects twice in development, both share this one
const requests = new Map();
function loadLocation(restaurantId) {
  if (!requests.has(restaurantId)) {
    // Միայն մեր սերվերին. Nominatim-ին դիմում է սերվերը, ոչ թե էջը
    const p = fetch(`/api/restaurants/${encodeURIComponent(restaurantId)}/location`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((d) => {
        if (typeof d.lat !== 'number' || typeof d.lon !== 'number') throw new Error('bad data');
        return d;
      })
      .catch((e) => { requests.delete(restaurantId); throw e; }); // after an error the next visit tries again
    requests.set(restaurantId, p);
  }
  return requests.get(restaurantId);
}

export default function RestaurantMap({ restaurantId, title, address }) {
  const [state, setState] = useState({ status: 'loading', data: null });

  // Մեկ անգամ, էջը բացվելիս (կամ երբ փոխվում է վայրը)
  useEffect(() => {
    let alive = true;
    loadLocation(restaurantId)
      .then((d) => { if (alive) setState({ status: 'ok', data: d }); })
      .catch(() => { if (alive) setState({ status: 'error', data: null }); });
    return () => { alive = false; };
  }, [restaurantId]);

  if (state.status === 'loading') return <div className="venue-map is-loading" aria-label="Քարտեզը բեռնվում է…"><div className="venue-map-skeleton" /></div>;
  // Հասցեն չի գտնվել կամ սխալ է. ոչինչ չենք ցույց տալիս
  if (state.status === 'error') return null;

  const { lat, lon } = state.data;
  const bbox = [lon - D_LON, lat - D_LAT, lon + D_LON, lat + D_LAT].join(',');
  const big = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
  return (
    <figure className="venue-map">
      <figcaption className="venue-map-head">
        <span className="venue-map-pin"><Icon name="pin" /></span>
        <span className="venue-map-addr">
          <strong>Որտեղ է</strong>
          <span>{address}</span>
        </span>
      </figcaption>
      <div className="venue-map-frame">
        <iframe
          title={`${title} — քարտեզ`}
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lon}`}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
        <a className="venue-map-open" href={big} target="_blank" rel="noopener noreferrer">
          Բացել մեծ քարտեզում <span aria-hidden="true">↗</span>
        </a>
        {/* OpenStreetMap's long bar at the bottom of the map is cut off; its license still requires this short credit */}
        <a className="venue-map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
      </div>
    </figure>
  );
}
