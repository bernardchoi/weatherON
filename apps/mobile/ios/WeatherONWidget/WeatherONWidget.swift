import AppIntents
import SwiftUI
import WidgetKit
import UIKit

private let appGroupIdentifier = "group.com.weatheron.mobile"
private let widgetStoreKey = "weatheron.widget.store.v2"
private let widgetStoreRelativePath = "Library/Application Support/WeatherONWidget/weatheron-widget-store-v2.json"
private let legacySnapshotKey = "weatheron.widget.snapshot.v1"
private let currentLocationEntityID = "__current__"
private let homeDeepLink = URL(string: "weatheron://home")!

private let snapshotDateFormatter: ISO8601DateFormatter = {
  let formatter = ISO8601DateFormatter()
  formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
  return formatter
}()

private let fallbackSnapshotDateFormatter = ISO8601DateFormatter()

private struct WeatherONWidgetLocalization: Codable {
  let languageTag: String
  let temperatureUnit: String
  let distanceUnit: String
  let uses24HourClock: Bool

  static let fallback = WeatherONWidgetLocalization(
    languageTag: "en-US",
    temperatureUnit: "celsius",
    distanceUnit: "meter",
    uses24HourClock: false
  )
}

private struct WeatherONHourlySnapshot: Codable, Hashable, Identifiable {
  let time: String
  let temperatureC: Int?
  let condition: String
  let rainProbabilityPct: Int?

  var id: String { time }

  private enum CodingKeys: String, CodingKey {
    case time
    case temperatureC
    case condition
    case rainProbabilityPct
  }

  init(time: String, temperatureC: Int, condition: String, rainProbabilityPct: Int) {
    self.time = time
    self.temperatureC = temperatureC
    self.condition = condition
    self.rainProbabilityPct = rainProbabilityPct
  }

  init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: CodingKeys.self)
    let availability = try decoder.container(keyedBy: WeatherONAvailability.self)
    time = try values.decodeIfPresent(String.self, forKey: .time) ?? "--:--"
    temperatureC = try availability.decodeIfPresent(Bool.self, forKey: .temperatureAvailable) == false
      ? nil : values.decodeIfPresent(Int.self, forKey: .temperatureC)
    condition = try availability.decodeIfPresent(Bool.self, forKey: .conditionAvailable) == false
      ? "unknown" : values.decodeIfPresent(String.self, forKey: .condition) ?? "unknown"
    rainProbabilityPct = try availability.decodeIfPresent(Bool.self, forKey: .rainProbabilityAvailable) == false
      ? nil : values.decodeIfPresent(Int.self, forKey: .rainProbabilityPct)
  }
}

// Older deliveries omit availability flags. In that case use the actual value, if present.
private enum WeatherONAvailability: String, CodingKey {
  case temperatureAvailable, feelsLikeAvailable, conditionAvailable
  case rainProbabilityAvailable, humidityAvailable, windAvailable, weatherValidInstant
}

private struct WeatherONOutfitItem: Codable, Hashable, Identifiable {
  let category: String
  let name: String

  var id: String { "\(category):\(name)" }

  private enum CodingKeys: String, CodingKey {
    case category
    case name
  }

  init(category: String, name: String) {
    self.category = category
    self.name = name
  }

  init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: CodingKeys.self)
    category = try values.decodeIfPresent(String.self, forKey: .category) ?? "top"
    name = try values.decodeIfPresent(String.self, forKey: .name) ?? "추천 코디"
  }
}

private struct WeatherONLocationSnapshot: Codable, Hashable {
  let id: String
  let kind: String
  let locationName: String
  let latitude: Double?
  let longitude: Double?
  let timeZone: String?
  let temperatureC: Int?
  let feelsLikeC: Int?
  let condition: String
  let conditionLabel: String
  let rainProbabilityPct: Int?
  let humidityPct: Int?
  let windMs: Double?
  let umbrellaNeeded: Bool
  let outerNeeded: Bool
  let maskNeeded: Bool
  let outfitSummary: String
  let outfitItems: [WeatherONOutfitItem]
  let outfitVariant: String
  let observedAt: String
  let weatherStale: Bool
  let preparationUnavailable: Bool
  // Native weather can be newer than the app-generated advice.
  let adviceNeedsRefresh: Bool
  let routeStale: Bool
  let routeRequiresConfirmation: Bool
  let routeExpiresAt: String?
  let hourly: [WeatherONHourlySnapshot]
  let departureTime: String?
  let arrivalTime: String?
  let departureAt: String?
  let arrivalAt: String?
  let travelMinutes: Int?
  let routeMessage: String?
  let routeUpdatedAt: String?
  let nowArrivalAt: String?
  let nowArrivalDescription: String?
  let nowArrivalReferenceDescription: String?
  let nowRouteUpdatedAt: String?
  let nowRouteExpiresAt: String?
  let transportMode: String?
  let deepLink: String

  var isDestination: Bool { kind == "destination" }
  var deepLinkURL: URL { URL(string: deepLink) ?? homeDeepLink }

  private enum CodingKeys: String, CodingKey {
    case id
    case kind
    case locationName
    case latitude
    case longitude
    case timeZone
    case temperatureC
    case feelsLikeC
    case condition
    case conditionLabel
    case rainProbabilityPct
    case humidityPct
    case windMs
    case umbrellaNeeded
    case outerNeeded
    case maskNeeded
    case outfitSummary
    case outfitItems
    case outfitVariant
    case preparationUnavailable, adviceNeedsRefresh, observedAt, weatherStale, routeStale, routeExpiresAt, routeRequiresConfirmation
    case hourly
    case departureTime
    case arrivalTime
    case departureAt
    case arrivalAt
    case travelMinutes
    case routeMessage
    case routeUpdatedAt
    case nowArrivalAt
    case nowArrivalDescription
    case nowArrivalReferenceDescription
    case nowRouteUpdatedAt
    case nowRouteExpiresAt
    case transportMode
    case deepLink
  }

  init(
    id: String,
    kind: String,
    locationName: String,
    latitude: Double? = nil,
    longitude: Double? = nil,
    timeZone: String? = nil,
    temperatureC: Int?,
    feelsLikeC: Int?,
    condition: String,
    conditionLabel: String,
    rainProbabilityPct: Int?,
    humidityPct: Int?,
    windMs: Double?,
    umbrellaNeeded: Bool,
    outerNeeded: Bool,
    maskNeeded: Bool,
    outfitSummary: String,
    outfitItems: [WeatherONOutfitItem],
    outfitVariant: String,
    observedAt: String,
    hourly: [WeatherONHourlySnapshot],
    departureTime: String?,
    arrivalTime: String?,
    travelMinutes: Int?,
    transportMode: String?,
    deepLink: String,
    routeMessage: String? = nil,
    routeUpdatedAt: String? = nil,
    nowArrivalAt: String? = nil,
    nowArrivalDescription: String? = nil,
    nowArrivalReferenceDescription: String? = nil,
    nowRouteUpdatedAt: String? = nil,
    nowRouteExpiresAt: String? = nil,
    departureAt: String? = nil,
    arrivalAt: String? = nil,
    preparationUnavailable: Bool = false,
    adviceNeedsRefresh: Bool = false,
    routeStale: Bool = false,
    routeRequiresConfirmation: Bool = false,
    routeExpiresAt: String? = nil
  ) {
    self.id = id
    self.kind = kind
    self.locationName = locationName
    self.latitude = latitude
    self.longitude = longitude
    self.timeZone = timeZone
    self.temperatureC = temperatureC
    self.feelsLikeC = feelsLikeC
    self.condition = condition
    self.conditionLabel = conditionLabel
    self.rainProbabilityPct = rainProbabilityPct
    self.humidityPct = humidityPct
    self.windMs = windMs
    self.umbrellaNeeded = umbrellaNeeded
    self.outerNeeded = outerNeeded
    self.maskNeeded = maskNeeded
    self.outfitSummary = outfitSummary
    self.outfitItems = outfitItems
    self.outfitVariant = outfitVariant
    self.observedAt = observedAt
    self.weatherStale = false
    self.preparationUnavailable = preparationUnavailable
    self.adviceNeedsRefresh = adviceNeedsRefresh
    self.routeStale = routeStale
    self.routeRequiresConfirmation = routeRequiresConfirmation
    self.routeExpiresAt = routeExpiresAt
    self.hourly = hourly
    self.departureTime = departureTime
    self.arrivalTime = arrivalTime
    self.departureAt = departureAt
    self.arrivalAt = arrivalAt
    self.travelMinutes = travelMinutes
    self.routeMessage = routeMessage
    self.routeUpdatedAt = routeUpdatedAt
    self.nowArrivalAt = nowArrivalAt
    self.nowArrivalDescription = nowArrivalDescription
    self.nowArrivalReferenceDescription = nowArrivalReferenceDescription
    self.nowRouteUpdatedAt = nowRouteUpdatedAt
    self.nowRouteExpiresAt = nowRouteExpiresAt
    self.transportMode = transportMode
    self.deepLink = deepLink
  }

