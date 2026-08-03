import { Gauge, Loader2, Save, Volume2 } from "lucide-react";
import { useState } from "react";

import type { TTSSettings } from "../types";

const CHINESE_VOICES = [
  { id: "zh-CN-XiaoxiaoNeural", label: "晓晓（女声，自然）" },
  { id: "zh-CN-XiaoyiNeural", label: "晓伊（女声，明亮）" },
  { id: "zh-CN-YunxiNeural", label: "云希（男声，青年）" },
  { id: "zh-CN-YunjianNeural", label: "云健（男声，沉稳）" }
];

const ENGLISH_VOICES = [
  { id: "en-US-JennyNeural", label: "Jenny（美式女声）" },
  { id: "en-US-AriaNeural", label: "Aria（美式女声）" },
  { id: "en-US-GuyNeural", label: "Guy（美式男声）" },
  { id: "en-GB-RyanNeural", label: "Ryan（英式男声）" }
];

type TtsSettingsDialogProps = {
  error: string | null;
  isSaving: boolean;
  settings: TTSSettings;
  onCancel: () => void;
  onSave: (settings: TTSSettings) => void;
};

export function TtsSettingsDialog({
  error,
  isSaving,
  settings,
  onCancel,
  onSave
}: TtsSettingsDialogProps) {
  const [draft, setDraft] = useState(settings);
  const speedLabel = `${(draft.speed / 100).toFixed(2).replace(/\.?0+$/, "")}x`;

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        aria-labelledby="tts-settings-title"
        aria-modal="true"
        className="confirm-dialog tts-settings-dialog"
        data-testid="tts-settings-dialog"
        role="dialog"
      >
        <div>
          <p className="eyebrow">朗读偏好</p>
          <h2 id="tts-settings-title">音色与语速</h2>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSave(draft);
          }}
        >
          <label className="tts-setting-field">
            <span>
              <Volume2 aria-hidden="true" size={17} />
              中文音色
            </span>
            <select
              data-testid="tts-chinese-voice"
              disabled={isSaving}
              onChange={(event) =>
                setDraft((current) => ({ ...current, chinese_voice: event.target.value }))
              }
              value={draft.chinese_voice}
            >
              {CHINESE_VOICES.map((voice) => (
                <option key={voice.id} value={voice.id}>
                  {voice.label}
                </option>
              ))}
            </select>
          </label>

          <label className="tts-setting-field">
            <span>
              <Volume2 aria-hidden="true" size={17} />
              英文音色
            </span>
            <select
              data-testid="tts-english-voice"
              disabled={isSaving}
              onChange={(event) =>
                setDraft((current) => ({ ...current, english_voice: event.target.value }))
              }
              value={draft.english_voice}
            >
              {ENGLISH_VOICES.map((voice) => (
                <option key={voice.id} value={voice.id}>
                  {voice.label}
                </option>
              ))}
            </select>
          </label>

          <label className="tts-setting-field">
            <span>
              <Gauge aria-hidden="true" size={17} />
              语速
              <output data-testid="tts-speed-label">{speedLabel}</output>
            </span>
            <input
              data-testid="tts-speed"
              disabled={isSaving}
              max="120"
              min="80"
              onChange={(event) =>
                setDraft((current) => ({ ...current, speed: Number(event.target.value) }))
              }
              step="5"
              type="range"
              value={draft.speed}
            />
          </label>

          {error ? <div className="settings-error" role="alert">{error}</div> : null}

          <div className="confirm-actions">
            <button className="ghost-button" disabled={isSaving} onClick={onCancel} type="button">
              取消
            </button>
            <button
              className="confirm-button"
              data-testid="tts-settings-save"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? <Loader2 className="spin" size={16} /> : <Save size={16} />}
              <span>保存设置</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
