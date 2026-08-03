import { BookOpen, Loader2, SlidersHorizontal } from "lucide-react";
import { type RefObject, useEffect, useRef } from "react";

import { PlayerBar } from "../components/PlayerBar";
import type { SleepTimerOption } from "../hooks/useSleepTimer";
import type { BookSummary, Chapter, Sentence } from "../types";

type AudioProgress = { failed: number; generating: number; ready: number; total: number };

type ReaderPageProps = {
  activePrefetchChapterId: string | null;
  audioRef: RefObject<HTMLAudioElement>;
  canMoveNextChapter: boolean;
  canMoveNextSentence: boolean;
  canMovePreviousChapter: boolean;
  canMovePreviousSentence: boolean;
  chapters: Chapter[];
  currentSentence: Sentence | null;
  currentSentenceId: string | null;
  currentPositionLabel: string;
  error: string | null;
  isGeneratingAudio: boolean;
  isLoadingChapters: boolean;
  isPlaying: boolean;
  playbackNotice: string | null;
  selectedBook: BookSummary | null;
  sleepTimerLabel: string | null;
  sleepTimerOption: SleepTimerOption;
  getChapterAudioProgress: (chapter: Chapter) => AudioProgress;
  getSentenceAudioState: (sentenceId: string) => string;
  onAudioEnded: () => void;
  onAudioPause: () => void;
  onAudioPlay: () => void;
  onMoveChapter: (offset: number) => void;
  onMoveSentence: (offset: number) => void;
  onOpenTtsSettings: () => void;
  onPlayFrom: (sentence: Sentence) => void;
  onPrefetchChapter: (chapter: Chapter) => void;
  onPrefetchSentences: (sentences: Sentence[]) => void;
  onRefresh: () => void;
  onSleepTimerChange: (option: SleepTimerOption) => void;
  onTogglePlayback: () => void;
};

export function ReaderPage(props: ReaderPageProps) {
  const {
    activePrefetchChapterId,
    audioRef,
    canMoveNextChapter,
    canMoveNextSentence,
    canMovePreviousChapter,
    canMovePreviousSentence,
    chapters,
    currentSentence,
    currentSentenceId,
    currentPositionLabel,
    error,
    isGeneratingAudio,
    isLoadingChapters,
    isPlaying,
    playbackNotice,
    selectedBook,
    sleepTimerLabel,
    sleepTimerOption,
    getChapterAudioProgress,
    getSentenceAudioState,
    onAudioEnded,
    onAudioPause,
    onAudioPlay,
    onMoveChapter,
    onMoveSentence,
    onOpenTtsSettings,
    onPlayFrom,
    onPrefetchChapter,
    onPrefetchSentences,
    onRefresh,
    onSleepTimerChange,
    onTogglePlayback
  } = props;
  const readerContentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!currentSentenceId) return;
    const activeSentence = readerContentRef.current?.querySelector<HTMLElement>(
      `[data-sentence-id="${currentSentenceId}"]`
    );
    if (!activeSentence) return;
    const frameId = window.requestAnimationFrame(() => {
      activeSentence.scrollIntoView({
        behavior: isPlaying ? "smooth" : "auto",
        block: "center"
      });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [currentSentenceId, isPlaying]);

  const playerProps = {
    canMoveNextChapter,
    canMoveNextSentence,
    canMovePreviousChapter,
    canMovePreviousSentence,
    currentSentence,
    currentPositionLabel,
    isGeneratingAudio,
    isPlaying,
    playbackNotice,
    sleepTimerLabel,
    sleepTimerOption,
    onMoveChapter,
    onMoveSentence,
    onSleepTimerChange,
    onTogglePlayback
  };

  return (
    <section className="reader-panel" data-testid="reader-panel">
      <header className="reader-header">
        <div><p className="eyebrow">阅读器</p><h2>{selectedBook?.title ?? "选择或上传一本书"}</h2></div>
        <div className="reader-header-actions">
          <button
            className="ghost-button icon-text-button"
            data-testid="open-tts-settings"
            onClick={onOpenTtsSettings}
            type="button"
          >
            <SlidersHorizontal size={16} />
            <span>朗读设置</span>
          </button>
          <button className="ghost-button" onClick={onRefresh} type="button">刷新</button>
        </div>
      </header>
      {error ? <div className="error-banner">{error}</div> : null}
      <PlayerBar {...playerProps} />
      <div className="reader-content" data-testid="reader-content" ref={readerContentRef}>
        {isLoadingChapters ? (
          <div className="empty-state large"><Loader2 className="spin" size={24} /><span>加载正文</span></div>
        ) : chapters.length === 0 ? (
          <div className="empty-state large"><BookOpen size={28} /><span>{selectedBook ? "书籍还未解析完成" : "书库为空"}</span></div>
        ) : (
          chapters.map((chapter) => {
            const progress = getChapterAudioProgress(chapter);
            const isPrefetching = activePrefetchChapterId === chapter.id;
            return (
              <article className="chapter" key={chapter.id}>
                <div className="chapter-header">
                  <h3>{chapter.title}</h3>
                  <button className="chapter-prefetch-button" disabled={isPrefetching || progress.total === 0} onClick={() => onPrefetchChapter(chapter)} type="button">
                    {isPrefetching ? <Loader2 className="spin" size={14} /> : null}
                    <span>预生成本章 {progress.ready}/{progress.total}</span>
                  </button>
                </div>
                {chapter.paragraphs.map((paragraph) => (
                  <p key={paragraph.id}>
                    {paragraph.sentences.map((sentence) => {
                      const audioState = getSentenceAudioState(sentence.id);
                      return (
                        <button
                          className={sentence.id === currentSentenceId ? "sentence active" : "sentence"}
                          aria-current={sentence.id === currentSentenceId ? "true" : undefined}
                          data-audio-state={audioState}
                          data-sentence-id={sentence.id}
                          data-testid="sentence-button"
                          key={sentence.id}
                          onClick={() => onPlayFrom(sentence)}
                          onFocus={() => onPrefetchSentences([sentence])}
                          onMouseEnter={() => onPrefetchSentences([sentence])}
                          type="button"
                        >
                          {sentence.text}
                          <span aria-hidden="true" className={`sentence-audio-status ${audioState}`} />
                        </button>
                      );
                    })}
                  </p>
                ))}
              </article>
            );
          })
        )}
      </div>
      <audio
        data-testid="sentence-audio"
        onEnded={onAudioEnded}
        onPause={onAudioPause}
        onPlay={onAudioPlay}
        preload="auto"
        ref={audioRef}
      />
    </section>
  );
}
