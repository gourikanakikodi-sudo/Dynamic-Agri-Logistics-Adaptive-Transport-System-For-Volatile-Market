import '../core/api_client.dart';

class TransportRequestService {
  /// GET /api/v1/transport-requests (farmer sees only their own)
  static Future<Map<String, dynamic>> getMyRequests(
      {String? status, int page = 1}) async {
    final q = <String, String>{'page': '$page', 'limit': '20'};
    if (status != null) q['status'] = status;
    return ApiClient.get('/transport-requests', query: q);
  }

  /// GET /api/v1/transport-requests/:id
  static Future<Map<String, dynamic>> getRequestById(String id) =>
      ApiClient.get('/transport-requests/$id');

  /// POST /api/v1/transport-requests
  static Future<Map<String, dynamic>> createRequest(
          Map<String, dynamic> body) =>
      ApiClient.post('/transport-requests', body: body);

  /// POST /api/v1/transport-requests/:id/submit
  static Future<Map<String, dynamic>> submitRequest(String id) =>
      ApiClient.post('/transport-requests/$id/submit');

  /// POST /api/v1/transport-requests/:id/cancel
  static Future<Map<String, dynamic>> cancelRequest(String id,
          {String? reason}) =>
      ApiClient.post('/transport-requests/$id/cancel',
          body: {if (reason != null) 'reason': reason});
}
