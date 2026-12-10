package expo.modules.dynamicappicon

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build

/** [ComponentStore] over PackageManager. Reads the activity list once per instance. */
internal class AndroidComponentStore(private val context: Context) : ComponentStore {
  private val pm: PackageManager = context.packageManager
  private val packageName: String = context.packageName

  private val manifestStates: Map<String, Boolean> by lazy {
    val flags = PackageManager.GET_ACTIVITIES or PackageManager.MATCH_DISABLED_COMPONENTS
    val info = if (Build.VERSION.SDK_INT >= 33) {
      pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(flags.toLong()))
    } else {
      @Suppress("DEPRECATION")
      pm.getPackageInfo(packageName, flags)
    }
    info.activities?.associate { it.name to it.enabled } ?: emptyMap()
  }

  override fun exists(className: String) = manifestStates.containsKey(className)

  override fun manifestEnabled(className: String) = manifestStates[className] ?: false

  override fun setting(className: String): Setting =
    when (pm.getComponentEnabledSetting(ComponentName(packageName, className))) {
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> Setting.ENABLED
      PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> Setting.DEFAULT
      else -> Setting.DISABLED
    }

  fun apply(change: ComponentChange) {
    val state = when (change.setting) {
      Setting.DEFAULT -> PackageManager.COMPONENT_ENABLED_STATE_DEFAULT
      Setting.ENABLED -> PackageManager.COMPONENT_ENABLED_STATE_ENABLED
      Setting.DISABLED -> PackageManager.COMPONENT_ENABLED_STATE_DISABLED
    }
    pm.setComponentEnabledSetting(
      ComponentName(packageName, change.className),
      state,
      PackageManager.DONT_KILL_APP,
    )
  }
}

/** Plugin-written registry in the app manifest's `<meta-data>`. */
internal object ManifestRegistry {
  const val KEY_MAIN_ACTIVITY = "expo.modules.dynamicappicon.MAIN_ACTIVITY"
  const val KEY_ALIAS_PREFIX = "expo.modules.dynamicappicon.ALIAS_PREFIX"
  const val KEY_ICONS = "expo.modules.dynamicappicon.ICONS"
  const val KEY_RETIRED = "expo.modules.dynamicappicon.RETIRED_ICONS"
  const val KEY_MOVE_SHORTCUTS = "expo.modules.dynamicappicon.MOVE_SHORTCUTS"
  const val KEY_THEME_LIGHT = "expo.modules.dynamicappicon.THEME_LIGHT"
  const val KEY_THEME_DARK = "expo.modules.dynamicappicon.THEME_DARK"

  data class Registry(
    val config: IconConfig,
    val moveShortcuts: Boolean,
    /** Plugin option `android.followSystemTheme`: followed until the app changes it at runtime. */
    val themeDefault: ThemeIcons? = null,
  )

  // Values are read with get()?.toString(): aapt turns values such as "true" into booleans.

  /** `null` when the plugin did not set up this app (no prebuild, or no Android icons). */
  fun read(context: Context): Registry? = try {
    val pm = context.packageManager
    val appInfo = if (Build.VERSION.SDK_INT >= 33) {
      pm.getApplicationInfo(
        context.packageName,
        PackageManager.ApplicationInfoFlags.of(PackageManager.GET_META_DATA.toLong()),
      )
    } else {
      @Suppress("DEPRECATION")
      pm.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    }
    val meta = appInfo.metaData
    val prefix = meta?.get(KEY_ALIAS_PREFIX)?.toString()
    val main = meta?.get(KEY_MAIN_ACTIVITY)?.toString()
    if (meta == null || prefix.isNullOrEmpty() || main.isNullOrEmpty()) {
      null
    } else {
      Registry(
        IconConfig(
          mainActivity = main,
          aliasPrefix = prefix,
          icons = split(meta.get(KEY_ICONS)?.toString()),
          retired = split(meta.get(KEY_RETIRED)?.toString()),
        ),
        moveShortcuts = // aapt stores "false" as a boolean, so compare the string form.
        meta.get(KEY_MOVE_SHORTCUTS)?.toString() != "false",
        themeDefault = themeDefault(meta.get(KEY_THEME_LIGHT)?.toString(), meta.get(KEY_THEME_DARK)?.toString()),
      )
    }
  } catch (e: Exception) {
    null
  }

  private fun themeDefault(light: String?, dark: String?): ThemeIcons? =
    if (light.isNullOrEmpty() || dark.isNullOrEmpty()) null else ThemeIcons(light, dark)

  private fun split(value: String?) =
    value?.split(',')?.map { it.trim() }?.filter { it.isNotEmpty() } ?: emptyList()
}
