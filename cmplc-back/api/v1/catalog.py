import base64
import json
from urllib.parse import quote
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, model_validator
from sqlalchemy.exc import DataError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.security import get_current_user, is_editor, require_editor
from models.entities import AnnualReviewRecord, Certificate, CertificateType, Regulation
from services.exports import certificate_bundle, ledger_csv, relation_csv
from services.packages import build_selection_package, import_selection_package
from services.records import (
    RecordError,
    certificate_dict,
    delete_certificate,
    delete_regulation,
    delete_review,
    delete_type,
    get_certificate,
    list_certificates,
    list_links,
    list_pairings,
    list_regulations,
    list_reviews,
    list_types,
    number_check,
    number_conflicts,
    regulation_dict,
    replace_child_links,
    replace_parent_links,
    review_dict,
    save_certificate,
    save_regulation,
    save_review,
    save_type,
    set_tire_pairing,
    type_dict,
    update_order,
)
from services.storage import storage
from services.attachments import register_attachment, require_attachment
from services.package_limits import PackageLimitError
from core.config import settings
from services.classification import list_eac_categories
from services.platforms import create_platform, delete_platform, list_platforms

router = APIRouter()


def _fail(error: Exception) -> None:
    if isinstance(error, PackageLimitError):
        raise HTTPException(status_code=413, detail=str(error)) from error
    if isinstance(error, (RecordError, ValueError)):
        raise HTTPException(status_code=400, detail=str(error)) from error
    if isinstance(error, DataError):
        raise HTTPException(status_code=400, detail="数据超出字段长度限制，请缩短内容后重试。") from error
    if isinstance(error, IntegrityError):
        raise HTTPException(status_code=400, detail="数据约束冲突，请检查编号、关联或年审日期是否重复。") from error
    raise error


def _download(filename: str, content: bytes, media_type: str, report: dict | None = None) -> Response:
    headers = {
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}",
        "Access-Control-Expose-Headers": "Content-Disposition, X-Cmplc-Report",
    }
    if report is not None:
        headers["X-Cmplc-Report"] = base64.b64encode(json.dumps(report, ensure_ascii=False).encode()).decode()
    return Response(content=content, media_type=media_type, headers=headers)


class IdList(BaseModel):
    ids: list[int]


class PlaceholderComponentInput(BaseModel):
    number: str
    component_type: str | None = None


class ChildLinks(BaseModel):
    component_certificate_ids: list[int] | None = None
    placeholder_components: list[PlaceholderComponentInput] | None = None

    @model_validator(mode="after")
    def require_at_least_one_field(self):
        if self.component_certificate_ids is None and self.placeholder_components is None:
            raise ValueError("必须显式提供 component_certificate_ids 或 placeholder_components。")
        return self


class ParentLinks(BaseModel):
    whole_certificate_ids: list[int]


class TireBody(BaseModel):
    paired_tire_certificate_id: int | None = None


class SelectionBody(BaseModel):
    certificate_ids: list[int] = []
    regulation_ids: list[int] = []


class PlatformBody(BaseModel):
    name: str


@router.get("/me")
async def me(user: dict = Depends(get_current_user)):
    return {
        "user_id": user.get("user_id"),
        "username": user.get("username") or "",
        "name": user.get("name") or "",
        "department": user.get("department") or "",
        "can_edit": is_editor(user),
    }


@router.get("/certificate-types")
async def get_certificate_types(session: AsyncSession = Depends(get_db), _: dict = Depends(get_current_user)):
    return [type_dict(item) for item in await list_types(session)]


@router.get("/certificate-category-tags")
async def get_certificate_category_tags(
    kind: Literal["eac"],
    session: AsyncSession = Depends(get_db),
    _: dict = Depends(get_current_user),
):
    return await list_eac_categories(session)


@router.get("/platforms")
async def get_platforms(
    session: AsyncSession = Depends(get_db),
    _: dict = Depends(get_current_user),
):
    return await list_platforms(session)


@router.post("/platforms")
async def add_platform(
    body: PlatformBody,
    session: AsyncSession = Depends(get_db),
    _: dict = Depends(require_editor),
):
    try:
        return await create_platform(session, body.name)
    except (RecordError, ValueError, IntegrityError, DataError) as error:
        _fail(error)


@router.delete("/platforms/{platform_id}")
async def remove_platform(
    platform_id: int,
    session: AsyncSession = Depends(get_db),
    _: dict = Depends(require_editor),
):
    try:
        await delete_platform(session, platform_id)
    except (RecordError, ValueError, DataError) as error:
        _fail(error)