  init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: CodingKeys.self)
    let availability = try decoder.container(keyedBy: WeatherONAvailability.self)
    id = try values.decodeIfPresent(String.self, forKey: .id) ?? "current"
    kind = try values.decodeIfPresent(String.self, forKey: .kind) ?? "current"
    locationName = try values.decodeIfPresent(String.self, forKey: .locationName) ?? "WeatherON"
    latitude = try values.decodeIfPresent(Double.self, forKey: .latitude)
    longitude = try values.decodeIfPresent(Double.self, forKey: .longitude)
    timeZone = try values.decodeIfPresent(String.self, forKey: .timeZone)
    temperatureC = try availability.decodeIfPresent(Bool.self, forKey: .temperatureAvailable) == false
      ? nil : values.decodeIfPresent(Int.self, forKey: .temperatureC)
    feelsLikeC = try availability.decodeIfPresent(Bool.self, forKey: .feelsLikeAvailable) == false
      ? nil : values.decodeIfPresent(Int.self, forKey: .feelsLikeC)
    condition = try availability.decodeIfPresent(Bool.self, forKey: .conditionAvailable) == false
      ? "unknown" : values.decodeIfPresent(String.self, forKey: .condition) ?? "unknown"
    conditionLabel = try values.decodeIfPresent(String.self, forKey: .conditionLabel) ?? "날씨 확인 중"
    rainProbabilityPct = try availability.decodeIfPresent(Bool.self, forKey: .rainProbabilityAvailable) == false
      ? nil : values.decodeIfPresent(Int.self, forKey: .rainProbabilityPct)
    humidityPct = try availability.decodeIfPresent(Bool.self, forKey: .humidityAvailable) == false
      ? nil : values.decodeIfPresent(Int.self, forKey: .humidityPct)
    windMs = try availability.decodeIfPresent(Bool.self, forKey: .windAvailable) == false
      ? nil : values.decodeIfPresent(Double.self, forKey: .windMs)
    umbrellaNeeded = try values.decodeIfPresent(Bool.self, forKey: .umbrellaNeeded) ?? false
    outerNeeded = try values.decodeIfPresent(Bool.self, forKey: .outerNeeded) ?? false
    maskNeeded = try values.decodeIfPresent(Bool.self, forKey: .maskNeeded) ?? false
    outfitSummary = try values.decodeIfPresent(String.self, forKey: .outfitSummary) ?? "코디 준비 중"
    outfitItems = try values.decodeIfPresent([WeatherONOutfitItem].self, forKey: .outfitItems) ?? []
    outfitVariant = try values.decodeIfPresent(String.self, forKey: .outfitVariant) ?? "default"
    observedAt = try availability.decodeIfPresent(String.self, forKey: .weatherValidInstant)
      ?? values.decodeIfPresent(String.self, forKey: .observedAt) ?? ""
    preparationUnavailable = try values.decodeIfPresent(Bool.self, forKey: .preparationUnavailable) ?? false
    adviceNeedsRefresh = try values.decodeIfPresent(Bool.self, forKey: .adviceNeedsRefresh) ?? false
    weatherStale = try values.decodeIfPresent(Bool.self, forKey: .weatherStale) ?? false
    routeRequiresConfirmation = try values.decodeIfPresent(Bool.self, forKey: .routeRequiresConfirmation) ?? false
    routeStale = try values.decodeIfPresent(Bool.self, forKey: .routeStale) ?? false
    routeExpiresAt = try values.decodeIfPresent(String.self, forKey: .routeExpiresAt)
    hourly = try values.decodeIfPresent([WeatherONHourlySnapshot].self, forKey: .hourly) ?? []
    departureTime = try values.decodeIfPresent(String.self, forKey: .departureTime)
    arrivalTime = try values.decodeIfPresent(String.self, forKey: .arrivalTime)
    departureAt = try values.decodeIfPresent(String.self, forKey: .departureAt)
    arrivalAt = try values.decodeIfPresent(String.self, forKey: .arrivalAt)
    travelMinutes = try values.decodeIfPresent(Int.self, forKey: .travelMinutes)
    routeMessage = try values.decodeIfPresent(String.self, forKey: .routeMessage)
    routeUpdatedAt = try values.decodeIfPresent(String.self, forKey: .routeUpdatedAt)
    nowArrivalAt = try values.decodeIfPresent(String.self, forKey: .nowArrivalAt)
    nowArrivalDescription = try values.decodeIfPresent(String.self, forKey: .nowArrivalDescription)
    nowArrivalReferenceDescription = try values.decodeIfPresent(String.self, forKey: .nowArrivalReferenceDescription)
    nowRouteUpdatedAt = try values.decodeIfPresent(String.self, forKey: .nowRouteUpdatedAt)
    nowRouteExpiresAt = try values.decodeIfPresent(String.self, forKey: .nowRouteExpiresAt)
    transportMode = try values.decodeIfPresent(String.self, forKey: .transportMode)
    deepLink = try values.decodeIfPresent(String.self, forKey: .deepLink) ?? homeDeepLink.absoluteString
  }
}

private extension WeatherONLocationSnapshot {
  var nativeLocation: WeatherONNativeLocation? {
    guard let latitude, let longitude, let timeZone else { return nil }
    let value = WeatherONNativeLocation(id: id, latitude: latitude, longitude: longitude, timeZone: timeZone)
    return value.isValid ? value : nil
  }

  func applying(_ forecast: WeatherONNativeForecast) -> WeatherONLocationSnapshot {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.timeZone = timeZone.flatMap(TimeZone.init(identifier:))
    formatter.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
    return WeatherONLocationSnapshot(
      id: id, kind: kind, locationName: locationName, latitude: latitude, longitude: longitude, timeZone: timeZone,
      temperatureC: Int(forecast.temperatureC.rounded()), feelsLikeC: Int(forecast.feelsLikeC.rounded()),
      condition: forecast.condition, conditionLabel: forecast.condition,
      rainProbabilityPct: Int(forecast.rainProbabilityPct.rounded()), humidityPct: Int(forecast.humidityPct.rounded()), windMs: forecast.windMs,
      // Only the app owns preparation/outfit recommendations. A newer native
      // observation cannot validate advice calculated from the older snapshot.
      umbrellaNeeded: false, outerNeeded: false, maskNeeded: false,
      outfitSummary: "", outfitItems: [], outfitVariant: "default",
      observedAt: forecast.observedAt.ISO8601Format(),
      hourly: forecast.hourly.map { WeatherONHourlySnapshot(time: formatter.string(from: $0.date), temperatureC: Int($0.temperatureC.rounded()), condition: $0.condition, rainProbabilityPct: Int($0.rainProbabilityPct.rounded())) },
      departureTime: departureTime, arrivalTime: arrivalTime, travelMinutes: travelMinutes, transportMode: transportMode, deepLink: deepLink, routeMessage: routeMessage, routeUpdatedAt: routeUpdatedAt,
      nowArrivalAt: nowArrivalAt, nowArrivalDescription: nowArrivalDescription, nowArrivalReferenceDescription: nowArrivalReferenceDescription, nowRouteUpdatedAt: nowRouteUpdatedAt, nowRouteExpiresAt: nowRouteExpiresAt,
      departureAt: departureAt, arrivalAt: arrivalAt,
      preparationUnavailable: true, adviceNeedsRefresh: true,
      routeStale: routeStale, routeRequiresConfirmation: routeRequiresConfirmation, routeExpiresAt: routeExpiresAt
    )
  }
}

private struct WeatherONSolarEvents {
  let sunrise: Date
  let sunset: Date
}

private enum WeatherONSolarClock {
  private static let officialZenith = 90.833

  static func events(
    for date: Date,
    latitude: Double,
    longitude: Double,
    timeZone: TimeZone
  ) -> WeatherONSolarEvents? {
    guard
      latitude.isFinite,
      longitude.isFinite,
      abs(latitude) <= 90,
      abs(longitude) <= 180,
      let sunrise = eventDate(
        for: date,
        latitude: latitude,
        longitude: longitude,
        timeZone: timeZone,
        isSunrise: true
      ),
      let sunset = eventDate(
        for: date,
        latitude: latitude,
        longitude: longitude,
        timeZone: timeZone,
        isSunrise: false
      )
    else {
      return nil
    }
    return WeatherONSolarEvents(sunrise: sunrise, sunset: sunset)
  }

  private static func eventDate(
    for date: Date,
    latitude: Double,
    longitude: Double,
    timeZone: TimeZone,
    isSunrise: Bool
  ) -> Date? {
    var localCalendar = Calendar(identifier: .gregorian)
    localCalendar.timeZone = timeZone
    let components = localCalendar.dateComponents([.year, .month, .day], from: date)
    guard
      let year = components.year,
      let month = components.month,
      let day = components.day,
      let dayOfYear = localCalendar.ordinality(of: .day, in: .year, for: date),
      let localNoon = localCalendar.date(from: DateComponents(year: year, month: month, day: day, hour: 12))
    else {
      return nil
    }

    let longitudeHour = longitude / 15
    let approximateTime = Double(dayOfYear) + ((isSunrise ? 6 : 18) - longitudeHour) / 24
    let meanAnomaly = (0.9856 * approximateTime) - 3.289
    let trueLongitude = normalizedDegrees(
      meanAnomaly
        + 1.916 * sin(degreesToRadians(meanAnomaly))
        + 0.020 * sin(2 * degreesToRadians(meanAnomaly))
        + 282.634
    )

    var rightAscension = normalizedDegrees(
      radiansToDegrees(atan(0.91764 * tan(degreesToRadians(trueLongitude))))
    )
    let longitudeQuadrant = floor(trueLongitude / 90) * 90
    let rightAscensionQuadrant = floor(rightAscension / 90) * 90
    rightAscension = (rightAscension + longitudeQuadrant - rightAscensionQuadrant) / 15

    let sinDeclination = 0.39782 * sin(degreesToRadians(trueLongitude))
    let cosDeclination = cos(asin(sinDeclination))
    let cosHourAngle = (
      cos(degreesToRadians(officialZenith))
        - sinDeclination * sin(degreesToRadians(latitude))
    ) / (cosDeclination * cos(degreesToRadians(latitude)))
    guard cosHourAngle >= -1, cosHourAngle <= 1 else { return nil }

    let hourAngleDegrees = isSunrise
      ? 360 - radiansToDegrees(acos(cosHourAngle))
      : radiansToDegrees(acos(cosHourAngle))
    let localMeanTime = hourAngleDegrees / 15 + rightAscension - 0.06571 * approximateTime - 6.622
    let utcHour = normalizedHours(localMeanTime - longitudeHour)

    var utcCalendar = Calendar(identifier: .gregorian)
    utcCalendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
    guard let utcMidnight = utcCalendar.date(
      from: DateComponents(timeZone: utcCalendar.timeZone, year: year, month: month, day: day)
    ) else {
      return nil
    }

    var event = utcMidnight.addingTimeInterval(utcHour * 3_600)
    while event.timeIntervalSince(localNoon) <= -43_200 { event = event.addingTimeInterval(86_400) }
    while event.timeIntervalSince(localNoon) > 43_200 { event = event.addingTimeInterval(-86_400) }
    return event
  }

