import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, normalizeSettings } from '../core/settings.mjs';

test('English is the default language for new installs and invalid values', () => {
  assert.equal(DEFAULT_SETTINGS.language, 'en');
  assert.equal(normalizeSettings({}).language, 'en');
  assert.equal(normalizeSettings({ language: 'fr' }).language, 'en');
});

test('a saved Thai choice is kept', () => {
  assert.equal(normalizeSettings({ language: 'th' }).language, 'th');
});

test('checkForUpdates defaults to true and keeps only booleans', () => {
  assert.equal(DEFAULT_SETTINGS.checkForUpdates, true);
  assert.equal(normalizeSettings({}).checkForUpdates, true);
  assert.equal(normalizeSettings({ checkForUpdates: false }).checkForUpdates, false);
  assert.equal(normalizeSettings({ checkForUpdates: 'no' }).checkForUpdates, true);
});
