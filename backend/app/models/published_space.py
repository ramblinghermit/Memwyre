from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, JSON, UniqueConstraint
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from app.db.base import Base


class PublishedSpace(Base):
    """Represents a Space (Project) that has been explicitly published as a public share link."""

    __tablename__ = "published_spaces"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    slug = Column(String(32), unique=True, nullable=False, index=True)
    latest_version = Column(Integer, nullable=False, default=1)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    noindex = Column(Boolean, nullable=False, default=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    project = relationship("Project", backref="published_spaces")
    versions = relationship("PublishedVersion", back_populates="published_space", cascade="all, delete-orphan")
    audit_logs = relationship("ShareAuditLog", back_populates="published_space", cascade="all, delete-orphan")


class PublishedVersion(Base):
    """Immutable snapshot of a published Space at a specific version (v1, v2, ...)."""

    __tablename__ = "published_versions"
    __table_args__ = (
        UniqueConstraint("published_space_id", "version", name="uq_published_space_version"),
    )

    id = Column(Integer, primary_key=True, index=True)
    published_space_id = Column(Integer, ForeignKey("published_spaces.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(Integer, nullable=False)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    publisher_handle = Column(String(120), nullable=False)
    license = Column(String(64), nullable=False, default="CC-BY-4.0")
    pack_json = Column(JSON, nullable=False)
    brief_markdown = Column(Text, nullable=False)
    full_markdown = Column(Text, nullable=False)
    content_hash = Column(String(64), nullable=False)
    mcp_token_hash = Column(String(64), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    published_space = relationship("PublishedSpace", back_populates="versions")


class ShareAuditLog(Base):
    """Audit trail for publish, revoke, report, takedown, and duplicate events."""

    __tablename__ = "share_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    published_space_id = Column(Integer, ForeignKey("published_spaces.id", ondelete="CASCADE"), nullable=False, index=True)
    action = Column(String(32), nullable=False, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    ip_address = Column(String(64), nullable=True)
    metadata_json = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    published_space = relationship("PublishedSpace", back_populates="audit_logs")
