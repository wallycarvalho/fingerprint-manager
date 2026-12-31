import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readManifest = (target) =>
  JSON.parse(readFileSync(new URL(`../src/manifests/${target}.json`, import.meta.url), 'utf8'));

const chromeManifest = readManifest('chrome');
const firefoxManifest = readManifest('firefox');

test('both manifests are MV3 with the required permissions and popup', () => {
  for (const manifest of [chromeManifest, firefoxManifest]) {
    assert.ok(manifest.description.length <= 132, 'Chrome Web Store rejects descriptions over 132 characters');
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.name, 'Fingerprint Manager');
    assert.deepEqual(manifest.permissions, ['storage']);
    assert.equal(manifest.action.default_popup, 'popup/popup.html');
    assert.deepEqual(manifest.host_permissions, ['http://*/*', 'https://*/*']);
  }
});

test('detector runs in MAIN world at document_start and bridge in isolated world', () => {
  for (const manifest of [chromeManifest, firefoxManifest]) {
    const [mainWorld, bridge] = manifest.content_scripts;
    assert.deepEqual(mainWorld.js, ['main-world/detector.js']);
    assert.equal(mainWorld.world, 'MAIN');
    assert.equal(mainWorld.run_at, 'document_start');
    assert.deepEqual(bridge.js, ['isolated/bridge.js']);
    assert.equal(mainWorld.all_frames, true);
    assert.equal(bridge.all_frames, true);
    assert.equal(bridge.world, undefined);
    assert.equal(bridge.run_at, 'document_start');
  }
});

test('Chrome uses a module service worker, Firefox uses module background scripts', () => {
  assert.deepEqual(chromeManifest.background, {
    service_worker: 'background.js',
    type: 'module',
  });
  assert.deepEqual(firefoxManifest.background, {
    scripts: ['background.js'],
    type: 'module',
  });
  assert.equal(chromeManifest.minimum_chrome_version, '111');
  assert.equal(chromeManifest.browser_specific_settings, undefined);
});

test('Firefox manifest pins gecko id, version floor and no data collection', () => {
  assert.deepEqual(firefoxManifest.browser_specific_settings, {
    gecko: {
      id: 'fingerprint-manager@example.local',
      strict_min_version: '140.0',
      data_collection_permissions: { required: ['none'] },
    },
    // Android requires 142+ for data_collection_permissions, hence the split.
    gecko_android: { strict_min_version: '142.0' },
  });
});
