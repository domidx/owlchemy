#!/usr/bin/env bash
# Runs after "cap add android": icons, privacy setting and build number.
set -euo pipefail
cp -r assets/res/. android/app/src/main/res/
rm -f android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml
# record when each reminder actually arrives (one added line in the notification plugin)
PUB=$(find node_modules/@capacitor/local-notifications/android -name TimedNotificationPublisher.kt)
sed -i 's/^\( *\)notificationManager.notify(id, notification)$/&\n\1context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE).edit().putString("delivered_$id", System.currentTimeMillis().toString()).apply()/' "$PUB"
grep -q 'delivered_$id' "$PUB"
# keep app data out of Android cloud backup
sed -i 's/android:allowBackup="true"/android:allowBackup="false"/' android/app/src/main/AndroidManifest.xml
grep -q 'android:allowBackup="false"' android/app/src/main/AndroidManifest.xml
# the version shown comes from package.json; versionCode must rise for updates to install
VERSION=$(node -p "require('./package.json').version")
sed -i "s/versionCode 1$/versionCode ${BUILD_NUMBER:-1}/; s/versionName \"1.0\"/versionName \"$VERSION\"/" android/app/build.gradle
