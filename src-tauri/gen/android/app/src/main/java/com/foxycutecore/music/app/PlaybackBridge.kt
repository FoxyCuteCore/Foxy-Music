package com.foxycutecore.music.app

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewFeature
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ExecutionException

internal class PlaybackBridge : Player.Listener {
  private var channel: JavaScriptReplyProxy? = null
  private var connection: ListenableFuture<MediaController>? = null
  private var controller: MediaController? = null
  private var pendingAction: String? = null

  fun receive(context: Context, data: String, reply: JavaScriptReplyProxy) {
    channel = reply
    try {
      val command = JSONObject(data)
      val action = command.getString("action")
      if (action == "connect") return connect(context)
      val player = controller ?: return report("Android player is disconnected")
      when (action) {
        "queue" -> {
          updateQueue(player, command)
          runPendingAction(player)
        }
        "jump" -> {
          player.seekToDefaultPosition(command.getInt("index"))
          player.startPlayback()
        }
        "play", "pause" -> WidgetPlayer.control(player, action)
        "seek" -> player.seekTo(command.getLong("position"))
        "position" -> sendState(player)
        "configure" -> configure(player, command)
        else -> report("Unknown playback command")
      }
    } catch (error: JSONException) {
      Log.e(TAG, "Invalid playback command", error)
      report("Invalid playback command")
    }
  }

  private fun connect(context: Context) {
    controller?.let { return sendState(it, initial = true) }
    if (connection != null) return
    val token = SessionToken(context, ComponentName(context, PlaybackService::class.java))
    val future = MediaController.Builder(context, token).buildAsync()
    connection = future
    future.addListener({
      if (connection !== future) return@addListener
      try {
        val player = future.get()
        controller = player
        player.addListener(this)
        sendState(player, initial = true)
        runPendingAction(player)
      } catch (error: ExecutionException) {
        connection = null
        Log.e(TAG, "Unable to connect to playback service", error)
        report("Unable to connect to Android playback")
      }
    }, ContextCompat.getMainExecutor(context))
  }

  fun widgetIntent(intent: Intent) {
    val action = intent.action ?: return
    if (!action.startsWith(WidgetPlayer.ACTION)) return
    pendingAction = action.removePrefix(WidgetPlayer.ACTION)
    intent.action = null
    controller?.let { runPendingAction(it) }
  }

  private fun runPendingAction(player: Player) {
    if (player.currentMediaItem == null) return
    pendingAction?.let { WidgetPlayer.control(player, it) }
    pendingAction = null
  }

  private fun mediaItem(song: JSONObject): MediaItem {
    val uri = Uri.fromFile(File(song.getString("path")))
    val metadata = MediaMetadata.Builder()
      .setTitle(song.getString("title"))
      .setArtist(song.getString("artist"))
      .setAlbumTitle(song.getString("album"))
    if (!song.isNull("coverPath")) metadata.setArtworkUri(Uri.fromFile(File(song.getString("coverPath"))))
    // Keep the shared queue on the session for reconnects, not in public notification metadata.
    val request = MediaItem.RequestMetadata.Builder().setMediaUri(uri)
      .setExtras(Bundle().apply { putString("song", song.toString()) }).build()
    return MediaItem.Builder().setMediaId(song.getString("id")).setUri(uri)
      .setMediaMetadata(metadata.build()).setRequestMetadata(request).build()
  }

  private fun updateQueue(player: Player, command: JSONObject) {
    val queue = command.getJSONArray("queue")
    val index = command.getInt("index")
    if (index !in 0 until queue.length()) {
      player.pause()
      player.clearMediaItems()
      return
    }
    val items = List(queue.length()) { mediaItem(queue.getJSONObject(it)) }
    val start = command.getBoolean("start")
    val current = player.currentMediaItem
    if (!start && current != null && current.requestMetadata.mediaUri == items[index].requestMetadata.mediaUri) {
      // Edits and Auto Flow must not rebuffer the track that's already playing.
      val old = player.currentMediaItemIndex
      player.replaceMediaItems(old + 1, player.mediaItemCount, items.subList(index + 1, items.size))
      if (current.mediaMetadata != items[index].mediaMetadata) player.replaceMediaItem(old, items[index])
      player.replaceMediaItems(0, old, items.subList(0, index))
    } else {
      player.setMediaItems(items, index, command.getLong("position"))
      if (start) player.startPlayback()
    }
  }

  private fun configure(player: MediaController, command: JSONObject) {
    player.repeatMode = when (command.getString("repeat")) {
      "one" -> Player.REPEAT_MODE_ONE
      "all" -> Player.REPEAT_MODE_ALL
      else -> Player.REPEAT_MODE_OFF
    }
    val eq = command.getJSONObject("equalizer")
    val gains = eq.getJSONArray("gains")
    val args = Bundle().apply {
      putBoolean("resumePlayback", command.getBoolean("resumePlayback"))
      putBoolean("shuffle", command.getBoolean("shuffle"))
      putBoolean("gapless", command.getBoolean("gapless"))
      putFloat("volume", command.getDouble("volume").toFloat())
      putBoolean("enabled", eq.getBoolean("enabled"))
      putFloat("preamp", eq.getDouble("preamp").toFloat())
      putFloat("bassBoost", eq.getDouble("bassBoost").toFloat())
      putFloatArray("gains", FloatArray(gains.length()) { gains.getDouble(it).toFloat() })
    }
    player.sendCustomCommand(configurePlayback, args)
  }

  override fun onEvents(player: Player, events: Player.Events) = sendState(player)

  override fun onPlayerError(error: PlaybackException) = report("Can't play this track on Android")

  private fun report(message: String) {
    post(JSONObject().put("error", message))
  }

  private fun post(message: JSONObject) {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      channel?.postMessage(message.toString())
    }
  }

  fun refresh() {
    controller?.let { sendState(it) }
  }

  private fun sendState(player: Player, initial: Boolean = false) {
    val state = JSONObject()
      .put("index", if (player.mediaItemCount == 0) -1 else player.currentMediaItemIndex)
      .put("position", player.currentPosition)
      .put("duration", player.duration.coerceAtLeast(0))
      .put("playing", player.playWhenReady && player.playbackState != Player.STATE_ENDED)
      .put("audible", player.isPlaying)
    if (initial) {
      val queue = JSONArray()
      for (i in 0 until player.mediaItemCount) {
        val song = player.getMediaItemAt(i).requestMetadata.extras?.getString("song")
        if (song == null) return report("Unable to restore the Android queue")
        queue.put(JSONObject(song))
      }
      state.put("queue", queue).put("shuffle", controller?.sessionExtras?.getBoolean("shuffle"))
        .put("repeat", when (player.repeatMode) {
          Player.REPEAT_MODE_ONE -> "one"
          Player.REPEAT_MODE_ALL -> "all"
          else -> "off"
        })
    }
    post(state)
  }

  fun detach() {
    channel = null
    controller?.removeListener(this)
    controller = null
    val future = connection
    connection = null
    future?.let { MediaController.releaseFuture(it) }
  }

  companion object {
    private const val TAG = "PlaybackBridge"
  }
}
