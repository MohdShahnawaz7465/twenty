import { useCallback, useMemo } from 'react';

import { useColumnDefinitionsFromObjectMetadata } from '@/object-metadata/hooks/useColumnDefinitionsFromObjectMetadata';
import { useObjectMetadataItem } from '@/object-metadata/hooks/useObjectMetadataItem';
import { useReorderVisibleRecordFields } from '@/object-record/record-field/hooks/useReorderVisibleRecordFields';
import { useUpdateRecordField } from '@/object-record/record-field/hooks/useUpdateRecordField';
import { useUpsertRecordField } from '@/object-record/record-field/hooks/useUpsertRecordField';
import { currentRecordFieldsComponentState } from '@/object-record/record-field/states/currentRecordFieldsComponentState';
import { findCanonicalRecordField } from '@/object-record/record-field/utils/findCanonicalRecordField';
import { type RecordField } from '@/object-record/record-field/types/RecordField';
import { type FieldMetadata } from '@/object-record/record-field/ui/types/FieldMetadata';
import { recordIndexFieldDefinitionsState } from '@/object-record/record-index/states/recordIndexFieldDefinitionsState';
import { type ColumnDefinition } from '@/object-record/record-table/types/ColumnDefinition';
import { useAtomComponentState } from '@/ui/utilities/state/jotai/hooks/useAtomComponentState';
import { useAtomComponentStateCallbackState } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateCallbackState';
import { useSaveCurrentViewFields } from '@/views/hooks/useSaveCurrentViewFields';
import { mapRecordFieldToViewField } from '@/views/utils/mapRecordFieldToViewField';
import { produce } from 'immer';
import { useStore } from 'jotai';
import { findByProperty, isDefined } from 'twenty-shared/utils';
import { doNotTranslate } from 'twenty-shared/i18n';
import { v4 } from 'uuid';
import { mapArrayToObject } from '~/utils/array/mapArrayToObject';
import { sortByProperty } from '~/utils/array/sortByProperty';

type useObjectOptionsForBoardParams = {
  objectNameSingular: string;
  recordBoardId: string;
  viewBarId: string;
};

