import { createAtomFamilyState } from '@/ui/utilities/state/jotai/utils/createAtomFamilyState';

export const pendingViewFieldSaveCountFamilyState = createAtomFamilyState<
  number,
  string
>({
  key: 'pendingViewFieldSaveCountFamilyState',
  defaultValue: 0,
});
