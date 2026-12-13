package com.foxycutecore.foxymusic

import android.media.audiofx.Equalizer
import android.media.audiofx.LoudnessEnhancer
import android.os.Bundle
import android.util.Log
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import kotlin.math.log2
import kotlin.math.pow
import kotlin.math.roundToInt

/** Apply the shared EQ settings to the hardware bands available on this device. */
@androidx.annotation.OptIn(UnstableApi::class)
internal class PlaybackEqualizer {
  private var session = C.AUDIO_SESSION_ID_UNSET
  private var bands: Equalizer? = null
  private var boost: LoudnessEnhancer? = null
  private var settings = Bundle.EMPTY

  fun configure(player: ExoPlayer, args: Bundle) {
    settings = args
    val preamp = if (args.getBoolean("enabled")) args.getFloat("preamp") else 0f
    player.volume = args.getFloat("volume") * 10f.pow(preamp.coerceAtMost(0f) / 20f)
    attach(player.audioSessionId)
  }

  fun attach(id: Int) {
    if (session != id || !settings.getBoolean("enabled")) release()
    session = id
    val gains = settings.getFloatArray("gains") ?: return
    if (id == C.AUDIO_SESSION_ID_UNSET || !settings.getBoolean("enabled")) return
    try {
      val eq = bands ?: Equalizer(0, id).also { bands = it }
      val (min, max) = eq.bandLevelRange
      for (i in 0 until eq.numberOfBands) {
        val hz = eq.getCenterFreq(i.toShort()) / 1000f
        val index = log2(hz / 31.25f).roundToInt().coerceIn(gains.indices)
        val bass = if (hz <= 90) settings.getFloat("bassBoost") else 0f
        val level = ((gains[index] + bass) * 100).roundToInt().coerceIn(min.toInt(), max.toInt())
        eq.setBandLevel(i.toShort(), level.toShort())
      }
      eq.enabled = true
      val gain = (settings.getFloat("preamp") * 100).roundToInt()
      if (gain > 0) {
        val amp = boost ?: LoudnessEnhancer(id).also { boost = it }
        amp.setTargetGain(gain)
        amp.enabled = true
      } else boost?.enabled = false
    } catch (error: RuntimeException) {
      // Audio effects are optional and can be unavailable for a device's output route.
      Log.w("PlaybackEqualizer", "Audio effect unavailable", error)
    }
  }

  fun release() {
    bands?.release()
    bands = null
    boost?.release()
    boost = null
  }
}
