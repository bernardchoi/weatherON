// From the repository root with kotlinc installed:
// mkdir -p .tmp-check
// kotlinc apps/mobile/modules/weatheron-widget-data/android/src/main/java/com/weatheron/widgetdata/WidgetTime.kt scripts/check-android-widget-time.kt -include-runtime -d .tmp-check/weatheron-time.jar
// java -jar .tmp-check/weatheron-time.jar
package com.weatheron.widgetdata

fun main() {
  val now = checkNotNull(parseWidgetInstant("2026-12-15T13:15:00.000Z"))
  check(now == 1797340500000L)
  check(parseWidgetInstant("2026-12-15T22:15:00+09:00") == now)
  check(parseWidgetInstant("2026-12-15T08:15:00.999222-05:00") == now + 999L)
  check(parseWidgetInstant("2026-12-15T13:15:00.1Z") == now + 100L)
  check(parseWidgetInstant("2026-12-15T22:15:00") == null)
  check(parseWidgetInstant("2026-02-30T22:15:00Z") == null)
  check(parseWidgetInstant("") == null)
  check(isCachedObservation(now, now, true, "kma"))
  check(!isCachedObservation(now, now + 3599999, false, "kma"))
  check(isCachedObservation(now, now + 3600000, false, "kma"))
  check(!isCachedObservation(now, now + 899999, false, "openmeteo"))
  check(isCachedObservation(now, now + 900000, false, "openmeteo"))
  check(isCachedObservation(now, now - 60001, false, "openmeteo"))
  check(isCachedObservation(null, now, false, "openmeteo"))
  fun clock(
    departure: String = "2026-12-15T13:45:00.000Z", expires: String = "2026-12-15T13:30:00Z",
    stale: Boolean = false, zone: String = "Asia/Seoul",
  ) = widgetDepartureTime(departure, expires, stale, zone, now)
  check(clock() == "22:45")
  check(clock(departure = "2026-12-15T22:15:00+09:00") == null)
  check(clock(departure = "2026-12-15T15:00:00Z") == null) // Tomorrow in Seoul.
  check(clock(expires = "2026-12-15T13:15:00Z") == null)
  check(clock(expires = "") == null)
  check(clock(stale = true) == null)
  check(clock(zone = "Invalid") == null)
  println("Android widget and departure timestamps, invalid inputs and stale observation limits passed")
}
