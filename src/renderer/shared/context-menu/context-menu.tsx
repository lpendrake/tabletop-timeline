import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useContextMenuBehavior } from './use-context-menu-behavior';
import { computeSubmenuPosition } from './submenu-position';
import type { SubmenuSide } from './submenu-position';
import { computeCaretPlacement, type CaretPlacement } from './caret-position';
import { listCapStyle, placementStyle } from './placement-style';
import { scrollHighlightedRowIntoView } from './scroll-target';
import {
  hasPointerMoved,
  isPathPrefix,
  itemAtPath,
  pathsEqual,
  type PointerPosition,
} from './menu-navigation';
import type { FilteredNode } from './menu-search';
import {
  highlightedRowKey,
  initialMenuKeyStateFor,
  menuHover,
  menuKeyDown,
  menuQueryChange,
  menuSearchHover,
  type MenuKeyState,
} from './menu-keyboard';
import { registerContextMenuOpen } from './context-menu-presence';
import type {
  CaretAnchor,
  ContextMenuCloseReason,
  ContextMenuItem,
  ContextMenuVariant,
} from './types';

export interface ContextMenuProps {
  items: ContextMenuItem[];
  x: number;
  y: number;
  /** `query` is the search text at close time (`''` when not searching). */
  onClose: (reason: ContextMenuCloseReason, query: string) => void;
  /** Called instead of refocusing the pre-open `document.activeElement` on close. */
  restoreFocus?: () => void;
  /** When true, Backspace with no search open closes the menu (reason 'backspace'). */
  backspaceCloses?: boolean;
  /** When true, a space before any search starts closes the menu (reason 'space'). */
  spaceCloses?: boolean;
  /**
   * Opens with the search box shown and focused, listing every top-level
   * action. Clearing the query keeps the search open, and Escape closes the menu.
   */
  searchOnOpen?: boolean;
  /** A fixed label shown inside the search row, before the input (e.g. `@`). */
  searchPrefix?: string;
  /** Caps the item list to this many rows (the search row stays pinned); the rest scrolls. */
  maxVisibleRows?: number;
  /** Anchors the panel to a text caret's line instead of the fixed x/y point. */
  anchor?: CaretAnchor;
}

type ActionItem = Extract<ContextMenuItem, { kind: 'action' }>;

