import '../core/api_client.dart';
import '../models/logistics_provider.dart';

class LogisticsService {
  /// GET /api/v1/logistics-providers/me
  static Future<Map<String, dynamic>> getMyProvider() =>
      ApiClient.get('/logistics-providers/me');

  /// Helper — parse provider from API response
  static LogisticsProvider? parseProvider(Map<String, dynamic> res) {
    if (!res['ok']) return null;
    final data = res['data'] as Map<String, dynamic>?;
    final p = data?['provider'] ?? data;
    if (p == null) return null;
    return LogisticsProvider.fromJson(p as Map<String, dynamic>);
  }

  /// GET /api/v1/transport-requests?status=OPEN&page=1&limit=20
  /// Logistics provider can view OPEN/MATCHED requests to assess which ones
  /// their vehicles might serve (the backend returns all visible requests).
  static Future<Map<String, dynamic>> getOpenRequests({
    int page = 1,
    int limit = 20,
  }) =>
      ApiClient.get('/transport-requests', query: {
        'status': 'OPEN',
        'page': '$page',
        'limit': '$limit',
      });

  /// GET /api/v1/transport-requests?status=MATCHED
  static Future<Map<String, dynamic>> getMatchedRequests({
    int page = 1,
    int limit = 20,
  }) =>
      ApiClient.get('/transport-requests', query: {
        'status': 'MATCHED',
        'page': '$page',
        'limit': '$limit',
      });
}
