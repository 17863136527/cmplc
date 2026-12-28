"""把便携版 SQLite（fagui.db）和 attachments 目录导入当前库与对象存储。

在 cmplc-back 目录执行，且 DATABASE_URL、MinIO 已指向目标环境：

    python scripts/import_sqlite.py --db /path/fagui.db --attachments /path/attachments
"""

from __future__ import annotations

import argparse
import sqlite3
import sys
from contextlib import closing
from pathlib import Path, PureWindowsPath

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from core.migrations import get_sync_database_url, run_migrations  # noqa: E402
from models.entities import (  # noqa: E402
    AnnualReviewRecord,
    Certificate,
    CertificateLink,
    CertificateType,
    RecordAttachment,
    Regulation,
)
from services.numbers import normalize_certificate_number  # noqa: E402
from services.records import canonical_type_name, infer_type_kind, type_dict, validate_link_categories  # noqa: E402
from services.attachments import register_attachment_sync  # noqa: E402
from services.pairings import import_pairings_sync, pairing_lock_statement, validate_pairings  # noqa: E402
from services.seed import DEFAULT_TYPES  # noqa: E402
from services.storage import storage  # noqa: E402
from services.classification import (  # noqa: E402
    classification_payload, is_eac_type, tag_insert_statement,
)
from services.platforms import (  # noqa: E402
    DEFAULT_PLATFORMS, ensure_platforms_exist_sync, normalize_platform_value, parse_platform_list,
)
from services.rops import ROPS_COMPONENT_TYPE, normalize_rops_kind  # noqa: E402


def source_type_configs(source: sqlite3.Connection) -> list[tuple[int, dict]]:
    types = []
    by_name = {}
    for row in source.execute("SELECT * FROM certificate_types"):
        keys = row.keys()
        name = canonical_type_name(row["name"])
        config = {
            "name": name,
            "kind": infer_type_kind(name, row["kind"] if "kind" in keys else None),
            "default_validity_months": row["default_validity_months"],
            "reminder_days": row["reminder_days"] if row["reminder_days"] is not None else 90,
            "annual_review_enabled": bool(row["annual_review_enabled"]) if "annual_review_enabled" in keys else False,
            "annual_review_interval_months": (
                row["annual_review_interval_months"]
                if "annual_review_interval_months" in keys and row["annual_review_interval_months"] is not None else 12
            ),
            "annual_review_reminder_days": (
                row["annual_review_reminder_days"]
                if "annual_review_reminder_days" in keys and row["annual_review_reminder_days"] is not None else 90
            ),
        }
        if name in by_name and by_name[name] != config:
            raise ValueError(f"源库类型归一化后配置冲突: {name}")
        by_name[name] = config
        types.append((row["id"], config))
    return types


def target_is_empty(session: Session) -> bool:
    if session.scalar(select(func.count()).select_from(Certificate)) or session.scalar(select(func.count()).select_from(Regulation)):
        return False
    defaults = {
        name: {
            "name": name,
            "kind": kind,
            "default_validity_months": months,
            "reminder_days": days,
            "annual_review_enabled": False,
            "annual_review_interval_months": 12,
            "annual_review_reminder_days": 90,
        }
        for name, kind, months, days in DEFAULT_TYPES
    }
    for item in session.scalars(select(CertificateType)):
        config = type_dict(item)
        config.pop("id")
        if config != defaults.get(item.name):
            return False
    return True


