class CropListing {
  final String id;
  final String farmerId;
  final String? cropId;
  final String? farmerName;
  final String cropType;
  final double quantityKg;
  final double availableQuantityKg;
  final double reservedQuantityKg;
  final String unit;
  final double askingPricePerKg;
  final String location;
  final double? pickupLat;
  final double? pickupLng;
  final String? description;
  final String status;
  final String harvestDate;

  CropListing({
    required this.id,
    required this.farmerId,
    this.cropId,
    this.farmerName,
    required this.cropType,
    required this.quantityKg,
    double? availableQuantityKg,
    this.reservedQuantityKg = 0,
    this.unit = 'kg',
    required this.askingPricePerKg,
    required this.location,
    this.pickupLat,
    this.pickupLng,
    this.description,
    required this.status,
    required this.harvestDate,
  }) : availableQuantityKg = availableQuantityKg ?? quantityKg;

  static double quantityToKg(double quantity, String unit) {
    final multiplier = switch (unit.trim().toLowerCase()) {
      'kg' => 1.0,
      'quintal' => 100.0,
      'ton' || 'tonne' || 'tonnes' => 1000.0,
      _ => throw ArgumentError.value(
          unit, 'unit', 'Unsupported crop quantity unit'),
    };
    return quantity * multiplier;
  }

  static double quantityFromKg(double quantityKg, String unit) =>
      quantityKg / quantityToKg(1, unit);

  double get quantityInUnit => quantityFromKg(quantityKg, unit);

  factory CropListing.fromJson(Map<String, dynamic> json) {
    return CropListing(
      id: json['id'] ?? json['_id'] ?? '',
      farmerId: json['farmerId'] ?? '',
      cropId: json['cropId'],
      farmerName: json['farmerName'],
      cropType: json['cropType'] ?? json['name'] ?? '',
      quantityKg: (json['quantityKg'] as num?)?.toDouble() ??
          (json['quantity'] as num?)?.toDouble() ??
          0.0,
      availableQuantityKg: (json['availableQuantityKg'] as num?)?.toDouble() ??
          (json['quantityKg'] as num?)?.toDouble() ??
          (json['quantity'] as num?)?.toDouble() ??
          0.0,
      reservedQuantityKg:
          (json['reservedQuantityKg'] as num?)?.toDouble() ?? 0.0,
      unit: json['unit'] ?? 'kg',
      askingPricePerKg: (json['askingPricePerKg'] as num?)?.toDouble() ??
          (json['expectedPrice'] as num?)?.toDouble() ??
          0.0,
      location: json['location'] ?? json['pickupLocation'] ?? '',
      pickupLat: (json['pickupLat'] as num?)?.toDouble(),
      pickupLng: (json['pickupLng'] as num?)?.toDouble(),
      description: json['description'] ?? json['notes'],
      status: json['status'] ?? 'AVAILABLE',
      harvestDate: json['harvestDate'] ?? '',
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'farmerId': farmerId,
      'cropId': cropId,
      'farmerName': farmerName,
      'cropType': cropType,
      'quantityKg': quantityKg,
      'availableQuantityKg': availableQuantityKg,
      'reservedQuantityKg': reservedQuantityKg,
      'unit': unit,
      'askingPricePerKg': askingPricePerKg,
      'location': location,
      'pickupLat': pickupLat,
      'pickupLng': pickupLng,
      'description': description,
      'status': status,
      'harvestDate': harvestDate,
    };
  }
}
