String _tripWorkflowStatus(String tripStatus, String? eventType) {
  const eventStatuses = <String, String>{
    'EN_ROUTE': 'EN_ROUTE_PICKUP',
    'AT_PICKUP': 'AT_PICKUP',
    'PICKED_UP': 'PICKED_UP',
    'IN_TRANSIT': 'IN_TRANSIT',
    'NEAR_DEST': 'ARRIVED',
    'AT_DELIVERY': 'AT_DELIVERY',
    'DELIVERED': 'COMPLETED',
  };
  final eventStatus = eventStatuses[eventType];
  if (eventStatus != null) return eventStatus;

  switch (tripStatus) {
    case 'ACCEPTED':
      return 'EN_ROUTE_PICKUP';
    case 'IN_PROGRESS':
      return 'IN_TRANSIT';
    case 'DELIVERED':
      return 'COMPLETED';
    default:
      return tripStatus;
  }
}

class DeliveryStatusLog {
  final String id;
  final String tripAssignmentId;
  final String status;
  final String location;
  final double? latitude;
  final double? longitude;
  final double? speed;
  final String? locationName;
  final String? notes;
  final String timestamp;

  DeliveryStatusLog({
    required this.id,
    required this.tripAssignmentId,
    required this.status,
    required this.location,
    this.latitude,
    this.longitude,
    this.speed,
    this.locationName,
    this.notes,
    required this.timestamp,
  });

  factory DeliveryStatusLog.fromJson(Map<String, dynamic> json) {
    final locationData = json['location'] is Map<String, dynamic>
        ? json['location'] as Map<String, dynamic>
        : <String, dynamic>{};
    final tripData = json['tripId'] is Map<String, dynamic>
        ? json['tripId'] as Map<String, dynamic>
        : <String, dynamic>{};
    return DeliveryStatusLog(
      id: json['id'] ?? json['_id'] ?? '',
      tripAssignmentId: json['tripAssignmentId'] ??
          tripData['id'] ??
          tripData['_id'] ??
          json['tripId'] ??
          '',
      status: json['status'] ?? json['eventType'] ?? '',
      location: locationData['address'] ??
          (json['location'] is String
              ? json['location']
              : json['locationName']) ??
          '',
      latitude: (json['latitude'] as num?)?.toDouble() ??
          (locationData['latitude'] as num?)?.toDouble(),
      longitude: (json['longitude'] as num?)?.toDouble() ??
          (locationData['longitude'] as num?)?.toDouble(),
      speed: (json['speed'] as num?)?.toDouble(),
      locationName: json['locationName'],
      notes: json['notes'],
      timestamp:
          json['timestamp'] ?? json['occurredAt'] ?? json['createdAt'] ?? '',
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'tripAssignmentId': tripAssignmentId,
      'status': status,
      'location': location,
      'latitude': latitude,
      'longitude': longitude,
      'speed': speed,
      'locationName': locationName,
      'notes': notes,
      'timestamp': timestamp,
    };
  }
}

class DeliveryConfirmation {
  final String id;
  final String tripId;
  final String bookingId;
  final double receivedQuantity;
  final String conditionRating; // EXCELLENT | GOOD | ACCEPTABLE | DAMAGED
  final String? issueNotes;
  final String confirmedAt;
  final String? cropName;
  final String? driverName;
  final String? vehiclePlate;
  final String? origin;
  final String? destination;
  final double? expectedQuantityKg;

  DeliveryConfirmation({
    required this.id,
    required this.tripId,
    required this.bookingId,
    required this.receivedQuantity,
    required this.conditionRating,
    this.issueNotes,
    required this.confirmedAt,
    this.cropName,
    this.driverName,
    this.vehiclePlate,
    this.origin,
    this.destination,
    this.expectedQuantityKg,
  });

