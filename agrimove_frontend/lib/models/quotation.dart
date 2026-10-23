/// Quotation model — matches backend Quotation schema.
/// Populated fields: transportRequestId → TransportRequest summary,
///                   providerId        → LogisticsProvider summary.
class QuotationRequest {
  final String id;
  final String? cropName;
  final String? status; // request status (OPEN, MATCHED, etc.)
  final String? pickupDisplay;
  final String? destinationDisplay;

  const QuotationRequest({
    required this.id,
    this.cropName,
    this.status,
    this.pickupDisplay,
    this.destinationDisplay,
  });

  factory QuotationRequest.fromJson(dynamic raw) {
    if (raw == null) return const QuotationRequest(id: '');
    // May arrive as a full object (populated) or a plain String id.
    if (raw is String) return QuotationRequest(id: raw);
    final j = raw as Map<String, dynamic>;
    final pickup = j['pickupLocation'] as Map<String, dynamic>?;
    final dest = j['destination'] as Map<String, dynamic>?;
    return QuotationRequest(
      id: j['_id']?.toString() ?? '',
      cropName: j['cropName']?.toString(),
      status: j['status']?.toString(),
      pickupDisplay: _locationDisplay(pickup),
      destinationDisplay: _locationDisplay(dest),
    );
  }

  static String? _locationDisplay(Map<String, dynamic>? loc) {
    if (loc == null) return null;
    final parts = [
      loc['address']?.toString(),
      loc['city']?.toString(),
      loc['state']?.toString(),
    ].whereType<String>().where((s) => s.isNotEmpty).toList();
    return parts.isEmpty ? null : parts.join(', ');
  }
}

class QuotationProvider {
  final String id;
  final String? companyName;
  final String? contactEmail;
  final String? contactPhone;

  const QuotationProvider({
    required this.id,
    this.companyName,
    this.contactEmail,
    this.contactPhone,
  });

  factory QuotationProvider.fromJson(dynamic raw) {
    if (raw == null) return const QuotationProvider(id: '');
    if (raw is String) return QuotationProvider(id: raw);
    final j = raw as Map<String, dynamic>;
    return QuotationProvider(
      id: j['_id']?.toString() ?? '',
      companyName: j['companyName']?.toString(),
      contactEmail: j['contactEmail']?.toString(),
      contactPhone: j['contactPhone']?.toString(),
    );
  }
}

class Quotation {
  final String id;
  final QuotationRequest transportRequest;
  final QuotationProvider provider;
  final double proposedPrice;
  final DateTime? estimatedPickupDate;
  final DateTime? estimatedDeliveryDate;
  final String notes;

  /// PENDING | ACCEPTED | REJECTED | WITHDRAWN | EXPIRED
  final String status;
  final DateTime createdAt;
  final DateTime updatedAt;

  const Quotation({
    required this.id,
    required this.transportRequest,
    required this.provider,
    required this.proposedPrice,
    this.estimatedPickupDate,
    this.estimatedDeliveryDate,
    this.notes = '',
    required this.status,
    required this.createdAt,
    required this.updatedAt,
  });

  factory Quotation.fromJson(Map<String, dynamic> j) => Quotation(
        id: j['_id']?.toString() ?? '',
        transportRequest: QuotationRequest.fromJson(j['transportRequestId']),
        provider: QuotationProvider.fromJson(j['providerId']),
        proposedPrice: (j['proposedPrice'] as num?)?.toDouble() ?? 0,
        estimatedPickupDate:
            DateTime.tryParse(j['estimatedPickupDate']?.toString() ?? ''),
        estimatedDeliveryDate:
            DateTime.tryParse(j['estimatedDeliveryDate']?.toString() ?? ''),
        notes: j['notes']?.toString() ?? '',
        status: j['status']?.toString() ?? 'PENDING',
        createdAt: DateTime.tryParse(j['createdAt']?.toString() ?? '') ??
            DateTime.now(),
        updatedAt: DateTime.tryParse(j['updatedAt']?.toString() ?? '') ??
            DateTime.now(),
      );

  bool get isPending => status == 'PENDING';
  bool get isAccepted => status == 'ACCEPTED';
  bool get isRejected => status == 'REJECTED';
  bool get isWithdrawn => status == 'WITHDRAWN';
  bool get isExpired => status == 'EXPIRED';
}
