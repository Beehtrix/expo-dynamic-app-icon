package expo.modules.dynamicappicon

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.util.Log

/**
 * Trampoline activity for notification taps (kept for compatibility).
 *
 * Since 4.0 `MainActivity` is never disabled, so libraries such as Notifee can
 * target `MainActivity` directly again. Apps that point `launchActivity` at
 * this class keep working: it forwards to the launcher entry that is enabled
 * now, preserving extras and data.
 */
class NotificationLauncherActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        try {
            val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
            if (launchIntent != null) {
                intent?.extras?.let { launchIntent.putExtras(it) }
                intent?.data?.let { launchIntent.data = it }
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                startActivity(launchIntent)
            } else {
                Log.w(TAG, "No launch intent found for $packageName")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error forwarding notification open", e)
        }
        finish()
    }

    companion object {
        private const val TAG = "ExpoDynamicAppIcon"
    }
}
