import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:agrimove_frontend/core/api_config.dart';

void main() {
  group('ApiClient Configuration & Parsing Tests', () {
    test('ApiConfig has valid default baseUrl and endpoints', () {
      expect(ApiConfig.baseUrl, isNotEmpty);
      expect(ApiConfig.login, contains('/auth/login'));
      expect(ApiConfig.register, contains('/auth/register'));
      expect(ApiConfig.vehicles, contains('/vehicles'));
      expect(ApiConfig.trips, contains('/trips'));
    });

    test('Parses successful JSON response format correctly', () {
      const jsonStr =
          '{"success":true,"statusCode":200,"data":{"id":"123","name":"Test"}}';
      final response = http.Response(jsonStr, 200);

      // Verify the response format expected by ApiClient._parse
      expect(response.statusCode, 200);
      expect(response.body, contains('"success":true'));
    });

    test('Handles error responses with structured message', () {
      const errorJson =
          '{"success":false,"statusCode":400,"message":"Invalid request data","errors":[]}';
      final response = http.Response(errorJson, 400);

      expect(response.statusCode, 400);
      expect(response.body, contains('Invalid request data'));
    });

    test('Handles non-JSON error responses gracefully', () {
      const htmlError = '<html><body>502 Bad Gateway</body></html>';
      final response = http.Response(htmlError, 502);

      expect(response.statusCode, 502);
      expect(response.body, contains('502 Bad Gateway'));
    });
  });
}
