import 'package:geolocator/geolocator.dart';

/// Provides GPS position access for the Driver app.
///
/// Responsibilities:
///   - Check whether the device's location service is enabled.
///   - Request / verify location permission.
///   - Return a single current position on demand.
///   - Provide a continuous position stream (used while a trip is IN_PROGRESS).
///   - Stop the stream cleanly when tracking is no longer needed.
///
/// Only one stream is allowed at a time. Calling [startStream] while a
/// stream is already active returns the same stream reference.
///
/// This class contains no Flutter widgets — it is pure Dart and can be used
/// from any service or screen.
class LocationService {
  // ── Settings ───────────────────────────────────────────────────────────────

  /// Minimum distance (metres) the device must move before a new position
  /// event is emitted. Keeps network chatter at a reasonable level for a
  /// moving vehicle while still providing useful resolution.
  static const int _distanceFilterMetres = 15;

  static const LocationSettings _locationSettings = LocationSettings(
    accuracy: LocationAccuracy.high,
    distanceFilter: _distanceFilterMetres,
  );

  // ── State ──────────────────────────────────────────────────────────────────

  Stream<Position>? _stream;
  bool _tracking = false;

  bool get isTracking => _tracking;

  // ── Permission helpers ─────────────────────────────────────────────────────

  /// Returns `true` when the app has at least `whileInUse` location permission
  /// and the device location service is switched on.
  ///
  /// If permission is [LocationPermission.denied] it requests it once.
  /// Does NOT loop — callers decide what to do after a denial.
  Future<LocationPermissionResult> ensurePermission() async {
    // 1. Check whether location services are turned on at the device level.
    final bool serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      return LocationPermissionResult.serviceDisabled;
    }

    // 2. Check existing permission status.
    LocationPermission permission = await Geolocator.checkPermission();

    if (permission == LocationPermission.denied) {
      // Ask once.
      permission = await Geolocator.requestPermission();
    }

    if (permission == LocationPermission.denied) {
      return LocationPermissionResult.denied;
    }

    if (permission == LocationPermission.deniedForever) {
      return LocationPermissionResult.deniedForever;
    }

    // whileInUse or always — both are sufficient for foreground tracking.
    return LocationPermissionResult.granted;
  }

  // ── Single position ────────────────────────────────────────────────────────

  /// Returns the current device position, or `null` if an error occurs.
  Future<Position?> getCurrentPosition() async {
    try {
      return await Geolocator.getCurrentPosition(
        locationSettings: _locationSettings,
      );
    } catch (_) {
      return null;
    }
  }

  // ── Continuous stream ──────────────────────────────────────────────────────

  /// Returns a broadcast stream of position updates filtered by distance.
  /// Only one stream is created — subsequent calls return the same stream.
  Stream<Position> startStream() {
    _tracking = true;
    _stream ??= Geolocator.getPositionStream(
      locationSettings: _locationSettings,
    ).asBroadcastStream();
    return _stream!;
  }

  /// Stops position updates and clears the stream reference.
  /// Safe to call even when no stream is active.
  Future<void> stopTracking() async {
    _tracking = false;
    _stream = null;
  }
}

// ── Permission result enum ─────────────────────────────────────────────────────

enum LocationPermissionResult {
  granted,
  denied,
  deniedForever,
  serviceDisabled,
}
