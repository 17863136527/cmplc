import { useEffect, useRef, useState, type Dispatch, type DragEvent, type FormEvent, type SetStateAction } from "react";
import type { Certificate, CertificateType, PlatformItem, PlatformType } from "../types";
import type { CertificateFormState } from "../domain/certificateForm";
import { isCocCertificateType, isEacCertificateType, isEmarkCertificateType, isRopsCertificateType, isWholeCertificate, isWholeCertificateCategory } from "../domain/certificates";
import { BUSINESS_TYPES, EMARK_COMPONENT_DETAIL_OPTIONS, EMARK_COMPONENT_TYPES } from "../constants";
import type { BusinessType, CertificateRole } from "../types";
import { EacCategoryInput } from "./EacCategoryInput";
import { useDraggableDialog } from "../hooks/useDraggableDialog";
import { Icons } from "../icons";
import { CertificateRelationPicker } from "./CertificateRelationPicker";
import { EmarkNumberLinkInput } from "./EmarkNumberLinkInput";
import { AttachmentUploadPanel } from "./AttachmentUploadPanel";
import { hasBlockingAttachments } from "../utils/attachments";
import { normalizeDateYear, normalizePastedDate } from "../utils/date";
import { canonicalPlatformName, mergePlatformOptions, parsePlatformList, serializePlatformList } from "../utils/platforms";

const PLATFORM_TYPE_FILTERS: readonly (PlatformType | "")[] = ["", "拖拉机", "收获机", "零部件"];

type CertificateFormModalProps = {
  saving?: boolean;
  editingCertificate: Certificate | null;
  form: CertificateFormState;
  certificateTypes: CertificateType[];
  eacCategoryTags?: string[];
  categories: readonly string[];
  platforms: readonly string[];
  platformItems?: readonly PlatformItem[];
  ropsKinds: readonly string[];
  subordinateOptions: Certificate[];
  wholeOptions: Certificate[];
  allCertificates?: Certificate[];
  pairableTireOptions: Certificate[];
  isDragging?: boolean;
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
  onFormChange: Dispatch<SetStateAction<CertificateFormState>>;
  onTypeChange: (typeId: string) => void;
  onSelectFile?: () => void;
  onDragOver?: (event: DragEvent) => void;
  onDragLeave?: () => void;
  onDrop?: (event: DragEvent) => void;
  onAddFiles?: (files: File[]) => void;
  onRetryFile?: (uid: string) => void;
  onRemoveFile?: (uid: string) => void;
  onPreviewFile?: (filePath: string, fileName: string) => void;
};

