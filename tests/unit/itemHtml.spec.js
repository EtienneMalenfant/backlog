import { describe, it, expect } from 'vitest';
import { itemHtml } from '@/itemHtml';

describe('itemHtml', () => {
  it.each([
    ['bold and italic', 'A **bold** and *italic* text'],
    ['a line break', 'one\ntwo'],
    ['a list', 'A list:\n- first\n- second'],
    ['a numbered list', '1. first\n2. second'],
    ['a title', '# Title\ntext'],
    ['code', '`a < b`\n\n```\nx = 1\n```'],
    ['a table', '| a | b |\n|---|---|\n| 1 | 2 |'],
    ['a bare address', 'see https://example.com/a/b?c=d&e=f now'],
    ['a Markdown link', '[link](https://example.com/page)'],
    ['an address in brackets', '<https://example.com/page>'],
    ['a dangerous link', '[link](javascript:alert(1))'],
    ['HTML', '<script>alert(1)</script> <b>x</b>'],
    ['an unclosed emphasis', '2 * 3 * 4 and snake_case_name'],
    ['an emoji and accents', 'Été 😀 “quoted”'],
    ['no text', ''],
  ])('renders %s', (name, text) => {
    expect(itemHtml(text)).toMatchSnapshot();
  });
});