/** The root, positioned panel. Mirrors the two hand-rolled menus it replaces. */
export function ContextMenu({
  items,
  x,
  y,
  onClose,
  restoreFocus,
  backspaceCloses,
  spaceCloses,
  searchOnOpen,
  searchPrefix,
  maxVisibleRows,
  anchor,
}: ContextMenuProps) {
  const [state, setState] = useState<MenuKeyState>(() =>
    initialMenuKeyStateFor(items, searchOnOpen),
  );
  const { highlightPath, isSearching, query, targetIndex, filtered } = state;
  const stateRef = useRef(state);
  stateRef.current = state;
  const inputRef = useRef<HTMLInputElement>(null);

  const keyboardOpenPath = useMemo(
    () => (highlightPath ? highlightPath.slice(0, -1) : []),
    [highlightPath],
  );

  const [anchorPlacement, setAnchorPlacement] = useState<CaretPlacement | null>(null);
  // An anchored panel stays `visibility: hidden` until it is placed, and a
  // hidden input can't take focus, so focusing waits for placement.
  const isPlaced = !anchor || anchorPlacement !== null;

  useEffect(() => {
    if (isSearching && isPlaced) inputRef.current?.focus({ preventScroll: true });
  }, [isSearching, isPlaced]);

  // Reports this menu as open for the lifetime of the mount — covers both
  // an in-tree `<ContextMenu>` and `showContextMenu`'s own root, so hosts
  // (e.g. the peek stack) can subscribe instead of watching the DOM.
  useEffect(() => registerContextMenuOpen(), []);

  // Every close path (keyboard, select, outside click) reports the live query.
  const closeWithQuery = useCallback(
    (reason: ContextMenuCloseReason) => onClose(reason, stateRef.current.query),
    [onClose],
  );

  const selectAction = useCallback(
    (item: ActionItem) => {
      restoreFocusNowRef.current();
      item.onSelect();
      closeWithQuery('select');
    },
    [closeWithQuery],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent): boolean => {
      const result = menuKeyDown(
        stateRef.current,
        { key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey },
        items,
        { backspaceCloses, spaceCloses, searchOnOpen },
      );
      setState(result.state);
      if (result.effect) {
        if (result.effect.type === 'select') {
          const item = itemAtPath(items, result.effect.path);
          if (item && item.kind === 'action') selectAction(item);
        } else {
          restoreFocusNowRef.current();
          closeWithQuery(result.effect.reason);
        }
      }
      return result.handled;
    },
    [items, backspaceCloses, spaceCloses, searchOnOpen, closeWithQuery, selectAction],
  );

  const { menuRef, pos, restoreFocusNow } = useContextMenuBehavior(x, y, closeWithQuery, {
    restoreFocus,
    onKeyDown: handleKeyDown,
  });
  const restoreFocusNowRef = useRef(restoreFocusNow);
  restoreFocusNowRef.current = restoreFocusNow;

  // When search exits (Escape, or backspacing the query to empty) the search
  // <input> unmounts. Without this, focus would fall to `<body>`, and a
  // window-capture listener registered before this menu's own (e.g. the
  // timeline's keyboard shortcuts) could see focus outside any
  // `.context-menu` and act on the next keystroke instead of the menu
  // starting a new search. Move focus back to the panel itself so it never
  // falls to body while the menu is open.
  const wasSearchingRef = useRef(isSearching);
  useEffect(() => {
    if (wasSearchingRef.current && !isSearching) {
      menuRef.current?.focus({ preventScroll: true });
    }
    wasSearchingRef.current = isSearching;
  }, [isSearching, menuRef]);

  const anchorMeasuredRef = useRef(false);

  useLayoutEffect(() => {
    if (!anchor || anchorMeasuredRef.current) return;
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    anchorMeasuredRef.current = true;
    const placement = computeCaretPlacement(
      anchor.lineRect,
      { width: rect.width, height: rect.height },
      { width: window.innerWidth, height: window.innerHeight },
      anchor.prefer,
    );
    setAnchorPlacement(placement);
    // Re-runs whenever `anchor` changes until measured (guarded by
    // anchorMeasuredRef) and is a no-op forever after, so the side never
    // flips once chosen — even if the panel's height grows while searching.
  }, [anchor, menuRef]);

  const style: React.CSSProperties = anchor
    ? anchorPlacement
      ? { ...placementStyle(anchorPlacement), overflowY: 'auto' }
      : { visibility: 'hidden' }
    : { left: pos.x, top: pos.y };

  const lastPointerRef = useRef<PointerPosition | null>(null);

  function handleHover(path: number[], pointer: PointerPosition) {
    if (!hasPointerMoved(lastPointerRef.current, pointer)) return;
    lastPointerRef.current = { screenX: pointer.screenX, screenY: pointer.screenY };
    setState((s) => menuHover(s, path));
  }

  function handleSearchHover(path: number[], pointer: PointerPosition) {
    if (!hasPointerMoved(lastPointerRef.current, pointer)) return;
    lastPointerRef.current = { screenX: pointer.screenX, screenY: pointer.screenY };
    setState((s) => menuSearchHover(s, path));
  }

  function handleQueryChange(value: string) {
    setState((s) => menuQueryChange(s, value, items, searchOnOpen));
  }

  const currentTargetPath = targetIndex >= 0 ? (filtered.targets[targetIndex]?.path ?? null) : null;
  const currentTargetLabels =
    targetIndex >= 0 ? (filtered.targets[targetIndex]?.labels ?? null) : null;

  const rowKey = highlightedRowKey(state);
  useEffect(() => {
    if (maxVisibleRows !== undefined) scrollHighlightedRowIntoView(menuRef.current);
  }, [maxVisibleRows, rowKey, filtered, menuRef]);

  const searchList = (
    <FilteredList
      nodes={filtered.visible}
      currentTargetPath={currentTargetPath}
      depth={0}
      onActivate={selectAction}
      onHover={handleSearchHover}
    />
  );
  const itemList = (
    <ContextMenuItemList
      items={items}
      path={[]}
      onSelectAction={selectAction}
      preferLeft={false}
      highlightPath={highlightPath}
      keyboardOpenPath={keyboardOpenPath}
      onHover={handleHover}
    />
  );
  const list = isSearching ? searchList : itemList;
  const hasNoMatches = filtered.targets.length === 0 && query !== '';

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      tabIndex={-1}
      style={style}
      onContextMenu={(e) => e.preventDefault()}
    >
      {isSearching && (
        <div className="context-menu-search-row">
          {searchPrefix && <span className="context-menu-search-prefix">{searchPrefix}</span>}
          <input
            ref={inputRef}
            type="text"
            className={
              searchOnOpen
                ? 'context-menu-search-input context-menu-search-input--always-active'
                : 'context-menu-search-input'
            }
            aria-label="Search menu"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
          />
          <span
            className={
              hasNoMatches
                ? 'context-menu-search-echo context-menu-search-echo--empty'
                : 'context-menu-search-echo'
            }
          >
            {hasNoMatches ? 'No matches' : (currentTargetLabels?.join(' › ') ?? '')}
          </span>
        </div>
      )}
      {maxVisibleRows === undefined ? (
        list
      ) : (
        <div
          className="context-menu-list"
          data-testid="context-menu-list"
          style={listCapStyle(maxVisibleRows)}
        >
          {list}
        </div>
      )}
    </div>
  );
}

