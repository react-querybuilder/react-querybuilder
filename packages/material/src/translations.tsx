import * as React from 'react';
import type { Translations } from 'react-querybuilder';
import { defaultTranslations } from 'react-querybuilder';
import { RQBMaterialContext } from './RQBMaterialContext';

const CloseIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.removeRule.label;
  }
  const { CloseIcon } = muiComponents;
  return <CloseIcon />;
};
const ContentCopyIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.cloneRule.label;
  }
  const { ContentCopyIcon } = muiComponents;
  return <ContentCopyIcon />;
};
const LayersClearIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.ungroupRuleGroup.label;
  }
  const { LayersClearIcon } = muiComponents;
  return <LayersClearIcon />;
};
const LockIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.lockRuleDisabled.label;
  }
  const { LockIcon } = muiComponents;
  return <LockIcon />;
};
const LockOpenIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.lockRule.label;
  }
  const { LockOpenIcon } = muiComponents;
  return <LockOpenIcon />;
};
const ShiftDownIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.shiftActionDown.label;
  }
  const { KeyboardArrowDownIcon } = muiComponents;
  return <KeyboardArrowDownIcon />;
};
const ShiftUpIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.shiftActionUp.label;
  }
  const { KeyboardArrowUpIcon } = muiComponents;
  return <KeyboardArrowUpIcon />;
};
const UndoIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.undo.label;
  }
  const { UndoIcon } = muiComponents;
  return <UndoIcon />;
};
const RedoIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.redo.label;
  }
  const { RedoIcon } = muiComponents;
  return <RedoIcon />;
};
const VolumeUpIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.muteRule.label;
  }
  const { VolumeUpIcon } = muiComponents;
  return <VolumeUpIcon />;
};
const VolumeOffIconWrapper = () => {
  const muiComponents = React.useContext(RQBMaterialContext);
  if (!muiComponents) {
    return defaultTranslations.unmuteRule.label;
  }
  const { VolumeOffIcon } = muiComponents;
  return <VolumeOffIcon />;
};

export const materialTranslations: Pick<
  Translations,
  | 'removeGroup'
  | 'removeRule'
  | 'cloneRule'
  | 'cloneRuleGroup'
  | 'ungroupRuleGroup'
  | 'lockGroup'
  | 'lockRule'
  | 'lockGroupDisabled'
  | 'lockRuleDisabled'
  | 'muteGroup'
  | 'muteRule'
  | 'unmuteGroup'
  | 'unmuteRule'
  | 'shiftActionDown'
  | 'shiftActionUp'
  | 'undo'
  | 'redo'
> = {
  removeGroup: { label: <CloseIconWrapper /> },
  removeRule: { label: <CloseIconWrapper /> },
  cloneRule: { label: <ContentCopyIconWrapper /> },
  cloneRuleGroup: { label: <ContentCopyIconWrapper /> },
  ungroupRuleGroup: { label: <LayersClearIconWrapper /> },
  lockGroup: { label: <LockOpenIconWrapper /> },
  lockRule: { label: <LockOpenIconWrapper /> },
  lockGroupDisabled: { label: <LockIconWrapper /> },
  lockRuleDisabled: { label: <LockIconWrapper /> },
  muteGroup: { label: <VolumeUpIconWrapper /> },
  muteRule: { label: <VolumeUpIconWrapper /> },
  unmuteGroup: { label: <VolumeOffIconWrapper /> },
  unmuteRule: { label: <VolumeOffIconWrapper /> },
  shiftActionDown: { label: <ShiftDownIconWrapper /> },
  shiftActionUp: { label: <ShiftUpIconWrapper /> },
  undo: { label: <UndoIconWrapper /> },
  redo: { label: <RedoIconWrapper /> },
};
