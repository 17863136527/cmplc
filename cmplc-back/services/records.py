from datetime import datetime

from sqlalchemy import delete, event, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session, selectinload

from models.entities import AnnualReviewRecord, Certificate, CertificateLink, CertificateType, RecordAttachment, Regulation, TirePairing
from services.numbers import normalize_certificate_number, similarity_key
from services.storage import storage
from services.attachments import load_attachments, parse_attachments, require_attachment
from services.pairings import lock_pairings
from services.classification import (
    EAC_TYPE, WHOLE_CATEGORIES, classification_payload, is_coc_type, is_eac_type, is_whole_certificate, remember_eac_category,
)
from services.platforms import ensure_platforms_exist, normalize_platform_value, parse_platform_list
from services.rops import ROPS_COMPONENT_TYPE, normalize_rops_kind

# 内置类型的稳定标记：名称可改，kind 不可改
EMARK_KIND = "emark"
ROPS_KIND = "rops"
COC_KIND = "coc"
# 历史名称，仅用于导入归一化与错误提示
EMARK_TYPE = "欧盟emark认证"
ROPS_TYPE = "ROPS OECD认证"
COC_TYPE = "整机COC文件"
# 便携版/分享包里出现过的 e-mark 名称变体，导入时统一归一化，避免类型继续分裂
EMARK_NAME_VARIANTS = {"欧盟e-mark认证", "欧盟E-MARK认证", "E-mark认证", "E-MARK认证", "emark认证"}


def canonical_type_name(name: str) -> str:
    stripped = (name or "").strip()
    return EMARK_TYPE if stripped in EMARK_NAME_VARIANTS else stripped


def infer_type_kind(name: str, explicit_kind: str | None = None) -> str:
    if explicit_kind in {EMARK_KIND, ROPS_KIND, "eac", COC_KIND}:
        return explicit_kind
    if name in {EMARK_TYPE, *EMARK_NAME_VARIANTS}:
        return EMARK_KIND
    if name == ROPS_TYPE:
        return ROPS_KIND
    if name == EAC_TYPE:
        return "eac"
    if name == COC_TYPE:
        return COC_KIND
    return ""


def stamp(value: datetime | None) -> str | None:
    if value is None:
        return None
    return value.strftime("%Y-%m-%d %H:%M:%S")


def apply_creator(item, operator: dict | None) -> None:
    if operator is None:
        return
    item.created_by_name = (operator.get("name") or "")[:128] or None
    item.created_by_username = (operator.get("username") or "")[:128] or None


def type_dict(item: CertificateType) -> dict:
    return {
        "id": item.id,
        "name": item.name,
        "kind": item.kind or "",
        "default_validity_months": item.default_validity_months,
        "reminder_days": item.reminder_days,
        "annual_review_enabled": bool(item.annual_review_enabled),
        "annual_review_interval_months": item.annual_review_interval_months,
        "annual_review_reminder_days": item.annual_review_reminder_days,
    }


def _attachment_fields(files: list[RecordAttachment], *, legacy: bool = True) -> dict:
    fields = {"attachments": [
        {"id": row.id, "file_path": row.file_path, "file_name": row.file_name} for row in files
    ]}
    if legacy:
        fields["file_path"] = files[0].file_path if files else None
        fields["file_name"] = files[0].file_name if files else None
    return fields


