import { describe, it, expect } from 'vitest';
import path from 'path';
import { resolveAppFile } from '@/io/appProtocol';

const folder = path.resolve('/app/renderer');

describe('appProtocol', () => {
  it('finds the files of the page', () => {
    expect(resolveAppFile(folder, 'app://./index.html')).to.equal(path.join(folder, 'index.html'));
    expect(resolveAppFile(folder, 'app://./assets/a%20b.js?v=1#x')).to.equal(path.join(folder, 'assets', 'a b.js'));
  });

  it('refuses files outside the folder', () => {
    ['app://./..%2Fmain/background.js', 'app://./%2e%2e%2f%2e%2e%2fetc/passwd', 'app://./..%2Frenderer2/a.js'].forEach((url) => {
      expect(resolveAppFile(folder, url)).to.equal(null);
    });
  });

  it('refuses an address that cannot be decoded', () => {
    expect(resolveAppFile(folder, 'app://./%E0%A4%A')).to.equal(null);
  });
});
