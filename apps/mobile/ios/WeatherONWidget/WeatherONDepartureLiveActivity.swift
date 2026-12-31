import ActivityKit
import SwiftUI
import WidgetKit

private let departurePalette = WeatherONWidgetPalette(colorScheme: .dark)

struct WeatherONDepartureLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: WeatherONDepartureActivityAttributes.self) { context in
      WeatherONDepartureLockScreenView(context: context)
        .widgetURL(URL(string: context.attributes.deepLink))
        .activityBackgroundTint(departurePalette.backgroundColors[0])
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      let presentation = WeatherONDeparturePresentation(context)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          WeatherONDepartureHeader(phase: presentation.phase, palette: departurePalette)
            .padding(.leading, 18)
        }
        DynamicIslandExpandedRegion(.trailing) {
          WeatherONDepartureCountdown(
            departureAt: context.attributes.departureAt,
            phase: presentation.phase,
            style: .expanded
          )
          .padding(.trailing, 18)
        }
        DynamicIslandExpandedRegion(.bottom) {
          WeatherONDepartureSummary(presentation: presentation, palette: departurePalette)
            .padding(.horizontal, 18)
        }
      } compactLeading: {
        WeatherONDepartureGuidanceIcon(presentation: presentation)
      } compactTrailing: {
        WeatherONDepartureCountdown(
          departureAt: context.attributes.departureAt,
          phase: presentation.phase,
          style: .compact
        )
      } minimal: {
        WeatherONDepartureGuidanceIcon(presentation: presentation)
      }
      .widgetURL(URL(string: context.attributes.deepLink))
      .keylineTint(presentation.phase == .expired ? departurePalette.warning : departurePalette.accent)
    }
  }
}

// Recovery can deliver phase "expired" together with isCompleted. All regions
// and VoiceOver must agree, including while the system is dismissing the activity.
private enum WeatherONDeparturePhase {
  case upcoming, completed, expired

  init(phase: String?, isStale: Bool, isCompleted: Bool) {
    if isStale || phase == "expired" {
      self = .expired
    } else if isCompleted || phase == "completed" {
      self = .completed
    } else {
      self = .upcoming
    }
  }
}

private struct WeatherONDeparturePresentation {
  let phase: WeatherONDeparturePhase
  let destination: String
  let timeLabel: String
  let guidance: String
  let symbol: String
  let isWarning: Bool

  init(_ context: ActivityViewContext<WeatherONDepartureActivityAttributes>) {
    phase = WeatherONDeparturePhase(
      phase: context.state.phase,
      isStale: context.isStale,
      isCompleted: context.state.isCompleted
    )
    destination = context.attributes.destinationName
    timeLabel = context.state.departureTimeLabel ?? context.attributes.departureTimeLabel
    switch phase {
    case .expired:
      guidance = weatherONDepartureLocalized("activity.guidance.expired")
      symbol = "exclamationmark.circle.fill"
      isWarning = true
    case .completed:
      guidance = weatherONDepartureLocalized("출발 시각이 되었어요")
      symbol = "figure.walk.departure"
      isWarning = false
    case .upcoming:
      let kind = context.state.guidanceKind
      guidance = weatherONDepartureGuidance(kind: kind, fallback: context.state.guidance)
      symbol = kind == "unknown" ? "questionmark.circle.fill" : weatherONDepartureIslandSymbol(context.state.guidanceSymbol)
      isWarning = kind == "unknown" || kind == "wind" || kind == "rain-wind"
    }
  }

  var time: String {
    phase == .upcoming ? String(format: weatherONDepartureLocalized("activity.depart-at"), timeLabel) : timeLabel
  }

  var accessibilitySummary: String {
    [destination, time, guidance].joined(separator: ", ")
  }

  func iconColor(_ palette: WeatherONWidgetPalette) -> Color {
    if isWarning { return palette.warning }
    return symbol == "umbrella.fill" ? palette.rain : palette.accent
  }
}

private struct WeatherONDepartureHeader: View {
  let phase: WeatherONDeparturePhase
  let palette: WeatherONWidgetPalette

  private var icon: some View {
    WeatherONAmbientIcon(symbol: phase == .expired ? "exclamationmark.circle.fill" : "clock.fill", size: 14)
  }

  var body: some View {
    ViewThatFits(in: .horizontal) {
      HStack(spacing: 5) {
        icon
        Text(phase == .upcoming ? weatherONDepartureLocalized("출발까지") : "WeatherON")
          .font(.caption.weight(.semibold))
          .fixedSize(horizontal: true, vertical: false)
      }
      icon
    }
    .foregroundStyle(phase == .expired ? palette.warning : palette.accent)
    .accessibilityHidden(true)
  }
}

