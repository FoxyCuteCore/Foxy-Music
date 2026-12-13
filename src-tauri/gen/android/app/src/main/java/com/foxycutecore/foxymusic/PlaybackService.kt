package com.foxycutecore.foxymusic

import android.app.PendingIntent
import android.os.Bundle
import android.util.Log
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import org.json.JSONObject

internal val configurePlayback = SessionCommand("foxy.configure", Bundle.EMPTY)

internal fun Player.startPlayback() {
  if (mediaItemCount == 0) return
  if (playbackState == Player.STATE_ENDED) seekToDefaultPosition()
  if (playbackState == Player.STATE_IDLE) prepare()
  play()
}

@androidx.annotation.OptIn(UnstableApi::class)
class PlaybackService : MediaSessionService(), Player.Listener {
  private lateinit var player: ExoPlayer
  private lateinit var session: MediaSession
  private val equalizer = PlaybackEqualizer()
  private var resume = false
  private var errors = 0

  override fun onCreate() {
    super.onCreate()
    player = ExoPlayer.Builder(this)
      .setAudioAttributes(AudioAttributes.DEFAULT, true)
      .setHandleAudioBecomingNoisy(true)
      .setWakeMode(C.WAKE_MODE_LOCAL)
      .build()
    player.addListener(this)
    WidgetPlayer.player = player
    val open = PendingIntent.getActivity(
      this, 0, WidgetPlayer.openApp(this), PendingIntent.FLAG_IMMUTABLE
    )
    session = MediaSession.Builder(this, player)
      .setSessionActivity(open)
      .setCallback(Callback())
      .build()
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

  private inner class Callback : MediaSession.Callback {
    override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
      val result = super.onConnect(session, controller)
      if (controller.packageName != packageName) return result
      return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
        .setAvailableSessionCommands(result.availableSessionCommands.buildUpon().add(configurePlayback).build())
        .build()
    }

    override fun onCustomCommand(
      session: MediaSession, controller: MediaSession.ControllerInfo, command: SessionCommand, args: Bundle
    ) = if (command == configurePlayback) {
      val extras = Bundle().apply { putBoolean("shuffle", args.getBoolean("shuffle")) }
      session.setSessionExtras(extras)
      if (resume != args.getBoolean("resumePlayback")) {
        resume = args.getBoolean("resumePlayback")
        updateWidget()
      }
      player.setPreloadConfiguration(
        if (args.getBoolean("gapless")) ExoPlayer.PreloadConfiguration(5_000_000)
        else ExoPlayer.PreloadConfiguration.DEFAULT
      )
      equalizer.configure(player, args)
      Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
    } else super.onCustomCommand(session, controller, command, args)
  }

  override fun onAudioSessionIdChanged(audioSessionId: Int) = equalizer.attach(audioSessionId)

  override fun onIsPlayingChanged(isPlaying: Boolean) {
    if (isPlaying) errors = 0
  }

  override fun onPlayerError(error: PlaybackException) {
    Log.e("PlaybackService", "Unable to play current track", error)
    if (++errors < 3 && player.playWhenReady && player.hasNextMediaItem()) {
      player.seekToNextMediaItem()
      player.prepare()
    } else player.pause()
  }

  override fun onEvents(player: Player, events: Player.Events) {
    if (events.containsAny(Player.EVENT_MEDIA_ITEM_TRANSITION, Player.EVENT_MEDIA_METADATA_CHANGED,
        Player.EVENT_IS_PLAYING_CHANGED, Player.EVENT_PLAY_WHEN_READY_CHANGED, Player.EVENT_PLAYBACK_STATE_CHANGED)) {
      updateWidget()
    }
  }

  private fun updateWidget() {
    val track = player.currentMediaItem?.mediaMetadata?.let {
      JSONObject().put("title", it.title).put("artist", it.artist)
        .put("album", it.albumTitle).put("coverPath", it.artworkUri?.path)
    }
    MusicWidget.publish(applicationContext, track, player.playWhenReady && player.playbackState != Player.STATE_ENDED, resume)
  }

  override fun onDestroy() {
    WidgetPlayer.player = null
    player.removeListener(this)
    equalizer.release()
    player.release()
    session.release()
    MusicWidget.disconnect(applicationContext)
    super.onDestroy()
  }
}
