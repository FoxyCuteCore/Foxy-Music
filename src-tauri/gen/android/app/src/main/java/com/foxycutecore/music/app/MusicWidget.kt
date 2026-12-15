package com.foxycutecore.music.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.View
import android.view.WindowManager
import android.widget.RemoteViews
import androidx.core.content.edit
import org.json.JSONException
import org.json.JSONObject
import java.util.concurrent.Executors

class MusicWidget : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    when (val action = intent.action) {
      "previous", "play", "pause", "next" -> WidgetPlayer.send(context, action)
      else -> super.onReceive(context, intent)
    }
  }

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    refresh(context)
  }

  override fun onAppWidgetOptionsChanged(
    context: Context, manager: AppWidgetManager, id: Int, options: Bundle
  ) {
    refresh(context)
  }

  override fun onDisabled(context: Context) {
    refresh(context, disabled = true)
  }

  private fun refresh(context: Context, disabled: Boolean = false) {
    val pending = goAsync()
    worker.execute {
      try {
        if (disabled) {
          artwork = null
          context.getSharedPreferences(TAG, Context.MODE_PRIVATE).edit { remove(TRACK) }
        } else {
          render(context.applicationContext)
        }
      } finally {
        pending.finish()
      }
    }
  }

  companion object {
    private const val TAG = "MusicWidget"
    private const val TRACK = "track"
    private data class Playback(val track: JSONObject?, val playing: Boolean, val resume: Boolean)

    // Serialize artwork decoding and updates so an older cover cannot replace a newer track.
    private val worker = Executors.newSingleThreadExecutor()
    private var live: Playback? = null
    private var artwork: Pair<String, Bitmap>? = null

    internal fun publish(context: Context, track: JSONObject?, playing: Boolean, resume: Boolean) {
      worker.execute {
        live = Playback(track, playing, resume)
        render(context)
      }
    }

    internal fun disconnect(context: Context) {
      worker.execute {
        live = null
        render(context)
      }
    }

    private fun currentTrack(context: Context): JSONObject? {
      val prefs = context.getSharedPreferences(TAG, Context.MODE_PRIVATE)
      val player = live
      if (player != null) {
        val saved = if (player.resume) player.track?.toString() else null
        prefs.edit { putString(TRACK, saved) }
        return player.track
      }
      return try {
        prefs.getString(TRACK, null)?.let { JSONObject(it) }
      } catch (error: JSONException) {
        Log.w(TAG, "Discarding invalid saved track", error)
        prefs.edit { remove(TRACK) }
        null
      }
    }

    private fun render(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, MusicWidget::class.java))
      if (ids.isEmpty()) return

      val track = currentTrack(context)
      val sizes = ids.associateWith { manager.getAppWidgetOptions(it) }
      val edgeDp = sizes.values.maxOf {
        maxOf(
          it.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH),
          it.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
        )
      }
      val path = track?.takeUnless { it.isNull("coverPath") }?.getString("coverPath")
      val cover = path?.let { loadCover(context, it, edgeDp) }
      if (path == null) artwork = null
      val open = PendingIntent.getActivity(
        context, 0, WidgetPlayer.openApp(context), PendingIntent.FLAG_IMMUTABLE
      )
      for ((id, options) in sizes) {
        val tall = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT) >= 160
        val views = RemoteViews(context.packageName, R.layout.music_widget)
        views.setOnClickPendingIntent(android.R.id.background, open)
        if (cover == null) views.setImageViewResource(R.id.widget_art, 0)
        else views.setImageViewBitmap(R.id.widget_art, cover)
        views.bindTrack(context, track, tall)
        manager.updateAppWidget(id, views)
      }
    }

    private fun RemoteViews.bindTrack(context: Context, track: JSONObject?, tall: Boolean) {
      val title = track?.optString("title") ?: context.getString(R.string.app_name)
      val artist = track?.optString("artist") ?: context.getString(R.string.widget_empty)
      val album = track?.optString("album").orEmpty()
      val details = if (tall || album.isBlank()) artist
        else context.getString(R.string.widget_details, artist, album)
      setTextViewText(R.id.widget_title, title)
      setTextViewText(R.id.widget_artist, details)
      setTextViewText(R.id.widget_album, album)
      setViewVisibility(R.id.widget_album, if (tall && album.isNotBlank()) View.VISIBLE else View.GONE)
      setViewVisibility(R.id.widget_controls, if (track == null) View.GONE else View.VISIBLE)
      if (track == null) return

      val playing = live?.playing == true
      val label = if (playing) R.string.widget_pause else R.string.widget_play
      setImageViewResource(R.id.widget_play, if (playing) R.drawable.widget_pause else R.drawable.widget_play)
      setContentDescription(R.id.widget_play, context.getString(label))
      setOnClickPendingIntent(R.id.widget_previous, control(context, "previous"))
      setOnClickPendingIntent(R.id.widget_play, control(context, if (playing) "pause" else "play"))
      setOnClickPendingIntent(R.id.widget_next, control(context, "next"))
    }

    private fun control(context: Context, action: String): PendingIntent {
      if (live == null) {
        val open = WidgetPlayer.openApp(context).setAction(WidgetPlayer.ACTION + action)
        return PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE)
      }
      val intent = Intent(context, MusicWidget::class.java).setAction(action)
      return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)
    }

    private fun loadCover(context: Context, path: String, edgeDp: Int): Bitmap? {
      val metrics = context.resources.displayMetrics
      val bounds = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        context.getSystemService(WindowManager::class.java)?.currentWindowMetrics?.bounds
      } else null
      val cap = if (bounds != null && !bounds.isEmpty) 6L * bounds.width() * bounds.height()
        else 6L * metrics.widthPixels * metrics.heightPixels
      if (cap < 4) {
        Log.w(TAG, "Cannot determine the widget bitmap budget")
        return null
      }
      val edge = ((if (edgeDp > 0) edgeDp else 250) * metrics.density).toInt().coerceIn(1, 512)
      val key = "$edge:$path"
      artwork?.let { if (it.first == key && it.second.allocationByteCount <= cap) return it.second }
      val options = BitmapFactory.Options().apply {
        inJustDecodeBounds = true
        inSampleSize = 1
        inPreferredConfig = Bitmap.Config.RGB_565
      }
      BitmapFactory.decodeFile(path, options)
      if (options.outWidth <= 0 || options.outHeight <= 0) {
        Log.w(TAG, "Cover is missing or unreadable")
        return null
      }
      // Allow four bytes per pixel for covers with transparency, even when requesting RGB_565.
      var width = options.outWidth
      var height = options.outHeight
      while (maxOf(width, height) > edge || 4L * width * height > cap) {
        options.inSampleSize *= 2
        width = (width + 1) / 2
        height = (height + 1) / 2
      }
      options.inJustDecodeBounds = false
      val bitmap = BitmapFactory.decodeFile(path, options)
      if (bitmap == null || bitmap.allocationByteCount > cap) {
        Log.w(TAG, "Could not load cover within the widget bitmap budget")
        return null
      }
      artwork = key to bitmap
      return bitmap
    }
  }
}
