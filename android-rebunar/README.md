# Rebunar Android

This is the Android shell for the existing Rebunar web application.

## Architecture and security

- The APK loads the existing application at https://rebunar.pythonanywhere.com/new.
- Authentication, API requests, database records and Matrix integration remain on the existing server.
- The APK does not contain the database, Flask secret key, passwords, or backend credentials.
- The main WebView accepts only the exact HTTPS Rebunar application route. Other HTTP(S) links open in the separate built-in browser.
- JavaScript is enabled for the application. The main WebView exposes the native bridges `AndroidBrowser`, `AndroidContacts` and `AndroidMediaGallery`; calls are accepted only while the trusted HTTPS application route is loaded. The separate built-in browser exposes no native JavaScript bridges.
- Third-party cookies are disabled in both WebViews. Mixed HTTP content and file access are disabled. Content-URI access remains enabled for Android's file picker and media selection.
- Android Safe Browsing is enabled where supported. SSL errors are always cancelled.
- Android application backup is disabled. User accounts and application data remain on the existing server.
- The updater downloads only the signed `app-release.apk` asset from this repository's GitHub Releases. Before opening the installer, it checks that the downloaded APK has the same package name and signing certificate as the installed app. A mismatch cancels the update.
- The `REQUEST_INSTALL_PACKAGES` permission is used only for the user-confirmed in-app update flow. Android still controls the final installation prompt.

## Updates

Web UI changes appear after the updated frontend build has been deployed to PythonAnywhere. A GitHub commit alone does not publish files to the live server. Native Android changes require a new APK.

## Build

The GitHub Actions workflow builds and signs the release APK, verifies its signature and bundled frontend commit, and uploads it as an artifact. Install only an APK from a trusted Rebunar GitHub Actions artifact or release.

## Limitations

- The application requires an internet connection; this version is not an offline client.
- The WebView uses the server's existing session cookies. Server-side cookie and CSRF behavior must be tested on a real device.
- The APK does not add Bluetooth Mesh functionality. That remains a separate prototype until integrated deliberately.
