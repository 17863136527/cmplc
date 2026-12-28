import io
import json
import uuid
import zipfile
from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from models.entities import AnnualReviewRecord, Certificate, CertificateLink, CertificateType, Regulation, TirePairing
from services.numbers import normalize_certificate_number
from services.records import (
    apply_certificate,
    apply_creator,
    canonical_type_name,
    certificate_dict,
    infer_type_kind,
    get_certificate,
    regulation_dict,
    review_dict,
    sync_attachments,
    type_dict,
    validate_link_categories,
)
from services.audit import log_operation
from services.attachments import load_attachments, parse_attachments, register_attachment, require_attachment
from services.package_limits import PackageReader
from services.pairings import import_pairings, lock_pairings, validate_pairings
from services.storage import storage
from services.classification import classification_payload, is_eac_type, is_whole_certificate, remember_eac_category, tag_insert_statement
from services.platforms import ensure_platforms_exist, parse_platform_list


def _flat_name(file_name: str | None, object_key: str) -> str:
    source = file_name or object_key
    suffix = ""
    if "." in source.rsplit("/", 1)[-1]:
        suffix = "." + source.rsplit(".", 1)[-1].lower()[:12]
        if "/" in suffix or "\\" in suffix:
            suffix = ""
    return f"{uuid.uuid4().hex}{suffix}"


def _safe_entry(flat_name: str) -> str:
    if not flat_name or "/" in flat_name or "\\" in flat_name or flat_name in {".", ".."}:
        raise ValueError(f"非法附件路径: {flat_name}")
    return f"attachments/{flat_name}"


async def build_selection_package(session: AsyncSession, certificate_ids: list[int], regulation_ids: list[int]) -> tuple[bytes, dict]:
    if not certificate_ids and not regulation_ids:
        raise ValueError("请先勾选至少一条证书或法规。")
    certificates = []
    if certificate_ids:
        rows = await session.scalars(select(Certificate).options(selectinload(Certificate.certificate_type)).where(Certificate.id.in_(certificate_ids)))
        certificates = list(rows)
    regulations = []
    if regulation_ids:
        rows = await session.scalars(select(Regulation).where(Regulation.id.in_(regulation_ids)))
        regulations = list(rows)
    type_ids = {item.type_id for item in certificates}
    types = list(await session.scalars(select(CertificateType).where(CertificateType.id.in_(type_ids)))) if type_ids else []
    links = []
    pairings = []
    reviews = []
    if certificate_ids:
        selected = set(certificate_ids)
        links = [
            item
            for item in await session.scalars(select(CertificateLink))
            if item.whole_certificate_id in selected and item.component_certificate_id in selected
        ]
        pairings = [
            item
            for item in await session.scalars(select(TirePairing))
            if item.tire_certificate_id in selected and item.paired_tire_certificate_id in selected
        ]
        reviews = list(
            await session.scalars(select(AnnualReviewRecord).where(AnnualReviewRecord.certificate_id.in_(certificate_ids)))
        )

    buffer = io.BytesIO()
    missing = []
    attachments = []
    cert_files = await load_attachments(session, "certificate", certificates)
    reg_files = await load_attachments(session, "regulation", regulations)
    review_files = await load_attachments(session, "annual_review", reviews)
    cert_data = [certificate_dict(item, cert_files[item.id]) for item in certificates]
    reg_data = [regulation_dict(item, reg_files[item.id]) for item in regulations]
    review_data = [review_dict(item, review_files[item.id]) for item in reviews]
    path_to_flat: dict[str, str | None] = {}
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for payload in [*cert_data, *reg_data, *review_data]:
            payload.pop("type_name", None)
            exported = []
            for file in payload["attachments"]:
                key, name = file["file_path"], file["file_name"]
                if key not in path_to_flat:
                    await require_attachment(session, key)
                    try:
                        data = storage.get(key)
                    except FileNotFoundError:
                        missing.append(name)
                        path_to_flat[key] = None
                    else:
                        flat = _flat_name(name, key)
                        entry = _safe_entry(flat)
                        archive.writestr(entry, data)
                        path_to_flat[key] = flat
                        attachments.append({"file_path": flat, "file_name": name, "entry_path": entry})
                if path_to_flat[key]:
                    exported.append({"file_path": path_to_flat[key], "file_name": name})
            payload["attachments"] = exported
            if "file_path" in payload:
                payload.update(exported[0] if exported else {"file_path": None, "file_name": None})

        manifest = {
            "format_version": 1,
            "created_at": datetime.now().astimezone().isoformat(),
            "certificate_types": [type_dict(item) for item in types],
            "certificates": cert_data,
            "eac_category_tags": sorted({
                item.category.strip() for item in certificates
                if is_eac_type(item.certificate_type) and item.category.strip()
            }),
            "platforms": list(dict.fromkeys(
                name for item in certificates for name in parse_platform_list(item.platform)
            )),
            "regulations": reg_data,
            "attachments": attachments,
            "certificate_links": [
                {"whole_certificate_id": item.whole_certificate_id, "component_certificate_id": item.component_certificate_id}
                for item in links
            ],
            "tire_pairings": [
                {"tire_certificate_id": item.tire_certificate_id, "paired_tire_certificate_id": item.paired_tire_certificate_id}
                for item in pairings
            ],
            "annual_review_records": review_data,
        }
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
    report = {
        "package_path": f"分享包_{datetime.now().strftime('%Y%m%d_%H%M%S')}.tcbackup",
        "certificates_exported": len(certificates),
        "regulations_exported": len(regulations),
        "attachments_exported": len(attachments),
        "annual_review_records_exported": len(reviews),
        "missing_attachments": missing,
    }
    return buffer.getvalue(), report


