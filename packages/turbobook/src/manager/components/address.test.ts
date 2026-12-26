import { expect, test } from 'vitest';

import { addressOf } from './address.tsx';

test('what is typed in the address bar is an address in the app, and never one of another host', () => {
  expect(addressOf('/growers')).toBe('/growers');
  expect(addressOf(' growers?country=nl#top ')).toBe('/growers?country=nl#top');
  expect(addressOf('')).toBe('/');
  expect(addressOf('https://example.com/growers?page=2#list')).toBe('/growers?page=2#list');
  expect(addressOf('https://example.com')).toBe('/');
  expect(addressOf('//example.com/growers')).toBe('/example.com/growers');
  expect(addressOf('/\\example.com')).toBe('/example.com');
  // A browser leaves a tab out of a URL.
  expect(addressOf('/\t/example.com')).toBe('/example.com');
  expect(addressOf('https://example.com//example.org')).toBe('/example.org');
  expect(addressOf('https://')).toBe('/');
  expect(addressOf('javascript:alert(1)')).toBe('/javascript:alert(1)');
});
