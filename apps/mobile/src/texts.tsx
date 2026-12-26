import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { SITE_TEXT_DEFAULTS } from '../../../packages/contracts/src/texts';
import { getPublicTexts } from './api';
import { loadTextsCache, saveTextsCache } from './storage';
import { mergeTexts } from './texts-merge';

export { mergeTexts };

/**
 * The app's words come from the same table the site's «النصوص» tab edits.
 *
 * Three layers, in the order a screen can use them:
 *  1. the sentences the app ships (SITE_TEXT_DEFAULTS, the same object the API answers from) - always present, so no
 *     screen is ever empty and no raw key like `about.title` can reach a patient;
 *  2. the last answer the API gave, kept on the device, so opening a screen does not wait for the network and does not
 *     flash the shipped wording first when the owner has changed it;
 *  3. a fresh read of GET /public/texts on every app start, which wins over both when it arrives.
 *
 * A failed read is not an error the patient sees: the cache or the shipped sentence stays on screen and the next
 * start tries again.
 */
export type TextSource = 'code' | 'cache' | 'api';

type TextsValue = {
  /** The sentence for a key: the owner's text, else the shipped one, else the key itself (never a blank label). */
  t: (key: string) => string;
  /** Where the words on screen came from right now; used by the preview build to show that the API answered. */
  source: TextSource;
  /** Re-read the API, for a screen that offers the patient a retry. */
  refresh: () => Promise<void>;
};

const fallback = (key: string) => SITE_TEXT_DEFAULTS[key] ?? key;

const TextsContext = createContext<TextsValue>({ t: fallback, source: 'code', refresh: async () => undefined });

export function TextsProvider({ children }: { children: ReactNode }) {
  const [texts, setTexts] = useState<Record<string, string>>(SITE_TEXT_DEFAULTS);
  const [source, setSource] = useState<TextSource>('code');

  const read = useCallback(async () => {
    const answer = await getPublicTexts();
    if (!answer.ok) return;
    const incoming = answer.data?.texts;
    if (!incoming || typeof incoming !== 'object') return;
    setTexts(mergeTexts(SITE_TEXT_DEFAULTS, incoming));
    setSource('api');
    void saveTextsCache(incoming);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const cached = await loadTextsCache();
      if (alive && cached) {
        setTexts(mergeTexts(SITE_TEXT_DEFAULTS, cached));
        setSource('cache');
      }
      await read();
    })();
    return () => {
      alive = false;
    };
  }, [read]);

  const t = useCallback((key: string) => texts[key] ?? fallback(key), [texts]);
  const value = useMemo<TextsValue>(() => ({ t, source, refresh: read }), [t, source, read]);

  return <TextsContext.Provider value={value}>{children}</TextsContext.Provider>;
}

export const useTexts = () => useContext(TextsContext);
