import '../core/api_client.dart';
import '../models/trip.dart';

class TripService {
  /// POST /api/v1/trips/from-booking/:bookingId  (LOGISTICS_PROVIDER only)
  /// Body: { driverId? }
  static Future<Map<String, dynamic>> createTrip(String bookingId,
          {String? driverId}) =>
      ApiClient.post('/trips/from-booking/$bookingId', body: {
        if (driverId != null && driverId.isNotEmpty) 'driverId': driverId
      });

  /// GET /api/v1/trips?status=&page=&limit=
  static Future<Map<String, dynamic>> listTrips({
    String? status,
    int page = 1,
    int limit = 20,
  }) {
    final q = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (status != null && status.isNotEmpty) 'status': status,
    };
    return ApiClient.get('/trips', query: q);
  }

  /// GET /api/v1/trips/:id
  static Future<Map<String, dynamic>> getTripById(String id) =>
      ApiClient.get('/trips/$id');

  /// PATCH /api/v1/trips/:id/status — body: { status, notes? }
  static Future<Map<String, dynamic>> updateTripStatus(String id, String status,
          {String? notes}) =>
      ApiClient.patch('/trips/$id/status', body: {
        'status': status,
        if (notes != null && notes.isNotEmpty) 'notes': notes,
      });

  /// POST /api/v1/trips/:id/confirm-delivery — body: { notes?, proofUrl? }
  static Future<Map<String, dynamic>> confirmDelivery(String tripId,
          {String? notes, String? proofUrl}) =>
      ApiClient.post('/trips/$tripId/confirm-delivery', body: {
        if (notes != null && notes.isNotEmpty) 'notes': notes,
        if (proofUrl != null && proofUrl.isNotEmpty) 'proofUrl': proofUrl,
      });

  /// Helper — parse list from API response
  static List<Trip> parseList(Map<String, dynamic> res) {
    if (!res['ok']) return [];
    final data = res['data'] as Map<String, dynamic>?;
    final raw = (data?['data'] ?? data?['trips'] ?? []) as List;
    return raw.map((e) => Trip.fromJson(e as Map<String, dynamic>)).toList();
  }

  /// Helper — parse single trip
  static Trip? parseSingle(Map<String, dynamic> res) {
    if (!res['ok']) return null;
    final data = res['data'] as Map<String, dynamic>?;
    final t = data?['trip'] ?? data;
    if (t == null) return null;
    return Trip.fromJson(t as Map<String, dynamic>);
  }
}
