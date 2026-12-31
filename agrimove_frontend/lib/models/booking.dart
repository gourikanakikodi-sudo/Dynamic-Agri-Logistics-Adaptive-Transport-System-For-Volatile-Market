class TransportBooking {
  final String id;
  final String? requestId;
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
  final double? agreedCost;
  final List<double>? pickupCoordinates;
  final List<double>? destinationCoordinates;
  final String status;
  final String? driverId;
  final String? driverName;
  final String? vehicleId;
  final String? vehiclePlate;
  final String? providerName;

  TransportBooking({
    required this.id,
    this.requestId,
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
    this.agreedCost,
    this.pickupCoordinates,
    this.destinationCoordinates,
    required this.status,
    this.driverId,
    this.driverName,
    this.vehicleId,
    this.vehiclePlate,
    this.providerName,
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
    final provider = json['providerId'] is Map<String, dynamic>
        ? json['providerId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final pickup = request['pickupLocation'] is Map<String, dynamic>
        ? request['pickupLocation'] as Map<String, dynamic>
        : <String, dynamic>{};
    final destinationData = request['destination'] is Map<String, dynamic>
        ? request['destination'] as Map<String, dynamic>
        : <String, dynamic>{};
    final backendStatus = (json['status'] ?? 'REQUESTED').toString();
    final rawRequestId = request['id'] ?? request['_id'] ?? json['requestId'];
    final status = switch (backendStatus.toUpperCase()) {
      'CONFIRMED' => 'ACCEPTED',
      'COMPLETED' => 'DELIVERED',
      _ => backendStatus,
    };
    return TransportBooking(
      id: json['id'] ?? json['_id'] ?? '',
      requestId: rawRequestId is String ? rawRequestId : null,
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
      pickupCoordinates: _coordinates(pickup['coordinates']),
      destinationCoordinates: _coordinates(destinationData['coordinates']),
      targetDeliveryDate:
          json['targetDeliveryDate'] ?? request['deliveryDeadline'],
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
      agreedCost: (json['agreedCost'] as num?)?.toDouble(),
      status: status,
      driverId: json['driverId'],
      driverName: json['driverName'],
      vehicleId: vehicle['id'] ?? vehicle['_id'] ?? json['vehicleId'],
      vehiclePlate: json['vehiclePlate'] ?? vehicle['registrationNumber'],
      providerName: json['providerName'] ?? provider['companyName'],
    );
  }

  factory TransportBooking.fromRequestJson(Map<String, dynamic> json) {
    final farmer = json['requesterId'] is Map<String, dynamic>
        ? json['requesterId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final rawRequesterId = farmer['id'] ?? farmer['_id'] ?? json['requesterId'];
    final pickup = json['pickupLocation'] is Map<String, dynamic>
        ? json['pickupLocation'] as Map<String, dynamic>
        : <String, dynamic>{};
    final destination = json['destination'] is Map<String, dynamic>
        ? json['destination'] as Map<String, dynamic>
        : <String, dynamic>{};
    return TransportBooking(
      id: json['id'] ?? json['_id'] ?? '',
      requestId: json['id'] ?? json['_id'],
      requesterId: rawRequesterId is String ? rawRequesterId : '',
      requesterName: json['requesterName'] ?? farmer['fullName'],
      cropListingId: json['listingId'] is String ? json['listingId'] : null,
      cropName: json['cropName'],
      origin: pickup['address'] ?? '',
      destination: destination['address'] ?? '',
      pickupCoordinates: _coordinates(pickup['coordinates']),
      destinationCoordinates: _coordinates(destination['coordinates']),
      targetDeliveryDate: json['deliveryDeadline'],
      totalWeightKg: ((json['quantityTonnes'] as num?)?.toDouble() ?? 0) * 1000,
      vehicleTypeRequired:
          json['preferredVehicleType'] ?? 'Vehicle to be matched',
      estimatedCost: (json['estimatedCost'] as num?)?.toDouble() ?? 0,
      status: json['status'] ?? 'OPEN',
    );
  }

  static List<double>? _coordinates(dynamic value) {
    if (value is! List ||
        value.length != 2 ||
        value.any((coordinate) => coordinate is! num)) {
      return null;
    }
    return value.map((coordinate) => (coordinate as num).toDouble()).toList();
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'requestId': requestId,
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
      'providerName': providerName,
    };
  }
}
