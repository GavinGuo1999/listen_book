from uuid import UUID

from pydantic import BaseModel, field_validator

from app.tts_config import (
    CHINESE_VOICES,
    ENGLISH_VOICES,
    MAX_TTS_SPEED,
    MIN_TTS_SPEED,
)


class UserCreate(BaseModel):
    username: str = ""
    password: str = ""


class UserLogin(BaseModel):
    username: str = ""
    password: str = ""


class UserRead(BaseModel):
    id: UUID
    username: str
    display_name: str
    is_admin: bool
    is_active: bool
    tts_chinese_voice: str
    tts_english_voice: str
    tts_speed: int

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserRead


class TTSSettingsUpdate(BaseModel):
    chinese_voice: str
    english_voice: str
    speed: int

    @field_validator("chinese_voice")
    @classmethod
    def validate_chinese_voice(cls, value: str) -> str:
        if value not in CHINESE_VOICES:
            raise ValueError("不支持的中文音色")
        return value

    @field_validator("english_voice")
    @classmethod
    def validate_english_voice(cls, value: str) -> str:
        if value not in ENGLISH_VOICES:
            raise ValueError("不支持的英文音色")
        return value

    @field_validator("speed")
    @classmethod
    def validate_speed(cls, value: int) -> int:
        if not MIN_TTS_SPEED <= value <= MAX_TTS_SPEED:
            raise ValueError("语速必须在 80 到 120 之间")
        return value
