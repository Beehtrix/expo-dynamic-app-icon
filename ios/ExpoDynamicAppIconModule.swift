import ExpoModulesCore
import UIKit

/// Info.plist key the config plugin writes: the alternate icon names for iOS.
private let iconNamesPlistKey = "ExpoDynamicAppIconNames"
private let defaultIcon = "DEFAULT"

public class ExpoDynamicAppIconModule: Module {
  private static let iconPrefix = "AppIcon-"

  /// `supportsAlternateIcons` must be read on the main thread; this cache lets
  /// `isSupported()` stay synchronous. Refreshed on the main thread at startup.
  private var supportsAlternateIcons: Bool = !ProcessInfo.processInfo.isiOSAppOnMac

  public func definition() -> ModuleDefinition {
    Name("ExpoDynamicAppIcon")

    Events("onIconChange")

    OnCreate {
      DispatchQueue.main.async { [weak self] in
        self?.supportsAlternateIcons = UIApplication.shared.supportsAlternateIcons
      }
    }

    AsyncFunction("setAppIcon") { (name: String?, _: String?, silent: Bool?, promise: Promise) in
      let target = (name?.isEmpty ?? true) || name == defaultIcon ? nil : name
      DispatchQueue.main.async {
        self.setAppIcon(target, silent: silent ?? true, promise: promise)
      }
    }

    AsyncFunction("getAppIcon") { (promise: Promise) in
      DispatchQueue.main.async {
        promise.resolve(self.currentIcon())
      }
    }

    AsyncFunction("getIconState") { (promise: Promise) in
      DispatchQueue.main.async {
        promise.resolve(self.state(current: self.currentIcon()))
      }
    }

    Function("getAvailableIcons") { () -> [String] in
      return Self.availableIcons()
    }

    Function("isSupported") { () -> Bool in
      return self.supportsAlternateIcons && !Self.availableIcons().isEmpty
    }
  }

  // MARK: - Icons

  /// Names from the plugin's Info.plist key, falling back to the alternate
  /// icons Xcode lists in `CFBundleIcons` (for builds made by older plugins).
  static func availableIcons() -> [String] {
    let info = Bundle.main.infoDictionary ?? [:]
    if let names = info[iconNamesPlistKey] as? [String] {
      return names
    }
    let icons = (info["CFBundleIcons"] as? [String: Any])?["CFBundleAlternateIcons"] as? [String: Any]
    return (icons?.keys.map { String($0) } ?? [])
      .filter { $0.hasPrefix(iconPrefix) }
      .map { String($0.dropFirst(iconPrefix.count)) }
      .sorted()
  }

  /// Main thread only.
  private func currentIcon() -> String {
    guard let iconName = UIApplication.shared.alternateIconName else {
      return defaultIcon
    }
    if iconName.hasPrefix(Self.iconPrefix) {
      return String(iconName.dropFirst(Self.iconPrefix.count))
    }
    return iconName
  }

  private func state(current: String) -> [String: Any] {
    return ["current": current, "pending": NSNull(), "pendingApply": NSNull(), "selected": current]
  }

  // MARK: - Switching (main thread)

  private func setAppIcon(_ name: String?, silent: Bool, promise: Promise) {
    let app = UIApplication.shared
    supportsAlternateIcons = app.supportsAlternateIcons
    guard app.supportsAlternateIcons else {
      promise.reject("NOT_SUPPORTED", "This device does not support alternate app icons.")
      return
    }
    if let name = name, !Self.availableIcons().contains(name) {
      let available = Self.availableIcons().joined(separator: ", ")
      promise.reject(
        "UNKNOWN_ICON",
        "No iOS icon named \"\(name)\" (available: \(available.isEmpty ? "none" : available)). Check that the icon has an \"ios\" entry in the plugin config and rebuild the app."
      )
      return
    }
    let label = name ?? defaultIcon
    if currentIcon() == label {
      // Nothing to change; avoid the system alert.
      promise.resolve(label)
      return
    }
    guard app.applicationState == .active else {
      promise.reject("APP_NOT_ACTIVE", "iOS only changes the app icon while the app is in the foreground. Call setAppIcon again once the app is active.")
      return
    }

    let iconName = name.map { "\(Self.iconPrefix)\($0)" }
    // The completion handler runs only after the user dismisses the system
    // alert, so the promise can stay pending for a while. No timeout on purpose.
    let finish: (Error?) -> Void = { error in
      // UIKit may call back on a background queue: hop to main before settling.
      DispatchQueue.main.async {
        if let error = error as NSError? {
          if error.domain == NSPOSIXErrorDomain && error.code == Int(EAGAIN) {
            // Seen when an earlier change's system alert was still pending.
            promise.reject("ICON_CHANGE_IN_PROGRESS", "iOS is still finishing an earlier icon change. Try again in a moment.")
          } else {
            promise.reject("IOS_FAILED", "Failed to set the app icon to \"\(label)\": \(error.localizedDescription)")
          }
          return
        }
        let current = self.currentIcon()
        var event = self.state(current: current)
        event["type"] = "applied"
        self.sendEvent("onIconChange", event)
        promise.resolve(label)
      }
    }

    _ = silent
#if EXPO_DYNAMIC_APP_ICON_ALLOW_SILENT
    // Compiled in only when the plugin option `ios.allowSilent` is true.
    // Private UIKit selector that skipped the system alert on some iOS
    // versions; used only when UIKit responds to it.
    if silent {
      let selector = NSSelectorFromString("_setAlternateIconName:completionHandler:")
      if app.responds(to: selector), let methodIMP = app.method(for: selector) {
        typealias SetAlternateIconName = @convention(c) (NSObject, Selector, NSString?, @escaping (NSError?) -> Void) -> Void
        let method = unsafeBitCast(methodIMP, to: SetAlternateIconName.self)
        method(app, selector, iconName as NSString?) { error in finish(error) }
        return
      }
    }
#endif

    app.setAlternateIconName(iconName) { error in finish(error) }
  }
}