@router.post("/certificate-types")
async def add_certificate_type(payload: dict, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        item = await save_type(session, payload)
    except (RecordError, ValueError, IntegrityError, DataError) as error:
        _fail(error)
    return item.id


@router.put("/certificate-types/{type_id}")
async def update_certificate_type(type_id: int, payload: dict, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    item = await session.get(CertificateType, type_id)
    if item is None:
        raise HTTPException(status_code=404, detail="证书类型不存在。")
    try:
        await save_type(session, payload, item)
    except (RecordError, ValueError, IntegrityError, DataError) as error:
        _fail(error)


@router.delete("/certificate-types/{type_id}")
async def remove_certificate_type(type_id: int, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        await delete_type(session, type_id)
    except RecordError as error:
        _fail(error)


@router.get("/certificates/number-check")
async def check_number(
    number: str = "",
    exclude_id: int | None = None,
    session: AsyncSession = Depends(get_db),
    _: dict = Depends(get_current_user),
):
    return await number_check(session, number, exclude_id)


@router.get("/certificates/number-conflicts")
async def conflicts(session: AsyncSession = Depends(get_db), _: dict = Depends(get_current_user)):
    return await number_conflicts(session)


@router.get("/certificates")
async def get_certificates(session: AsyncSession = Depends(get_db), _: dict = Depends(get_current_user)):
    return [certificate_dict(item) for item in await list_certificates(session)]


@router.put("/certificates/order")
async def order_certificates(body: IdList, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    await update_order(session, Certificate, body.ids)


@router.post("/certificates")
async def add_certificate(payload: dict, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        item = await save_certificate(session, payload)
    except (RecordError, ValueError, IntegrityError, DataError) as error:
        _fail(error)
    return item.id


@router.put("/certificates/{certificate_id}")
async def update_certificate(certificate_id: int, payload: dict, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        item = await get_certificate(session, certificate_id)
        await save_certificate(session, payload, item)
    except (RecordError, ValueError, IntegrityError, DataError) as error:
        _fail(error)


@router.delete("/certificates/{certificate_id}")
async def remove_certificate(certificate_id: int, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        await delete_certificate(session, certificate_id)
    except (RecordError, ValueError, DataError) as error:
        _fail(error)


@router.put("/certificates/{certificate_id}/links")
async def update_links(certificate_id: int, body: ChildLinks, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        return await replace_child_links(
            session,
            certificate_id,
            body.component_certificate_ids or [],
            [item.model_dump() for item in (body.placeholder_components or [])],
        )
    except (RecordError, ValueError, IntegrityError, DataError) as error:
        _fail(error)


@router.put("/certificates/{certificate_id}/parent-links")
async def update_parent_links(certificate_id: int, body: ParentLinks, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        await replace_parent_links(session, certificate_id, body.whole_certificate_ids)
    except (RecordError, ValueError, DataError) as error:
        _fail(error)


@router.put("/certificates/{certificate_id}/tire-pairing")
async def update_pairing(certificate_id: int, body: TireBody, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        await set_tire_pairing(session, certificate_id, body.paired_tire_certificate_id)
    except (RecordError, ValueError, DataError) as error:
        _fail(error)


@router.get("/certificate-links")
async def get_links(session: AsyncSession = Depends(get_db), _: dict = Depends(get_current_user)):
    return [
        {"whole_certificate_id": item.whole_certificate_id, "component_certificate_id": item.component_certificate_id}
        for item in await list_links(session)
    ]


@router.get("/tire-pairings")
async def get_pairings(session: AsyncSession = Depends(get_db), _: dict = Depends(get_current_user)):
    return [
        {"tire_certificate_id": item.tire_certificate_id, "paired_tire_certificate_id": item.paired_tire_certificate_id}
        for item in await list_pairings(session)
    ]


@router.get("/regulations")
async def get_regulations(session: AsyncSession = Depends(get_db), _: dict = Depends(get_current_user)):
    return [regulation_dict(item) for item in await list_regulations(session)]


@router.put("/regulations/order")
async def order_regulations(body: IdList, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    await update_order(session, Regulation, body.ids)


@router.post("/regulations")
async def add_regulation(payload: dict, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        item = await save_regulation(session, payload)
    except (RecordError, ValueError, DataError) as error:
        _fail(error)
    return item.id


@router.put("/regulations/{regulation_id}")
async def update_regulation(regulation_id: int, payload: dict, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    item = await session.get(Regulation, regulation_id)
    if item is None:
        raise HTTPException(status_code=404, detail="法规不存在。")
    try:
        await save_regulation(session, payload, item)
    except (RecordError, ValueError, DataError) as error:
        _fail(error)


@router.delete("/regulations/{regulation_id}")
async def remove_regulation(regulation_id: int, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        await delete_regulation(session, regulation_id)
    except (RecordError, ValueError, DataError) as error:
        _fail(error)


@router.get("/annual-reviews")
async def get_reviews(session: AsyncSession = Depends(get_db), _: dict = Depends(get_current_user)):
    return [review_dict(item) for item in await list_reviews(session)]


@router.post("/annual-reviews")
async def add_review(payload: dict, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        item = await save_review(session, payload)
    except (RecordError, IntegrityError, DataError) as error:
        _fail(error)
    return item.id


@router.put("/annual-reviews/{review_id}")
async def update_review(review_id: int, payload: dict, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    item = await session.get(AnnualReviewRecord, review_id)
    if item is None:
        raise HTTPException(status_code=404, detail="年审记录不存在。")
    try:
        await save_review(session, payload, item)
    except (RecordError, IntegrityError, DataError) as error:
        _fail(error)


@router.delete("/annual-reviews/{review_id}")
async def remove_review(review_id: int, session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        await delete_review(session, review_id)
    except RecordError as error:
        _fail(error)


@router.post("/attachments")
async def upload_attachment(file: UploadFile = File(...), session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="附件为空。")
    key = storage.put(file.filename or "attachment", data, file.content_type or "application/octet-stream")
    await register_attachment(session, key)
    return {"file_path": key, "file_name": file.filename}


@router.get("/attachments/record")
async def download_record_attachment(
    kind: str,
    record_id: int,
    session: AsyncSession = Depends(get_db),
    _: dict = Depends(get_current_user),
):
    if kind == "certificate":
        item = await get_certificate(session, record_id)
    elif kind == "regulation":
        item = await session.get(Regulation, record_id)
        if item is None:
            raise HTTPException(status_code=404, detail="法规不存在。")
    else:
        raise HTTPException(status_code=400, detail="未知附件类型。")
    if not item.file_path:
        raise HTTPException(status_code=404, detail="没有附件。")
    try:
        await require_attachment(session, item.file_path)
        data = storage.get(item.file_path)
    except ValueError as error:
        _fail(error)
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="附件不存在。") from error
    return _download(item.file_name or "attachment", data, "application/octet-stream")


@router.get("/attachments/content")
async def download_attachment(
    file_path: str = Query(...),
    file_name: str | None = None,
    session: AsyncSession = Depends(get_db),
    _: dict = Depends(get_current_user),
):
    try:
        await require_attachment(session, file_path)
        data = storage.get(file_path)
    except ValueError as error:
        _fail(error)
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="附件不存在。") from error
    name = file_name or file_path.rsplit("/", 1)[-1]
    return _download(name, data, "application/octet-stream")


@router.post("/exports/selection")
async def export_selection(body: SelectionBody, session: AsyncSession = Depends(get_db), _: dict = Depends(get_current_user)):
    try:
        content, report = await build_selection_package(session, body.certificate_ids, body.regulation_ids)
    except ValueError as error:
        _fail(error)
    return _download(report["package_path"], content, "application/zip", report)


@router.post("/imports/selection")
async def import_selection(file: UploadFile = File(...), session: AsyncSession = Depends(get_db), _: dict = Depends(require_editor)):
    try:
        raw = bytearray()
        while True:
            chunk = await file.read(min(64 * 1024, settings.PACKAGE_MAX_UPLOAD_BYTES - len(raw) + 1))
            if not chunk:
                break
            raw.extend(chunk)
            if len(raw) > settings.PACKAGE_MAX_UPLOAD_BYTES:
                raise PackageLimitError("分享包压缩体积超过限制。")
        return await import_selection_package(session, bytes(raw))
    except (ValueError, RecordError, IntegrityError, DataError) as error:
        _fail(error)


@router.post("/exports/ledger")
async def export_ledger(body: IdList, session: AsyncSession = Depends(get_db), _: dict = Depends(get_current_user)):
    try:
        filename, content = await ledger_csv(session, body.ids)
    except ValueError as error:
        _fail(error)
    return _download(filename, content, "text/csv; charset=utf-8")


@router.get("/exports/relations/{certificate_id}")
async def export_relations(certificate_id: int, session: AsyncSession = Depends(get_db), _: dict = Depends(get_current_user)):
    try:
        filename, content = await relation_csv(session, certificate_id)
    except ValueError as error:
        _fail(error)
    return _download(filename, content, "text/csv; charset=utf-8")


@router.get("/exports/bundles/{certificate_id}")
async def export_bundle(
    certificate_id: int,
    mode: Literal["files", "list"] = "files",
    session: AsyncSession = Depends(get_db),
    _: dict = Depends(get_current_user),
):
    try:
        filename, content, report = await certificate_bundle(session, certificate_id, include_files=mode == "files")
    except ValueError as error:
        _fail(error)
    media_type = "application/zip" if mode == "files" else "text/csv; charset=utf-8"
    return _download(filename, content, media_type, report)