def certificate_dict(item: Certificate, files: list[RecordAttachment]) -> dict:
    return {
        "id": item.id,
        "name": item.name,
        "number": item.number,
        "type_id": item.type_id,
        "type_name": item.certificate_type.name if item.certificate_type else None,
        "type_kind": item.certificate_type.kind if item.certificate_type else "",
        "category": item.category,
        "business_type": item.business_type,
        "certificate_role": item.certificate_role,
        "issue_date": item.issue_date,
        "expiry_date": item.expiry_date,
        "annual_review_policy": item.annual_review_policy or "inherit",
        "annual_review_anchor_date": item.annual_review_anchor_date,
        "annual_review_interval_months": item.annual_review_interval_months,
        "annual_review_reminder_days": item.annual_review_reminder_days,
        **_attachment_fields(files),
        "notes": item.notes,
        "platform": item.platform,
        "manufacturer": item.manufacturer,
        "component_type": item.component_type,
        "component_detail": item.component_detail,
        "model_type": item.model_type,
        "model_variant": item.model_variant,
        "rops_kind": item.rops_kind,
        "tire_code": item.tire_code,
        "tire_ply_rating": item.tire_ply_rating,
        "is_placeholder": bool(item.is_placeholder),
        "sort_order": item.sort_order,
        "created_at": stamp(item.created_at),
        "created_by_name": item.created_by_name,
        "created_by_username": item.created_by_username,
    }


def regulation_dict(item: Regulation, files: list[RecordAttachment]) -> dict:
    return {
        "id": item.id,
        "title": item.title,
        "region": item.region,
        "category": item.category,
        **_attachment_fields(files),
        "description": item.description,
        "sort_order": item.sort_order,
        "created_at": stamp(item.created_at),
        "created_by_name": item.created_by_name,
        "created_by_username": item.created_by_username,
    }


def review_dict(item: AnnualReviewRecord, files: list[RecordAttachment]) -> dict:
    return {
        "id": item.id,
        "certificate_id": item.certificate_id,
        "scheduled_due_date": item.scheduled_due_date,
        "completed_date": item.completed_date,
        **_attachment_fields(files, legacy=False),
        "notes": item.notes,
        "created_at": stamp(item.created_at),
    }


def has_text(value: str | None) -> bool:
    return bool(value and value.strip())


class RecordError(Exception):
    pass


async def placeholder_type(session: AsyncSession, whole: Certificate) -> CertificateType:
    if not is_coc_type(whole.certificate_type):
        return whole.certificate_type
    candidates = await session.scalars(select(CertificateType).order_by(
        (CertificateType.kind == EMARK_KIND).desc(), CertificateType.id,
    ))
    for candidate in candidates:
        if not is_coc_type(candidate):
            return candidate
    raise RecordError("缺少可用于占位证书的非COC证书类型。")


def placeholder_certificate_name(number: str, component_type: str | None = None) -> str:
    clean_type = (component_type or "").strip()
    prefix = f"{clean_type}（" if clean_type else "待补充证书（"
    suffix = "）"
    max_number_len = max(1, 255 - len(prefix) - len(suffix))
    trimmed_number = number[:max_number_len]
    return f"{prefix}{trimmed_number}{suffix}"[:255]


def validate_certificate(
    payload: dict,
    certificate_type: CertificateType,
    creating: bool,
    *,
    completing_placeholder: bool = False,
) -> None:
    if not has_text(payload.get("name")) or not has_text(payload.get("number")):
        raise RecordError("证书名称和编号均为必填项。")
    if not creating and not completing_placeholder:
        return
    category = payload.get("category") or ""
    kind = certificate_type.kind or ""
    if kind == ROPS_KIND and not has_text(payload.get("rops_kind")):
        raise RecordError("新建ROPS OECD认证证书时，ROPS种类为必填项。")
    if kind == EMARK_KIND and category in WHOLE_CATEGORIES:
        if not has_text(payload.get("model_type")) or not has_text(payload.get("model_variant")):
            raise RecordError("录入欧盟emark整机证书时，型式(type)和变型(variant)为必填项。")
    if kind == EMARK_KIND and category == "零部件证书":
        if completing_placeholder and not has_text(payload.get("component_type")):
            raise RecordError("补全欧盟emark零部件证书时，零部件类型为必填项。")
        if payload.get("component_type") == "轮胎":
            if not has_text(payload.get("tire_code")):
                raise RecordError("新建欧盟emark轮胎证书时，轮胎代号为必填项。")
        if (
            payload.get("component_type") in {"翻车保护结构(ROPS)", "玻璃"}
            and not has_text(payload.get("component_detail"))
        ):
            raise RecordError("新建欧盟emark ROPS或玻璃证书时，细分类型为必填项。")
        if (
            completing_placeholder
            and payload.get("component_type") in {"灯具", "机械联结装置"}
            and not has_text(payload.get("component_detail"))
        ):
            raise RecordError("补全欧盟emark灯具或机械联结装置证书时，细分类型为必填项。")


