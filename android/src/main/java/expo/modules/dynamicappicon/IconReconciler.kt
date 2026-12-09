package expo.modules.dynamicappicon

/**
 * Pure decision logic for Android icon switching. It has no Android
 * dependencies so it can be unit tested on the JVM; [AndroidComponentStore]
 * connects it to PackageManager.
 *
 * Design (4.0):
 * - `MainActivity` is never disabled. It has no launcher intent filter.
 * - The launcher entry is an `<activity-alias>`: `<prefix>Default` (manifest
 *   enabled) for the primary icon, `<prefix><Name>` (manifest disabled) for
 *   each alternate icon, and `<prefix><Name>` for retired names (manifest
 *   disabled, primary icon art) so users of a renamed icon keep an entry.
 * - Switching only toggles aliases: enable the target first, then turn the
 *   others off, so there is never a moment with zero launcher entries.
 * - Components are returned to their manifest default whenever that already
 *   gives the wanted state, so as little state as possible persists across
 *   app updates.
 */

const val DEFAULT_ICON = "DEFAULT"

enum class Setting { DEFAULT, ENABLED, DISABLED }

enum class ApplyMode(val jsName: String) {
  BACKGROUND("background"),
  NEXT_LAUNCH("nextLaunch"),
  NOW("now");

  companion object {
    fun fromJs(value: String?): ApplyMode? = values().firstOrNull { it.jsName == value }
  }
}

/** A change waiting to be applied. `target` is an icon name or [DEFAULT_ICON]. */
data class PendingChange(val target: String, val mode: ApplyMode)

/** Read access to component state. Implemented over PackageManager and in tests. */
interface ComponentStore {
  /** `false` when the component is not in the installed manifest. */
  fun exists(className: String): Boolean
  fun manifestEnabled(className: String): Boolean
  fun setting(className: String): Setting
}

data class IconConfig(
  val mainActivity: String,
  val aliasPrefix: String,
  /** Alternate icon names available on Android, in config order. */
  val icons: List<String>,
  /** Names of removed icons whose aliases are kept so selected users keep an entry. */
  val retired: List<String> = emptyList(),
) {
  val defaultAlias: String get() = aliasFor(DEFAULT_ICON)

  fun aliasFor(name: String): String =
    if (name == DEFAULT_ICON) "${aliasPrefix}Default" else "$aliasPrefix$name"

  /** Every launcher alias this module manages: default, icons, retired. */
  val launcherAliases: List<String>
    get() = listOf(defaultAlias) + icons.map { aliasFor(it) } + retired.map { aliasFor(it) }

  fun isIcon(name: String) = name == DEFAULT_ICON || icons.contains(name)
}

/** Set [className] to [setting]; [on] is whether the component is enabled afterwards. */
data class ComponentChange(val className: String, val setting: Setting, val on: Boolean)

data class StartupPlan(
  /** Safe in the foreground: only turns components on. Apply in order. */
  val enableNow: List<ComponentChange>,
  /** Pending change to store after startup (`null` = none). */
  val pending: PendingChange?,
)

class IconReconciler(private val config: IconConfig) {

  fun isOn(store: ComponentStore, className: String): Boolean =
    when (store.setting(className)) {
      Setting.ENABLED -> true
      Setting.DISABLED -> false
      Setting.DEFAULT -> store.manifestEnabled(className)
    }

  private fun existingLaunchers(store: ComponentStore) =
    config.launcherAliases.filter { store.exists(it) }

  /** Launcher aliases that are on now. */
  fun enabledLaunchers(store: ComponentStore): List<String> =
    existingLaunchers(store).filter { isOn(store, it) }

  /**
   * The icon the launcher shows. With more than one entry on (an upgrade from
   * 3.x, or a switch that is half done), an explicitly enabled alternate wins
   * over the default, and the default over a retired name.
   */
  fun current(store: ComponentStore): String {
    val enabled = enabledLaunchers(store).toSet()
    config.icons.firstOrNull { name ->
      val alias = config.aliasFor(name)
      alias in enabled && store.setting(alias) == Setting.ENABLED
    }?.let { return it }
    config.icons.firstOrNull { config.aliasFor(it) in enabled }?.let { return it }
    return DEFAULT_ICON
  }

