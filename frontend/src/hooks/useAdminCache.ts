import type { Dispatch, SetStateAction } from "react";
import { useEffect, useState } from "react";

import {
  cleanupAdminExpiredAudioCache,
  clearAdminBookAudioCache,
  fetchAdminAudioCache
} from "../api";
import type { AudioCacheCleanup, AudioCacheStatus } from "../types";

type SetError = Dispatch<SetStateAction<string | null>>;

export function useAdminCache(isAdmin: boolean, setError: SetError) {
  const [status, setStatus] = useState<AudioCacheStatus | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [actionBookId, setActionBookId] = useState<string | null>(null);
  const [isCleaningExpired, setIsCleaningExpired] = useState(false);
  const [lastCleanup, setLastCleanup] = useState<AudioCacheCleanup | null>(null);

  async function refresh(showLoading = true) {
    if (!isAdmin) return null;
    if (showLoading) setIsLoading(true);
    try {
      const nextStatus = await fetchAdminAudioCache();
      setStatus(nextStatus);
      return nextStatus;
    } catch (error) {
      setError(error instanceof Error ? error.message : "加载音频缓存失败");
      return null;
    } finally {
      if (showLoading) setIsLoading(false);
    }
  }

  async function clearBook(bookId: string) {
    setActionBookId(bookId);
    setError(null);
    try {
      const result = await clearAdminBookAudioCache(bookId);
      setLastCleanup(result);
      await refresh(false);
      return result;
    } catch (error) {
      setError(error instanceof Error ? error.message : "清理书籍音频缓存失败");
      return null;
    } finally {
      setActionBookId(null);
    }
  }

  async function cleanupExpired() {
    setIsCleaningExpired(true);
    setError(null);
    try {
      const result = await cleanupAdminExpiredAudioCache();
      setLastCleanup(result);
      await refresh(false);
      return result;
    } catch (error) {
      setError(error instanceof Error ? error.message : "清理过期音频缓存失败");
      return null;
    } finally {
      setIsCleaningExpired(false);
    }
  }

  useEffect(() => {
    if (!isAdmin) {
      setStatus(null);
      return;
    }
    void refresh();
  }, [isAdmin]);

  return {
    actionBookId,
    cleanupExpired,
    clearBook,
    isCleaningExpired,
    isLoading,
    lastCleanup,
    refresh,
    status
  };
}