def apply_certificate(item: Certificate, payload: dict) -> None:
    item.name = payload["name"].strip()
    item.number = payload["number"].strip()
    item.normalized_number = normalize_certificate_number(item.number)
    if not item.normalized_number:
        raise RecordError("证书编号无效。")
    item.type_id = payload["type_id"]
    item.category = (payload.get("category") or "").strip()
    if "business_type" in payload:
        item.business_type = payload["business_type"]
    if "certificate_role" in payload:
        item.certificate_role = payload["certificate_role"]
    item.issue_date = payload.get("issue_date")
    item.expiry_date = payload.get("expiry_date")
    item.annual_review_policy = payload.get("annual_review_policy") or "inherit"
    item.annual_review_anchor_date = payload.get("annual_review_anchor_date")
    item.annual_review_interval_months = payload.get("annual_review_interval_months")
    item.annual_review_reminder_days = payload.get("annual_review_reminder_days")
    item.notes = payload.get("notes")
    item.platform = normalize_platform_value(payload.get("platform"))
    item.manufacturer = payload.get("manufacturer")
    item.component_type = payload.get("component_type")
    raw_component_detail = payload.get("component_detail")
    item.component_detail = (
        normalize_rops_kind(raw_component_detail)
        if item.component_type == ROPS_COMPONENT_TYPE
        else raw_component_detail
    )
    item.model_type = payload.get("model_type")
    item.model_variant = payload.get("model_variant")
    item.rops_kind = normalize_rops_kind(payload.get("rops_kind"))
    item.tire_code = payload.get("tire_code")
    item.tire_ply_rating = payload.get("tire_ply_rating") or None
    if "is_placeholder" in payload:
        item.is_placeholder = bool(payload["is_placeholder"])
    if payload.get("sort_order") is not None:
        item.sort_order = payload["sort_order"]


async def file_still_used(session: AsyncSession, key: str | None) -> bool:
    if not key:
        return False
    used = (
        select(RecordAttachment.id).where(RecordAttachment.file_path == key).exists()
        | select(Certificate.id).where(Certificate.file_path == key).exists()
        | select(Regulation.id).where(Regulation.file_path == key).exists()
    )
    return bool(await session.scalar(select(used)))


@event.listens_for(Session, "after_commit")
def _delete_released_files(session: Session) -> None:
    if not session.in_nested_transaction():
        for key in session.info.pop("released_files", ()):
            storage.delete(key)


@event.listens_for(Session, "after_rollback")
def _discard_released_files(session: Session) -> None:
    if not session.in_nested_transaction():
        session.info.pop("released_files", None)


async def release_file(session: AsyncSession, key: str) -> None:
    # A later failure in the same batch must leave the original files intact.
    await require_attachment(session, key)
    session.info.setdefault("released_files", set()).add(key)


async def _release_unused(session: AsyncSession, keys: set[str]) -> None:
    for key in keys:
        if not await file_still_used(session, key):
            await release_file(session, key)


async def sync_attachments(
    session: AsyncSession, kind: str, item: Certificate | Regulation | AnnualReviewRecord,
    files: list[tuple[str, str]] | None, *, creating: bool = False,
) -> None:
    if files is None:
        return
    for path, name in files:
        try:
            await require_attachment(session, path)
        except ValueError as error:
            raise ValueError(f"附件 {name}：{error}") from error
    rows = [] if creating else (await load_attachments(session, kind, [item]))[item.id]
    by_path = {row.file_path: row for row in rows}
    old_keys = set(by_path)
    if isinstance(item, (Certificate, Regulation)):
        if item.file_path:
            old_keys.add(item.file_path)
        item.file_path, item.file_name = files[0] if files else (None, None)
    # Keep attachment IDs stable across renames and reordering.
    for order, (path, name) in enumerate(files):
        row = by_path.pop(path, None) or RecordAttachment(entity_type=kind, entity_id=item.id, file_path=path)
        row.file_name = name
        row.sort_order = order
        session.add(row)
        session.info.get("released_files", set()).discard(path)
    for row in by_path.values():
        if row.id is not None:
            await session.delete(row)
    await session.flush()
    await _release_unused(session, old_keys.difference(path for path, _ in files))


