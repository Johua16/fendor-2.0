// The Android apps (apps/android) allowed to open Fendora full screen and to
// handle fendoraworld.com links.  Fingerprints are public: they are the SHA-256
// of each app's signing certificate, not the key.  Add the Play Store app here
// when it has a Play signing certificate, and remove the test app after launch.
export const ANDROID_APPS = [
  {
    packageName: 'com.fendoraworld.app.test',
    fingerprints: ['08:45:5E:9A:F3:05:A4:7B:A8:21:9C:7E:38:76:F0:46:65:0B:E5:E8:46:BB:BA:CB:DF:AB:D7:F0:30:31:6D:9C']
  }
];

export const assetLinks = () => ANDROID_APPS.map(app => ({
  relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: app.packageName, sha256_cert_fingerprints: app.fingerprints }
}));
