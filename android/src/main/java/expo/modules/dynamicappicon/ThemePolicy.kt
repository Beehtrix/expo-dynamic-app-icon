package expo.modules.dynamicappicon

/**
 * Pure decision logic for "follow the system theme" (Android). Like
 * [IconReconciler] it has no Android dependencies, so it runs in JVM tests.
 *
 * The policy is edge-triggered: it acts only when the night mode it sees
 * differs from the one it last acted on (or right after following was turned
 * on). An icon picked with `setAppIcon(name, { keepFollowingTheme: true })`
 * therefore stays until the next theme flip instead of being reverted the
 * next time the app goes to the background.
 */

/** The icon for each system theme. Names are icon names or [DEFAULT_ICON]. */
data class ThemeIcons(val light: String, val dark: String) {
  fun target(night: Boolean) = if (night) dark else light
}

/** What the app stored at runtime with `setThemeIcons`. */
sealed class ThemeSetting {
  /** Never set at runtime: use the plugin's `android.followSystemTheme` default. */
  object Unset : ThemeSetting()

  /** Turned off (with `setThemeIcons(null)` or by `setAppIcon`). */
  object Off : ThemeSetting()

  data class On(val icons: ThemeIcons) : ThemeSetting()
}

data class ThemeDecision(
  /** Pending change to store. */
  val pending: PendingChange?,
  /** `true` when [pending] differs from the stored one (store it and emit `"pending"`). */
  val pendingChanged: Boolean,
  /** Night mode to remember as handled; `null` = forget (act on the next check). */
  val lastNight: Boolean?,
)

object ThemePolicy {
  /**
   * The icons to follow now, or `null` when following is off. A setting that
   * names an icon this build no longer has counts as off.
   */
  fun effective(setting: ThemeSetting, buildDefault: ThemeIcons?, config: IconConfig): ThemeIcons? {
    val icons = when (setting) {
      ThemeSetting.Unset -> buildDefault
      ThemeSetting.Off -> null
      is ThemeSetting.On -> setting.icons
    } ?: return null
    return icons.takeIf { config.isIcon(it.light) && config.isIcon(it.dark) }
  }

  /**
   * Decide what to queue for the night mode [night].
   *
   * - Following off: nothing changes; the handled night mode is forgotten.
   * - Same night mode as last handled: nothing changes.
   * - Otherwise the theme's icon is queued with apply mode `background`
   *   (never applied in the foreground), or a waiting change is cancelled
   *   when the launcher already shows that icon.
   */
  fun decide(
    following: ThemeIcons?,
    night: Boolean,
    lastNight: Boolean?,
    current: String,
    pending: PendingChange?,
  ): ThemeDecision {
    if (following == null) return ThemeDecision(pending, false, null)
    if (lastNight == night) return ThemeDecision(pending, false, night)
    val target = following.target(night)
    return when {
      pending?.target == target -> ThemeDecision(pending, false, night)
      target == current -> ThemeDecision(null, pending != null, night)
      else -> ThemeDecision(PendingChange(target, ApplyMode.BACKGROUND), true, night)
    }
  }
}
