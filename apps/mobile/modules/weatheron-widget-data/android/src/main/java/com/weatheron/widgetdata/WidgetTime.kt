package com.weatheron.widgetdata

import java.text.SimpleDateFormat
import java.util.Locale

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
