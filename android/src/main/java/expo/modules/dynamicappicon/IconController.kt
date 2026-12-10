package expo.modules.dynamicappicon

import android.app.Activity
import android.app.Application
import android.content.ComponentCallbacks
import android.content.ComponentName
import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.util.concurrent.Executors

/** Error with one of the JS `IconErrorCode` values. */
internal class IconChangeException(val code: String, message: String, cause: Throwable? = null) :
  Exception(message, cause)

/**
 * Process-wide icon switching. All PackageManager work runs on one background
 * thread, so calls from JS and lifecycle-triggered applies never overlap and
 * never block the JS or UI thread. The pending change lives in
 * SharedPreferences and survives process death.
 */
internal object IconController {
  private const val TAG = "ExpoDynamicAppIcon"
  private const val PREFS = "expo.modules.dynamicappicon"
  private const val KEY_TARGET = "pending_target"
  private const val KEY_MODE = "pending_mode"
  private const val KEY_THEME = "theme_mode"
  private const val KEY_THEME_LIGHT = "theme_light"
  private const val KEY_THEME_DARK = "theme_dark"
  private const val KEY_THEME_LAST_NIGHT = "theme_last_night"

  /**
   * Wait this long after the last activity stops before applying. Short trips
   * to the camera, a photo picker or a browser sign-in come back within it.
   */
  private const val BACKGROUND_DELAY_MS = 1500L

  private val executor = Executors.newSingleThreadExecutor { runnable ->
    Thread(runnable, "ExpoDynamicAppIcon").apply { isDaemon = true }
  }
  private val mainHandler = Handler(Looper.getMainLooper())

  @Volatile private var appContext: Context? = null
  @Volatile private var registry: ManifestRegistry.Registry? = null
  @Volatile private var startedActivities = 0
  @Volatile private var lifecycleRegistered = false

  /** Receives `onIconChange` payloads; set by the module while it is alive. */
  @Volatile var eventSink: ((Map<String, Any?>) -> Unit)? = null

  private val backgroundApply = Runnable {
    if (startedActivities == 0) {
      executor.execute {
        // Catch a theme flip that happened while the app was open, then apply.
        reconcileThemeSafely(night = null)
        applyPendingSafely(onlyMode = ApplyMode.BACKGROUND)
      }
    }
  }

  // ---------------------------------------------------------------- startup

  /** Called from `Application.onCreate` (and lazily by the module). Safe to call twice. */
  @Synchronized
  fun init(context: Context) {
    if (appContext != null) return
    val app = context.applicationContext
    appContext = app
    registry = ManifestRegistry.read(app)

    if (app is Application && !lifecycleRegistered) {
      app.registerActivityLifecycleCallbacks(lifecycleCallbacks)
      app.registerComponentCallbacks(configurationCallbacks)
      lifecycleRegistered = true
    }

    val reg = registry ?: return
    // Re-enable MainActivity before the first activity is created: 3.x disabled
    // it while an alternate icon was active, which breaks explicit intents and
    // makes AppCompat recreate the activity in a loop on night-mode changes.
    try {
      val store = AndroidComponentStore(app)
      IconReconciler(reg.config).mainActivityRepair(store)?.let {
        store.apply(it)
        Log.i(TAG, "Re-enabled ${it.className} (left disabled by an older version)")
      }
    } catch (e: Exception) {
      Log.w(TAG, "Could not check MainActivity", e)
    }
    executor.execute { startupSafely() }
  }

  private fun startupSafely() {
    try {
      val app = appContext ?: return
      val reg = registry ?: return
      val store = AndroidComponentStore(app)
      val plan = IconReconciler(reg.config).planStartup(store, readPending())
      for (change in plan.enableNow) store.apply(change)
      writePending(plan.pending)
      if (plan.enableNow.isNotEmpty() || plan.pending != null) {
        Log.i(TAG, "Startup: enabled ${plan.enableNow.map { it.className }}, pending ${plan.pending}")
      }
    } catch (e: Exception) {
      Log.w(TAG, "Startup reconcile failed", e)
    }
    reconcileThemeSafely(night = null)
  }

  /**
   * Called by [PackageReplacedReceiver] after an app update. [init] (normally
   * already run by `Application.onCreate`) re-enables `MainActivity` and queues
   * the startup reconcile; this queues, after it on the same thread, applying
   * its background change right away when no activity is visible, so the
   * launcher shows one entry without the user opening the app. [onDone] is
   * always called, on the icon thread.
   */
  fun repairAfterUpdate(context: Context, onDone: () -> Unit) {
    init(context)
    executor.execute {
      try {
        if (startedActivities == 0) {
          applyPendingSafely(onlyMode = ApplyMode.BACKGROUND)
        }
      } finally {
        onDone()
      }
    }
  }

  // ------------------------------------------------------------- lifecycle

