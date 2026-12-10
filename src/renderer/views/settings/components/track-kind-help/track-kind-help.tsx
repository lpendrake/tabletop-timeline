import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { TrackKind } from '../../../../../shared/relationships';
import { nextTabIndex } from '../../../../shared/tablist';
import { registerDialogOpen } from '../../../../shared/dialog-presence';
import { useTranslation } from '../../../../i18n';
import { kindLabel, TRACK_KINDS } from '../../domain/track-settings';
import { trackKindHelp, trackKindHelpIntro } from '../../domain/track-kind-help';
import '../../../../shared/confirm-dialog/confirm-dialog.css';
import './track-kind-help.css';

/**
 * Dialog explaining the track kinds, one tab per kind. It counts as an open
 * dialog in `dialog-presence`, so the settings modal leaves Escape to it.
 */
function TrackKindHelpDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [active, setActive] = useState<TrackKind>(TRACK_KINDS[0]);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const idPrefix = useId();
  const titleId = `${idPrefix}-title`;
  const tabId = (kind: TrackKind) => `${idPrefix}-tab-${kind}`;
  const panelId = `${idPrefix}-panel`;

  useEffect(() => registerDialogOpen(), []);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, { capture: true });
    return () => document.removeEventListener('keydown', onKey, { capture: true });
  }, [onClose]);

  function onTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = nextTabIndex(index, TRACK_KINDS.length, e.key);
    if (next === null) return;
    e.preventDefault();
    setActive(TRACK_KINDS[next]);
    tabRefs.current[next]?.focus();
  }

  return createPortal(
    <div
      className="confirm-dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="confirm-dialog-panel track-kind-help"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="confirm-dialog-title">
          {t('settings:trackKindHelp.title')}
        </h2>
        <p className="track-kind-help__intro">{trackKindHelpIntro()}</p>
        <div
          className="track-kind-help__tabs"
          role="tablist"
          aria-label={t('settings:trackKindHelp.title')}
        >
          {TRACK_KINDS.map((value, i) => {
            const selected = value === active;
            return (
              <button
                key={value}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                id={tabId(value)}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={panelId}
                tabIndex={selected ? 0 : -1}
                autoFocus={selected}
                className={`track-kind-help__tab${selected ? ' track-kind-help__tab--active' : ''}`}
                onClick={() => setActive(value)}
                onKeyDown={(e) => onTabKeyDown(e, i)}
              >
                {kindLabel(value)}
              </button>
            );
          })}
        </div>
        <p
          id={panelId}
          className="confirm-dialog-message track-kind-help__panel"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby={tabId(active)}
        >
          {trackKindHelp(active)}
        </p>
        <div className="confirm-dialog-buttons">
          <button type="button" className="confirm-dialog-btn" onClick={onClose}>
            {t('common:close')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The "?" button beside the Relationship tracks title, and the dialog it opens. */
export function TrackKindHelp() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="track-kind-help__button"
        aria-label={t('settings:trackKindHelp.button')}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        ?
      </button>
      {open && <TrackKindHelpDialog onClose={close} />}
    </>
  );
}
