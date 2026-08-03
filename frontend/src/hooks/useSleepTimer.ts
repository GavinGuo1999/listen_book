import { useEffect, useRef, useState } from "react";

export type SleepTimerOption = "off" | "15" | "30" | "60" | "chapter-end";
export type SleepTimerStopReason = "elapsed" | "chapter-end";

type ActiveSleepTimer = {
  option: Exclude<SleepTimerOption, "off">;
  endsAt: number | null;
};

const STORAGE_KEY = "listen-book:sleep-timer:v1";

function readStoredTimer(): ActiveSleepTimer | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (!value) return null;
    const parsed = JSON.parse(value) as Partial<ActiveSleepTimer>;
    if (!["15", "30", "60", "chapter-end"].includes(parsed.option ?? "")) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (parsed.option === "chapter-end") {
      return { option: "chapter-end", endsAt: null };
    }
    if (typeof parsed.endsAt !== "number" || parsed.endsAt <= Date.now()) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return {
      option: parsed.option as "15" | "30" | "60",
      endsAt: parsed.endsAt
    };
  } catch {
    return null;
  }
}

function remainingSeconds(timer: ActiveSleepTimer | null) {
  if (!timer?.endsAt) return null;
  return Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
}

function formatRemaining(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${remainder.toString().padStart(2, "0")}`;
}

export function useSleepTimer(onStop: (reason: SleepTimerStopReason) => void) {
  const [timer, setTimer] = useState<ActiveSleepTimer | null>(readStoredTimer);
  const [secondsRemaining, setSecondsRemaining] = useState<number | null>(() =>
    remainingSeconds(readStoredTimer())
  );
  const timerRef = useRef(timer);
  const onStopRef = useRef(onStop);

  useEffect(() => {
    onStopRef.current = onStop;
  }, [onStop]);

  function applyTimer(nextTimer: ActiveSleepTimer | null) {
    timerRef.current = nextTimer;
    setTimer(nextTimer);
    setSecondsRemaining(remainingSeconds(nextTimer));
    try {
      if (nextTimer) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTimer));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Playback still works when browser storage is unavailable.
    }
  }

  function setOption(option: SleepTimerOption) {
    if (option === "off") {
      applyTimer(null);
      return;
    }
    if (option === "chapter-end") {
      applyTimer({ option, endsAt: null });
      return;
    }
    applyTimer({
      option,
      endsAt: Date.now() + Number(option) * 60 * 1000
    });
  }

  function clear() {
    applyTimer(null);
  }

  function stopAtChapterEnd() {
    if (timerRef.current?.option !== "chapter-end") return false;
    applyTimer(null);
    onStopRef.current("chapter-end");
    return true;
  }

  useEffect(() => {
    if (!timer?.endsAt) return;

    const update = () => {
      const nextRemaining = remainingSeconds(timerRef.current);
      setSecondsRemaining(nextRemaining);
      if (nextRemaining === 0) {
        applyTimer(null);
        onStopRef.current("elapsed");
      }
    };
    update();
    const intervalId = window.setInterval(update, 1000);
    return () => window.clearInterval(intervalId);
  }, [timer?.endsAt]);

  const option: SleepTimerOption = timer?.option ?? "off";
  const label =
    option === "chapter-end"
      ? "本章结束"
      : secondsRemaining === null
        ? null
        : formatRemaining(secondsRemaining);

  return {
    clear,
    label,
    option,
    setOption,
    stopAtChapterEnd
  };
}
