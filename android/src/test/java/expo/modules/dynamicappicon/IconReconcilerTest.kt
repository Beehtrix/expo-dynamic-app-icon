package expo.modules.dynamicappicon

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private const val PKG = "com.example.app"
private const val MAIN = "$PKG.MainActivity"
private const val DEFAULT_ALIAS = "$PKG.MainActivityDefault"
private const val DARK = "$PKG.MainActivitydark"
private const val LIGHT = "$PKG.MainActivitylight"
private const val OLD = "$PKG.MainActivityold"

/** In-memory component state: manifest defaults plus explicit settings. */
private class FakeStore(
  private val manifest: Map<String, Boolean>,
  val settings: MutableMap<String, Setting> = mutableMapOf(),
) : ComponentStore {
  override fun exists(className: String) = manifest.containsKey(className)
  override fun manifestEnabled(className: String) = manifest[className] ?: false
  override fun setting(className: String) = settings[className] ?: Setting.DEFAULT

  fun apply(changes: List<ComponentChange>) {
    for (c in changes) settings[c.className] = c.setting
  }
}

/** The 4.0 manifest: MainActivity enabled, Default alias enabled, icon aliases disabled. */
private fun manifest(withRetired: Boolean = false) = buildMap {
  put(MAIN, true)
  put(DEFAULT_ALIAS, true)
  put(DARK, false)
  put(LIGHT, false)
  if (withRetired) put(OLD, false)
}

private val config = IconConfig(MAIN, "$PKG.MainActivity", listOf("light", "dark"))
private val configWithRetired = config.copy(retired = listOf("old"))

class IconReconcilerTest {
  private val r = IconReconciler(config)

  private fun enabled(store: FakeStore, rec: IconReconciler = r) = rec.enabledLaunchers(store).toSet()

  @Test
  fun freshInstallShowsDefault() {
    val store = FakeStore(manifest())
    assertEquals(DEFAULT_ICON, r.current(store))
    assertTrue(r.isClean(store))
    val plan = r.planStartup(store, null)
    assertTrue(plan.enableNow.isEmpty())
    assertNull(plan.pending)
  }

  @Test
  fun switchEnablesTargetFirstThenDisablesOthers() {
    val store = FakeStore(manifest())
    val changes = r.planApply(store, "dark")
    assertEquals(
      listOf(
        ComponentChange(DARK, Setting.ENABLED, true),
        ComponentChange(DEFAULT_ALIAS, Setting.DISABLED, false),
      ),
      changes,
    )
    store.apply(changes)
    assertEquals("dark", r.current(store))
    assertEquals(setOf(DARK), enabled(store))
  }

  @Test
  fun switchingBackReturnsComponentsToManifestDefault() {
    val store = FakeStore(manifest(), mutableMapOf(DARK to Setting.ENABLED, DEFAULT_ALIAS to Setting.DISABLED))
    val changes = r.planApply(store, DEFAULT_ICON)
    assertEquals(
      listOf(
        ComponentChange(DEFAULT_ALIAS, Setting.DEFAULT, true),
        ComponentChange(DARK, Setting.DEFAULT, false),
      ),
      changes,
    )
    store.apply(changes)
    assertEquals(DEFAULT_ICON, r.current(store))
    assertEquals(setOf(DEFAULT_ALIAS), enabled(store))
    // Nothing explicit is left behind.
    assertTrue(store.settings.values.all { it == Setting.DEFAULT })
  }

  @Test
  fun applyingTheCurrentIconChangesNothing() {
    val store = FakeStore(manifest(), mutableMapOf(DARK to Setting.ENABLED, DEFAULT_ALIAS to Setting.DISABLED))
    assertTrue(r.planApply(store, "dark").isEmpty())
  }

  @Test
  fun neverDisablesMainActivity() {
    val store = FakeStore(manifest())
    for (target in listOf("dark", "light", DEFAULT_ICON)) {
      val changes = r.planApply(store, target)
      assertTrue(changes.none { it.className == MAIN && !it.on })
      store.apply(changes)
    }
  }

