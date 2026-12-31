package com.weatheron.widgetdata

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import org.json.JSONObject

class WeatherONDepartureReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_START, Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED ->
        WeatherONDepartureNotification.restore(context)
      ACTION_END -> WeatherONDepartureNotification.endIfDue(context)
      ACTION_STOP -> WeatherONDepartureNotification.dismiss(context, intent.data?.schemeSpecificPart)
    }
  }
}

internal object WeatherONDepartureNotification {
  private const val CHANNEL_ID = "weatheron-departure-live"
  private const val NOTIFICATION_ID = 1206
  private const val LEAD_MILLIS = 60 * 60 * 1_000L
  private const val PREFERENCES = "weatheron_departure"
  private const val PAYLOAD_KEY = "payload"
  private const val ACTIVE_KEY = "active"
  private const val DISMISSED_KEY = "dismissed_plan"
  private const val PROMOTED_EXTRA = "android.requestPromotedOngoing"

  fun unavailableStatus() = statusJson(supported = false, enabled = false)

  // The Expo module and broadcast receiver run on different threads.
  @Synchronized
  fun startOrSchedule(context: Context, raw: String): String {
    val payload = DeparturePayload.parse(raw) ?: throw IllegalArgumentException("Invalid departure payload")
    val now = System.currentTimeMillis()
    val enabled = notificationsEnabled(context)
    if (!enabled || payload.departureAtMs <= now) {
      end(context)
      return statusJson(enabled = enabled)
    }
    val preferences = preferences(context)
    if (preferences.getString(DISMISSED_KEY, null) == payload.planKey) return statusJson()
    val active = payload.departureAtMs - LEAD_MILLIS <= now
    if (active) {
      cancelAlarm(context, ACTION_START, START_REQUEST_CODE)
      try {
        post(context, payload)
      } catch (_: SecurityException) {
        // Permission may have changed between the initial check and notify().
        end(context)
        return statusJson(enabled = false)
      }
    } else {
      // A later replacement must immediately retire the previous countdown.
      context.getSystemService(NotificationManager::class.java).cancel(NOTIFICATION_ID)
      schedule(context, ACTION_START, payload.departureAtMs - LEAD_MILLIS, START_REQUEST_CODE)
    }
    schedule(context, ACTION_END, payload.departureAtMs, END_REQUEST_CODE)
    preferences.edit().putString(PAYLOAD_KEY, raw).putBoolean(ACTIVE_KEY, active).remove(DISMISSED_KEY).apply()
    return statusJson(active = active, scheduled = !active, payload = payload)
  }

  @Synchronized
  fun status(context: Context): String {
    val enabled = notificationsEnabled(context)
    val preferences = preferences(context)
    val raw = preferences.getString(PAYLOAD_KEY, null) ?: return statusJson(enabled = enabled)
    val payload = DeparturePayload.parse(raw)
    if (!enabled || payload == null || payload.departureAtMs <= System.currentTimeMillis()) {
      end(context)
      return statusJson(enabled = enabled)
    }
    val active = preferences.getBoolean(ACTIVE_KEY, false)
    return statusJson(active = active, scheduled = !active, payload = payload)
  }

  @Synchronized
  fun restore(context: Context) {
    val raw = preferences(context).getString(PAYLOAD_KEY, null) ?: return
    if (DeparturePayload.parse(raw) == null) return end(context)
    startOrSchedule(context, raw)
  }

  @Synchronized
  fun endIfDue(context: Context) {
    // An alarm already in the receiver queue can belong to a replaced plan.
    val payload = preferences(context).getString(PAYLOAD_KEY, null)?.let(DeparturePayload::parse)
    if (payload == null || payload.departureAtMs <= System.currentTimeMillis()) end(context)
  }

  @Synchronized
  fun dismiss(context: Context, planKey: String?) {
    val payload = preferences(context).getString(PAYLOAD_KEY, null)?.let(DeparturePayload::parse)
    if (payload != null && payload.planKey == planKey) end(context, dismissedPlanKey = planKey)
  }

  @Synchronized
  fun end(context: Context, dismissedPlanKey: String? = null, clearDismissal: Boolean = false) {
    val preferences = preferences(context)
    cancelAlarm(context, ACTION_START, START_REQUEST_CODE)
    cancelAlarm(context, ACTION_END, END_REQUEST_CODE)
    context.getSystemService(NotificationManager::class.java).cancel(NOTIFICATION_ID)
    val editor = preferences.edit().remove(PAYLOAD_KEY).remove(ACTIVE_KEY)
    if (dismissedPlanKey != null) editor.putString(DISMISSED_KEY, dismissedPlanKey)
    if (clearDismissal) editor.remove(DISMISSED_KEY)
    editor.apply()
  }

