package com.weatheron.widgetdata

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

// Both bridge payloads use Date.toISOString(). Android 7 (API 24–25) has no java.time.
private val isoInstant = Regex("""(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})""")

internal fun parseWidgetInstant(value: String): Long? {
  val (time, fraction, offset) = isoInstant.matchEntire(value)?.destructured ?: return null
  val millis = fraction.take(3).padEnd(3, '0')
  val parser = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US).apply { isLenient = false }
  return runCatching { parser.parse("$time.$millis$offset")?.time }.getOrNull()
}

// Match Home's freshness window when the launcher re-renders an unchanged snapshot.
internal fun isCachedObservation(observedMs: Long?, nowMs: Long, stale: Boolean, source: String): Boolean {
  // The KMA forecast timestamp identifies the start of its hour.
  val validForMs = if (source == "kma") 60 * 60_000L else 15 * 60_000L
  return stale || observedMs == null || nowMs - observedMs !in -60_000L until validForMs
}

// A bare clock is only unambiguous for today's upcoming, unexpired route.
// Older snapshots without an expiry keep the weather-first layout.
internal fun widgetDepartureTime(
  departureAt: String, expiresAt: String, stale: Boolean, timeZone: String, nowMs: Long,
): String? {
  if (stale || timeZone.isBlank()) return null
  val departure = parseWidgetInstant(departureAt) ?: return null
  val expiry = parseWidgetInstant(expiresAt) ?: return null
  if (departure <= nowMs || expiry <= nowMs) return null
  val zone = TimeZone.getTimeZone(timeZone)
  if (zone.id == "GMT" && timeZone != "GMT") return null
  val day = SimpleDateFormat("yyyyMMdd", Locale.US).apply { this.timeZone = zone }
  if (day.format(Date(departure)) != day.format(Date(nowMs))) return null
  return SimpleDateFormat("HH:mm", Locale.US).apply { this.timeZone = zone }.format(Date(departure))
}
