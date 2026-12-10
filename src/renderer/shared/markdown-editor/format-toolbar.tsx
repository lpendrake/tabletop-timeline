import { type EditorView } from '@codemirror/view';
import { useTranslation } from '../../i18n';
import {
  boldCommand,
  italicCommand,
  codeCommand,
  strikeCommand,
  headingCommand,
  bulletListCommand,
  orderedListCommand,
  blockquoteCommand,
  insertLinkCommand,
  insertTableCommand,
  insertCodeBlockCommand,
} from './commands';

export interface FormatToolbarProps {
  viewRef: React.MutableRefObject<EditorView | null>;
  /** Only render formatting buttons when an editable surface is active. */
  isEditable: boolean;
  /**
   * Host-supplied content rendered in the right slot of the toolbar footer.
   * Use this to inject surface-specific controls (e.g. mode toggle, meta panel button).
   */
  footerSlot?: React.ReactNode;
}

function run(viewRef: React.MutableRefObject<EditorView | null>, cmd: (v: EditorView) => boolean) {
  const view = viewRef.current;
  if (view) {
    cmd(view);
    view.focus();
  }
}

export function FormatToolbar({ viewRef, isEditable, footerSlot }: FormatToolbarProps) {
  const { t } = useTranslation();
  return (
    <div className="format-toolbar">
      {/* Centre: formatting groups — only shown for editable surfaces */}
      <div className="ftb-centre">
        {isEditable && (
          <>
            <div className="ftb-group">
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.bold')}
                onClick={() => run(viewRef, boldCommand)}
              >
                {' '}
                {/* eslint-disable-next-line no-restricted-syntax -- not text */}
                <b>B</b>
              </button>
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.italic')}
                onClick={() => run(viewRef, italicCommand)}
              >
                {/* eslint-disable-next-line no-restricted-syntax -- not text */}
                <i>I</i>
              </button>
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.inlineCode')}
                onClick={() => run(viewRef, codeCommand)}
              >
                {' '}
                <code>`</code>
              </button>
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.strikethrough')}
                onClick={() => run(viewRef, strikeCommand)}
              >
                {/* eslint-disable-next-line no-restricted-syntax -- not text */}
                <s>S</s>
              </button>
            </div>

            <div className="ftb-sep" />

            <div className="ftb-group">
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.cycleHeading')}
                onClick={() => run(viewRef, headingCommand)}
              >
                {' '}
                #
              </button>
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.bulletList')}
                onClick={() => run(viewRef, bulletListCommand)}
              >
                {' '}
                −
              </button>
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.orderedList')}
                onClick={() => run(viewRef, orderedListCommand)}
              >
                {' '}
                1.
              </button>
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.blockquote')}
                onClick={() => run(viewRef, blockquoteCommand)}
              >
                {' '}
                ❝
              </button>
            </div>

            <div className="ftb-sep" />

            <div className="ftb-group">
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.insertLink')}
                onClick={() => run(viewRef, insertLinkCommand)}
              >
                {' '}
                🔗
              </button>
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.insertTable')}
                onClick={() => run(viewRef, insertTableCommand)}
              >
                {' '}
                ⊞
              </button>
              <button
                className="ftb-btn"
                title={t('editor:formatToolbar.insertCodeBlock')}
                onClick={() => run(viewRef, insertCodeBlockCommand)}
              >
                &lt;/&gt;
              </button>
            </div>
          </>
        )}
      </div>

      {/* Right: host-injected footer controls */}
      <div className="ftb-right">{footerSlot}</div>
    </div>
  );
}