  private fun post(context: Context, payload: DeparturePayload) {
    val manager = context.getSystemService(NotificationManager::class.java)
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(
        CHANNEL_ID,
        context.getString(R.string.weatheron_departure_channel),
        NotificationManager.IMPORTANCE_DEFAULT,
      ).apply {
        description = context.getString(R.string.weatheron_departure_channel_description)
        setSound(null, null)
        enableVibration(false)
      })
      // The end alarm can be delayed by Doze; the system can expire the UI itself.
      Notification.Builder(context, CHANNEL_ID)
        .setTimeoutAfter((payload.departureAtMs - System.currentTimeMillis()).coerceAtLeast(1L))
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(context)
    }

    val openIntent = Intent(Intent.ACTION_VIEW, Uri.parse(payload.deepLink)).setPackage(context.packageName)
    val stopIntent = Intent(context, WeatherONDepartureReceiver::class.java).setAction(ACTION_STOP)
      .setData(Uri.fromParts("weatheron-stop", payload.planKey, null))
    val stop = pendingBroadcast(context, STOP_REQUEST_CODE, stopIntent)
    val guidance = payload.localizedGuidance(context)
    val tint = when (payload.guidanceKind) {
      "wind", "rain-wind", "unknown" -> R.color.weatheron_widget_warning
      "rain" -> R.color.weatheron_widget_sky
      else -> R.color.weatheron_widget_action
    }
    builder
      .setSmallIcon(R.drawable.weatheron_status_icon)
      .setColor(context.getColor(tint))
      .setContentTitle(context.getString(R.string.weatheron_departure_title, payload.departureTimeLabel, payload.destinationName))
      .setContentText(guidance)
      .setSubText(context.getString(R.string.weatheron_departure_subtext))
      .setContentIntent(PendingIntent.getActivity(context, OPEN_REQUEST_CODE, openIntent, immutableFlags()))
      .setDeleteIntent(stop)
      .addAction(Notification.Action.Builder(null, context.getString(R.string.weatheron_departure_stop), stop).build())
      .setCategory(Notification.CATEGORY_NAVIGATION)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(true)
      .setWhen(payload.departureAtMs)
      .setUsesChronometer(true)
      .setChronometerCountDown(true)

    if (Build.VERSION.SDK_INT >= 36) {
      // Only the system chronometer ticks while the app sleeps. A fixed
      // progress value would stay frozen at the time of the last post.
      builder
        .setShortCriticalText(payload.departureTimeLabel)
        .setStyle(Notification.ProgressStyle().setProgressIndeterminate(true))
        .addExtras(Bundle().apply { putBoolean(PROMOTED_EXTRA, true) })
    } else {
      builder.setStyle(Notification.BigTextStyle().bigText(guidance))
    }
    manager.notify(NOTIFICATION_ID, builder.build())
  }

  private fun notificationsEnabled(context: Context): Boolean {
    val manager = context.getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
    if (!manager.areNotificationsEnabled()) return false
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
      manager.getNotificationChannel(CHANNEL_ID)?.importance != NotificationManager.IMPORTANCE_NONE
  }

  private fun schedule(context: Context, action: String, at: Long, requestCode: Int) {
    val alarm = context.getSystemService(AlarmManager::class.java)
    alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pendingBroadcast(
      context,
      requestCode,
      Intent(context, WeatherONDepartureReceiver::class.java).setAction(action),
    ))
  }

  private fun cancelAlarm(context: Context, action: String, requestCode: Int) {
    context.getSystemService(AlarmManager::class.java).cancel(pendingBroadcast(
      context,
      requestCode,
      Intent(context, WeatherONDepartureReceiver::class.java).setAction(action),
    ))
  }

  private fun pendingBroadcast(context: Context, requestCode: Int, intent: Intent) = PendingIntent.getBroadcast(
    context,
    requestCode,
    intent,
    immutableFlags(),
  )

  private fun immutableFlags() = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
  private fun preferences(context: Context) = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

  private fun statusJson(
    supported: Boolean = true,
    enabled: Boolean = true,
    active: Boolean = false,
    scheduled: Boolean = false,
    payload: DeparturePayload? = null,
  ) = JSONObject().apply {
    put("supported", supported)
    put("enabled", enabled)
    put("active", active)
    put("scheduled", scheduled)
    put("automaticStartSupported", true)
    put("automaticEndScheduled", active || scheduled)
    put("lifecycle", if (active) "active" else if (scheduled) "scheduled" else "inactive")
    if (payload != null) {
      put("activityId", "android-departure")
      put("destinationId", payload.destinationId)
      put("departureAt", payload.departureAt)
      put("guidance", payload.guidance)
    }
  }.toString()
}

private const val ACTION_START = "com.weatheron.DEPARTURE_START"
private const val ACTION_END = "com.weatheron.DEPARTURE_END"
private const val ACTION_STOP = "com.weatheron.DEPARTURE_STOP"
private const val START_REQUEST_CODE = 12061
private const val END_REQUEST_CODE = 12062
private const val STOP_REQUEST_CODE = 12063
private const val OPEN_REQUEST_CODE = 12064

private data class DeparturePayload(
  val destinationId: String,
  val destinationName: String,
  val departureAt: String,
  val departureAtMs: Long,
  val departureTimeLabel: String,
  val guidance: String,
  val guidanceKind: String?,
  val deepLink: String,
) {
  val planKey = "$destinationId:$departureAt"

  fun localizedGuidance(context: Context): String {
    val resource = when (guidanceKind) {
      "rain-wind" -> R.string.weatheron_guidance_rain_wind
      "rain" -> R.string.weatheron_guidance_rain
      "wind" -> R.string.weatheron_guidance_wind
      "clear" -> R.string.weatheron_guidance_clear
      "unknown" -> R.string.weatheron_guidance_unknown
      else -> return guidance
    }
    val suffix = guidance.substringAfter(" · ", "")
    return context.getString(resource) + if (suffix.isEmpty()) "" else " · $suffix"
  }

  companion object {
    fun parse(raw: String): DeparturePayload? = runCatching {
      val json = JSONObject(raw)
      val departureAt = json.getString("departureAt")
      DeparturePayload(
        destinationId = json.getString("destinationId"),
        destinationName = json.getString("destinationName"),
        departureAt = departureAt,
        departureAtMs = requireNotNull(parseWidgetInstant(departureAt)),
        departureTimeLabel = json.getString("departureTimeLabel"),
        guidance = json.getString("guidance"),
        guidanceKind = json.optString("guidanceKind").ifBlank { null },
        deepLink = json.getString("deepLink"),
      ).also {
        require(it.destinationId.isNotBlank() && it.destinationName.isNotBlank() && it.deepLink.startsWith("weatheron://"))
      }
    }.getOrNull()
  }
}
