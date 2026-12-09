package expo.modules.dynamicappicon

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.util.Log
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ExpoDynamicAppIconModule : Module() {

    override fun definition() = ModuleDefinition {
        Name("ExpoDynamicAppIcon")

        // [C1] Keep as synchronous Function on Android — the icon change is deferred to
        // onPause/onDestroy by design. The JS async wrapper resolves this immediately.
        // On iOS, AsyncFunction is used because the icon change happens inline.
        Function("setAppIcon") { name: String?, isInBackground: Boolean? ->
            val iconName = name?.takeIf { it.isNotEmpty() }
            val pkgName: String
            val pkgManager: PackageManager
            try {
                pkgName = context.packageName
                pkgManager = currentActivity.packageManager
            } catch (e: Exception) {
                Log.e(TAG, "Error in setAppIcon", e)
                throw CodedException("ERR_NO_ACTIVITY", "Cannot change the app icon without a foreground activity: ${e.message}", e)
            }

            val targetIcon = if (iconName == null) {
                "$pkgName.MainActivity"
            } else {
                "$pkgName.MainActivity$iconName"
            }

            // Reject names that have no activity-alias (typo, iOS-only icon, missing prebuild)
            // instead of reporting success and silently doing nothing later.
            if (iconName != null && !hasActivity(pkgManager, pkgName, targetIcon)) {
                throw CodedException(
                    "ERR_ICON_NOT_FOUND",
                    "No Android icon named \"$iconName\". Check the plugin config (the icon needs an \"android\" entry) and rebuild the app.",
                    null
                )
            }

            try {
                synchronized(IconState) {
                    IconState.packageName = pkgName
                    IconState.pm = pkgManager
                    IconState.isInBackground = isInBackground ?: true

                    // Skip if already set to the same icon
                    val currentEnabled = getEnabledLauncherActivity(pkgManager, pkgName)
                    if (currentEnabled == targetIcon) {
                        IconState.shouldChangeIcon = false
                    } else {
                        IconState.icon = targetIcon
                        IconState.shouldChangeIcon = true
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error in setAppIcon", e)
                throw CodedException("ERR_ICON_CHANGE", "Failed to queue the icon change: ${e.message}", e)
            }

            return@Function iconName ?: "DEFAULT"
        }

        Function("getAppIcon") {
            try {
                val pkgName = context.packageName
                val pm = currentActivity.packageManager
                val enabledActivity = getEnabledLauncherActivity(pm, pkgName)

                if (enabledActivity.isEmpty() || enabledActivity == "$pkgName.MainActivity") {
                    return@Function "DEFAULT"
                }

                val parts = enabledActivity.split(".MainActivity")
                return@Function if (parts.size > 1 && parts.last().isNotEmpty()) {
                    parts.last()
                } else {
                    "DEFAULT"
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error in getAppIcon", e)
                return@Function "DEFAULT"
            }
        }
    }

    /**
     * Query the PackageManager for the currently enabled launcher activity.
     * This reflects actual system state, not module-internal state.
     */
    private fun getEnabledLauncherActivity(pm: PackageManager, packageName: String): String {
        return try {
            val packageInfo = pm.getPackageInfo(
                packageName,
                PackageManager.GET_ACTIVITIES or PackageManager.MATCH_DISABLED_COMPONENTS
            )
            // [I3] Prefer explicitly enabled components over default-enabled ones
            val mainActivityPrefix = "$packageName.MainActivity"
            val explicitlyEnabled = packageInfo.activities?.firstOrNull { activityInfo ->
                val componentName = ComponentName(packageName, activityInfo.name)
                val state = pm.getComponentEnabledSetting(componentName)
                state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED &&
                    activityInfo.name.startsWith(mainActivityPrefix)
            }
            if (explicitlyEnabled != null) {
                return explicitlyEnabled.name
            }
            // Fall back to default-enabled activities
            packageInfo.activities?.firstOrNull { activityInfo ->
                val componentName = ComponentName(packageName, activityInfo.name)
                val state = pm.getComponentEnabledSetting(componentName)
                state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT &&
                    activityInfo.enabled &&
                    activityInfo.name.startsWith(mainActivityPrefix)
            }?.name ?: "$packageName.MainActivity"
        } catch (e: Exception) {
            "$packageName.MainActivity"
        }
    }

    private fun hasActivity(pm: PackageManager, packageName: String, className: String): Boolean {
        return try {
            val packageInfo = pm.getPackageInfo(
                packageName,
                PackageManager.GET_ACTIVITIES or PackageManager.MATCH_DISABLED_COMPONENTS
            )
            packageInfo.activities?.any { it.name == className } == true
        } catch (e: Exception) {
            false
        }
    }

    private val context: Context
        get() = requireNotNull(appContext.reactContext) { "React Application Context is null" }

    private val currentActivity
        get() = requireNotNull(appContext.activityProvider?.currentActivity)

    companion object {
        private const val TAG = "ExpoDynamicAppIcon"
    }
}
