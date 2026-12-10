package expo.modules.dynamicappicon

import android.content.Context
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ExpoDynamicAppIconModule : Module() {
  private var sink: ((Map<String, Any?>) -> Unit)? = null

  override fun definition() = ModuleDefinition {
    Name("ExpoDynamicAppIcon")

    Events("onIconChange")

    OnCreate {
      // Normally already done in Application.onCreate; this covers apps whose
      // Application does not dispatch Expo lifecycle listeners.
      IconController.init(context)
      val own: (Map<String, Any?>) -> Unit = { payload -> sendEvent("onIconChange", payload) }
      sink = own
      IconController.eventSink = own
    }

    OnDestroy {
      if (IconController.eventSink === sink) IconController.eventSink = null
      sink = null
    }

    AsyncFunction("setAppIcon") { name: String?, apply: String?, _: Boolean?, keepFollowingTheme: Boolean?, promise: Promise ->
      val mode = ApplyMode.fromJs(apply ?: "background")
      if (mode == null) {
        promise.reject("INVALID_ARGUMENT", "Unknown apply mode \"$apply\". Use \"background\", \"nextLaunch\" or \"now\".", null)
        return@AsyncFunction
      }
      val iconName = name?.takeIf { it.isNotEmpty() && it != DEFAULT_ICON }
      IconController.run(
        { IconController.setIcon(iconName, mode, keepFollowingTheme == true) },
        { promise.resolve(it) },
        { promise.reject(it.code, it.message, it.cause) },
      )
    }

    AsyncFunction("setThemeIcons") { light: String?, dark: String?, promise: Promise ->
      // Both null = stop following. A null or empty name is the primary icon.
      val icons = if (light == null && dark == null) {
        null
      } else {
        ThemeIcons(light?.takeIf { it.isNotEmpty() } ?: DEFAULT_ICON, dark?.takeIf { it.isNotEmpty() } ?: DEFAULT_ICON)
      }
      IconController.run(
        { IconController.setThemeIcons(icons)?.let { mapOf("light" to it.light, "dark" to it.dark) } },
        { promise.resolve(it) },
        { promise.reject(it.code, it.message, it.cause) },
      )
    }

    AsyncFunction("getAppIcon") { promise: Promise ->
      IconController.run(
        { IconController.currentIcon() },
        { promise.resolve(it) },
        { promise.reject(it.code, it.message, it.cause) },
      )
    }

    AsyncFunction("getIconState") { promise: Promise ->
      IconController.run(
        { IconController.state() },
        { promise.resolve(it) },
        { promise.reject(it.code, it.message, it.cause) },
      )
    }

    Function("getAvailableIcons") {
      IconController.availableIcons()
    }

    Function("isSupported") {
      IconController.isConfigured()
    }
  }

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React Application Context is null" }
}
