import type { AlertPreferenceGroup } from "../state/alertPreferenceGroups";
import type { getDestinationLeavingNowTiming } from "../state/appStateHelpers";
import type { DemoState } from "../data/demoState";
import type { AppRouteId, P0RouteId } from "./routes";
import type { PlaceSearchResult } from "@weatheron/shared";
import type { WardrobeItem } from "@weatheron/shared";
import type {
  DestinationAlertCondition,
  DestinationLabel,
  AlertSettingsRouteState,
  AlertSettingsFocus,
  AlertPreferenceKey,
  AlertPreferences,
  AccountAuthStatus,
  AccountGateResultState,
  PermissionGateResultState,
  PermissionGateReason,
  PolicyDocumentType,
  AdConsentMode,
  TemperatureUnit,
  DistanceUnit,
  ThemeMode,
  StyleGender,
  AgeBand,
  FitPreference,
  SmartCareScenario,
  PermissionReturnRouteId,
  AccountGateReturnRouteId,
  DestinationSchedulePreference,
  DestinationTransportMode,
  DestinationRepeatDay,
  DestinationTravelEstimate,
  PlaceSearchStatus,
  GateReason,
  NotificationDeliveryStatus,
  NotificationHistoryItem,
  SavedDestination,
  WeatherLocationMode,
} from "../state/useWeatherOnAppState";
import type { DeviceLocationState } from "../providers/deviceLocation";
import type { WeatherProviderMode } from "../providers/weatherProvider";
import type { WeatherLocationPreset } from "../providers/weatherLocations";
import type { AccountProfile } from "../providers/accountAuth";
import type { SavedOutfitSnapshot } from "../utils/savedOutfit";

