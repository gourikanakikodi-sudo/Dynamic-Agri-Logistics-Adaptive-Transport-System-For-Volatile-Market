class Booking {
  final String id;
  final String? requestId;
  final String? vehicleId;
  final String? providerId;
  final String? companyName;
  final String? vehicleType;
  final String? registrationNumber;
  final double? matchingScore;
  final double? estimatedCost;
  final String? matchingMode;
  final String status;
  final String? rejectionReason;
  final String? cancellationReason;
  final String? tripId;
  final DateTime createdAt;

  const Booking({
    required this.id,
    this.requestId,
    this.vehicleId,
    this.providerId,
    this.companyName,
    this.vehicleType,
    this.registrationNumber,
    this.matchingScore,
    this.estimatedCost,
    this.matchingMode,
    required this.status,
    this.rejectionReason,
    this.cancellationReason,
    this.tripId,
    required this.createdAt,
  });

  factory Booking.fromJson(Map<String, dynamic> j) {
    final vehicle = j['vehicleId'] as Map<String, dynamic>?;
    final provider = j['providerId'] as Map<String, dynamic>?;
    return Booking(
      id: j['_id']?.toString() ?? '',
      requestId: _id(j['requestId']),
      vehicleId: _id(j['vehicleId']),
      providerId: _id(j['providerId']),
      companyName: provider?['companyName']?.toString(),
      vehicleType: vehicle?['vehicleType']?.toString(),
      registrationNumber: vehicle?['registrationNumber']?.toString(),
      matchingScore: (j['matchingScore'] as num?)?.toDouble(),
      estimatedCost: (j['estimatedCost'] as num?)?.toDouble(),
      matchingMode: j['matchingMode']?.toString(),
      status: j['status']?.toString() ?? '',
      rejectionReason: j['rejectionReason']?.toString(),
      cancellationReason: j['cancellationReason']?.toString(),
      tripId: j['tripId']?.toString(),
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
}
