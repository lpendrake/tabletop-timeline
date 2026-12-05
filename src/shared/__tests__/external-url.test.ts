import { describe, it, expect } from 'vitest';
import { isExternalUrl } from '../external-url';

describe('isExternalUrl', () => {
  it('isExternalUrl accepts http, https and mailto URLs in any case', () => {
    expect(isExternalUrl('http://a.com')).toBe(true);
    expect(isExternalUrl('https://a.com')).toBe(true);
    expect(isExternalUrl('HTTPS://A.COM')).toBe(true);
    expect(isExternalUrl('mailto:a@b.com')).toBe(true);
    expect(isExternalUrl('MailTo:a@b.com')).toBe(true);
  });

  it('isExternalUrl rejects relative paths, file:, javascript: and empty strings', () => {
    expect(isExternalUrl('notes/a.md')).toBe(false);
    expect(isExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isExternalUrl('')).toBe(false);
  });
});