  /** `true` when exactly one non-retired launcher alias is on and it matches [current]. */
  fun isClean(store: ComponentStore): Boolean {
    val enabled = enabledLaunchers(store)
    return enabled.size == 1 && enabled[0] == config.aliasFor(current(store)) &&
      (current(store) == DEFAULT_ICON || config.icons.contains(current(store)))
  }

  private fun settingFor(store: ComponentStore, className: String, on: Boolean): Setting {
    val manifest = store.manifestEnabled(className)
    return when {
      on && manifest -> Setting.DEFAULT
      on -> Setting.ENABLED
      manifest -> Setting.DISABLED
      else -> Setting.DEFAULT
    }
  }

  private fun change(store: ComponentStore, className: String, on: Boolean): ComponentChange? {
    if (!store.exists(className)) return null
    if (isOn(store, className) == on) return null
    return ComponentChange(className, settingFor(store, className, on), on)
  }

  /** Turn `MainActivity` back on if an older version (3.x) disabled it. */
  fun mainActivityRepair(store: ComponentStore): ComponentChange? =
    change(store, config.mainActivity, true)

  /**
   * Changes that switch the launcher to [target]: `MainActivity` on, the
   * target alias on, then every other launcher alias off. Empty when the
   * launcher already shows only [target].
   */
  fun planApply(store: ComponentStore, target: String): List<ComponentChange> {
    require(config.isIcon(target)) { "Unknown icon $target" }
    val targetAlias = config.aliasFor(target)
    val changes = mutableListOf<ComponentChange>()
    mainActivityRepair(store)?.let(changes::add)
    change(store, targetAlias, true)?.let(changes::add)
    for (alias in existingLaunchers(store)) {
      if (alias == targetAlias) continue
      change(store, alias, false)?.let(changes::add)
    }
    return changes
  }

  /**
   * Decide what to do when the process starts. Only enables happen now; any
   * entry that has to go away is removed later by applying the returned
   * pending change in the background, because disabling a launcher entry in
   * the foreground can close the app's task.
   */
  fun planStartup(store: ComponentStore, stored: PendingChange?): StartupPlan {
    val enableNow = mutableListOf<ComponentChange>()
    mainActivityRepair(store)?.let(enableNow::add)

    val pending = stored?.takeIf { config.isIcon(it.target) }
    if (pending != null && pending.mode == ApplyMode.NEXT_LAUNCH) {
      // The next launch is now: show the new entry, drop the old one in the background.
      change(store, config.aliasFor(pending.target), true)?.let(enableNow::add)
      return StartupPlan(enableNow, PendingChange(pending.target, ApplyMode.BACKGROUND))
    }
    if (pending != null) {
      // A background (or interrupted "now") change survived process death: apply it later.
      // If no entry is on at all (state left by another library), show the target now.
      if (enabledLaunchers(store).isEmpty()) {
        change(store, config.aliasFor(pending.target), true)?.let(enableNow::add)
      }
      return StartupPlan(enableNow, PendingChange(pending.target, ApplyMode.BACKGROUND))
    }

    val enabled = enabledLaunchers(store)
    if (enabled.isEmpty()) {
      // Never leave the app without a launcher entry.
      change(store, config.defaultAlias, true)?.let(enableNow::add)
      return StartupPlan(enableNow, null)
    }
    val current = current(store)
    if (enabled.size == 1 && enabled[0] == config.aliasFor(current)) {
      return StartupPlan(enableNow, null)
    }
    // Duplicates (3.x upgrade) or only a retired entry: settle on `current`.
    change(store, config.aliasFor(current), true)?.let(enableNow::add)
    return StartupPlan(enableNow, PendingChange(current, ApplyMode.BACKGROUND))
  }
}
