import type { Path, RuleGroupTypeAny } from '@react-querybuilder/core';
import * as React from 'react';
import { usePathsMemo } from 'react-querybuilder';
import type { ConditionCascadeProps, Consequent } from '../types';
import { emptyAntecedent } from './emptyAntecedent';

// TODO: Temporary until disabled/etc. are implemented
const disabledPaths: Path[] = [];

/**
 * Renders a sequential list of if/else-if/else blocks in a rules engine.
 *
 * @group Components
 */
export const ConditionCascade: React.MemoExoticComponent<
  <RG extends RuleGroupTypeAny>(props: ConditionCascadeProps<RG>) => React.JSX.Element
> = React.memo(function ConditionCascade<RG extends RuleGroupTypeAny>(
  props: ConditionCascadeProps<RG>
): React.JSX.Element {
  const { conditionPath, conditions, defaultConsequent, schema } = props;
  const { updateCondition } = schema;
  const {
    consequentTypes,
    autoSelectConsequentType,
    allowDefaultConsequents,
    getConsequentTypes,
    components: { conditionBuilder: ConditionBuilder, consequentBuilder: ConsequentBuilder },
  } = schema;

  const showDefaultConsequent = allowDefaultConsequents && !!defaultConsequent;
  const defaultConsequentTypes = React.useMemo(
    () => (showDefaultConsequent ? getConsequentTypes(conditionPath, emptyAntecedent) : undefined),
    [conditionPath, getConsequentTypes, showDefaultConsequent]
  );

  const onDefaultConsequentChange = React.useCallback(
    (defConsequent?: Consequent) =>
      updateCondition(conditionPath, 'defaultConsequent', defConsequent),
    [conditionPath, updateCondition]
  );

  const pathsMemo = usePathsMemo({
    disabled: false,
    disabledPaths,
    nestedArray: conditions,
    path: conditionPath,
  });

  return (
    <React.Fragment>
      {conditions.map((c, i) => {
        const thisPathMemo = pathsMemo[i];
        const thisPath = thisPathMemo.path;
        // TODO: implement `disabled`/`disabledPaths`/etc.
        // const thisPathDisabled = thisPathMemo.disabled || (typeof c !== 'string' && c.disabled);

        return (
          <ConditionBuilder
            key={c.id}
            conditionPath={thisPath}
            schema={schema}
            consequentTypes={consequentTypes}
            condition={c}
            isOnlyCondition={conditions.length === 1}
            autoSelectConsequentType={autoSelectConsequentType}
            shiftUpDisabled={i === 0}
            shiftDownDisabled={i === conditions.length - 1}
          />
        );
      })}
      {showDefaultConsequent && (
        <ConsequentBuilder
          key="defaultConsequent"
          conditionPath={conditionPath}
          schema={schema}
          consequentTypes={defaultConsequentTypes}
          consequent={defaultConsequent}
          standalone
          onConsequentChange={onDefaultConsequentChange}
          autoSelectConsequentType={autoSelectConsequentType}
        />
      )}
    </React.Fragment>
  );
});
