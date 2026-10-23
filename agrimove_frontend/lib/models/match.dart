class VehicleCapacity {
  final double weightTons;
  final double? volumeCubicFt;
  const VehicleCapacity({required this.weightTons, this.volumeCubicFt});
  factory VehicleCapacity.fromJson(Map<String, dynamic>? j) {
    if (j == null) return const VehicleCapacity(weightTons: 0);
    return VehicleCapacity(
      weightTons: (j['weightTons'] as num?)?.toDouble() ?? 0,
      volumeCubicFt: (j['volumeCubicFt'] as num?)?.toDouble(),
    );
  }
}

class MatchRecommendation {
  final int rank;
  final String? vehicleId;
  final String? vehicleType;
  final String? registrationNumber;
  final VehicleCapacity? capacity;
  final String? providerId;
  final String? companyName;
  final double? overallScore;
  final Map<String, dynamic> scoreBreakdown;
  final double? estimatedCost;
  final int? estimatedDistanceKm;
  final double? estimatedTravelHours;
  final String mode;
  final String? reason;
  final Map<String, dynamic> weightsUsed;

  const MatchRecommendation({
    required this.rank,
    this.vehicleId,
    this.vehicleType,
    this.registrationNumber,
    this.capacity,
    this.providerId,
    this.companyName,
    this.overallScore,
    required this.scoreBreakdown,
    this.estimatedCost,
    this.estimatedDistanceKm,
    this.estimatedTravelHours,
    required this.mode,
    this.reason,
    required this.weightsUsed,
  });

  factory MatchRecommendation.fromJson(Map<String, dynamic> j) =>
      MatchRecommendation(
        rank: (j['rank'] as num?)?.toInt() ?? 0,
        vehicleId: j['vehicleId']?.toString(),
        vehicleType: j['vehicleType']?.toString(),
        registrationNumber: j['registrationNumber']?.toString(),
        capacity: j['capacity'] != null
            ? VehicleCapacity.fromJson(j['capacity'] as Map<String, dynamic>)
            : null,
        providerId: j['providerId']?.toString(),
        companyName: j['companyName']?.toString(),
        overallScore: (j['overallScore'] as num?)?.toDouble(),
        scoreBreakdown: (j['scoreBreakdown'] as Map<String, dynamic>?) ?? {},
        estimatedCost: (j['estimatedCost'] as num?)?.toDouble(),
        estimatedDistanceKm: (j['estimatedDistanceKm'] as num?)?.toInt(),
        estimatedTravelHours: (j['estimatedTravelHours'] as num?)?.toDouble(),
        mode: j['mode']?.toString() ?? 'MULTIFACTOR',
        reason: j['reason']?.toString(),
        weightsUsed: (j['weightsUsed'] as Map<String, dynamic>?) ?? {},
      );
}
