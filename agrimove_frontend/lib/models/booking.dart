class TransportBooking {
  final String id;
  final String requesterId;
  final String? requesterName;
  final String? cropListingId;
  final String? cropName;
  final String origin;
  final String destination;
  final String? targetDeliveryDate;
  final double totalWeightKg;
  final String vehicleTypeRequired;
  final double estimatedCost;
  final String status;
  final String? driverId;
  final String? driverName;
  final String? vehicleId;
  final String? vehiclePlate;

  TransportBooking({
    required this.id,
    required this.requesterId,
    this.requesterName,
    this.cropListingId,
    this.cropName,
    required this.origin,
    required this.destination,
    this.targetDeliveryDate,
    required this.totalWeightKg,
    required this.vehicleTypeRequired,
    required this.estimatedCost,
    required this.status,
    this.driverId,
    this.driverName,
    this.vehicleId,
    this.vehiclePlate,
  });

  factory TransportBooking.fromJson(Map<String, dynamic> json) {
    final request = json['requestId'] is Map<String, dynamic>
        ? json['requestId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final farmer = json['farmerId'] is Map<String, dynamic>
        ? json['farmerId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final vehicle = json['vehicleId'] is Map<String, dynamic>
        ? json['vehicleId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final pickup = request['pickupLocation'] is Map<String, dynamic>
        ? request['pickupLocation'] as Map<String, dynamic>
        : <String, dynamic>{};
    final destinationData = request['destination'] is Map<String, dynamic>
        ? request['destination'] as Map<String, dynamic>
        : <String, dynamic>{};
    final backendStatus = (json['status'] ?? 'REQUESTED').toString();
    final status = switch (backendStatus.toUpperCase()) {
      'CONFIRMED' => 'ACCEPTED',
      'COMPLETED' => 'DELIVERED',
      _ => backendStatus,
    };
    return TransportBooking(
      id: json['id'] ?? json['_id'] ?? '',
      requesterId: json['requesterId'] ??
          farmer['id'] ??
          farmer['_id'] ??
          json['farmerId'] ??
          '',
      requesterName: json['requesterName'] ?? farmer['fullName'],
      cropListingId: json['cropListingId'],
      cropName: json['cropName'] ?? request['cropName'],
      origin:
          json['origin'] ?? json['pickupLocation'] ?? pickup['address'] ?? '',
      destination: json['destination'] ??
          json['destinationLocation'] ??
          destinationData['address'] ??
          '',
      targetDeliveryDate: json['targetDeliveryDate'],
      totalWeightKg: (json['totalWeightKg'] as num?)?.toDouble() ??
          (json['estimatedWeight'] as num?)?.toDouble() ??
          ((request['quantityTonnes'] as num?)?.toDouble() ?? 0.0) * 1000,
      vehicleTypeRequired: json['vehicleTypeRequired'] ??
          json['requiredVehicleType'] ??
          vehicle['vehicleType'] ??
          '',
      estimatedCost: (json['estimatedCost'] as num?)?.toDouble() ??
          (json['estimatedPrice'] as num?)?.toDouble() ??
          0.0,
      status: status,
      driverId: json['driverId'],
      driverName: json['driverName'],
      vehicleId: vehicle['id'] ?? vehicle['_id'] ?? json['vehicleId'],
      vehiclePlate: json['vehiclePlate'] ?? vehicle['registrationNumber'],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'requesterId': requesterId,
      'requesterName': requesterName,
      'cropListingId': cropListingId,
      'cropName': cropName,
      'origin': origin,
      'destination': destination,
      'targetDeliveryDate': targetDeliveryDate,
      'totalWeightKg': totalWeightKg,
      'vehicleTypeRequired': vehicleTypeRequired,
      'estimatedCost': estimatedCost,
      'status': status,
      'driverId': driverId,
      'driverName': driverName,
      'vehicleId': vehicleId,
      'vehiclePlate': vehiclePlate,
    };
  }
}