def import_database(source: sqlite3.Connection, session: Session, attachments: Path) -> list[str]:
    configs = source_type_configs(source)
    tables = {item[0] for item in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    pairs = validate_pairings([
        (row["tire_certificate_id"], row["paired_tire_certificate_id"])
        for row in source.execute("SELECT * FROM tire_pairings")
    ]) if "tire_pairings" in tables else []
    if session.execute(pairing_lock_statement()).rowcount != 1:
        raise RuntimeError("轮胎配对锁未初始化，请先运行数据库迁移。")
    empty_target = target_is_empty(session)
    differences = []

    def upload(file_path: str | None, file_name: str | None) -> tuple[str | None, str | None]:
        if not file_path:
            return None, None
        if PureWindowsPath(file_path).drive or "\\" in file_path or Path(file_path).is_absolute():
            raise ValueError("旧库附件路径必须位于指定附件目录内。")
        local = (attachments.resolve() / file_path).resolve()
        if not local.is_relative_to(attachments.resolve()):
            raise ValueError("旧库附件路径超出指定附件目录。")
        if not local.is_file():
            print(f"缺附件: {file_path}")
            return None, None
        key = storage.put(file_name or local.name, local.read_bytes())
        register_attachment_sync(session, key)
        return key, file_name or local.name

    def add_record(kind: str, item: Certificate | Regulation) -> None:
        session.add(item)
        session.flush()
        if item.file_path:
            session.add(RecordAttachment(
                entity_type=kind, entity_id=item.id, file_path=item.file_path,
                file_name=item.file_name, sort_order=0,
            ))

    if session.scalar(select(CertificateType.id).limit(1)) is None:
        for name, kind, months, days in DEFAULT_TYPES:
            session.add(
                CertificateType(
                    name=name,
                    kind=kind,
                    default_validity_months=months,
                    reminder_days=days,
                    annual_review_enabled=False,
                    annual_review_interval_months=12,
                    annual_review_reminder_days=90,
                )
            )
        session.flush()

    ensure_platforms_exist_sync(session, DEFAULT_PLATFORMS)
    if "platforms" in tables:
        source_platforms = [
            row["name"]
            for row in source.execute("SELECT name FROM platforms ORDER BY sort_order, id")
            if row["name"]
        ]
        ensure_platforms_exist_sync(session, source_platforms)

    type_map: dict[int, int] = {}
    for source_id, config in configs:
        existing = session.scalar(select(CertificateType).where(CertificateType.name == config["name"]))
        if existing is None:
            existing = CertificateType(**config)
            session.add(existing)
            session.flush()
        elif empty_target:
            for field, value in config.items():
                setattr(existing, field, value)
        else:
            for field, value in config.items():
                target_value = getattr(existing, field)
                if target_value != value:
                    differences.append(f"保留目标类型 {config['name']} 的 {field}: 目标={target_value!r}, 源={value!r}")
        type_map[source_id] = existing.id

    cert_map: dict[int, int] = {}
    for row in source.execute("SELECT * FROM certificates"):
        normalized = normalize_certificate_number(row["number"])
        existing = session.scalar(select(Certificate).where(Certificate.normalized_number == normalized))
        if existing is not None:
            cert_map[row["id"]] = existing.id
            print(f"跳过已存在证书: {row['number']}")
            continue
        file_path, file_name = upload(row["file_path"], row["file_name"])
        keys = set(row.keys())
        certificate_type = session.get(CertificateType, type_map[row["type_id"]])
        classification = classification_payload(
            {key: row[key] for key in ("category", "business_type", "certificate_role") if key in keys},
            certificate_type, creating=True, legacy=True,
        )
        item = Certificate(
            name=row["name"],
            number=row["number"],
            normalized_number=normalized,
            type_id=type_map[row["type_id"]],
            category=classification["category"],
            business_type=classification.get("business_type"),
            certificate_role=classification.get("certificate_role"),
            issue_date=row["issue_date"],
            expiry_date=row["expiry_date"],
            annual_review_policy=row["annual_review_policy"] if "annual_review_policy" in keys else "inherit",
            annual_review_anchor_date=row["annual_review_anchor_date"] if "annual_review_anchor_date" in keys else None,
            annual_review_interval_months=row["annual_review_interval_months"] if "annual_review_interval_months" in keys else None,
            annual_review_reminder_days=row["annual_review_reminder_days"] if "annual_review_reminder_days" in keys else None,
            file_path=file_path,
            file_name=file_name,
            notes=row["notes"],
            platform=normalize_platform_value(row["platform"]) if "platform" in keys else None,
            manufacturer=row["manufacturer"] if "manufacturer" in keys else None,
            component_type=row["component_type"] if "component_type" in keys else None,
            component_detail=(
                normalize_rops_kind(row["component_detail"])
                if "component_detail" in keys and "component_type" in keys and row["component_type"] == ROPS_COMPONENT_TYPE
                else (row["component_detail"] if "component_detail" in keys else None)
            ),
            model_type=row["model_type"] if "model_type" in keys else None,
            model_variant=row["model_variant"] if "model_variant" in keys else None,
            rops_kind=normalize_rops_kind(row["rops_kind"]) if "rops_kind" in keys else None,
            tire_code=row["tire_code"] if "tire_code" in keys else None,
            tire_ply_rating=row["tire_ply_rating"] if "tire_ply_rating" in keys else None,
            is_placeholder=bool(row["is_placeholder"]) if "is_placeholder" in keys else False,
            sort_order=row["sort_order"] or 0,
        )
        add_record("certificate", item)
        if is_eac_type(certificate_type) and item.category.strip():
            session.execute(tag_insert_statement(item.category, session.bind.dialect.name))
        ensure_platforms_exist_sync(session, parse_platform_list(item.platform))
        cert_map[row["id"]] = item.id

    if "eac_category_tags" in tables:
        for row in source.execute("SELECT label FROM eac_category_tags"):
            session.execute(tag_insert_statement(row["label"], session.bind.dialect.name))

    for row in source.execute("SELECT * FROM regulations"):
        exists = session.scalar(
            select(Regulation).where(
                Regulation.title == row["title"],
                Regulation.region == row["region"],
                Regulation.category == row["category"],
            )
        )
        if exists is not None:
            print(f"跳过已存在法规: {row['title']}")
            continue
        file_path, file_name = upload(row["file_path"], row["file_name"])
        add_record(
            "regulation",
            Regulation(
                title=row["title"],
                region=row["region"],
                category=row["category"],
                file_path=file_path,
                file_name=file_name,
                description=row["description"],
                sort_order=row["sort_order"] or 0,
            )
        )

    if "certificate_links" in tables:
        for row in source.execute("SELECT * FROM certificate_links"):
            whole_id = cert_map.get(row["whole_certificate_id"])
            component_id = cert_map.get(row["component_certificate_id"])
            if whole_id is None or component_id is None:
                continue
            validate_link_categories(session.get(Certificate, whole_id), session.get(Certificate, component_id))
            exists = session.get(CertificateLink, (whole_id, component_id))
            if exists is None:
                session.add(CertificateLink(whole_certificate_id=whole_id, component_certificate_id=component_id))

    mapped_pairs = [(cert_map[left], cert_map[right]) for left, right in pairs if left in cert_map and right in cert_map]
    differences.extend(import_pairings_sync(session, mapped_pairs))
    if "annual_review_records" in tables:
        for row in source.execute("SELECT * FROM annual_review_records"):
            local_id = cert_map.get(row["certificate_id"])
            if local_id is None:
                continue
            exists = session.scalar(
                select(AnnualReviewRecord).where(
                    AnnualReviewRecord.certificate_id == local_id,
                    AnnualReviewRecord.scheduled_due_date == row["scheduled_due_date"],
                )
            )
            if exists is None:
                session.add(
                    AnnualReviewRecord(
                        certificate_id=local_id,
                        scheduled_due_date=row["scheduled_due_date"],
                        completed_date=row["completed_date"],
                        notes=row["notes"],
                    )
                )
    return differences


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", required=True, type=Path)
    parser.add_argument("--attachments", required=True, type=Path)
    args = parser.parse_args()
    with closing(sqlite3.connect(f"{args.db.resolve().as_uri()}?mode=ro", uri=True)) as source:
        source.row_factory = sqlite3.Row
        source_type_configs(source)
        run_migrations()
        engine = create_engine(get_sync_database_url())
        try:
            storage.ensure_ready()
            with Session(engine) as session:
                differences = import_database(source, session, args.attachments)
                session.commit()
            for difference in differences:
                print(difference)
            print("导入完成")
        finally:
            engine.dispose()


if __name__ == "__main__":
    main()
