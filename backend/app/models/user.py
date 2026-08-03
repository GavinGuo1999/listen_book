from sqlalchemy import Boolean, CheckConstraint, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, IdMixin, TimestampMixin


class User(IdMixin, TimestampMixin, Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "tts_speed BETWEEN 80 AND 120",
            name="ck_users_tts_speed",
        ),
    )

    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    tts_chinese_voice: Mapped[str] = mapped_column(
        String(120),
        default="zh-CN-XiaoxiaoNeural",
    )
    tts_english_voice: Mapped[str] = mapped_column(
        String(120),
        default="en-US-JennyNeural",
    )
    tts_speed: Mapped[int] = mapped_column(Integer, default=100)

    uploaded_books = relationship("Book", back_populates="uploader")
    progress_items = relationship("ReadingProgress", back_populates="user")
