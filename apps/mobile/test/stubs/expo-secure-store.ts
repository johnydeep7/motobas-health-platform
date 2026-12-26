/**
 * The native half of the app's store, kept in memory for the run. On web the app never reaches it (see
 * stubs/react-native.ts), so these exist to keep the import honest rather than to be exercised.
 */
const memory = new Map<string, string>();

export const getItemAsync = async (key: string) => memory.get(key) ?? null;
export const setItemAsync = async (key: string, value: string) => {
  memory.set(key, value);
};
export const deleteItemAsync = async (key: string) => {
  memory.delete(key);
};
