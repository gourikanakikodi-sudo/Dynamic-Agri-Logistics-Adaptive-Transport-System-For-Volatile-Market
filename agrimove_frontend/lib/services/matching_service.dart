import '../core/api_client.dart';
import '../models/match.dart';

class MatchingService {
  /// GET /api/v1/matching/requests/:requestId?mode=MULTIFACTOR
  static Future<Map<String, dynamic>> getRecommendations(String requestId,
          {String mode = 'MULTIFACTOR'}) =>
      ApiClient.get('/matching/requests/$requestId', query: {'mode': mode});

  static List<MatchRecommendation> parseRecommendations(dynamic data) {
    final list = (data?['recommendations'] as List<dynamic>?) ?? [];
    return list
        .map((e) => MatchRecommendation.fromJson(e as Map<String, dynamic>))
        .toList();
  }
}