async def _delete_record(session: AsyncSession, kind: str, item: Certificate | Regulation | AnnualReviewRecord) -> None:
    owned = (RecordAttachment.entity_type == kind) & (RecordAttachment.entity_id == item.id)
    if isinstance(item, Certificate):
        review_ids = select(AnnualReviewRecord.id).where(AnnualReviewRecord.certificate_id == item.id)
        owned |= (RecordAttachment.entity_type == "annual_review") & RecordAttachment.entity_id.in_(review_ids)
    keys = set(await session.scalars(select(RecordAttachment.file_path).where(owned)))
    if isinstance(item, (Certificate, Regulation)) and item.file_path:
        keys.add(item.file_path)
    await session.execute(delete(RecordAttachment).where(owned))
    await session.delete(item)
    await session.flush()
    await _release_unused(session, keys)


async def list_types(session: AsyncSession) -> list[CertificateType]:
    result = await session.scalars(select(CertificateType).order_by(CertificateType.id))
    return list(result)


async def get_type(session: AsyncSession, type_id: int) -> CertificateType:
    item = await session.get(CertificateType, type_id)
    if item is None:
        raise RecordError("证书类型不存在，请重新选择证书类型。")
    return item


async def list_certificates(session: AsyncSession) -> list[Certificate]:
    result = await session.scalars(
        select(Certificate).options(selectinload(Certificate.certificate_type)).order_by(Certificate.sort_order, Certificate.id)
    )
    return list(result)


async def get_certificate(session: AsyncSession, certificate_id: int) -> Certificate:
    item = await session.scalar(
        select(Certificate).options(selectinload(Certificate.certificate_type)).where(Certificate.id == certificate_id)
    )
    if item is None:
        raise RecordError("证书不存在。")
    return item


async def list_regulations(session: AsyncSession) -> list[Regulation]:
    result = await session.scalars(select(Regulation).order_by(Regulation.sort_order, Regulation.id))
    return list(result)


async def list_links(session: AsyncSession) -> list[CertificateLink]:
    result = await session.scalars(select(CertificateLink))
    return list(result)


async def list_pairings(session: AsyncSession) -> list[TirePairing]:
    result = await session.scalars(select(TirePairing))
    return list(result)


async def list_reviews(session: AsyncSession) -> list[AnnualReviewRecord]:
    result = await session.scalars(select(AnnualReviewRecord).order_by(AnnualReviewRecord.id))
    return list(result)


async def number_check(session: AsyncSession, number: str, exclude_id: int | None) -> dict:
    normalized = normalize_certificate_number(number)
    similar = similarity_key(number)
    certificates = await list_certificates(session)
    by_id = {item.id: item for item in certificates}
    links = await list_links(session)
    parents_by_component: dict[int, list[Certificate]] = {}
    for link in links:
        whole = by_id.get(link.whole_certificate_id)
        if whole is not None:
            parents_by_component.setdefault(link.component_certificate_id, []).append(whole)
    exact = []
    similar_candidates = []
    for item in certificates:
        if exclude_id is not None and item.id == exclude_id:
            continue
        parents = parents_by_component.get(item.id, [])
        candidate = {
            "id": item.id,
            "name": item.name,
            "number": item.number,
            "certificate_type": item.certificate_type.name if item.certificate_type else "",
            "is_placeholder": bool(item.is_placeholder),
            "parent_whole_ids": [parent.id for parent in parents],
            "parent_whole_names": [parent.name for parent in parents],
        }
        if item.normalized_number == normalized and normalized:
            exact.append(candidate)
        elif similar and similarity_key(item.number) == similar and item.normalized_number != normalized:
            similar_candidates.append(candidate)
    return {"exact_matches": exact, "similar_candidates": similar_candidates}


