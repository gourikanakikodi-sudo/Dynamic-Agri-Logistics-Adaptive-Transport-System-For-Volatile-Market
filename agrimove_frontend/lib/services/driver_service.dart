import '../core/api_client.dart';
import '../models/driver.dart';

class DriverService {
  /// GET /api/v1/drivers/me  (DRIVER only — own profile)
  static Future<Map<String, dynamic>> getMyProfile() =>
      ApiClient.get('/drivers/me');

  /// GET /api/v1/drivers?availability=&page=&limit=
  static Future<Map<String, dynamic>> listDrivers({
    String? availability,
    int page = 1,
    int limit = 20,
  }) {
    final q = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (availability != null && availability.isNotEmpty)
        'availability': availability,
    };
    return ApiClient.get('/drivers', query: q);
  }

  /// GET /api/v1/drivers/available
  static Future<Map<String, dynamic>> getAvailableDrivers() =>
      ApiClient.get('/drivers/available');

  /// GET /api/v1/drivers/:id
  static Future<Map<String, dynamic>> getDriverById(String id) =>
      ApiClient.get('/drivers/$id');

  /// POST /api/v1/drivers — body: { userId, licenseNumber, licenseType, licenseExpiry, employeeId? }
  static Future<Map<String, dynamic>> createDriver({
    required String userId,
    required String licenseNumber,
    required String licenseType,
    required String licenseExpiry, // ISO date string
    String? employeeId,
  }) =>
      ApiClient.post('/drivers', body: {
        'userId': userId,
        'licenseNumber': licenseNumber,
        'licenseType': licenseType,
        'licenseExpiry': licenseExpiry,
        if (employeeId != null && employeeId.isNotEmpty)
          'employeeId': employeeId,
      });

  /// PATCH /api/v1/drivers/:id
  static Future<Map<String, dynamic>> updateDriver(
    String id, {
    String? licenseNumber,
    String? licenseType,
    String? licenseExpiry,
    String? employeeId,
  }) =>
      ApiClient.patch('/drivers/$id', body: {
        if (licenseNumber != null) 'licenseNumber': licenseNumber,
        if (licenseType != null) 'licenseType': licenseType,
        if (licenseExpiry != null) 'licenseExpiry': licenseExpiry,
        if (employeeId != null) 'employeeId': employeeId,
      });

  /// PATCH /api/v1/drivers/:id/availability
  static Future<Map<String, dynamic>> updateAvailability(
          String id, String availability) =>
      ApiClient.patch('/drivers/$id/availability',
          body: {'availability': availability});

  /// PATCH /api/v1/drivers/:id/location
  ///
  /// Body: { longitude, latitude }
  /// Note: GeoJSON / backend spec requires longitude BEFORE latitude.
  /// Only the authenticated DRIVER can call this for their own profile.
  static Future<Map<String, dynamic>> updateLocation(
    String driverId,
    double latitude,
    double longitude,
  ) =>
      ApiClient.patch('/drivers/$driverId/location', body: {
        'latitude': latitude,
        'longitude': longitude,
      });

  /// Helper — parse list from API response
  static List<Driver> parseList(Map<String, dynamic> res) {
    if (!res['ok']) return [];
    final data = res['data'] as Map<String, dynamic>?;
    final raw = (data?['data'] ?? data?['drivers'] ?? []) as List;
    return raw.map((e) => Driver.fromJson(e as Map<String, dynamic>)).toList();
  }

  /// Helper — parse single
  static Driver? parseSingle(Map<String, dynamic> res) {
    if (!res['ok']) return null;
    final data = res['data'] as Map<String, dynamic>?;
    final d = data?['driver'] ?? data;
    if (d == null) return null;
    return Driver.fromJson(d as Map<String, dynamic>);
  }
}
