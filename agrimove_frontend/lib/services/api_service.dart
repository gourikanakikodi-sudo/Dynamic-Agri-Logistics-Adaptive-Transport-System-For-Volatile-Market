import 'dart:convert';
import 'package:http/http.dart' as http;
import '../models/user.dart';
import '../models/crop.dart';
import '../models/booking.dart';
import '../models/trip.dart';
import '../models/vehicle.dart';

class ApiService {
  static Future<Map<String, dynamic>> agentOperations(String token) async {
    final response = await http.get(Uri.parse('$baseUrl/bookings/operations'),
        headers: _headers(token));
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    _checkSuccess(response, body, 'Failed to load fleet operations');
    return body['data'] as Map<String, dynamic>;
  }

  static Future<void> agentAction(
      String token, String id, Map<String, dynamic> data) async {
    final response = await http.post(
        Uri.parse('$baseUrl/bookings/$id/operations'),
        headers: _headers(token),
        body: jsonEncode(data));
    _checkSuccess(
        response, jsonDecode(response.body), 'Shipment update failed');
  }

  static const baseUrl = String.fromEnvironment('API_BASE_URL',
      defaultValue: 'http://127.0.0.1:5000/api/v1');

  static Future<List<Map<String, dynamic>>> records(
      String token, String path) async {
    final rows = <Map<String, dynamic>>[];
    for (var page = 1;; page++) {
      final suffix =
          page == 1 ? '' : '${path.contains('?') ? '&' : '?'}page=$page';
      final response = await http.get(Uri.parse('$baseUrl$path$suffix'),
          headers: _headers(token));
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      _checkSuccess(response, body, 'Could not load records');
      rows.addAll(_list(body, const [
        'users',
        'bookings',
        'trips',
        'items',
        'requests',
        'quotations',
        'invoices',
        'logs',
        'events',
        'vehicles',
        'drivers',
        'rejections',
      ]).cast<Map<String, dynamic>>());
      final data = body['data'];
      if (data is! Map || data['pagination']?['hasNextPage'] != true) break;
    }
    return rows;
  }

  static Future<void> submit(
      String? token, String path, Map<String, dynamic> fields,
      {bool patch = false}) async {
    final uri = Uri.parse('$baseUrl$path');
    final response = await (patch ? http.patch : http.post)(uri,
        headers: _headers(token), body: jsonEncode(fields));
    _checkSuccess(
        response, jsonDecode(response.body), 'Unable to save changes');
  }

  static String get serverUrl {
    final apiUri = Uri.parse(baseUrl);
    return '${apiUri.scheme}://${apiUri.authority}';
  }