  private static func normalizedDegrees(_ value: Double) -> Double {
    let remainder = value.truncatingRemainder(dividingBy: 360)
    return remainder < 0 ? remainder + 360 : remainder
  }

  private static func normalizedHours(_ value: Double) -> Double {
    let remainder = value.truncatingRemainder(dividingBy: 24)
    return remainder < 0 ? remainder + 24 : remainder
  }

  private static func degreesToRadians(_ value: Double) -> Double { value * .pi / 180 }
  private static func radiansToDegrees(_ value: Double) -> Double { value * 180 / .pi }
}

private extension WeatherONLocationSnapshot {
  var resolvedTimeZone: TimeZone {
    timeZone.flatMap(TimeZone.init(identifier:)) ?? .current
  }

  func isNight(at date: Date) -> Bool {
    if
      let latitude,
      let longitude,
      let events = WeatherONSolarClock.events(
        for: date,
        latitude: latitude,
        longitude: longitude,
        timeZone: resolvedTimeZone
      )
    {
      return date < events.sunrise || date >= events.sunset
    }

    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = resolvedTimeZone
    let hour = calendar.component(.hour, from: date)
    return hour >= 19 || hour < 6
  }

  func isNight(for hourlyTime: String, relativeTo referenceDate: Date) -> Bool {
    isNight(at: date(for: hourlyTime, relativeTo: referenceDate))
  }

  private func date(for hourlyTime: String, relativeTo referenceDate: Date) -> Date {
    // Hourly snapshots carry forecast wall time, including older snapshots with a Z suffix.
    let wallTime = String(hourlyTime.prefix(19))

    let localDateFormats = [
      "yyyy-MM-dd'T'HH:mm:ss",
      "yyyy-MM-dd'T'HH:mm",
      "yyyy-MM-dd HH:mm:ss",
      "yyyy-MM-dd HH:mm",
    ]
    for format in localDateFormats {
      let formatter = DateFormatter()
      formatter.locale = Locale(identifier: "en_US_POSIX")
      formatter.calendar = Calendar(identifier: .gregorian)
      formatter.timeZone = resolvedTimeZone
      formatter.dateFormat = format
      if let date = formatter.date(from: wallTime) {
        return date
      }
    }

    guard hourlyTime.range(of: #"^\d{2}:\d{2}$"#, options: .regularExpression) != nil else {
      return referenceDate
    }

    let parts = hourlyTime.split(separator: ":")
    guard
      parts.count == 2,
      let hour = Int(parts[0]),
      let minute = Int(parts[1])
    else {
      return referenceDate
    }

    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = resolvedTimeZone
    var components = calendar.dateComponents([.year, .month, .day], from: referenceDate)
    components.hour = hour
    components.minute = minute
    guard var date = calendar.date(from: components) else { return referenceDate }

    // 자정을 넘는 단축 시각(예: 23:00 다음 00:00)은 다음 날 예보로 해석한다.
    if date < referenceDate.addingTimeInterval(-2 * 3_600),
      let nextDay = calendar.date(byAdding: .day, value: 1, to: date)
    {
      date = nextDay
    }
    return date
  }

  func nextSolarTransition(after date: Date) -> Date? {
    guard let latitude, let longitude else { return nil }
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = resolvedTimeZone
    var candidates: [Date] = []
    for offset in 0...2 {
      guard
        let targetDate = calendar.date(byAdding: .day, value: offset, to: date),
        let events = WeatherONSolarClock.events(
          for: targetDate,
          latitude: latitude,
          longitude: longitude,
          timeZone: resolvedTimeZone
        )
      else {
        continue
      }
      candidates.append(events.sunrise)
      candidates.append(events.sunset)
    }
    return candidates.filter { $0 > date }.min()
  }
}

private struct WeatherONWidgetStore: Codable {
  let schemaVersion: Int
  let updatedAt: String
  let selectedDestinationId: String?
  let current: WeatherONLocationSnapshot
  let destinations: [WeatherONLocationSnapshot]
  let localization: WeatherONWidgetLocalization

  private enum CodingKeys: String, CodingKey {
    case schemaVersion
    case updatedAt
    case selectedDestinationId
    case current
    case destinations
    case localization
  }

  init(
    schemaVersion: Int,
    updatedAt: String,
    selectedDestinationId: String?,
    current: WeatherONLocationSnapshot,
    destinations: [WeatherONLocationSnapshot],
    localization: WeatherONWidgetLocalization = .fallback
  ) {
    self.schemaVersion = schemaVersion
    self.updatedAt = updatedAt
    self.selectedDestinationId = selectedDestinationId
    self.current = current
    self.destinations = destinations
    self.localization = localization
  }

  init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: CodingKeys.self)
    schemaVersion = try values.decodeIfPresent(Int.self, forKey: .schemaVersion) ?? 2
    updatedAt = try values.decodeIfPresent(String.self, forKey: .updatedAt) ?? ""
    selectedDestinationId = try values.decodeIfPresent(String.self, forKey: .selectedDestinationId)
    current = try values.decodeIfPresent(WeatherONLocationSnapshot.self, forKey: .current) ?? .currentPlaceholder
    destinations = try values.decodeIfPresent([WeatherONLocationSnapshot].self, forKey: .destinations) ?? []
    localization = try values.decodeIfPresent(WeatherONWidgetLocalization.self, forKey: .localization) ?? .fallback
  }
}

private struct WeatherONLegacySnapshot: Codable {
  let locationName: String
  let temperatureC: Int
  let condition: String
  let conditionLabel: String
  let advice: String
  let observedAt: String
}

private enum WeatherONStoreReader {
  static func locations() -> [WeatherONLocationEntity]? {
    let fileURL = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupIdentifier)?
      .appendingPathComponent("Library/Application Support/WeatherONWidget/weatheron-widget-locations-v1.json")
    if let fileURL, let data = try? Data(contentsOf: fileURL),
       let locations = try? JSONDecoder().decode([WeatherONLocationEntity].self, from: data) {
      return locations
    }
    return UserDefaults(suiteName: appGroupIdentifier)?.string(forKey: "weatheron.widget.locations.v1")
      .flatMap { $0.data(using: .utf8) }
      .flatMap { try? JSONDecoder().decode([WeatherONLocationEntity].self, from: $0) }
  }

  static func hasWeather(selectionID: String?, store: WeatherONWidgetStore, hasSharedSnapshot: Bool) -> Bool {
    guard hasSharedSnapshot else { return false }
    guard let selectionID, selectionID != currentLocationEntityID else { return true }
    if let catalog = locations(), !catalog.contains(where: { $0.id == selectionID }) { return false }
    return store.destinations.contains(where: { $0.id == selectionID })
  }

  static func load() -> (store: WeatherONWidgetStore, hasSharedSnapshot: Bool) {
    let fileStore = FileManager.default
      .containerURL(forSecurityApplicationGroupIdentifier: appGroupIdentifier)
      .flatMap { try? Data(contentsOf: $0.appendingPathComponent(widgetStoreRelativePath, isDirectory: false)) }
      .flatMap { try? JSONDecoder().decode(WeatherONWidgetStore.self, from: $0) }
    let defaults = UserDefaults(suiteName: appGroupIdentifier)
    let defaultsStore = defaults?
      .string(forKey: widgetStoreKey)
      .flatMap { $0.data(using: .utf8) }
      .flatMap { try? JSONDecoder().decode(WeatherONWidgetStore.self, from: $0) }

    // 파일 쓰기가 지연되거나 실패한 경우에도 최신 App Group defaults를 우선한다.
    if let fileStore, let defaultsStore {
      return (fileStore.updatedAt > defaultsStore.updatedAt ? fileStore : defaultsStore, true)
    }
    if let defaultsStore { return (defaultsStore, true) }
    if let fileStore { return (fileStore, true) }

    guard let defaults else { return (.placeholder, false) }

    if
      let json = defaults.string(forKey: legacySnapshotKey),
      let data = json.data(using: .utf8),
      let legacy = try? JSONDecoder().decode(WeatherONLegacySnapshot.self, from: data)
    {
      return (.legacy(legacy), true)
    }

    return (.placeholder, false)
  }

  static func location(for selectionID: String?, in store: WeatherONWidgetStore) -> WeatherONLocationSnapshot {
    guard let selectionID, selectionID != currentLocationEntityID else { return store.current }
    return store.destinations.first(where: { $0.id == selectionID }) ?? store.current
  }
}

private struct WeatherONEntry: TimelineEntry {
  let date: Date
  let location: WeatherONLocationSnapshot
  let hasSharedSnapshot: Bool
  let visualPhase: Int
  let localization: WeatherONWidgetLocalization
  var nativeAttribution: WeatherONNativeAttribution? = nil
  // Actual persisted app delivery time; native weather must never replace it.
  var appSnapshotUpdatedAt: String? = nil

  static let placeholder = WeatherONEntry(
    date: Date(),
    location: .currentPlaceholder,
    hasSharedSnapshot: true,
    visualPhase: 0,
    localization: .fallback
  )
}

private enum WeatherONTimelineFactory {
  static func entry(selectionID: String?, date: Date = Date(), phase: Int = 0) -> WeatherONEntry {
    let loaded = WeatherONStoreReader.load()
    return WeatherONEntry(
      date: date,
      location: WeatherONStoreReader.location(for: selectionID, in: loaded.store),
      hasSharedSnapshot: WeatherONStoreReader.hasWeather(selectionID: selectionID, store: loaded.store, hasSharedSnapshot: loaded.hasSharedSnapshot),
      visualPhase: phase,
      localization: loaded.store.localization,
      appSnapshotUpdatedAt: loaded.store.updatedAt
    )
  }

