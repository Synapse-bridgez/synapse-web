import {
  getAddressBook,
  lookupAddressBookEntry,
  normaliseLabel,
  saveAddressBookEntry,
} from './addressBook';

describe('addressBook label normalisation', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('normalises labels with trim and case-folding', () => {
    expect(normaliseLabel('  Treasury  ')).toBe('treasury');
    expect(normaliseLabel('TREASURY')).toBe('treasury');
  });

  it('looks up an entry saved under different casing', () => {
    saveAddressBookEntry('Treasury', 'GABC123');
    const found = lookupAddressBookEntry('treasury');
    expect(found?.address).toBe('GABC123');
    expect(found?.label).toBe('Treasury');
  });

  it('updates an existing entry in place when saving a different casing', () => {
    saveAddressBookEntry('Treasury', 'GABC123');
    saveAddressBookEntry('treasury', 'GXYZ789');

    const book = getAddressBook();
    expect(Object.keys(book)).toHaveLength(1);
    expect(lookupAddressBookEntry('TREASURY')?.address).toBe('GXYZ789');
    expect(lookupAddressBookEntry('Treasury')?.label).toBe('treasury');
  });

  it('loads pre-existing entries stored under the original shape', () => {
    window.localStorage.setItem(
      'addressBook',
      JSON.stringify({
        Treasury: { label: 'Treasury', address: 'GABC123', createdAt: 1 },
      }),
    );

    const found = lookupAddressBookEntry('treasury');
    expect(found?.address).toBe('GABC123');
  });
});