function itemClassName(
  base: string,
  variant: ContextMenuVariant | undefined,
  disabled: boolean,
  highlighted: boolean,
): string {
  let className = base;
  if (variant === 'danger') className += ' context-menu-item--danger';
  if (disabled) className += ' context-menu-item--disabled';
  if (highlighted) className += ' context-menu-item--highlighted';
  return className;
}

/** Renders one level of items. Used recursively by submenu rows. */
function ContextMenuItemList({
  items,
  path,
  onSelectAction,
  preferLeft,
  highlightPath,
  keyboardOpenPath,
  onHover,
}: {
  items: ContextMenuItem[];
  path: number[];
  onSelectAction: (item: ActionItem) => void;
  preferLeft: boolean;
  highlightPath: number[] | null;
  keyboardOpenPath: number[];
  onHover: (path: number[], pointer: PointerPosition) => void;
}) {
  return (
    <Fragment>
      {items.map((item, index) => (
        <ContextMenuRow
          key={index}
          item={item}
          path={[...path, index]}
          onSelectAction={onSelectAction}
          preferLeft={preferLeft}
          highlightPath={highlightPath}
          keyboardOpenPath={keyboardOpenPath}
          onHover={onHover}
        />
      ))}
    </Fragment>
  );
}

function ContextMenuRow({
  item,
  path,
  onSelectAction,
  preferLeft,
  highlightPath,
  keyboardOpenPath,
  onHover,
}: {
  item: ContextMenuItem;
  path: number[];
  onSelectAction: (item: ActionItem) => void;
  preferLeft: boolean;
  highlightPath: number[] | null;
  keyboardOpenPath: number[];
  onHover: (path: number[], pointer: PointerPosition) => void;
}) {
  switch (item.kind) {
    case 'separator':
      return <div className="context-menu-sep" role="separator" />;
    case 'header':
      return <div className="context-menu-header">{item.label}</div>;
    case 'action':
      return (
        <ActionRow
          item={item}
          path={path}
          onSelectAction={onSelectAction}
          highlighted={pathsEqual(path, highlightPath)}
          onHover={onHover}
        />
      );
    case 'submenu':
      return (
        <SubmenuRow
          item={item}
          path={path}
          onSelectAction={onSelectAction}
          preferLeft={preferLeft}
          highlightPath={highlightPath}
          keyboardOpenPath={keyboardOpenPath}
          onHover={onHover}
          highlighted={pathsEqual(path, highlightPath)}
        />
      );
  }
}

function ActionRow({
  item,
  path,
  onSelectAction,
  highlighted,
  onHover,
}: {
  item: ActionItem;
  path: number[];
  onSelectAction: (item: ActionItem) => void;
  highlighted: boolean;
  onHover: (path: number[], pointer: PointerPosition) => void;
}) {
  const disabled = !!item.disabled;
  return (
    <button
      type="button"
      role="menuitem"
      className={itemClassName('context-menu-item', item.variant, disabled, highlighted)}
      disabled={disabled}
      aria-disabled={disabled}
      onMouseMove={(e) => {
        if (!disabled) onHover(path, e);
      }}
      onClick={() => {
        if (disabled) return;
        onSelectAction(item);
      }}
    >
      {item.label}
    </button>
  );
}