  static func timeline(selectionID: String?, nativeForecast: WeatherONNativeForecast? = nil, requestKey: String? = nil) -> Timeline<WeatherONEntry> {
    let now = Date()
    // Re-read app deliveries if WidgetKit coalesced an explicit reload. This is
    // a cache refresh, not a network weather request.
    let refresh = now.addingTimeInterval(15 * 60)
    let loaded = WeatherONStoreReader.load()
    var location = WeatherONStoreReader.location(for: selectionID, in: loaded.store)
    var attribution: WeatherONNativeAttribution?
    let hasSharedSnapshot = WeatherONStoreReader.hasWeather(
      selectionID: selectionID, store: loaded.store, hasSharedSnapshot: loaded.hasSharedSnapshot
    )
    // Re-read after the asynchronous request: deletion, moved coordinates, or a
    // newer app delivery must win over an old native completion.
    let appObserved = snapshotDateFormatter.date(from: location.observedAt)
      ?? fallbackSnapshotDateFormatter.date(from: location.observedAt) ?? .distantPast
    if let nativeForecast,
       WeatherONNativeWeatherRefresh.canApply(nativeForecast, requestKey: requestKey, currentKey: location.nativeLocation?.cacheKey, hasSharedSnapshot: hasSharedSnapshot, appObservedAt: appObserved, now: now),
       UIImage(data: nativeForecast.attribution.darkMark) != nil,
       UIImage(data: nativeForecast.attribution.lightMark) != nil {
      location = location.applying(nativeForecast)
      attribution = nativeForecast.attribution
    }
    var entryDates = (0...48).map { phase in
      Calendar.current.date(byAdding: .minute, value: phase * 30, to: now) ?? now
    }
    if let value = location.nowRouteExpiresAt,
       let expiry = snapshotDateFormatter.date(from: value) ?? fallbackSnapshotDateFormatter.date(from: value), expiry > now {
      entryDates.append(expiry)
    }
    // WidgetKit may delay reloads. Stop presenting a plan as actionable at its own deadline.
    for value in [location.routeExpiresAt, location.departureAt].compactMap({ $0 }) {
      if let boundary = snapshotDateFormatter.date(from: value) ?? fallbackSnapshotDateFormatter.date(from: value),
         boundary > now, boundary <= now.addingTimeInterval(86_400) {
        entryDates.append(boundary)
      }
    }
    // Keep day/night changes scheduled even when iOS delays the requested refresh.
    var solarCursor = now
    let horizon = now.addingTimeInterval(24 * 3_600)
    while let transition = location.nextSolarTransition(after: solarCursor), transition <= horizon {
      entryDates.append(transition)
      solarCursor = transition.addingTimeInterval(1)
    }
    entryDates = Set(entryDates).sorted()
    let entries = entryDates.enumerated().map { phase, date in
      WeatherONEntry(
        date: date,
        location: location,
        hasSharedSnapshot: hasSharedSnapshot,
        visualPhase: phase,
        localization: loaded.store.localization,
        nativeAttribution: attribution,
        appSnapshotUpdatedAt: loaded.store.updatedAt
      )
    }
    return Timeline(entries: entries, policy: .after(refresh))
  }

  static func snapshot(selectionID: String?) -> WeatherONEntry {
    let entry = entry(selectionID: selectionID)
    return entry
  }
}

struct WeatherONLocationEntity: AppEntity, Identifiable, Codable {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "날씨 위치"
  static let defaultQuery = WeatherONLocationQuery()

  let id: String
  let name: String
  let kind: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(
      title: "\(name)",
      subtitle: kind == "destination" ? "저장된 목적지" : "현재 위치"
    )
  }
}

struct WeatherONLocationQuery: EntityQuery {
  func entities(for identifiers: [WeatherONLocationEntity.ID]) async throws -> [WeatherONLocationEntity] {
    let available = availableEntities()
    // Preserve an installed widget's selection when a place is deleted or the
    // shared container is temporarily unreadable. Resolving it to nil can make
    // WidgetKit select current location and display unrelated weather.
    return identifiers.map { id in
      available.first(where: { $0.id == id })
        ?? WeatherONLocationEntity(id: id, name: "앱에서 업데이트", kind: id == currentLocationEntityID ? "current" : "destination")
    }
  }

  func suggestedEntities() async throws -> [WeatherONLocationEntity] {
    availableEntities()
  }

  func defaultResult() async -> WeatherONLocationEntity? {
    availableEntities().first
  }

  private func availableEntities() -> [WeatherONLocationEntity] {
    if let locations = WeatherONStoreReader.locations() { return locations }
    let loaded = WeatherONStoreReader.load()
    guard loaded.hasSharedSnapshot else {
      return [WeatherONLocationEntity(id: currentLocationEntityID, name: "현재 위치", kind: "current")]
    }
    let store = loaded.store
    return [WeatherONLocationEntity(id: currentLocationEntityID, name: store.current.locationName, kind: "current")]
      + store.destinations.map { WeatherONLocationEntity(id: $0.id, name: $0.locationName, kind: "destination") }
  }
}

struct WeatherONWidgetConfigurationIntent: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "표시할 위치 선택"
  static let description = IntentDescription("현재 위치 또는 저장된 목적지를 선택해요.")

  @Parameter(title: "위치")
  var location: WeatherONLocationEntity?

  init() {
    location = WeatherONLocationEntity(
      id: currentLocationEntityID,
      name: "현재 위치",
      kind: "current"
    )
  }

  init(location: WeatherONLocationEntity) {
    self.location = location
  }

  static var parameterSummary: some ParameterSummary {
    Summary("\(\.$location)의 날씨")
  }
}

private struct WeatherONIntentProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> WeatherONEntry { .placeholder }

  func snapshot(for configuration: WeatherONWidgetConfigurationIntent, in context: Context) async -> WeatherONEntry {
    WeatherONTimelineFactory.snapshot(selectionID: configuration.location?.id)
  }

  func timeline(for configuration: WeatherONWidgetConfigurationIntent, in context: Context) async -> Timeline<WeatherONEntry> {
    let selectionID = configuration.location?.id
    let loaded = WeatherONStoreReader.load()
    guard WeatherONStoreReader.hasWeather(selectionID: selectionID, store: loaded.store, hasSharedSnapshot: loaded.hasSharedSnapshot),
          let location = WeatherONStoreReader.location(for: selectionID, in: loaded.store).nativeLocation else {
      return WeatherONTimelineFactory.timeline(selectionID: selectionID)
    }
    let snapshot = WeatherONStoreReader.location(for: selectionID, in: loaded.store)
    let observed = snapshotDateFormatter.date(from: snapshot.observedAt) ?? fallbackSnapshotDateFormatter.date(from: snapshot.observedAt)
    let forecast = await WeatherONNativeWeather.refresh.refresh(location: location, appObservedAt: observed, enabled: WeatherONNativeWeather.enabled)
    return WeatherONTimelineFactory.timeline(selectionID: selectionID, nativeForecast: forecast, requestKey: location.cacheKey)
  }
}

private struct WeatherONWidgetView: View {
  @Environment(\.colorScheme) private var colorScheme
  @Environment(\.widgetFamily) private var family

  let entry: WeatherONEntry

