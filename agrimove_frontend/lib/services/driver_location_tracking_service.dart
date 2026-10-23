import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'driver_service.dart';
import 'location_service.dart';

/// Connects the GPS sensor to the AgriMove backend during an active delivery.
///
/// Usage:
///   final tracker = DriverLocationTrackingService();
///   final ok = await tracker.startTracking(driverId: '...', tripId: '...');
///   // ... trip finishes ...
///   await tracker.stopTracking();
///   tracker.dispose();
///
/// Design decisions:
///   - Only ONE stream subscription at a time (guard in startTracking).
///   - HTTP requests are fire-and-forget — a failed position update does NOT
///     cancel tracking or surface an error to the UI.
///   - An ongoing request is awaited before the next one is sent, preventing
///     a pile-up of concurrent PATCH calls when GPS emits quickly.
///   - The service is safe to `dispose()` at any point.
class DriverLocationTrackingService {
  final LocationService _location = LocationService();

  StreamSubscription<Position>? _subscription;
  bool _active = false;
  bool _requestBusy = false;

  /// The driverId and tripId are set when tracking starts and cleared on stop.
  String? _driverId;
  // ignore: unused_field  — stored for future socket broadcast integration
  String? _tripId;

  bool get isTracking => _active;

  // ── Public API ──────────────────────────────────────────────────────────────

  /// Starts GPS tracking for [driverId] on trip [tripId].
  ///
  /// Returns a [TrackingStartResult] describing the outcome:
  ///   - [TrackingStartResult.started]             — tracking is now active.
  ///   - [TrackingStartResult.alreadyActive]        — tracking was already running.
  ///   - [TrackingStartResult.permissionDenied]     — user denied once; can ask again.
  ///   - [TrackingStartResult.permissionPermanentlyDenied] — must open settings.
  ///   - [TrackingStartResult.serviceDisabled]      — device GPS is off.
  Future<TrackingStartResult> startTracking({
    required String driverId,
    required String tripId,
  }) async {
    if (_active) return TrackingStartResult.alreadyActive;

    // ── Permission ────────────────────────────────────────────────────────────
    final permResult = await _location.ensurePermission();
    switch (permResult) {
      case LocationPermissionResult.denied:
        return TrackingStartResult.permissionDenied;
      case LocationPermissionResult.deniedForever:
        return TrackingStartResult.permissionPermanentlyDenied;
      case LocationPermissionResult.serviceDisabled:
        return TrackingStartResult.serviceDisabled;
      case LocationPermissionResult.granted:
        break;
    }

    _driverId = driverId;
    _tripId = tripId;
    _active = true;

    // ── Subscribe to position stream ──────────────────────────────────────────
    final stream = _location.startStream();
    _subscription = stream.listen(
      _onPosition,
      onError: _onError,
      cancelOnError: false,
    );

    debugPrint('[GPS] Tracking started — driver=$driverId trip=$tripId');
    return TrackingStartResult.started;
  }

  /// Stops GPS tracking and cleans up resources.
  Future<void> stopTracking() async {
    if (!_active) return;
    _active = false;
    await _subscription?.cancel();
    _subscription = null;
    await _location.stopTracking();
    _driverId = null;
    _tripId = null;
    debugPrint('[GPS] Tracking stopped.');
  }

  /// Releases all resources. Call this when the widget/screen that owns this
  /// service is disposed.
  Future<void> dispose() async {
    await stopTracking();
  }

  // ── Internals ───────────────────────────────────────────────────────────────

  Future<void> _onPosition(Position pos) async {
    if (!_active || _driverId == null) return;

    // Prevent concurrent HTTP requests — wait for the previous one to finish.
    if (_requestBusy) return;
    _requestBusy = true;

    try {
      await DriverService.updateLocation(
        _driverId!,
        pos.latitude,
        pos.longitude,
      );
    } catch (_) {
      // Never let a failed location update crash or stop the tracker.
    } finally {
      _requestBusy = false;
    }
  }

  void _onError(Object err) {
    debugPrint('[GPS] Stream error (tracking continues): $err');
  }
}

// ── Result types ───────────────────────────────────────────────────────────────

enum TrackingStartResult {
  started,
  alreadyActive,
  permissionDenied,
  permissionPermanentlyDenied,
  serviceDisabled,
}
