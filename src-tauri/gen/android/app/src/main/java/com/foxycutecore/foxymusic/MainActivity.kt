package com.foxycutecore.foxymusic

import android.Manifest
import android.app.ActivityManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

class MainActivity : TauriActivity() {
  private val playback = PlaybackBridge()
  private var batteryChannel: JavaScriptReplyProxy? = null

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    val origins = mutableSetOf("http://tauri.localhost", "https://tauri.localhost")
    if (BuildConfig.DEBUG) {
      origins += listOf("http://localhost:1420", "http://127.0.0.1:1420", "http://10.0.2.2:1420")
    }
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      WebViewCompat.addWebMessageListener(webView, "FoxyMusicPlayer", origins) {
          _, message, _, mainFrame, reply ->
        if (mainFrame) message.data?.let { playback.receive(applicationContext, it, reply) }
      }
      WebViewCompat.addWebMessageListener(webView, "FoxyMusicBattery", origins) {
          _, message, _, mainFrame, reply ->
        if (mainFrame) when (message.data) {
          "check", "check-and-open" -> {
            batteryChannel = reply
            val status = refreshBatteryStatus()
            if (message.data == "check-and-open" && status != "exempt") openBatterySettings()
          }
          "open" -> {
            batteryChannel = reply
            openBatterySettings()
          }
          "disconnect" -> batteryChannel = null
        }
      }
    } else {
      Log.e("MainActivity", "This WebView does not support native playback or battery settings")
    }
  }

  override fun onResume() {
    super.onResume()
    playback.refresh()
    refreshBatteryStatus()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    playback.widgetIntent(intent)
  }

  override fun onDestroy() {
    batteryChannel = null
    playback.detach()
    super.onDestroy()
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    if (savedInstanceState == null) playback.widgetIntent(intent)
    requestStorageAccess()
  }

  private fun refreshBatteryStatus(): String {
    val power = getSystemService(PowerManager::class.java)
    val status = when {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
        getSystemService(ActivityManager::class.java)?.isBackgroundRestricted == true -> "restricted"
      power == null -> "unavailable"
      power.isIgnoringBatteryOptimizations(packageName) -> "exempt"
      else -> "optimized"
    }
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      batteryChannel?.postMessage(status)
    }
    return status
  }

  private fun openBatterySettings() {
    // The direct Battery action is not part of the public SDK and may be absent on OEM devices.
    for (intent in listOf(
      Intent("android.settings.VIEW_ADVANCED_POWER_USAGE_DETAIL", "package:$packageName".toUri()),
      Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:$packageName".toUri()),
      Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
    )) {
      try {
        startActivity(intent)
        return
      } catch (error: ActivityNotFoundException) {
        Log.w("MainActivity", "No handler for ${intent.action}", error)
      } catch (error: SecurityException) {
        Log.w("MainActivity", "Cannot open ${intent.action}", error)
      }
    }
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      batteryChannel?.postMessage("open-failed")
    }
  }

  /**
   * Foxy Music reads, tags and writes files directly in the user's music folder
   * (scanning, tag editing, downloads and .m3u playlists), so it needs file access.
   */
  private fun requestStorageAccess() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      if (!Environment.isExternalStorageManager()) {
        val intent = Intent(
          Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
          Uri.parse("package:$packageName")
        )
        try {
          startActivity(intent)
        } catch (_: Exception) {
          startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
        }
      }
    } else {
      val needed = arrayOf(
        Manifest.permission.READ_EXTERNAL_STORAGE,
        Manifest.permission.WRITE_EXTERNAL_STORAGE
      ).filter {
        ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
      }
      if (needed.isNotEmpty()) {
        ActivityCompat.requestPermissions(this, needed.toTypedArray(), 1)
      }
    }
  }
}