  private val lifecycleCallbacks = object : Application.ActivityLifecycleCallbacks {
    override fun onActivityStarted(activity: Activity) {
      val wasInBackground = startedActivities == 0
      startedActivities++
      mainHandler.removeCallbacks(backgroundApply)
      if (wasInBackground) {
        // Back in the foreground: notice a theme flip that happened while the
        // process was cached. Only queues; nothing is applied in the foreground.
        executor.execute { reconcileThemeSafely(night = null) }
      }
    }

    override fun onActivityStopped(activity: Activity) {
      startedActivities = maxOf(0, startedActivities - 1)
      // A configuration change (rotation, locale, dark mode) stops and restarts
      // the activity; that is not leaving the app.
      if (startedActivities == 0 && !activity.isChangingConfigurations) {
        mainHandler.removeCallbacks(backgroundApply)
        mainHandler.postDelayed(backgroundApply, BACKGROUND_DELAY_MS)
      }
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
    override fun onActivityResumed(activity: Activity) {}
    override fun onActivityPaused(activity: Activity) {}
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
    override fun onActivityDestroyed(activity: Activity) {}
  }

  /** System theme changes reach the Application even when no activity handles them. */
  private val configurationCallbacks = object : ComponentCallbacks {
    override fun onConfigurationChanged(newConfig: Configuration) {
      val night = isNight(newConfig)
      executor.execute { reconcileThemeSafely(night) }
    }

    override fun onLowMemory() {}
  }

  // ------------------------------------------------------------- JS calls

  fun isConfigured(): Boolean = registry != null

  fun availableIcons(): List<String> = registry?.config?.icons ?: emptyList()

  /** Runs [block] on the icon thread and hands its result or error to the callbacks. */
  fun <T> run(block: () -> T, onResult: (T) -> Unit, onError: (IconChangeException) -> Unit) {
    executor.execute {
      try {
        onResult(block())
      } catch (e: IconChangeException) {
        onError(e)
      } catch (e: Exception) {
        onError(IconChangeException("ANDROID_FAILED", e.message ?: e.toString(), e))
      }
    }
  }

  private fun requireRegistry(): ManifestRegistry.Registry =
    registry ?: throw IconChangeException(
      "NOT_CONFIGURED",
      "This build has no Android icons from @howincodes/expo-dynamic-app-icon. Add icons with an \"android\" entry to the plugin config, run npx expo prebuild and rebuild the app.",
    )

  /**
   * Must run on the icon thread. Returns the selected icon. Unless
   * [keepFollowingTheme] is set, an explicit choice turns theme following off.
   */
  fun setIcon(name: String?, mode: ApplyMode, keepFollowingTheme: Boolean = false): String {
    val app = appContext ?: throw IconChangeException("NOT_CONFIGURED", "The module is not initialised.")
    val reg = requireRegistry()
    val target = name ?: DEFAULT_ICON
    if (!reg.config.isIcon(target)) {
      val available = reg.config.icons.joinToString(", ").ifEmpty { "none" }
      throw IconChangeException(
        "UNKNOWN_ICON",
        "No Android icon named \"$target\" (available: $available). Check that the icon has an \"android\" entry in the plugin config and rebuild the app.",
      )
    }
    val reconciler = IconReconciler(reg.config)
    val store = AndroidComponentStore(app)
    val before = readPending()
    if (!keepFollowingTheme && following(reg) != null) {
      writeThemeSetting(ThemeSetting.Off)
      Log.i(TAG, "Theme following turned off by setAppIcon($target)")
    }

    if (mode == ApplyMode.NOW) {
      writePending(PendingChange(target, ApplyMode.NOW))
      applyPending(onlyMode = null, failHard = true)
      return target
    }

    if (target == reconciler.current(store) && reconciler.isClean(store)) {
      // Picking the icon that is already shown cancels a waiting change.
      writePending(null)
      if (before != null) emit("pending", store, reg)
      return target
    }

    val next = PendingChange(target, mode)
    writePending(next)
    if (next != before) emit("pending", store, reg)
    if (mode == ApplyMode.BACKGROUND && startedActivities == 0) {
      // Called while no activity is visible (for example from a background task).
      mainHandler.removeCallbacks(backgroundApply)
      mainHandler.postDelayed(backgroundApply, BACKGROUND_DELAY_MS)
    }
    return target
  }

  /**
   * Must run on the icon thread. Follow the system theme with [icons], or
   * stop following with `null`. Returns what is followed afterwards.
   */
  fun setThemeIcons(icons: ThemeIcons?): ThemeIcons? {
    appContext ?: throw IconChangeException("NOT_CONFIGURED", "The module is not initialised.")
    val reg = requireRegistry()
    if (icons != null) {
      for (name in listOf(icons.light, icons.dark)) {
        if (!reg.config.isIcon(name)) {
          val available = reg.config.icons.joinToString(", ").ifEmpty { "none" }
          throw IconChangeException(
            "UNKNOWN_ICON",
            "No Android icon named \"$name\" (available: DEFAULT, $available). Theme icons must have an \"android\" entry in the plugin config.",
          )
        }
      }
    }
    writeThemeSetting(if (icons == null) ThemeSetting.Off else ThemeSetting.On(icons))
    reconcileTheme(night = null)
    return following(reg)
  }

  /** Must run on the icon thread. */
  fun state(): Map<String, Any?> {
    val app = appContext
    val reg = registry
    if (app == null || reg == null) return stateMap(DEFAULT_ICON, null, null)
    return stateMap(
      IconReconciler(reg.config).current(AndroidComponentStore(app)),
      validPending(reg),
      following(reg),
    )
  }

  fun currentIcon(): String = state()["current"] as String

  // ---------------------------------------------------------------- theme

  private fun isNight(configuration: Configuration) =
    (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

  private fun following(reg: ManifestRegistry.Registry): ThemeIcons? =
    ThemePolicy.effective(readThemeSetting(), reg.themeDefault, reg.config)

  private fun reconcileThemeSafely(night: Boolean?) {
    try {
      reconcileTheme(night)
    } catch (e: Exception) {
      Log.w(TAG, "Following the system theme failed", e)
    }
  }

  /**
   * Must run on the icon thread. Queue the icon for the current night mode
   * (or [night], from a configuration change) if following is on and the
   * night mode changed since the last check. Never applies anything itself:
   * a queued change waits for the app to go to the background.
   */
  private fun reconcileTheme(night: Boolean?) {
    val app = appContext ?: return
    val reg = registry ?: return
    val store = AndroidComponentStore(app)
    val pending = readPending()?.takeIf { reg.config.isIcon(it.target) }
    val decision = ThemePolicy.decide(
      following = following(reg),
      // The system's night mode, not the app's: AppCompatDelegate.setDefaultNightMode
      // (Expo's userInterfaceStyle) overrides activity configurations only.
      night = night ?: isNight(Resources.getSystem().configuration),
      lastNight = readLastNight(),
      current = IconReconciler(reg.config).current(store),
      pending = pending,
    )
    writeLastNight(decision.lastNight)
    if (!decision.pendingChanged) return
    writePending(decision.pending)
    Log.i(TAG, "System theme: pending ${decision.pending}")
    emit("pending", store, reg)
    if (decision.pending != null && startedActivities == 0) {
      // The theme flipped while the app was in the background.
      mainHandler.removeCallbacks(backgroundApply)
      mainHandler.postDelayed(backgroundApply, BACKGROUND_DELAY_MS)
    }
  }

  // ---------------------------------------------------------------- apply

  private fun applyPendingSafely(onlyMode: ApplyMode?) {
    try {
      applyPending(onlyMode, failHard = false)
    } catch (e: Exception) {
      Log.w(TAG, "Applying the icon change failed; it stays pending", e)
    }
  }

  /**
   * Apply the stored pending change if its mode matches [onlyMode] (`null` =
   * any). Order: turn the target on, move shortcuts, turn the others off.
   */
  private fun applyPending(onlyMode: ApplyMode?, failHard: Boolean) {
    val app = appContext ?: return
    val reg = registry ?: return
    val pending = readPending()?.takeIf { reg.config.isIcon(it.target) } ?: return
    if (onlyMode != null && pending.mode != onlyMode) return

    val reconciler = IconReconciler(reg.config)
    val store = AndroidComponentStore(app)
    val previous = reconciler.current(store)
    val changes = reconciler.planApply(store, pending.target)
    val (ons, offs) = changes.partition { it.on }

    try {
      for (change in ons) store.apply(change)
    } catch (e: Exception) {
      if (pending.mode == ApplyMode.NOW) writePending(null)
      if (failHard) {
        throw IconChangeException("ANDROID_FAILED", "Could not enable the launcher entry for \"${pending.target}\": ${e.message}", e)
      }
      throw e
    }

    if (reg.moveShortcuts && offs.isNotEmpty()) {
      moveShortcuts(app, offs.map { it.className }.toSet(), reg.config.aliasFor(pending.target))
    }

    for (change in offs) {
      try {
        store.apply(change)
      } catch (e: Exception) {
        Log.w(TAG, "Could not disable ${change.className}", e)
      }
    }

    writePending(null)
    val after = AndroidComponentStore(app)
    if (reconciler.enabledLaunchers(after).isEmpty()) {
      // Should not happen (the target was enabled first), but never leave zero entries.
      reconciler.planApply(after, DEFAULT_ICON).filter { it.on }.forEach { after.apply(it) }
    }
    if (previous != pending.target || changes.isNotEmpty()) {
      Log.i(TAG, "Applied icon ${pending.target} (was $previous)")
      emit("applied", AndroidComponentStore(app), reg)
    }
  }

  /**
   * Point dynamic and pinned shortcuts of the aliases that are about to be
   * disabled at the new launcher alias. Without this, launchers drop them.
   * Immutable (manifest) shortcuts cannot be moved; they come from the
   * `android.app.shortcuts` meta-data that every alias carries.
   */
  private fun moveShortcuts(context: Context, from: Set<String>, to: String) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return
    try {
      val manager = context.getSystemService(ShortcutManager::class.java) ?: return
      val target = ComponentName(context.packageName, to)
      val seen = HashSet<String>()
      val updates = (manager.dynamicShortcuts + manager.pinnedShortcuts)
        .filter { !it.isImmutable && it.activity?.className in from && seen.add(it.id) }
        .map { ShortcutInfo.Builder(context, it.id).setActivity(target).build() }
      if (updates.isNotEmpty()) {
        manager.updateShortcuts(updates)
        Log.i(TAG, "Moved ${updates.size} shortcut(s) to $to")
      }
    } catch (e: Exception) {
      Log.w(TAG, "Could not move shortcuts to $to", e)
    }
  }

  // ---------------------------------------------------------------- state

  private fun validPending(reg: ManifestRegistry.Registry): PendingChange? =
    readPending()?.takeIf { reg.config.isIcon(it.target) && it.mode != ApplyMode.NOW }

  private fun stateMap(current: String, pending: PendingChange?, following: ThemeIcons?): Map<String, Any?> = mapOf(
    "current" to current,
    "pending" to pending?.target,
    "pendingApply" to pending?.mode?.jsName,
    "selected" to (pending?.target ?: current),
    "followingTheme" to following?.let { mapOf("light" to it.light, "dark" to it.dark) },
  )

  private fun emit(type: String, store: AndroidComponentStore, reg: ManifestRegistry.Registry) {
    val sink = eventSink ?: return
    try {
      val payload = stateMap(IconReconciler(reg.config).current(store), validPending(reg), following(reg)) +
        ("type" to type)
      sink(payload)
    } catch (e: Exception) {
      Log.w(TAG, "Could not send the icon change event", e)
    }
  }

  private fun prefs() = appContext!!.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun readPending(): PendingChange? {
    val prefs = prefs()
    val target = prefs.getString(KEY_TARGET, null) ?: return null
    val mode = ApplyMode.fromJs(prefs.getString(KEY_MODE, null)) ?: ApplyMode.BACKGROUND
    return PendingChange(target, mode)
  }

  private fun readThemeSetting(): ThemeSetting {
    val prefs = prefs()
    return when (prefs.getString(KEY_THEME, null)) {
      "off" -> ThemeSetting.Off
      "on" -> {
        val light = prefs.getString(KEY_THEME_LIGHT, null)
        val dark = prefs.getString(KEY_THEME_DARK, null)
        if (light == null || dark == null) ThemeSetting.Off else ThemeSetting.On(ThemeIcons(light, dark))
      }
      else -> ThemeSetting.Unset
    }
  }

  /** Also forgets the handled night mode, so the next check acts. */
  private fun writeThemeSetting(setting: ThemeSetting) {
    val editor = prefs().edit().remove(KEY_THEME_LAST_NIGHT)
    when (setting) {
      ThemeSetting.Unset -> editor.remove(KEY_THEME).remove(KEY_THEME_LIGHT).remove(KEY_THEME_DARK)
      ThemeSetting.Off -> editor.putString(KEY_THEME, "off").remove(KEY_THEME_LIGHT).remove(KEY_THEME_DARK)
      is ThemeSetting.On -> editor.putString(KEY_THEME, "on")
        .putString(KEY_THEME_LIGHT, setting.icons.light)
        .putString(KEY_THEME_DARK, setting.icons.dark)
    }
    editor.commit()
  }

  private fun readLastNight(): Boolean? =
    when (prefs().getString(KEY_THEME_LAST_NIGHT, null)) {
      "1" -> true
      "0" -> false
      else -> null
    }

  private fun writeLastNight(night: Boolean?) {
    if (readLastNight() == night) return
    val editor = prefs().edit()
    if (night == null) editor.remove(KEY_THEME_LAST_NIGHT) else editor.putString(KEY_THEME_LAST_NIGHT, if (night) "1" else "0")
    editor.commit()
  }

  /** Synchronous `commit()`: the change is on disk before JS hears about it. */
  private fun writePending(pending: PendingChange?) {
    val editor = prefs().edit()
    if (pending == null) {
      editor.remove(KEY_TARGET).remove(KEY_MODE)
    } else {
      editor.putString(KEY_TARGET, pending.target).putString(KEY_MODE, pending.mode.jsName)
    }
    editor.commit()
  }
}
