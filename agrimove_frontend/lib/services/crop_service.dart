import '../core/api_client.dart';
import '../models/crop.dart';

class CropService {
  /// GET /api/v1/crops?isActive=true&limit=100
  ///
  /// Returns a [CropResult] so callers can distinguish between a successful
  /// empty list and an actual API/network failure.
  static Future<CropResult> getCrops() async {
    final res = await ApiClient.get('/crops', query: {
      'isActive': 'true',
      'limit': '100',
    });

    if (res['ok'] != true) {
      return CropResult.fail(
        (res['message'] as String?) ?? 'Failed to load crops.',
      );
    }

    final data = res['data'] as Map<String, dynamic>?;
    final list = (data?['data'] as List<dynamic>?) ?? [];
    final crops = list
        .map((e) => Crop.fromJson(e as Map<String, dynamic>))
        .where((c) => c.id.isNotEmpty)
        .toList();

    return CropResult.ok(crops);
  }
}

/// Result wrapper for crop loading — distinguishes empty list from error.
class CropResult {
  final List<Crop> crops;
  final bool success;
  final String? errorMessage;

  const CropResult._({
    required this.crops,
    required this.success,
    this.errorMessage,
  });

  factory CropResult.ok(List<Crop> crops) =>
      CropResult._(crops: crops, success: true);

  factory CropResult.fail(String message) =>
      CropResult._(crops: [], success: false, errorMessage: message);
}
