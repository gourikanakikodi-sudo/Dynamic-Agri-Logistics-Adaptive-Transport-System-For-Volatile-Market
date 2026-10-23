import '../core/api_client.dart';
import '../models/quotation.dart';

/// Covers all quotation endpoints.
/// Role-scoping is enforced server-side — the client just calls the right verb.
class QuotationService {
  // ── Create ──────────────────────────────────────────────────────────────────

  /// POST /api/v1/quotations
  /// LOGISTICS_PROVIDER only.  Request must be OPEN or MATCHED.
  /// One PENDING quotation per provider per request is allowed.
  static Future<Map<String, dynamic>> createQuotation({
    required String transportRequestId,
    required double proposedPrice,
    String? estimatedPickupDate, // ISO-8601 string
    String? estimatedDeliveryDate, // ISO-8601 string
    String? notes,
  }) =>
      ApiClient.post('/quotations', body: {
        'transportRequestId': transportRequestId,
        'proposedPrice': proposedPrice,
        if (estimatedPickupDate != null && estimatedPickupDate.isNotEmpty)
          'estimatedPickupDate': estimatedPickupDate,
        if (estimatedDeliveryDate != null && estimatedDeliveryDate.isNotEmpty)
          'estimatedDeliveryDate': estimatedDeliveryDate,
        if (notes != null && notes.isNotEmpty) 'notes': notes,
      });

  // ── Read ────────────────────────────────────────────────────────────────────

  /// GET /api/v1/quotations — role-scoped.
  /// Provider sees own quotations; farmer sees quotations on their requests.
  static Future<Map<String, dynamic>> listQuotations({
    String? status,
    String? transportRequestId,
    int page = 1,
    int limit = 20,
  }) {
    final q = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (status != null && status.isNotEmpty) 'status': status,
      if (transportRequestId != null && transportRequestId.isNotEmpty)
        'transportRequestId': transportRequestId,
    };
    return ApiClient.get('/quotations', query: q);
  }

  /// GET /api/v1/quotations/:id
  static Future<Map<String, dynamic>> getQuotationById(String id) =>
      ApiClient.get('/quotations/$id');

  /// GET /api/v1/transport-requests/:transportRequestId/quotations
  /// Farmer (own request) or provider.
  static Future<Map<String, dynamic>> listForRequest(
    String requestId, {
    int page = 1,
    int limit = 20,
  }) =>
      ApiClient.get(
        '/transport-requests/$requestId/quotations',
        query: {'page': '$page', 'limit': '$limit'},
      );

  /// GET /api/v1/providers/me/quotations — LOGISTICS_PROVIDER only.
  static Future<Map<String, dynamic>> listMyQuotations({
    int page = 1,
    int limit = 20,
  }) =>
      ApiClient.get('/providers/me/quotations',
          query: {'page': '$page', 'limit': '$limit'});

  // ── Update ──────────────────────────────────────────────────────────────────

  /// PATCH /api/v1/quotations/:id
  /// PROVIDER only, PENDING status only.
  /// transportRequestId is immutable — excluded here.
  static Future<Map<String, dynamic>> updateQuotation(
    String id, {
    double? proposedPrice,
    String? estimatedPickupDate,
    String? estimatedDeliveryDate,
    String? notes,
  }) =>
      ApiClient.patch('/quotations/$id', body: {
        if (proposedPrice != null) 'proposedPrice': proposedPrice,
        if (estimatedPickupDate != null && estimatedPickupDate.isNotEmpty)
          'estimatedPickupDate': estimatedPickupDate,
        if (estimatedDeliveryDate != null && estimatedDeliveryDate.isNotEmpty)
          'estimatedDeliveryDate': estimatedDeliveryDate,
        if (notes != null) 'notes': notes,
      });

  // ── Status transitions ───────────────────────────────────────────────────────

  /// PATCH /api/v1/quotations/:id/status
  /// Farmer/buyer: status = ACCEPTED | REJECTED
  /// Provider:     status = WITHDRAWN
  static Future<Map<String, dynamic>> updateStatus(
    String id,
    String status, {
    String? reason,
  }) =>
      ApiClient.patch('/quotations/$id/status', body: {
        'status': status,
        if (reason != null && reason.isNotEmpty) 'reason': reason,
      });

  // ── Delete ───────────────────────────────────────────────────────────────────

  /// DELETE /api/v1/quotations/:id
  /// PROVIDER only; PENDING or WITHDRAWN status.
  static Future<Map<String, dynamic>> deleteQuotation(String id) =>
      ApiClient.delete('/quotations/$id');

  // ── Parse helpers ────────────────────────────────────────────────────────────

  /// Unwraps a single-quotation response: { data: { quotation: {...} } }
  static Quotation? parseSingle(Map<String, dynamic> res) {
    if (res['ok'] != true) return null;
    final data = res['data'] as Map<String, dynamic>?;
    final raw = data?['quotation'] ?? data;
    if (raw == null) return null;
    return Quotation.fromJson(raw as Map<String, dynamic>);
  }

  /// Unwraps a list response: { data: { data: [...], pagination: {...} } }
  static List<Quotation> parseList(Map<String, dynamic> res) {
    if (res['ok'] != true) return [];
    final data = res['data'] as Map<String, dynamic>?;
    final list = (data?['data'] as List<dynamic>?) ?? [];
    return list
        .map((e) => Quotation.fromJson(e as Map<String, dynamic>))
        .toList();
  }
}
