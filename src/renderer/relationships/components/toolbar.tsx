import type { ReactNode } from 'react';
import type { RelationshipsViewState } from '../hooks/use-relationships';
import { isColumnSort } from '../domain/sort';
import { HolderPicker } from './holder-picker';
import { SearchBox } from './search-box';
import { SegmentedControl } from './segmented-control';
import './toolbar.css';
import { useTranslation } from '../../i18n';

export type ToolbarProps = Pick<
  RelationshipsViewState,
  | 'holderPicker'
  | 'selectHolder'
  | 'labelFor'
  | 'scopes'
  | 'toggleScope'
  | 'query'
  | 'setQuery'
  | 'countLabel'
  | 'sortModes'
  | 'sortMode'
  | 'setSortMode'
> & {
  /** Extra controls rendered after the sort control. */
  children?: ReactNode;
};

/** Holder picker, search and sort on one row, then any extra controls. */
export function Toolbar(props: ToolbarProps) {
  const { t } = useTranslation();
  return (
    <div className="rel-toolbar">
      <HolderPicker
        picker={props.holderPicker}
        labelFor={props.labelFor}
        onSelect={props.selectHolder}
      />
      <SearchBox
        query={props.query}
        onQueryChange={props.setQuery}
        countLabel={props.countLabel}
        scopes={props.scopes}
        onToggleScope={props.toggleScope}
      />
      <SegmentedControl
        label={t('relationships:toolbar.sortLabel')}
        options={props.sortModes.map((m) => ({ value: m.mode, label: m.label }))}
        active={isColumnSort(props.sortMode) ? null : props.sortMode}
        onChange={props.setSortMode}
      />
      {props.children}
    </div>
  );
}