private struct WeatherONDepartureSummary: View {
  let presentation: WeatherONDeparturePresentation
  let palette: WeatherONWidgetPalette

  private func destinationRow(_ time: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 8) {
      Text(presentation.destination)
        .font(.headline.weight(.semibold))
        .foregroundStyle(palette.primaryText)
      Text(time)
        .font(.subheadline.monospacedDigit())
        .foregroundStyle(palette.secondaryText)
        .layoutPriority(1)
    }
    .lineLimit(1)
    .minimumScaleFactor(0.8)
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 7) {
      ViewThatFits(in: .horizontal) {
        destinationRow(presentation.time).fixedSize(horizontal: true, vertical: false)
        destinationRow(presentation.timeLabel)
      }

      HStack(spacing: 6) {
        if presentation.phase == .upcoming {
          WeatherONAmbientIcon(symbol: presentation.symbol, size: 14)
            .foregroundStyle(presentation.iconColor(palette))
        }
        Text(presentation.guidance)
          .font(.footnote.weight(.medium))
          .foregroundStyle(presentation.isWarning ? palette.warning : palette.secondaryText)
          .lineLimit(2)
          .minimumScaleFactor(0.85)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(presentation.accessibilitySummary))
  }
}

private struct WeatherONDepartureGuidanceIcon: View {
  let presentation: WeatherONDeparturePresentation

  var body: some View {
    // The app's decorative icon is hidden from VoiceOver. Expose the status
    // on its container so the minimal presentation is meaningful on its own.
    ZStack {
      WeatherONAmbientIcon(symbol: presentation.symbol, size: 16)
        .foregroundStyle(presentation.iconColor(departurePalette))
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(presentation.phase == .expired
      ? "\(presentation.destination), \(weatherONDepartureLocalized("출발 시각 지남, 정보 만료"))"
      : presentation.accessibilitySummary))
  }
}

// Only allow known app silhouettes and SF Symbols on the icon-only surface.
private func weatherONDepartureIslandSymbol(_ symbol: String?) -> String {
  switch symbol {
  case "umbrella.fill": return "umbrella.fill"
  case "wind": return "wind"
  case "questionmark.circle.fill": return "questionmark.circle.fill"
  case "exclamationmark.clock.fill": return "exclamationmark.circle.fill"
  default: return "figure.walk.departure"
  }
}

private struct WeatherONDepartureLockScreenView: View {
  @Environment(\.colorScheme) private var colorScheme
  let context: ActivityViewContext<WeatherONDepartureActivityAttributes>
  private var palette: WeatherONWidgetPalette { WeatherONWidgetPalette(colorScheme: colorScheme) }

  var body: some View {
    let presentation = WeatherONDeparturePresentation(context)
    VStack(alignment: .leading, spacing: 7) {
      HStack(spacing: 8) {
        WeatherONDepartureHeader(phase: presentation.phase, palette: palette)
          .fixedSize(horizontal: true, vertical: false)
        Spacer(minLength: 0)
        WeatherONDepartureCountdown(
          departureAt: context.attributes.departureAt,
          phase: presentation.phase,
          style: .lockScreen,
          palette: palette
        )
      }
      WeatherONDepartureSummary(presentation: presentation, palette: palette)
    }
    .padding(.horizontal, 18)
    .padding(.vertical, 12)
    .background {
      LinearGradient(colors: palette.backgroundColors, startPoint: .bottomLeading, endPoint: .topTrailing)
    }
  }
}

private struct WeatherONDepartureCountdown: View {
  enum Style {
    case compact
    case expanded
    case lockScreen
  }

  let departureAt: Date
  let phase: WeatherONDeparturePhase
  let style: Style
  var palette: WeatherONWidgetPalette = departurePalette

  private var showsExpandedStatus: Bool {
    style == .expanded && phase != .upcoming
  }