  @Test
  fun upgradeFrom3xWithAlternateSelected() {
    // 3.x: MainActivity disabled, alias "dark" explicitly enabled. 4.0 adds the
    // manifest-enabled Default alias, so two launcher entries are on.
    val store = FakeStore(manifest(), mutableMapOf(MAIN to Setting.DISABLED, DARK to Setting.ENABLED, LIGHT to Setting.DISABLED))
    assertEquals("dark", r.current(store))
    val plan = r.planStartup(store, null)
    // Foreground: only enables (MainActivity back on).
    assertEquals(listOf(ComponentChange(MAIN, Setting.DEFAULT, true)), plan.enableNow)
    assertTrue(plan.enableNow.all { it.on })
    // The duplicate Default entry goes away in the background; the selection is kept.
    assertEquals(PendingChange("dark", ApplyMode.BACKGROUND), plan.pending)

    store.apply(plan.enableNow)
    store.apply(r.planApply(store, plan.pending!!.target))
    assertEquals(setOf(DARK), enabled(store))
    assertTrue(r.isOn(store, MAIN))
  }

  /**
   * What [IconController] does on MY_PACKAGE_REPLACED with no activity visible:
   * the startup plan, then its background change applied at once (enables
   * first, then disables). Returns every change made.
   */
  private fun afterUpdate(store: FakeStore, stored: PendingChange?, rec: IconReconciler = r): List<ComponentChange> {
    val plan = rec.planStartup(store, stored)
    store.apply(plan.enableNow)
    val pending = plan.pending ?: return plan.enableNow
    assertEquals(ApplyMode.BACKGROUND, pending.mode)
    val changes = rec.planApply(store, pending.target)
    // Never a moment with zero launcher entries: every enable comes before any disable.
    assertTrue(changes.dropWhile { it.on }.none { it.on })
    store.apply(changes)
    return plan.enableNow + changes
  }

  @Test
  fun updateFrom3xWithAlternateIsRepairedWithoutOpeningTheApp() {
    // State right after `adb install -r` of 4.x over 3.x with "dark" selected.
    val store = FakeStore(manifest(), mutableMapOf(MAIN to Setting.DISABLED, DARK to Setting.ENABLED, LIGHT to Setting.DISABLED))
    assertEquals(setOf(DEFAULT_ALIAS, DARK), enabled(store))
    val changes = afterUpdate(store, null)
    assertEquals(
      listOf(
        ComponentChange(MAIN, Setting.DEFAULT, true),
        ComponentChange(DEFAULT_ALIAS, Setting.DISABLED, false),
      ),
      changes,
    )
    // Deep links resolve again and the launcher shows only the icon the user picked.
    assertTrue(r.isOn(store, MAIN))
    assertEquals(setOf(DARK), enabled(store))
    assertEquals("dark", r.current(store))
    assertTrue(r.isClean(store))
    // Idempotent: a second broadcast (or the first launch) changes nothing.
    assertTrue(afterUpdate(store, null).isEmpty())
  }

  @Test
  fun updateFrom3xWithDefaultSelectedChangesNothing() {
    val store = FakeStore(manifest(), mutableMapOf(MAIN to Setting.ENABLED, DARK to Setting.DISABLED, LIGHT to Setting.DISABLED))
    assertTrue(afterUpdate(store, null).isEmpty())
    assertEquals(setOf(DEFAULT_ALIAS), enabled(store))
  }

  @Test
  fun updateBetween4xVersionsChangesNothing() {
    val fresh = FakeStore(manifest())
    assertTrue(afterUpdate(fresh, null).isEmpty())
    assertTrue(fresh.settings.isEmpty())

    val switched = FakeStore(manifest(), mutableMapOf(DARK to Setting.ENABLED, DEFAULT_ALIAS to Setting.DISABLED))
    val before = switched.settings.toMap()
    assertTrue(afterUpdate(switched, null).isEmpty())
    assertEquals(before, switched.settings)
  }

