/// LogisticsProvider model — mirrors logisticsProvider.model.js
class LogisticsProvider {
  final String id;
  final String? userId;
  final String providerType;
  final String companyName;
  final String ownerName;
  final String? registrationNumber;
  final String? gstNumber;
  final String contactEmail;
  final String contactPhone;
  final String verificationStatus; // PENDING | VERIFIED | REJECTED | SUSPENDED
  final double ratingAverage;
  final int ratingCount;
  final int totalTrips;
  final bool isActive;
  final List<String> serviceZones;
  final DateTime createdAt;

  const LogisticsProvider({
    required this.id,
    this.userId,
    required this.providerType,
    required this.companyName,
    required this.ownerName,
    this.registrationNumber,
    this.gstNumber,
    required this.contactEmail,
    required this.contactPhone,
    required this.verificationStatus,
    required this.ratingAverage,
    required this.ratingCount,
    required this.totalTrips,
    required this.isActive,
    required this.serviceZones,
    required this.createdAt,
  });

  factory LogisticsProvider.fromJson(Map<String, dynamic> j) {
    final rating = j['rating'] as Map<String, dynamic>?;
    final zones =
        (j['serviceZones'] as List?)?.map((e) => e.toString()).toList() ?? [];
    return LogisticsProvider(
      id: j['_id']?.toString() ?? '',
      userId: _id(j['userId']),
      providerType: j['providerType']?.toString() ?? '',
      companyName: j['companyName']?.toString() ?? '',
      ownerName: j['ownerName']?.toString() ?? '',
      registrationNumber: j['registrationNumber']?.toString(),
      gstNumber: j['gstNumber']?.toString(),
      contactEmail: j['contactEmail']?.toString() ?? '',
      contactPhone: j['contactPhone']?.toString() ?? '',
      verificationStatus: j['verificationStatus']?.toString() ?? 'PENDING',
      ratingAverage: (rating?['average'] as num?)?.toDouble() ?? 0.0,
      ratingCount: (rating?['count'] as num?)?.toInt() ?? 0,
      totalTrips: (j['totalTrips'] as num?)?.toInt() ?? 0,
      isActive: j['isActive'] as bool? ?? false,
      serviceZones: zones,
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
