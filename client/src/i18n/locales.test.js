import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import te from './locales/te.json';

function translationShape(value) {
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      typeof child === 'object' && child !== null ? translationShape(child) : typeof child,
    ]),
  );
}

describe('interface translations', () => {
  it('includes the persistent simulation warning in both supported languages', () => {
    expect(en.app.simulation).toBe('SIMULATION - NOT FOR CLINICAL USE');
    expect(te.app.simulation).toBe('SIMULATION - NOT FOR CLINICAL USE');
  });

  it('translates each connectivity state in both supported languages', () => {
    for (const language of [en, te]) {
      expect(language.app.checkingConnection).toEqual(expect.any(String));
      expect(language.app.serverUnavailable).toEqual(expect.any(String));
    }
  });

  it('provides matching top-level message groups in English and Telugu', () => {
    expect(Object.keys(te).sort()).toEqual(Object.keys(en).sort());
    expect(translationShape(te)).toEqual(translationShape(en));
  });
});
