import type CloseIcon from '@mui/icons-material/Close';
import type ContentCopyIcon from '@mui/icons-material/ContentCopy';
import type DragIndicator from '@mui/icons-material/DragIndicator';
import type KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import type KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import type LayersClearIcon from '@mui/icons-material/LayersClear';
import type LockIcon from '@mui/icons-material/Lock';
import type LockOpenIcon from '@mui/icons-material/LockOpen';
import type RedoIcon from '@mui/icons-material/Redo';
import type UndoIcon from '@mui/icons-material/Undo';
import type VolumeOffIcon from '@mui/icons-material/VolumeOff';
import type VolumeUpIcon from '@mui/icons-material/VolumeUp';
import type Button from '@mui/material/Button';
import type Checkbox from '@mui/material/Checkbox';
import type FormControl from '@mui/material/FormControl';
import type FormControlLabel from '@mui/material/FormControlLabel';
import type InputLabel from '@mui/material/InputLabel';
import type ListSubheader from '@mui/material/ListSubheader';
import type MenuItem from '@mui/material/MenuItem';
import type Radio from '@mui/material/Radio';
import type RadioGroup from '@mui/material/RadioGroup';
import type Select from '@mui/material/Select';
import type Switch from '@mui/material/Switch';
import type TextareaAutosize from '@mui/material/TextareaAutosize';
import type TextField from '@mui/material/TextField';

/**
 * @group Props
 */
export interface RQBMaterialComponents {
  Button: typeof Button;
  Checkbox: typeof Checkbox;
  CloseIcon: typeof CloseIcon;
  ContentCopyIcon: typeof ContentCopyIcon;
  DragIndicator: typeof DragIndicator;
  FormControl: typeof FormControl;
  FormControlLabel: typeof FormControlLabel;
  InputLabel: typeof InputLabel;
  KeyboardArrowDownIcon: typeof KeyboardArrowDownIcon;
  KeyboardArrowUpIcon: typeof KeyboardArrowUpIcon;
  ListSubheader: typeof ListSubheader;
  LayersClearIcon: typeof LayersClearIcon;
  LockIcon: typeof LockIcon;
  LockOpenIcon: typeof LockOpenIcon;
  MenuItem: typeof MenuItem;
  Radio: typeof Radio;
  RadioGroup: typeof RadioGroup;
  Select: typeof Select;
  Switch: typeof Switch;
  TextareaAutosize: typeof TextareaAutosize;
  TextField: typeof TextField;
  UndoIcon: typeof UndoIcon;
  RedoIcon: typeof RedoIcon;
  VolumeOffIcon: typeof VolumeOffIcon;
  VolumeUpIcon: typeof VolumeUpIcon;
}

/**
 * @group Props
 */
export type MuiComponentName = keyof RQBMaterialComponents;

export interface MuiAugmentation {
  muiComponents?: RQBMaterialComponents;
  showInputLabels?: boolean;
}
