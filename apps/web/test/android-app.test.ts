import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ANDROID_APPS, assetLinks } from '../src/lib/android-app.ts';

const androidDir = new URL('../../android/app/', import.meta.url);

test('the site vouches for the Android test app by its real package id', async () => {
  const gradle = await readFile(new URL('build.gradle', androidDir), 'utf8');
  const id = gradle.match(/applicationId '([^']+)'/)![1];
  const suffix = gradle.match(/applicationIdSuffix '([^']+)'/)![1];
  assert.ok(ANDROID_APPS.some(app => app.packageName === id + suffix));
  for (const link of assetLinks()) {
    assert.deepEqual(link.relation, ['delegate_permission/common.handle_all_urls']);
    assert.equal(link.target.namespace, 'android_app');
    for (const print of link.target.sha256_cert_fingerprints) assert.match(print, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  }
});

test('home-screen shortcuts point at the matching app and official site', async () => {
  for (const [variant, id] of [['pilot', 'com.fendoraworld.app.test'], ['release', 'com.fendoraworld.app']]) {
    const xml = await readFile(new URL(`src/${variant}/res/xml/shortcuts.xml`, androidDir), 'utf8');
    const packages = [...xml.matchAll(/targetPackage="([^"]+)"/g)].map(m => m[1]);
    const urls = [...xml.matchAll(/android:data="([^"]+)"/g)].map(m => new URL(m[1]));
    assert.equal(packages.length, 3);
    assert.ok(packages.every(name => name === id));
    assert.ok(urls.every(url => url.origin === 'https://fendoraworld.com'));
  }
});

test('the app declares the screens its browser library needs at launch', async () => {
  // Leaving out ManageDataLauncherActivity crashed 0.1.0 and 0.1.1 on every start.
  const manifest = await readFile(new URL('src/main/AndroidManifest.xml', androidDir), 'utf8');
  for (const name of ['LauncherActivity', 'ManageDataLauncherActivity', 'FocusActivity']) {
    assert.ok(manifest.includes(`android:name="com.google.androidbrowserhelper.trusted.${name}"`), name);
  }
});