  @Test
  fun updateWithSelectedIconRemovedKeepsOneEntry() {
    // 3.x had "dark" selected; the update dropped that icon without retiring it.
    val noDark = IconConfig(MAIN, "$PKG.MainActivity", listOf("light"))
    val rec = IconReconciler(noDark)
    val store = FakeStore(manifest() - DARK, mutableMapOf(MAIN to Setting.DISABLED, DEFAULT_ALIAS to Setting.DISABLED))
    afterUpdate(store, null, rec)
    assertTrue(rec.isOn(store, MAIN))
    assertEquals(setOf(DEFAULT_ALIAS), enabled(store, rec))
  }

  @Test
  fun updateFinishesAWaitingBackgroundChange() {
    val store = FakeStore(manifest())
    afterUpdate(store, PendingChange("light", ApplyMode.BACKGROUND))
    assertEquals(setOf(LIGHT), enabled(store))
  }

  @Test
  fun upgradeFrom3xWithDefaultSelected() {
    // 3.x after switching back: MainActivity explicitly enabled, aliases disabled.
    val store = FakeStore(manifest(), mutableMapOf(MAIN to Setting.ENABLED, DARK to Setting.DISABLED, LIGHT to Setting.DISABLED))
    val plan = r.planStartup(store, null)
    assertTrue(plan.enableNow.isEmpty())
    assertNull(plan.pending)
    assertEquals(DEFAULT_ICON, r.current(store))
  }

  @Test
  fun zeroLaunchersEnablesDefaultAtStartup() {
    val store = FakeStore(manifest(), mutableMapOf(DEFAULT_ALIAS to Setting.DISABLED))
    assertTrue(enabled(store).isEmpty())
    val plan = r.planStartup(store, null)
    assertEquals(listOf(ComponentChange(DEFAULT_ALIAS, Setting.DEFAULT, true)), plan.enableNow)
    assertNull(plan.pending)
    store.apply(plan.enableNow)
    assertEquals(setOf(DEFAULT_ALIAS), enabled(store))
  }

  @Test
  fun removedIconWithoutRetiredAliasFallsBackToDefaultEntry() {
    // "dark" was selected and then removed from the config: its alias is gone,
    // Default stays explicitly disabled => zero entries until startup repairs it.
    val noDark = IconConfig(MAIN, "$PKG.MainActivity", listOf("light"))
    val rec = IconReconciler(noDark)
    val store = FakeStore(manifest() - DARK, mutableMapOf(DEFAULT_ALIAS to Setting.DISABLED))
    val plan = rec.planStartup(store, PendingChange("dark", ApplyMode.BACKGROUND))
    assertEquals(listOf(ComponentChange(DEFAULT_ALIAS, Setting.DEFAULT, true)), plan.enableNow)
    assertNull(plan.pending)
  }

  @Test
  fun retiredAliasMovesUserToDefaultInBackground() {
    val rec = IconReconciler(configWithRetired)
    val store = FakeStore(manifest(withRetired = true), mutableMapOf(OLD to Setting.ENABLED, DEFAULT_ALIAS to Setting.DISABLED))
    assertEquals(DEFAULT_ICON, rec.current(store))
    val plan = rec.planStartup(store, null)
    assertEquals(listOf(ComponentChange(DEFAULT_ALIAS, Setting.DEFAULT, true)), plan.enableNow)
    assertEquals(PendingChange(DEFAULT_ICON, ApplyMode.BACKGROUND), plan.pending)
    store.apply(plan.enableNow)
    store.apply(rec.planApply(store, DEFAULT_ICON))
    assertEquals(setOf(DEFAULT_ALIAS), enabled(store, rec))
  }

  @Test
  fun nextLaunchEnablesNowAndDisablesInBackground() {
    val store = FakeStore(manifest())
    val plan = r.planStartup(store, PendingChange("light", ApplyMode.NEXT_LAUNCH))
    assertEquals(listOf(ComponentChange(LIGHT, Setting.ENABLED, true)), plan.enableNow)
    assertEquals(PendingChange("light", ApplyMode.BACKGROUND), plan.pending)
    store.apply(plan.enableNow)
    // Default alias, the one the task was launched through, is still on.
    assertTrue(r.isOn(store, DEFAULT_ALIAS))
  }

