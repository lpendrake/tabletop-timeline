import { t } from '../../../shared/i18n';

/**
 * CodeMirror's own UI text (search panel, go-to-line, announcements, aria
 * labels), keyed by the exact English phrase CodeMirror asks for. A `$` in a
 * phrase is CodeMirror's placeholder, which it substitutes itself, so the
 * messages keep it. Built when an editor mounts.
 */
export function editorPhrases(): Record<string, string> {
  return {
    Find: t('editor:codemirror.find'),
    Replace: t('editor:codemirror.replace'),
    next: t('editor:codemirror.next'),
    previous: t('editor:codemirror.previous'),
    all: t('editor:codemirror.all'),
    'match case': t('editor:codemirror.matchCase'),
    regexp: t('editor:codemirror.regexp'),
    'by word': t('editor:codemirror.byWord'),
    replace: t('editor:codemirror.replaceButton'),
    'replace all': t('editor:codemirror.replaceAll'),
    close: t('editor:codemirror.close'),
    'Go to line': t('editor:codemirror.goToLine'),
    go: t('editor:codemirror.go'),
    'replaced $ matches': t('editor:codemirror.replacedMatches'),
    'replaced match on line $': t('editor:codemirror.replacedMatchOnLine'),
    'current match': t('editor:codemirror.currentMatch'),
    'on line': t('editor:codemirror.onLine'),
    'Control character': t('editor:codemirror.controlCharacter'),
    'Selection deleted': t('editor:codemirror.selectionDeleted'),
    Completions: t('editor:codemirror.completions'),
    Diagnostics: t('editor:codemirror.diagnostics'),
    'No diagnostics': t('editor:codemirror.noDiagnostics'),
  };
}
