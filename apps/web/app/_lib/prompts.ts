/**
 * One prompt at a time on a phone.
 *
 * The site can offer an app install two ways: the owner's announcement bar (his words, from the admin panel) and the
 * built-in install sheet that appears after a real booking and carries the browser's own install button. On a phone
 * they used to stack. The sheet has the action, so it wins: while it is on screen the bar steps aside and comes back
 * when the sheet is gone. The flag lives in this module as well as in an event, so a component that mounts late still
 * reads the current state instead of missing the message.
 */
export const INSTALL_PROMPT_EVENT = 'motobas:install-prompt';

let installOfferVisible = false;

export function setInstallOfferVisible(visible: boolean) {
  installOfferVisible = visible;
  try {
    window.dispatchEvent(new CustomEvent(INSTALL_PROMPT_EVENT, { detail: { visible } }));
  } catch {
    /* ignore */
  }
}

export const isInstallOfferVisible = () => installOfferVisible;
