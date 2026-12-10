package expo.modules.dynamicappicon

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Runs the startup repair right after an app update is installed, before the
 * user opens the app.
 *
 * 3.x disabled `MainActivity` while an alternate icon was selected, and 4.x
 * adds the manifest-enabled `<prefix>Default` alias. Until the app process
 * started, the launcher showed two entries and deep links to `MainActivity`
 * did not resolve. `MY_PACKAGE_REPLACED` is delivered only to the updated app
 * and is allowed for manifest receivers on every API level.
 *
 * Starting the process runs `Application.onCreate`, which already re-enables
 * `MainActivity` and plans the startup reconcile ([IconController.init]). This
 * receiver then applies the resulting background change at once, since no
 * activity is visible. When the state is already consistent (a 4.x to 4.x
 * update) nothing changes.
 */
class PackageReplacedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    // PackageManager calls run on the icon thread; keep the broadcast alive until they finish.
    val result = goAsync()
    try {
      IconController.repairAfterUpdate(context) { result.finish() }
    } catch (e: Exception) {
      Log.w(TAG, "Repair after update failed", e)
      result.finish()
    }
  }

  companion object {
    private const val TAG = "ExpoDynamicAppIcon"
  }
}
