import { useState } from "react";
import type { Certificate } from "../types";
import { certificateHasPlatform, parsePlatformList } from "../utils/platforms";
import { searchTextMatches } from "../utils/search";

type Props = {
  label: string;
  options: Certificate[];
  selectedIds: number[];
  platforms: readonly string[];
  onChange: (ids: number[]) => void;
};

export function CertificateRelationPicker({ label, options, selectedIds, platforms, onChange }: Props) {
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState("");
  const availablePlatforms = Array.from(new Set([...platforms, ...options.flatMap((item) => parsePlatformList(item.platform))]));
  const visibleOptions = options.filter((item) => selectedIds.includes(item.id!) || (
    (!query.trim() || searchTextMatches(item.name, query) || searchTextMatches(item.number, query))
    && (!platform || certificateHasPlatform(item.platform, platform))
  ));

  return (
    <div className="form-group">
      <label>{label}（已选 {selectedIds.length}）</label>
      <div className="relation-filters">
        <input className="form-control" aria-label={`${label}搜索`} placeholder="搜索名称或编号" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select className="form-control select-control" aria-label={`${label}平台`} value={platform} onChange={(event) => setPlatform(event.target.value)}>
          <option value="">全部平台</option>
          {availablePlatforms.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </div>
      <div className="relation-picker">
        {visibleOptions.length === 0 ? <span className="relation-empty">暂无符合条件的证书。</span> : visibleOptions.map((item) => {
          const isSelected = selectedIds.includes(item.id!);
          return (
            <label key={item.id} className={`relation-option ${isSelected ? "is-selected" : ""}`}>
              <input type="checkbox" checked={isSelected} onChange={(event) => onChange(event.target.checked
                ? [...selectedIds, item.id!]
                : selectedIds.filter((id) => id !== item.id))} />
              <span className="relation-option-main">
                <span className="relation-option-title">
                  <span>{item.name}</span>
                  {item.is_placeholder && <span className="placeholder-mini-tag">待补充</span>}
                </span>
                <em>平台: {item.platform || "未分类"} · 厂家: {item.manufacturer || "未填写"}</em>
                {item.model_type && <em>型式: {item.model_type}{item.model_variant ? ` / ${item.model_variant}` : ""}</em>}
              </span>
              <small>{item.number}</small>
            </label>
          );
        })}
      </div>
    </div>
  );
}
