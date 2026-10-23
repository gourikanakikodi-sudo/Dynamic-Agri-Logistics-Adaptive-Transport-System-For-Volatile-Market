/// Invoice model — mirrors invoice.model.js
class LineItem {
  final String description;
  final double quantity;
  final double unitPrice;
  final double total;

  const LineItem({
    required this.description,
    required this.quantity,
    required this.unitPrice,
    required this.total,
  });

  factory LineItem.fromJson(Map<String, dynamic> j) => LineItem(
        description: j['description']?.toString() ?? '',
        quantity: (j['quantity'] as num?)?.toDouble() ?? 0,
        unitPrice: (j['unitPrice'] as num?)?.toDouble() ?? 0,
        total: (j['total'] as num?)?.toDouble() ?? 0,
      );

  Map<String, dynamic> toJson() => {
        'description': description,
        'quantity': quantity,
        'unitPrice': unitPrice,
      };
}

class Invoice {
  final String id;
  final String invoiceNumber;
  final String? tripId;
  final String? bookingId;
  final String? requestId;

  // Populated farmer info
  final String? farmerName;
  final String? farmerEmail;

  // Populated provider info
  final String? companyName;
  final String? providerEmail;

  final List<LineItem> lineItems;
  final double subtotal;
  final double taxRate;
  final double taxAmount;
  final double totalAmount;
  final String currency;

  final String status;
  final String? issuedAt;
  final String? dueDate;
  final String? paidAt;
  final String? disputeReason;
  final String notes;
  final String? podUrl;

  final DateTime createdAt;

  const Invoice({
    required this.id,
    required this.invoiceNumber,
    this.tripId,
    this.bookingId,
    this.requestId,
    this.farmerName,
    this.farmerEmail,
    this.companyName,
    this.providerEmail,
    required this.lineItems,
    required this.subtotal,
    required this.taxRate,
    required this.taxAmount,
    required this.totalAmount,
    required this.currency,
    required this.status,
    this.issuedAt,
    this.dueDate,
    this.paidAt,
    this.disputeReason,
    required this.notes,
    this.podUrl,
    required this.createdAt,
  });

  factory Invoice.fromJson(Map<String, dynamic> j) {
    // farmerId and providerId may be populated objects or plain ID strings
    final farmer =
        j['farmerId'] is Map ? j['farmerId'] as Map<String, dynamic> : null;
    final provider =
        j['providerId'] is Map ? j['providerId'] as Map<String, dynamic> : null;

    final rawItems = (j['lineItems'] as List<dynamic>?) ?? [];
    final items = rawItems
        .map((e) => LineItem.fromJson(e as Map<String, dynamic>))
        .toList();

    return Invoice(
      id: j['_id']?.toString() ?? '',
      invoiceNumber: j['invoiceNumber']?.toString() ?? '',
      tripId: _id(j['tripId']),
      bookingId: _id(j['bookingId']),
      requestId: _id(j['requestId']),
      farmerName: farmer?['fullName']?.toString(),
      farmerEmail: farmer?['email']?.toString(),
      companyName: provider?['companyName']?.toString(),
      providerEmail: provider?['contactEmail']?.toString(),
      lineItems: items,
      subtotal: (j['subtotal'] as num?)?.toDouble() ?? 0,
      taxRate: (j['taxRate'] as num?)?.toDouble() ?? 0,
      taxAmount: (j['taxAmount'] as num?)?.toDouble() ?? 0,
      totalAmount: (j['totalAmount'] as num?)?.toDouble() ?? 0,
      currency: j['currency']?.toString() ?? 'INR',
      status: j['status']?.toString() ?? 'DRAFT',
      issuedAt: j['issuedAt']?.toString(),
      dueDate: j['dueDate']?.toString(),
      paidAt: j['paidAt']?.toString(),
      disputeReason: j['disputeReason']?.toString(),
      notes: j['notes']?.toString() ?? '',
      podUrl: j['podUrl']?.toString(),
      createdAt:
          DateTime.tryParse(j['createdAt']?.toString() ?? '') ?? DateTime.now(),
    );
  }

  static String? _id(dynamic v) {
    if (v == null) return null;
    if (v is String) return v;
    if (v is Map) return v['_id']?.toString();
    return null;
  }

  bool get isDraft => status == 'DRAFT';
  bool get isIssued => status == 'ISSUED';
  bool get isPaid => status == 'PAID';
  bool get isCancelled => status == 'CANCELLED';
}
