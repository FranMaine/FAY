import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ prisma: {} }));

import { endpointValido } from '../push';

describe('endpointValido', () => {
  it('acepta los servicios de push de los navegadores', () => {
    expect(endpointValido('https://web.push.apple.com/abc')).toBe(true);
    expect(endpointValido('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(endpointValido('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
  });
  it('rechaza cualquier otra dirección', () => {
    expect(endpointValido('http://web.push.apple.com/abc')).toBe(false);
    expect(endpointValido('https://push.apple.com.ejemplo.com/abc')).toBe(false);
    expect(endpointValido('https://localhost/abc')).toBe(false);
    expect(endpointValido('no es una url')).toBe(false);
  });
});
