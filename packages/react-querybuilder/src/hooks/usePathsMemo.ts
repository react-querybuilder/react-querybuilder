import type { Path, PathInfo } from '@react-querybuilder/core';
import { derivePathInfo, pathsAreEqual } from '@react-querybuilder/core';
import { useMemo } from 'react';
import { useReusedValue } from './useReusedValue';

export type { PathInfo };

const reusePaths = (prev: PathInfo[], next: PathInfo[]): PathInfo[] => {
  if (prev === next) return prev;
  const merged = next.map((info, i) =>
    prev[i]?.disabled === info.disabled && pathsAreEqual(prev[i].path, info.path) ? prev[i] : info
  );
  return prev.length === merged.length && merged.every((info, i) => info === prev[i])
    ? prev
    : merged;
};

// Memoize the path info so every render doesn't generate a new array. Entries that haven't
// changed are reused so that adding or removing a child doesn't affect the others.
export const usePathsMemo = ({
  disabled,
  path,
  nestedArray,
  disabledPaths,
}: {
  disabled: boolean;
  path: Path;
  nestedArray: unknown[];
  disabledPaths: Path[];
}): PathInfo[] => {
  const nestedArrayLength = nestedArray.length;

  const paths = useMemo(
    () => derivePathInfo(path, nestedArrayLength, { disabled, disabledPaths }),
    [disabled, path, nestedArrayLength, disabledPaths]
  );

  return useReusedValue(paths, reusePaths);
};
