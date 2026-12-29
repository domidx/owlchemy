#!/usr/bin/env bash
# Runs after "cap add android": icons, privacy setting and build number.
set -euo pipefail
cp -r assets/res/. android/app/src/main/res/
rm -f android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml
# keep app data out of Android cloud backup
sed -i 's/android:allowBackup="true"/android:allowBackup="false"/' android/app/src/main/AndroidManifest.xml
grep -q 'android:allowBackup="false"' android/app/src/main/AndroidManifest.xml
sed -i "s/versionCode 1$/versionCode ${BUILD_NUMBER:-1}/; s/versionName \"1.0\"/versionName \"0.1.${BUILD_NUMBER:-1}\"/" android/app/build.gradle
