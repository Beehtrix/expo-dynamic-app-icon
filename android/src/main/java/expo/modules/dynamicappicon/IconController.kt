package expo.modules.dynamicappicon

import android.app.Activity
import android.app.Application
import android.content.ComponentName
import android.content.Context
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
      executor.execute { applyPendingSafely(onlyMode = ApplyMode.BACKGROUND) }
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
  }

  // ------------------------------------------------------------- lifecycle

  private val lifecycleCallbacks = object : Application.ActivityLifecycleCallbacks {
    override fun onActivityStarted(activity: Activity) {
      startedActivities++
      mainHandler.removeCallbacks(backgroundApply)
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

  /** Must run on the icon thread. Returns the selected icon. */
  fun setIcon(name: String?, mode: ApplyMode): String {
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

  /** Must run on the icon thread. */
  fun state(): Map<String, Any?> {
    val app = appContext
    val reg = registry
    if (app == null || reg == null) return stateMap(DEFAULT_ICON, null)
    return stateMap(IconReconciler(reg.config).current(AndroidComponentStore(app)), validPending(reg))
  }

  fun currentIcon(): String = state()["current"] as String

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

  private fun stateMap(current: String, pending: PendingChange?): Map<String, Any?> = mapOf(
    "current" to current,
    "pending" to pending?.target,
    "pendingApply" to pending?.mode?.jsName,
    "selected" to (pending?.target ?: current),
  )

  private fun emit(type: String, store: AndroidComponentStore, reg: ManifestRegistry.Registry) {
    val sink = eventSink ?: return
    try {
      val payload = stateMap(IconReconciler(reg.config).current(store), validPending(reg)) + ("type" to type)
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
