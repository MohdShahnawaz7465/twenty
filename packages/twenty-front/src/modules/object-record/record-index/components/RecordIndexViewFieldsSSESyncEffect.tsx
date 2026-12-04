import { useListenToMetadataOperationBrowserEvent } from '@/browser-event/hooks/useListenToMetadataOperationBrowserEvent';
import { useContextStoreObjectMetadataItemOrThrow } from '@/context-store/hooks/useContextStoreObjectMetadataItemOrThrow';
import { contextStoreCurrentViewIdComponentState } from '@/context-store/states/contextStoreCurrentViewIdComponentState';
import { useLoadRecordIndexStates } from '@/object-record/record-index/hooks/useLoadRecordIndexStates';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { useAtomFamilyStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomFamilyStateValue';
import { pendingViewFieldSaveCountFamilyState } from '@/views/states/pendingViewFieldSaveCountFamilyState';
import { viewFromViewIdFamilySelector } from '@/views/states/selectors/viewFromViewIdFamilySelector';
import { useStore } from 'jotai';
import { useCallback, useEffect, useRef } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { AllMetadataName } from '~/generated-metadata/graphql';

export const RecordIndexViewFieldsSSESyncEffect = () => {
  const store = useStore();

  const { syncRecordIndexViewFields } = useLoadRecordIndexStates();
  const { objectMetadataItem } = useContextStoreObjectMetadataItemOrThrow();

  const contextStoreCurrentViewId = useAtomComponentStateValue(
    contextStoreCurrentViewIdComponentState,
  );

  const pendingSaveCount = useAtomFamilyStateValue(
    pendingViewFieldSaveCountFamilyState,
    contextStoreCurrentViewId ?? '',
  );

  const hasDeferredSseSyncRef = useRef(false);

  const syncCurrentViewFields = useCallback(
    (viewId: string) => {
      const currentView = store.get(
        viewFromViewIdFamilySelector.selectorFamily({
          viewId,
        }),
      );

      if (!isDefined(currentView)) {
        return;
      }

      syncRecordIndexViewFields(currentView, objectMetadataItem);
    },
    [objectMetadataItem, store, syncRecordIndexViewFields],
  );

  useListenToMetadataOperationBrowserEvent({
    metadataName: AllMetadataName.viewField,
    onMetadataOperationBrowserEvent: () => {
      if (!isDefined(contextStoreCurrentViewId)) {
        return;
      }

      const activePendingSaveCount = store.get(
        pendingViewFieldSaveCountFamilyState.atomFamily(
          contextStoreCurrentViewId,
        ),
      );

      // Defer SSE sync while local saves are in flight so earlier SSE events do not revert optimistic toggles.
      if (activePendingSaveCount > 0) {
        hasDeferredSseSyncRef.current = true;
        return;
      }

      syncCurrentViewFields(contextStoreCurrentViewId);
    },
  });

  useEffect(() => {
    if (
      isDefined(contextStoreCurrentViewId) &&
      pendingSaveCount === 0 &&
      hasDeferredSseSyncRef.current
    ) {
      hasDeferredSseSyncRef.current = false;
      syncCurrentViewFields(contextStoreCurrentViewId);
    }
  }, [contextStoreCurrentViewId, pendingSaveCount, syncCurrentViewFields]);

  return null;
};
