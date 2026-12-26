/**
 * The one React Native export the tested code touches. `Platform.OS` is 'web' because the suite runs in jsdom, which
 * is the same path the app's preview build takes: the store falls back to localStorage instead of SecureStore.
 */
export const Platform = { OS: 'web' as const, select: <T>(spec: { web?: T; default?: T }) => spec.web ?? spec.default };
