import { useId } from 'react';
import type { CategoricalGroupBy } from '../../domain/categorical';
import { SegmentedControl } from '../segmented-control';
import { useTranslation } from '../../../i18n';

export interface GroupBySwitchProps {
  groupBy: CategoricalGroupBy;
  onChange: (groupBy: CategoricalGroupBy) => void;
}

/** Segmented switch choosing whether table rows are grouped by holder or by tag. */
export function GroupBySwitch({ groupBy, onChange }: GroupBySwitchProps) {
  const { t } = useTranslation();
  const captionId = useId();
  const options: Array<{ value: CategoricalGroupBy; label: string }> = [
    { value: 'holder', label: t('relationships:categorical.groupByHolder') },
    { value: 'tag', label: t('relationships:categorical.groupByTag') },
  ];
  return (
    <div className="rel-groupby">
      <span id={captionId} className="rel-groupby-caption">
        {t('relationships:categorical.groupBy')}
      </span>
      <SegmentedControl
        labelledBy={captionId}
        options={options}
        active={groupBy}
        onChange={onChange}
      />
    </div>
  );
}
