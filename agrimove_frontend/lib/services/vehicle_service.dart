import '../core/api_client.dart';
import '../models/vehicle.dart';

class VehicleService {
  /// GET /api/v1/vehicles?status=&vehicleType=&page=&limit=
  static Future<Map<String, dynamic>> listVehicles({
    String? status,
    String? vehicleType,
    int page = 1,
    int limit = 20,
  }) {
    final q = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (status != null && status.isNotEmpty) 'status': status,
      if (vehicleType != null && vehicleType.isNotEmpty)
        'vehicleType': vehicleType,
    };
    return ApiClient.get('/vehicles', query: q);
  }

  /// GET /api/v1/vehicles/:id
  static Future<Map<String, dynamic>> getVehicleById(String id) =>
      ApiClient.get('/vehicles/$id');

  /// POST /api/v1/vehicles — body: { vehicleType, make, model, year, registrationNumber, capacity: { weightTons, volumeCubicFt? } }
  static Future<Map<String, dynamic>> createVehicle({
    required String vehicleType,
    required String make,
    required String model,
    required int year,
    required String registrationNumber,
    required double weightTons,
    double? volumeCubicFt,
  }) =>
      ApiClient.post('/vehicles', body: {
        'vehicleType': vehicleType,
        'make': make,
        'model': model,
        'year': year,
        'registrationNumber': registrationNumber,
        'capacity': {
          'weightTons': weightTons,
          if (volumeCubicFt != null) 'volumeCubicFt': volumeCubicFt,
        },
      });

  /// PATCH /api/v1/vehicles/:id
  static Future<Map<String, dynamic>> updateVehicle(
    String id, {
    String? make,
    String? model,
    int? year,
    double? weightTons,
    double? volumeCubicFt,
  }) =>
      ApiClient.patch('/vehicles/$id', body: {
        if (make != null) 'make': make,
        if (model != null) 'model': model,
        if (year != null) 'year': year,
        if (weightTons != null || volumeCubicFt != null)
          'capacity': {
            if (weightTons != null) 'weightTons': weightTons,
            if (volumeCubicFt != null) 'volumeCubicFt': volumeCubicFt,
          },
      });

  /// PATCH /api/v1/vehicles/:id/status
  static Future<Map<String, dynamic>> updateVehicleStatus(
          String id, String status) =>
      ApiClient.patch('/vehicles/$id/status', body: {'status': status});

  /// POST /api/v1/vehicles/:vehicleId/assign-driver/:driverId
  static Future<Map<String, dynamic>> assignDriver(
          String vehicleId, String driverId) =>
      ApiClient.post('/vehicles/$vehicleId/assign-driver/$driverId');

  /// DELETE /api/v1/vehicles/:vehicleId/assign-driver
  static Future<Map<String, dynamic>> unassignDriver(String vehicleId) =>
      ApiClient.delete('/vehicles/$vehicleId/assign-driver');

  /// Helper — parse list from API response
  static List<Vehicle> parseList(Map<String, dynamic> res) {
    if (!res['ok']) return [];
    final data = res['data'] as Map<String, dynamic>?;
    final raw = (data?['data'] ?? data?['vehicles'] ?? []) as List;
    return raw.map((e) => Vehicle.fromJson(e as Map<String, dynamic>)).toList();
  }

  /// Helper — parse single from API response
  static Vehicle? parseSingle(Map<String, dynamic> res) {
    if (!res['ok']) return null;
    final data = res['data'] as Map<String, dynamic>?;
    final v = data?['vehicle'] ?? data;
    if (v == null) return null;
    return Vehicle.fromJson(v as Map<String, dynamic>);
  }
}