  var body: some View {
    VStack(spacing: 0) {
      if !entry.hasSharedSnapshot {
        VStack(alignment: .leading, spacing: 8) {
          Image(systemName: "arrow.triangle.2.circlepath")
            .font(.title2.weight(.light)).foregroundStyle(palette.rain)
          Text("WeatherON").font(.headline)
          Text("앱에서 업데이트").font(.subheadline).foregroundStyle(palette.secondaryText)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding(16)
      } else {
        GeometryReader { proxy in
          let layout = WeatherONWidgetLayout(width: proxy.size.width, height: proxy.size.height)
          switch family {
          case .systemMedium:
            WeatherONMediumView(entry: entry, palette: palette, layout: layout)
          case .systemLarge:
            WeatherONLargeView(entry: entry, palette: palette, layout: layout)
          default:
            WeatherONSmallView(entry: entry, palette: palette, layout: layout)
          }
        }
        WeatherONWidgetFooter(entry: entry, compact: family == .systemSmall)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .foregroundStyle(palette.primaryText)
    .widgetURL(entry.location.deepLinkURL)
    .weatherONWidgetBackground(
      condition: entry.location.condition,
      isNight: isNight,
      palette: palette,
      visualPhase: entry.visualPhase
    )
  }

  private var isNight: Bool {
    entry.location.isNight(at: entry.date)
  }

  private var palette: WeatherONWidgetPalette {
    WeatherONWidgetPalette(colorScheme: colorScheme, isNight: isNight)
  }
}

private func weatherONAppSnapshotTime(
  _ value: String?, referenceDate: Date, timeZone: TimeZone,
  localization: WeatherONWidgetLocalization
) -> String? {
  guard let value,
        let date = snapshotDateFormatter.date(from: value) ?? fallbackSnapshotDateFormatter.date(from: value),
        date <= referenceDate else { return nil }
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = timeZone
  let clock = localization.uses24HourClock ? "HHmm" : "hm"
  let sameDay = calendar.isDate(date, inSameDayAs: referenceDate)
  let sameYear = calendar.component(.year, from: date) == calendar.component(.year, from: referenceDate)
  let template = sameDay ? clock : (sameYear ? "Md" : "yMd") + clock
  let formatter = DateFormatter()
  formatter.calendar = calendar
  formatter.locale = Locale(identifier: localization.languageTag)
  formatter.timeZone = timeZone
  formatter.setLocalizedDateFormatFromTemplate(template)
  return formatter.string(from: date)
}

private struct WeatherONWidgetFooter: View {
  @Environment(\.colorScheme) private var colorScheme
  let entry: WeatherONEntry
  let compact: Bool

  var body: some View {
    Group {
      if compact {
        VStack(alignment: .leading, spacing: 3) {
          guidance
          mark
        }
      } else {
        HStack(alignment: .center, spacing: 6) {
          Text(entry.weatherTime)
            .font(.system(size: 10, weight: .medium))
            .foregroundStyle(entry.location.weatherStale ? palette.warning : palette.secondaryText)
            .lineLimit(2).minimumScaleFactor(0.9)
          Spacer(minLength: 0)
          guidance
          mark
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.horizontal, compact ? 13 : 18)
    .padding(.bottom, compact ? 10 : 12)
  }

  private var palette: WeatherONWidgetPalette { WeatherONWidgetPalette(colorScheme: colorScheme) }

  @ViewBuilder private var mark: some View {
    if let attribution = entry.nativeAttribution {
      Link(destination: attribution.legalURL) {
        // The dark-appearance asset contains a light mark, and vice versa.
        if let image = UIImage(data: colorScheme == .dark ? attribution.darkMark : attribution.lightMark) {
          Image(uiImage: image).resizable().scaledToFit().frame(height: 12)
        } else {
          Text(attribution.serviceName).font(.system(size: 9))
        }
      }
      .fixedSize()
      .accessibilityLabel(Text(weatherONLocalized("widget.native.attribution")))
    }
  }

  private var basis: String {
    guard let time = weatherONAppSnapshotTime(
      entry.appSnapshotUpdatedAt, referenceDate: entry.date,
      timeZone: entry.location.resolvedTimeZone, localization: entry.localization
    ) else { return weatherONLocalized("widget.guidance.unknown-time") }
    return String(format: weatherONLocalized("widget.guidance.as-of"), time)
  }

  private var guidance: some View {
    Text("\(weatherONLocalized("widget.guidance.scope")) · \(basis)")
      .font(.system(size: 10))
      .foregroundStyle(palette.secondaryText)
      .minimumScaleFactor(0.9)
      .lineLimit(2)
      .fixedSize(horizontal: false, vertical: true)
      .accessibilityLabel(Text("\(weatherONLocalized("widget.guidance.accessibility")), \(basis)"))
  }
}

// Measurements apply to the space WidgetKit grants after the guidance/attribution footer.
private struct WeatherONWidgetLayout {
  let width: CGFloat
  let height: CGFloat

  var inset: CGFloat { width < 180 ? 13 : (width < 320 ? 15 : 18) }
  var tightSmall: Bool { height < 104 }
  var compactSmall: Bool { height < 114 }
  var tightMedium: Bool { height < 124 }
  var compactMedium: Bool { height < 137 }
  var compactLarge: Bool { height < 310 }
  var showsOutfitDetail: Bool { height >= 284 }
  // Reserve two 6pt insets and four 3pt gaps before adding a fifth 55pt column.
  var forecastCount: Int { width - 2 * inset - 24 >= 5 * 55 ? 5 : 4 }
}

private enum WeatherONPlan: Equatable {
  case unavailable, stale, passed, scheduled

  init(_ location: WeatherONLocationSnapshot, at date: Date) {
    func instant(_ value: String?) -> Date? {
      guard let value else { return nil }
      return snapshotDateFormatter.date(from: value) ?? fallbackSnapshotDateFormatter.date(from: value)
    }
    if location.routeStale || (location.routeExpiresAt != nil && (instant(location.routeExpiresAt) ?? .distantPast) <= date) {
      self = .stale
    } else if let departure = instant(location.departureAt) {
      self = departure <= date ? .passed : .scheduled
    } else if location.departureAt == nil, let value = location.departureTime, value.count == 5, compactHour(value) != "--:--" {
      self = .scheduled // Legacy snapshots have only a local wall clock.
    } else {
      self = .unavailable
    }
  }

  var label: String {
    switch self {
    case .unavailable: return "widget.route.check"
    case .stale: return "widget.route.refresh"
    case .passed: return "출발 시각 지남"
    case .scheduled: return "출발"
    }
  }
}

private extension WeatherONEntry {
  var weatherTime: String {
    guard let time = weatherONAppSnapshotTime(
      location.observedAt, referenceDate: date, timeZone: location.resolvedTimeZone, localization: localization
    ) else { return weatherONLocalized(location.weatherStale ? "widget.cached" : "widget.weather.unknown-time") }
    if location.weatherStale { return weatherONLocalized("widget.cached") + " · " + time }
    return String(format: weatherONLocalized("widget.weather.time"), time)
  }

  // Keep a long localized weather timestamp from squeezing the place out of a small widget.
  var compactWeatherTime: String {
    if location.weatherStale { return weatherONLocalized("widget.cached") }
    guard let instant = snapshotDateFormatter.date(from: location.observedAt)
      ?? fallbackSnapshotDateFormatter.date(from: location.observedAt), instant <= date else { return "—" }
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = location.resolvedTimeZone
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: localization.languageTag)
    formatter.timeZone = calendar.timeZone
    let clock = localization.uses24HourClock ? "HHmm" : "hm"
    formatter.setLocalizedDateFormatFromTemplate(calendar.isDate(instant, inSameDayAs: date) ? clock : "Md")
    return formatter.string(from: instant)
  }

  var temperature: String {
    weatherONTemperature(location.temperatureC, unit: localization.temperatureUnit)
  }

  var conditionName: String {
    weatherONConditionLabel(location.condition, fallback: location.conditionLabel)
  }

  var feelsLike: String {
    String(format: weatherONLocalized("widget.feels"), weatherONTemperature(location.feelsLikeC, unit: localization.temperatureUnit))
  }
}

private struct WeatherONSmallView: View {
  let entry: WeatherONEntry
  let palette: WeatherONWidgetPalette
  let layout: WeatherONWidgetLayout

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      WeatherONHeader(entry: entry, palette: palette, compact: true)
      Spacer(minLength: 2)
      if entry.location.isDestination {
        let plan = WeatherONPlan(entry.location, at: entry.date)
        if plan == .scheduled {
          let clock = weatherONRouteClock(entry.location.departureAt, fallback: entry.location.departureTime,
            timeZone: entry.location.timeZone, referenceDate: entry.date, localization: entry.localization)
          ViewThatFits(in: .horizontal) {
            WeatherONClockLabel(clock: clock, title: "출발", size: layout.compactSmall ? 23 : 27)
              .fixedSize(horizontal: true, vertical: false)
            VStack(alignment: .leading, spacing: 0) {
              Text("출발").font(.system(size: 10, weight: .medium))
              Text(clock).font(.system(size: 14, weight: .bold)).lineLimit(1).minimumScaleFactor(0.75)
            }
          }
          .foregroundStyle(palette.accent)
          .widgetAccentable()
        } else {
          Text(weatherONLocalized(plan == .passed ? "widget.route.passed" : plan.label))
            .font(.system(size: 15, weight: .bold)).minimumScaleFactor(0.8)
            .lineLimit(1).foregroundStyle(palette.warning)
        }
        HStack(spacing: 4) {
          glyph(layout.tightSmall ? 14 : 16)
          Text(entry.temperature).fontWeight(.semibold)
          if plan == .scheduled && entry.location.routeRequiresConfirmation {
            Text("widget.route.short")
              .font(.system(size: 10, weight: .semibold))
              .foregroundStyle(palette.warning)
              .accessibilityLabel(Text(entry.conditionName + ", " + weatherONLocalized("widget.route.confirm")))
          } else {
            Text(entry.conditionName).foregroundStyle(palette.secondaryText)
          }
        }
        .font(.system(size: 12)).lineLimit(1).minimumScaleFactor(0.85)
        .padding(.top, 2)
      } else {
        HStack(spacing: 4) {
          Text(entry.temperature)
            .font(.system(size: layout.tightSmall ? 24 : (layout.compactSmall ? 28 : 34), weight: .bold))
            .tracking(-1).lineLimit(1).minimumScaleFactor(0.76)
          Spacer(minLength: 0)
          glyph(layout.compactSmall ? 23 : 29)
        }
        Text(entry.conditionName + " · " + entry.feelsLike)
          .font(.system(size: 11, weight: .medium)).foregroundStyle(palette.secondaryText)
          .lineLimit(1).minimumScaleFactor(0.85)
      }
      Spacer(minLength: 3)
      WeatherONPreparationStrip(location: entry.location, palette: palette, compact: true)
    }
    .padding(.horizontal, layout.inset)
    .padding(.top, layout.tightSmall ? 7 : (layout.compactSmall ? 9 : 13))
    .padding(.bottom, layout.tightSmall ? 2 : (layout.compactSmall ? 4 : 7))
  }

  private func glyph(_ size: CGFloat) -> some View {
    WeatherONConditionGlyph(condition: entry.location.condition, isNight: entry.location.isNight(at: entry.date), size: size)
  }
}

private struct WeatherONMediumView: View {
  let entry: WeatherONEntry
  let palette: WeatherONWidgetPalette
  let layout: WeatherONWidgetLayout

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      WeatherONHeader(entry: entry, palette: palette, compact: false)
      Spacer(minLength: 3)
      if entry.location.isDestination {
        WeatherONScheduleCard(location: entry.location, localization: entry.localization, palette: palette, compact: true, tight: layout.tightMedium, referenceDate: entry.date)
      } else {
        HStack(spacing: 12) {
          VStack(alignment: .leading, spacing: 1) {
            Text(entry.temperature)
              .font(.system(size: layout.tightMedium ? 26 : (layout.compactMedium ? 31 : 36), weight: .bold))
              .tracking(-1).minimumScaleFactor(0.76).lineLimit(1)
            Text(entry.feelsLike)
              .font(.system(size: 11, weight: .medium)).foregroundStyle(palette.secondaryText)
              .lineLimit(1).minimumScaleFactor(0.85)
          }
          .frame(width: layout.width * 0.29, alignment: .leading)
          WeatherONHourlyStrip(location: entry.location, localization: entry.localization, palette: palette,
            limit: 3, referenceDate: entry.date, compact: true, tight: layout.tightMedium)
        }
      }
      Spacer(minLength: 4)
      if !layout.tightMedium {
        Rectangle().fill(palette.cardBorder).frame(height: 1)
        Spacer(minLength: 4)
      }
      WeatherONPreparationStrip(location: entry.location, palette: palette, compact: false)
    }
    .padding(.horizontal, layout.inset)
    .padding(.top, layout.tightMedium ? 7 : (layout.compactMedium ? 10 : 14))
    .padding(.bottom, layout.tightMedium ? 3 : (layout.compactMedium ? 5 : 8))
  }
}

