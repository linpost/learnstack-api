import { snippetAround } from './snippet.js';

describe('snippetAround', () => {
  it('returns short text whole', () => {
    expect(snippetAround('A closure keeps its scope.', 'closure')).toBe(
      'A closure keeps its scope.',
    );
  });

  it('centres on the first case-insensitive match and marks cut ends', () => {
    const text = `${'a'.repeat(200)} Closure ${'b'.repeat(200)}`;

    const snippet = snippetAround(text, 'closure');

    expect(snippet).toBe(`…${'a'.repeat(79)} Closure ${'b'.repeat(79)}…`);
  });

  it('starts at the beginning when only the title matched', () => {
    const text = 'x'.repeat(300);

    expect(snippetAround(text, 'closure')).toBe(`${'x'.repeat(87)}…`);
  });
});