  factory DeliveryConfirmation.fromJson(Map<String, dynamic> json) {
    final tripIdData = json['id'] ?? json['_id'];
    final booking = json['bookingId'] is Map<String, dynamic>
        ? json['bookingId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final request = json['requestId'] is Map<String, dynamic>
        ? json['requestId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final pickup = request['pickupLocation'] is Map<String, dynamic>
        ? request['pickupLocation'] as Map<String, dynamic>
        : <String, dynamic>{};
    final destinationData = request['destination'] is Map<String, dynamic>
        ? request['destination'] as Map<String, dynamic>
        : <String, dynamic>{};
    final confirmation = json['deliveryConfirmation'] is Map<String, dynamic>
        ? json['deliveryConfirmation'] as Map<String, dynamic>
        : <String, dynamic>{};
    final driver = json['driverId'] is Map<String, dynamic>
        ? json['driverId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final vehicle = json['vehicleId'] is Map<String, dynamic>
        ? json['vehicleId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final notes = confirmation['notes'] as String?;
    final receipt = RegExp(
      r'^Received: ([0-9.]+) kg; condition: (EXCELLENT|GOOD|ACCEPTABLE|DAMAGED)(?:; issue: (.*))?$',
      dotAll: true,
    ).firstMatch(notes ?? '');
    return DeliveryConfirmation(
      id: json['confirmationId'] ?? tripIdData ?? '',
      tripId: json['tripId'] ?? tripIdData ?? '',
      bookingId: json['bookingId'] is String
          ? json['bookingId']
          : booking['id'] ?? booking['_id'] ?? '',
      receivedQuantity:
          (confirmation['deliveredQuantityKg'] as num?)?.toDouble() ??
              (json['receivedQuantity'] as num?)?.toDouble() ??
              double.tryParse(receipt?[1] ?? '') ??
              ((request['quantityTonnes'] as num?)?.toDouble() ?? 0) * 1000,
      conditionRating: json['conditionRating'] ?? receipt?[2] ?? 'UNRECORDED',
      issueNotes: json['issueNotes'] ?? (receipt == null ? notes : receipt[3]),
      confirmedAt: json['confirmedAt'] ?? confirmation['confirmedAt'] ?? '',
      cropName: json['cropName'] ?? request['cropName'],
      driverName: json['driverName'] ?? driver['fullName'],
      vehiclePlate: json['vehiclePlate'] ?? vehicle['registrationNumber'],
      origin: json['origin'] ?? pickup['address'],
      destination: json['destination'] ?? destinationData['address'],
      expectedQuantityKg: (json['expectedQuantityKg'] as num?)?.toDouble() ??
          ((request['quantityTonnes'] as num?)?.toDouble() ?? 0) * 1000,
    );
  }
}

class TripAssignment {
  final String id;
  final String bookingId;
  final String driverId;
  final String? driverName;
  final String? driverPhone;
  final String vehicleId;
  final String? vehiclePlate;
  final String? vehicleType;
  final String status;
  final double price;
  final String assignedAt;
  final String? startedAt;
  final String? completedAt;
  final String? cropName;
  final double? totalWeightKg;
  final String? origin;
  final String? destination;
  final double? deliveredQuantityKg;
  final String? deliveryProofUrl;
  final String? deliveryRemarks;
  final String? deliveryConfirmedAt;
  final List<DeliveryStatusLog> deliveryStatusLogs;
  final DeliveryStatusLog? latestLog;

  TripAssignment({
    required this.id,
    required this.bookingId,
    required this.driverId,
    this.driverName,
    this.driverPhone,
    required this.vehicleId,
    this.vehiclePlate,
    this.vehicleType,
    required this.status,
    required this.price,
    required this.assignedAt,
    this.startedAt,
    this.completedAt,
    this.cropName,
    this.totalWeightKg,
    this.origin,
    this.destination,
    this.deliveredQuantityKg,
    this.deliveryProofUrl,
    this.deliveryRemarks,
    this.deliveryConfirmedAt,
    this.deliveryStatusLogs = const [],
    this.latestLog,
  });

  factory TripAssignment.fromJson(Map<String, dynamic> json) {
    final booking = json['booking'] is Map<String, dynamic>
        ? json['booking'] as Map<String, dynamic>
        : json['bookingId'] is Map<String, dynamic>
            ? json['bookingId'] as Map<String, dynamic>
            : <String, dynamic>{};
    final request = json['requestId'] is Map<String, dynamic>
        ? json['requestId'] as Map<String, dynamic>
        : <String, dynamic>{};
    final driver = json['driver'] is Map<String, dynamic>
        ? json['driver'] as Map<String, dynamic>
        : json['driverId'] is Map<String, dynamic>
            ? json['driverId'] as Map<String, dynamic>
            : <String, dynamic>{};
    final vehicle = json['vehicle'] is Map<String, dynamic>
        ? json['vehicle'] as Map<String, dynamic>
        : json['vehicleId'] is Map<String, dynamic>
            ? json['vehicleId'] as Map<String, dynamic>
            : <String, dynamic>{};
    final pickup = request['pickupLocation'] is Map<String, dynamic>
        ? request['pickupLocation'] as Map<String, dynamic>
        : <String, dynamic>{};
    final destinationData = request['destination'] is Map<String, dynamic>
        ? request['destination'] as Map<String, dynamic>
        : <String, dynamic>{};
    final delivery = json['deliveryConfirmation'] is Map<String, dynamic>
        ? json['deliveryConfirmation'] as Map<String, dynamic>
        : <String, dynamic>{};

    final logsRaw = json['deliveryStatusLogs'] as List?;
    final logsList = logsRaw != null
        ? logsRaw.map((e) => DeliveryStatusLog.fromJson(e)).toList()
        : <DeliveryStatusLog>[];

    DeliveryStatusLog? latest;
    if (json['latestLog'] != null) {
      latest = DeliveryStatusLog.fromJson(json['latestLog']);
    } else if (logsList.isNotEmpty) {
      latest = logsList.last;
    }

    return TripAssignment(
      id: json['id'] ?? json['_id'] ?? '',
      bookingId: booking['id'] ?? booking['_id'] ?? json['bookingId'] ?? '',
      driverId: driver['id'] ?? driver['_id'] ?? json['driverId'] ?? '',
      driverName: driver['fullName'] ?? json['driverName'],
      driverPhone: driver['phone'],
      vehicleId: vehicle['id'] ?? vehicle['_id'] ?? json['vehicleId'] ?? '',
      vehiclePlate: vehicle['registrationNumber'] ??
          vehicle['licensePlate'] ??
          json['vehiclePlate'],
      vehicleType: vehicle['vehicleType'],
      status: (json['workflowStage'] as String?) ??
          _tripWorkflowStatus(
            json['status'] ?? 'ASSIGNED',
            logsList.reversed.map((log) => log.status).firstWhere(
                  (event) => event != 'LOCATION_UPDATE' && event != 'EXCEPTION',
                  orElse: () => '',
                ),
          ),
      price: (json['price'] as num?)?.toDouble() ??
          (booking['estimatedCost'] as num?)?.toDouble() ??
          0.0,
      assignedAt:
          json['assignedAt'] ?? json['acceptedAt'] ?? json['createdAt'] ?? '',
      startedAt: json['startedAt'],
      completedAt: json['completedAt'],
      cropName: request['cropName'] ??
          booking['cropName'] ??
          (booking['crop'] is Map<String, dynamic>
              ? (booking['crop'] as Map<String, dynamic>)['cropType']
              : null) ??
          json['cropName'],
      totalWeightKg: (booking['totalWeightKg'] as num?)?.toDouble() ??
          ((request['quantityTonnes'] as num?)?.toDouble() != null
              ? (request['quantityTonnes'] as num).toDouble() * 1000
              : (json['totalWeightKg'] as num?)?.toDouble()),
      origin: booking['origin'] ?? pickup['address'] ?? json['origin'],
      destination: booking['destination'] ??
          destinationData['address'] ??
          json['destination'],
      deliveredQuantityKg:
          (delivery['deliveredQuantityKg'] as num?)?.toDouble() ??
              (json['deliveredQuantityKg'] as num?)?.toDouble(),
      deliveryProofUrl: delivery['proofUrl'] as String? ??
          json['deliveryProofUrl'] as String?,
      deliveryRemarks:
          delivery['notes'] as String? ?? json['deliveryNotes'] as String?,
      deliveryConfirmedAt:
          delivery['confirmedAt'] as String? ?? json['deliveredAt'] as String?,
      deliveryStatusLogs: logsList,
      latestLog: latest,
    );
  }
}
