import '../core/api_client.dart';
import '../models/booking.dart';

class BookingService {
  /// POST /api/v1/bookings — body: { requestId, vehicleId, matchingMode? }
  static Future<Map<String, dynamic>> createBooking({
    required String requestId,
    required String vehicleId,
    String matchingMode = 'MULTIFACTOR',
  }) =>
      ApiClient.post('/bookings', body: {
        'requestId': requestId,
        'vehicleId': vehicleId,
        'matchingMode': matchingMode,
      });

  /// GET /api/v1/bookings?status=&page=&limit=
  static Future<Map<String, dynamic>> listBookings({
    String? status,
    int page = 1,
    int limit = 20,
  }) {
    final q = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (status != null && status.isNotEmpty) 'status': status,
    };
    return ApiClient.get('/bookings', query: q);
  }

  /// GET /api/v1/bookings/:id
  static Future<Map<String, dynamic>> getBookingById(String id) =>
      ApiClient.get('/bookings/$id');

  /// POST /api/v1/bookings/:id/confirm  (LOGISTICS_PROVIDER only)
  static Future<Map<String, dynamic>> confirmBooking(String id) =>
      ApiClient.post('/bookings/$id/confirm');

  /// POST /api/v1/bookings/:id/reject  (LOGISTICS_PROVIDER only) — body: { reason? }
  static Future<Map<String, dynamic>> rejectBooking(String id,
          {String? reason}) =>
      ApiClient.post('/bookings/$id/reject',
          body: {if (reason != null && reason.isNotEmpty) 'reason': reason});

  /// POST /api/v1/bookings/:id/cancel — body: { reason? }
  static Future<Map<String, dynamic>> cancelBooking(String id,
          {String? reason}) =>
      ApiClient.post('/bookings/$id/cancel',
          body: {if (reason != null) 'reason': reason});

  /// Helper — parse list from API response
  static List<Booking> parseList(Map<String, dynamic> res) {
    if (!res['ok']) return [];
    final data = res['data'] as Map<String, dynamic>?;
    final raw = (data?['data'] ?? data?['bookings'] ?? []) as List;
    return raw.map((e) => Booking.fromJson(e as Map<String, dynamic>)).toList();
  }

  /// Helper — parse single booking
  static Booking? parseSingle(Map<String, dynamic> res) {
    if (!res['ok']) return null;
    final data = res['data'] as Map<String, dynamic>?;
    final b = data?['booking'] ?? data;
    if (b == null) return null;
    return Booking.fromJson(b as Map<String, dynamic>);
  }
}
