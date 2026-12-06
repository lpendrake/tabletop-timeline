import { TextField } from '../../controls/text-field';
import type { NumericDraft } from '../../domain/track-draft';
import { LabelledField } from './labelled-field';

export type NumberPath = 'min' | 'max' | 'initial' | 'step';

interface Props {
  draft: NumericDraft;
  path: NumberPath;
  label: string;
  error: string | undefined;
  onChange: (next: string) => void;
  placeholder?: string;
}

/** One typed-number field of a numeric track. */
export function NumberField({ draft, path, label, error, onChange, placeholder }: Props) {
  return (
    <LabelledField scope={draft.id} path={path} label={label} error={error}>
      {(binding) => (
        <TextField
          id={binding.id}
          value={draft[path]}
          onChange={onChange}
          placeholder={placeholder}
          disabled={draft.builtIn}
          ariaInvalid={binding.ariaInvalid}
          ariaDescribedBy={binding.ariaDescribedBy}
        />
      )}
    </LabelledField>
  );
}
