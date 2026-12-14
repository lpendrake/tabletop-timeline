import type { ReactNode } from 'react';

/** What a control needs to be labelled by, and described by the error beneath it. */
export interface FieldBinding {
  id: string;
  ariaInvalid: boolean;
  ariaDescribedBy: string | undefined;
}

interface Props {
  /** Makes the ids unique among editors that are open together. */
  scope: string;
  /** The field's error path. */
  path: string;
  label: string;
  /** Hides the label visually; it still names the control. */
  hideLabel?: boolean;
  error: string | undefined;
  children: (binding: FieldBinding) => ReactNode;
}

export function LabelledField({ scope, path, label, hideLabel, error, children }: Props) {
  const id = `track-${scope}-${path}`;
  const errorId = `${id}-error`;
  return (
    <div className="track-editor__field">
      <label
        htmlFor={id}
        className={hideLabel ? 'track-editor__visually-hidden' : 'track-editor__label'}
      >
        {label}
      </label>
      {children({
        id,
        ariaInvalid: error !== undefined,
        ariaDescribedBy: error !== undefined ? errorId : undefined,
      })}
      {error !== undefined && (
        <p id={errorId} className="track-editor__error">
          {error}
        </p>
      )}
    </div>
  );
}
