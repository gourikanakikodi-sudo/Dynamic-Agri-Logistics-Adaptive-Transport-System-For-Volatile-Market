/// Vehicle model — mirrors vehicle.model.js
class Vehicle {
  final String id;
  final String? providerId;
  final String vehicleType;
  final String make;
  final String model;
  final int year;
  final String registrationNumber;
  final double weightTons;
  final double? volumeCubicFt;
  final String
      status; // AVAILABLE | ASSIGNED | IN_SERVICE | MAINTENANCE | INACTIVE
  final String? assignedDriverId;
  final DateTime createdAt;

  const Vehicle({
    required this.id,
    this.providerId,
    required this.vehicleType,
    required this.make,
    required this.model,
    required this.year,
    required this.registrationNumber,
    required this.weightTons,
    this.volumeCubicFt,
    required this.status,
    this.assignedDriverId,
    required this.createdAt,
  });

  factory Vehicle.fromJson(Map<String, dynamic> j) {
    final cap = j['capacity'] as Map<String, dynamic>?;
    return Vehicle(
      id: j['_id']?.toString() ?? '',
      providerId: _id(j['providerId']),
      vehicleType: j['vehicleType']?.toString() ?? '',
      make: j['make']?.toString() ?? '',
      model: j['model']?.toString() ?? '',
      year: (j['year'] as num?)?.toInt() ?? 0,
      registrationNumber: j['registrationNumber']?.toString() ?? '',
      weightTons: (cap?['weightTons'] as num?)?.toDouble() ?? 0,
      volumeCubicFt: (cap?['volumeCubicFt'] as num?)?.toDouble(),
      status: j['status']?.toString() ?? 'AVAILABLE',
      assignedDriverId: _id(j['assignedDriverId']),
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

  bool get isAvailable => status == 'AVAILABLE';

  String get displayName => '$year $make $model';
}

/// All vehicle types from vehicleTypes.constants.js
class VehicleType {
  static const String truck = 'TRUCK';
  static const String miniTruck = 'MINI_TRUCK';
  static const String pickupVan = 'PICKUP_VAN';
  static const String tempo = 'TEMPO';
  static const String containerTruck = 'CONTAINER_TRUCK';
  static const String refrigeratedTruck = 'REFRIGERATED_TRUCK';

  static const List<String> all = [
    truck,
    miniTruck,
    pickupVan,
    tempo,
    containerTruck,
    refrigeratedTruck,
  ];

  static String label(String t) => t
      .replaceAll('_', ' ')
      .split(' ')
      .map((w) => w.isEmpty ? '' : '${w[0]}${w.substring(1).toLowerCase()}')
      .join(' ');
}

/// All vehicle statuses from vehicleStatus.constants.js
class VehicleStatus {
  static const String available = 'AVAILABLE';
  static const String assigned = 'ASSIGNED';
  static const String inService = 'IN_SERVICE';
  static const String maintenance = 'MAINTENANCE';
  static const String inactive = 'INACTIVE';

  static const List<String> all = [
    available,
    assigned,
    inService,
    maintenance,
    inactive,
  ];
}