private struct WeatherONLargeView: View {
  let entry: WeatherONEntry
  let palette: WeatherONWidgetPalette
  let layout: WeatherONWidgetLayout

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      WeatherONHeader(entry: entry, palette: palette, compact: false)
      Spacer(minLength: 4)
      if entry.location.isDestination {
        WeatherONScheduleCard(location: entry.location, localization: entry.localization, palette: palette, compact: false, tight: layout.compactLarge, referenceDate: entry.date)
      } else {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
          Text(entry.temperature).font(.system(size: layout.compactLarge ? 36 : 42, weight: .bold)).tracking(-1)
          Text(entry.feelsLike).font(.system(size: 14, weight: .medium)).foregroundStyle(palette.secondaryText)
        }
        .lineLimit(1).minimumScaleFactor(0.82)
      }
      Spacer(minLength: 5)
      WeatherONHourlyStrip(location: entry.location, localization: entry.localization, palette: palette,
        limit: layout.forecastCount, referenceDate: entry.date)
        .padding(.vertical, layout.compactLarge ? 6 : 9)
        .padding(.horizontal, 6)
        .background(palette.cardBackground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
      Spacer(minLength: 5)
      WeatherONMetricStrip(location: entry.location, palette: palette)
      Spacer(minLength: 5)
      Rectangle().fill(palette.cardBorder).frame(height: 1)
      Spacer(minLength: 5)
      WeatherONPreparationStrip(location: entry.location, palette: palette, compact: false)
      if layout.showsOutfitDetail {
        Spacer(minLength: 5)
        WeatherONOutfitCard(location: entry.location, palette: palette)
      }
    }
    .padding(.horizontal, layout.inset)
    .padding(.top, layout.compactLarge ? 12 : 17)
    .padding(.bottom, layout.compactLarge ? 7 : 12)
  }
}

private struct WeatherONHeader: View {
  let entry: WeatherONEntry
  let palette: WeatherONWidgetPalette
  let compact: Bool

  var body: some View {
    HStack(spacing: 4) {
      WeatherONAmbientIcon(symbol: "location.fill", size: compact ? 12 : 14).foregroundStyle(palette.accent)
      Text(entry.location.locationName)
        .font(.system(size: compact ? 12 : 15, weight: .semibold))
        .lineLimit(1).truncationMode(.tail)
      Spacer(minLength: 1)
      if compact {
        ViewThatFits(in: .horizontal) {
          Text(entry.weatherTime).fixedSize(horizontal: true, vertical: false)
          Text(entry.compactWeatherTime)
        }
        .font(.system(size: 10, weight: .medium))
        .foregroundStyle(entry.location.weatherStale ? palette.warning : palette.secondaryText)
        .lineLimit(1).minimumScaleFactor(0.9)
        .frame(maxWidth: 56, alignment: .trailing)
        .layoutPriority(1)
        .accessibilityLabel(Text(entry.weatherTime))
      } else {
        HStack(spacing: 5) {
          WeatherONConditionGlyph(condition: entry.location.condition, isNight: entry.location.isNight(at: entry.date), size: 21)
          if entry.location.isDestination { Text(entry.temperature).fontWeight(.bold) }
          Text(entry.conditionName).font(.system(size: 13, weight: .medium)).foregroundStyle(palette.secondaryText)
        }
        .font(.system(size: 16)).lineLimit(1).minimumScaleFactor(0.85)
        .layoutPriority(1)
      }
    }
  }
}

private struct WeatherONConditionGlyph: View {
  let condition: String
  let isNight: Bool
  let size: CGFloat

  var body: some View {
    Image("ambient-weather-" + weatherONWeatherAsset(condition, isNight: isNight))
      .renderingMode(.original).resizable().scaledToFit()
      .frame(width: size, height: size)
      .accessibilityHidden(true)
  }
}

private struct WeatherONPreparationStrip: View {
  let location: WeatherONLocationSnapshot
  let palette: WeatherONWidgetPalette
  let compact: Bool

  var body: some View {
    let items = [
      (location.umbrellaNeeded, "우산", "umbrella.fill"),
      (location.outerNeeded, "외투", "jacket.fill"),
      (location.maskNeeded, "마스크", "facemask.fill")
    ].filter { $0.0 && !location.adviceNeedsRefresh }
    let list = items.map { weatherONLocalized($0.1) }.joined(separator: " · ")
    let uncertain = location.adviceNeedsRefresh || location.preparationUnavailable || location.weatherStale || location.temperatureC == nil || location.rainProbabilityPct == nil
      || location.condition == "unknown" || location.windMs == nil
    let empty = weatherONLocalized(location.adviceNeedsRefresh ? "widget.prep.refresh" : (uncertain ? "guidance.unknown" : "widget.prep.none"))
    let summary = list.isEmpty ? empty : list
    let message = list.isEmpty ? empty : (location.umbrellaNeeded && location.outerNeeded && !location.maskNeeded
      ? weatherONLocalized("widget.prep.umbrella-jacket")
      : String(format: weatherONLocalized("widget.prep.bring"), list))
    HStack(spacing: 5) {
      if !compact || items.count < 3 {
        WeatherONAmbientIcon(symbol: items.first?.2 ?? (uncertain ? "questionmark.circle.fill" : "checkmark.circle.fill"),
          size: compact ? 12 : 15)
          .foregroundStyle(items.isEmpty ? (uncertain ? palette.warning : palette.accent) : palette.rain)
      }
      Text(compact ? summary : message)
        .font(.system(size: compact ? 11 : 13, weight: .semibold))
        .lineLimit(1).minimumScaleFactor(0.84)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(message))
  }
}

private struct WeatherONClockLabel: View {
  let clock: String
  let title: LocalizedStringKey
  let size: CGFloat

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 5) {
      Text(clock).font(.system(size: size, weight: .bold)).monospacedDigit()
      Text(title).font(.system(size: size > 26 ? 14 : 12, weight: .semibold))
    }
    .lineLimit(1)
  }
}

private struct WeatherONScheduleCard: View {
  let location: WeatherONLocationSnapshot
  let localization: WeatherONWidgetLocalization
  let palette: WeatherONWidgetPalette
  let compact: Bool
  let tight: Bool
  let referenceDate: Date

  private var departure: String {
    weatherONRouteClock(location.departureAt, fallback: location.departureTime, timeZone: location.timeZone,
      referenceDate: referenceDate, localization: localization)
  }

  private var arrival: String {
    weatherONRouteClock(location.arrivalAt, fallback: location.arrivalTime, timeZone: location.timeZone,
      referenceDate: referenceDate, localization: localization)
  }

  private var routeDetails: String {
    let queriedAt = weatherONAppSnapshotTime(location.routeUpdatedAt, referenceDate: referenceDate,
      timeZone: location.resolvedTimeZone, localization: localization)
    return [weatherONNowArrivalDescription(location, referenceDate: referenceDate), location.routeMessage, queriedAt]
      .compactMap { $0 }.joined(separator: " · ")
  }

  var body: some View {
    let plan = WeatherONPlan(location, at: referenceDate)
    VStack(alignment: .leading, spacing: 3) {
      if plan == .scheduled {
        ViewThatFits(in: .horizontal) {
          clocks(large: true).fixedSize(horizontal: true, vertical: false)
          clocks(large: false).fixedSize(horizontal: true, vertical: false)
          // A prior/next day or 12-hour date can be longer than both clocks together.
          WeatherONClockLabel(clock: departure, title: "출발", size: 21)
            .foregroundStyle(palette.accent).minimumScaleFactor(0.78)
            .accessibilityValue(Text(arrival))
        }
        if location.routeRequiresConfirmation {
          WeatherONAmbientLabel(title: "widget.route.confirm", symbol: "exclamationmark.triangle.fill", size: 11)
            .foregroundStyle(palette.warning).lineLimit(1).minimumScaleFactor(0.84)
        } else if let description = weatherONNowArrivalDescription(location, referenceDate: referenceDate) {
          Text(verbatim: description).lineLimit(1).foregroundStyle(palette.secondaryText)
        } else if let minutes = location.travelMinutes {
          WeatherONAmbientLabel(title: String(format: weatherONLocalized("%lld분"), Int64(minutes)),
            symbol: transportSymbol(location.transportMode), size: 12)
            .foregroundStyle(palette.secondaryText)
        }
      } else {
        WeatherONAmbientLabel(title: plan.label, symbol: "exclamationmark.circle.fill", size: 16)
          .font(.system(size: 17, weight: .semibold)).foregroundStyle(palette.warning)
        if plan == .unavailable, let message = location.routeMessage {
          Text(verbatim: message).lineLimit(1).foregroundStyle(palette.secondaryText)
        } else {
          Text("activity.guidance.expired").lineLimit(1).foregroundStyle(palette.secondaryText)
        }
      }
    }
    .font(.system(size: compact ? 11 : 12, weight: .medium))
    .accessibilityElement(children: .combine)
    .accessibilityHint(Text(plan == .scheduled ? routeDetails : ""))
  }

  private func clocks(large: Bool) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: large ? 10 : 6) {
      WeatherONClockLabel(clock: departure, title: "출발", size: large ? (tight ? 24 : (compact ? 30 : 32)) : 20)
        .foregroundStyle(palette.accent).widgetAccentable()
      if arrival != "--:--" {
        Image(systemName: "arrow.right").foregroundStyle(palette.secondaryText).accessibilityHidden(true)
        WeatherONClockLabel(clock: arrival, title: "도착", size: large ? 19 : 15)
      }
    }
  }
}

private struct WeatherONOutfitCard: View {
  let location: WeatherONLocationSnapshot
  let palette: WeatherONWidgetPalette

  var body: some View {
    if location.adviceNeedsRefresh {
      Text("widget.outfit.refresh").font(.system(size: 12)).foregroundStyle(palette.secondaryText)
    } else if location.outfitItems.isEmpty {
      Text("코디 준비 중").font(.system(size: 12)).foregroundStyle(palette.secondaryText)
    } else {
      VStack(alignment: .leading, spacing: 5) {
        ForEach(0..<min(2, (location.outfitItems.count + 1) / 2), id: \.self) { row in
          HStack(spacing: 10) {
            ForEach(location.outfitItems.dropFirst(row * 2).prefix(2)) { item in
              HStack(spacing: 6) {
                WeatherONAmbientIcon(symbol: outfitItemSymbol(item.category), size: 15).foregroundStyle(palette.accent)
                Text(item.name).font(.system(size: 12, weight: .medium))
                  .lineLimit(1).minimumScaleFactor(0.85)
              }
              .frame(maxWidth: .infinity, alignment: .leading)
            }
          }
        }
      }
      .accessibilityElement(children: .combine)
      .accessibilityLabel(Text(location.outfitItems.map(\.name).joined(separator: ", ")))
    }
  }
}

