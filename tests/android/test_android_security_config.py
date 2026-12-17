import unittest
import xml.etree.ElementTree as ET
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
ANDROID = ROOT / "android-rebunar" / "app" / "src" / "main"
ANDROID_NS = "{http://schemas.android.com/apk/res/android}"


class AndroidSecurityConfigTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = ET.parse(ANDROID / "AndroidManifest.xml").getroot()
        cls.application = cls.manifest.find("application")
        cls.kotlin = (
            ANDROID / "java" / "ru" / "rebunar" / "app" / "MainActivity.kt"
        ).read_text(encoding="utf-8")
        cls.readme = (ROOT / "android-rebunar" / "README.md").read_text(encoding="utf-8")

    def test_backup_is_disabled_and_cleartext_is_rejected(self):
        self.assertEqual(self.application.get(ANDROID_NS + "allowBackup"), "false")
        self.assertEqual(self.application.get(ANDROID_NS + "usesCleartextTraffic"), "false")

    def test_updater_permission_is_retained_for_native_update_flow(self):
        permissions = {
            item.get(ANDROID_NS + "name")
            for item in self.manifest.findall("uses-permission")
        }
        self.assertIn("android.permission.REQUEST_INSTALL_PACKAGES", permissions)
        self.assertIn("private fun installDownloadedUpdate", self.kotlin)

    def test_every_javascript_bridge_checks_trusted_application_origin(self):
        for bridge in ("AndroidBrowser", "AndroidContacts", "AndroidMediaGallery"):
            marker = f'}}, "{bridge}")'
            end = self.kotlin.find(marker)
            self.assertGreater(end, 0, f"Missing bridge {bridge}")
            start = self.kotlin.rfind("addJavascriptInterface", 0, end)
            self.assertGreaterEqual(start, 0, f"Missing declaration for {bridge}")
            block = self.kotlin[start:end]
            self.assertIn("if (!trustedAppPageLoaded) return", block, bridge)
        self.assertIn("private fun isTrustedAppUrl", self.kotlin)
        self.assertIn('uri.scheme == "https"', self.kotlin)
        self.assertIn('uri.host == APP_HOST', self.kotlin)
        self.assertIn('path == "/new" || path.startsWith("/new/")', self.kotlin)

    def test_third_party_cookies_are_disabled_in_both_webviews(self):
        self.assertEqual(
            self.kotlin.count("setAcceptThirdPartyCookies(webView, false)"), 1
        )
        self.assertEqual(
            self.kotlin.count("setAcceptThirdPartyCookies(view, false)"), 1
        )
        self.assertNotIn("setAcceptThirdPartyCookies(view, true)", self.kotlin)

    def test_file_access_stays_disabled(self):
        self.assertGreaterEqual(self.kotlin.count("allowFileAccess = false"), 2)

    def test_updater_selects_release_asset_and_checks_installed_signing_certificate(self):
        self.assertIn('it.optString("name") == "app-release.apk"', self.kotlin)
        self.assertNotIn('it.optString("name") == "app-debug.apk"', self.kotlin)
        self.assertIn('uri.host != "github.com"', self.kotlin)
        self.assertIn('"/aleksejdunicev43-cyber/Rebunar/releases/download/"', self.kotlin)
        self.assertIn("verifyDownloadedUpdate(uri)", self.kotlin)
        self.assertIn("installedSigners == downloadedSigners", self.kotlin)
        self.assertIn("downloaded.packageName != packageName", self.kotlin)

    def test_android_documentation_matches_native_bridge_implementation(self):
        for bridge in ("AndroidBrowser", "AndroidContacts", "AndroidMediaGallery"):
            self.assertIn(bridge, self.readme)
        self.assertIn("Third-party cookies are disabled in both WebViews", self.readme)
        self.assertIn("same package name and signing certificate", self.readme)


if __name__ == "__main__":
    unittest.main()
