import ExpoModulesCore

public class ExpoDynamicAppIconModule: Module {
    private static let iconPrefix = "AppIcon-"

    public func definition() -> ModuleDefinition {
        Name("ExpoDynamicAppIcon")

        AsyncFunction("setAppIcon") { (name: String?, isInBackground: Bool, promise: Promise) in
            self.setAppIcon(name, isInBackground) { error in
                // [I6] Ensure promise settles on the main thread
                DispatchQueue.main.async {
                    if let error = error {
                        promise.reject(error.code, error.message)
                    } else if let name = name, !name.isEmpty {
                        promise.resolve(name)
                    } else {
                        promise.resolve("DEFAULT")
                    }
                }
            }
        }

        // [C3] Use AsyncFunction to safely access UIApplication on the main thread
        AsyncFunction("getAppIcon") { (promise: Promise) in
            DispatchQueue.main.async {
                guard let iconName = UIApplication.shared.alternateIconName else {
                    promise.resolve("DEFAULT")
                    return
                }
                if iconName.hasPrefix(Self.iconPrefix) {
                    promise.resolve(String(iconName.dropFirst(Self.iconPrefix.count)))
                } else {
                    promise.resolve(iconName)
                }
            }
        }
    }

    private struct IconError {
        let code: String
        let message: String
    }

    private func setAppIcon(_ iconName: String?, _ isInBackground: Bool, completion: @escaping (IconError?) -> Void) {
        DispatchQueue.main.async {
            guard UIApplication.shared.supportsAlternateIcons else {
                completion(IconError(code: "ERR_NOT_SUPPORTED", message: "This device does not support alternate app icons."))
                return
            }

            var iconNameToUse: String? = nil
            if let iconName = iconName, !iconName.isEmpty {
                iconNameToUse = "\(Self.iconPrefix)\(iconName)"
            }

            let finish: (Error?) -> Void = { error in
                DispatchQueue.main.async {
                    if let error = error {
                        let label = iconName ?? "DEFAULT"
                        completion(IconError(
                            code: "ERR_ICON_CHANGE",
                            message: "Failed to set the app icon to \"\(label)\": \(error.localizedDescription)"
                        ))
                    } else {
                        completion(nil)
                    }
                }
            }

            if isInBackground {
                // Alert-free change through a private UIKit selector. Only used when UIApplication
                // actually responds to it; otherwise fall back to the public API (which shows the
                // system alert).
                let selector = NSSelectorFromString("_setAlternateIconName:completionHandler:")
                if UIApplication.shared.responds(to: selector),
                   let methodIMP = UIApplication.shared.method(for: selector) {
                    typealias SetAlternateIconName = @convention(c) (NSObject, Selector, NSString?, @escaping (NSError?) -> Void) -> Void
                    let method = unsafeBitCast(methodIMP, to: SetAlternateIconName.self)
                    method(UIApplication.shared, selector, iconNameToUse as NSString?) { error in
                        finish(error)
                    }
                    return
                }
            }

            UIApplication.shared.setAlternateIconName(iconNameToUse) { error in
                finish(error)
            }
        }
    }
}
