import '../core/api_client.dart';
import '../models/invoice.dart';

class InvoiceService {
  // ── Create ──────────────────────────────────────────────────────────────────

  /// POST /api/v1/invoices
  /// LOGISTICS_PROVIDER only. Trip must be DELIVERED.
  /// Body: { tripId, lineItems:[{description,quantity,unitPrice}], taxRate?, dueDate?, notes? }
  static Future<Map<String, dynamic>> createInvoice({
    required String tripId,
    required List<Map<String, dynamic>> lineItems,
    double? taxRate,
    String? dueDate,
    String? notes,
  }) =>
      ApiClient.post('/invoices', body: {
        'tripId': tripId,
        'lineItems': lineItems,
        if (taxRate != null) 'taxRate': taxRate,
        if (dueDate != null && dueDate.isNotEmpty) 'dueDate': dueDate,
        if (notes != null && notes.isNotEmpty) 'notes': notes,
      });

  // ── Read ────────────────────────────────────────────────────────────────────

  /// GET /api/v1/invoices/:id
  static Future<Map<String, dynamic>> getInvoiceById(String id) =>
      ApiClient.get('/invoices/$id');

  /// GET /api/v1/invoices?tripId=&status=&page=&limit=
  static Future<Map<String, dynamic>> listInvoices({
    String? tripId,
    String? status,
    int page = 1,
    int limit = 20,
  }) {
    final q = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (tripId != null && tripId.isNotEmpty) 'tripId': tripId,
      if (status != null && status.isNotEmpty) 'status': status,
    };
    return ApiClient.get('/invoices', query: q);
  }

  /// GET invoice for a specific trip (convenience — returns first match or null)
  static Future<Invoice?> getInvoiceForTrip(String tripId) async {
    final res = await listInvoices(tripId: tripId, limit: 1);
    if (res['ok'] != true) return null;
    final data = res['data'] as Map<String, dynamic>?;
    final list = (data?['data'] as List<dynamic>?) ?? [];
    if (list.isEmpty) return null;
    return Invoice.fromJson(list.first as Map<String, dynamic>);
  }

  // ── Status transition ───────────────────────────────────────────────────────

  /// PATCH /api/v1/invoices/:id/status
  /// Farmer: PAID or DISPUTED.  Provider: ISSUED, OVERDUE, CANCELLED.
  static Future<Map<String, dynamic>> updateStatus(
    String id,
    String status, {
    String? disputeReason,
    String? paidAt,
  }) =>
      ApiClient.patch('/invoices/$id/status', body: {
        'status': status,
        if (disputeReason != null && disputeReason.isNotEmpty)
          'disputeReason': disputeReason,
        if (paidAt != null && paidAt.isNotEmpty) 'paidAt': paidAt,
      });

  // ── Proof of Delivery ───────────────────────────────────────────────────────

  /// POST /api/v1/invoices/:id/pod
  /// LOGISTICS_PROVIDER only. Upload proof of delivery URL.
  static Future<Map<String, dynamic>> uploadPod(String id, String podUrl) =>
      ApiClient.post('/invoices/$id/pod', body: {'podUrl': podUrl});

  // ── Helpers ─────────────────────────────────────────────────────────────────

  static Invoice? parseSingle(Map<String, dynamic> res) {
    if (res['ok'] != true) return null;
    final data = res['data'] as Map<String, dynamic>?;
    final raw = data?['invoice'] ?? data;
    if (raw == null) return null;
    return Invoice.fromJson(raw as Map<String, dynamic>);
  }

  static List<Invoice> parseList(Map<String, dynamic> res) {
    if (res['ok'] != true) return [];
    final data = res['data'] as Map<String, dynamic>?;
    final list = (data?['data'] as List<dynamic>?) ?? [];
    return list
        .map((e) => Invoice.fromJson(e as Map<String, dynamic>))
        .toList();
  }
}
