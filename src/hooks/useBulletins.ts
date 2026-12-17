import { useEffect, useState, useCallback } from 'react';
import { createEmptyBulletin } from '../data/bdtSchema';
import { authFetch } from '../lib/authClient';
import type { BulletinTrip, TrafficBulletin } from '../types';

function normalizeIsoDate(dateStr: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr;
  }
  return new Date().toISOString().slice(0, 10);
}

export function useBulletins(
  enabled: boolean,
  userUid?: string,
  defaultDriverName?: string
) {
  const [bulletins, setBulletins] = useState<TrafficBulletin[]>([]);
  const [loadingBulletins, setLoadingBulletins] = useState(false);
  const [bulletinsError, setBulletinsError] = useState<string | null>(null);

  const fetchBulletins = useCallback(async () => {
    if (!enabled) {
      setBulletins([]);
      setLoadingBulletins(false);
      return;
    }
    setLoadingBulletins(true);
    setBulletinsError(null);
    try {
      const resp = await authFetch('/api/bulletins');
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao carregar boletins do banco de dados.');
      }
      setBulletins(Array.isArray(data?.bulletins) ? data.bulletins : []);
    } catch (err: any) {
      console.error('Erro ao carregar boletins:', err);
      setBulletinsError(err?.message || 'Erro ao carregar boletins.');
    } finally {
      setLoadingBulletins(false);
    }
  }, [enabled]);

  useEffect(() => {
    fetchBulletins();
  }, [fetchBulletins]);

  const createBulletin = useCallback(
    async (
      draft: Omit<TrafficBulletin, 'id'>,
      initialTrips: BulletinTrip[] = []
    ): Promise<TrafficBulletin> => {
      const resp = await authFetch('/api/bulletins', {
        method: 'POST',
        body: JSON.stringify({
          ...draft,
          date: normalizeIsoDate(draft.date),
          initialTrips,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao salvar boletim no banco de dados.');
      }
      const created = data.bulletin as TrafficBulletin;
      setBulletins((prev) => [created, ...prev.filter((b) => b.id !== created.id)]);
      return created;
    },
    []
  );

  const saveBulletinDraft = useCallback(
    async (bulletin: TrafficBulletin): Promise<TrafficBulletin> => {
      const resp = await authFetch(`/api/bulletins/${encodeURIComponent(bulletin.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...bulletin,
          date: normalizeIsoDate(bulletin.date),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao atualizar boletim no banco de dados.');
      }
      const updated = data.bulletin as TrafficBulletin;
      setBulletins((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      return updated;
    },
    []
  );

  const finalizeBulletin = useCallback(
    async (bulletin: TrafficBulletin): Promise<TrafficBulletin> => {
      const resp = await authFetch(
        `/api/bulletins/${encodeURIComponent(bulletin.id)}/finalize`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...bulletin,
            date: normalizeIsoDate(bulletin.date),
          }),
        }
      );
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao finalizar boletim no banco de dados.');
      }
      const finalized = data.bulletin as TrafficBulletin;
      setBulletins((prev) => prev.map((b) => (b.id === finalized.id ? finalized : b)));
      return finalized;
    },
    []
  );

  const deleteBulletin = useCallback(async (bulletinId: string): Promise<void> => {
    const resp = await authFetch(`/api/bulletins/${encodeURIComponent(bulletinId)}`, {
      method: 'DELETE',
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data?.error || 'Erro ao excluir boletim.');
    }
    setBulletins((prev) => prev.filter((b) => b.id !== bulletinId));
  }, []);

  const buildNewLocalBulletin = useCallback(
    (driverNameOverride?: string): TrafficBulletin => ({
      id: 'local_draft',
      ...createEmptyBulletin(
        userUid || 'postgres',
        driverNameOverride ?? defaultDriverName ?? ''
      ),
    }),
    [userUid, defaultDriverName]
  );

  return {
    bulletins,
    loadingBulletins,
    bulletinsError,
    refreshBulletins: fetchBulletins,
    createBulletin,
    saveBulletinDraft,
    finalizeBulletin,
    deleteBulletin,
    buildNewLocalBulletin,
  };
}

export function useBulletinTrips(bulletinId: string | undefined, enabled: boolean) {
  const [trips, setTrips] = useState<BulletinTrip[]>([]);

  useEffect(() => {
    if (!enabled || !bulletinId || bulletinId === 'local_draft') {
      setTrips([]);
      return;
    }

    let cancelled = false;
    authFetch(`/api/bulletins/${encodeURIComponent(bulletinId)}/trips`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.trips)) {
          setTrips(data.trips);
        }
      })
      .catch((err) => {
        console.error('Erro ao carregar deslocamentos:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [bulletinId, enabled]);

  const addSavedTrip = useCallback(
    async (trip: Omit<BulletinTrip, 'id' | 'ownerId' | 'bulletinId'>) => {
      if (!bulletinId || bulletinId === 'local_draft') return;
      const resp = await authFetch(`/api/bulletins/${encodeURIComponent(bulletinId)}/trips`, {
        method: 'POST',
        body: JSON.stringify(trip),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao salvar deslocamento no banco de dados.');
      }
      const created = data.trip as BulletinTrip;
      setTrips((prev) => [...prev, created].sort((a, b) => a.orderIndex - b.orderIndex));
      return created;
    },
    [bulletinId]
  );

  const updateSavedTrip = useCallback(
    async (trip: BulletinTrip) => {
      if (!bulletinId || bulletinId === 'local_draft') return;
      const resp = await authFetch(
        `/api/bulletins/${encodeURIComponent(bulletinId)}/trips/${encodeURIComponent(trip.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(trip),
        }
      );
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Erro ao atualizar deslocamento.');
      }
      const updated = data.trip as BulletinTrip;
      setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      return updated;
    },
    [bulletinId]
  );

  const deleteSavedTrip = useCallback(
    async (tripId: string) => {
      if (!bulletinId || bulletinId === 'local_draft') return;
      const resp = await authFetch(
        `/api/bulletins/${encodeURIComponent(bulletinId)}/trips/${encodeURIComponent(tripId)}`,
        { method: 'DELETE' }
      );
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data?.error || 'Erro ao excluir deslocamento.');
      }
      setTrips((prev) => prev.filter((t) => t.id !== tripId));
    },
    [bulletinId]
  );

  return {
    trips,
    addSavedTrip,
    updateSavedTrip,
    deleteSavedTrip,
  };
}
