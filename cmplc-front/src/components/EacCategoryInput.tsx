import { useId } from "react";

type EacCategoryInputProps = {
  value: string;
  tags: string[];
  onChange: (value: string) => void;
  required?: boolean;
};

export function EacCategoryInput({ value, tags, onChange, required = true }: EacCategoryInputProps) {
  const listId = useId();
  return (
    <>
      <input
        id="certificate-category"
        className="form-control"
        type="text"
        list={listId}
        value={value}
        maxLength={64}
        placeholder="输入分类或选择已保存标签"
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => onChange(value.trim())}
        aria-describedby={`${listId}-hint`}
        required={required}
      />
      <datalist id={listId}>
        {[...new Set([...tags, value.trim()])].filter(Boolean).map((label) => <option key={label} value={label} />)}
      </datalist>
      <small id={`${listId}-hint`} className="field-hint">保存证书后自动记住分类，供全部 EAC 证书复用。</small>
    </>
  );
}
