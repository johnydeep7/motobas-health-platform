/**
 * The React Native pieces the tested code touches, drawn as plain DOM.
 *
 * `Platform.OS` is 'web' because the suite runs in jsdom, which is the same path the app's preview build takes: the
 * store falls back to localStorage instead of SecureStore. The layout and text primitives are here so a screen can be
 * rendered and its words read: some of the app's sentences exist only inside a screen, and a sentence no test renders
 * is a sentence nobody checks.
 */
import { createElement, forwardRef, type HTMLAttributes, type ReactNode, type Ref } from 'react';

type AnyProps = {
  children?: ReactNode | ((p: { pressed: boolean }) => ReactNode);
  style?: unknown;
  [key: string]: unknown;
};

export const Platform = { OS: 'web' as const, select: <T>(spec: { web?: T; default?: T }) => spec.web ?? spec.default };

/** Props React Native understands and the DOM does not: dropped, so a rendered screen is not buried in warnings. */
const RN_ONLY = new Set([
  'accessibilityLabel',
  'accessibilityRole',
  'accessibilityState',
  'contentContainerStyle',
  'hitSlop',
  'numberOfLines',
  'testID',
]);

/** React Native styles are objects, or arrays of objects; the DOM takes one object, so the arrays are folded here. */
const domStyle = (style: unknown): object | undefined => {
  if (!style || typeof style !== 'object') return undefined;
  if (!Array.isArray(style)) return style as object;
  return Object.assign({}, ...style.map(domStyle).filter(Boolean));
};

const domProps = (rest: AnyProps): HTMLAttributes<HTMLElement> => {
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rest)) if (!RN_ONLY.has(key)) kept[key] = value;
  return kept as unknown as HTMLAttributes<HTMLElement>;
};

/** A primitive that renders its children in the given tag. */
const host = (tag: string) =>
  forwardRef(function Host({ children, style, ...rest }: AnyProps, ref: Ref<HTMLElement>) {
    return createElement(tag, { ...domProps(rest), style: domStyle(style), ref }, children as ReactNode);
  });

export const View = host('div');
export const ScrollView = host('div');
export const Text = host('span');
export const TextInput = host('input');
export const ActivityIndicator = () => createElement('span', { 'data-testid': 'loading' });
export const Image = ({ source }: AnyProps) => createElement('img', { src: (source as { uri?: string })?.uri ?? '' });
export const Pressable = ({ children, onPress, style, ...rest }: AnyProps) =>
  createElement(
    'button',
    { ...domProps(rest), style: domStyle(style), onClick: onPress as () => void },
    typeof children === 'function' ? (children as (p: { pressed: boolean }) => ReactNode)({ pressed: false }) : children,
  );
export const Linking = { openURL: async () => true, canOpenURL: async () => true };
export const StyleSheet = { create: <T>(s: T) => s, flatten: <T>(s: T) => s, absoluteFillObject: {} };
