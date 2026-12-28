from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database import Base


class CertificateType(Base):
    __tablename__ = "certificate_types"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    # 稳定业务标记，不随名称修改，eac 对应俄罗斯 CU/EAC
    kind: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    default_validity_months: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reminder_days: Mapped[int] = mapped_column(Integer, nullable=False, default=90)
    annual_review_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    annual_review_interval_months: Mapped[int] = mapped_column(Integer, nullable=False, default=12)
    annual_review_reminder_days: Mapped[int] = mapped_column(Integer, nullable=False, default=90)

    certificates: Mapped[list["Certificate"]] = relationship(back_populates="certificate_type")


class Certificate(Base):
    __tablename__ = "certificates"
    __table_args__ = (UniqueConstraint("normalized_number", name="uq_certificates_normalized_number"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    number: Mapped[str] = mapped_column(String(255), nullable=False)
    normalized_number: Mapped[str] = mapped_column(String(255), nullable=False, default="", index=True)
    type_id: Mapped[int] = mapped_column(ForeignKey("certificate_types.id"), nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    business_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    certificate_role: Mapped[str | None] = mapped_column(String(16), nullable=True)
    issue_date: Mapped[str | None] = mapped_column(String(16), nullable=True)
    expiry_date: Mapped[str | None] = mapped_column(String(16), nullable=True)
    annual_review_policy: Mapped[str] = mapped_column(String(16), nullable=False, default="inherit")
    annual_review_anchor_date: Mapped[str | None] = mapped_column(String(16), nullable=True)
    annual_review_interval_months: Mapped[int | None] = mapped_column(Integer, nullable=True)
    annual_review_reminder_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    file_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    file_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    platform: Mapped[str | None] = mapped_column(String(255), nullable=True)
    manufacturer: Mapped[str | None] = mapped_column(String(255), nullable=True)
    component_type: Mapped[str | None] = mapped_column(String(128), nullable=True)
    component_detail: Mapped[str | None] = mapped_column(String(128), nullable=True)
    model_type: Mapped[str | None] = mapped_column(String(128), nullable=True)
    model_variant: Mapped[str | None] = mapped_column(String(512), nullable=True)
    rops_kind: Mapped[str | None] = mapped_column(String(128), nullable=True)
    tire_code: Mapped[str | None] = mapped_column(String(128), nullable=True)
    tire_ply_rating: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_placeholder: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
    created_by_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_by_username: Mapped[str | None] = mapped_column(String(128), nullable=True)

    certificate_type: Mapped[CertificateType] = relationship(back_populates="certificates")


class Regulation(Base):
    __tablename__ = "regulations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    region: Mapped[str] = mapped_column(String(64), nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    file_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    file_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
    created_by_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_by_username: Mapped[str | None] = mapped_column(String(128), nullable=True)


class OperationLog(Base):
    __tablename__ = "operation_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    username: Mapped[str | None] = mapped_column(String(128), nullable=True)
    name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    # upload/delete/download/preview
    action: Mapped[str] = mapped_column(String(16), nullable=False)
    # certificate/regulation/annual_review/package/attachment
    target_kind: Mapped[str] = mapped_column(String(16), nullable=False)
    target_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    target_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    detail: Mapped[str | None] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())


class CertificateLink(Base):
    __tablename__ = "certificate_links"

    whole_certificate_id: Mapped[int] = mapped_column(
        ForeignKey("certificates.id", ondelete="CASCADE"), primary_key=True
    )
    component_certificate_id: Mapped[int] = mapped_column(
        ForeignKey("certificates.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())


class TirePairing(Base):
    __tablename__ = "tire_pairings"
    __table_args__ = (UniqueConstraint("paired_tire_certificate_id"),)

    tire_certificate_id: Mapped[int] = mapped_column(
        ForeignKey("certificates.id", ondelete="CASCADE"), primary_key=True
    )
    paired_tire_certificate_id: Mapped[int] = mapped_column(
        ForeignKey("certificates.id", ondelete="CASCADE"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())


class AnnualReviewRecord(Base):
    __tablename__ = "annual_review_records"
    __table_args__ = (UniqueConstraint("certificate_id", "scheduled_due_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    certificate_id: Mapped[int] = mapped_column(ForeignKey("certificates.id", ondelete="CASCADE"), nullable=False)
    scheduled_due_date: Mapped[str] = mapped_column(String(16), nullable=False)
    completed_date: Mapped[str] = mapped_column(String(16), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())


class Attachment(Base):
    __tablename__ = "attachments"

    key: Mapped[str] = mapped_column(String(512), primary_key=True)


class RecordAttachment(Base):
    __tablename__ = "record_attachments"
    __table_args__ = (
        Index("ix_record_attachments_entity", "entity_type", "entity_id", "sort_order", "id"),
        Index("ix_record_attachments_file_path", "file_path"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    entity_type: Mapped[str] = mapped_column(String(32), nullable=False)
    entity_id: Mapped[int] = mapped_column(Integer, nullable=False)
    file_path: Mapped[str] = mapped_column(String(512), nullable=False)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())


class EacCategoryTag(Base):
    __tablename__ = "eac_category_tags"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    label: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)


class Platform(Base):
    __tablename__ = "platforms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    platform_type: Mapped[str] = mapped_column(String(16), nullable=False, default="拖拉机", server_default="拖拉机")


class TirePairingLock(Base):
    __tablename__ = "tire_pairing_lock"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
