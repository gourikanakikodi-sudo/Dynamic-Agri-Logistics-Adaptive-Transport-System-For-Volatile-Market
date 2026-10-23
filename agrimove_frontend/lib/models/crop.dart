class Crop {
  final String id;
  final String name;
  final String category;
  final String perishabilityLevel;
  final bool requiresRefrigeration;

  const Crop({
    required this.id,
    required this.name,
    required this.category,
    required this.perishabilityLevel,
    required this.requiresRefrigeration,
  });

  factory Crop.fromJson(Map<String, dynamic> j) => Crop(
        id: j['_id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        category: j['category']?.toString() ?? '',
        perishabilityLevel: j['perishabilityLevel']?.toString() ?? '',
        requiresRefrigeration: j['requiresRefrigeration'] == true,
      );
}