function SubmenuRow({
  item,
  path,
  onSelectAction,
  preferLeft,
  highlightPath,
  keyboardOpenPath,
  onHover,
  highlighted,
}: {
  item: Extract<ContextMenuItem, { kind: 'submenu' }>;
  path: number[];
  onSelectAction: (item: ActionItem) => void;
  preferLeft: boolean;
  highlightPath: number[] | null;
  keyboardOpenPath: number[];
  onHover: (path: number[], pointer: PointerPosition) => void;
  highlighted: boolean;
}) {
  const disabled = !!item.disabled;
  const [hoverOpen, setHoverOpen] = useState(false);
  const keyboardOpen = isPathPrefix(path, keyboardOpenPath);
  const open = (hoverOpen || keyboardOpen) && !disabled;
  const rowRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; side: SubmenuSide } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const rowEl = rowRef.current;
    const panelEl = panelRef.current;
    if (!rowEl || !panelEl) return;
    const rowRect = rowEl.getBoundingClientRect();
    const panelRect = panelEl.getBoundingClientRect();
    setPos(
      computeSubmenuPosition(
        rowRect,
        { width: panelRect.width, height: panelRect.height },
        { width: window.innerWidth, height: window.innerHeight },
        preferLeft,
      ),
    );
  }, [open, preferLeft]);

  return (
    <div
      className="context-menu-submenu-wrap"
      onMouseEnter={() => {
        if (!disabled) setHoverOpen(true);
      }}
      onMouseLeave={() => setHoverOpen(false)}
    >
      <div
        ref={rowRef}
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-disabled={disabled}
        onMouseMove={(e) => {
          if (!disabled) onHover(path, e);
        }}
        className={itemClassName(
          'context-menu-item context-menu-item--submenu',
          item.variant,
          disabled,
          highlighted,
        )}
      >
        <span>{item.label}</span>
        <span className="context-menu-chevron" aria-hidden="true">
          ▸
        </span>
      </div>
      {open && (
        <div
          ref={panelRef}
          className="context-menu"
          role="menu"
          style={pos ? { left: pos.x, top: pos.y } : { visibility: 'hidden' }}
        >
          <ContextMenuItemList
            items={item.items}
            path={path}
            onSelectAction={onSelectAction}
            preferLeft={pos?.side === 'left'}
            highlightPath={highlightPath}
            keyboardOpenPath={keyboardOpenPath}
            onHover={onHover}
          />
        </div>
      )}
    </div>
  );
}

function searchLeafClassName(
  variant: ContextMenuVariant | undefined,
  highlighted: boolean,
): string {
  let className = 'context-menu-item';
  if (variant === 'danger') className += ' context-menu-item--danger';
  if (highlighted) className += ' context-menu-item--highlighted';
  return className;
}

/** Renders the filtered (search-mode) tree: matching leaves, and matched submenus expanded inline. */
function FilteredList({
  nodes,
  currentTargetPath,
  depth,
  onActivate,
  onHover,
}: {
  nodes: FilteredNode[];
  currentTargetPath: number[] | null;
  depth: number;
  onActivate: (item: ActionItem) => void;
  onHover: (path: number[], pointer: PointerPosition) => void;
}) {
  return (
    <Fragment>
      {nodes.map((node, index) => {
        if (node.kind === 'action') {
          const highlighted = pathsEqual(node.path, currentTargetPath);
          return (
            <button
              key={index}
              type="button"
              role="menuitem"
              className={searchLeafClassName(node.item.variant, highlighted)}
              style={{ paddingLeft: 14 + depth * 14 }}
              onMouseMove={(e) => onHover(node.path, e)}
              onClick={() => onActivate(node.item)}
            >
              {node.item.label}
            </button>
          );
        }
        return (
          <div key={index} className="context-menu-search-group">
            <div
              className="context-menu-search-group-label"
              style={{ paddingLeft: 14 + depth * 14 }}
            >
              {node.item.label}
            </div>
            <FilteredList
              nodes={node.children}
              currentTargetPath={currentTargetPath}
              depth={depth + 1}
              onActivate={onActivate}
              onHover={onHover}
            />
          </div>
        );
      })}
    </Fragment>
  );
}
