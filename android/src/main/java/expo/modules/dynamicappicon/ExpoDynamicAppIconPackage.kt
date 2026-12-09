package expo.modules.dynamicappicon

import android.app.Application
import android.content.Context
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package

class ExpoDynamicAppIconPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> {
    return listOf(
      object : ApplicationLifecycleListener {
        override fun onCreate(application: Application) {
          // Runs before any activity: repairs installs upgraded from 3.x and
          // starts watching for the app going to the background.
          IconController.init(application)
        }
      },
    )
  }
}