async def import_selection_package(session: AsyncSession, raw: bytes, *, operator: dict | None = None) -> dict:
    report = {
        "certificates_imported": 0,
        "certificates_skipped": 0,
        "regulations_imported": 0,
        "regulations_skipped": 0,
        "certificate_types_created": 0,
        "attachments_imported": 0,
        "annual_review_records_imported": 0,
        "annual_review_records_skipped": 0,
        "missing_attachments": [],
        "skipped_items": [],
        "pre_import_backup_path": "未生成整库备份，本次导入由数据库事务保护",
    }
    uploaded_keys: list[str] = []
    try:
        with PackageReader(raw) as reader:
            archive = reader.archive
            manifest = json.loads(reader.read("manifest.json").decode("utf-8"))
            if not isinstance(manifest, dict):
                raise ValueError("分享包 manifest 必须是对象。")
            if manifest.get("format_version") != 1:
                raise ValueError(f"不支持的分享包版本: {manifest.get('format_version')}")
            for field in ("certificate_types", "certificates", "regulations", "attachments", "certificate_links", "tire_pairings", "annual_review_records"):
                values = manifest.get(field) or []
                if not isinstance(values, list) or any(not isinstance(value, dict) for value in values):
                    raise ValueError(f"分享包字段格式错误: {field}")
            tags = manifest.get("eac_category_tags", [])
            if not isinstance(tags, list) or any(not isinstance(label, str) for label in tags):
                raise ValueError("分享包字段格式错误: eac_category_tags")
            for label in tags:
                await session.execute(tag_insert_statement(label, session.bind.dialect.name))
            manifest_platforms = manifest.get("platforms") or []
            if not isinstance(manifest_platforms, list) or any(not isinstance(name, str) for name in manifest_platforms):
                raise ValueError("分享包字段格式错误: platforms")
            await ensure_platforms_exist(session, manifest_platforms)
            package_pairs = validate_pairings([
                (int(pair["tire_certificate_id"]), int(pair["paired_tire_certificate_id"]))
                for pair in manifest.get("tire_pairings") or []
            ])
            await lock_pairings(session)
            attachment_index = {}
            seen_entries = set()
            for attachment in manifest.get("attachments") or []:
                entry = attachment.get("entry_path") or ""
                flat = attachment.get("file_path") or ""
                if not isinstance(entry, str) or not isinstance(flat, str) or not entry.startswith("attachments/") or entry[len("attachments/") :] != flat:
                    raise ValueError(f"非法附件条目: {entry}")
                if not flat or flat in {".", ".."} or "/" in flat or "\\" in flat or flat in seen_entries:
                    raise ValueError(f"非法附件路径: {flat}")
                seen_entries.add(flat)
                if entry not in archive.namelist():
                    raise ValueError(f"分享包缺少 {entry}")
                attachment_index[flat] = attachment

            type_map: dict[int, int] = {}
            target_types: dict[int, CertificateType] = {}
            for package_type in manifest.get("certificate_types") or []:
                # 历史分享包里的 e-mark 名称变体统一归入“欧盟emark认证”
                name = canonical_type_name(package_type.get("name") or "")
                existing = await session.scalar(select(CertificateType).where(CertificateType.name == name))
                if existing is None:
                    existing = CertificateType(
                        name=name,
                        kind=infer_type_kind(name, package_type.get("kind")),
                        default_validity_months=package_type.get("default_validity_months"),
                        reminder_days=package_type.get("reminder_days") if package_type.get("reminder_days") is not None else 90,
                        annual_review_enabled=bool(package_type.get("annual_review_enabled")),
                        annual_review_interval_months=package_type.get("annual_review_interval_months") or 12,
                        annual_review_reminder_days=package_type.get("annual_review_reminder_days") if package_type.get("annual_review_reminder_days") is not None else 90,
                    )
                    session.add(existing)
                    await session.flush()
                    report["certificate_types_created"] += 1
                if package_type.get("id") is not None:
                    type_map[int(package_type["id"])] = existing.id
                    target_types[existing.id] = existing

            imported_files: dict[str, str | None] = {}

            async def import_files(payload: dict) -> list[tuple[str, str]]:
                files = []
                for path, name in parse_attachments(payload) or []:
                    attachment = attachment_index.get(path)
                    if attachment and "attachments" not in payload and not payload.get("file_name"):
                        name = attachment.get("file_name") or name
                    if path not in imported_files:
                        if attachment is None:
                            report["missing_attachments"].append(name)
                            imported_files[path] = None
                            continue
                        data = reader.read(attachment["entry_path"])
                        key = storage.put(name, data)
                        uploaded_keys.append(key)
                        await register_attachment(session, key)
                        imported_files[path] = key
                        report["attachments_imported"] += 1
                    if imported_files[path]:
                        files.append((imported_files[path], name))
                return files

            certificate_map: dict[int, int] = {}
            for payload in manifest.get("certificates") or []:
                package_id = payload.get("id")
                normalized = normalize_certificate_number(payload.get("number") or "")
                existing = await session.scalar(
                    select(Certificate)
                    .options(selectinload(Certificate.certificate_type))
                    .where(Certificate.normalized_number == normalized)
                )
                incoming_is_placeholder = bool(payload.get("is_placeholder", False))
                if existing is not None:
                    if existing.is_placeholder and not incoming_is_placeholder:
                        package_type_id = payload.get("type_id")
                        if package_type_id not in type_map:
                            raise ValueError(f"无法解析证书类型：{payload.get('name')}")
                        imported = await import_files(payload)
                        body = dict(payload)
                        body["type_id"] = type_map[package_type_id]
                        certificate_type = target_types[body["type_id"]]
                        body = classification_payload(body, certificate_type, creating=False, existing=existing, legacy=True)
                        body["is_placeholder"] = False
                        body["sort_order"] = existing.sort_order
                        previous_whole = is_whole_certificate(existing)
                        apply_certificate(existing, body)
                        existing.certificate_type = certificate_type
                        await session.flush()
                        if imported:
                            await sync_attachments(session, "certificate", existing, imported)
                        if previous_whole != is_whole_certificate(existing):
                            invalid_direction = (
                                CertificateLink.component_certificate_id
                                if is_whole_certificate(existing)
                                else CertificateLink.whole_certificate_id
                            )
                            await session.execute(delete(CertificateLink).where(invalid_direction == existing.id))
                        await remember_eac_category(session, existing, certificate_type)
                        await ensure_platforms_exist(session, parse_platform_list(existing.platform))
                        if package_id is not None:
                            certificate_map[int(package_id)] = existing.id
                        report["certificates_imported"] += 1
                        continue
                    if package_id is not None:
                        certificate_map[int(package_id)] = existing.id
                    report["certificates_skipped"] += 1
                    report["skipped_items"].append(f"证书已存在：{payload.get('number')}")
                    continue
                package_type_id = payload.get("type_id")
                if package_type_id not in type_map:
                    raise ValueError(f"无法解析证书类型：{payload.get('name')}")
                imported = await import_files(payload)
                item = Certificate(type_id=type_map[package_type_id], category=payload.get("category") or "", name="", number="")
                body = dict(payload)
                body["type_id"] = type_map[package_type_id]
                certificate_type = target_types[body["type_id"]]
                body = classification_payload(body, certificate_type, creating=True, legacy=True)
                body["is_placeholder"] = incoming_is_placeholder
                body["sort_order"] = None
                apply_certificate(item, body)
                item.certificate_type = certificate_type
                session.add(item)
                await session.flush()
                await sync_attachments(session, "certificate", item, imported, creating=True)
                await remember_eac_category(session, item, certificate_type)
                await ensure_platforms_exist(session, parse_platform_list(item.platform))
                apply_creator(item, operator)
                await log_operation(session, operator, "upload", "certificate", item.id, item.name, "分享包导入")
                if package_id is not None:
                    certificate_map[int(package_id)] = item.id
                report["certificates_imported"] += 1

            for link in manifest.get("certificate_links") or []:
                whole_id = certificate_map.get(int(link["whole_certificate_id"]))
                component_id = certificate_map.get(int(link["component_certificate_id"]))
                if whole_id is None or component_id is None or whole_id == component_id:
                    continue
                validate_link_categories(await get_certificate(session, whole_id), await get_certificate(session, component_id))
                exists = await session.scalar(
                    select(CertificateLink).where(
                        CertificateLink.whole_certificate_id == whole_id,
                        CertificateLink.component_certificate_id == component_id,
                    )
                )
                if exists is None:
                    session.add(CertificateLink(whole_certificate_id=whole_id, component_certificate_id=component_id))

            for record in manifest.get("annual_review_records") or []:
                local_id = certificate_map.get(int(record["certificate_id"]))
                if local_id is None:
                    report["annual_review_records_skipped"] += 1
                    continue
                exists = await session.scalar(
                    select(AnnualReviewRecord).where(
                        AnnualReviewRecord.certificate_id == local_id,
                        AnnualReviewRecord.scheduled_due_date == record.get("scheduled_due_date"),
                    )
                )
                if exists is not None:
                    report["annual_review_records_skipped"] += 1
                    continue
                review = AnnualReviewRecord(
                    certificate_id=local_id,
                    scheduled_due_date=record["scheduled_due_date"],
                    completed_date=record["completed_date"],
                    notes=record.get("notes"),
                )
                session.add(review)
                await session.flush()
                await sync_attachments(session, "annual_review", review, await import_files(record), creating=True)
                report["annual_review_records_imported"] += 1

            mapped_pairs = [(certificate_map[left], certificate_map[right]) for left, right in package_pairs if left in certificate_map and right in certificate_map]
            report["skipped_items"].extend(await import_pairings(session, mapped_pairs))

            for payload in manifest.get("regulations") or []:
                exists = await session.scalar(
                    select(Regulation).where(
                        Regulation.title == payload.get("title"),
                        Regulation.region == payload.get("region"),
                        Regulation.category == payload.get("category"),
                    )
                )
                if exists is not None:
                    report["regulations_skipped"] += 1
                    report["skipped_items"].append(f"法规已存在：{payload.get('title')}")
                    continue
                imported = await import_files(payload)
                item = Regulation(
                    title=(payload.get("title") or "").strip(),
                    region=payload.get("region") or "",
                    category=payload.get("category") or "",
                    description=payload.get("description"),
                )
                apply_creator(item, operator)
                session.add(item)
                await session.flush()
                await sync_attachments(session, "regulation", item, imported, creating=True)
                await log_operation(session, operator, "upload", "regulation", item.id, item.title, "分享包导入")
                report["regulations_imported"] += 1
            await session.flush()
    except Exception as error:
        for key in uploaded_keys:
            storage.delete(key)
        if isinstance(error, (zipfile.BadZipFile, KeyError, TypeError, RecursionError, NotImplementedError)):
            raise ValueError("分享包损坏或结构不完整。") from error
        raise
    return report