  @Test
  fun pendingBackgroundChangeSurvivesProcessDeath() {
    val store = FakeStore(manifest())
    val plan = r.planStartup(store, PendingChange("dark", ApplyMode.BACKGROUND))
    assertTrue(plan.enableNow.isEmpty())
    assertEquals(PendingChange("dark", ApplyMode.BACKGROUND), plan.pending)
  }

  @Test
  fun interruptedNowChangeIsRetriedInBackground() {
    val store = FakeStore(manifest())
    val plan = r.planStartup(store, PendingChange("dark", ApplyMode.NOW))
    assertEquals(PendingChange("dark", ApplyMode.BACKGROUND), plan.pending)
  }

  @Test
  fun stalePendingForRemovedIconIsDropped() {
    val store = FakeStore(manifest())
    val plan = r.planStartup(store, PendingChange("gone", ApplyMode.BACKGROUND))
    assertNull(plan.pending)
  }

  @Test
  fun halfDoneSwitchIsFinished() {
    // Process died between enabling "light" and disabling Default.
    val store = FakeStore(manifest(), mutableMapOf(LIGHT to Setting.ENABLED))
    assertEquals("light", r.current(store))
    val plan = r.planStartup(store, null)
    assertEquals(PendingChange("light", ApplyMode.BACKGROUND), plan.pending)
  }

  @Test
  fun aliasNamesStayCompatibleWith3x() {
    assertEquals("$PKG.MainActivitydark", config.aliasFor("dark"))
    assertEquals("$PKG.MainActivityDefault", config.aliasFor(DEFAULT_ICON))
    assertEquals(listOf(DEFAULT_ALIAS, LIGHT, DARK), config.launcherAliases)
  }

  @Test
  fun pendingChangeWithNoEntryOnShowsTargetNow() {
    val store = FakeStore(manifest(), mutableMapOf(DEFAULT_ALIAS to Setting.DISABLED))
    val plan = r.planStartup(store, PendingChange("dark", ApplyMode.BACKGROUND))
    assertEquals(listOf(ComponentChange(DARK, Setting.ENABLED, true)), plan.enableNow)
    assertEquals(PendingChange("dark", ApplyMode.BACKGROUND), plan.pending)
    store.apply(plan.enableNow)
    assertEquals(setOf(DARK), enabled(store))
  }

  @Test
  fun leftoverStateFromExpoAlternateAppIconsKeepsALauncherEntry() {
    // That library disables .MainActivityDefault (same name as ours) and enables
    // .MainActivityDark, which this app no longer declares (our key is "dark").
    val store = FakeStore(manifest(), mutableMapOf(DEFAULT_ALIAS to Setting.DISABLED, "$PKG.MainActivityDark" to Setting.ENABLED))
    assertEquals(DEFAULT_ICON, r.current(store))
    val plan = r.planStartup(store, null)
    assertEquals(listOf(ComponentChange(DEFAULT_ALIAS, Setting.DEFAULT, true)), plan.enableNow)
    store.apply(plan.enableNow)
    assertEquals(setOf(DEFAULT_ALIAS), enabled(store))
  }

  @Test
  fun leftoverAliasWithSameNameIsKept() {
    // react-native-change-icon / outsung style: .MainActivity<key> enabled, MainActivity disabled.
    val store = FakeStore(manifest(), mutableMapOf(MAIN to Setting.DISABLED, DARK to Setting.ENABLED, DEFAULT_ALIAS to Setting.DISABLED))
    val plan = r.planStartup(store, null)
    assertEquals(listOf(ComponentChange(MAIN, Setting.DEFAULT, true)), plan.enableNow)
    assertNull(plan.pending)
    assertEquals("dark", r.current(store))
  }
}
