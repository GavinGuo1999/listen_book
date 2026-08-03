from dataclasses import dataclass

DEFAULT_CHINESE_VOICE = "zh-CN-XiaoxiaoNeural"
DEFAULT_ENGLISH_VOICE = "en-US-JennyNeural"
DEFAULT_TTS_SPEED = 100
MIN_TTS_SPEED = 80
MAX_TTS_SPEED = 120

CHINESE_VOICES = {
    "zh-CN-XiaoxiaoNeural": "晓晓（女声，自然）",
    "zh-CN-XiaoyiNeural": "晓伊（女声，明亮）",
    "zh-CN-YunxiNeural": "云希（男声，青年）",
    "zh-CN-YunjianNeural": "云健（男声，沉稳）",
}

ENGLISH_VOICES = {
    "en-US-JennyNeural": "Jenny（美式女声）",
    "en-US-AriaNeural": "Aria（美式女声）",
    "en-US-GuyNeural": "Guy（美式男声）",
    "en-GB-RyanNeural": "Ryan（英式男声）",
}


@dataclass(frozen=True)
class TTSPreferences:
    chinese_voice: str = DEFAULT_CHINESE_VOICE
    english_voice: str = DEFAULT_ENGLISH_VOICE
    speed: int = DEFAULT_TTS_SPEED

    @property
    def cache_key(self) -> str:
        return f"{self.chinese_voice}:{self.english_voice}:{self.speed}"