async def number_conflicts(session: AsyncSession) -> list[dict]:
    certificates = await list_certificates(session)
    groups: dict[str, list] = {}
    for item in certificates:
        if not item.normalized_number:
            continue
        groups.setdefault(item.normalized_number, []).append(
            {
                "id": item.id,
                "name": item.name,
                "number": item.number,
                "certificate_type": item.certificate_type.name if item.certificate_type else "",
            }
        )
    return [
        {"normalized_number": key, "certificates": value}
        for key, value in groups.items()
        if len(value) > 1
    ]


async def save_type(session: AsyncSession, payload: dict, item: CertificateType | None = None) -> CertificateType:
    name = (payload.get("name") or "").strip()
    if not name:
        raise RecordError("请填写证书类型名称")
    existing = await session.scalar(select(CertificateType).where(CertificateType.name == name))
    if existing is not None and (item is None or existing.id != item.id):
        raise RecordError("证书类型名称已存在。")
    target = item or CertificateType()
    target.name = name
    if "kind" in payload and payload["kind"] not in {"", EMARK_KIND, ROPS_KIND, "eac", COC_KIND}:
        raise RecordError("证书类型标记无效。")
    if payload.get("kind"):
        # 前端不传 kind 时保留原标记，避免改名后丢失 e-mark/ROPS 识别
        target.kind = payload["kind"]
    elif item is None:
        target.kind = infer_type_kind(name)
    target.default_validity_months = payload.get("default_validity_months")
    target.reminder_days = payload.get("reminder_days") if payload.get("reminder_days") is not None else 90
    target.annual_review_enabled = bool(payload.get("annual_review_enabled"))
    target.annual_review_interval_months = payload.get("annual_review_interval_months") or 12
    target.annual_review_reminder_days = payload.get("annual_review_reminder_days") if payload.get("annual_review_reminder_days") is not None else 90
    session.add(target)
    await session.flush()
    return target


async def delete_type(session: AsyncSession, type_id: int) -> None:
    used = await session.scalar(select(func.count()).select_from(Certificate).where(Certificate.type_id == type_id))
    if used:
        raise RecordError("仍有证书使用该类型，不能删除。")
    item = await get_type(session, type_id)
    await session.delete(item)


async def save_certificate(session: AsyncSession, payload: dict, item: Certificate | None = None, *, operator: dict | None = None) -> Certificate:
    certificate_type = await get_type(session, int(payload["type_id"]))
    completing_placeholder = bool(item is not None and item.is_placeholder and not payload.get("is_placeholder"))
    payload = classification_payload(
        payload,
        certificate_type,
        creating=(item is None or completing_placeholder),
        existing=item,
    )
    if completing_placeholder:
        payload["is_placeholder"] = False
    elif item is None and "is_placeholder" not in payload:
        payload["is_placeholder"] = False
    validate_certificate(payload, certificate_type, item is None, completing_placeholder=completing_placeholder)
    files = parse_attachments(payload)
    previous_whole = is_whole_certificate(item) if item else None
    target = item or Certificate()
    if item is None:
        apply_creator(target, operator)
    apply_certificate(target, payload)
    target.certificate_type = certificate_type
    duplicate = await session.scalar(select(Certificate).where(Certificate.normalized_number == target.normalized_number))
    if duplicate is not None and (item is None or duplicate.id != item.id):
        raise RecordError(f"证书编号已存在：{duplicate.number}")
    session.add(target)
    await session.flush()
    await remember_eac_category(session, target, certificate_type)
    await ensure_platforms_exist(session, parse_platform_list(target.platform))
    if previous_whole is not None and previous_whole != is_whole_certificate(target):
        invalid_direction = CertificateLink.component_certificate_id if is_whole_certificate(target) else CertificateLink.whole_certificate_id
        await session.execute(delete(CertificateLink).where(invalid_direction == target.id))
    await sync_attachments(session, "certificate", target, files, creating=item is None)
    return target