export function CertificateFormModal({
  saving = false,
  editingCertificate,
  form,
  certificateTypes,
  eacCategoryTags = [],
  categories,
  platforms,
  platformItems = [],
  ropsKinds,
  subordinateOptions,
  wholeOptions,
  allCertificates,
  pairableTireOptions,
  onSubmit,
  onClose,
  onFormChange,
  onTypeChange,
  onAddFiles,
  onRetryFile,
  onRemoveFile,
  onPreviewFile,
}: CertificateFormModalProps) {
  const { dialogProps, handleProps } = useDraggableDialog();
  const [isPlatformPickerOpen, setIsPlatformPickerOpen] = useState(false);
  const [platformTypeFilter, setPlatformTypeFilter] = useState<PlatformType | "">("");
  const platformPickerRef = useRef<HTMLDivElement | null>(null);
  const selectedType = certificateTypes.find((item) => item.id === Number(form.type_id));
  const isEmark = isEmarkCertificateType(selectedType);
  const isRops = isRopsCertificateType(selectedType);
  const isEac = isEacCertificateType(selectedType);
  const isCoc = isCocCertificateType(selectedType);
  const isWhole = isWholeCertificate(form, selectedType);
  const isCreating = !editingCertificate;
  const isCompletingPlaceholder = Boolean(editingCertificate?.is_placeholder);
  const requireMandatory = isCreating || isCompletingPlaceholder;
  const isEmarkWhole = isEmark && form.category === "整机证书";
  const dialogTitle = isCompletingPlaceholder ? "补全占位证书信息" : editingCertificate ? "编辑证书信息" : "录入新证书";
  const allCertificatesForMatching = allCertificates ?? [...subordinateOptions, ...wholeOptions];
  const isEmarkTire = isEmark && form.category === "零部件证书" && form.component_type === "轮胎";
  const isEmarkRopsComponent = isEmark && form.category === "零部件证书" && form.component_type === "翻车保护结构(ROPS)";
  const isEmarkGlass = isEmark && form.category === "零部件证书" && form.component_type === "玻璃";
  const selectedPlatforms = parsePlatformList(form.platform, platforms);
  const availablePlatforms = mergePlatformOptions(platforms, selectedPlatforms);
  const platformTypeByName = new Map<string, PlatformType>();
  for (const item of platformItems) {
    platformTypeByName.set(canonicalPlatformName(item.name).toLowerCase(), item.platform_type);
  }
  const hasPlatformTypes = platformTypeByName.size > 0;
  const getPlatformType = (name: string) => platformTypeByName.get(canonicalPlatformName(name).toLowerCase()) ?? "";
  const platformGroups = (["拖拉机", "收获机", "零部件"] as const)
    .map((type) => ({ type: type as PlatformType | "", items: availablePlatforms.filter((platform) => getPlatformType(platform) === type) }))
    .filter((group) => group.items.length > 0);
  const untypedPlatforms = availablePlatforms.filter((platform) => !getPlatformType(platform));
  const visiblePlatformGroups = platformTypeFilter
    ? platformGroups.filter((group) => group.type === platformTypeFilter)
    : [...platformGroups, ...(untypedPlatforms.length > 0 ? [{ type: "" as PlatformType | "", items: untypedPlatforms }] : [])];
  const availableRopsKinds = Array.from(new Set([...ropsKinds, ...(form.rops_kind ? [form.rops_kind] : [])]));
  const availableEmarkRopsKinds = Array.from(new Set([...ropsKinds, ...(isEmarkRopsComponent && form.component_detail ? [form.component_detail] : [])]));
  // 非 emark 类型下，历史数据可能仍是“整机证书/零部件证书”，把当前值补进选项避免下拉显示空白
  const genericCategoryOptions = [...categories];
  if (!isEmark && form.category && !genericCategoryOptions.includes(form.category)) {
    genericCategoryOptions.push(form.category);
  }
  const categoryOptions = isEmark ? ["整机证书", "零部件证书"] : genericCategoryOptions;
  const platformSummary = selectedPlatforms.length === 0
    ? "未选择平台"
    : selectedPlatforms.length <= 2
      ? selectedPlatforms.join("、")
      : `${selectedPlatforms.slice(0, 2).join("、")} 等 ${selectedPlatforms.length} 项`;

  useEffect(() => {
    if (!isPlatformPickerOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && platformPickerRef.current?.contains(event.target)) return;
      if (event.target instanceof Element && event.target.closest(".dialog-drag-handle")) return;
      setIsPlatformPickerOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsPlatformPickerOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isPlatformPickerOpen]);

  const updateForm = (patch: Partial<CertificateFormState>) => {
    onFormChange((current) => ({ ...current, ...patch }));
  };

  return (
    <div className="modal-overlay">
      <div {...dialogProps} className="modal-content draggable-dialog" role="dialog" aria-modal="true" aria-label={dialogTitle}>
        <form onSubmit={onSubmit}>
          <div className="modal-header dialog-drag-handle" {...handleProps}>
            <h2>{dialogTitle}</h2>
            <button type="button" className="close-btn" onClick={onClose} disabled={saving} aria-label="关闭证书表单" title="关闭"><Icons.Close /></button>
          </div>
          <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, pointerEvents: saving ? "none" : undefined }}>
          <div className="modal-body">
            {isCompletingPlaceholder && editingCertificate && (
              <div className="placeholder-banner" role="note">
                <div className="placeholder-banner-copy">
                  <span className="placeholder-banner-icon"><Icons.Info /></span>
                  <div>
                    <strong>待补充占位证书（编号：{editingCertificate.number}）</strong>
                    <p>完善下方必填信息并保存后，将自动转为正式证书并保留全部既有整机关联。</p>
                  </div>
                </div>
              </div>
            )}
            <div className="form-group">
              <label htmlFor="certificate-business-type">业务类型 {requireMandatory && <span style={{ color: "var(--color-danger)" }}>*</span>}</label>
              <select id="certificate-business-type" className="form-control select-control" value={form.business_type} onChange={(event) => updateForm({ business_type: event.target.value as BusinessType | "" })} required={requireMandatory}>
                <option value="">{requireMandatory ? "-- 选择业务类型 --" : "未填写"}</option>
                {BUSINESS_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>证书名称 <span style={{ color: "var(--color-danger)" }}>*</span></label>
              <input type="text" className="form-control" placeholder={isCompletingPlaceholder ? `请输入正式证书名称（原占位：${editingCertificate?.name}）` : "例如: 某拖拉机俄罗斯CU证书"} value={form.name} onChange={(event) => updateForm({ name: event.target.value })} required />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>证书编号 <span style={{ color: "var(--color-danger)" }}>*</span></label>
                <input type="text" className="form-control" placeholder="例如: RU C-CN.AB01.B.12345" value={form.number} onChange={(event) => updateForm({ number: event.target.value })} required />
              </div>
              <div className="form-group">
                <label>证书类型 (选择模板计算期) <span style={{ color: "var(--color-danger)" }}>*</span></label>
                <select className="form-control select-control" value={form.type_id} onChange={(event) => onTypeChange(event.target.value)} required>
                  <option value="">-- 选择证书类型 --</option>
                  {certificateTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
                </select>
              </div>
            </div>

            <div className={isCoc ? undefined : "form-row"}>
              {!isCoc && (
                <div className="form-group">
                  <label htmlFor="certificate-category">整理分类 <span style={{ color: "var(--color-danger)" }}>*</span></label>
                  {isEac ? (
                    <EacCategoryInput
                      value={form.category}
                      tags={eacCategoryTags}
                      required={isCreating || Boolean(editingCertificate?.category?.trim())}
                      onChange={(category) => updateForm({ category })}
                    />
                  ) : <select
                    id="certificate-category"
                    className="form-control select-control"
                    value={isEmark && form.category !== "整机证书" && form.category !== "零部件证书" ? "零部件证书" : form.category}
                    onChange={(event) => {
                      const category = event.target.value;
                      onFormChange((current) => ({
                        ...current,
                        category,
                        ...(category !== "零部件证书" && category !== "零部件认证" ? {
                          component_type: "", component_detail: "", manufacturer: "", tire_code: "", tire_ply_rating: "", paired_tire_id: "",
                        } : {}),
                        ...(category !== "整机证书" ? { model_type: "", model_variant: "", pending_placeholders: [] } : {}),
                        ...(!isWholeCertificateCategory(category) ? { related_component_ids: [], pending_placeholders: [] } : { parent_whole_ids: [] }),
                      }));
                    }}
                    required
                  >
                    {isEmark
                      ? <><option value="整机证书">整机证书</option><option value="零部件证书">零部件证书</option></>
                      : categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>}
                </div>
              )}
              <div className="form-group">
                <label>平台分类 (按产品平台归类)</label>
                <div className="platform-select" ref={platformPickerRef}>
                  <button type="button" className={`platform-select-trigger ${isPlatformPickerOpen ? "open" : ""}`} onClick={() => setIsPlatformPickerOpen((open) => !open)}>
                    <span className={selectedPlatforms.length === 0 ? "platform-placeholder" : ""}>{platformSummary}</span>
                    {selectedPlatforms.length > 0 && <strong>{selectedPlatforms.length}</strong>}
                  </button>
                  {isPlatformPickerOpen && (
                    <div className="platform-select-menu">
                      <div className="platform-select-actions">
                        <span>可多选平台</span>
                        <button type="button" onClick={() => updateForm({ platform: "" })} disabled={selectedPlatforms.length === 0}>清空</button>
                      </div>
                      {hasPlatformTypes && (
                        <div className="platform-type-filter" role="group" aria-label="平台类型筛选">
                          {PLATFORM_TYPE_FILTERS.map((type) => (
                            <button
                              key={type || "all"}
                              type="button"
                              className={`platform-type-filter-option ${platformTypeFilter === type ? "is-active" : ""}`}
                              aria-pressed={platformTypeFilter === type}
                              onClick={() => setPlatformTypeFilter(type)}
                            >
                              {type || "全部"}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="platform-option-grid">
                        {visiblePlatformGroups.map((group) => (
                          <div key={group.type || "untyped"} className="platform-option-group">
                            {hasPlatformTypes && <span className="platform-option-group-label">{group.type || "未分类"}</span>}
                            {group.items.map((platform) => (
                              <label key={platform} className="platform-option">
                                <input
                                  type="checkbox"
                                  checked={selectedPlatforms.some((item) => item.toLowerCase() === platform.toLowerCase())}
                                  onChange={(event) => {
                                    const next = event.target.checked
                                      ? [...selectedPlatforms, platform]
                                      : selectedPlatforms.filter((item) => item.toLowerCase() !== platform.toLowerCase());
                                    updateForm({ platform: serializePlatformList(next, platforms) });
                                  }}
                                />
                                <span>{platform}</span>
                              </label>
                            ))}
                          </div>
                        ))}
                        {visiblePlatformGroups.length === 0 && (
                          <span className="platform-type-empty">该类型下暂无可选平台</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {isEac && (
              <div className="form-group">
                <label htmlFor="certificate-role">证书层级 <span style={{ color: "var(--color-danger)" }}>*</span></label>
                <select
                  id="certificate-role"
                  className="form-control select-control"
                  value={form.certificate_role}
                  onChange={(event) => {
                    const role = event.target.value as CertificateRole | "";
                    updateForm({
                      certificate_role: role,
                      ...(role === "whole" ? { parent_whole_ids: [] } : { related_component_ids: [] }),
                    });
                  }}
                  required
                >
                  <option value="">-- 选择证书层级 --</option>
                  <option value="whole">整机证书</option>
                  <option value="component">零部件证书</option>
                </select>
              </div>
            )}

            {isRops && (
              <div className="form-group">
                <label>ROPS种类 {requireMandatory && <span style={{ color: "var(--color-danger)" }}>*</span>}</label>
                <select className="form-control select-control" value={form.rops_kind} onChange={(event) => updateForm({ rops_kind: event.target.value })} required={requireMandatory}>
                  <option value="">-- 选择ROPS种类 --</option>
                  {availableRopsKinds.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </div>
            )}

            {isEmarkWhole && (
              <div className="form-row">
                <div className="form-group">
                  <label>型式(type) {requireMandatory && <span style={{ color: "var(--color-danger)" }}>*</span>}</label>
                  <input type="text" className="form-control" placeholder="例如: TP-1" value={form.model_type} onChange={(event) => updateForm({ model_type: event.target.value })} required={requireMandatory} />
                </div>
                <div className="form-group">
                  <label>变型(variant) {requireMandatory && <span style={{ color: "var(--color-danger)" }}>*</span>}</label>
                  <input type="text" className="form-control" placeholder="例如: TP-12543C" value={form.model_variant} onChange={(event) => updateForm({ model_variant: event.target.value })} required={requireMandatory} />
                </div>
              </div>
            )}

            {(form.category === "零部件证书" || form.category === "零部件认证") && (
              <div className="form-group">
                <label>厂家名称</label>
                <input type="text" className="form-control" placeholder="手动输入零部件厂家，例如: 某某座椅厂/轮胎厂" value={form.manufacturer} onChange={(event) => updateForm({ manufacturer: event.target.value })} />
              </div>
            )}

            {isEmark && form.category === "零部件证书" && (
              <div className="form-row">
                <div className="form-group">
                  <label>零部件类型 {requireMandatory && <span style={{ color: "var(--color-danger)" }}>*</span>}</label>
                  <select
                    className="form-control select-control"
                    value={form.component_type}
                    onChange={(event) => onFormChange((current) => ({
                      ...current,
                      component_type: event.target.value,
                      component_detail: "",
                      ...(event.target.value !== "轮胎" ? { tire_code: "", tire_ply_rating: "", paired_tire_id: "" } : {}),
                    }))}
                    required={requireMandatory}
                  >
                    <option value="">-- 选择零部件类型 --</option>
                    {EMARK_COMPONENT_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </div>

                {form.component_type === "机械联结装置" && (
                  <div className="form-group">
                    <label>联结类型 {requireMandatory && <span style={{ color: "var(--color-danger)" }}>*</span>}</label>
                    <select className="form-control select-control" value={form.component_detail} onChange={(event) => updateForm({ component_detail: event.target.value })} required={requireMandatory}>
                      <option value="">-- 选择联结类型 --</option>
                      {EMARK_COMPONENT_DETAIL_OPTIONS["机械联结装置"].map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </div>
                )}

                {isEmarkRopsComponent && (
                  <div className="form-group">
                    <label>ROPS种类 {requireMandatory && <span style={{ color: "var(--color-danger)" }}>*</span>}</label>
                    <select className="form-control select-control" value={form.component_detail} onChange={(event) => updateForm({ component_detail: event.target.value })} required={requireMandatory}>
                      <option value="">-- 选择ROPS种类 --</option>
                      {availableEmarkRopsKinds.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </div>
                )}

                {isEmarkGlass && (
                  <div className="form-group">
                    <label>玻璃类型 {requireMandatory && <span style={{ color: "var(--color-danger)" }}>*</span>}</label>
                    <select className="form-control select-control" value={form.component_detail} onChange={(event) => updateForm({ component_detail: event.target.value })} required={requireMandatory}>
                      <option value="">-- 选择玻璃类型 --</option>
                      {EMARK_COMPONENT_DETAIL_OPTIONS["玻璃"].map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </div>
                )}

                {form.component_type === "灯具" && (
                  <div className="form-group">
                    <label>灯具细分功能 {requireMandatory && <span style={{ color: "var(--color-danger)" }}>*</span>}</label>
                    <select className="form-control select-control" value={form.component_detail} onChange={(event) => updateForm({ component_detail: event.target.value })} required={requireMandatory}>
                      <option value="">-- 选择灯具细分 --</option>
                      {EMARK_COMPONENT_DETAIL_OPTIONS["灯具"].map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </div>
                )}

                {isEmarkTire && (
                  <>
                    <div className="form-group">
                      <label>轮胎代号 {requireMandatory && <span style={{ color: "var(--color-danger)" }}>*</span>}</label>
                      <input type="text" className="form-control" placeholder="例如: 6.00-12" value={form.tire_code} onChange={(event) => updateForm({ tire_code: event.target.value })} required={requireMandatory} />
                    </div>
                    <div className="form-group">
                      <label>层级</label>
                      <input type="text" className="form-control" placeholder="例如: 8PR（可留空）" value={form.tire_ply_rating} onChange={(event) => updateForm({ tire_ply_rating: event.target.value })} />
                    </div>
                    <div className="form-group">
                      <label>配对轮胎</label>
                      <select className="form-control select-control" value={form.paired_tire_id} onChange={(event) => updateForm({ paired_tire_id: event.target.value })}>
                        <option value="">不设置配对</option>
                        {pairableTireOptions.map((item) => <option key={item.id} value={item.id}>{item.name} / {item.number}</option>)}
                      </select>
                    </div>
                  </>
                )}
              </div>
            )}

            {isWhole ? (
              <EmarkNumberLinkInput
                title={isEmarkWhole ? "关联零部件证书" : "关联下属证书"}
                allCertificates={allCertificatesForMatching}
                editingCertificateId={editingCertificate?.id}
                selectedIds={form.related_component_ids}
                pendingPlaceholders={form.pending_placeholders}
                platformItems={platformItems}
                platforms={platforms}
                componentPlatforms={platformItems.filter((item) => item.platform_type === "零部件").map((item) => item.name)}
                onApplyBatch={(nextSelectedIds, nextPending) => updateForm({
                  related_component_ids: nextSelectedIds,
                  pending_placeholders: nextPending,
                })}
                onUnlinkSelected={(certificateId) => onFormChange((current) => ({
                  ...current,
                  related_component_ids: current.related_component_ids.filter((id) => id !== certificateId),
                }))}
                onClearSelected={() => updateForm({ related_component_ids: [] })}
                onUpdatePlaceholderType={(key, componentType) => onFormChange((current) => ({
                  ...current,
                  pending_placeholders: current.pending_placeholders.map((item) => (
                    item.key === key ? { ...item, component_type: componentType } : item
                  )),
                }))}
                onRemovePlaceholder={(key) => onFormChange((current) => ({
                  ...current,
                  pending_placeholders: current.pending_placeholders.filter((item) => item.key !== key),
                }))}
                onBindSimilarExisting={(key, certificateId) => onFormChange((current) => ({
                  ...current,
                  related_component_ids: current.related_component_ids.includes(certificateId)
                    ? current.related_component_ids
                    : [...current.related_component_ids, certificateId],
                  pending_placeholders: current.pending_placeholders.filter((item) => item.key !== key),
                }))}
                onClearPlaceholders={() => updateForm({ pending_placeholders: [] })}
              />
            ) : (
              <CertificateRelationPicker
                key="parents"
                label="归属整机 / 整车证书"
                options={wholeOptions.filter((item) => item.id !== editingCertificate?.id)}
                selectedIds={form.parent_whole_ids}
                platforms={platforms}
                onChange={(ids) => onFormChange((current) => ({ ...current, parent_whole_ids: ids }))}
              />
            )}

            <div className="form-row">
              <div className="form-group">
                <label>发证日期</label>
                <input
                  type="date"
                  className="form-control"
                  value={form.issue_date}
                  max="9999-12-31"
                  onChange={(event) => updateForm({ issue_date: normalizeDateYear(event.target.value) })}
                  onPaste={(event) => {
                    const normalized = normalizePastedDate(event.clipboardData.getData("text"));
                    if (!normalized) return;
                    event.preventDefault();
                    updateForm({ issue_date: normalized });
                  }}
                />
              </div>
              <div className="form-group">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <label style={{ marginBottom: 0 }}>失效截止日期</label>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", cursor: "pointer" }}>
                    <input type="checkbox" checked={form.is_perpetual} onChange={(event) => updateForm({ is_perpetual: event.target.checked, expiry_date: event.target.checked ? "" : form.expiry_date })} />
                    <span>长期有效</span>
                  </label>
                </div>
                <input type="date" className="form-control" value={form.expiry_date} max="9999-12-31" onChange={(event) => updateForm({ expiry_date: normalizeDateYear(event.target.value) })} disabled={form.is_perpetual} required={!form.is_perpetual} />
              </div>
            </div>

            <div className="form-group annual-review-section">
              <div className="annual-review-heading">
                <label>年审要求</label>
                <span className={`annual-review-summary ${form.annual_review_policy === "disabled" ? "is-muted" : ""}`}>
                  {form.annual_review_policy === "custom"
                    ? "单证书自定义"
                    : form.annual_review_policy === "disabled"
                      ? "不参与年审提醒"
                      : selectedType?.annual_review_enabled
                        ? `每 ${selectedType.annual_review_interval_months} 个月 · 提前 ${selectedType.annual_review_reminder_days} 天`
                        : "类型未启用年审"}
                </span>
              </div>
              <div className="annual-review-policy-control" role="group" aria-label="年审策略">
                {([
                  ["inherit", "继承类型"],
                  ["custom", "自定义"],
                  ["disabled", "关闭"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`annual-review-policy-option ${form.annual_review_policy === value ? "is-active" : ""}`}
                    aria-pressed={form.annual_review_policy === value}
                    onClick={() => updateForm({ annual_review_policy: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {form.annual_review_policy === "custom" && (
                <div className="annual-review-fields">
                  <div className="form-group">
                    <label>基准日期</label>
                    <input
                      type="date"
                      className="form-control"
                      value={form.annual_review_anchor_date}
                      max="9999-12-31"
                      onChange={(event) => updateForm({ annual_review_anchor_date: normalizeDateYear(event.target.value) })}
                    />
                    <small className="form-hint">留空则使用发证日期</small>
                  </div>
                  <div className="form-group">
                    <label>周期（月）</label>
                    <input
                      type="number"
                      className="form-control"
                      value={form.annual_review_interval_months}
                      onChange={(event) => updateForm({ annual_review_interval_months: event.target.value })}
                      min="1"
                      max="120"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>提前提醒（天）</label>
                    <input
                      type="number"
                      className="form-control"
                      value={form.annual_review_reminder_days}
                      onChange={(event) => updateForm({ annual_review_reminder_days: event.target.value })}
                      min="0"
                      max="365"
                      required
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="form-group">
              <label>备注描述</label>
              <textarea className="form-control" rows={2} placeholder="证书相关的产品型号、COP年审要求等备注信息..." value={form.notes} onChange={(event) => updateForm({ notes: event.target.value })} />
            </div>

            <AttachmentUploadPanel
              label="证书扫描件附件"
              hint="点击或拖放添加文件（支持一次选择多个 PDF、图片等附件）"
              items={form.attachments ?? []}
              disabled={saving}
              onAddFiles={(files) => onAddFiles?.(files)}
              onRetryFile={(uid) => onRetryFile?.(uid)}
              onRemoveFile={(uid) => {
                if (onRemoveFile) onRemoveFile(uid);
                else {
                  onFormChange((current) => ({
                    ...current,
                    attachments: (current.attachments ?? []).filter((item) => item.uid !== uid),
                  }));
                }
              }}
              onPreviewFile={onPreviewFile}
            />
          </div>
          </fieldset>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>取消</button>
            <button type="submit" className="btn btn-primary" disabled={saving || hasBlockingAttachments(form.attachments ?? [])}>
              {saving ? "正在保存…" : isCompletingPlaceholder ? "保存并转为正式证书" : "保存证书"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
