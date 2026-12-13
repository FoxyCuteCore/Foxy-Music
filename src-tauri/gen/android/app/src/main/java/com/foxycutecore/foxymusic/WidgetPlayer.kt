package com.foxycutecore.foxymusic

import android.content.Context
import android.content.Intent
import androidx.media3.common.Player

internal object WidgetPlayer {
  const val ACTION = "com.foxycutecore.foxymusic.widget."
  var player: Player? = null

  fun send(context: Context, action: String) {
    val current = player
    if (current?.currentMediaItem == null) {
      context.startActivity(openApp(context).setAction(ACTION + action))
    } else control(current, action)
  }

  fun control(player: Player, action: String) {
    when (action) {
      "play" -> player.startPlayback()
      "pause" -> player.pause()
      "previous" -> player.seekToPrevious()
      "next" -> if (player.hasNextMediaItem()) {
        player.seekToNextMediaItem()
        player.startPlayback()
      }
    }
  }

  fun openApp(context: Context) = Intent(context, MainActivity::class.java)
    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
}