async def delete_certificate(session: AsyncSession, certificate_id: int) -> None:
    item = await get_certificate(session, certificate_id)
    await _delete_record(session, "certificate", item)


async def save_regulation(session: AsyncSession, payload: dict, item: Regulation | None = None, *, operator: dict | None = None) -> Regulation:
    title = (payload.get("title") or "").strip()
    if not title:
        raise RecordError("请填写法规标题")
    files = parse_attachments(payload)
    target = item or Regulation()
    if item is None:
        apply_creator(target, operator)
    target.title = title
    target.region = payload["region"]
    target.category = payload["category"]
    target.description = payload.get("description")
    if payload.get("sort_order") is not None:
        target.sort_order = payload["sort_order"]
    session.add(target)
    await session.flush()
    await sync_attachments(session, "regulation", target, files, creating=item is None)
    return target


async def delete_regulation(session: AsyncSession, regulation_id: int) -> None:
    item = await session.get(Regulation, regulation_id)
    if item is None:
        raise RecordError("法规不存在。")
    await _delete_record(session, "regulation", item)


def validate_link_categories(whole: Certificate, component: Certificate) -> None:
    if whole.id == component.id or not is_whole_certificate(whole) or is_whole_certificate(component):
        raise RecordError("关联必须从整机/整车证书指向非整机/整车证书。")


async def replace_child_links(
    session: AsyncSession,
    whole_id: int,
    component_ids: list[int],
    placeholder_components: list[dict] | None = None,
    operator: dict | None = None,
) -> dict:
    whole = await get_certificate(session, whole_id)
    if not is_whole_certificate(whole):
        raise RecordError("只有整机/整车证书可以设置下属证书。")
    final_ids: list[int] = list(dict.fromkeys(component_ids))
    created_placeholders: list[dict] = []
    linked_existing: list[dict] = []
    pending_items = [item for item in (placeholder_components or []) if has_text(item.get("number"))]
    if pending_items:
        resolved_type = await placeholder_type(session, whole)
        seen_normalized: set[str] = set()
        for entry in pending_items:
            raw_number = str(entry.get("number") or "").strip()
            if len(raw_number) > 255:
                raise RecordError("证书编号长度不能超过 255 个字符。")
            normalized = normalize_certificate_number(raw_number)
            if not normalized or normalized in seen_normalized:
                continue
            seen_normalized.add(normalized)
            existing = await session.scalar(
                select(Certificate)
                .options(selectinload(Certificate.certificate_type))
                .where(Certificate.normalized_number == normalized)
            )
            if existing is not None:
                validate_link_categories(whole, existing)
                if existing.id not in final_ids:
                    final_ids.append(existing.id)
                linked_existing.append({"id": existing.id, "number": existing.number, "name": existing.name})
                continue
            component_type = (str(entry.get("component_type") or "").strip()) or None
            if component_type and len(component_type) > 128:
                raise RecordError("零部件类型长度不能超过 128 个字符。")
            placeholder = Certificate(
                name=placeholder_certificate_name(raw_number, component_type),
                number=raw_number,
                normalized_number=normalized,
                type_id=resolved_type.id,
                category="零部件证书",
                certificate_role="component" if is_eac_type(resolved_type) else None,
                business_type=whole.business_type,
                platform=whole.platform,
                component_type=component_type,
                issue_date=None,
                expiry_date=None,
                annual_review_policy="inherit",
                is_placeholder=True,
                sort_order=0,
            )
            apply_creator(placeholder, operator)
            try:
                async with session.begin_nested():
                    session.add(placeholder)
                    placeholder.certificate_type = resolved_type
                    await session.flush()
            except IntegrityError:
                winner = await session.scalar(
                    select(Certificate)
                    .options(selectinload(Certificate.certificate_type))
                    .where(Certificate.normalized_number == normalized)
                )
                if winner is None:
                    raise
                validate_link_categories(whole, winner)
                if winner.id not in final_ids:
                    final_ids.append(winner.id)
                linked_existing.append({"id": winner.id, "number": winner.number, "name": winner.name})
                continue
            final_ids.append(placeholder.id)
            created_placeholders.append({"id": placeholder.id, "number": placeholder.number, "name": placeholder.name})

    await session.execute(delete(CertificateLink).where(CertificateLink.whole_certificate_id == whole_id))
    for component_id in dict.fromkeys(final_ids):
        if component_id == whole_id:
            raise RecordError("证书不能关联自己。")
        validate_link_categories(whole, await get_certificate(session, component_id))
        session.add(CertificateLink(whole_certificate_id=whole_id, component_certificate_id=component_id))
    await session.flush()
    return {"created_placeholders": created_placeholders, "linked_existing": linked_existing}