  static Map<String, String> _headers(String? token) {
    final headers = {'Content-Type': 'application/json'};
    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }
    return headers;
  }

  static dynamic _payload(Map<String, dynamic> body) {
    final data = body['data'];
    if (data is Map<String, dynamic> && data.containsKey('data')) {
      return data['data'];
    }
    return data;
  }

  static dynamic _entity(Map<String, dynamic> body, List<String> keys) {
    final payload = _payload(body);
    if (payload is Map<String, dynamic>) {
      for (final key in keys) {
        if (payload.containsKey(key)) return payload[key];
      }
    }
    return payload;
  }

  static List<dynamic> _list(Map<String, dynamic> body,
      [List<String> keys = const []]) {
    final payload = _payload(body);
    if (payload is List) return payload;
    if (payload is Map<String, dynamic>) {
      if (payload['data'] is List) return payload['data'] as List;
      for (final key in keys) {
        if (payload[key] is List) return payload[key] as List;
      }
    }
    return const [];
  }

  static void _checkSuccess(
      http.Response response, Map<String, dynamic> body, String fallback) {
    if (response.statusCode < 200 ||
        response.statusCode >= 300 ||
        body['success'] != true) {
      final serverMessage = body['message'];
      if (serverMessage is String && serverMessage.isNotEmpty) {
        throw Exception(serverMessage);
      }
      if (response.statusCode == 429) {
        throw Exception('Too many attempts. Please wait before trying again.');
      }
      throw Exception(fallback);
    }
  }

  static String normalizePhone(String phone) {
    if (phone.trim().isEmpty) return '';
    String cleaned = phone.trim().replaceAll(RegExp(r'\D'), '');
    if (cleaned.length == 14 && cleaned.startsWith('0091')) {
      return '+91${cleaned.substring(4)}';
    }
    if (cleaned.length == 12 && cleaned.startsWith('91')) {
      return '+$cleaned';
    }
    if (cleaned.length == 11 && cleaned.startsWith('0')) {
      return '+91${cleaned.substring(1)}';
    }
    if (cleaned.length == 10) {
      return '+91$cleaned';
    }
    return '+$cleaned';
  }

  static Future<double> calculatePricingEstimate({
    required String token,
    required double weightKg,
    required String vehicleType,
    required String origin,
    required String destination,
    double? originLat,
    double? originLng,
    double? destinationLat,
    double? destinationLng,
  }) async {
    final type = vehicleType.toLowerCase();
    final preferredVehicleType = type.contains('refrigerated')
        ? 'REFRIGERATED_TRUCK'
        : type.contains('pickup') || type.contains('3-ton')
            ? 'PICKUP_VAN'
            : type.contains('heavy') || type.contains('28-ton')
                ? 'CONTAINER_TRUCK'
                : 'TRUCK';
    return estimateTransportCost(token, {
      'quantityTonnes': weightKg / 1000,
      'preferredVehicleType': preferredVehicleType,
      'pickupLocation': {
        'address': origin,
        if (originLat != null && originLng != null)
          'coordinates': [originLng, originLat],
      },
      'destination': {
        'address': destination,
        if (destinationLat != null && destinationLng != null)
          'coordinates': [destinationLng, destinationLat],
      },
    });
  }

  static Future<List<double>> resolveLocation(
      String token, String address) async {
    final response = await http.post(
      Uri.parse('$baseUrl/transport-requests/resolve-location'),
      headers: _headers(token),
      body: jsonEncode({'address': address.trim()}),
    );
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    _checkSuccess(response, body, 'Could not resolve location coordinates');
    final location = _entity(body, const ['location']);
    final raw =
        location is Map<String, dynamic> ? location['coordinates'] : null;
    if (raw is! List || raw.length != 2 || raw.any((value) => value is! num)) {
      throw Exception('Location lookup did not return [longitude, latitude].');
    }
    final coordinates = raw.map((value) => (value as num).toDouble()).toList();
    if (!_validCoordinates(coordinates)) {
      throw Exception('Location lookup returned invalid coordinates.');
    }
    return coordinates;
  }

  static bool _validCoordinates(List<double> coordinates) =>
      coordinates.length == 2 &&
      coordinates.every((value) => value.isFinite) &&
      coordinates[0] >= -180 &&
      coordinates[0] <= 180 &&
      coordinates[1] >= -90 &&
      coordinates[1] <= 90;

  static Future<Map<String, dynamic>> login(
      String phone, String password) async {
    final normalized = normalizePhone(phone);
    final response = await http.post(
      Uri.parse('$baseUrl/auth/login'),
      headers: _headers(null),
      body: jsonEncode({'phone': normalized, 'password': password}),
    );

    final body = jsonDecode(response.body);
    _checkSuccess(response, body, 'Login failed');
    final payload = _payload(body);
    if (payload is! Map<String, dynamic> ||
        payload['user'] is! Map<String, dynamic>) {
      throw Exception('Login response did not contain a user session.');
    }
    return {
      ...payload,
      'token': payload['accessToken'] ?? payload['token'],
    };
  }

  static Future<Map<String, dynamic>> register({
    required String fullName,
    required String phone,
    String? email,
    required String password,
    required UserRole role,
  }) async {
    final normalized = normalizePhone(phone);
    final response = await http.post(
      Uri.parse('$baseUrl/auth/register'),
      headers: _headers(null),
      body: jsonEncode({
        'fullName': fullName,
        'phone': normalized,
        'email': email,
        'password': password,
        'role': role.toShortString(),
      }),
    );

    final body = jsonDecode(response.body);
    _checkSuccess(response, body, 'Registration failed');
    final data = _entity(body, const ['user']);
    if (data is! Map<String, dynamic>)
      throw Exception('Registration response did not contain a user profile.');
    return data;
  }

  static Future<User> getMe(String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/auth/me'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final user = _entity(body, const ['user']);
      if (user is! Map<String, dynamic>)
        throw Exception('Profile response did not contain a user.');
      return User.fromJson(user);
    }
    throw Exception(body['message'] ?? 'Failed to load user profile');
  }

  static Future<Map<String, dynamic>?> getMyProviderProfile(
      String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/logistics-providers/me'),
      headers: _headers(token),
    );
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode == 404 &&
        body['message'] == 'Logistics provider profile not found.') {
      return null;
    }
    _checkSuccess(response, body, 'Failed to load provider profile');
    final provider = _entity(body, const ['provider']);
    if (provider is! Map<String, dynamic>) {
      throw Exception('Provider profile response was invalid.');
    }
    return provider;
  }

  static Future<List<User>> getMyProviderDrivers(String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/providers/me/drivers'),
      headers: _headers(token),
    );
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    _checkSuccess(response, body, 'Failed to load provider drivers');
    return _list(body).map((item) {
      final driver = item as Map<String, dynamic>;
      final user = driver['userId'];
      if (user is! Map<String, dynamic>) {
        throw Exception('Provider driver response did not contain a user.');
      }
      return User.fromJson({...user, 'role': 'DRIVER'});
    }).toList();
  }

  static Future<Map<String, dynamic>?> findEligibleDriver(
      String token, String phone) async {
    final uri = Uri.parse('$baseUrl/drivers/eligible')
        .replace(queryParameters: {'phone': normalizePhone(phone)});
    final response = await http.get(uri, headers: _headers(token));
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    _checkSuccess(response, body, 'Could not search Driver accounts');
    final result = _entity(body, const ['driver']);
    return result is Map<String, dynamic> ? result : null;
  }

  static Future<List<Map<String, dynamic>>> getMyProviderInvitations(
      String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/drivers/me/provider-invitations'),
      headers: _headers(token),
    );
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    _checkSuccess(response, body, 'Could not load provider invitations');
    return _list(body, const ['invitations']).cast<Map<String, dynamic>>();
  }

  static Future<void> respondToProviderInvitation(
      String token, String invitationId,
      {required bool accept}) async {
    final action = accept ? 'accept' : 'decline';
    final response = await http.post(
      Uri.parse(
          '$baseUrl/drivers/me/provider-invitations/$invitationId/$action'),
      headers: _headers(token),
      body: jsonEncode(const <String, dynamic>{}),
    );
    _checkSuccess(response, jsonDecode(response.body) as Map<String, dynamic>,
        'Could not respond to provider invitation');
  }

  static Future<List<DriverVehicle>> getMyProviderVehicles(String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/providers/me/vehicles'),
      headers: _headers(token),
    );
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    _checkSuccess(response, body, 'Failed to load provider vehicles');
    return _list(body).map((item) {
      final vehicle = item as Map<String, dynamic>;
      final capacity = vehicle['capacity'] is Map<String, dynamic>
          ? vehicle['capacity'] as Map<String, dynamic>
          : <String, dynamic>{};
      final assignedDriver = vehicle['assignedDriverId'] is Map<String, dynamic>
          ? vehicle['assignedDriverId'] as Map<String, dynamic>
          : <String, dynamic>{};
      return DriverVehicle.fromJson({
        'id': vehicle['id'] ?? vehicle['_id'],
        'driverId': assignedDriver['id'] ?? assignedDriver['_id'] ?? '',
        'vehicleType': vehicle['vehicleType'],
        'capacityKg': (capacity['weightTons'] as num? ?? 0) * 1000,
        'licensePlate': vehicle['registrationNumber'],
        'status': vehicle['status'],
      });
    }).toList();
  }

  static Future<List<User>> getUsers(String token) async {
    return (await records(token, '/users')).map(User.fromJson).toList();
  }

  static Future<List<CropListing>> getCrops(String token,
      {String? status, String? search}) async {
    String query = '';
    final params = <String>[];
    if (status != null && status.isNotEmpty) params.add('status=$status');
    if (search != null && search.isNotEmpty)
      params.add('search=${Uri.encodeComponent(search)}');
    if (params.isNotEmpty) query = '?${params.join('&')}';

    final response = await http.get(
      Uri.parse('$baseUrl/crops/listings$query'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final List list = _list(body, const ['listings', 'items']);
      return list.map((e) => CropListing.fromJson(e)).toList();
    }
    throw Exception(body['message'] ?? 'Failed to load crop listings');
  }

  static Future<List<Map<String, dynamic>>> getActiveCropCatalogue(
      String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/crops?isActive=true&limit=100&sort=name&order=asc'),
      headers: _headers(token),
    );
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    _checkSuccess(response, body, 'Failed to load crop catalogue');
    return _list(body, const ['data', 'crops'])
        .whereType<Map<String, dynamic>>()
        .where((crop) => crop['isActive'] == true)
        .toList();
  }

  static Future<CropListing> createCrop(
      String token, Map<String, dynamic> cropData) async {
    final response = await http.post(
      Uri.parse('$baseUrl/crops/listings'),
      headers: _headers(token),
      body: jsonEncode(_cropListingPayload(cropData)),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 201 && body['success'] == true) {
      return CropListing.fromJson(_entity(body, const ['listing']));
    } else {
      throw Exception(body['message'] ?? 'Failed to create crop listing');
    }
  }

  static Future<CropListing> updateCrop(
      String token, String id, Map<String, dynamic> cropData) async {
    final response = await http.patch(
      Uri.parse('$baseUrl/crops/listings/$id'),
      headers: _headers(token),
      body: jsonEncode(_cropListingPayload(cropData, includeStatus: true)),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      return CropListing.fromJson(_entity(body, const ['listing']));
    } else {
      throw Exception(body['message'] ?? 'Failed to update crop listing');
    }
  }

  static Future<void> deleteCrop(String token, String id) async {
    final response = await http.delete(
      Uri.parse('$baseUrl/crops/listings/$id'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode != 200 || body['success'] != true) {
      throw Exception(body['message'] ?? 'Failed to delete crop listing');
    }
  }

  static Map<String, dynamic> _cropListingPayload(
    Map<String, dynamic> data, {
    bool includeStatus = false,
  }) =>
      {
        if (data['cropId'] != null) 'cropId': data['cropId'],
        'cropType': data['cropType'] ?? data['name'],
        'quantityKg': data['quantityKg'] ?? data['quantity'],
        'unit': data['unit'] ?? 'kg',
        'askingPricePerKg': data['askingPricePerKg'] ?? data['expectedPrice'],
        'location': data['location'] ?? data['pickupLocation'],
        if (data['pickupLat'] != null) 'pickupLat': data['pickupLat'],
        if (data['pickupLng'] != null) 'pickupLng': data['pickupLng'],
        'description': data['description'] ?? data['notes'],
        'harvestDate': (data['harvestDate'] as String?)?.split('T').first,
        if (includeStatus && data['status'] != null) 'status': data['status'],
      };

  static Future<List<TransportBooking>> getBookings(String token,
      {String? status}) async {
    String query = '';
    if (status != null && status.isNotEmpty) {
      query = '?status=$status';
    }

    return (await records(token, '/bookings$query'))
        .map(TransportBooking.fromJson)
        .toList();
  }

  static Future<List<TransportBooking>> getFarmerTransportRequests(
      String token) async {
    final requests = await records(token, '/transport-requests');
    return requests
        .map((request) => TransportBooking.fromRequestJson(request))
        .toList();
  }

  static Future<List<Map<String, dynamic>>> getRequestQuotations(
          String token, String requestId) =>
      records(token, '/transport-requests/$requestId/quotations');

  static Future<void> updateQuotationStatus(
      String token, String id, String status) async {
    await submit(token, '/quotations/$id/status', {'status': status},
        patch: true);
  }

  static Future<void> cancelTransportRequest(
      String token, String id, String reason) async {
    await submit(token, '/transport-requests/$id/cancel', {'reason': reason});
  }

  static Future<Map<String, dynamic>> submitTransportRequest(
      String token, Map<String, dynamic> requestData) async {
    final cropId = requestData['cropId'];
    if (cropId is! String || cropId.isEmpty) {
      throw Exception(
          'This crop is not linked to the active crop catalogue and cannot be submitted.');
    }

    final vehicleLabel =
        (requestData['requiredVehicleType'] as String? ?? '').toLowerCase();
    final preferredVehicleType = vehicleLabel.contains('refrigerated')
        ? 'REFRIGERATED_TRUCK'
        : vehicleLabel.contains('pickup') || vehicleLabel.contains('3-ton')
            ? 'PICKUP_VAN'
            : vehicleLabel.contains('heavy') || vehicleLabel.contains('28-ton')
                ? 'CONTAINER_TRUCK'
                : 'TRUCK';
    final quantityKg = (requestData['estimatedWeight'] as num?)?.toDouble();
    if (quantityKg == null || quantityKg <= 0) {
      throw Exception('A positive cargo weight is required.');
    }
    final pickupCoordinates =
        _bookingCoordinates(requestData['pickupCoordinates']);
    final destinationCoordinates =
        _bookingCoordinates(requestData['destinationCoordinates']);
    final now = DateTime.now();
    final deadline =
        DateTime.tryParse(requestData['targetDeliveryDate'] as String? ?? '');
    if (deadline == null || !deadline.isAfter(now)) {
      throw Exception('Select a delivery deadline in the future.');
    }

    // Recalculate from the exact coordinates and cargo submitted below so the
    // displayed Farmer estimate and the Agent's later quotation share the same
    // adaptive tariff inputs. Do not persist this as budgetMax: it is a fare,
    // not a Farmer-set spending limit.
    final quote = await estimateTransportCost(token, {
      'quantityTonnes': quantityKg / 1000,
      'preferredVehicleType': preferredVehicleType,
      'pickupLocation': {
        'address': requestData['pickupLocation'],
        'coordinates': pickupCoordinates,
      },
      'destination': {
        'address': requestData['destinationLocation'],
        'coordinates': destinationCoordinates,
      },
    });

    final requestResponse = await http.post(
      Uri.parse('$baseUrl/transport-requests'),
      headers: _headers(token),
      body: jsonEncode({
        'cropId': cropId,
        if (requestData['cropListingId'] != null)
          'cropListingId': requestData['cropListingId'],
        'quantityTonnes': quantityKg / 1000,
        'unit': 'TONNE',
        'pickupLocation': {
          'address': requestData['pickupLocation'],
          'coordinates': pickupCoordinates,
        },
        'destination': {
          'address': requestData['destinationLocation'],
          'coordinates': destinationCoordinates,
        },
        'requestedPickupTime':
            now.add(const Duration(minutes: 30)).toIso8601String(),
        'deliveryDeadline': deadline.toIso8601String(),
        'preferredVehicleType': preferredVehicleType,
      }),
    );
    final requestBody =
        jsonDecode(requestResponse.body) as Map<String, dynamic>;
    _checkSuccess(
        requestResponse, requestBody, 'Failed to create transport request');
    final request = _entity(requestBody, const ['request']);
    if (request is! Map<String, dynamic>)
      throw Exception('Transport request response was invalid.');
    final requestId = (request['id'] ?? request['_id']) as String?;
    if (requestId == null || requestId.isEmpty)
      throw Exception('Transport request ID was missing.');

    final submitResponse = await http.post(
      Uri.parse('$baseUrl/transport-requests/$requestId/submit'),
      headers: _headers(token),
    );
    final submitBody = jsonDecode(submitResponse.body) as Map<String, dynamic>;
    _checkSuccess(
        submitResponse, submitBody, 'Failed to submit transport request');
    final submitted = _entity(submitBody, const ['request']);
    return {
      'request': submitted is Map<String, dynamic> ? submitted : request,
      'fare': quote,
      'requestId': requestId,
    };
  }

  static List<double> _bookingCoordinates(dynamic raw) {
    if (raw is! List || raw.length != 2 || raw.any((value) => value is! num)) {
      throw Exception(
          'Resolve pickup and destination coordinates before submitting.');
    }
    final coordinates = raw.map((value) => (value as num).toDouble()).toList();
    if (!_validCoordinates(coordinates)) {
      throw Exception(
          'Location coordinates are invalid. Use [longitude, latitude].');
    }
    return coordinates;
  }

  static Future<double> estimateTransportCost(
      String token, Map<String, dynamic> data,
      {void Function(Map<String, dynamic>)? onQuote}) async {
    final response = await http.post(
      Uri.parse('$baseUrl/transport-requests/quote'),
      headers: _headers(token),
      body: jsonEncode(data),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final quote = _entity(body, const ['quote']);
      if (quote is Map<String, dynamic>) {
        onQuote?.call(quote);
        final price = quote['totalFare'];
        if (price is num) return price.toDouble();
      }
      throw Exception('Quote response did not include a fare.');
    } else {
      throw Exception(
          body['message'] ?? 'Failed to calculate transport estimate');
    }
  }

  static Future<TransportBooking> updateBookingStatus(
      String token, String id, String status,
      {String? reason}) async {
    final response = await http.post(
      Uri.parse(
          '$baseUrl/bookings/$id/${status.toUpperCase() == 'REJECTED' ? 'reject' : status.toUpperCase() == 'CANCELLED' ? 'cancel' : 'confirm'}'),
      headers: _headers(token),
      body: jsonEncode({if (reason != null) 'reason': reason}),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      return TransportBooking.fromJson(_entity(body, const ['booking']));
    } else {
      throw Exception(body['message'] ?? 'Failed to update booking status');
    }
  }

  static Future<Map<String, dynamic>> assignBooking(
    String token,
    String id, {
    required String driverId,
    required String vehicleId,
    double? price,
  }) async {
    final response = await http.post(
      Uri.parse('$baseUrl/trips/from-booking/$id'),
      headers: _headers(token),
      body: jsonEncode({'driverId': driverId}),
    );

    final body = jsonDecode(response.body);
    if ((response.statusCode == 200 || response.statusCode == 201) &&
        body['success'] == true) {
      return _entity(body, const ['trip']);
    } else {
      throw Exception(body['message'] ?? 'Failed to assign driver and vehicle');
    }
  }

  static Future<List<TripAssignment>> getTrips(String token) async {
    return (await records(token, '/trips'))
        .map(TripAssignment.fromJson)
        .toList();
  }

  static Future<List<TripAssignment>> getAssignedTrips(String token) async {
    return (await records(token, '/trips'))
        .map(TripAssignment.fromJson)
        .toList();
  }

  static Future<TripAssignment> getTripDetail(String token, String id) async {
    final response = await http.get(
      Uri.parse('$baseUrl/trips/$id'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final trip = _entity(body, const ['trip']);
      if (trip is! Map<String, dynamic>) {
        throw Exception('Trip response did not contain a trip.');
      }
      final logs = await getTripTrackingLogs(token, id);
      return TripAssignment.fromJson({
        ...trip,
        'deliveryStatusLogs': logs.map((log) => log.toJson()).toList(),
      });
    } else {
      throw Exception(body['message'] ?? 'Failed to fetch trip details');
    }
  }

  static Future<TripAssignment> updateTripStatus(
    String token,
    String id,
    String status, {
    String? locationName,
    double? latitude,
    double? longitude,
    double? speed,
    String? notes,
    double? deliveredQuantityKg,
    String? proofUrl,
  }) async {
    const tripStatuses = <String, String>{
      'EN_ROUTE_PICKUP': 'ACCEPTED',
      'AT_PICKUP': 'ACCEPTED',
      'PICKED_UP': 'ACCEPTED',
      'IN_TRANSIT': 'IN_PROGRESS',
      'ARRIVED': 'IN_PROGRESS',
      'AT_DELIVERY': 'IN_PROGRESS',
      'DELIVERED': 'DELIVERED',
      'COMPLETED': 'DELIVERED',
    };
    const trackingEvents = <String, String>{
      // Agent dispatch already records EN_ROUTE.
      'AT_PICKUP': 'AT_PICKUP',
      'PICKED_UP': 'PICKED_UP',
      'IN_TRANSIT': 'IN_TRANSIT',
      'ARRIVED': 'NEAR_DEST',
      'AT_DELIVERY': 'AT_DELIVERY',
      'DELIVERED': 'DELIVERED',
    };
    final canonicalStatus = tripStatuses[status.toUpperCase()];
    if (canonicalStatus == null) {
      throw Exception('Unsupported trip status: $status');
    }

    final trackingEvent = trackingEvents[status.toUpperCase()];
    final location = locationName?.trim();
    final eventNotes = [
      if (location != null && location.isNotEmpty) 'Location: $location',
      if (notes != null && notes.trim().isNotEmpty) notes.trim(),
    ].join('\n');

    final response = await http.patch(
      Uri.parse('$baseUrl/trips/$id/status'),
      headers: _headers(token),
      body: jsonEncode({
        'status': canonicalStatus,
        'workflowStage': status.toUpperCase(),
        if (deliveredQuantityKg != null)
          'deliveredQuantityKg': deliveredQuantityKg,
        if (proofUrl != null) 'proofUrl': proofUrl,
        if (notes != null) 'notes': notes,
      }),
    );
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    _checkSuccess(response, body, 'Failed to update trip status');

    if (trackingEvent != null && trackingEvent != 'DELIVERED') {
      await _createTrackingEvent(
          token, id, trackingEvent, location, eventNotes);
    }
    return getTripDetail(token, id);
  }

  static Future<DeliveryStatusLog> _createTrackingEvent(
    String token,
    String tripId,
    String eventType,
    String? locationName,
    String notes,
  ) async {
    final response = await http.post(
      Uri.parse('$baseUrl/tracking'),
      headers: _headers(token),
      body: jsonEncode({
        'tripId': tripId,
        'eventType': eventType,
        if (locationName != null && locationName.isNotEmpty)
          'location': {'address': locationName},
        if (notes.isNotEmpty) 'notes': notes,
      }),
    );
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    _checkSuccess(response, body, 'Failed to record trip tracking event');
    final event = _entity(body, const ['tracking']);
    if (event is! Map<String, dynamic>) {
      throw Exception('Tracking response did not contain an event.');
    }
    return DeliveryStatusLog.fromJson(event);
  }

  static Future<DeliveryStatusLog> sendTrackingLog(
    String token,
    String id, {
    double? latitude,
    double? longitude,
    bool incident = false,
    double? speed,
    String? locationName,
    String? notes,
  }) async {
    final response = await http.post(
      Uri.parse('$baseUrl/tracking'),
      headers: _headers(token),
      body: jsonEncode({
        'tripId': id,
        'location': {
          if (latitude != null) 'latitude': latitude,
          if (longitude != null) 'longitude': longitude,
          if (locationName != null) 'address': locationName,
        },
        'eventType': incident ? 'EXCEPTION' : 'LOCATION_UPDATE',
        'occurredAt': DateTime.now().toIso8601String(),
        if (notes != null) 'notes': notes,
      }),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 201 && body['success'] == true) {
      return DeliveryStatusLog.fromJson(
          _entity(body, const ['tracking', 'event', 'trackingEvent']));
    } else {
      throw Exception(body['message'] ?? 'Failed to post tracking log');
    }
  }

  static Future<List<DeliveryStatusLog>> getTripTrackingLogs(
      String token, String id) async {
    final response = await http.get(
      Uri.parse('$baseUrl/tracking/trip/$id'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final List list =
          _list(body, const ['events', 'trackingEvents', 'items']);
      final logs = list.map((e) => DeliveryStatusLog.fromJson(e)).toList();
      logs.sort((left, right) => left.timestamp.compareTo(right.timestamp));
      return logs;
    }
    throw Exception(body['message'] ?? 'Failed to load tracking events');
  }

  static Future<List<DeliveryConfirmation>> getDeliveryHistory(
      String token) async {
    return (await records(token, '/trips?status=DELIVERED'))
        .map(DeliveryConfirmation.fromJson)
        .toList();
  }

  static Future<List<DriverVehicle>> getVehicles(String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/vehicles'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final List list = _list(body, const ['vehicles', 'items']);
      return list.map((e) => DriverVehicle.fromJson(e)).toList();
    }
    throw Exception(body['message'] ?? 'Failed to load vehicles');
  }

  static Future<Map<String, dynamic>> getHealth() async {
    try {
      final response = await http.get(Uri.parse('$serverUrl/health'));
      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      }
      return {'status': 'DOWN', 'error': 'Status ${response.statusCode}'};
    } catch (e) {
      return {'status': 'DOWN', 'error': e.toString()};
    }
  }

  static Future<List<Map<String, dynamic>>> getSystemConfigs(
      String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/system-configs'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      return _list(body, const ['configs', 'items'])
          .cast<Map<String, dynamic>>();
    }
    throw Exception(body['message'] ?? 'Failed to load system configuration');
  }

  static Future<Map<String, dynamic>> updateSystemConfig(
    String token,
    String key,
    String value, {
    String? description,
  }) async {
    final response = await http.put(
      Uri.parse('$baseUrl/system-configs/$key'),
      headers: _headers(token),
      body: jsonEncode({
        'value': value,
        if (description != null) 'description': description,
      }),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      return _entity(body, const ['config']);
    } else {
      throw Exception(
          body['message'] ?? 'Failed to update system configuration');
    }
  }
}
