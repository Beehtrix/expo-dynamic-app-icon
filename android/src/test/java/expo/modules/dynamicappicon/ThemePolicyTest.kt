package expo.modules.dynamicappicon

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemePolicyTest {
  private val config = IconConfig("app.MainActivity", "app.MainActivity", listOf("light", "dark"))
  private val follow = ThemeIcons(light = DEFAULT_ICON, dark = "dark")

  // ------------------------------------------------------------ effective

  @Test
  fun unsetUsesTheBuildDefault() {
    assertEquals(follow, ThemePolicy.effective(ThemeSetting.Unset, follow, config))
    assertNull(ThemePolicy.effective(ThemeSetting.Unset, null, config))
  }

  @Test
  fun offWinsOverTheBuildDefault() {
    assertNull(ThemePolicy.effective(ThemeSetting.Off, follow, config))
  }

  @Test
  fun runtimeSettingWinsOverTheBuildDefault() {
    val runtime = ThemeIcons("light", "dark")
    assertEquals(runtime, ThemePolicy.effective(ThemeSetting.On(runtime), follow, config))
  }

  @Test
  fun aNameThisBuildNoLongerHasCountsAsOff() {
    assertNull(ThemePolicy.effective(ThemeSetting.On(ThemeIcons(DEFAULT_ICON, "removed")), null, config))
    assertNull(ThemePolicy.effective(ThemeSetting.Unset, ThemeIcons("gone", "dark"), config))
  }

  // ---------------------------------------------------------------- decide

  @Test
  fun firstCheckInDarkQueuesTheDarkIconForTheBackground() {
    val d = ThemePolicy.decide(follow, night = true, lastNight = null, current = DEFAULT_ICON, pending = null)
    assertEquals(PendingChange("dark", ApplyMode.BACKGROUND), d.pending)
    assertTrue(d.pendingChanged)
    assertEquals(true, d.lastNight)
  }

  @Test
  fun firstCheckWhenTheIconAlreadyMatchesChangesNothing() {
    val d = ThemePolicy.decide(follow, night = false, lastNight = null, current = DEFAULT_ICON, pending = null)
    assertNull(d.pending)
    assertFalse(d.pendingChanged)
    assertEquals(false, d.lastNight)
  }

  @Test
  fun sameNightModeAsLastTimeDoesNothing() {
    // The user picked "light" with keepFollowingTheme: it stays until the theme flips.
    val d = ThemePolicy.decide(follow, night = true, lastNight = true, current = "light", pending = null)
    assertNull(d.pending)
    assertFalse(d.pendingChanged)
    assertEquals(true, d.lastNight)
  }

  @Test
  fun aFlipOverridesAKeptExplicitChoice() {
    val d = ThemePolicy.decide(follow, night = false, lastNight = true, current = "light", pending = null)
    assertEquals(PendingChange(DEFAULT_ICON, ApplyMode.BACKGROUND), d.pending)
    assertTrue(d.pendingChanged)
  }

  @Test
  fun flippingBackBeforeLeavingCancelsTheQueuedChange() {
    val queued = PendingChange("dark", ApplyMode.BACKGROUND)
    val d = ThemePolicy.decide(follow, night = false, lastNight = true, current = DEFAULT_ICON, pending = queued)
    assertNull(d.pending)
    assertTrue(d.pendingChanged)
    assertEquals(false, d.lastNight)
  }

  @Test
  fun targetAlreadyQueuedKeepsTheQueuedMode() {
    val queued = PendingChange("dark", ApplyMode.NEXT_LAUNCH)
    val d = ThemePolicy.decide(follow, night = true, lastNight = false, current = DEFAULT_ICON, pending = queued)
    assertEquals(queued, d.pending)
    assertFalse(d.pendingChanged)
  }

  @Test
  fun aFlipReplacesAnotherQueuedIcon() {
    val queued = PendingChange("light", ApplyMode.NEXT_LAUNCH)
    val d = ThemePolicy.decide(follow, night = true, lastNight = false, current = DEFAULT_ICON, pending = queued)
    assertEquals(PendingChange("dark", ApplyMode.BACKGROUND), d.pending)
    assertTrue(d.pendingChanged)
  }

  @Test
  fun followingOffNeverQueuesAndForgetsTheNightMode() {
    val queued = PendingChange("light", ApplyMode.BACKGROUND)
    val d = ThemePolicy.decide(null, night = true, lastNight = false, current = DEFAULT_ICON, pending = queued)
    assertEquals(queued, d.pending)
    assertFalse(d.pendingChanged)
    assertNull(d.lastNight)
  }

  @Test
  fun neverQueuesAnythingButBackground() {
    for (night in listOf(true, false)) {
      for (last in listOf(null, !night)) {
        val d = ThemePolicy.decide(ThemeIcons("light", "dark"), night, last, DEFAULT_ICON, null)
        assertEquals(ApplyMode.BACKGROUND, d.pending?.mode)
      }
    }
  }
}