async def replace_parent_links(session: AsyncSession, component_id: int, whole_ids: list[int]) -> None:
    component = await get_certificate(session, component_id)
    if is_whole_certificate(component):
        raise RecordError("整机/整车证书不能设置上级整机。")
    await session.execute(delete(CertificateLink).where(CertificateLink.component_certificate_id == component_id))
    for whole_id in dict.fromkeys(whole_ids):
        if whole_id == component_id:
            raise RecordError("证书不能关联自己。")
        validate_link_categories(await get_certificate(session, whole_id), component)
        session.add(CertificateLink(whole_certificate_id=whole_id, component_certificate_id=component_id))
    await session.flush()


async def set_tire_pairing(session: AsyncSession, tire_id: int, paired_id: int | None) -> None:
    await lock_pairings(session)
    await get_certificate(session, tire_id)
    if paired_id is not None:
        if paired_id == tire_id:
            raise RecordError("轮胎不能与自己配对。")
        await get_certificate(session, paired_id)
    await session.execute(
        delete(TirePairing).where(
            (TirePairing.tire_certificate_id.in_([tire_id, paired_id] if paired_id else [tire_id]))
            | (TirePairing.paired_tire_certificate_id.in_([tire_id, paired_id] if paired_id else [tire_id]))
        )
    )
    if paired_id is not None:
        session.add(TirePairing(tire_certificate_id=tire_id, paired_tire_certificate_id=paired_id))
    await session.flush()


async def save_review(session: AsyncSession, payload: dict, item: AnnualReviewRecord | None = None) -> AnnualReviewRecord:
    await get_certificate(session, int(payload["certificate_id"]))
    files = parse_attachments(payload, legacy=False)
    target = item or AnnualReviewRecord()
    target.certificate_id = int(payload["certificate_id"])
    target.scheduled_due_date = payload["scheduled_due_date"]
    target.completed_date = payload["completed_date"]
    target.notes = payload.get("notes")
    duplicate = await session.scalar(
        select(AnnualReviewRecord).where(
            AnnualReviewRecord.certificate_id == target.certificate_id,
            AnnualReviewRecord.scheduled_due_date == target.scheduled_due_date,
        )
    )
    if duplicate is not None and (item is None or duplicate.id != item.id):
        raise RecordError("该应审日期已有年审记录。")
    session.add(target)
    await session.flush()
    await sync_attachments(session, "annual_review", target, files, creating=item is None)
    return target


async def delete_review(session: AsyncSession, review_id: int) -> None:
    item = await session.get(AnnualReviewRecord, review_id)
    if item is None:
        raise RecordError("年审记录不存在。")
    await _delete_record(session, "annual_review", item)


async def update_order(session: AsyncSession, model, ids: list[int]) -> None:
    for index, item_id in enumerate(ids):
        item = await session.get(model, item_id)
        if item is None:
            continue
        item.sort_order = index
    await session.flush()
