import 'package:flutter_test/flutter_test.dart';
import 'package:farmer_logistics_mobile/models/booking.dart';
import 'package:farmer_logistics_mobile/models/crop.dart';
import 'package:farmer_logistics_mobile/models/trip.dart';
import 'package:farmer_logistics_mobile/models/user.dart';

void main() {
  group('PostgreSQL API model compatibility', () {
    test('rejects retired roles instead of opening a farmer dashboard', () {
      expect(
          () => UserRoleExtension.fromString('BUYER'), throwsFormatException);
    });

    test('maps backend booking lifecycle states to dashboard states', () {
      final booking = TransportBooking.fromJson({
        'id': 'booking-id',
        'status': 'CONFIRMED',
        'requestId': {
          'quantityTonnes': 1.5,
          'pickupLocation': {'address': 'Farm'},
          'destination': {'address': 'Market'},
        },
      });

      expect(booking.status, 'ACCEPTED');
      expect(booking.totalWeightKg, 1500);
    });

    test('reads populated farmer identity from transport request records', () {
      final request = TransportBooking.fromRequestJson({
        'id': 'request-id',
        'requesterId': {'id': 'farmer-id', 'fullName': 'Ravi Gowda'},
        'cropName': 'Ragi',
        'pickupLocation': {'address': 'Farm'},
        'destination': {'address': 'Market'},
        'quantityTonnes': 1.5,
        'status': 'OPEN',
      });

      expect(request.requesterId, 'farmer-id');
      expect(request.requesterName, 'Ravi Gowda');
      expect(request.totalWeightKg, 1500);
      expect(request.origin, 'Farm');
    });

    test('keeps listed, available and reserved crop quantities distinct', () {
      final listing = CropListing.fromJson({
        'id': 'listing-id',
        'cropType': 'Ragi',
        'quantityKg': 5000,
        'availableQuantityKg': 3000,
        'reservedQuantityKg': 0,
        'askingPricePerKg': 30,
        'location': 'Tumukuru, Karnataka',
        'status': 'AVAILABLE',
      });

      expect(listing.quantityKg, 5000);
      expect(listing.availableQuantityKg, 3000);
      expect(listing.reservedQuantityKg, 0);
    });

    test('preserves granular trip stage from backend workflow data', () {
      final trip = TripAssignment.fromJson({
        'id': 'trip-id',
        'bookingId': 'booking-id',
        'driverId': 'driver-id',
        'vehicleId': 'vehicle-id',
        'status': 'IN_PROGRESS',
        'workflowStage': 'AT_DELIVERY',
        'createdAt': '2026-12-18T00:00:00.000Z',
        'requestId': {
          'quantityTonnes': 2,
          'pickupLocation': {'address': 'Farm'},
          'destination': {'address': 'Market'},
        },
      });

      expect(trip.status, 'AT_DELIVERY');
      expect(trip.totalWeightKg, 2000);
      expect(trip.origin, 'Farm');
      expect(trip.destination, 'Market');
    });

    test('maps backend lifecycle and latest tracking event for legacy trips',
        () {
      final trip = TripAssignment.fromJson({
        'id': 'trip-id',
        'bookingId': 'booking-id',
        'driverId': 'driver-id',
        'vehicleId': 'vehicle-id',
        'status': 'ACCEPTED',
        'deliveryStatusLogs': [
          {'eventType': 'EN_ROUTE', 'occurredAt': '2026-12-18T00:00:00Z'},
          {'eventType': 'AT_PICKUP', 'occurredAt': '2026-12-18T01:00:00Z'},
        ],
      });

      expect(trip.status, 'AT_PICKUP');
    });
  });
}
