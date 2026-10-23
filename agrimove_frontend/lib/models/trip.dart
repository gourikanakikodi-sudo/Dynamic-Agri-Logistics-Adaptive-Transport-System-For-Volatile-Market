class DeliveryConfirmation {
  final bool isConfirmed;
  final String? confirmedAt;
  final String? notes;
  final String? proofUrl;
  const DeliveryConfirmation(
      {required this.isConfirmed, this.confirmedAt, this.notes, this.proofUrl});
  factory DeliveryConfirmation.fromJson(Map<String, dynamic>? j) {
    if (j == null) return const DeliveryConfirmation(isConfirmed: false);
    return DeliveryConfirmation(
      isConfirmed: j['isConfirmed'] == true,
      confirmedAt: j['confirmedAt']?.toString(),
      notes: j['notes']?.toString(),
      proofUrl: j['proofUrl']?.toString(),
    );
  }
}

class Trip {
  final String id;
  final String? bookingId;
  final String? requestId;

  // Vehicle info (populated)
  final String? vehicleType;
  final String? registrationNumber;

  // Driver info (populated)
  final String? driverLicense;

  // Provider info
  final String? companyName;

  // Farmer info (populated in getTripById)
  final String? farmerName;
  final String? farmerPhone;

  // Cargo info from requestId populate (listTrips)
  final String? cropName;
  final double? quantityTonnes;

  // Booking info
  final double? estimatedCost;
  final String? bookingStatus;

  final String status;
  final String? acceptedAt;
  final String? startedAt;
  final String? deliveredAt;
  final String? cancellationReason;
  final String? deliveryNotes;
  final DeliveryConfirmation deliveryConfirmation;
  final DateTime createdAt;

  const Trip({
    required this.id,
    this.bookingId,
    this.requestId,
    this.vehicleType,
    this.registrationNumber,
    this.driverLicense,
    this.companyName,
    this.farmerName,
    this.farmerPhone,
    this.cropName,
    this.quantityTonnes,
    this.estimatedCost,
    this.bookingStatus,
    required this.status,
    this.acceptedAt,
    this.startedAt,
    this.deliveredAt,
    this.cancellationReason,
    this.deliveryNotes,
    required this.deliveryConfirmation,
    required this.createdAt,
  });

  factory Trip.fromJson(Map<String, dynamic> j) {
    final vehicle = j['vehicleId'] as Map<String, dynamic>?;
    final driver = j['driverId'] as Map<String, dynamic>?;
    final farmer = j['farmerId'] as Map<String, dynamic>?;
    final request = j['requestId'] as Map<String, dynamic>?;
    final booking = j['bookingId'] as Map<String, dynamic>?;
    return Trip(
      id: j['_id']?.toString() ?? '',
      bookingId: _id(j['bookingId']),
      requestId: _id(j['requestId']),
      vehicleType: vehicle?['vehicleType']?.toString(),
      registrationNumber: vehicle?['registrationNumber']?.toString(),
      driverLicense: driver?['licenseNumber']?.toString(),
      companyName: (j['providerId'] as Map<String, dynamic>?)?['companyName']
          ?.toString(),
      farmerName: farmer?['fullName']?.toString(),
      farmerPhone: farmer?['phone']?.toString(),
      cropName: request?['cropName']?.toString(),
      quantityTonnes: (request?['quantityTonnes'] as num?)?.toDouble(),
      estimatedCost: (booking?['estimatedCost'] as num?)?.toDouble(),
      bookingStatus: booking?['status']?.toString(),
      status: j['status']?.toString() ?? '',
      acceptedAt: j['acceptedAt']?.toString(),
      startedAt: j['startedAt']?.toString(),
      deliveredAt: j['deliveredAt']?.toString(),
      cancellationReason: j['cancellationReason']?.toString(),
      deliveryNotes: j['deliveryNotes']?.toString(),
      deliveryConfirmation: DeliveryConfirmation.fromJson(
          j['deliveryConfirmation'] as Map<String, dynamic>?),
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

  bool get canConfirmDelivery =>
      status == 'DELIVERED' && !deliveryConfirmation.isConfirmed;

  bool get isActive =>
      status == 'ASSIGNED' || status == 'ACCEPTED' || status == 'IN_PROGRESS';
}
