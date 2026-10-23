class LocationInfo {
  final String address;
  final String? city;
  final String? state;

  const LocationInfo({required this.address, this.city, this.state});

  factory LocationInfo.fromJson(Map<String, dynamic>? j) {
    if (j == null) return const LocationInfo(address: '');
    return LocationInfo(
      address: j['address']?.toString() ?? '',
      city: j['city']?.toString(),
      state: j['state']?.toString(),
    );
  }

  String get display {
    final parts = [address, if (city != null) city!, if (state != null) state!];
    return parts.join(', ');
  }
}

class TransportRequest {
  final String id;
  final String? cropName;
  final String? cropCategory;
  final String? perishabilityLevel;
  final double quantityTonnes;
  final String unit;
  final LocationInfo pickupLocation;
  final LocationInfo destination;
  final DateTime requestedPickupTime;
  final DateTime deliveryDeadline;
  final String? preferredVehicleType;
  final double? budgetMax;
  final String? specialRequirements;
  final String status;
  final String? bookingId;
  final DateTime createdAt;
  final List<MatchResult> matchingResults;

  const TransportRequest({
    required this.id,
    this.cropName,
    this.cropCategory,
    this.perishabilityLevel,
    required this.quantityTonnes,
    required this.unit,
    required this.pickupLocation,
    required this.destination,
    required this.requestedPickupTime,
    required this.deliveryDeadline,
    this.preferredVehicleType,
    this.budgetMax,
    this.specialRequirements,
    required this.status,
    this.bookingId,
    required this.createdAt,
    required this.matchingResults,
  });

  factory TransportRequest.fromJson(Map<String, dynamic> j) => TransportRequest(
        id: j['_id']?.toString() ?? '',
        cropName: j['cropName']?.toString(),
        cropCategory: j['cropCategory']?.toString(),
        perishabilityLevel: j['perishabilityLevel']?.toString(),
        quantityTonnes: (j['quantityTonnes'] as num?)?.toDouble() ?? 0,
        unit: j['unit']?.toString() ?? 'TONNE',
        pickupLocation:
            LocationInfo.fromJson(j['pickupLocation'] as Map<String, dynamic>?),
        destination:
            LocationInfo.fromJson(j['destination'] as Map<String, dynamic>?),
        requestedPickupTime:
            DateTime.tryParse(j['requestedPickupTime']?.toString() ?? '') ??
                DateTime.now(),
        deliveryDeadline:
            DateTime.tryParse(j['deliveryDeadline']?.toString() ?? '') ??
                DateTime.now(),
        preferredVehicleType: j['preferredVehicleType']?.toString(),
        budgetMax: (j['budgetMax'] as num?)?.toDouble(),
        specialRequirements: j['specialRequirements']?.toString(),
        status: j['status']?.toString() ?? '',
        bookingId: j['bookingId']?.toString(),
        createdAt: DateTime.tryParse(j['createdAt']?.toString() ?? '') ??
            DateTime.now(),
        matchingResults: (j['matchingResults'] as List<dynamic>?)
                ?.map((e) => MatchResult.fromJson(e as Map<String, dynamic>))
                .toList() ??
            [],
      );
}

class MatchResult {
  final String? vehicleId;
  final String? providerId;
  final double? overallScore;
  final int? rank;
  final double? estimatedCost;
  final String? reason;
  final Map<String, dynamic> scoreBreakdown;

  const MatchResult({
    this.vehicleId,
    this.providerId,
    this.overallScore,
    this.rank,
    this.estimatedCost,
    this.reason,
    required this.scoreBreakdown,
  });

  factory MatchResult.fromJson(Map<String, dynamic> j) => MatchResult(
        vehicleId: j['vehicleId']?.toString(),
        providerId: j['providerId']?.toString(),
        overallScore: (j['overallScore'] as num?)?.toDouble(),
        rank: (j['rank'] as num?)?.toInt(),
        estimatedCost: (j['estimatedCost'] as num?)?.toDouble(),
        reason: j['reason']?.toString(),
        scoreBreakdown: (j['scoreBreakdown'] as Map<String, dynamic>?) ?? {},
      );
}
