// Helpers shared by the admin sections.
import { useEffect, useState } from 'react';
import { t } from '../../shared';
import { errorText, toast } from '../../ui';
import { useAsync, useLive } from '../../hooks';

// Loads a section's data and reloads it on every data change (this tab or another).
// Batched: an action that saves and then reloads itself triggers only one extra reload.
export function useAdminData(fn, deps) {
  const res = useAsync(fn, deps);
  useLive(res.reload, 50);
  return res;
}

// Runs an admin action: toast on success / error, then reload
export async function act(fn, done, savedText = t('common.saved')) {
  try { await fn(); if (savedText) toast(savedText, 'success'); } catch (err) { toast(errorText(err), 'error'); }
  if (done) done();
}

// Filters are kept while moving between the admin tabs
export const bookingFilters = { restaurantId: '', date: '', status: '', q: '' };
export const orderFilters = { restaurantId: '', status: '', q: '' };
export const userFilters = { q: '' };

// Filter values with the change applied after a short pause (typing); saved into `store` for the next visit
export function useFilters(store) {
  const [f, setF] = useState(() => ({ ...store }));
  const [applied, setApplied] = useState(() => ({ ...store }));
  useEffect(() => {
    Object.assign(store, f);
    const timer = setTimeout(() => setApplied({ ...f }), 200);
    return () => clearTimeout(timer);
  }, [f, store]);
  const set = (k) => (e) => {
    const v = e && e.target ? e.target.value : e;
    setF((p) => ({ ...p, [k]: v }));
  };
  return [f, set, applied];
}
