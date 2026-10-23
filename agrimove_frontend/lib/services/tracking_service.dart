import '../core/api_client.dart';

// ── Tracking data models ───────────────────────────────────────────────────────

/// Driver's current GPS position from Driver.currentLocation (GeoJSON Point).
/// Backend shape: { type:'Point', coordinates:[longitude, latitude], updatedAt }
/// Note: GeoJSON convention is [longitude, latitude] — coordinates[0]=lng, [1]=lat.
class DriverLocation {
  final double latitude;
  final double longitude;
  final DateTime? updatedAt;

  const DriverLocation({
    required this.latitude,
    required this.longitude,
    this.updatedAt,
  });

  factory DriverLocation.fromJson(Map<String, dynamic> j) {
    // GeoJSON: coordinates = [longitude, latitude]
    final coords = (j['coordinates'] as List<dynamic>?);
    final lng = (coords != null && coords.length >= 2)
        ? (coords[0] as num).toDouble()
        : 0.0;
    final lat = (coords != null && coords.length >= 2)
        ? (coords[1] as num).toDouble()
        : 0.0;
    return DriverLocation(
      latitude: lat,
      longitude: lng,
      updatedAt: DateTime.tryParse(j['updatedAt']?.toString() ?? ''),
    );
  }

  /// Latitude formatted to 6 decimal places for display.
  String get latStr => latitude.toStringAsFixed(6);

  /// Longitude formatted to 6 decimal places for display.
  String get lngStr => longitude.toStringAsFixed(6);
}

/// A single tracking event recorded by the driver/provider.
/// Backend eventType values: EN_ROUTE | PICKED_UP | IN_TRANSIT | NEAR_DEST | DELIVERED | EXCEPTION
class TrackingEvent {
  final String id;
  final String eventType;
  final String? address; // from location.address (optional)
  final double? latitude; // from location.latitude
  final double? longitude; // from location.longitude
  final String notes;
  final DateTime occurredAt;
  final DateTime createdAt;
  final String? recordedByName; // recordedBy.fullName

  const TrackingEvent({
    required this.id,
    required this.eventType,
    this.address,
    this.latitude,
    this.longitude,
    this.notes = '',
    required this.occurredAt,
    required this.createdAt,
    this.recordedByName,
  });

  factory TrackingEvent.fromJson(Map<String, dynamic> j) {
    final loc = j['location'] as Map<String, dynamic>?;
    final recorder = j['recordedBy'] as Map<String, dynamic>?;
    return TrackingEvent(
      id: j['_id']?.toString() ?? '',
      eventType: j['eventType']?.toString() ?? '',
      address: loc?['address']?.toString(),
      latitude: (loc?['latitude'] as num?)?.toDouble(),
      longitude: (loc?['longitude'] as num?)?.toDouble(),
      notes: j['notes']?.toString() ?? '',
      occurredAt: DateTime.tryParse(j['occurredAt']?.toString() ?? '') ??
          DateTime.now(),
      createdAt:
          DateTime.tryParse(j['createdAt']?.toString() ?? '') ?? DateTime.now(),
      recordedByName: recorder?['fullName']?.toString(),
    );
  }

  /// Human-readable label for this event type.
  String get label => switch (eventType) {
        'EN_ROUTE' => 'En Route to Pickup',
        'PICKED_UP' => 'Cargo Picked Up',
        'IN_TRANSIT' => 'In Transit',
        'NEAR_DEST' => 'Near Destination',
        'DELIVERED' => 'Delivered',
        'EXCEPTION' => 'Exception / Delay',
        _ => eventType.replaceAll('_', ' '),
      };

  bool get isException => eventType == 'EXCEPTION';
}

/// Combined result from GET /tracking/trip/:tripId/latest
class LatestTracking {
  final TrackingEvent? latestEvent;
  final DriverLocation? driverLocation;

  const LatestTracking({this.latestEvent, this.driverLocation});

  bool get hasLocation => driverLocation != null;
  bool get hasEvent => latestEvent != null;
  bool get isEmpty => !hasLocation && !hasEvent;
}

// ── Service ────────────────────────────────────────────────────────────────────

class TrackingService {
  // ── Latest tracking snapshot ───────────────────────────────────────────────

  /// GET /api/v1/tracking/trip/:tripId/latest
  ///
  /// Returns the most-recent TrackingEvent and the driver's current GPS
  /// position (from Driver.currentLocation). Either field may be null if
  /// no events have been recorded or the driver has not yet sent GPS.
  ///
  /// Auth: any stakeholder of the trip (farmer, provider, driver, admin).
  static Future<Map<String, dynamic>> getLatest(String tripId) =>
      ApiClient.get('/tracking/trip/$tripId/latest');

  /// Convenience wrapper — parses [getLatest] response into [LatestTracking].
  /// Returns null only on a network/API failure (not on empty tracking).
  static Future<LatestTracking?> fetchLatest(String tripId) async {
    final res = await getLatest(tripId);
    if (res['ok'] != true) return null;

    final data = res['data'] as Map<String, dynamic>?;
    if (data == null) return const LatestTracking();

    final eventRaw = data['latestEvent'] as Map<String, dynamic>?;
    final locationRaw = data['driverLocation'] as Map<String, dynamic>?;

    return LatestTracking(
      latestEvent: eventRaw != null ? TrackingEvent.fromJson(eventRaw) : null,
      driverLocation:
          locationRaw != null ? DriverLocation.fromJson(locationRaw) : null,
    );
  }

  // ── Full event history ─────────────────────────────────────────────────────

  /// GET /api/v1/tracking/trip/:tripId
  ///
  /// Returns a chronological list of all tracking events for the trip.
  /// Paginated — defaults to page 1, 50 per page (enough for one trip).
  static Future<Map<String, dynamic>> getForTrip(
    String tripId, {
    int page = 1,
    int limit = 50,
  }) =>
      ApiClient.get('/tracking/trip/$tripId', query: {
        'page': '$page',
        'limit': '$limit',
      });

  /// Convenience wrapper — parses [getForTrip] into a [List<TrackingEvent>].
  static Future<List<TrackingEvent>> fetchHistory(String tripId) async {
    final res = await getForTrip(tripId);
    if (res['ok'] != true) return [];
    final data = res['data'] as Map<String, dynamic>?;
    final list = (data?['data'] as List<dynamic>?) ?? [];
    return list
        .map((e) => TrackingEvent.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  // ── Record tracking event ──────────────────────────────────────────────────

  /// POST /api/v1/tracking
  ///
  /// Records a new tracking event (e.g. EN_ROUTE, PICKED_UP, IN_TRANSIT, NEAR_DEST, EXCEPTION).
  /// Auth: assigned Driver, Logistics Provider, or Admin.
  static Future<Map<String, dynamic>> createEvent({
    required String tripId,
    required String eventType,
    double? latitude,
    double? longitude,
    String? address,
    String? notes,
  }) =>
      ApiClient.post(
        '/tracking',
        body: {
          'tripId': tripId,
          'eventType': eventType,
          if (latitude != null && longitude != null)
            'location': {
              'latitude': latitude,
              'longitude': longitude,
              if (address != null && address.isNotEmpty) 'address': address,
            },
          if (notes != null && notes.isNotEmpty) 'notes': notes,
        },
      );
}
