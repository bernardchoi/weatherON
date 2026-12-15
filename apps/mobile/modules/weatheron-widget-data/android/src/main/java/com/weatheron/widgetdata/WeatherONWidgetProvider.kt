package com.weatheron.widgetdata

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Locale
import kotlin.math.roundToInt

class WeatherONWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
    widgetIds.forEach { update(context, manager, it) }
  }

  override fun onAppWidgetOptionsChanged(
    context: Context, manager: AppWidgetManager, widgetId: Int, newOptions: Bundle,
  ) {
    update(context, manager, widgetId, newOptions)
  }

  companion object {
    private const val COMPACT_WIDTH = 150
    private const val COMPACT_HEIGHT = 96
    private const val WIDE_WIDTH = 250
    private const val WIDE_HEIGHT = 114

    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val widgetIds = manager.getAppWidgetIds(ComponentName(context, WeatherONWidgetProvider::class.java))
      widgetIds.forEach { update(context, manager, it) }
    }

    private fun update(
      context: Context,
      manager: AppWidgetManager,
      widgetId: Int,
      options: Bundle = manager.getAppWidgetOptions(widgetId),
    ) {
      val snapshot = readSnapshot(context)
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(snapshot.deepLink)).apply {
        setPackage(context.packageName)
      }
      val pendingIntent = PendingIntent.getActivity(
        context,
        widgetId,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val fontScale = context.resources.configuration.fontScale.coerceAtLeast(1f)
      fun layout(wide: Boolean): RemoteViews {
        val views = RemoteViews(context.packageName, if (wide) R.layout.weatheron_widget else R.layout.weatheron_widget_compact)
        val missing = context.getString(R.string.weatheron_widget_missing)
        val displayedTemperature = temperature(snapshot.temperatureC, snapshot.temperatureUnit) ?: missing
        val condition = conditionLabel(context, snapshot.condition)
        val compactLargeText = !wide && fontScale >= 1.5f
        views.setTextViewText(R.id.weatheron_widget_location, snapshot.locationName)
        views.setTextViewText(R.id.weatheron_widget_temperature, displayedTemperature)
        views.setTextViewText(R.id.weatheron_widget_condition, condition)
        // Keep the displayed place identifiable even if only two lines fit.
        views.setViewVisibility(R.id.weatheron_widget_condition, if (compactLargeText) View.GONE else View.VISIBLE)
        views.setContentDescription(
          R.id.weatheron_widget_temperature,
          if (compactLargeText) context.getString(R.string.weatheron_widget_compact_summary, displayedTemperature, condition) else null
        )
        if (wide) {
          views.setTextViewText(R.id.weatheron_widget_updated, snapshot.updatedLabel)
          val rain = snapshot.rainProbabilityPct?.let {
            java.text.NumberFormat.getPercentInstance(context.resources.configuration.locales[0]).format(it / 100.0)
          } ?: missing
          views.setTextViewText(
            R.id.weatheron_widget_detail,
            context.getString(R.string.weatheron_widget_feels_rain, temperature(snapshot.feelsLikeC, snapshot.temperatureUnit) ?: missing, rain)
          )
          views.setTextViewText(R.id.weatheron_widget_preparation, snapshot.preparation)
        }
        views.setOnClickPendingIntent(R.id.weatheron_widget_root, pendingIntent)
        return views
      }

      // Android 12+ launchers select the best fitting view as the widget resizes.
      // Give enlarged text extra vertical space; use compact when it cannot fit.
      val wideWidth = (WIDE_WIDTH + (fontScale - 1f) * 140).roundToInt()
      val wideHeight = (WIDE_HEIGHT + (fontScale - 1f) * 115).roundToInt()
      val views = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        RemoteViews(mapOf(
          SizeF(COMPACT_WIDTH.toFloat(), COMPACT_HEIGHT.toFloat()) to layout(false),
          SizeF(wideWidth.toFloat(), wideHeight.toFloat()) to layout(true),
        ))
      } else {
        // Legacy launchers only expose bounds, not the size of each host view.
        layout(
          options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) >= wideWidth &&
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT) >= wideHeight
        )
      }
      manager.updateAppWidget(widgetId, views)
    }

    private fun measure(location: JSONObject, key: String, flag: String): Int? =
      location.optDouble(key).takeIf { location.optBoolean(flag, true) && it.isFinite() }?.roundToInt()

    private fun readSnapshot(context: Context): WidgetViewData {
      // ponytail: 앱이 저장한 스냅샷만 사용함. 앱 미실행 중 독립 갱신이 필요하면 WorkManager에 기존 weather provider를 연결한다.
      val raw = context.getSharedPreferences(WIDGET_PREFERENCES, Context.MODE_PRIVATE)
        .getString(WIDGET_SNAPSHOT_KEY, null)
        ?: return WidgetViewData.placeholder(context)
      return runCatching {
        val store = JSONObject(raw)
        val selectedId = store.optString("selectedDestinationId")
        val destinations = store.optJSONArray("destinations")
        val selected = (0 until (destinations?.length() ?: 0))
          .mapNotNull { destinations?.optJSONObject(it) }
          .firstOrNull { selectedId.isNotEmpty() && it.optString("id") == selectedId }
        val location = selected ?: store.getJSONObject("current")
        val temperatureUnit = store.optJSONObject("localization")?.optString("temperatureUnit", "celsius") ?: "celsius"
        val temperature = measure(location, "temperatureC", "temperatureAvailable")
        val feelsLike = measure(location, "feelsLikeC", "feelsLikeAvailable")
        val rain = measure(location, "rainProbabilityPct", "rainProbabilityAvailable")?.takeIf { it in 0..100 }
        val conditionAvailable = location.optBoolean("conditionAvailable", true)
        WidgetViewData(
          locationName = location.optString("locationName", "WeatherON"),
          temperatureC = temperature,
          feelsLikeC = feelsLike,
          condition = if (conditionAvailable) location.optString("condition", "checking") else "checking",
          rainProbabilityPct = rain,
          preparation = if (conditionAvailable) preparation(context, location, temperature != null && rain != null)
            else context.getString(R.string.weatheron_widget_open_prep),
          updatedLabel = formatWeatherValidTime(
            context, location.optString("weatherValidInstant"),
            location.optString("weatherValidTimeZone"), location.optBoolean("weatherStale"),
          ),
          deepLink = location.optString("deepLink", "weatheron://home"),
          temperatureUnit = temperatureUnit,
        )
      }.getOrDefault(WidgetViewData.placeholder(context))
    }

    private fun preparation(context: Context, location: JSONObject, hasWeather: Boolean): String {
      val items = buildList {
        if (location.optBoolean("umbrellaNeeded")) add(context.getString(R.string.weatheron_widget_umbrella))
        if (location.optBoolean("outerNeeded")) add(context.getString(R.string.weatheron_widget_outer))
        if (location.optBoolean("maskNeeded")) add(context.getString(R.string.weatheron_widget_mask))
      }
      return when {
        items.isNotEmpty() -> context.getString(R.string.weatheron_widget_pack, items.joinToString(" · "))
        hasWeather -> context.getString(R.string.weatheron_widget_prep_low)
        else -> context.getString(R.string.weatheron_widget_open_prep)
      }
    }

    private fun formatWeatherValidTime(context: Context, value: String, sourceZone: String, stale: Boolean): String = runCatching {
      val instant = Instant.parse(value)
      val zone = if (sourceZone.isBlank()) ZoneOffset.UTC else ZoneId.of(sourceZone)
      val local = instant.atZone(zone)
      val priorDay = local.toLocalDate() != Instant.now().atZone(zone).toLocalDate()
      val locale = context.resources.configuration.locales[0] ?: Locale.ENGLISH
      val timeSkeleton = if (android.text.format.DateFormat.is24HourFormat(context)) "Hm" else "hma"
      val skeleton = if (stale || priorDay) "Md$timeSkeleton" else timeSkeleton
      val pattern = android.text.format.DateFormat.getBestDateTimePattern(locale, skeleton)
      val formatter = java.time.format.DateTimeFormatter.ofPattern(pattern, locale)
      val zoneSuffix = if (sourceZone.isBlank()) " UTC" else ""
      val label = if (stale) R.string.weatheron_widget_cached_weather else R.string.weatheron_widget_updated
      context.getString(label, formatter.format(local) + zoneSuffix)
    }.getOrDefault("")

    private fun temperature(valueC: Int?, unit: String): String? = valueC?.let {
      if (unit == "fahrenheit") "${(it * 9.0 / 5.0 + 32).roundToInt()}°F" else "${it}°C"
    }

    private fun conditionLabel(context: Context, condition: String): String = context.getString(when (condition) {
      "checking", "unknown", "unavailable" -> R.string.weatheron_widget_checking
      "clear" -> R.string.weatheron_condition_clear
      "rain" -> R.string.weatheron_condition_rain
      "snow" -> R.string.weatheron_condition_snow
      "sleet" -> R.string.weatheron_condition_sleet
      "hail", "storm-hail" -> R.string.weatheron_condition_hail
      "mixed" -> R.string.weatheron_condition_mixed
      "storm" -> R.string.weatheron_condition_storm
      "dust" -> R.string.weatheron_condition_dust
      "cloud" -> R.string.weatheron_condition_cloud
      else -> R.string.weatheron_widget_checking
    })
  }
}

private data class WidgetViewData(
  val locationName: String,
  val temperatureC: Int?,
  val feelsLikeC: Int?,
  val condition: String,
  val rainProbabilityPct: Int?,
  val preparation: String,
  val updatedLabel: String,
  val deepLink: String,
  val temperatureUnit: String,
) {
  companion object {
    fun placeholder(context: Context) = WidgetViewData(
      locationName = "WeatherON",
      temperatureC = null,
      feelsLikeC = null,
      condition = "checking",
      rainProbabilityPct = null,
      preparation = context.getString(R.string.weatheron_widget_open_prep),
      updatedLabel = "",
      deepLink = "weatheron://home",
      temperatureUnit = "celsius",
    )
  }
}
