import '../core/api_client.dart';

/// Admin-only API calls.
/// All require ADMIN or SUPER_ADMIN JWT in Authorization header.
class AdminService {
  // ── Users ──────────────────────────────────────────────────────────────────

  /// GET /api/v1/users?role=&status=&search=&page=&limit=
  static Future<Map<String, dynamic>> listUsers({
    String? role,
    String? status,
    String? search,
    int page = 1,
    int limit = 20,
  }) {
    final q = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (role != null && role.isNotEmpty) 'role': role,
      if (status != null && status.isNotEmpty) 'status': status,
      if (search != null && search.isNotEmpty) 'search': search,
    };
    return ApiClient.get('/users', query: q);
  }

  /// GET /api/v1/users/:id
  static Future<Map<String, dynamic>> getUserById(String id) =>
      ApiClient.get('/users/$id');

  /// PATCH /api/v1/users/:id/status — body: { status, reason? }
  static Future<Map<String, dynamic>> updateUserStatus(String id, String status,
          {String? reason}) =>
      ApiClient.patch('/users/$id/status', body: {
        'status': status,
        if (reason != null && reason.isNotEmpty) 'reason': reason,
      });

  // ── Logistics Providers ────────────────────────────────────────────────────

  /// GET /api/v1/logistics-providers?page=&limit= (admin sees all statuses)
  static Future<Map<String, dynamic>> listProviders({
    String? verificationStatus,
    int page = 1,
    int limit = 20,
  }) {
    final q = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (verificationStatus != null && verificationStatus.isNotEmpty)
        'verificationStatus': verificationStatus,
    };
    return ApiClient.get('/logistics-providers', query: q);
  }

  /// GET /api/v1/admin/logistics-providers/pending
  static Future<Map<String, dynamic>> getPendingProviders(
          {int page = 1, int limit = 20}) =>
      ApiClient.get('/admin/logistics-providers/pending',
          query: {'page': '$page', 'limit': '$limit'});

  /// GET /api/v1/logistics-providers/:id
  static Future<Map<String, dynamic>> getProviderById(String id) =>
      ApiClient.get('/logistics-providers/$id');

  /// PATCH /api/v1/admin/logistics-providers/:id/approve
  static Future<Map<String, dynamic>> approveProvider(String id) =>
      ApiClient.patch('/admin/logistics-providers/$id/approve');

  /// PATCH /api/v1/admin/logistics-providers/:id/reject — body: { reason? }
  static Future<Map<String, dynamic>> rejectProvider(String id,
          {String? reason}) =>
      ApiClient.patch('/admin/logistics-providers/$id/reject', body: {
        if (reason != null && reason.isNotEmpty) 'reason': reason,
      });

  /// PATCH /api/v1/admin/logistics-providers/:id/suspend
  static Future<Map<String, dynamic>> suspendProvider(String id,
          {String? reason}) =>
      ApiClient.patch('/admin/logistics-providers/$id/suspend', body: {
        if (reason != null && reason.isNotEmpty) 'reason': reason,
      });

  // ── Drivers ────────────────────────────────────────────────────────────────

  /// GET /api/v1/drivers?page=&limit=&availability=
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

  // ── Vehicles ───────────────────────────────────────────────────────────────

  /// GET /api/v1/vehicles?page=&limit=&status=&vehicleType=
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

  // ── Transport Requests ─────────────────────────────────────────────────────

  /// GET /api/v1/transport-requests?page=&limit=&status=
  static Future<Map<String, dynamic>> listTransportRequests({
    String? status,
    int page = 1,
    int limit = 20,
  }) {
    final q = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (status != null && status.isNotEmpty) 'status': status,
    };
    return ApiClient.get('/transport-requests', query: q);
  }

  // ── Bookings ───────────────────────────────────────────────────────────────

  /// GET /api/v1/bookings?page=&limit=&status=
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

  // ── Trips ──────────────────────────────────────────────────────────────────

  /// GET /api/v1/trips?page=&limit=&status=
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

  // ── Crops ──────────────────────────────────────────────────────────────────

  /// GET /api/v1/crops?page=&limit=
  static Future<Map<String, dynamic>> listCrops(
          {int page = 1, int limit = 50}) =>
      ApiClient.get('/crops', query: {'page': '$page', 'limit': '$limit'});

  /// PATCH /api/v1/crops/:id
  static Future<Map<String, dynamic>> updateCrop(
          String id, Map<String, dynamic> body) =>
      ApiClient.patch('/crops/$id', body: body);

  // ── Audit Logs ─────────────────────────────────────────────────────────────

  /// GET /api/v1/admin/audit-logs?page=&limit=&actorRole=&eventType=
  static Future<Map<String, dynamic>> getAuditLogs({
    String? actorRole,
    String? eventType,
    int page = 1,
    int limit = 30,
  }) {
    final q = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (actorRole != null && actorRole.isNotEmpty) 'actorRole': actorRole,
      if (eventType != null && eventType.isNotEmpty) 'eventType': eventType,
    };
    return ApiClient.get('/admin/audit-logs', query: q);
  }

  /// GET /api/v1/admin/analytics/summary?from=&to=
  static Future<Map<String, dynamic>> getAnalyticsSummary({
    String? from,
    String? to,
  }) {
    final q = <String, String>{
      if (from != null && from.isNotEmpty) 'from': from,
      if (to != null && to.isNotEmpty) 'to': to,
    };
    return ApiClient.get('/admin/analytics/summary', query: q);
  }

  // ── Helper: extract paginated list ────────────────────────────────────────

  static List<Map<String, dynamic>> extractList(Map<String, dynamic> res) {
    if (res['ok'] != true) return [];
    final data = res['data'] as Map<String, dynamic>?;
    final raw = data?['data'] ??
        data?['logs'] ??
        data?['drivers'] ??
        data?['vehicles'] ??
        data?['providers'] ??
        [];
    return (raw as List).cast<Map<String, dynamic>>();
  }

  static int extractTotal(Map<String, dynamic> res) {
    if (res['ok'] != true) return 0;
    final data = res['data'] as Map<String, dynamic>?;
    return (data?['pagination']?['totalRecords'] ?? data?['total'] ?? 0) as int;
  }
}
