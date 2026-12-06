import './controls.css';

interface Option<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  id?: string;
  value: T;
  options: Option<T>[];
  onChange: (next: T) => void;
  disabled?: boolean;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
}

export function SelectField<T extends string>({
  id,
  value,
  options,
  onChange,
  disabled,
  ariaInvalid,
  ariaDescribedBy,
}: Props<T>) {
  return (
    <select
      id={id}
      className="settings-select"
      value={value}
      disabled={disabled}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedBy}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}
