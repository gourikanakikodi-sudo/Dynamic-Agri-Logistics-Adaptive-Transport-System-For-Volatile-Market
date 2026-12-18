import 'dart:convert';
import 'package:flutter/foundation.dart';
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

  // 10.0.2.2 for Android Emulator, localhost for local test or device IP
  static String get baseUrl {
    if (kIsWeb ||
        defaultTargetPlatform == TargetPlatform.windows ||
        defaultTargetPlatform == TargetPlatform.iOS) {
      return 'http://127.0.0.1:5000/api/v1';
    }
    if (defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:5000/api/v1';
    }
    return 'http://127.0.0.1:5000/api/v1';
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
      throw Exception(body['message'] ?? fallback);
    }
  }

  static String normalizePhone(String phone) {
    if (phone.trim().isEmpty) return '';
    String cleaned = phone.trim().replaceAll(RegExp(r'\D'), '');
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
        'role': role == UserRole.receiver ? 'BUYER' : role.toShortString(),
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
    final response = await http.get(
      Uri.parse('$baseUrl/users'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final List list = _list(body, const ['users', 'items']);
      return list.map((e) => User.fromJson(e)).toList();
    }
    throw Exception(body['message'] ?? 'Failed to load users');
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

    final response = await http.get(
      Uri.parse('$baseUrl/bookings$query'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final List list = _list(body, const ['bookings', 'items']);
      return list.map((e) => TransportBooking.fromJson(e)).toList();
    }
    throw Exception(body['message'] ?? 'Failed to load bookings');
  }

  static Future<TransportBooking> createBooking(
      String token, Map<String, dynamic> bookingData) async {
    final cropId = bookingData['cropId'];
    if (cropId is! String || cropId.isEmpty) {
      throw Exception(
          'This crop is not linked to the active crop catalogue and cannot be booked.');
    }

    final vehicleLabel =
        (bookingData['requiredVehicleType'] as String? ?? '').toLowerCase();
    final preferredVehicleType = vehicleLabel.contains('refrigerated')
        ? 'REFRIGERATED_TRUCK'
        : vehicleLabel.contains('pickup') || vehicleLabel.contains('3-ton')
            ? 'PICKUP_VAN'
            : vehicleLabel.contains('heavy') || vehicleLabel.contains('28-ton')
                ? 'CONTAINER_TRUCK'
                : 'TRUCK';
    final quantityKg = (bookingData['estimatedWeight'] as num?)?.toDouble();
    if (quantityKg == null || quantityKg <= 0) {
      throw Exception('A positive cargo weight is required.');
    }
    final now = DateTime.now();
    final deadline =
        DateTime.tryParse(bookingData['targetDeliveryDate'] as String? ?? '');
    if (deadline == null || !deadline.isAfter(now)) {
      throw Exception('Select a delivery deadline in the future.');
    }

    final requestResponse = await http.post(
      Uri.parse('$baseUrl/transport-requests'),
      headers: _headers(token),
      body: jsonEncode({
        'cropId': cropId,
        'quantityTonnes': quantityKg / 1000,
        'unit': 'TONNE',
        'pickupLocation': {'address': bookingData['pickupLocation']},
        'destination': {'address': bookingData['destinationLocation']},
        'requestedPickupTime':
            now.add(const Duration(minutes: 30)).toIso8601String(),
        'deliveryDeadline': deadline.toIso8601String(),
        'preferredVehicleType': preferredVehicleType,
        if (bookingData['estimatedPrice'] is num &&
            (bookingData['estimatedPrice'] as num) > 0)
          'budgetMax': bookingData['estimatedPrice'],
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

    final matchResponse = await http.get(
      Uri.parse('$baseUrl/matching/requests/$requestId?mode=MULTIFACTOR'),
      headers: _headers(token),
    );
    final matchBody = jsonDecode(matchResponse.body) as Map<String, dynamic>;
    _checkSuccess(
        matchResponse, matchBody, 'No transport matches are available');
    final matches = _entity(matchBody, const ['recommendations']);
    if (matches is! List || matches.isEmpty) {
      throw Exception('No transport providers matched this request yet.');
    }
    final recommendation = matches.first as Map<String, dynamic>;
    final matchedVehicle = recommendation['vehicleId'];
    final vehicleId = matchedVehicle is Map<String, dynamic>
        ? (matchedVehicle['id'] ?? matchedVehicle['_id'])
        : matchedVehicle;
    if (vehicleId is! String || vehicleId.isEmpty) {
      throw Exception('The transport match did not contain a vehicle.');
    }

    final response = await http.post(
      Uri.parse('$baseUrl/bookings'),
      headers: _headers(token),
      body: jsonEncode({
        'requestId': requestId,
        'vehicleId': vehicleId,
        'matchingMode': 'MULTIFACTOR',
      }),
    );
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    _checkSuccess(response, body, 'Failed to create transport booking');
    return TransportBooking.fromJson(_entity(body, const ['booking']));
  }

  static Future<double> estimateTransportCost(
      String token, Map<String, dynamic> data) async {
    final response = await http.post(
      Uri.parse('$baseUrl/transport-requests/quote'),
      headers: _headers(token),
      body: jsonEncode(data),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final quote = _entity(body, const ['quote']);
      if (quote is Map<String, dynamic>) {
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
    final response = await http.get(
      Uri.parse('$baseUrl/trips'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final List list = _list(body, const ['trips', 'items']);
      return list.map((e) => TripAssignment.fromJson(e)).toList();
    }
    throw Exception(body['message'] ?? 'Failed to load trips');
  }

  static Future<List<TripAssignment>> getAssignedTrips(String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/trips'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final List list = _list(body, const ['trips', 'items']);
      return list.map((e) => TripAssignment.fromJson(e)).toList();
    }
    throw Exception(body['message'] ?? 'Failed to load assigned trips');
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
      'EN_ROUTE_PICKUP': 'EN_ROUTE',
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

    final existingTrip = await getTripDetail(token, id);
    if (existingTrip.status == status.toUpperCase()) return existingTrip;
    final trackingEvent = trackingEvents[status.toUpperCase()];
    final location = locationName?.trim();
    final eventNotes = [
      if (location != null && location.isNotEmpty) 'Location: $location',
      if (notes != null && notes.trim().isNotEmpty) notes.trim(),
    ].join('\n');

    if (trackingEvent == 'DELIVERED') {
      await _createTrackingEvent(token, id, 'DELIVERED', location, eventNotes);
    }

    final response = await http.patch(
      Uri.parse('$baseUrl/trips/$id/status'),
      headers: _headers(token),
      body: jsonEncode({
        'status': canonicalStatus,
        'workflowStage': status.toUpperCase(),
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
    required double latitude,
    required double longitude,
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
          'latitude': latitude,
          'longitude': longitude,
          if (locationName != null) 'address': locationName,
        },
        'eventType': 'LOCATION_UPDATE',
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

  static Future<List<Map<String, dynamic>>> getIncomingDeliveries(
      String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/trips'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      return _list(body, const ['trips', 'items']).map((item) {
        final trip = item as Map<String, dynamic>;
        final request = trip['requestId'] is Map<String, dynamic>
            ? trip['requestId'] as Map<String, dynamic>
            : <String, dynamic>{};
        final pickup = request['pickupLocation'] is Map<String, dynamic>
            ? request['pickupLocation'] as Map<String, dynamic>
            : <String, dynamic>{};
        final destination = request['destination'] is Map<String, dynamic>
            ? request['destination'] as Map<String, dynamic>
            : <String, dynamic>{};
        final driver = trip['driverId'] is Map<String, dynamic>
            ? trip['driverId'] as Map<String, dynamic>
            : <String, dynamic>{};
        final vehicle = trip['vehicleId'] is Map<String, dynamic>
            ? trip['vehicleId'] as Map<String, dynamic>
            : <String, dynamic>{};
        final booking = trip['bookingId'] is Map<String, dynamic>
            ? trip['bookingId'] as Map<String, dynamic>
            : <String, dynamic>{};
        final tonnes = (request['quantityTonnes'] as num?)?.toDouble() ?? 0;
        return {
          ...trip,
          'tripId': trip['id'] ?? trip['_id'],
          'bookingId': booking['id'] ?? booking['_id'] ?? trip['bookingId'],
          'cropName': request['cropName'],
          'totalWeightKg': tonnes * 1000,
          'origin': pickup['address'],
          'destination': destination['address'],
          'driverName': driver['fullName'],
          'driverPhone': driver['phone'],
          'vehiclePlate': vehicle['registrationNumber'],
          'vehicleType': vehicle['vehicleType'],
          'assignedAt': trip['acceptedAt'] ?? trip['createdAt'],
          if (trip['status'] == 'DELIVERED') 'status': 'ARRIVED',
        };
      }).toList();
    }
    throw Exception(body['message'] ?? 'Failed to load incoming deliveries');
  }

  static Future<Map<String, dynamic>> confirmDelivery(
    String token,
    String id, {
    required double receivedQuantity,
    required String conditionRating,
    String? issueNotes,
  }) async {
    final response = await http.post(
      Uri.parse('$baseUrl/trips/$id/confirm-delivery'),
      headers: _headers(token),
      body: jsonEncode({
        'notes': 'Received: $receivedQuantity kg; condition: $conditionRating'
            '${issueNotes != null && issueNotes.isNotEmpty ? '; issue: $issueNotes' : ''}',
      }),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      return _entity(body, const ['trip']);
    } else {
      throw Exception(body['message'] ?? 'Failed to confirm delivery');
    }
  }

  static Future<List<DeliveryConfirmation>> getDeliveryHistory(
      String token) async {
    final response = await http.get(
      Uri.parse('$baseUrl/trips?status=DELIVERED'),
      headers: _headers(token),
    );

    final body = jsonDecode(response.body);
    if (response.statusCode == 200 && body['success'] == true) {
      final List list = _list(body, const ['trips', 'items']);
      return list.map((e) => DeliveryConfirmation.fromJson(e)).toList();
    }
    throw Exception(body['message'] ?? 'Failed to load delivery history');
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
