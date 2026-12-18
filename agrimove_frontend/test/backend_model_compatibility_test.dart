import 'package:flutter_test/flutter_test.dart';
import 'package:farmer_logistics_mobile/models/booking.dart';
import 'package:farmer_logistics_mobile/models/trip.dart';
import 'package:farmer_logistics_mobile/models/user.dart';

void main() {
  group('PostgreSQL API model compatibility', () {
    test('maps backend BUYER role to the original receiver role', () {
      final user = User.fromJson({
        'id': 'user-id',
        'fullName': 'Receiver',
        'role': 'BUYER',
      });

      expect(user.role, UserRole.receiver);
      expect(user.role.toShortString(), 'RECEIVER');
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