private struct WeatherONHourlyStrip: View {
  let location: WeatherONLocationSnapshot
  let localization: WeatherONWidgetLocalization
  let palette: WeatherONWidgetPalette
  let limit: Int
  let referenceDate: Date
  var compact = false
  var tight = false

  var body: some View {
    if location.hourly.isEmpty {
      Text("widget.hourly.unavailable").font(.system(size: 12))
        .foregroundStyle(palette.secondaryText).frame(maxWidth: .infinity)
    } else {
      HStack(spacing: 3) {
        ForEach(Array(location.hourly.prefix(limit))) { hour in
          let rain = hour.rainProbabilityPct.map { "\($0)%" } ?? "—"
          let temp = weatherONTemperature(hour.temperatureC, unit: localization.temperatureUnit)
          VStack(spacing: compact ? 1 : 3) {
            Text(compactHour(hour.time)).foregroundStyle(palette.secondaryText)
            let glyph = WeatherONConditionGlyph(condition: hour.condition,
              isNight: location.isNight(for: hour.time, relativeTo: referenceDate), size: tight ? 13 : (compact ? 16 : 20))
            let value = Text(temp).font(.system(size: compact ? 11 : 12, weight: .semibold))
            if tight {
              HStack(spacing: 2) {
                glyph
                value
              }
            } else {
              glyph
              value
            }
            Text(rain).foregroundStyle(palette.rain)
          }
          .lineLimit(1).minimumScaleFactor(0.85)
          .font(.system(size: compact ? 10 : 11, weight: .medium))
          .frame(maxWidth: .infinity)
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(Text([compactHour(hour.time), weatherONConditionLabel(hour.condition, fallback: hour.condition),
            temp, weatherONLocalized("widget.rain") + " " + rain].joined(separator: ", ")))
        }
      }
    }
  }
}

private struct WeatherONMetricStrip: View {
  let location: WeatherONLocationSnapshot
  let palette: WeatherONWidgetPalette

  var body: some View {
    HStack(spacing: 4) {
      metric("widget.rain", location.rainProbabilityPct.map { "\($0)%" } ?? "—")
      Spacer(minLength: 0)
      metric("widget.humidity", location.humidityPct.map { "\($0)%" } ?? "—")
      Spacer(minLength: 0)
      metric("widget.wind", location.windMs.map { String(format: "%.1f m/s", $0) } ?? "—")
    }
    .font(.system(size: 11, weight: .medium)).lineLimit(1).minimumScaleFactor(0.85)
  }

  private func metric(_ key: String, _ value: String) -> some View {
    let name = weatherONLocalized(key)
    return HStack(spacing: 3) {
      Text(name).foregroundStyle(palette.secondaryText)
      Text(value).fontWeight(.semibold)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(name + " " + value))
  }
}


private func weatherONLocalized(_ key: String) -> String {
  NSLocalizedString(key, bundle: .main, value: key, comment: "")
}

private func weatherONTemperature(_ valueC: Int?, unit: String) -> String {
  guard let valueC else { return "—" }
  if unit == "fahrenheit" {
    return "\(Int((Double(valueC) * 9 / 5 + 32).rounded()))°F"
  }
  return "\(valueC)°C"
}

private func weatherONConditionLabel(_ condition: String, fallback: String) -> String {
  let key = "condition.\(condition)"
  let localized = weatherONLocalized(key)
  return localized == key ? fallback : localized
}

