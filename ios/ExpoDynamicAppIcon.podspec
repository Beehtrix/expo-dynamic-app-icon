require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

# The config plugin writes this to ios/Podfile.properties.json when the app sets
# `ios.allowSilent: true`. Only then is the private alert-free API compiled in.
podfile_properties = begin
  JSON.parse(File.read(File.join(Pod::Config.instance.installation_root.to_s, 'Podfile.properties.json')))
rescue StandardError
  {}
end
allow_silent = podfile_properties['expo-dynamic-app-icon.allowSilent'].to_s == 'true'

Pod::Spec.new do |s|
  s.name           = 'ExpoDynamicAppIcon'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = package['license']
  s.author         = package['author']
  s.homepage       = package['homepage']
  s.platform       = :ios, '15.1'
  s.swift_version  = '5.4'
  s.source         = { git: 'https://github.com/farisbasha/expo-dynamic-app-icon' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => allow_silent ? '$(inherited) EXPO_DYNAMIC_APP_ICON_ALLOW_SILENT' : '$(inherited)'
  }
  
  s.source_files = "**/*.{h,m,swift}"
end
