"""把便携版 SQLite（fagui.db）和 attachments 目录导入当前库与对象存储。

在 cmplc-back 目录执行，且 DATABASE_URL、MinIO 已指向目标环境：

    python scripts/import_sqlite.py --db /path/fagui.db --attachments /path/attachments
"""

from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from core.migrations import get_sync_database_url, run_migrations  # noqa: E402
from models.entities import (  # noqa: E402
    AnnualReviewRecord,
    Certificate,
    CertificateLink,
    CertificateType,
    Regulation,
    TirePairing,
)
from services.numbers import normalize_certificate_number  # noqa: E402
from services.records import canonical_type_name, infer_type_kind  # noqa: E402
from services.seed import DEFAULT_TYPES  # noqa: E402
from services.storage import storage  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", required=True, type=Path)
    parser.add_argument("--attachments", required=True, type=Path)
    args = parser.parse_args()
    run_migrations()
    source = sqlite3.connect(args.db)
    source.row_factory = sqlite3.Row
    engine = create_engine(get_sync_database_url())
    storage.ensure_ready()

    def upload(file_path: str | None, file_name: str | None) -> tuple[str | None, str | None]:
        if not file_path:
            return None, None
        local = args.attachments / file_path
        if not local.is_file():
            print(f"缺附件: {file_path}")
            return None, file_name
        key = storage.put(file_name or local.name, local.read_bytes())
        return key, file_name or local.name

    with Session(engine) as session:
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

        type_map: dict[int, int] = {}
        for row in source.execute("SELECT * FROM certificate_types"):
            # 便携版历史数据里的 e-mark 名称变体统一归入“欧盟emark认证”，不再分裂类型
            name = canonical_type_name(row["name"])
            existing = session.scalar(select(CertificateType).where(CertificateType.name == name))
            if existing is None:
                existing = CertificateType(
                    name=name,
                    kind=infer_type_kind(name, row["kind"] if "kind" in row.keys() else None),
                    default_validity_months=row["default_validity_months"],
                    reminder_days=row["reminder_days"],
                    annual_review_enabled=bool(row["annual_review_enabled"]) if "annual_review_enabled" in row.keys() else False,
                    annual_review_interval_months=row["annual_review_interval_months"] if "annual_review_interval_months" in row.keys() else 12,
                    annual_review_reminder_days=row["annual_review_reminder_days"] if "annual_review_reminder_days" in row.keys() else 90,
                )
                session.add(existing)
                session.flush()
            type_map[row["id"]] = existing.id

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
            item = Certificate(
                name=row["name"],
                number=row["number"],
                normalized_number=normalized,
                type_id=type_map[row["type_id"]],
                category=row["category"],
                issue_date=row["issue_date"],
                expiry_date=row["expiry_date"],
                annual_review_policy=row["annual_review_policy"] if "annual_review_policy" in keys else "inherit",
                annual_review_anchor_date=row["annual_review_anchor_date"] if "annual_review_anchor_date" in keys else None,
                annual_review_interval_months=row["annual_review_interval_months"] if "annual_review_interval_months" in keys else None,
                annual_review_reminder_days=row["annual_review_reminder_days"] if "annual_review_reminder_days" in keys else None,
                file_path=file_path,
                file_name=file_name,
                notes=row["notes"],
                platform=row["platform"] if "platform" in keys else None,
                manufacturer=row["manufacturer"] if "manufacturer" in keys else None,
                component_type=row["component_type"] if "component_type" in keys else None,
                component_detail=row["component_detail"] if "component_detail" in keys else None,
                model_type=row["model_type"] if "model_type" in keys else None,
                model_variant=row["model_variant"] if "model_variant" in keys else None,
                rops_kind=row["rops_kind"] if "rops_kind" in keys else None,
                tire_code=row["tire_code"] if "tire_code" in keys else None,
                tire_ply_rating=row["tire_ply_rating"] if "tire_ply_rating" in keys else None,
                sort_order=row["sort_order"] or 0,
            )
            session.add(item)
            session.flush()
            cert_map[row["id"]] = item.id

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
            session.add(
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

        if "certificate_links" in {item[0] for item in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}:
            for row in source.execute("SELECT * FROM certificate_links"):
                whole_id = cert_map.get(row["whole_certificate_id"])
                component_id = cert_map.get(row["component_certificate_id"])
                if whole_id is None or component_id is None:
                    continue
                exists = session.get(CertificateLink, (whole_id, component_id))
                if exists is None:
                    session.add(CertificateLink(whole_certificate_id=whole_id, component_certificate_id=component_id))

        tables = {item[0] for item in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if "tire_pairings" in tables:
            for row in source.execute("SELECT * FROM tire_pairings"):
                left = cert_map.get(row["tire_certificate_id"])
                right = cert_map.get(row["paired_tire_certificate_id"])
                if left is None or right is None:
                    continue
                if session.get(TirePairing, left) is None:
                    session.add(TirePairing(tire_certificate_id=left, paired_tire_certificate_id=right))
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
        session.commit()
    print("导入完成")


if __name__ == "__main__":
    main()
