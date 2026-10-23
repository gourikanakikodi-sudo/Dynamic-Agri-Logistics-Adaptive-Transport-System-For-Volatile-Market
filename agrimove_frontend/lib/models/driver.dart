/// Driver model — mirrors driver.model.js
class Driver {
  final String id;
  final String? userId;
  final String? providerId;
  final String? employeeId;
  final String licenseNumber;
  final String licenseType;
  final String licenseExpiry; // ISO date string
  final String? assignedVehicleId;
  final String availability; // AVAILABLE | ON_TRIP | OFF_DUTY | ON_LEAVE
  final String verificationStatus; // PENDING | VERIFIED | REJECTED
  final int totalTrips;
  final double ratingAverage;
  final bool isActive;
  final DateTime createdAt;

  // Populated user info (when userId is populated)
  final String? fullName;
  final String? email;
  final String? phone;

  const Driver({
    required this.id,
    this.userId,
    this.providerId,
    this.employeeId,
    required this.licenseNumber,
    required this.licenseType,
    required this.licenseExpiry,
    this.assignedVehicleId,
    required this.availability,
    required this.verificationStatus,
    required this.totalTrips,
    required this.ratingAverage,
    required this.isActive,
    required this.createdAt,
    this.fullName,
    this.email,
    this.phone,
  });

  factory Driver.fromJson(Map<String, dynamic> j) {
    final user = j['userId'] as Map<String, dynamic>?;
    final rating = j['rating'] as Map<String, dynamic>?;
    return Driver(
      id: j['_id']?.toString() ?? '',
      userId: _id(j['userId']),
      providerId: _id(j['providerId']),
      employeeId: j['employeeId']?.toString(),
      licenseNumber: j['licenseNumber']?.toString() ?? '',
      licenseType: j['licenseType']?.toString() ?? '',
      licenseExpiry: j['licenseExpiry']?.toString() ?? '',
      assignedVehicleId: _id(j['assignedVehicleId']),
      availability: j['availability']?.toString() ?? 'AVAILABLE',
      verificationStatus: j['verificationStatus']?.toString() ?? 'PENDING',
      totalTrips: (j['totalTrips'] as num?)?.toInt() ?? 0,
      ratingAverage: (rating?['average'] as num?)?.toDouble() ?? 0.0,
      isActive: j['isActive'] as bool? ?? true,
      createdAt:
          DateTime.tryParse(j['createdAt']?.toString() ?? '') ?? DateTime.now(),
      fullName: user?['fullName']?.toString(),
      email: user?['email']?.toString(),
      phone: user?['phone']?.toString(),
    );
  }

  static String? _id(dynamic v) {
    if (v == null) return null;
    if (v is String) return v;
    if (v is Map) return v['_id']?.toString();
    return null;
  }

  bool get isAvailable => availability == 'AVAILABLE';
}

/// Driver availability values from driverStatus.constants.js
class DriverAvailability {
  static const String available = 'AVAILABLE';
  static const String onTrip = 'ON_TRIP';
  static const String offDuty = 'OFF_DUTY';
  static const String onLeave = 'ON_LEAVE';

  static const List<String> all = [available, onTrip, offDuty, onLeave];

  static String label(String v) => v
      .replaceAll('_', ' ')
      .split(' ')
      .map((w) => w.isEmpty ? '' : '${w[0]}${w.substring(1).toLowerCase()}')
      .join(' ');
}

/// License types from driverStatus.constants.js
class LicenseType {
  static const String lmv = 'LMV';
  static const String hmv = 'HMV';
  static const String htv = 'HTV';
  static const String lmvHmv = 'LMV_HMV';

  static const List<String> all = [lmv, hmv, htv, lmvHmv];
}
