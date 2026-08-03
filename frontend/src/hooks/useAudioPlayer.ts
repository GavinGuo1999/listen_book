import type { Dispatch, SetStateAction } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  fetchChapters,
  fetchSentenceAudioStatuses,
  generateSentenceAudio,
  prefetchChapterAudio,
  prefetchSentenceAudio
} from "../api";
import type { AudioAsset, BookSummary, Chapter, Sentence } from "../types";
import { useReaderProgress } from "./useReaderProgress";
import {
  type SleepTimerOption,
  type SleepTimerStopReason,
  useSleepTimer
} from "./useSleepTimer";

const INITIAL_PREFETCH_SENTENCE_COUNT = 5;
const PLAYBACK_PREFETCH_SENTENCE_COUNT = 8;
const AUDIO_STATUS_POLL_INTERVAL_MS = 2500;
const AUDIO_READY_POLL_INTERVAL_MS = 750;
const AUDIO_READY_MAX_POLLS = 80;
type SetError = Dispatch<SetStateAction<string | null>>;

export function useAudioPlayer(setError: SetError) {
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [currentSentenceId, setCurrentSentenceId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [isLoadingChapters, setIsLoadingChapters] = useState(false);
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);
  const [activePrefetchChapterId, setActivePrefetchChapterId] = useState<string | null>(null);
  const [audioAssetsBySentenceId, setAudioAssetsBySentenceId] = useState<
    Record<string, AudioAsset>
  >({});
  const [prefetchingSentenceIds, setPrefetchingSentenceIds] = useState<Set<string>>(
    () => new Set()
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, Promise<AudioAsset>>>(new Map());
  const audioPreloadRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const prefetchingSentenceIdsRef = useRef<Set<string>>(new Set());
  const playRequestIdRef = useRef(0);
  const progress = useReaderProgress(selectedBookId, currentSentenceId, isPlaying, audioRef);
  const sleepTimer = useSleepTimer(stopForSleepTimer);

  const chapterSentences = useMemo(
    () =>
      chapters.map((chapter) =>
        chapter.paragraphs.flatMap((paragraph) => paragraph.sentences)
      ),
    [chapters]
  );
  const flatSentences = useMemo(
    () => chapterSentences.flat(),
    [chapterSentences]
  );
  const currentSentenceIndex = flatSentences.findIndex(
    (sentence) => sentence.id === currentSentenceId
  );
  const currentSentence =
    currentSentenceIndex === -1 ? null : flatSentences[currentSentenceIndex];
  const currentChapterIndex = chapterSentences.findIndex((sentences) =>
    sentences.some((sentence) => sentence.id === currentSentenceId)
  );
  const currentChapterSentenceIndex =
    currentChapterIndex === -1
      ? -1
      : chapterSentences[currentChapterIndex].findIndex(
          (sentence) => sentence.id === currentSentenceId
        );
  const currentPositionLabel =
    currentChapterIndex === -1 || currentChapterSentenceIndex === -1
      ? "尚未选择句子"
      : `${chapters[currentChapterIndex].title} · 第 ${currentChapterSentenceIndex + 1}/${chapterSentences[currentChapterIndex].length} 句`;
  const canMovePreviousSentence = currentSentenceIndex > 0;
  const canMoveNextSentence =
    flatSentences.length > 0 && currentSentenceIndex < flatSentences.length - 1;
  const canMovePreviousChapter =
    currentChapterIndex > 0 &&
    chapterSentences.slice(0, currentChapterIndex).some((sentences) => sentences.length > 0);
  const canMoveNextChapter =
    currentChapterIndex === -1
      ? chapterSentences.some((sentences) => sentences.length > 0)
      : chapterSentences
          .slice(currentChapterIndex + 1)
          .some((sentences) => sentences.length > 0);

  function resetContentState() {
    playRequestIdRef.current += 1;
    audioRef.current?.pause();
    if (audioRef.current) {
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
    }
    setCurrentSentenceId(null);
    setIsPlaying(false);
    setIsGeneratingAudio(false);
    setPlaybackNotice(null);
    setChapters([]);
    setAudioAssetsBySentenceId({});
    setPrefetchingSentenceIds(new Set());
    setActivePrefetchChapterId(null);
    audioCacheRef.current.clear();
    audioPreloadRef.current.clear();
    prefetchingSentenceIdsRef.current.clear();
    progress.clearRestoredPosition();
  }

  function clear() {
    resetContentState();
    sleepTimer.clear();
    setSelectedBookId(null);
  }

  function resetAudioPreferences() {
    playRequestIdRef.current += 1;
    progress.save(currentSentenceId, progress.getAudioPositionMs());
    audioRef.current?.pause();
    if (audioRef.current) {
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
    }
    setIsPlaying(false);
    setIsGeneratingAudio(false);
    setAudioAssetsBySentenceId({});
    setPrefetchingSentenceIds(new Set());
    audioCacheRef.current.clear();
    audioPreloadRef.current.clear();
    prefetchingSentenceIdsRef.current.clear();
    setPlaybackNotice("朗读设置已更新");
  }

  function selectUploadedBook(book: BookSummary) {
    resetContentState();
    setSelectedBookId(book.id);
  }

  async function selectBook(book: BookSummary) {
    resetContentState();
    setSelectedBookId(book.id);
    if (book.status === "ready") {
      await loadChapters(book.id);
    }
  }

  async function loadChapters(bookId: string) {
    setIsLoadingChapters(true);
    setError(null);
    try {
      const nextChapters = await fetchChapters(bookId);
      setChapters(nextChapters);
      const sentences = nextChapters.flatMap((chapter) =>
        chapter.paragraphs.flatMap((paragraph) => paragraph.sentences)
      );
      const restoredSentenceId = await progress.restore(bookId, sentences);
      if (restoredSentenceId) {
        setCurrentSentenceId(restoredSentenceId);
      }
      void prefetchSentences(sentences.slice(0, INITIAL_PREFETCH_SENTENCE_COUNT));
    } catch (error) {
      setError(error instanceof Error ? error.message : "加载正文失败");
      setChapters([]);
    } finally {
      setIsLoadingChapters(false);
    }
  }

  function warmBrowserAudio(audio: AudioAsset) {
    if (!audio.audio_url || audioPreloadRef.current.has(audio.sentence_id)) {
      return;
    }
    const preloadAudio = new Audio(audio.audio_url);
    preloadAudio.preload = "auto";
    preloadAudio.load();
    audioPreloadRef.current.set(audio.sentence_id, preloadAudio);
  }

  function rememberAudioAssets(assets: AudioAsset[]) {
    if (assets.length === 0) {
      return;
    }
    assets.forEach(warmBrowserAudio);
    setAudioAssetsBySentenceId((current) => {
      const next = { ...current };
      assets.forEach((audio) => {
        next[audio.sentence_id] = audio;
      });
      return next;
    });
  }

  function setPrefetching(sentenceIds: string[], isPrefetching: boolean) {
    if (isPrefetching) {
      sentenceIds.forEach((sentenceId) => prefetchingSentenceIdsRef.current.add(sentenceId));
    } else {
      sentenceIds.forEach((sentenceId) => prefetchingSentenceIdsRef.current.delete(sentenceId));
    }
    setPrefetchingSentenceIds(new Set(prefetchingSentenceIdsRef.current));
  }

  async function prefetchSentences(sentences: Sentence[]) {
    const sentenceIds = sentences
      .map((sentence) => sentence.id)
      .filter((sentenceId) => {
        const audio = audioAssetsBySentenceId[sentenceId];
        return !(
          (audio?.status === "ready" && audio.audio_url) ||
          prefetchingSentenceIdsRef.current.has(sentenceId)
        );
      });
    if (sentenceIds.length === 0) {
      return;
    }
    setPrefetching(sentenceIds, true);
    try {
      const response = await prefetchSentenceAudio(sentenceIds);
      rememberAudioAssets(response.assets);
      response.assets.forEach((audio) => {
        if (audio.audio_url) {
          audioCacheRef.current.set(audio.sentence_id, Promise.resolve(audio));
        }
      });
    } catch {
      // Automatic prefetch should never interrupt reading.
    } finally {
      setPrefetching(sentenceIds, false);
    }
  }

  useEffect(() => {
    const pendingIds = Object.values(audioAssetsBySentenceId)
      .filter((audio) => audio.status === "pending" || audio.status === "generating")
      .map((audio) => audio.sentence_id);
    if (pendingIds.length === 0) {
      return;
    }
    const intervalId = window.setInterval(async () => {
      try {
        rememberAudioAssets(await fetchSentenceAudioStatuses(pendingIds));
      } catch {
        // Polling is best effort; direct playback still has a blocking fallback.
      }
    }, AUDIO_STATUS_POLL_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [audioAssetsBySentenceId]);

  function getSentenceAudio(sentence: Sentence) {
    const cached = audioCacheRef.current.get(sentence.id);
    if (cached) {
      return cached;
    }
    const request = generateSentenceAudio(sentence.id)
      .then(waitForSentenceAudio)
      .catch((error) => {
        audioCacheRef.current.delete(sentence.id);
        throw error;
      });
    audioCacheRef.current.set(sentence.id, request);
    return request;
  }

  async function waitForSentenceAudio(initial: AudioAsset) {
    let audio = initial;
    for (let attempt = 0; attempt < AUDIO_READY_MAX_POLLS; attempt += 1) {
      rememberAudioAssets([audio]);
      if (audio.status === "ready" && audio.audio_url) return audio;
      if (audio.status === "failed") throw new Error("音频生成失败，请稍后重试");
      await new Promise((resolve) => window.setTimeout(resolve, AUDIO_READY_POLL_INTERVAL_MS));
      const [nextAudio] = await fetchSentenceAudioStatuses([audio.sentence_id]);
      if (nextAudio) audio = nextAudio;
    }
    throw new Error("音频生成超时，请确认后台 worker 正在运行");
  }

  function prefetchSentencesAfter(sentence: Sentence) {
    const index = flatSentences.findIndex((item) => item.id === sentence.id);
    if (index !== -1) {
      void prefetchSentences(
        flatSentences.slice(index + 1, index + 1 + PLAYBACK_PREFETCH_SENTENCE_COUNT)
      );
    }
  }

  async function prefetchChapter(chapter: Chapter) {
    setActivePrefetchChapterId(chapter.id);
    try {
      const response = await prefetchChapterAudio(chapter.id);
      rememberAudioAssets(response.assets);
      response.assets.forEach((audio) => {
        if (audio.audio_url) audioCacheRef.current.set(audio.sentence_id, Promise.resolve(audio));
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : "章节音频预生成失败");
    } finally {
      setActivePrefetchChapterId(null);
    }
  }

  function getSentenceAudioState(sentenceId: string) {
    const audio = audioAssetsBySentenceId[sentenceId];
    if (audio?.status === "ready" && audio.audio_url) return "ready";
    if (audio?.status === "failed") return "failed";
    if (
      prefetchingSentenceIds.has(sentenceId) ||
      audio?.status === "pending" ||
      audio?.status === "generating"
    ) {
      return "generating";
    }
    return "idle";
  }

  function getChapterAudioProgress(chapter: Chapter) {
    const sentences = chapter.paragraphs.flatMap((paragraph) => paragraph.sentences);
    return {
      failed: sentences.filter((sentence) => getSentenceAudioState(sentence.id) === "failed")
        .length,
      generating: sentences.filter(
        (sentence) => getSentenceAudioState(sentence.id) === "generating"
      ).length,
      ready: sentences.filter((sentence) => getSentenceAudioState(sentence.id) === "ready")
        .length,
      total: sentences.length
    };
  }

  async function seekAudio(audio: HTMLAudioElement, audioPositionMs: number) {
    if (audioPositionMs <= 0) return;
    if (audio.readyState < HTMLMediaElement.HAVE_METADATA) {
      await new Promise<void>((resolve) => {
        const cleanup = () => {
          audio.removeEventListener("loadedmetadata", cleanup);
          audio.removeEventListener("error", cleanup);
          resolve();
        };
        audio.addEventListener("loadedmetadata", cleanup, { once: true });
        audio.addEventListener("error", cleanup, { once: true });
      });
    }
    try {
      audio.currentTime = audioPositionMs / 1000;
    } catch {
      // Playback can still start from the beginning if seeking is unavailable.
    }
  }

  async function playFrom(sentence: Sentence) {
    const requestId = ++playRequestIdRef.current;
    setCurrentSentenceId(sentence.id);
    const resumePositionMs = progress.getResumePositionMs(sentence.id);
    progress.save(sentence.id, resumePositionMs);
    setIsGeneratingAudio(true);
    setPlaybackNotice(null);
    setError(null);
    try {
      const audio = await getSentenceAudio(sentence);
      if (requestId !== playRequestIdRef.current) return;
      if (!audio.audio_url) throw new Error("音频还未生成完成");
      if (audioRef.current) {
        audioRef.current.src = audio.audio_url;
        audioRef.current.load();
        await seekAudio(audioRef.current, resumePositionMs);
        if (requestId !== playRequestIdRef.current) return;
        await audioRef.current.play();
      }
      if (requestId !== playRequestIdRef.current) return;
      progress.clearRestoredPosition();
      setIsPlaying(true);
      prefetchSentencesAfter(sentence);
    } catch (error) {
      if (requestId !== playRequestIdRef.current) return;
      setIsPlaying(false);
      setError(error instanceof Error ? error.message : "播放失败");
    } finally {
      if (requestId === playRequestIdRef.current) {
        setIsGeneratingAudio(false);
      }
    }
  }

  async function moveSentence(offset: number) {
    if (flatSentences.length === 0) return;
    const currentIndex =
      currentSentenceIndex === -1 ? (offset > 0 ? -1 : 0) : currentSentenceIndex;
    const nextIndex = Math.min(flatSentences.length - 1, Math.max(0, currentIndex + offset));
    const sentence = flatSentences[nextIndex];
    if (isPlaying) {
      await playFrom(sentence);
    } else {
      selectSentenceWithoutPlayback(sentence);
    }
  }

  async function moveChapter(offset: number) {
    if (chapterSentences.length === 0 || offset === 0) return;
    const direction = offset > 0 ? 1 : -1;
    let chapterIndex =
      currentChapterIndex === -1
        ? direction > 0
          ? -1
          : chapterSentences.length
        : currentChapterIndex;

    while (true) {
      chapterIndex += direction;
      if (chapterIndex < 0 || chapterIndex >= chapterSentences.length) return;
      const [sentence] = chapterSentences[chapterIndex];
      if (!sentence) continue;
      if (isPlaying) {
        await playFrom(sentence);
      } else {
        selectSentenceWithoutPlayback(sentence);
      }
      return;
    }
  }

  async function playNextSentence() {
    if (currentSentenceIndex === -1) {
      setIsPlaying(false);
      return;
    }
    const currentChapter = chapterSentences[currentChapterIndex] ?? [];
    const isChapterEnd =
      currentChapter.length > 0 &&
      currentChapter[currentChapter.length - 1].id === currentSentenceId;
    if (isChapterEnd && sleepTimer.stopAtChapterEnd()) {
      return;
    }
    if (currentSentenceIndex + 1 >= flatSentences.length) {
      playRequestIdRef.current += 1;
      progress.save(currentSentenceId, progress.getAudioPositionMs());
      setIsPlaying(false);
      sleepTimer.clear();
      setPlaybackNotice("本书已播放完");
      return;
    }
    await playFrom(flatSentences[currentSentenceIndex + 1]);
  }

  async function togglePlayback() {
    if (isPlaying) {
      pausePlayback();
      return;
    }
    const sentence = currentSentence ?? flatSentences[0];
    if (sentence) await playFrom(sentence);
  }

  function selectSentenceWithoutPlayback(sentence: Sentence) {
    playRequestIdRef.current += 1;
    audioRef.current?.pause();
    setIsGeneratingAudio(false);
    setIsPlaying(false);
    setPlaybackNotice(null);
    setCurrentSentenceId(sentence.id);
    progress.clearRestoredPosition();
    progress.save(sentence.id, 0);
    prefetchSentencesAfter(sentence);
  }

  function pausePlayback() {
    playRequestIdRef.current += 1;
    progress.save(currentSentenceId, progress.getAudioPositionMs());
    audioRef.current?.pause();
    setIsGeneratingAudio(false);
    setIsPlaying(false);
  }

  function stopForSleepTimer(reason: SleepTimerStopReason) {
    pausePlayback();
    setPlaybackNotice(
      reason === "chapter-end" ? "已在本章结束处停止" : "睡眠定时已结束"
    );
  }

  function setSleepTimer(option: SleepTimerOption) {
    sleepTimer.setOption(option);
    setPlaybackNotice(null);
  }

  return {
    activePrefetchChapterId,
    audioRef,
    canMoveNextChapter,
    canMoveNextSentence,
    canMovePreviousChapter,
    canMovePreviousSentence,
    chapters,
    clear,
    currentSentence,
    currentSentenceId,
    currentPositionLabel,
    getChapterAudioProgress,
    getSentenceAudioState,
    isGeneratingAudio,
    isLoadingChapters,
    isPlaying,
    loadChapters,
    moveChapter,
    moveSentence,
    playbackNotice,
    playFrom,
    playNextSentence,
    prefetchChapter,
    prefetchSentences,
    resetAudioPreferences,
    selectBook,
    selectedBookId,
    selectUploadedBook,
    setIsPlaying,
    setSleepTimer,
    sleepTimerLabel: sleepTimer.label,
    sleepTimerOption: sleepTimer.option,
    togglePlayback
  };
}
