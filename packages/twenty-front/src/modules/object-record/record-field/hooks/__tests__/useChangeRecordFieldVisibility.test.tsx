import { useChangeRecordFieldVisibility } from '@/object-record/record-field/hooks/useChangeRecordFieldVisibility';
import { RecordFieldsComponentInstanceContext } from '@/object-record/record-field/states/context/RecordFieldsComponentInstanceContext';
import { currentRecordFieldsComponentState } from '@/object-record/record-field/states/currentRecordFieldsComponentState';
import { type RecordField } from '@/object-record/record-field/types/RecordField';
import { act, renderHook } from '@testing-library/react';
import { createStore, Provider as JotaiProvider } from 'jotai';
import { type ReactNode } from 'react';

const saveViewFieldsMock = jest.fn();

jest.mock('@/views/hooks/useSaveCurrentViewFields', () => ({
  useSaveCurrentViewFields: () => ({
    saveViewFields: saveViewFieldsMock,
  }),
}));

const RECORD_FIELDS_INSTANCE_ID = 'record-fields-instance-id';

const existingRecordField: RecordField = {
  id: 'record-field-1',
  fieldMetadataItemId: 'field-metadata-1',
  size: 150,
  isVisible: true,
  isCanonical: true,
  position: 1,
};

const renderVisibilityHook = (initialRecordFields: RecordField[]) => {
  const store = createStore();
  store.set(
    currentRecordFieldsComponentState.atomFamily({
      instanceId: RECORD_FIELDS_INSTANCE_ID,
    }),
    initialRecordFields,
  );

  const hook = renderHook(
    () => useChangeRecordFieldVisibility(RECORD_FIELDS_INSTANCE_ID),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <JotaiProvider store={store}>
          <RecordFieldsComponentInstanceContext.Provider
            value={{ instanceId: RECORD_FIELDS_INSTANCE_ID }}
          >
            {children}
          </RecordFieldsComponentInstanceContext.Provider>
        </JotaiProvider>
      ),
    },
  );

  return { ...hook, store };
};

describe('useChangeRecordFieldVisibility', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    saveViewFieldsMock.mockResolvedValue(true);
  });

  it('awaits saveViewFields when toggling an existing record field', async () => {
    let resolveSave!: (value: boolean) => void;
    saveViewFieldsMock.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          resolveSave = resolve;
        }),
    );

    const { result } = renderVisibilityHook([existingRecordField]);

    let resolved = false;
    let togglePromise!: Promise<void>;

    act(() => {
      togglePromise = result.current
        .changeRecordFieldVisibility({
          fieldMetadataId: existingRecordField.fieldMetadataItemId,
          recordFieldId: existingRecordField.id,
          isVisible: false,
        })
        .then(() => {
          resolved = true;
        });
    });

    await Promise.resolve();
    expect(resolved).toBe(false);

    resolveSave(true);
    await togglePromise;
    expect(resolved).toBe(true);
  });

  it('reads the latest store state across consecutive toggles before re-render', async () => {
    const { result, store } = renderVisibilityHook([existingRecordField]);

    await act(async () => {
      const firstToggle = result.current.changeRecordFieldVisibility({
        fieldMetadataId: existingRecordField.fieldMetadataItemId,
        isVisible: false,
      });
      const secondToggle = result.current.changeRecordFieldVisibility({
        fieldMetadataId: existingRecordField.fieldMetadataItemId,
        isVisible: true,
      });

      await Promise.all([firstToggle, secondToggle]);
    });

    expect(saveViewFieldsMock).toHaveBeenCalledTimes(2);
    expect(saveViewFieldsMock).toHaveBeenNthCalledWith(1, [
      expect.objectContaining({
        id: existingRecordField.id,
        isVisible: false,
      }),
    ]);
    expect(saveViewFieldsMock).toHaveBeenNthCalledWith(2, [
      expect.objectContaining({
        id: existingRecordField.id,
        isVisible: true,
      }),
    ]);
    expect(
      store.get(
        currentRecordFieldsComponentState.atomFamily({
          instanceId: RECORD_FIELDS_INSTANCE_ID,
        }),
      )[0].isVisible,
    ).toBe(true);
  });
});