export type P0ScreenProps = {
  homeMotionActive?: boolean;
  homeUpdateState?: import("../utils/homeUpdateState").HomeUpdateState;
  destinationLeavingNow?: Record<string, ReturnType<typeof getDestinationLeavingNowTiming>>;
  state: DemoState;
  rainForecastContext?: import("../utils/homeOuting").RainForecastContext | null;
  onOpenRainForecast?: (context: import("../utils/homeOuting").RainForecastContext) => void;
  useDestinationWeather: boolean;
  umbrellaReviewed: boolean;
  smartCareEnabled: boolean;
  weatherProviderMode: WeatherProviderMode;
  weatherLocationMode: WeatherLocationMode;
  deviceLocationState: DeviceLocationState;
  placeSearchOrigin: WeatherLocationPreset | null;
  destinationSaved: boolean;
  savedDestinations: SavedDestination[];
  destinationLimitNotice: boolean;
  recentlyRemovedDestination: SavedDestination | null;
  destinationCareEnabled: boolean;
  selectedDestinationAlertCondition: DestinationAlertCondition;
  selectedDestinationSchedulePreference: DestinationSchedulePreference;
  selectedDestinationTravelEstimate: DestinationTravelEstimate;
  selectedDestinationDepartureAt?: string;
  selectedDestinationTargetAt?: string;
  selectedDestinationPlace: PlaceSearchResult;
  destinationSelectionReady: boolean;
  placeSearchQuery: string;
  placeSearchResults: PlaceSearchResult[];
  isPlaceSearchLoading: boolean;
  placeSearchStatus: PlaceSearchStatus;
  readNotificationIds: string[];
  notificationHistory: NotificationHistoryItem[];
  alertPreferences: AlertPreferences;
  notificationDeliveryStatus: NotificationDeliveryStatus;
  alertSettingsRouteState: AlertSettingsRouteState | null;
  selectedPolicyDocument: PolicyDocumentType;
  policyDocumentReturnRoute: "R1" | "A3";
  adConsentMode: AdConsentMode;
  temperatureUnit: TemperatureUnit;
  distanceUnit: DistanceUnit;
  themeMode: ThemeMode;
  reducedTransparency: boolean;
  dynamicColorEnabled: boolean;
  styleProfileSaved: boolean;
  styleGender: StyleGender;
  ageBand: AgeBand;
  fitPreference: FitPreference;
  selectedStyles: string[];
  smartCareScenario: SmartCareScenario;
  wardrobeItems: WardrobeItem[];
  selectedWardrobeItemId: string;
  recentlyRemovedWardrobeItemId: string | null;
  onboardingCompleted: boolean;
  onboardingProgress: import("../state/persistedAppState").OnboardingProgress;
  isWeatherLoading: boolean;
  accountLinked: boolean;
  accountProfile: AccountProfile | null;
  accountAuthStatus: AccountAuthStatus;
  accountCleanupPending: boolean;
  accountAuthMessage: string | null;
  termsRequiredAccepted: boolean;
  locationReady: boolean;
  permissionReady: boolean;
  outfitSaved: boolean;
  savedOutfitSnapshot: SavedOutfitSnapshot | null;
  outfitSavePending: boolean;
  outfitSaveMessage: string | null;
  accountGateResult: AccountGateResultState | null;
  permissionGateResult: PermissionGateResultState | null;
  onNavigate: (route: AppRouteId) => void;
  onGoBack: () => boolean;
  onOpenAlertSettings: (returnTo: P0RouteId, focus?: AlertSettingsFocus) => void;
  onReturnFromAlertSettings: () => void;
  onOpenPolicyDocument: (type: PolicyDocumentType) => void;
  onReturnFromPolicyDocument: () => void;
  onSetAdConsentMode: (mode: AdConsentMode) => void;
  onSetTemperatureUnit: (unit: TemperatureUnit) => void;
  onSetDistanceUnit: (unit: DistanceUnit) => void;
  onSetThemeMode: (mode: ThemeMode) => void;
  onToggleReducedTransparency: () => void;
  onToggleDynamicColor: () => void;
  onSetStyleGender: (gender: StyleGender) => void;
  onSetAgeBand: (ageBand: AgeBand) => void;
  onSetFitPreference: (fit: FitPreference) => void;
  onToggleStyleTag: (tag: string) => void;
  onSetWardrobeItemOwned: (itemId: string, owned: boolean) => void;
  onSavePhotoWardrobeItem: (item: WardrobeItem) => Promise<void>;
  onOpenWardrobeItem: (itemId: string) => void;
  onOpenWardrobeAdd: () => void;
  onSetOutfitVisitPurpose?: (purpose: import("../utils/tripOutfit").OutfitVisitPurpose | null) => void;
  onRemoveWardrobeItem: (itemId: string) => void;
  onRestoreRemovedWardrobeItem: () => void;
  onSaveStyleProfile: (returnTo?: PermissionReturnRouteId, draft?: Pick<P0ScreenProps, "fitPreference" | "ageBand" | "styleGender" | "selectedStyles">) => void;
  onSetSmartCareScenario: (scenario: SmartCareScenario) => void;
  onCompleteSmartCareOnboarding: () => void;
  onCompleteOnboarding: (routeTo?: P0RouteId) => void;
  onToggleWeather: () => void;
  onReviewUmbrella: () => void;
  onToggleSmartCare: () => void;
  onSetWeatherProviderMode: (mode: WeatherProviderMode) => void;
  onSetWeatherLocationMode: (mode: WeatherLocationMode) => void;
  onRequestCurrentLocation: () => Promise<void>;
  onRequestNotificationPermission: () => Promise<boolean>;
  onSelectWeatherLocation: (place: PlaceSearchResult) => void;
  onSaveDestination: (returnTo?: P0RouteId) => void;
  onReturnFromDestinationAdd: () => void;
  onToggleDestinationCare: () => void;
  onToggleSavedDestinationCare: (placeId: string) => void;
  onSetDestinationLabel: (label: DestinationLabel | null) => void;
  onSetDestinationTargetArrivalTime: (targetArrivalTime: string, timeBasis?: DestinationSchedulePreference["timeBasis"]) => void;
  onSetDestinationTimeBasis: (timeBasis: DestinationSchedulePreference["timeBasis"]) => void;
  onSetDestinationTransportMode: (transportMode: DestinationTransportMode) => void;
  onToggleDestinationRepeat: () => DestinationSchedulePreference;
  onToggleDestinationRepeatDay: (day: DestinationRepeatDay) => DestinationSchedulePreference;
  onRemoveSavedDestination: (placeId: string) => void;
  onRestoreRemovedDestination: () => void;
  onDismissRemovedDestination: () => void;
  onDismissDestinationLimitNotice: () => void;
  onSearchPlaces: (query: string) => void;
  onSelectDestinationPlace: (place: PlaceSearchResult) => void;
  onSelectHomeDestinationPlace: (place: PlaceSearchResult) => void;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onClearNotificationHistory: () => void;
  onToggleAlertPreferenceGroup: (group: AlertPreferenceGroup) => void;
  onToggleAlertPreference: (key: AlertPreferenceKey) => void;
  onEditDestinationAlertCondition: (placeId: string) => void;
  onEditNotificationCondition: (id: string, route: P0RouteId) => void;
  onOpenNotificationDeepLink: (id: string, route: P0RouteId, title?: string) => void;
  onSendTestNotification: (route?: P0RouteId) => void;
  onRefreshWeather: () => void;
  onRequireAccount: (reason: GateReason, returnTo: AccountGateReturnRouteId) => void;
  onDismissAccountGateResult: () => void;
  onRequestPermissionGate: (reason: PermissionGateReason, returnTo: PermissionReturnRouteId, alertFocus?: AlertSettingsFocus) => void;
  onSignOutAccount: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
};