private func weatherONClock(_ value: String?, localization: WeatherONWidgetLocalization) -> String {
  guard
    let value,
    let match = value.range(of: #"^\d{2}:\d{2}$"#, options: .regularExpression)
  else { return "--:--" }
  let parts = value[match].split(separator: ":")
  guard parts.count == 2, let hour = Int(parts[0]), let minute = Int(parts[1]) else { return value }
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
  guard let date = calendar.date(from: DateComponents(year: 2020, month: 1, day: 1, hour: hour, minute: minute)) else { return value }
  let formatter = DateFormatter()
  formatter.locale = Locale(identifier: localization.languageTag)
  formatter.timeZone = calendar.timeZone
  formatter.dateFormat = localization.uses24HourClock ? "HH:mm" : "h:mm a"
  return formatter.string(from: date)
}

private func weatherONRouteClock(
  _ value: String?, fallback: String?, timeZone: String?, referenceDate: Date,
  localization: WeatherONWidgetLocalization
) -> String {
  guard let value,
        let date = snapshotDateFormatter.date(from: value) ?? fallbackSnapshotDateFormatter.date(from: value)
  else { return weatherONClock(fallback, localization: localization) }
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = timeZone.flatMap(TimeZone.init(identifier:)) ?? TimeZone(identifier: "Asia/Seoul")!
  let sameDay = calendar.isDate(date, inSameDayAs: referenceDate)
  let sameYear = calendar.component(.year, from: date) == calendar.component(.year, from: referenceDate)
  let clock = localization.uses24HourClock ? "HHmm" : "hm"
  let formatter = DateFormatter()
  formatter.calendar = calendar
  formatter.locale = Locale(identifier: localization.languageTag)
  formatter.timeZone = calendar.timeZone
  formatter.setLocalizedDateFormatFromTemplate(sameDay ? clock : (sameYear ? "Md" : "yMd") + clock)
  return formatter.string(from: date)
}

private func weatherONNowArrivalDescription(_ location: WeatherONLocationSnapshot, referenceDate: Date) -> String? {
  guard let description = location.nowArrivalDescription else { return nil }
  guard let expiry = location.nowRouteExpiresAt,
        let date = snapshotDateFormatter.date(from: expiry) ?? fallbackSnapshotDateFormatter.date(from: expiry),
        date <= referenceDate else { return description }
  return location.nowArrivalReferenceDescription ?? description
}

private struct WeatherONWeatherBackdrop: View {
  let condition: String
  let isNight: Bool
  let palette: WeatherONWidgetPalette
  let visualPhase: Int

  private var glow: Color {
    switch condition {
    case "clear": return isNight ? palette.accent : Color(red: 1, green: 198/255, blue: 80/255)
    case "rain", "sleet", "storm", "storm-hail", "hail", "mixed": return palette.rain
    case "snow": return .white
    case "dust": return palette.warning
    default: return palette.accent.opacity(0.5)
    }
  }

  var body: some View {
    ZStack {
      LinearGradient(colors: palette.backgroundColors, startPoint: .bottomLeading, endPoint: .topTrailing)
      RadialGradient(colors: [glow.opacity(isNight ? 0.09 : 0.13), .clear],
        center: UnitPoint(x: 0.86 + 0.02 * Double(visualPhase % 3), y: 0.08),
        startRadius: 0, endRadius: 160)
    }
    .accessibilityHidden(true)
  }
}

// Reuse app silhouettes; system-only actions without app artwork retain their symbols.
struct WeatherONAmbientIcon: View {
  let symbol: String
  var size: CGFloat = 16

  var body: some View {
    Group {
      if let name = assetName {
        Image("ambient-ui-" + name).renderingMode(.template).resizable().scaledToFit()
      } else {
        Image(systemName: symbol).resizable().scaledToFit()
      }
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
  }

  private var assetName: String? {
    switch symbol {
    case "location.fill", "mappin.and.ellipse": return "location"
    case "umbrella.fill": return "umbrella"
    case "tshirt.fill", "person.crop.square.fill": return "outfit"
    case "jacket.fill", "scarf.fill": return "outer"
    case "figure.stand.dress.line.vertical.figure": return "bottom"
    case "shoe.2.fill": return "shoes"
    case "figure.walk": return "walk"
    case "tram.fill": return "transit"
    case "car.fill", "figure.walk.departure": return "depart"
    // Clocks, expiry and humidity rely on interior details lost by solid template masks.
    case "drop.fill": return "droplet"
    case "wind": return "wind"
    case "sun.max.fill": return "temperature"
    default: return nil
    }
  }
}

struct WeatherONAmbientLabel: View {
  let title: String
  let symbol: String
  var size: CGFloat = 14

  var body: some View {
    Label { Text(LocalizedStringKey(title)) } icon: {
      WeatherONAmbientIcon(symbol: symbol, size: size)
    }
  }
}

// Native counterpart of theme/brandPalette.ts; shared with Live Activity.
struct WeatherONWidgetPalette {
  let primaryText: Color
  let secondaryText: Color
  let accent: Color
  let rain: Color
  let cardBackground: Color
  let cardBorder: Color
  let warning: Color
  let backgroundColors: [Color]

  init(colorScheme: ColorScheme, isNight: Bool = false) {
    let dark = colorScheme == .dark
    primaryText = dark ? Color(red: 244/255, green: 251/255, blue: 255/255) : Color(red: 16/255, green: 47/255, blue: 67/255)
    secondaryText = dark ? Color(red: 214/255, green: 235/255, blue: 250/255) : Color(red: 45/255, green: 80/255, blue: 103/255)
    accent = dark ? Color(red: 92/255, green: 230/255, blue: 206/255) : Color(red: 0/255, green: 110/255, blue: 104/255)
    rain = dark ? Color(red: 88/255, green: 191/255, blue: 255/255) : Color(red: 20/255, green: 94/255, blue: 159/255)
    warning = dark ? Color(red: 255/255, green: 154/255, blue: 102/255) : Color(red: 180/255, green: 63/255, blue: 40/255)
    cardBackground = dark ? Color(red: 26/255, green: 57/255, blue: 69/255).opacity(0.80) : Color.white.opacity(0.68)
    cardBorder = dark ? Color(red: 54/255, green: 89/255, blue: 105/255) : Color(red: 201/255, green: 223/255, blue: 234/255)
    let night = dark ? Color(red: 35/255, green: 43/255, blue: 75/255) : Color(red: 227/255, green: 234/255, blue: 254/255)
    let sky = dark ? Color(red: 24/255, green: 59/255, blue: 81/255) : Color(red: 215/255, green: 238/255, blue: 252/255)
    let base = dark ? Color(red: 16/255, green: 43/255, blue: 56/255) : Color(red: 233/255, green: 246/255, blue: 248/255)
    backgroundColors = [base, isNight ? night : sky]
  }
}

private extension View {
  @ViewBuilder
  func weatherONWidgetBackground(
    condition: String,
    isNight: Bool,
    palette: WeatherONWidgetPalette,
    visualPhase: Int
  ) -> some View {
    if #available(iOSApplicationExtension 17.0, *) {
      containerBackground(for: .widget) {
        WeatherONWeatherBackdrop(condition: condition, isNight: isNight, palette: palette, visualPhase: visualPhase)
      }
    } else {
      background(WeatherONWeatherBackdrop(condition: condition, isNight: isNight, palette: palette, visualPhase: visualPhase))
    }
  }
}

private func weatherONWeatherAsset(_ condition: String, isNight: Bool = false) -> String {
  switch condition {
  case "clear": return isNight ? "night" : "sun"
  case "cloud", "rain", "snow", "sleet", "hail", "mixed", "fog": return condition
  case "storm-hail": return "hail"
  case "storm": return "heavy-rain"
  case "dust": return "wind"
  default: return "unknown"
  }
}

private func transportSymbol(_ mode: String?) -> String {
  switch mode {
  case "walk": return "figure.walk"
  case "transit": return "tram.fill"
  case "drive", "auto": return "car.fill"
  default: return "clock.fill"
  }
}

private func outfitItemSymbol(_ category: String) -> String {
  switch category {
  case "outer": return "jacket.fill"
  case "bottom": return "figure.stand.dress.line.vertical.figure"
  case "shoes": return "shoe.2.fill"
  default: return "tshirt.fill"
  }
}

private func compactHour(_ value: String) -> String {
  // Hourly snapshots contain the forecast location's wall time, matching
  // date(for:relativeTo:), including legacy snapshots with a Z/offset suffix.
  // Do not reinterpret them in the device timezone or take the trailing mm:ss.
  let pattern = #"^(?:(\d{4})-(\d{2})-(\d{2})[T ])?(\d{2}):(\d{2})(?::([0-5]\d)(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$"#
  guard let expression = try? NSRegularExpression(pattern: pattern),
        let match = expression.firstMatch(in: value, range: NSRange(value.startIndex..., in: value)) else {
    return "--:--"
  }
  func component(_ index: Int) -> Int? {
    guard let range = Range(match.range(at: index), in: value) else { return nil }
    return Int(value[range])
  }
  guard let hour = component(4), let minute = component(5),
        (0...23).contains(hour), (0...59).contains(minute) else { return "--:--" }
  if let year = component(1) {
    guard year > 0, let month = component(2), let day = component(3) else { return "--:--" }
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
    let parts = DateComponents(year: year, month: month, day: day)
    guard let date = calendar.date(from: parts),
          calendar.dateComponents([.year, .month, .day], from: date) == parts else { return "--:--" }
  }
  return String(format: "%02d:%02d", hour, minute)
}

private extension WeatherONLocationSnapshot {
  static let currentPlaceholder = WeatherONLocationSnapshot(
    id: "current-placeholder",
    kind: "current",
    locationName: "서울",
    latitude: 37.5665,
    longitude: 126.9780,
    timeZone: "Asia/Seoul",
    temperatureC: 24,
    feelsLikeC: 25,
    condition: "clear",
    conditionLabel: "맑음",
    rainProbabilityPct: 10,
    humidityPct: 48,
    windMs: 2.4,
    umbrellaNeeded: false,
    outerNeeded: false,
    maskNeeded: false,
    outfitSummary: "반팔 티셔츠 · 슬랙스 · 스니커즈",
    outfitItems: [
      WeatherONOutfitItem(category: "top", name: "반팔 티셔츠"),
      WeatherONOutfitItem(category: "bottom", name: "슬랙스"),
      WeatherONOutfitItem(category: "shoes", name: "스니커즈"),
    ],
    outfitVariant: "default",
    observedAt: Date().ISO8601Format(),
    hourly: [
      WeatherONHourlySnapshot(time: "10:00", temperatureC: 24, condition: "clear", rainProbabilityPct: 10),
      WeatherONHourlySnapshot(time: "11:00", temperatureC: 25, condition: "clear", rainProbabilityPct: 10),
      WeatherONHourlySnapshot(time: "12:00", temperatureC: 26, condition: "cloud", rainProbabilityPct: 20),
      WeatherONHourlySnapshot(time: "13:00", temperatureC: 27, condition: "cloud", rainProbabilityPct: 20),
      WeatherONHourlySnapshot(time: "14:00", temperatureC: 27, condition: "clear", rainProbabilityPct: 10),
    ],
    departureTime: nil,
    arrivalTime: nil,
    travelMinutes: nil,
    transportMode: nil,
    deepLink: "weatheron://home"
  )

  static let destinationPlaceholder = WeatherONLocationSnapshot(
    id: "destination-placeholder",
    kind: "destination",
    locationName: "서울역",
    latitude: 37.5547,
    longitude: 126.9706,
    timeZone: "Asia/Seoul",
    temperatureC: 22,
    feelsLikeC: 21,
    condition: "rain",
    conditionLabel: "비",
    rainProbabilityPct: 70,
    humidityPct: 76,
    windMs: 4.1,
    umbrellaNeeded: true,
    outerNeeded: true,
    maskNeeded: false,
    outfitSummary: "경량 재킷 · 셔츠 · 데님 팬츠",
    outfitItems: [
      WeatherONOutfitItem(category: "outer", name: "경량 재킷"),
      WeatherONOutfitItem(category: "top", name: "셔츠"),
      WeatherONOutfitItem(category: "bottom", name: "데님 팬츠"),
      WeatherONOutfitItem(category: "shoes", name: "방수 스니커즈"),
    ],
    outfitVariant: "rain",
    observedAt: Date().ISO8601Format(),
    hourly: [
      WeatherONHourlySnapshot(time: "17:00", temperatureC: 22, condition: "rain", rainProbabilityPct: 70),
      WeatherONHourlySnapshot(time: "18:00", temperatureC: 21, condition: "rain", rainProbabilityPct: 80),
      WeatherONHourlySnapshot(time: "19:00", temperatureC: 20, condition: "cloud", rainProbabilityPct: 40),
      WeatherONHourlySnapshot(time: "20:00", temperatureC: 19, condition: "cloud", rainProbabilityPct: 30),
      WeatherONHourlySnapshot(time: "21:00", temperatureC: 18, condition: "cloud", rainProbabilityPct: 20),
    ],
    departureTime: "17:40",
    arrivalTime: "18:30",
    travelMinutes: 40,
    transportMode: "transit",
    deepLink: "weatheron://destination?id=destination-placeholder"
  )
}

private extension WeatherONWidgetStore {
  static let placeholder = WeatherONWidgetStore(
    schemaVersion: 2,
    updatedAt: Date().ISO8601Format(),
    selectedDestinationId: WeatherONLocationSnapshot.destinationPlaceholder.id,
    current: .currentPlaceholder,
    destinations: [.destinationPlaceholder]
  )

  static func legacy(_ legacy: WeatherONLegacySnapshot) -> WeatherONWidgetStore {
    let current = WeatherONLocationSnapshot(
      id: "legacy-current",
      kind: "current",
      locationName: legacy.locationName,
      temperatureC: legacy.temperatureC,
      feelsLikeC: nil,
      condition: legacy.condition,
      conditionLabel: legacy.conditionLabel,
      rainProbabilityPct: nil,
      humidityPct: nil,
      windMs: nil,
      umbrellaNeeded: legacy.advice.contains("우산 O"),
      outerNeeded: legacy.advice.contains("외투 O"),
      maskNeeded: legacy.advice.contains("마스크 O"),
      outfitSummary: "WeatherON에서 코디를 업데이트해요",
      outfitItems: [],
      outfitVariant: "default",
      observedAt: legacy.observedAt,
      hourly: [],
      departureTime: nil,
      arrivalTime: nil,
      travelMinutes: nil,
      transportMode: nil,
      deepLink: "weatheron://home"
    )
    return WeatherONWidgetStore(
      schemaVersion: 2,
      updatedAt: legacy.observedAt,
      selectedDestinationId: nil,
      current: current,
      destinations: []
    )
  }
}

struct WeatherONConfigurableWidget: Widget {
  let kind = "WeatherONLocationWidgetV4"

  var body: some WidgetConfiguration {
    AppIntentConfiguration(
      kind: kind,
      intent: WeatherONWidgetConfigurationIntent.self,
      provider: WeatherONIntentProvider()
    ) { entry in
      WeatherONWidgetView(entry: entry)
    }
    .configurationDisplayName("WeatherON")
    .description("현재 위치 또는 저장한 목적지를 선택해 날씨와 외출 준비 정보를 확인해요.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    .contentMarginsDisabled()
    .containerBackgroundRemovable(false)
  }
}

@main
struct WeatherONWidgetBundle: WidgetBundle {
  var body: some Widget {
    WeatherONConfigurableWidget()
    WeatherONDepartureLiveActivity()
  }
}

#if DEBUG
private struct WeatherONWidgetViewPreviews: PreviewProvider {
  static var previews: some View {
    Group {
      WeatherONWidgetView(entry: .placeholder)
        .previewContext(WidgetPreviewContext(family: .systemSmall))
        .preferredColorScheme(.light)
        .previewDisplayName("현재 위치 · 소형 · 라이트")

      WeatherONWidgetView(
        entry: WeatherONEntry(date: Date(), location: .destinationPlaceholder, hasSharedSnapshot: true, visualPhase: 1, localization: .fallback)
      )
      .previewContext(WidgetPreviewContext(family: .systemMedium))
      .preferredColorScheme(.dark)
      .previewDisplayName("목적지 · 중형 · 다크")

      WeatherONWidgetView(
        entry: WeatherONEntry(date: Date(), location: .destinationPlaceholder, hasSharedSnapshot: true, visualPhase: 2, localization: .fallback)
      )
      .previewContext(WidgetPreviewContext(family: .systemLarge))
      .preferredColorScheme(.light)
      .previewDisplayName("목적지 · 대형 · 라이트")
    }
  }
}
#endif