export const useObjectOptionsForBoard = ({
  objectNameSingular,
  recordBoardId,
}: useObjectOptionsForBoardParams) => {
  const [recordIndexFieldDefinitions, setRecordIndexFieldDefinitions] =
    useAtomComponentState(recordIndexFieldDefinitionsState, recordBoardId);

  const { saveViewFields } = useSaveCurrentViewFields();

  const { objectMetadataItem } = useObjectMetadataItem({
    objectNameSingular,
  });

  const { columnDefinitions } =
    useColumnDefinitionsFromObjectMetadata(objectMetadataItem);

  const availableColumnDefinitions = useMemo(
    () =>
      columnDefinitions.filter(({ isLabelIdentifier }) => !isLabelIdentifier),
    [columnDefinitions],
  );

  const recordIndexFieldDefinitionsByKey = useMemo(
    () =>
      mapArrayToObject(
        recordIndexFieldDefinitions,
        ({ fieldMetadataId }) => fieldMetadataId,
      ),
    [recordIndexFieldDefinitions],
  );

  const visibleBoardFields = useMemo(
    () =>
      recordIndexFieldDefinitions
        .filter((boardField) => boardField.isVisible)
        .sort(
          (boardFieldA, boardFieldB) =>
            boardFieldA.position - boardFieldB.position,
        ),
    [recordIndexFieldDefinitions],
  );

  const { reorderVisibleRecordFields } =
    useReorderVisibleRecordFields(recordBoardId);

  const hiddenBoardFields = useMemo(
    () =>
      availableColumnDefinitions
        .filter(
          ({ fieldMetadataId }) =>
            !recordIndexFieldDefinitionsByKey[fieldMetadataId]?.isVisible,
        )
        .map((availableColumnDefinition) => {
          const { fieldMetadataId } = availableColumnDefinition;
          const existingBoardField =
            recordIndexFieldDefinitionsByKey[fieldMetadataId];

          return {
            ...(existingBoardField ?? availableColumnDefinition),
            isVisible: false,
          };
        }),
    [availableColumnDefinitions, recordIndexFieldDefinitionsByKey],
  );

  const handleReorderBoardFields = useCallback(
    ({
      recordFieldToMove,
      targetRecordField,
    }: {
      recordFieldToMove: Pick<RecordField, 'id'>;
      targetRecordField: Pick<RecordField, 'id'>;
    }) => {
      const updatedRecordField = reorderVisibleRecordFields({
        recordFieldToMove,
        targetRecordField,
      });

      saveViewFields([mapRecordFieldToViewField(updatedRecordField)]);

      const modifiedRecordIndexFieldDefinitions = produce(
        recordIndexFieldDefinitions,
        (draftRecordIndexFieldDefinitions) => {
          const indexToModify = draftRecordIndexFieldDefinitions.findIndex(
            (recordIndexFieldDefinitionToModify) =>
              recordIndexFieldDefinitionToModify.fieldMetadataId ===
              updatedRecordField.fieldMetadataItemId,
          );

          draftRecordIndexFieldDefinitions[indexToModify].position =
            updatedRecordField.position;
        },
      );

      // TODO: remove after refactor
      setRecordIndexFieldDefinitions(modifiedRecordIndexFieldDefinitions);
    },
    [
      saveViewFields,
      setRecordIndexFieldDefinitions,
      recordIndexFieldDefinitions,
      reorderVisibleRecordFields,
    ],
  );

  const store = useStore();
  const currentRecordFieldsCallbackState = useAtomComponentStateCallbackState(
    currentRecordFieldsComponentState,
    recordBoardId,
  );

  const { updateRecordField } = useUpdateRecordField(recordBoardId);
  const { upsertRecordField } = useUpsertRecordField(recordBoardId);

  // TODO: overly complex; extract to a unit-tested util.
  const handleBoardFieldVisibilityChange = useCallback(
    async (
      updatedFieldDefinition: Pick<
        ColumnDefinition<FieldMetadata>,
        'fieldMetadataId' | 'isVisible'
      > & { recordFieldId?: string },
    ) => {
      const currentRecordFields = store.get(currentRecordFieldsCallbackState);
      const lastPosition =
        currentRecordFields.toSorted(sortByProperty('position', 'desc'))?.[0]
          ?.position ?? 0;

      const shouldShowFieldMetadataItem =
        updatedFieldDefinition.isVisible === true;
      const corresponingRecordField = isDefined(
        updatedFieldDefinition.recordFieldId,
      )
        ? currentRecordFields.find(
            (recordFieldToFind) =>
              recordFieldToFind.id === updatedFieldDefinition.recordFieldId,
          )
        : findCanonicalRecordField({
            recordFields: currentRecordFields,
            fieldMetadataItemId: updatedFieldDefinition.fieldMetadataId,
          });

      const noExistingRecordField = !isDefined(corresponingRecordField);

      if (noExistingRecordField) {
        const recordFieldToUpsert: RecordField = {
          id: v4(),
          fieldMetadataItemId: updatedFieldDefinition.fieldMetadataId,
          size: 100,
          isVisible: shouldShowFieldMetadataItem,
          position: lastPosition + 1,
        };

        upsertRecordField(recordFieldToUpsert);

        const correspondingAvailableColumnDefinition =
          availableColumnDefinitions.find(
            findByProperty(
              'fieldMetadataId',
              updatedFieldDefinition.fieldMetadataId,
            ),
          );

        // TODO: remove after refactor
        setRecordIndexFieldDefinitions((previousRecordIndexFieldDefinitions) =>
          produce(
            previousRecordIndexFieldDefinitions,
            (draftRecordIndexFieldDefinitions) => {
              if (!isDefined(correspondingAvailableColumnDefinition)) {
                throw new Error(
                  doNotTranslate(
                    `correspondingAvailableColumnDefinition is not defined this should not happen.`,
                  ),
                );
              }

              draftRecordIndexFieldDefinitions.push({
                ...correspondingAvailableColumnDefinition,
                fieldMetadataId: updatedFieldDefinition.fieldMetadataId,
                isVisible: shouldShowFieldMetadataItem,
              });
            },
          ),
        );

        await saveViewFields([mapRecordFieldToViewField(recordFieldToUpsert)]);
      } else {
        updateRecordField(corresponingRecordField.id, {
          isVisible: shouldShowFieldMetadataItem,
        });

        const updatedRecordField: RecordField = {
          ...corresponingRecordField,
          isVisible: shouldShowFieldMetadataItem,
        };

        // TODO: remove after refactor
        setRecordIndexFieldDefinitions((previousRecordIndexFieldDefinitions) =>
          produce(
            previousRecordIndexFieldDefinitions,
            (draftRecordIndexFieldDefinitions) => {
              const indexToModify = draftRecordIndexFieldDefinitions.findIndex(
                (recordIndexFieldDefinitionToModify) =>
                  recordIndexFieldDefinitionToModify.fieldMetadataId ===
                  updatedRecordField.fieldMetadataItemId,
              );

              if (indexToModify !== -1) {
                draftRecordIndexFieldDefinitions[indexToModify].isVisible =
                  shouldShowFieldMetadataItem;
              }
            },
          ),
        );

        await saveViewFields([mapRecordFieldToViewField(updatedRecordField)]);
      }
    },
    [
      currentRecordFieldsCallbackState,
      updateRecordField,
      upsertRecordField,
      setRecordIndexFieldDefinitions,
      saveViewFields,
      store,
      availableColumnDefinitions,
    ],
  );

  return {
    handleReorderBoardFields,
    handleBoardFieldVisibilityChange,
    visibleBoardFields,
    hiddenBoardFields,
  };
};
