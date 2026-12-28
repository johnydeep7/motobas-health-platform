import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { WHATSAPP_TEMPLATE_DEFAULTS } from '@motobas/contracts';
import { useWhatsappTemplates } from '../../app/_lib/whatsapp-client';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

// The panel's screens run in the browser, so they read the templates themselves: the shipped sentence first, the
// panel's words as soon as the answer lands.

function Probe() {
  const templates = useWhatsappTemplates();
  return <p data-testid="confirm">{templates.deskConfirm}</p>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the templates a client screen reads', () => {
  it('draws the shipped sentence first and the panel words after the read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ templates: { deskConfirm: 'من اللوحة {name}' } }), { status: 200 })),
    );
    render(<Probe />);
    expect(screen.getByTestId('confirm').textContent).toBe(WHATSAPP_TEMPLATE_DEFAULTS.deskConfirm);
    await waitFor(() => expect(screen.getByTestId('confirm').textContent).toBe('من اللوحة {name}'));
  });
});
