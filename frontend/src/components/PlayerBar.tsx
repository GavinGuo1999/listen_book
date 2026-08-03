import {
  ChevronsLeft,
  ChevronsRight,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Timer
} from "lucide-react";

import type { SleepTimerOption } from "../hooks/useSleepTimer";
import type { Sentence } from "../types";

type PlayerBarProps = {
  canMoveNextChapter: boolean;
  canMoveNextSentence: boolean;
  canMovePreviousChapter: boolean;
  canMovePreviousSentence: boolean;
  currentSentence: Sentence | null;
  currentPositionLabel: string;
  isGeneratingAudio: boolean;
  isPlaying: boolean;
  playbackNotice: string | null;
  sleepTimerLabel: string | null;
  sleepTimerOption: SleepTimerOption;
  onMoveChapter: (offset: number) => void;
  onMoveSentence: (offset: number) => void;
  onSleepTimerChange: (option: SleepTimerOption) => void;
  onTogglePlayback: () => void;
};

export function PlayerBar({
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
}: PlayerBarProps) {
  return (
    <footer className="player-bar">
      <div className="player-controls">
        <button
          aria-label="上一章"
          data-testid="previous-chapter"
          disabled={!canMovePreviousChapter}
          onClick={() => onMoveChapter(-1)}
          title="上一章"
          type="button"
        >
          <ChevronsLeft size={20} />
        </button>
        <button
          aria-label="上一句"
          data-testid="previous-sentence"
          disabled={!canMovePreviousSentence}
          onClick={() => onMoveSentence(-1)}
          title="上一句"
          type="button"
        >
          <SkipBack size={20} />
        </button>
        <button
          aria-label={isPlaying ? "暂停" : "播放"}
          className="primary-control"
          data-testid="play-toggle"
          disabled={isGeneratingAudio || (!currentSentence && !canMoveNextSentence)}
          onClick={onTogglePlayback}
          title={isPlaying ? "暂停" : "播放"}
          type="button"
        >
          {isGeneratingAudio ? (
            <Loader2 className="spin" size={22} />
          ) : isPlaying ? (
            <Pause size={22} />
          ) : (
            <Play size={22} />
          )}
        </button>
        <button
          aria-label="下一句"
          data-testid="next-sentence"
          disabled={!canMoveNextSentence}
          onClick={() => onMoveSentence(1)}
          title="下一句"
          type="button"
        >
          <SkipForward size={20} />
        </button>
        <button
          aria-label="下一章"
          data-testid="next-chapter"
          disabled={!canMoveNextChapter}
          onClick={() => onMoveChapter(1)}
          title="下一章"
          type="button"
        >
          <ChevronsRight size={20} />
        </button>
      </div>
      <div className="now-playing">
        <span>{currentPositionLabel}</span>
        <strong>{currentSentence?.text ?? "未选择"}</strong>
      </div>
      <div className="sleep-timer-control">
        <Timer aria-hidden="true" size={17} />
        <select
          aria-label="睡眠定时器"
          data-testid="sleep-timer-select"
          onChange={(event) => onSleepTimerChange(event.target.value as SleepTimerOption)}
          title="睡眠定时器"
          value={sleepTimerOption}
        >
          <option value="off">关闭定时</option>
          <option value="15">15 分钟</option>
          <option value="30">30 分钟</option>
          <option value="60">60 分钟</option>
          <option value="chapter-end">本章结束</option>
        </select>
        {sleepTimerLabel ? (
          <span data-testid="sleep-timer-status">{sleepTimerLabel}</span>
        ) : null}
      </div>
      {playbackNotice ? (
        <div className="playback-notice" data-testid="playback-notice" role="status">
          {playbackNotice}
        </div>
      ) : null}
    </footer>
  );
}