  var body: some View {
    Group {
      switch phase {
      case .completed:
        statusText(compact: "activity.compact.now", regular: "출발 시각")
          .accessibilityLabel("출발 시각 도달")
      case .expired:
        statusText(compact: "지남", regular: "출발 시각 지남")
          .accessibilityLabel("출발 시각 지남, 정보 만료")
      case .upcoming:
        let timer = Text(
          timerInterval: Date()...max(Date(), departureAt),
          countsDown: true,
          showsHours: style == .lockScreen
        )
        timer.accessibilityLabel("출발까지 남은 시간").accessibilityValue(timer)
      }
    }
    .font(countdownFont)
    .foregroundStyle(phase == .expired ? palette.warning : palette.accent)
    .lineLimit(1)
    .multilineTextAlignment(.trailing)
    .minimumScaleFactor(0.68)
    .frame(maxWidth: maximumWidth, alignment: .trailing)
  }

  @ViewBuilder private func statusText(compact: String, regular: String) -> some View {
    if style == .compact {
      Text(LocalizedStringKey(compact))
    } else {
      ViewThatFits(in: .horizontal) {
        Text(LocalizedStringKey(regular)).fixedSize(horizontal: true, vertical: false)
        Text(LocalizedStringKey(compact))
      }
      .font(.subheadline.weight(.semibold))
    }
  }

  private var countdownFont: Font {
    switch style {
    case .compact:
      return .caption2.weight(.bold).monospacedDigit()
    case .expanded:
      return .title3.weight(.semibold).monospacedDigit()
    case .lockScreen:
      return .title2.weight(.bold).monospacedDigit()
    }
  }

  private var maximumWidth: CGFloat? {
    switch style {
    case .compact:
      return 46
    case .expanded:
      return showsExpandedStatus ? 120 : 68
    case .lockScreen:
      return nil
    }
  }
}

private func weatherONDepartureLocalized(_ key: String) -> String {
  NSLocalizedString(key, bundle: .main, value: key, comment: "")
}

private func weatherONDepartureGuidance(kind: String?, fallback: String) -> String {
  // Legacy payloads can contain several route clauses. Keep the final
  // instruction (service/waiting time, previous result, etc.) next to weather.
  let parts = fallback.components(separatedBy: " · ")
  let action = parts.first ?? ""
  let suffix = parts.count > 1 ? parts.last ?? "" : ""
  let weather: String
  if let kind {
    let key = kind == "wind" || kind == "rain-wind" ? "activity.guidance.\(kind)" : "guidance.\(kind)"
    let localized = weatherONDepartureLocalized(key)
    weather = localized == key ? action : localized
  } else {
    weather = action
  }
  return [weather, suffix].filter { !$0.isEmpty }.joined(separator: " · ")
}

#if DEBUG
private struct WeatherONDepartureLiveActivityPreviews: PreviewProvider {
  static let attributes = WeatherONDepartureActivityAttributes(
    destinationId: "preview-seongsu",
    destinationName: "서울역",
    departureAt: Date().addingTimeInterval(27 * 60),
    departureTimeLabel: "18:20",
    deepLink: "weatheron://destination?id=preview-seongsu"
  )
  static let state = WeatherONDepartureActivityAttributes.ContentState(
    guidance: "우산 챙기고 강풍 조심해요 · 운행·대기 확인",
    guidanceSymbol: "umbrella.fill",
    guidanceKind: "rain-wind",
    isCompleted: false,
    phase: "upcoming"
  )
  static let missing = WeatherONDepartureActivityAttributes.ContentState(
    guidance: "날씨 확인 필요",
    guidanceKind: "unknown",
    isCompleted: false,
    phase: "upcoming"
  )
  static let expired = WeatherONDepartureActivityAttributes.ContentState(
    guidance: "출발 정보가 만료됐어요",
    isCompleted: true,
    phase: "expired"
  )

  static var previews: some View {
    attributes
      .previewContext(state, viewKind: .content)
      .previewDisplayName("잠금 화면")
    attributes
      .previewContext(state, viewKind: .dynamicIsland(.expanded))
      .previewDisplayName("다이내믹 아일랜드")
    attributes
      .previewContext(state, viewKind: .dynamicIsland(.compact))
      .previewDisplayName("다이내믹 아일랜드 · 축소")
    attributes
      .previewContext(state, viewKind: .dynamicIsland(.minimal))
      .previewDisplayName("다이내믹 아일랜드 · 최소")
    attributes
      .previewContext(missing, viewKind: .content)
      .previewDisplayName("잠금 화면 · 날씨 확인 필요")
    attributes
      .previewContext(expired, viewKind: .dynamicIsland(.expanded))
      .previewDisplayName("다이내믹 아일랜드 · 만료")
    attributes
      .previewContext(expired, viewKind: .dynamicIsland(.minimal))
      .previewDisplayName("다이내믹 아일랜드 · 만료 · 최소")
  }
}
#endif
